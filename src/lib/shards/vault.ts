/**
 * The whole pipeline, free of any UI so it can run in a worker (or in tests).
 *
 *   lock     : AES-256-GCM over [metadata + content] with a fresh random key
 *   split key: Shamir secret sharing (audited `shamir-secret-sharing` package)
 *   split box: Reed-Solomon, so each shard holds ~1/k of the ciphertext
 *   package  : see format.ts
 */
import { combine, split } from "shamir-secret-sharing";
import { type Bytes, concat, equalBytes, readU32, u32 } from "./bytes";
import { decode, encode } from "./erasure";
import { type Shard, packShard, parseShard, sameSet, setHeader } from "./format";

/** What is encrypted alongside the content. Nothing here is visible in a shard. */
export interface Meta {
  kind: "file" | "text";
  name: string;
  type: string;
}

export interface Recovered {
  meta: Meta;
  content: Bytes;
  /** Indices of shards that were present but did not agree with the rest. */
  rejected: number[];
}

export async function lock(content: Bytes, meta: Meta, k: number, n: number): Promise<Bytes[]> {
  if (!Number.isInteger(k) || !Number.isInteger(n) || k < 2 || n < k || n > 255) {
    throw new Error("Choose at least 2 shards, and no more than you create.");
  }

  // 1. Lock: the metadata travels inside the encrypted box.
  const header = new TextEncoder().encode(JSON.stringify(meta));
  const plain = concat(u32(header.length), header, content);
  const rawKey = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const setId = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["encrypt"]);
  const info = { setId, k, n, cipherLength: plain.length + 16 }; // +16: GCM tag
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: setHeader(info) }, key, plain),
  );

  // 2. Split the key, 3. split the locked box.
  const keyShares = await split(rawKey, n, k);
  const chunks = encode(cipher, k, n);
  rawKey.fill(0); // Best effort: don't keep the whole key around.

  // 4. Package.
  return Promise.all(
    chunks.map((payload, i) =>
      packShard({ ...info, index: i + 1, iv, keyShare: keyShares[i] as Bytes, payload }),
    ),
  );
}

/**
 * Reopens freshly made shards and compares the result with the original, so
 * nobody deletes their only copy on trust.
 *
 * One `unlock` of all n shards checks every checksum and every Reed-Solomon
 * chunk. It only uses k of the key shares, so the rest are checked separately
 * (cheap, however large the file is).
 */
export async function verify(shards: Bytes[], content: Bytes, meta: Meta, k: number): Promise<void> {
  const fail = () => new Error("The new shards failed their check. Keep your original and try again.");
  const opened = await unlock(shards);
  if (opened.rejected.length || !equalBytes(opened.content, content)) throw fail();
  if (JSON.stringify(opened.meta) !== JSON.stringify(meta)) throw fail();

  const parsed = await Promise.all(shards.map(parseShard));
  const keyFrom = async (from: number) =>
    (await combine(parsed.slice(from, from + k).map((s) => s.keyShare))) as Bytes;
  const key = await keyFrom(0);
  for (let done = k; done < parsed.length; done += k) {
    if (!equalBytes(await keyFrom(Math.min(done, parsed.length - k)), key)) throw fail();
  }
  if (!parsed.every((s) => equalBytes(s.iv, parsed[0].iv))) throw fail();
}

/** All ways of choosing `k` items, smallest indices first. */
function* combinations<T>(items: T[], k: number, start = 0, picked: T[] = []): Generator<T[]> {
  if (picked.length === k) {
    yield picked;
    return;
  }
  for (let i = start; i <= items.length - (k - picked.length); i++) {
    yield* combinations(items, k, i + 1, [...picked, items[i]]);
  }
}

/** Tries to open the box with exactly k shards. Resolves to null if they don't fit. */
async function tryOpen(shards: Shard[]) {
  const [first] = shards;
  try {
    const rawKey = (await combine(shards.map((s) => s.keyShare))) as Bytes;
    const cipher = decode(shards.map((s) => [s.index - 1, s.payload]), first.k, first.cipherLength);
    const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: first.iv, additionalData: setHeader(first) },
      key,
      cipher,
    );
    rawKey.fill(0);
    return { plain: new Uint8Array(plain), cipher };
  } catch {
    return null; // AES-GCM refuses anything that was tampered with.
  }
}

export async function unlock(files: Bytes[]): Promise<Recovered> {
  const shards = await Promise.all(files.map(parseShard));
  if (!shards.length) throw new Error("Add some shards first.");

  const [first] = shards;
  if (!shards.every((s) => sameSet(s, first))) throw new Error("These shards come from different sets.");

  const unique = [...new Map(shards.map((s) => [s.index, s])).values()];
  if (unique.length < first.k) throw new Error(`${first.k - unique.length} more shard(s) needed.`);

  // Normally the first combination works. If one shard was forged (with a
  // valid checksum), extra shards let us route around it.
  for (const subset of combinations(unique, first.k)) {
    const opened = await tryOpen(subset);
    if (!opened) continue;

    const chunks = encode(opened.cipher, first.k, first.n);
    const rejected = unique.filter((s) => !equalBytes(chunks[s.index - 1], s.payload)).map((s) => s.index);

    const metaLength = readU32(opened.plain, 0);
    const meta = JSON.parse(new TextDecoder().decode(opened.plain.subarray(4, 4 + metaLength))) as Meta;
    return { meta, content: opened.plain.slice(4 + metaLength), rejected };
  }
  throw new Error("These shards don't open together. One may have been altered; try adding another.");
}

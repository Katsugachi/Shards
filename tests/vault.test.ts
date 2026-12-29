/**
 * Round-trip tests for the pipeline. Run with:  npx tsx --test tests/vault.test.ts
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { concat, sha256, type Bytes } from "../src/lib/shards/bytes";
import { decode, encode } from "../src/lib/shards/erasure";
import { parseShard } from "../src/lib/shards/format";
import { lock, unlock, verify } from "../src/lib/shards/vault";

const meta = { kind: "file", name: "holiday.mp4", type: "video/mp4" } as const;
const random = (length: number): Bytes => {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i += 65536) crypto.getRandomValues(out.subarray(i, i + 65536));
  return out;
};

/** Every way of choosing k of the items. */
const choose = <T>(items: T[], k: number): T[][] =>
  k === 0 ? [[]] : items.flatMap((item, i) => choose(items.slice(i + 1), k - 1).map((rest) => [item, ...rest]));

test("Reed-Solomon rebuilds from every k-subset", () => {
  for (const [k, n] of [[2, 3], [3, 5], [5, 9], [9, 9]]) {
    const data = random(1000 + k);
    const chunks = encode(data, k, n).map((chunk, i): [number, Uint8Array] => [i, chunk]);
    for (const subset of choose(chunks, k)) assert.deepEqual(decode(subset, k, data.length), data);
  }
});

test("any 3 of 5 shards open the box, 2 do not", async () => {
  const content = random(90_000);
  const shards = await lock(content, meta, 3, 5);
  for (const subset of choose(shards, 3)) {
    const opened = await unlock(subset);
    assert.deepEqual(opened.content, content);
    assert.deepEqual(opened.meta, meta);
  }
  await assert.rejects(unlock(shards.slice(0, 2)), /1 more/);
  // Each shard carries about a third, not a full copy.
  assert.ok(shards[0].length < content.length / 3 + 300);
  // The file name never appears in the clear.
  assert.ok(!new TextDecoder().decode(shards[0]).includes("holiday"));
});

test("damaged, foreign and forged shards are caught", async () => {
  const content = random(500);
  const shards = await lock(content, meta, 2, 4);

  const damaged = shards[1].slice();
  damaged[90] ^= 1;
  await assert.rejects(parseShard(damaged), /Shard 2 .* damaged/);

  const other = await lock(content, meta, 2, 4);
  await assert.rejects(unlock([shards[0], other[1]]), /different sets/);

  // Altered payload with a recomputed checksum: GCM rejects it, a spare rescues.
  const body = shards[0].slice(0, -32);
  body[body.length - 1] ^= 1;
  const forged = concat(body, await sha256(body));
  await assert.rejects(unlock([forged, shards[1]]), /don't open/);
  const opened = await unlock([forged, shards[1], shards[2]]);
  assert.deepEqual(opened.content, content);
  assert.deepEqual(opened.rejected, [1]);
});

test("empty content survives", async () => {
  const shards = await lock(new Uint8Array(0), meta, 2, 2);
  assert.equal((await unlock(shards)).content.length, 0);
});

test("verify accepts good shards and refuses a wrong original", async () => {
  const content = random(5000);
  const shards = await lock(content, meta, 3, 7);
  await verify(shards, content, meta, 3);
  await assert.rejects(verify(shards, random(5000), meta, 3), /failed their check/);
});

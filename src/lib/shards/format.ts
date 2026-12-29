/**
 * The binary layout of a `.shard` file (all integers big-endian):
 *
 *   offset  size  field
 *        0     4  magic "SHRD"
 *        4     1  format version
 *        5    16  set id (random, identical across one set)
 *       21     1  k, how many shards are needed
 *       22     1  n, how many shards exist
 *       23     4  ciphertext length
 *       27     1  index of this shard (1…n)
 *       28    12  AES-GCM nonce
 *       40    33  this shard's Shamir share of the AES key
 *       73     …  this shard's Reed-Solomon chunk, ceil(length / k) bytes
 *      end    32  SHA-256 of everything above (detects damage)
 *
 * Bytes 0–26 describe the whole set and are also fed to AES-GCM as
 * "additional data", so they cannot be altered without failing decryption.
 */
import { type Bytes, concat, equalBytes, readU32, setLabel, sha256, u32 } from "./bytes";

export const VERSION = 1;
const MAGIC = new TextEncoder().encode("SHRD");
const KEY_SHARE_LENGTH = 33; // 32-byte key + 1 byte of Shamir x-coordinate
const HEADER_LENGTH = 73;
const CHECKSUM_LENGTH = 32;

export interface SetInfo {
  setId: Bytes;
  k: number;
  n: number;
  cipherLength: number;
}

export interface Shard extends SetInfo {
  index: number;
  iv: Bytes;
  keyShare: Bytes;
  payload: Bytes;
}

/** The part of the header shared by every shard of a set. */
export function setHeader({ setId, k, n, cipherLength }: SetInfo): Bytes {
  return concat(MAGIC, new Uint8Array([VERSION]), setId, new Uint8Array([k, n]), u32(cipherLength));
}

export async function packShard(shard: Shard): Promise<Bytes> {
  const body = concat(setHeader(shard), new Uint8Array([shard.index]), shard.iv, shard.keyShare, shard.payload);
  return concat(body, await sha256(body));
}

/** Reads and verifies one shard. Throws a message meant for the person using the app. */
export async function parseShard(bytes: Bytes): Promise<Shard> {
  if (bytes.length < HEADER_LENGTH + CHECKSUM_LENGTH || !equalBytes(bytes.subarray(0, 4), MAGIC)) {
    throw new Error("This is not a shard.");
  }
  if (bytes[4] !== VERSION) throw new Error("This shard was made by a newer version of Shards.");

  const setId = bytes.slice(5, 21);
  const [k, n] = [bytes[21], bytes[22]];
  const cipherLength = readU32(bytes, 23);
  const index = bytes[27];
  const body = bytes.subarray(0, bytes.length - CHECKSUM_LENGTH);

  const intact = equalBytes(await sha256(body as Bytes), bytes.subarray(body.length));
  if (!intact) {
    // The header is usually still readable, so name the damaged shard.
    throw new Error(`Shard ${index} of set ${setLabel(setId)} is damaged (checksum mismatch).`);
  }
  if (k < 2 || n < k || index < 1 || index > n || body.length - HEADER_LENGTH !== Math.ceil(cipherLength / k)) {
    throw new Error("This shard has an invalid header.");
  }

  return {
    setId,
    k,
    n,
    cipherLength,
    index,
    iv: bytes.slice(28, 40),
    keyShare: bytes.slice(40, 40 + KEY_SHARE_LENGTH),
    payload: bytes.slice(HEADER_LENGTH, body.length),
  };
}

/** True when two shards claim to belong to the same split. */
export const sameSet = (a: SetInfo, b: SetInfo) => equalBytes(setHeader(a), setHeader(b));

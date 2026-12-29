/**
 * Systematic Reed-Solomon erasure coding over GF(2^8).
 *
 * The data is cut into `k` equal chunks and `n - k` parity chunks are derived
 * from them, so that ANY `k` of the `n` chunks rebuild the original.
 *
 *   chunk i < k   : the i-th slice of the data, unchanged ("systematic")
 *   chunk i >= k  : sum over j of  data[j] * 1 / (i XOR j)   (a Cauchy matrix)
 *
 * Every square sub-matrix of a Cauchy matrix is invertible, which is what
 * guarantees that any k rows of [identity ; cauchy] can be solved.
 *
 * Secrecy does NOT come from this module: it only ever sees ciphertext.
 */
import type { Bytes } from "./bytes";

/* ------------------------------------------------------- field arithmetic -- */

// Log / antilog tables for the primitive polynomial x^8+x^4+x^3+x^2+1 (0x11d).
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
// Doubling the table saves a modulo in `mul`.
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const inverse = (a: number) => EXP[255 - LOG[a]];

/** target ^= source * factor, using a per-factor lookup table for speed. */
function addScaled(target: Uint8Array, source: Uint8Array, factor: number) {
  if (factor === 0) return;
  const table = new Uint8Array(256);
  for (let v = 0; v < 256; v++) table[v] = mul(v, factor);
  for (let i = 0; i < source.length; i++) target[i] ^= table[source[i]];
}

/** Row `index` of the (n × k) encoding matrix. */
function matrixRow(index: number, k: number): number[] {
  return Array.from({ length: k }, (_, j) => (index < k ? Number(index === j) : inverse(index ^ j)));
}

/** Gauss-Jordan inversion of a square matrix over GF(2^8). */
function invert(matrix: number[][]): number[][] {
  const size = matrix.length;
  // Augment with the identity; reducing the left half turns the right into the inverse.
  const rows = matrix.map((row, i) => [...row, ...matrix.map((_, j) => Number(i === j))]);
  for (let col = 0; col < size; col++) {
    const pivot = rows.findIndex((row, i) => i >= col && row[col] !== 0);
    if (pivot < 0) throw new Error("These shards cannot be combined.");
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    const scale = inverse(rows[col][col]);
    rows[col] = rows[col].map((v) => mul(v, scale));
    for (let i = 0; i < size; i++) {
      const factor = rows[i][col];
      if (i !== col && factor) rows[i] = rows[i].map((v, j) => v ^ mul(rows[col][j], factor));
    }
  }
  return rows.map((row) => row.slice(size));
}

/* ------------------------------------------------------------- public API -- */

/** Splits `data` into `n` chunks of ceil(length / k) bytes each. */
export function encode(data: Uint8Array, k: number, n: number): Bytes[] {
  const size = Math.ceil(data.length / k);
  const chunks: Bytes[] = Array.from({ length: n }, () => new Uint8Array(size));
  // Data chunks are plain slices (the last one stays zero-padded).
  for (let j = 0; j < k; j++) chunks[j].set(data.subarray(j * size, (j + 1) * size));
  for (let i = k; i < n; i++) {
    matrixRow(i, k).forEach((factor, j) => addScaled(chunks[i], chunks[j], factor));
  }
  return chunks;
}

/**
 * Rebuilds the original data from exactly `k` chunks.
 * @param chunks  pairs of [zero-based chunk index, chunk bytes]
 * @param length  length of the original data (to strip the padding)
 */
export function decode(chunks: [number, Uint8Array][], k: number, length: number): Bytes {
  if (chunks.length !== k) throw new Error(`Exactly ${k} chunks are needed.`);
  const size = Math.ceil(length / k);
  const inverted = invert(chunks.map(([index]) => matrixRow(index, k)));
  const out = new Uint8Array(size * k);
  for (let j = 0; j < k; j++) {
    const target = out.subarray(j * size, (j + 1) * size);
    inverted[j].forEach((factor, i) => addScaled(target, chunks[i][1], factor));
  }
  return out.slice(0, length);
}

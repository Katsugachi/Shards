/** Runs the heavy work off the main thread so animations stay smooth. */
import { zipSync } from "fflate";
import type { Bytes } from "./bytes";
import { type Meta, type Recovered, lock, unlock, verify } from "./vault";

export type Request =
  | { type: "lock"; content: Bytes; meta: Meta; k: number; n: number }
  | { type: "unlock"; files: Bytes[] }
  | { type: "zip"; entries: Record<string, Bytes> };

export type Response =
  | { ok: true; result: Bytes[] | Recovered | Bytes }
  | { ok: false; error: string };

async function run(request: Request): Promise<Bytes[] | Recovered | Bytes> {
  switch (request.type) {
    case "lock": {
      const shards = await lock(request.content, request.meta, request.k, request.n);
      await verify(shards, request.content, request.meta, request.k);
      return shards;
    }
    case "unlock":
      return unlock(request.files);
    case "zip":
      // Level 0: ciphertext doesn't compress, so just store it.
      return zipSync(request.entries, { level: 0 }) as Bytes;
  }
}

self.onmessage = async (event: MessageEvent<Request>) => {
  let response: Response;
  try {
    response = { ok: true, result: await run(event.data) };
  } catch (error) {
    response = { ok: false, error: error instanceof Error ? error.message : "Something went wrong." };
  }
  self.postMessage(response, { transfer: response.ok ? buffersOf(response.result) : [] });
};

/** The memory behind a result, so it can be moved back rather than copied. */
function buffersOf(result: Bytes[] | Recovered | Bytes): ArrayBuffer[] {
  if (result instanceof Uint8Array) return [result.buffer];
  if (Array.isArray(result)) return result.map((bytes) => bytes.buffer);
  return [result.content.buffer];
}

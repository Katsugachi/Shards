/** Promise-based front door to the worker. */
import type { Bytes } from "./bytes";
import type { Meta, Recovered } from "./vault";
import type { Request, Response } from "./worker";
// `inline` keeps the worker inside the single HTML file, so it works offline.
import VaultWorker from "./worker?worker&inline";

/** One short-lived worker per job: its memory is released as soon as it's done. */
function call<T>(request: Request, transfer: Transferable[] = []): Promise<T> {
  return new Promise((resolve, reject) => {
    const worker = new VaultWorker();
    const finish = () => worker.terminate();
    worker.onmessage = ({ data }: MessageEvent<Response>) => {
      finish();
      if (data.ok) resolve(data.result as T);
      else reject(new Error(data.error));
    };
    worker.onerror = () => {
      finish();
      reject(new Error("The background worker stopped. The file may be too large for this device."));
    };
    worker.postMessage(request, transfer);
  });
}

/** Note: `content` is handed over to the worker and is unusable afterwards. */
export const lockInWorker = (content: Bytes, meta: Meta, k: number, n: number) =>
  call<Bytes[]>({ type: "lock", content, meta, k, n }, [content.buffer]);

export const unlockInWorker = (files: Bytes[]) => call<Recovered>({ type: "unlock", files });

export const zipInWorker = (entries: Record<string, Bytes>) => call<Bytes>({ type: "zip", entries });

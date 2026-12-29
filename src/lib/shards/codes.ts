/** Shards as text and as QR codes. */
import jsQR from "jsqr";
import qrcode from "qrcode-generator";
import { type Bytes, fromBase64Url, toBase64Url } from "./bytes";
import { CODE_PREFIX } from "./constants";

export const shardToCode = (bytes: Uint8Array) => CODE_PREFIX + toBase64Url(bytes);

/** Finds every shard code in a blob of pasted or scanned text. */
export function codesToShards(text: string): Bytes[] {
  const matches = text.match(new RegExp(`${CODE_PREFIX}[A-Za-z0-9_-]+`, "g")) ?? [];
  return matches.flatMap((code) => {
    try {
      return [fromBase64Url(code.slice(CODE_PREFIX.length))];
    } catch {
      return [];
    }
  });
}

/** A QR code as one SVG path on a `size × size` grid (plus a 4-module quiet zone). */
export function qrPath(text: string): { d: string; size: number } {
  const qr = qrcode(0, "M"); // 0 = smallest version that fits
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  let d = "";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) d += `M${col + 4} ${row + 4}h1v1h-1z`;
    }
  }
  return { d, size: count + 8 };
}

/** Reads one QR code from the pixels, if there is one. */
export function readQr(image: ImageData) {
  return jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
}

/** Grids ([columns, rows]) to search, from the whole picture to single cards. */
const GRIDS = [[1, 1], [1, 2], [2, 1], [2, 2], [2, 3], [3, 2], [2, 4], [2, 5], [3, 3]];

/**
 * Reads all QR codes in a photo or screenshot, e.g. of a whole printed page.
 * jsQR returns one code at a time and gets confused by neighbours, so we also
 * search overlapping tiles, painting over each code once it has been read.
 */
export async function readQrImage(file: File): Promise<string[]> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const found = new Set<string>();

  /** Reads the codes inside one rectangle of the picture. */
  function search(x: number, y: number, width: number, height: number) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const code = readQr(context.getImageData(x, y, width, height));
      if (!code) return;
      found.add(code.data);
      const { topLeftCorner: a, topRightCorner: b, bottomRightCorner: c, bottomLeftCorner: d } = code.location;
      context.fillStyle = "white";
      context.beginPath();
      [a, b, c, d].forEach((p, i) => (i ? context.lineTo(x + p.x, y + p.y) : context.moveTo(x + p.x, y + p.y)));
      context.fill();
    }
  }

  for (const [columns, rows] of GRIDS) {
    const stepX = canvas.width / columns;
    const stepY = canvas.height / rows;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        // 10% overlap on every side, so a code on a tile border isn't cut.
        const x = Math.max(0, Math.floor((column - 0.1) * stepX));
        const y = Math.max(0, Math.floor((row - 0.1) * stepY));
        const width = Math.min(canvas.width - x, Math.ceil(stepX * 1.2));
        const height = Math.min(canvas.height - y, Math.ceil(stepY * 1.2));
        search(x, y, width, height);
      }
    }
    // Let the page breathe between passes.
    await new Promise((next) => setTimeout(next));
  }
  return [...found];
}

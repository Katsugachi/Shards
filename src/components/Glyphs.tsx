/** The handful of line icons the app needs, plus the look of each shard. */
import type { MaterialShapeName } from "@/lib/expressive/tokens/material-shapes";

/** Shard number i (zero-based) always gets the same shape and blue. */
const SHAPES: MaterialShapeName[] = [
  "cookie-4", "flower", "clover-4", "sunny", "pentagon", "cookie-9", "clover-8", "gem", "puffy-diamond",
];
const TONES = ["text-[#0b6bb8]", "text-[#4aa3ec]", "text-[#8cc7f7]", "text-[#2585d6]", "text-[#6bb6f3]"];
const HEX = TONES.map((tone) => tone.slice(6, -1));
export const shardHex = (i: number) => HEX[i % HEX.length];

export const shardShape = (i: number) => SHAPES[i % SHAPES.length];
export const shardTone = (i: number) => TONES[i % TONES.length];

const PATHS = {
  file: "M7 3h7l5 5v13H7zM14 3v5h5",
  text: "M5 6h14M5 12h14M5 18h9",
  check: "m5 12.5 4.5 4.5L19 7.5",
  download: "M12 4v11M7 10.5l5 5 5-5M5 20h14",
  close: "m7 7 10 10M17 7 7 17",
  copy: "M9 9h10v11H9zM5 15V4h10",
  print: "M7 8V4h10v4M7 17H4V9h16v8h-3M7 14h10v6H7z",
  camera: "M4 8h4l1.5-2h5L16 8h4v11H4zM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  paste: "M9 4h6v3H9zM9 5.500H6V20h12V5.500h-3",
};

export function Icon({ name, className }: { name: keyof typeof PATHS; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ?? "size-5"}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

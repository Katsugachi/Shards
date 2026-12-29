import type { StageMode } from "./ShardStage";

/** What a view asks the stage to draw. */
export interface StageState {
  mode: StageMode;
  count: number;
  needed?: number;
  filled?: number[];
  icon: "file" | "text";
}

/** Every beat of the break and the reassembly, in milliseconds. Tune the pace here. */
export const TIMING = {
  cracks: 2800, // cracks creep out from the centre
  part: 1400, // the pieces ease apart
  fly: 3600, // each shard drifts to its place, reshaping as it goes
  stagger: 220, // pause between one shard setting off and the next
  land: 1500, // a shard arriving during recovery
  home: 2800, // shards returning to the centre
  fuse: 1400, // the whole item surfacing again
} as const;

/** Starts gently, lingers, settles softly. */
export const DRIFT = "cubic-bezier(0.6, 0, 0.15, 1)";

/** `transition` shorthand for several properties moving together. */
export const glide = (properties: string[], duration: number, delay = 0) =>
  properties.map((p) => `${p} ${duration}ms ${DRIFT} ${delay}ms`).join(", ");

/** When shard `i` leaves the cluster. It sets off while the gaps are still opening. */
export const pieceStart = (i: number) => TIMING.cracks + TIMING.part * 0.6 + i * TIMING.stagger;

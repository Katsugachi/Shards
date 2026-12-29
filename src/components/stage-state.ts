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
  strain: 1600, // trembling before the crack
  crack: 1400, // the wedges ease apart
  fly: 2600, // each shard travels to its place
  stagger: 160, // pause between one shard setting off and the next
  land: 1500, // a shard arriving during recovery
  home: 2800, // shards returning to the centre
  fuse: 1400, // the whole item surfacing again
} as const;

/** Starts gently, lingers, settles softly. */
export const DRIFT = "cubic-bezier(0.6, 0, 0.15, 1)";

/** `transition` shorthand for several properties moving together. */
export const glide = (properties: string[], duration: number, delay = 0) =>
  properties.map((p) => `${p} ${duration}ms ${DRIFT} ${delay}ms`).join(", ");

import type { StageMode } from "./ShardStage";

/** What a view asks the stage to draw. */
export interface StageState {
  mode: StageMode;
  count: number;
  needed?: number;
  filled?: number[];
  icon: "file" | "text";
}

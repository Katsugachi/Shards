/**
 * The visual heart of the app, built on the Expressive `Shape` component.
 *
 *   rest    one solid shape (your item), with faint dots previewing the shards
 *   busy    the shape keeps morphing while the worker encrypts
 *   split   cracks spread, it comes apart, and each piece reshapes as it
 *           drifts out (see Shatter.tsx)
 *   gather  empty outlines wait; shards snap in as you add them
 *   whole   the shards spiral in and blend into one (see Fuse.tsx)
 *
 * Everything moves with `transform` and `clip-path` on the theme's springs.
 */
import { Shape } from "@/components/expressive/shape";
import type { MaterialShapeName } from "@/lib/expressive/tokens/material-shapes";
import { useReducedMotion } from "@/lib/expressive/use-reduced-motion";
import { cn } from "@/utils/cn";
import { Icon, shardShape, shardTone } from "./Glyphs";
import { Fuse } from "./Fuse";
import { Shatter } from "./Shatter";
import { TIMING, glide, pieceStart } from "./stage-state";

export type StageMode = "rest" | "busy" | "split" | "gather" | "whole";

interface Props {
  mode: StageMode;
  /** How many places there are on the ring. */
  count: number;
  /** rest: how many are needed (drawn darker). */
  needed?: number;
  /** gather / whole: the zero-based shard numbers that have arrived, in order. */
  filled?: number[];
  icon: "file" | "text";
}

const CORE: MaterialShapeName = "cookie-12";
const RADIUS = 38; // ring radius, in % of the stage
const CORE_SIZE = 46; // diameter of the whole item, in % of the stage
const PIECE_SCALE = 0.46; // a shard's size relative to the whole item

/** Ring position of slot i, as an offset from the centre in % of the stage. */
function ringPoint(i: number, count: number) {
  const angle = -Math.PI / 2 + (i / count) * Math.PI * 2;
  return { x: Math.cos(angle) * RADIUS, y: Math.sin(angle) * RADIUS };
}

/* ------------------------------------------------------------- component -- */

export function ShardStage({ mode, count, needed = 0, filled = [], icon }: Props) {
  // With reduced motion, everything simply appears in place.
  const calm = useReducedMotion();
  const move = (properties: string[], duration: number, delay = 0) =>
    calm ? "none" : glide(properties, duration, delay);
  const coreVisible = mode === "rest" || mode === "busy";

  return (
    <div
      className="relative mx-auto aspect-square w-full max-w-[17rem] select-none sm:max-w-[23rem] lg:max-w-[min(100%,30rem,calc(100dvh-19rem))]"
      role="img"
      aria-label={
        mode === "split"
          ? `Your item, split into ${count} shards`
          : mode === "gather"
            ? `${filled.length} of ${count} shards gathered`
            : mode === "whole"
              ? "Your item, whole again"
              : "Your item"
      }
    >
      {/* A hairline orbit ties the pieces together. */}
      <div
        className={cn(
          "absolute rounded-full border border-dashed border-outline-variant transition-[opacity,scale] spring-spatial-slow",
          mode === "whole" && "scale-75 opacity-0",
        )}
        style={{ inset: `${50 - RADIUS}%` }}
      />

      {/* rest: preview of how many shards there will be */}
      {Array.from({ length: 9 }, (_, i) => {
        const shown = (mode === "rest" || mode === "busy" || mode === "split") && i < count;
        const at = ringPoint(i, count);
        return (
          <span
            key={i}
            className={cn(
              "absolute size-[4.5%] rounded-full transition-[left,top,scale,background-color] spring-spatial-default",
              i < needed ? "bg-primary" : "bg-primary-container",
              !shown && "scale-0",
            )}
            style={{
              left: `${47.75 + (shown ? at.x : 0)}%`,
              top: `${47.75 + (shown ? at.y : 0)}%`,
              // They mark where each shard is heading, and give way as it arrives.
              opacity: mode === "split" ? 0 : 1,
              transition: mode === "split" ? move(["opacity"], 600, pieceStart(i) + TIMING.fly * 0.7) : undefined,
            }}
          />
        );
      })}

      {/* gather: empty outlines waiting to be filled */}
      {Array.from({ length: count }, (_, slot) => {
        const at = ringPoint(slot, count);
        const taken = slot < filled.length;
        return (
          <div
            key={slot}
            className={cn(
              "absolute inset-0 m-auto transition-[translate,opacity,scale] spring-spatial-default",
              mode !== "gather" || taken ? "scale-75 opacity-0" : "opacity-100",
            )}
            style={{ width: `${CORE_SIZE * PIECE_SCALE}%`, height: `${CORE_SIZE * PIECE_SCALE}%`, translate: `${(at.x * 100) / (CORE_SIZE * PIECE_SCALE)}% ${(at.y * 100) / (CORE_SIZE * PIECE_SCALE)}%` }}
          >
            <Shape name="circle" className="size-full fill-surface-container-low stroke-outline [stroke-dasharray:5_6] [stroke-width:2]" />
          </div>
        );
      })}

      {/* The whole item */}
      <div
        className={cn(
          "absolute inset-0 m-auto transition-[opacity,scale] spring-spatial-default",
          !coreVisible && "scale-90 opacity-0",
          // A split swaps instantly to an identical solid shape.
          mode === "split" && "transition-none",
        )}
        style={{
          width: `${CORE_SIZE}%`,
          height: `${CORE_SIZE}%`,
          scale: mode === "busy" && !calm ? "1.07" : undefined,
          transition: mode === "whole" ? "none" : mode === "busy" ? move(["scale"], TIMING.swell) : undefined,
        }}
      >
        <Shape name={CORE} className="size-full text-primary-container" />
        <div className="absolute inset-0 grid place-items-center text-on-primary-container">
          <Icon name={icon} className="size-[26%]" />
        </div>
      </div>

      {mode === "split" && <Shatter count={count} coreSize={CORE_SIZE} radius={RADIUS} pieceScale={PIECE_SCALE} icon={icon} />}

      {/* gather: the shards that have arrived */}
      {mode === "gather" &&
        filled.map((shard, slot) => {
          const at = ringPoint(slot, count);
          const unit = 100 / (CORE_SIZE * PIECE_SCALE);
          return (
            <div
              key={shard}
              className="absolute inset-0 m-auto starting:scale-0 starting:rotate-180 starting:opacity-0"
              style={{
                width: `${CORE_SIZE * PIECE_SCALE}%`,
                height: `${CORE_SIZE * PIECE_SCALE}%`,
                translate: `${at.x * unit}% ${at.y * unit}%`,
                transition: move(["translate", "scale", "rotate", "opacity"], TIMING.land),
              }}
            >
              <Shape name={shardShape(shard)} className={cn("size-full", shardTone(shard))} />
              <span className="absolute inset-0 grid place-items-center text-title-large font-semibold text-white">
                <span className="rounded-full bg-on-surface/55 px-3 leading-snug">{shard + 1}</span>
              </span>
            </div>
          );
        })}

      {mode === "whole" && <Fuse shards={filled} count={count} coreSize={CORE_SIZE} radius={RADIUS} pieceScale={PIECE_SCALE} />}
    </div>
  );
}

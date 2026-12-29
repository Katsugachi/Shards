/**
 * The visual heart of the app, built on the Expressive `Shape` component.
 *
 *   rest    one solid shape (your item), with faint dots previewing the shards
 *   busy    the shape keeps morphing while the worker encrypts
 *   split   cracks spread, it comes apart, and each piece reshapes as it
 *           drifts out (see Shatter.tsx)
 *   gather  empty outlines wait; shards snap in as you add them
 *   whole   the shards fly home and fuse back into the item
 *
 * Everything moves with `transform` and `clip-path` on the theme's springs.
 */
import { useEffect, useState } from "react";
import { Shape } from "@/components/expressive/shape";
import type { MaterialShapeName } from "@/lib/expressive/tokens/material-shapes";
import { useReducedMotion } from "@/lib/expressive/use-reduced-motion";
import { cn } from "@/utils/cn";
import { Icon, shardShape, shardTone } from "./Glyphs";
import { Shatter } from "./Shatter";
import { TIMING, glide } from "./stage-state";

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
const BUSY_CYCLE: MaterialShapeName[] = ["cookie-12", "soft-burst", "clover-8", "cookie-6", "sunny"];
const RADIUS = 38; // ring radius, in % of the stage
const CORE_SIZE = 46; // diameter of the whole item, in % of the stage
const PIECE_SCALE = 0.46; // a shard's size relative to the whole item
const SLOW_MORPH = { dampingRatio: 0.9, stiffness: 9 }; // about two and a half seconds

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
  // While busy, keep morphing.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (mode !== "busy") return;
    const timer = setInterval(() => setTick((t) => t + 1), 520);
    return () => clearInterval(timer);
  }, [mode]);

  const gathering = mode === "gather" || mode === "whole";
  const coreVisible = mode === "rest" || mode === "busy" || mode === "whole";

  return (
    <div
      className="relative mx-auto aspect-square w-full max-w-[17rem] select-none sm:max-w-[23rem]"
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
        const shown = (mode === "rest" || mode === "busy") && i < count;
        const at = ringPoint(i, count);
        return (
          <span
            key={i}
            className={cn(
              "absolute size-[4.5%] rounded-full transition-[left,top,scale,background-color] spring-spatial-default",
              i < needed ? "bg-primary" : "bg-primary-container",
              !shown && "scale-0",
            )}
            style={{ left: `${47.75 + (shown ? at.x : 0)}%`, top: `${47.75 + (shown ? at.y : 0)}%` }}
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
          // When rebuilding, surface only as the shards reach the centre.
          transition: mode === "whole" ? move(["opacity", "scale"], TIMING.fuse, TIMING.home * 0.8) : undefined,
        }}
      >
        <Shape
          name={mode === "busy" ? BUSY_CYCLE[tick % BUSY_CYCLE.length] : CORE}
          className="size-full text-primary-container transition-[rotate] spring-spatial-slow"
          style={{ rotate: `${mode === "busy" ? tick * 45 : 0}deg` }}
        />
        <div className="absolute inset-0 grid place-items-center text-on-primary-container">
          <Icon name={mode === "whole" ? "check" : icon} className="size-[26%]" />
        </div>
      </div>

      {mode === "split" && <Shatter count={count} coreSize={CORE_SIZE} radius={RADIUS} pieceScale={PIECE_SCALE} icon={icon} />}

      {/* gather: the shards that have arrived */}
      {gathering &&
        filled.map((shard, slot) => {
          const at = ringPoint(slot, count);
          const home = mode === "whole";
          const unit = 100 / (CORE_SIZE * PIECE_SCALE);
          return (
            <div
              key={shard}
              className={cn(
                "absolute inset-0 m-auto starting:scale-0 starting:rotate-180 starting:opacity-0",
                home && "opacity-0",
              )}
              style={{
                width: `${CORE_SIZE * PIECE_SCALE}%`,
                height: `${CORE_SIZE * PIECE_SCALE}%`,
                translate: home ? "0 0" : `${at.x * unit}% ${at.y * unit}%`,
                // Going home, each shard swells to the size of the whole as it arrives.
                scale: home ? 1 / PIECE_SCALE : undefined,
                rotate: home ? "360deg" : undefined,
                transition: home
                  ? [
                      move(["translate", "scale", "rotate"], TIMING.home, slot * TIMING.stagger),
                      move(["opacity"], TIMING.fuse, TIMING.home * 0.8 + slot * TIMING.stagger),
                    ].join(", ")
                  : move(["translate", "scale", "rotate", "opacity"], TIMING.land),
              }}
            >
              <Shape name={home ? CORE : shardShape(shard)} spring={SLOW_MORPH} className={cn("size-full", shardTone(shard))} />
              <span className={cn("absolute inset-0 grid place-items-center text-title-large font-semibold text-white", home && "opacity-0")}>
                <span className="rounded-full bg-on-surface/55 px-3 leading-snug">{shard + 1}</span>
              </span>
            </div>
          );
        })}
    </div>
  );
}

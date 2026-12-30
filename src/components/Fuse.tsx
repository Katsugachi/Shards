/**
 * Recovery: the shards spiral inwards and run together like drops of paint.
 * A "goo" filter joins whatever touches, their colours blend into the average
 * of them all, and the pool settles back into the shape of the whole item.
 */
import { useId, useLayoutEffect, useRef } from "react";
import { useReducedMotion } from "@/lib/expressive/use-reduced-motion";
import { type Point, align, lerpPoints, samplePath, smoothPath } from "@/lib/expressive/shape-morph";
import { shapePaths } from "@/lib/expressive/tokens/material-shapes";
import { Icon, shardHex, shardShape } from "./Glyphs";
import { TIMING } from "./stage-state";

const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** Eased progress of `t` between two points of the timeline (0 to 1). */
const phase = (t: number, from: number, to: number) => 0.5 - Math.cos(Math.PI * clamp((t - from) / (to - from))) / 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const rgb = (values: number[]) => `rgb(${values.map(Math.round).join(" ")})`;

interface Props {
  /** Shard numbers in the order they arrived, which is their order on the ring. */
  shards: number[];
  count: number;
  coreSize: number;
  radius: number;
  pieceScale: number;
}

export function Fuse({ shards, count, coreSize, radius, pieceScale }: Props) {
  const calm = useReducedMotion();
  const filter = `goo${useId().replace(/\W/g, "")}`;
  const svg = useRef<SVGSVGElement>(null);
  const check = useRef<HTMLDivElement>(null);

  const order = shards.join(",");

  useLayoutEffect(() => {
    const root = svg.current!;
    const blobs = [...root.querySelectorAll<SVGPathElement>("[data-blob]")];
    const labels = [...root.querySelectorAll<SVGGElement>("[data-label]")];
    const blur = root.querySelector("feGaussianBlur")!;
    const group = root.querySelector<SVGGElement>("[data-pool]")!;

    const colours = shards.map((shard) => channels(shardHex(shard)));
    const average = [0, 1, 2].map((c) => colours.reduce((sum, colour) => sum + colour[c], 0) / colours.length);
    // Outlines centred on (0, 0), in units of one shape box.
    const outline = (name: keyof typeof shapePaths) =>
      samplePath(shapePaths[name])!.map(([x, y]): Point => [(x - 50) / 100, (y - 50) / 100]);
    const core = outline("cookie-12");
    const outlines = shards.map((shard) => {
      const from = outline(shardShape(shard));
      return { from, to: align(from, core) };
    });

    let frame = 0;
    const began = performance.now();

    function draw(now: number) {
      const t = calm ? 1 : clamp((now - began) / TIMING.mix);
      const inward = phase(t, 0, 0.7);
      const mixed = phase(t, 0.15, 0.8);
      const settle = phase(t, 0.45, 1);

      // Soft while mixing, crisp at both ends.
      const soft = phase(t, 0, 0.2) * (1 - phase(t, 0.75, 1));
      blur.setAttribute("stdDeviation", String(3.2 * soft));
      if (soft > 0.01) group.setAttribute("filter", `url(#${filter})`);
      else group.removeAttribute("filter");

      blobs.forEach((blob, slot) => {
        const angle = -Math.PI / 2 + (slot / count) * Math.PI * 2 + inward * 2.6;
        const distance = radius * (1 - inward);
        const x = 50 + Math.cos(angle) * distance;
        const y = 50 + Math.sin(angle) * distance;
        const size = lerp(coreSize * pieceScale, coreSize, settle);
        const points = lerpPoints(outlines[slot].from, outlines[slot].to, settle);
        blob.setAttribute("d", smoothPath(points.map(([px, py]): Point => [x + px * size, y + py * size])));
        blob.style.fill = rgb(colours[slot].map((value, c) => lerp(value, average[c], mixed)));
        labels[slot].setAttribute("transform", `translate(${x} ${y})`);
        labels[slot].style.opacity = String(1 - phase(t, 0, 0.2));
      });

      if (check.current) check.current.style.opacity = String(phase(t, 0.85, 1));
      if (t < 1) frame = requestAnimationFrame(draw);
    }
    draw(began);
    return () => cancelAnimationFrame(frame);
    // `order` stands in for `shards`, which is a new array on every render.
  }, [order, count, coreSize, radius, pieceScale, calm, filter]);

  return (
    <>
      <svg ref={svg} viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden>
        <filter id={filter} x="-30%" y="-30%" width="160%" height="160%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="0" />
          <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8" />
        </filter>
        <g data-pool>
          {shards.map((shard) => (
            <path key={shard} data-blob />
          ))}
        </g>
        {shards.map((shard) => (
          <g key={shard} data-label>
            <circle r={3.2} className="fill-on-surface/55" />
            <text textAnchor="middle" dominantBaseline="central" fontSize={3.6} fontWeight={600} fill="#fff">
              {shard + 1}
            </text>
          </g>
        ))}
      </svg>
      <div ref={check} className="absolute inset-0 m-auto grid place-items-center text-white" style={{ width: `${coreSize}%`, height: `${coreSize}%`, opacity: 0 }}>
        <Icon name="check" className="size-[30%]" />
      </div>
    </>
  );
}

/**
 * The break, drawn frame by frame in one SVG:
 *   1. cracks creep out from the centre, throwing off small branches;
 *   2. the pieces ease apart along exactly those lines;
 *   3. each drifts to its place, reshaping smoothly on the way.
 */
import { useLayoutEffect, useMemo, useRef } from "react";
import { useReducedMotion } from "@/lib/expressive/use-reduced-motion";
import { type Point, align, samplePath, smoothPath } from "@/lib/expressive/shape-morph";
import { shapePaths } from "@/lib/expressive/tokens/material-shapes";
import { Icon, shardShape, shardHex } from "./Glyphs";
import { TIMING, pieceStart } from "./stage-state";

const POINTS = 120;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** Even acceleration and braking, with no sudden middle. */
const ease = (t: number) => 0.5 - Math.cos(Math.PI * clamp(t)) / 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const polar = (angle: number, r: number): Point => [50 + Math.cos(angle) * r, 50 + Math.sin(angle) * r];
const line = (points: Point[]) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`).join("");
const centroid = (points: Point[]): Point => [
  points.reduce((s, p) => s + p[0], 0) / points.length,
  points.reduce((s, p) => s + p[1], 0) / points.length,
];

/** Distance from the centre to the outline in one direction. */
function reach(outline: Point[], angle: number) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let best = 0;
  outline.forEach(([x1, y1], i) => {
    const [x2, y2] = outline[(i + 1) % outline.length];
    const ex = x2 - x1;
    const ey = y2 - y1;
    const det = ex * dy - ey * dx;
    if (Math.abs(det) < 1e-9) return;
    const r = (ex * (y1 - 50) - ey * (x1 - 50)) / det;
    const s = (dx * (y1 - 50) - dy * (x1 - 50)) / det;
    if (s >= 0 && s <= 1) best = Math.max(best, r);
  });
  return best;
}

/** The same outline as `POINTS` evenly spaced points, so sharp edges stay crisp. */
function resample(points: Point[]): Point[] {
  const lengths = points.map((p, i) => {
    const q = points[(i + 1) % points.length];
    return Math.hypot(q[0] - p[0], q[1] - p[1]);
  });
  const step = lengths.reduce((a, b) => a + b, 0) / POINTS;
  const out: Point[] = [];
  let edge = 0;
  let walked = 0;
  for (let i = 0; i < POINTS; i++) {
    while (walked + lengths[edge] < i * step) walked += lengths[edge++];
    const t = (i * step - walked) / (lengths[edge] || 1);
    const p = points[edge];
    const q = points[(edge + 1) % points.length];
    out.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]);
  }
  return out;
}

/** Sideways wander of a crack at each step from centre to rim, in radians × distance. */
const JAGS = [
  [0, 2.6, -1.4, 3.1, -2.2, 1.3, 0],
  [0, -3, 1.8, -1.2, 2.7, -1.6, 0],
  [0, 1.5, 3.2, -2.4, 0.8, 2, 0],
];

function geometry(count: number) {
  const core = samplePath(shapePaths["cookie-12"], 240)!;
  const step = (Math.PI * 2) / count;
  const edgeAngle = (e: number) => -Math.PI / 2 - step / 2 + e * step;

  const cracks = Array.from({ length: count }, (_, e) => {
    const angle = edgeAngle(e);
    const rim = reach(core, angle);
    const jag = JAGS[e % JAGS.length];
    return jag.map((offset, j): Point => {
      const r = (rim * j) / (jag.length - 1);
      return j ? polar(angle + offset / Math.max(r, 8), r) : [50, 50];
    });
  });

  const branches = cracks.flatMap((crack, e) =>
    [2, 4].map((j) => {
      const [x, y] = crack[j];
      const side = (e + j / 2) % 2 ? 1 : -1;
      const heading = edgeAngle(e) + side * 0.85;
      const tip = (d: number, bend: number): Point => [x + Math.cos(heading + bend) * d, y + Math.sin(heading + bend) * d];
      return { at: j / 6, e, points: [crack[j], tip(4, 0.25 * side), tip(8, -0.15 * side)] };
    }),
  );

  const pieces = Array.from({ length: count }, (_, i) => {
    const from = edgeAngle(i);
    const arc = Array.from({ length: 30 }, (_, p) => {
      const a = from + (step * (p + 1)) / 31;
      return polar(a, reach(core, a));
    });
    const wedge = resample([...cracks[i], ...arc, ...[...cracks[(i + 1) % count]].reverse().slice(0, -1)]);
    const shape = samplePath(shapePaths[shardShape(i)])!;
    const a = centroid(wedge);
    const b = centroid(shape);
    // Both outlines are stored around their own centres, so reshaping and
    // travelling are independent and the outline never folds over itself.
    const start = wedge.map(([x, y]): Point => [x - a[0], y - a[1]]);
    const end = align(start, shape.map(([x, y]): Point => [x - b[0], y - b[1]]));
    return { start, end, origin: a, shapeCentre: b, mid: from + step / 2 };
  });

  return { core, cracks, branches, pieces };
}

interface Props {
  count: number;
  coreSize: number;
  radius: number;
  pieceScale: number;
  icon: "file" | "text";
}

export function Shatter({ count, coreSize, radius, pieceScale, icon }: Props) {
  const calm = useReducedMotion();
  const geo = useMemo(() => geometry(count), [count]);
  const svg = useRef<SVGSVGElement>(null);
  const glyph = useRef<HTMLDivElement>(null);
  const scale = coreSize / 100;
  const toStage = ([x, y]: Point): Point => [50 + (x - 50) * scale, 50 + (y - 50) * scale];

  useLayoutEffect(() => {
    const root = svg.current!;
    const find = <T extends Element>(name: string) => [...root.querySelectorAll<T>(`[data-${name}]`)];
    const solid = find<SVGPathElement>("solid")[0];
    const pieces = find<SVGPathElement>("piece");
    const seams = find<SVGGElement>("seams")[0];
    const cracks = find<SVGPathElement>("crack");
    const branches = find<SVGPathElement>("branch");
    const labels = find<SVGGElement>("label");
    const partAt = TIMING.cracks;
    let frame = 0;
    const began = performance.now();

    function draw(now: number) {
      const t = calm ? 1e6 : now - began;
      const spread = t / TIMING.cracks;
      const parted = ease((t - partAt) / TIMING.part);

      // Until the cracks finish, the item is one solid shape.
      solid.style.display = t < partAt ? "" : "none";
      pieces.forEach((path) => (path.style.display = t < partAt ? "none" : ""));
      cracks.forEach((path, e) => {
        const grown = ease((spread - (e % 3) * 0.08) / 0.82);
        path.style.strokeDashoffset = String(1 - grown);
        path.style.opacity = grown > 0 ? "1" : "0";
      });
      branches.forEach((path, b) => {
        const { at, e } = geo.branches[b];
        const grown = ease((spread - (e % 3) * 0.08 - at * 0.7) / 0.3);
        path.style.strokeDashoffset = String(1 - grown);
        path.style.opacity = grown > 0 ? "1" : "0";
      });
      // The seams give way to real gaps as the pieces separate.
      seams.style.opacity = String(1 - ease((t - partAt) / (TIMING.part * 0.6)));
      if (glyph.current) glyph.current.style.opacity = String(1 - ease((spread - 0.1) / 0.6));

      geo.pieces.forEach((piece, i) => {
        const local = t - pieceStart(i);
        const travel = ease(local / TIMING.fly);
        const morph = ease((local - TIMING.fly * 0.1) / (TIMING.fly * 0.85));

        const [ox, oy] = toStage(piece.origin);
        const push = 3.5 * parted;
        const sx = ox + Math.cos(piece.mid) * push;
        const sy = oy + Math.sin(piece.mid) * push;
        const ring = -Math.PI / 2 + (i / count) * Math.PI * 2;
        const finalScale = scale * pieceScale;
        const ex = 50 + Math.cos(ring) * radius + (piece.shapeCentre[0] - 50) * finalScale;
        const ey = 50 + Math.sin(ring) * radius + (piece.shapeCentre[1] - 50) * finalScale;
        const swirl = Math.sin(Math.PI * travel) * 6;
        const float = Math.sin(t / 800 - i) * 0.7 * ease((local - TIMING.fly) / 1500);
        const x = lerp(sx, ex, travel) - Math.sin(piece.mid) * swirl;
        const y = lerp(sy, ey, travel) + Math.cos(piece.mid) * swirl + float;
        const size = lerp(scale, finalScale, morph);

        const points = piece.start.map(([px, py], p): Point => [
          x + lerp(px, piece.end[p][0], morph) * size,
          y + lerp(py, piece.end[p][1], morph) * size,
        ]);
        // Straight segments keep the broken edges sharp; curves take over as it rounds off.
        pieces[i].setAttribute("d", morph < 0.5 ? `${line(points)}Z` : smoothPath(points));
        pieces[i].style.fill = `color-mix(in oklab, ${shardHex(i)} ${Math.round(morph * 100)}%, var(--ex-color-primary-container))`;

        labels[i].setAttribute("transform", `translate(${x} ${y})`);
        labels[i].style.opacity = String(ease((local - TIMING.fly * 0.85) / 700));
      });
      if (!calm) frame = requestAnimationFrame(draw);
    }
    draw(began);
    return () => cancelAnimationFrame(frame);
  }, [geo, calm, count, scale, pieceScale, radius]);

  const crackProps = { pathLength: 1, strokeDasharray: "1 1", fill: "none" } as const;

  return (
    <>
      <svg ref={svg} viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden>
        <path data-solid className="fill-primary-container" d={`${line(geo.core.map(toStage))}Z`} />
        {geo.pieces.map((_, i) => (
          <path key={i} data-piece />
        ))}
        <g data-seams className="stroke-background" strokeLinejoin="bevel">
          {geo.cracks.map((crack, e) => (
            <path key={e} data-crack d={line(crack.map(toStage))} strokeWidth={0.9} {...crackProps} />
          ))}
          {geo.branches.map((branch, b) => (
            <path key={b} data-branch d={line(branch.points.map(toStage))} strokeWidth={0.4} {...crackProps} />
          ))}
        </g>
        {geo.pieces.map((_, i) => (
          <g key={i} data-label style={{ opacity: 0 }}>
            <circle r={3.2} className="fill-on-surface/55" />
            <text textAnchor="middle" dominantBaseline="central" fontSize={3.6} fontWeight={600} fill="#fff">
              {i + 1}
            </text>
          </g>
        ))}
      </svg>
      <div ref={glyph} className="absolute inset-0 m-auto grid place-items-center text-on-primary-container" style={{ width: `${coreSize}%`, height: `${coreSize}%` }}>
        <Icon name={icon} className="size-[26%]" />
      </div>
    </>
  );
}

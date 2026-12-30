/**
 * The break, drawn frame by frame in one SVG:
 *   1. thin cracks creep out from the centre;
 *   2. the pieces ease apart along exactly those lines;
 *   3. each drifts to its place, reshaping smoothly on the way.
 */
import { useLayoutEffect, useMemo, useRef } from "react";
import { useReducedMotion } from "@/lib/expressive/use-reduced-motion";
import { type Point, samplePath } from "@/lib/expressive/shape-morph";
import { shapePaths } from "@/lib/expressive/tokens/material-shapes";
import { Icon, shardShape, shardHex } from "./Glyphs";
import { TIMING, pieceStart } from "./stage-state";

const POINTS = 180;
/** A darker shade of the item's own blue. */
const CRACK = "color-mix(in oklab, var(--ex-color-primary-container) 68%, #003457)";
const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** Even acceleration and braking, with no sudden middle. */
const ease = (t: number) => 0.5 - Math.cos(Math.PI * clamp(t)) / 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const polar = (angle: number, r: number): Point => [50 + Math.cos(angle) * r, 50 + Math.sin(angle) * r];
const line = (points: Point[]) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`).join("");
/** Centre of area, which doesn't care how densely each edge is sampled. */
function centroid(points: Point[]): Point {
  let area = 0;
  let x = 0;
  let y = 0;
  points.forEach(([x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length];
    const cross = x1 * y2 - x2 * y1;
    area += cross;
    x += (x1 + x2) * cross;
    y += (y1 + y2) * cross;
  });
  return [x / (3 * area), y / (3 * area)];
}

/** Distance from `centre` to the outline in one direction. */
function reach(outline: Point[], angle: number, [cx, cy]: Point = [50, 50]) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let best = 0;
  outline.forEach(([x1, y1], i) => {
    const [x2, y2] = outline[(i + 1) % outline.length];
    const ex = x2 - x1;
    const ey = y2 - y1;
    const det = ex * dy - ey * dx;
    if (Math.abs(det) < 1e-9) return;
    const r = (ex * (y1 - cy) - ey * (x1 - cx)) / det;
    const s = (dx * (y1 - cy) - dy * (x1 - cx)) / det;
    if (s >= -1e-6 && s <= 1 + 1e-6) best = Math.max(best, r);
  });
  return best;
}

/**
 * The outline as one radius per direction around `centre`. Two outlines taken
 * this way morph purely in and out, so nothing can appear to turn.
 */
const radii = (outline: Point[], centre: Point) =>
  Array.from({ length: POINTS }, (_, i) => reach(outline, (i / POINTS) * Math.PI * 2, centre));

/** A gentle curve through the crack's few bends. */
function soften(points: Point[]): Point[] {
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))];
  const out: Point[] = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let step = 1; step <= 8; step++) {
      const t = step / 8;
      const mix = (k: 0 | 1) =>
        0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
      out.push([mix(0), mix(1)]);
    }
  }
  return out;
}

/** A crack grown to `grown` (0 to 1): widest at the centre, fine at the tip. */
function sliver(crack: Point[], grown: number) {
  const last = (crack.length - 1) * grown;
  const tip = Math.floor(last);
  const spine = crack.slice(0, tip + 1);
  if (tip < crack.length - 1) {
    const [a, b] = [crack[tip], crack[tip + 1]];
    spine.push([lerp(a[0], b[0], last - tip), lerp(a[1], b[1], last - tip)]);
  }
  const sides = spine.map(([x, y], i) => {
    const [px, py] = spine[Math.max(i - 1, 0)];
    const [nx, ny] = spine[Math.min(i + 1, spine.length - 1)];
    const length = Math.hypot(nx - px, ny - py) || 1;
    const half = 0.55 * (1 - i / Math.max(spine.length - 1, 1)) + 0.04;
    const [ox, oy] = [(-(ny - py) / length) * half, ((nx - px) / length) * half];
    return [[x + ox, y + oy], [x - ox, y - oy]] as [Point, Point];
  });
  return `${line([...sides.map((s) => s[0]), ...sides.map((s) => s[1]).reverse()])}Z`;
}

/** Sideways wander of a crack at each step from centre to rim. A few broad bends read cleanest. */
const JAGS = [
  [0, 1.7, -1.2, 1.4, 0],
  [0, -1.8, 1.3, -1, 0],
  [0, 1.2, 1.8, -1.4, 0],
];

function geometry(count: number) {
  const core = samplePath(shapePaths["cookie-12"], 240)!;
  const step = (Math.PI * 2) / count;
  const edgeAngle = (e: number) => -Math.PI / 2 - step / 2 + e * step;

  const cracks = Array.from({ length: count }, (_, e) => {
    const angle = edgeAngle(e);
    const rim = reach(core, angle);
    const jag = JAGS[e % JAGS.length];
    return soften(
      jag.map((offset, j): Point => {
        const r = (rim * j) / (jag.length - 1);
        return j ? polar(angle + offset / Math.max(r, 8), r) : [50, 50];
      }),
    );
  });

  const pieces = Array.from({ length: count }, (_, i) => {
    const from = edgeAngle(i);
    const arc = Array.from({ length: 30 }, (_, p) => {
      const a = from + (step * (p + 1)) / 31;
      return polar(a, reach(core, a));
    });
    const wedge = [...cracks[i], ...arc, ...[...cracks[(i + 1) % count]].reverse().slice(0, -1)];
    const shape = samplePath(shapePaths[shardShape(i)])!;
    const a = centroid(wedge);
    const b = centroid(shape);
    const start = radii(wedge, a);
    const end = radii(shape, b);
    return { start, end, origin: a, shapeCentre: b, mid: from + step / 2 };
  });

  return { core, cracks, pieces };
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
        const grown = ease((t - 250 - (e % 3) * 90) / (TIMING.cracks - 430));
        path.setAttribute("d", grown > 0 ? sliver(geo.cracks[e].map(toStage), grown) : "");
      });
      // It starts where the breath left it, and settles as the cracks set in.
      root.style.scale = String(1 + 0.07 * (1 - ease(t / 700)));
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
        // Straight out from the centre; the only extra movement is a gentle float.
        const float = Math.sin(t / 800 - i) * 0.7 * ease((local - TIMING.fly) / 1500);
        const x = lerp(sx, ex, travel);
        const y = lerp(sy, ey, travel) + float;
        const size = lerp(scale, finalScale, morph);

        const points = piece.start.map((radius, p): Point => {
          const angle = (p / POINTS) * Math.PI * 2;
          const r = lerp(radius, piece.end[p], morph) * size;
          return [x + Math.cos(angle) * r, y + Math.sin(angle) * r];
        });
        pieces[i].setAttribute("d", `${line(points)}Z`);
        pieces[i].style.fill = `color-mix(in oklab, ${shardHex(i)} ${Math.round(morph * 100)}%, var(--ex-color-primary-container))`;

        labels[i].setAttribute("transform", `translate(${x} ${y})`);
        labels[i].style.opacity = String(ease((local - TIMING.fly * 0.85) / 700));
      });
      if (!calm) frame = requestAnimationFrame(draw);
    }
    draw(began);
    return () => cancelAnimationFrame(frame);
  }, [geo, calm, count, scale, pieceScale, radius]);

  return (
    <>
      <svg ref={svg} viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden>
        <path data-solid className="fill-primary-container" d={`${line(geo.core.map(toStage))}Z`} />
        {geo.pieces.map((_, i) => (
          <path key={i} data-piece />
        ))}
        <g data-seams style={{ fill: CRACK }}>
          {geo.cracks.map((_, e) => (
            <path key={e} data-crack />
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

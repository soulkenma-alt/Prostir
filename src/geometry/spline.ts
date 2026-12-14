// Плавная кривая через вершины (центростремительный Катмулл–Ром: проходит через каждую вершину, без петель).
import type { Point } from '../model/types';

const STEPS = 12;

function tj(t: number, a: Point, b: Point): number {
  return t + Math.max(Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y)), 1e-6);
}

function crPoint(p0: Point, p1: Point, p2: Point, p3: Point, u: number): Point {
  const t0 = 0;
  const t1 = tj(t0, p0, p1);
  const t2 = tj(t1, p1, p2);
  const t3 = tj(t2, p2, p3);
  const t = t1 + (t2 - t1) * u;
  const lerp = (a: Point, b: Point, ta: number, tb: number): Point => {
    const k = tb - ta < 1e-9 ? 0 : (t - ta) / (tb - ta);
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  };
  const a1 = lerp(p0, p1, t0, t1);
  const a2 = lerp(p1, p2, t1, t2);
  const a3 = lerp(p2, p3, t2, t3);
  const b1 = lerp(a1, a2, t0, t2);
  const b2 = lerp(a2, a3, t1, t3);
  return lerp(b1, b2, t1, t2);
}

/**
 * Промежуточные точки каждого участка (без его концов). Для прямых участков — пустые массивы.
 * Участок i идёт от pts[i] к pts[i+1] (у замкнутой — последний к первому).
 */
export function segmentSamples(pts: Point[], closed: boolean, curve: boolean): Point[][] {
  const n = closed ? pts.length : pts.length - 1;
  const out: Point[][] = [];
  for (let i = 0; i < n; i++) {
    if (!curve || pts.length < 3) {
      out.push([]);
      continue;
    }
    const at = (k: number): Point => {
      if (closed) return pts[(k + pts.length) % pts.length];
      if (k < 0) return { x: 2 * pts[0].x - pts[1].x, y: 2 * pts[0].y - pts[1].y };
      if (k >= pts.length) {
        const l = pts.length - 1;
        return { x: 2 * pts[l].x - pts[l - 1].x, y: 2 * pts[l].y - pts[l - 1].y };
      }
      return pts[k];
    };
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const s: Point[] = [];
    for (let k = 1; k < STEPS; k++) s.push(crPoint(p0, p1, p2, p3, k / STEPS));
    out.push(s);
  }
  return out;
}

/** Ломаная для отрисовки и длины: вершины + промежуточные точки кривой. */
export function samplePath(pts: Point[], closed: boolean, curve: boolean): Point[] {
  if (!curve || pts.length < 3) return pts;
  const segs = segmentSamples(pts, closed, curve);
  const out: Point[] = [];
  segs.forEach((s, i) => {
    out.push(pts[i], ...s);
  });
  if (!closed) out.push(pts[pts.length - 1]);
  return out;
}

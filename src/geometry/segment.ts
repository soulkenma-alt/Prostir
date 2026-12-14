import type { Point } from '../model/types';
import { add, cross, dot, len, scale, sub } from './vec';

export interface Projection {
  /** Параметр вдоль отрезка, 0..1. */
  t: number;
  point: Point;
  dist: number;
}

export function projectOnSegment(p: Point, a: Point, b: Point): Projection {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  let t = l2 < 1e-12 ? 0 : dot(sub(p, a), ab) / l2;
  t = Math.max(0, Math.min(1, t));
  const point = add(a, scale(ab, t));
  return { t, point, dist: len(sub(p, point)) };
}

/** Пересечение прямых p1 + d1·s и p2 + d2·s. null — если параллельны. */
export function lineIntersection(p1: Point, d1: Point, p2: Point, d2: Point): Point | null {
  const den = cross(d1, d2);
  if (Math.abs(den) < 1e-9 * Math.max(1, len(d1) * len(d2))) return null;
  const s = cross(sub(p2, p1), d2) / den;
  return add(p1, scale(d1, s));
}

export interface SegmentHit {
  point: Point;
  /** Параметр на первом отрезке. */
  t: number;
  /** Параметр на втором отрезке. */
  u: number;
}

/** Пересечение отрезков ab и cd (включая концы). Параллельные — null. */
export function segmentIntersection(a: Point, b: Point, c: Point, d: Point): SegmentHit | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const den = cross(r, s);
  if (Math.abs(den) < 1e-9 * Math.max(1, len(r) * len(s))) return null;
  const ac = sub(c, a);
  const t = cross(ac, s) / den;
  const u = cross(ac, r) / den;
  const e = 1e-9;
  if (t < -e || t > 1 + e || u < -e || u > 1 + e) return null;
  return { point: add(a, scale(r, t)), t, u };
}

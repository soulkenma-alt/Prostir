// Поворот мебели при непрямых стенах: центр группы и ручка, направления стен (прилипание угла поворота),
// «параллельно стене», клин-зазор между гранью предмета и стеной не под 90°. Без React и Konva.
import { isSolidWall } from '../../model/wallKind';
import type { FurnitureItem, Id, Point, Variant } from '../../model/types';
import type { WallGeometry } from '../walls/joints';
import { axes, footprint } from './furniture';
import { wallSnapLines, wrap45 } from './furnitureSnap';
import { add, dot, normalize, scale, sub } from '../vec';

/** Угол в диапазоне (−180, 180]. */
export const wrap180 = (d: number) => {
  let x = d % 360;
  if (x > 180) x -= 360;
  if (x <= -180) x += 360;
  return x;
};
export { wrap45 };

/** Центр (по габаритам) и верхний край группы предметов. */
export function groupBounds(items: FurnitureItem[]): { center: Point; minY: number } | null {
  const pts = items.flatMap((f) => footprint(f));
  if (!pts.length) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { center: { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }, minY: Math.min(...ys) };
}

/** Ручка поворота выбранной мебели — над группой на 34 px; центр поворота — середина габаритов. */
export function furnitureRotateHandle(v: Variant, ids: Id[], viewScale: number): { center: Point; handle: Point } | null {
  const b = groupBounds(ids.map((id) => v.furniture[id]).filter((f): f is FurnitureItem => !!f && !f.host));
  if (!b) return null;
  return { center: b.center, handle: { x: b.center.x, y: b.minY - 34 / viewScale } };
}

/** Направления настоящих стен, градусы (−45, 45] — для прилипания угла поворота. */
export function wallDirections(g: WallGeometry): number[] {
  const out: number[] = [];
  for (const gw of g.walls.values()) {
    if (!isSolidWall(gw.wall) || gw.length < 300) continue;
    const a = wrap45((Math.atan2(gw.b.y - gw.a.y, gw.b.x - gw.a.x) * 180) / Math.PI);
    if (!out.some((x) => Math.abs(wrap45(x - a)) < 0.05)) out.push(a);
  }
  return out;
}

/** Угол поворота rot, прилипший к направлению стены (с точностью до 90°) в пределах tolDeg; иначе null. */
export function snapRotation(rot: number, dirs: number[], tolDeg: number): number | null {
  let best: { d: number; to: number } | null = null;
  for (const a of dirs) {
    const d = wrap45(a - rot);
    if (Math.abs(d) <= tolDeg && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, to: rot + d };
  }
  return best ? best.to : null;
}

/** На сколько повернуть предмет, чтобы он встал параллельно стене (ближайший из четырёх вариантов, |Δ| ≤ 45°). */
export function parallelDelta(rot: number, a: Point, b: Point): number {
  return wrap45((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI - rot);
}

export type GapSide = 'back' | 'front' | 'left' | 'right';
export const GAP_SIDE_NAMES: Record<GapSide, string> = { back: 'сзади', front: 'спереди', left: 'слева', right: 'справа' };

export interface WallGap {
  side: GapSide;
  /** Концы грани предмета и точки на стене напротив них. */
  p0: Point;
  p1: Point;
  q0: Point;
  q1: Point;
  /** Зазор у концов грани, мм (меньший и больший). */
  min: number;
  max: number;
  /** Угол между гранью и стеной, °. */
  angle: number;
}

/** Зазор больше — не «клин у стены», а просто свободное место. */
export const GAP_MAX = 300;

/**
 * Клин между гранью предмета и стеной не под 90° (§ угол стен не прямой): грань почти у стены, но не параллельна ей.
 * Одна запись на сторону предмета — ближайшая стена.
 */
export function furnitureWallGaps(g: WallGeometry, f: FurnitureItem): WallGap[] {
  if (f.host) return [];
  const { ux, uy } = axes(f);
  const c = { x: f.x, y: f.y };
  const w = f.width / 2;
  const d = f.depth / 2;
  const at = (x: number, y: number) => add(c, add(scale(ux, x), scale(uy, y)));
  const sides: { side: GapSide; p0: Point; p1: Point; n: Point }[] = [
    { side: 'back', p0: at(-w, -d), p1: at(w, -d), n: scale(uy, -1) },
    { side: 'front', p0: at(-w, d), p1: at(w, d), n: uy },
    { side: 'left', p0: at(-w, -d), p1: at(-w, d), n: scale(ux, -1) },
    { side: 'right', p0: at(w, -d), p1: at(w, d), n: ux },
  ];
  const lines = wallSnapLines(g).filter((l) => l.wall);
  const out: WallGap[] = [];
  for (const s of sides) {
    let best: WallGap | null = null;
    for (const l of lines) {
      const cosN = dot(s.n, l.out);
      if (cosN > -0.7) continue; // стена смотрит на эту грань (до 45°)
      const angle = (Math.acos(Math.min(1, -cosN)) * 180) / Math.PI;
      if (angle < 0.3) continue; // параллельна — обычное прилегание, не клин
      const dir = normalize(sub(l.b, l.a));
      const len = dot(sub(l.b, l.a), dir);
      const hit = (p: Point) => {
        const t = dot(sub(l.a, p), l.out) / cosN;
        const q = add(p, scale(s.n, t));
        const along = dot(sub(q, l.a), dir);
        return { t, q, ok: along > -50 && along < len + 50 };
      };
      const h0 = hit(s.p0);
      const h1 = hit(s.p1);
      if (!h0.ok || !h1.ok) continue;
      const min = Math.min(h0.t, h1.t);
      const max = Math.max(h0.t, h1.t);
      if (min < -2 || max > GAP_MAX || max - min < 1) continue;
      if (!best || max < best.max) best = { side: s.side, p0: s.p0, p1: s.p1, q0: h0.q, q1: h1.q, min: Math.max(0, min), max, angle };
    }
    if (best) out.push(best);
  }
  return out;
}

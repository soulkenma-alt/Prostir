// Высоты трасс в 3D (23.12.2026): трубы разных систем, которые пересекаются на плане, проходят одна над другой, а не насквозь.
// Только рисунок: уровень трассы, длины и смета прежние. Без React и Konva.
import { routeEndZ, routePath, routePoints, routeSegmentSamples } from '../../model/eng';
import type { EngPoint, EngRoute, EngSystem, Id, Point, Variant } from '../../model/types';
import { routeZ, type EngSettings } from './eng';
import { pipeRadius } from './pointSolids';

export type LevelSettings = Pick<EngSettings, 'defaultHeight' | 'routeCeilingGap' | 'routeFloorLevel'>;
export interface P3 extends Point {
  z: number;
}

/** Просвет между трубами, мм. */
const GAP = 4;
/** Шаг подбора и насколько труба может отойти от своего уровня, мм. */
const [STEP, LIMIT] = [2, 260];
/** Кто ложится первым: канализация — в самом низу, кабели — на своём уровне, остальные — над ними. */
const ORDER: EngSystem[] = ['drain', 'vent', 'power', 'light', 'lowvoltage', 'climate', 'cold', 'hot', 'heat', 'freon', 'gas'];
const isCable = (s: EngSystem) => s === 'power' || s === 'light' || s === 'lowvoltage' || s === 'climate';

export const routeRadius = (v: Variant, r: EngRoute): number =>
  pipeRadius(
    r.system,
    r.attach.map((id) => (id ? v.points[id] : undefined)),
  );

type Seg = [Point, Point];
interface Drop {
  at: Point;
  z: number;
}
interface Unit {
  ids: Id[];
  base: number;
  r: number;
  segs: Seg[];
  drops: Drop[];
  /** Куда уходить, если место занято: 1 — вверх (от пола), −1 — вниз (от потолка), 0 — в обе стороны. */
  dir: -1 | 0 | 1;
  order: number;
  z: number;
}

const toSeg = (p: Point, [a, b]: Seg): number => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
};
const side = (a: Point, b: Point, p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
/** Расстояние между отрезками на плане. */
function segDist(s: Seg, q: Seg): number {
  if (side(...s, q[0]) * side(...s, q[1]) < 0 && side(...q, s[0]) * side(...q, s[1]) < 0) return 0;
  return Math.min(toSeg(s[0], q), toSeg(s[1], q), toSeg(q[0], s), toSeg(q[1], s));
}

function unitsOf(v: Variant, s: LevelSettings): Unit[] {
  const out = new Map<string, Unit>();
  for (const r of Object.values(v.routes ?? {})) {
    if (r.zone) continue;
    const rad = routeRadius(v, r);
    const cable = isCable(r.system);
    // трубы одной системы сходятся к одному стояку — они на одной высоте; кабели — все вместе
    const key = `${cable ? 'cable' : r.system}/${r.line ?? ''}/${r.level}/${r.level === 'custom' ? r.levelHeight : ''}`;
    const path = routePath(v, r);
    if (r.closed && path.length) path.push(path[0]);
    const base = routeZ(r, s);
    const u: Unit = out.get(key) ?? {
      ids: [],
      // канализация лежит на полу, а не висит над ним
      base: r.level === 'floor' && r.system === 'drain' ? Math.min(base, rad) : base,
      r: 0,
      segs: [],
      drops: [],
      dir: r.level === 'floor' ? 1 : r.level === 'ceiling' ? -1 : 0,
      order: ORDER.indexOf(r.system) * 2 + (r.line ? 1 : 0),
      z: 0,
    };
    out.set(key, u);
    u.ids.push(r.id);
    if (r.system === 'drain' && r.level === 'floor') u.base = Math.max(u.base, Math.min(base, rad));
    u.r = Math.max(u.r, rad);
    for (let i = 0; i + 1 < path.length; i++) if (Math.hypot(path[i + 1].x - path[i].x, path[i + 1].y - path[i].y) > 1) u.segs.push([path[i], path[i + 1]]);
    const pts = routePoints(v, r);
    r.attach.forEach((id, i) => {
      const p = id ? v.points[id] : undefined;
      if (p) u.drops.push({ at: pts[i], z: routeEndZ(p, r, i === 0, NaN) });
    });
  }
  return [...out.values()].sort((a, b) => a.order - b.order);
}

/** Высоты, занятые для u уже уложенной трубой p: [от, до]. */
function taken(u: Unit, p: Unit): { hard: [number, number][]; soft: [number, number][] } {
  const need = u.r + p.r + GAP;
  const hard: [number, number][] = u.segs.some((a) => p.segs.some((b) => segDist(a, b) < need)) ? [[p.z - need, p.z + need]] : [];
  const soft: [number, number][] = [];
  const near = (d: Drop, segs: Seg[]) => Number.isFinite(d.z) && segs.some((q) => toSeg(d.at, q) < need);
  // спуск уже уложенной через наш участок и наш спуск через её участок
  for (const d of p.drops) if (near(d, u.segs)) soft.push([Math.min(d.z, p.z) - need, Math.max(d.z, p.z) + need]);
  for (const d of u.drops) if (near(d, p.segs)) soft.push(d.z > p.z ? [-Infinity, p.z + need] : [p.z - need, Infinity]);
  return { hard, soft };
}

const cache = new WeakMap<Variant, { key: string; z: Map<Id, number> }>();
/** Высота каждой трассы (не контура тёплого пола) от пола, мм. */
export function routeLevels(v: Variant, s: LevelSettings): Map<Id, number> {
  const key = `${s.defaultHeight}/${s.routeCeilingGap}/${s.routeFloorLevel}`;
  const hit = cache.get(v);
  if (hit?.key === key) return hit.z;
  const done: Unit[] = [];
  const z = new Map<Id, number>();
  for (const u of unitsOf(v, s)) {
    const t = done.map((p) => taken(u, p));
    const pick = (bad: [number, number][]) => {
      const free = (x: number) => x >= u.r * 0.9 && x <= s.defaultHeight - u.r * 0.9 && !bad.some(([a, b]) => x > a && x < b);
      for (let k = 0; k <= LIMIT; k += STEP) for (const sign of u.dir ? [u.dir] : [1, -1]) if (free(u.base + sign * k)) return u.base + sign * k;
      return null;
    };

    u.z = u.segs.length && t.some((q) => q.hard.length || q.soft.length) ? (pick(t.flatMap((q) => [...q.hard, ...q.soft])) ?? pick(t.flatMap((q) => q.hard)) ?? u.base) : u.base;
    done.push(u);
    for (const id of u.ids) z.set(id, u.z);
  }
  cache.set(v, { key, z });
  return z;
}

/** Путь трассы в пространстве на высоте z: со спусками к точкам и обратно. */
export function routePath3(v: Variant, r: EngRoute, z: number): P3[] {
  const pts = routePoints(v, r);
  const out: P3[] = [];
  const between = routeSegmentSamples(v, r);
  const at = (i: number): EngPoint | undefined => (r.attach[i] ? v.points[r.attach[i]!] : undefined);
  pts.forEach((q, i) => {
    const p = at(i);
    if (p && !r.zone) {
      // спуск к точке и обратно на уровень трассы
      if (i > 0) out.push({ x: q.x, y: q.y, z });
      out.push({ x: q.x, y: q.y, z: routeEndZ(p, r, i === 0, z) });
      if (i < pts.length - 1 || r.closed) out.push({ x: q.x, y: q.y, z });
    } else out.push({ x: q.x, y: q.y, z });
    for (const s of between[i] ?? []) out.push({ x: s.x, y: s.y, z });
  });
  // кольцо: возврат к первой вершине на уровне трассы (там, где начинался спуск)
  if (r.closed && !r.zone && at(0)) out.push({ x: pts[0].x, y: pts[0].y, z });
  return out;
}

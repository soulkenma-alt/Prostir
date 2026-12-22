// Столешницы: правка контура с закреплёнными сторонами и углами, вырезы, контур по шкафам.
import type { Countertop, CountertopCutout, Point } from '../../model/types';
import { resolveAppearance, type Appearance } from '../../model/materials';
import { pointInPolygon, signedArea } from '../polygon';
import { lineIntersection } from '../segment';
import { add, dist, dot, normalize, perp, scale, sub } from '../vec';

const mod = (i: number, n: number) => ((i % n) + n) % n;

/** Цвет столешницы без материала и своего цвета. */
export const CT_DEFAULT = '#b9a07a';

/** Внешний вид столешницы: материал → свой цвет → по умолчанию (одна семантика на плане и в 3D). */
export function ctAppearance(c: Pick<Countertop, 'material' | 'color'>): Appearance {
  return resolveAppearance(c.material, c.color, CT_DEFAULT);
}

export const ctPoint = (c: Pick<Countertop, 'points'>, i: number) => c.points[mod(i, c.points.length)];

/** Сторона k: начало, конец, единичное направление, наружная нормаль. */
export function ctEdge(c: Pick<Countertop, 'points'>, k: number) {
  const a = ctPoint(c, k);
  const b = ctPoint(c, k + 1);
  const d = normalize(sub(b, a));
  let out = perp(d);
  const m = scale(add(a, b), 0.5);
  if (pointInPolygon(add(m, scale(out, 1)), c.points)) out = scale(out, -1);
  return { a, b, d, out, length: dist(a, b) };
}

/** Внутренний угол при вершине i, градусы. */
export function ctAngle(c: Pick<Countertop, 'points'>, i: number): number {
  const p = ctPoint(c, i);
  const u1 = normalize(sub(ctPoint(c, i - 1), p));
  const u2 = normalize(sub(ctPoint(c, i + 1), p));
  const a = (Math.acos(Math.max(-1, Math.min(1, dot(u1, u2)))) * 180) / Math.PI;
  // выпуклая или вогнутая вершина — по знаку поворота относительно обхода
  const cross = (p.x - ctPoint(c, i - 1).x) * (ctPoint(c, i + 1).y - p.y) - (p.y - ctPoint(c, i - 1).y) * (ctPoint(c, i + 1).x - p.x);
  const convex = Math.sign(cross) === Math.sign(signedArea(c.points));
  return convex ? a : 360 - a;
}

const isRight = (c: Pick<Countertop, 'points'>, i: number) => Math.abs(Math.abs(ctAngle(c, i) - 180) - 90) < 0.06;

export function ctCornerLocked(c: Countertop, i: number, lock90: boolean): boolean {
  const l = c.cornerLocks[mod(i, c.points.length)];
  return l === 'on' || (l !== 'off' && lock90 && isRight(c, i));
}

export type CtEdit = { points: Point[] } | { error: string };

/** Не нарушены ли закрепления (длины, положения сторон, углы) после правки. */
function validate(c: Countertop, points: Point[], lock90: boolean): CtEdit {
  const next = { ...c, points };
  const n = points.length;
  for (let k = 0; k < n; k++) {
    const lk = c.edgeLocks[k];
    if (!lk) continue;
    if (lk.len && Math.abs(ctEdge(next, k).length - ctEdge(c, k).length) > 0.5) return { error: `Сторона ${k + 1} закреплена по длине` };
    if (lk.pos) {
      const e = ctEdge(c, k);
      const off = (p: Point) => Math.abs(dot(sub(p, e.a), e.out));
      if (off(points[k]) > 0.5 || off(points[mod(k + 1, n)]) > 0.5) return { error: `Сторона ${k + 1} закреплена на месте` };
    }
  }
  for (let i = 0; i < n; i++) {
    if (ctCornerLocked(c, i, lock90) && Math.abs(ctAngle(next, i) - ctAngle(c, i)) > 0.1) return { error: `Угол ${i + 1} закреплён` };
  }
  return { points };
}

/**
 * Перенос вершины. Закреплённая сторона держит вершину на своей линии.
 * Если угол в вершине или у соседа закреплён — сосед скользит по своей второй стороне,
 * и угол сохраняется (прямоугольник остаётся прямоугольником).
 */
export function ctMoveVertex(c: Countertop, i: number, target: Point, lock90: boolean): CtEdit {
  const n = c.points.length;
  const prevEdge = mod(i - 1, n);
  const nextEdge = i;
  const lockPrev = c.edgeLocks[prevEdge]?.pos;
  const lockNext = c.edgeLocks[nextEdge]?.pos;
  if (lockPrev && lockNext) return { error: 'Вершина между двумя закреплёнными сторонами' };
  let p = target;
  for (const [locked, k] of [
    [lockPrev, prevEdge],
    [lockNext, nextEdge],
  ] as const) {
    if (!locked) continue;
    const e = ctEdge(c, k);
    p = add(e.a, scale(e.d, dot(sub(p, e.a), e.d)));
  }
  const pts = [...c.points];
  pts[i] = p;
  const iLocked = ctCornerLocked(c, i, lock90);
  for (const [j, y, edge] of [
    [mod(i + 1, n), mod(i + 2, n), nextEdge],
    [mod(i - 1, n), mod(i - 2, n), prevEdge],
  ] as const) {
    if (!(iLocked || ctCornerLocked(c, j, lock90))) continue;
    if (c.edgeLocks[edge]?.pos) continue; // вершина уже на линии этой стороны, сосед стоит
    const pj = c.points[j];
    const py = c.points[y];
    const hit = lineIntersection(p, sub(pj, c.points[i]), py, sub(pj, py));
    if (hit) pts[j] = hit;
  }
  return validate(c, pts, lock90);
}

/** Сдвиг стороны k параллельно себе на offset (наружу > 0); соседние стороны удлиняются/укорачиваются. */
export function ctMoveEdge(c: Countertop, k: number, offset: number, lock90: boolean): CtEdit {
  if (c.edgeLocks[k]?.pos) return { error: `Сторона ${k + 1} закреплена на месте` };
  const n = c.points.length;
  const e = ctEdge(c, k);
  const shift = scale(e.out, offset);
  const pts = [...c.points];
  const ia = mod(k, n);
  const ib = mod(k + 1, n);
  for (const [idx, far] of [
    [ia, mod(k - 1, n)],
    [ib, mod(k + 2, n)],
  ] as const) {
    const p = c.points[idx];
    const f = c.points[far];
    pts[idx] = lineIntersection(add(p, shift), e.d, f, sub(p, f)) ?? add(p, shift);
  }
  return validate(c, pts, lock90);
}

/** Длина стороны k: двигается соседняя сторона у конца (или у начала, если конец не может). */
export function ctSetEdgeLength(c: Countertop, k: number, length: number, lock90: boolean, from: 'auto' | 'start' | 'end' = 'auto'): CtEdit {
  const e = ctEdge(c, k);
  const delta = length - e.length;
  if (Math.abs(delta) < 0.01) return { points: c.points };
  const tryEnd = (): CtEdit => {
    const ne = ctEdge(c, k + 1);
    const cosA = dot(e.d, ne.out);
    if (Math.abs(cosA) < 0.2) return { error: 'Соседняя сторона почти продолжает эту' };
    return ctMoveEdge(c, k + 1, delta * cosA, lock90);
  };
  const tryStart = (): CtEdit => {
    const pe = ctEdge(c, k - 1);
    const cosA = dot(scale(e.d, -1), pe.out);
    if (Math.abs(cosA) < 0.2) return { error: 'Соседняя сторона почти продолжает эту' };
    return ctMoveEdge(c, k - 1, delta * cosA, lock90);
  };
  if (from === 'end') return tryEnd();
  if (from === 'start') return tryStart();
  const r = tryEnd();
  return 'error' in r ? (() => {
    const r2 = tryStart();
    return 'error' in r2 ? r : r2;
  })() : r;
}

/** Перенос всей столешницы (нельзя, если есть закреплённые стороны). */
export function ctTranslate(c: Countertop, d: Point): CtEdit {
  if (c.edgeLocks.some((l) => l?.pos)) return { error: 'У столешницы есть закреплённые стороны' };
  return { points: c.points.map((p) => add(p, d)) };
}

/** Добавить вершину на стороне k в точке p (сторона делится на две). */
export function ctInsertVertex(c: Countertop, k: number, p: Point): Countertop {
  const e = ctEdge(c, k);
  const t = dot(sub(p, e.a), e.d);
  const at = add(e.a, scale(e.d, Math.max(1, Math.min(e.length - 1, t))));
  const points = [...c.points.slice(0, k + 1), at, ...c.points.slice(k + 1)];
  const lk = c.edgeLocks[k] ?? {};
  const edgeLocks = [...c.edgeLocks.slice(0, k), { pos: lk.pos }, { pos: lk.pos }, ...c.edgeLocks.slice(k + 1)];
  const cornerLocks = [...c.cornerLocks.slice(0, k + 1), null, ...c.cornerLocks.slice(k + 1)];
  const cutouts = c.cutouts.map((x) =>
    x.edge > k ? { ...x, edge: x.edge + 1 } : x.edge === k && x.along > t ? { ...x, edge: k + 1, along: x.along - t } : x,
  );
  return { ...c, points, edgeLocks, cornerLocks, cutouts };
}

/** Удалить вершину i (соседние стороны сливаются). */
export function ctRemoveVertex(c: Countertop, i: number): Countertop | null {
  const n = c.points.length;
  if (n <= 3) return null;
  const points = c.points.filter((_, j) => j !== i);
  const prev = mod(i - 1, n);
  // стороны prev и i сливаются в одну (её индекс в новом массиве — prev, если i > 0)
  const edgeLocks = c.edgeLocks.filter((_, j) => j !== i).map((l, j) => (j === mod(i - 1, n - 1) ? {} : l));
  const cornerLocks = c.cornerLocks.filter((_, j) => j !== i);
  const merged = mod(i - 1, n - 1);
  const lenPrev = ctEdge(c, prev).length;
  const cutouts = c.cutouts.map((x) => {
    if (x.edge === prev) return { ...x, edge: merged };
    if (x.edge === i) return { ...x, edge: merged, along: x.along + lenPrev };
    return { ...x, edge: x.edge > i ? x.edge - 1 : x.edge };
  });
  return { ...c, points, edgeLocks, cornerLocks, cutouts };
}

/** Контур выреза в мировых координатах. */
export function cutoutPolygon(c: Pick<Countertop, 'points'>, x: CountertopCutout): Point[] {
  const e = ctEdge(c, x.edge);
  const inward = scale(e.out, -1);
  if (x.shape === 'round') {
    const r = x.width / 2;
    const center = add(add(e.a, scale(e.d, x.along)), scale(inward, x.inset + r));
    return Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2;
      return { x: center.x + r * Math.cos(a), y: center.y + r * Math.sin(a) };
    });
  }
  const c0 = add(add(e.a, scale(e.d, x.along)), scale(inward, x.inset + x.depth / 2));
  if (x.shape === 'oval')
    return Array.from({ length: 32 }, (_, i) => {
      const a = (i / 32) * Math.PI * 2;
      return add(add(c0, scale(e.d, (x.width / 2) * Math.cos(a))), scale(inward, (x.depth / 2) * Math.sin(a)));
    });
  const hw = scale(e.d, x.width / 2);
  const hd = scale(inward, x.depth / 2);
  return [sub(sub(c0, hw), hd), sub(add(c0, hw), hd), add(add(c0, hw), hd), add(sub(c0, hw), hd)];
}

/** Мойка «вровень со столешницей»: уступ под борт (фрезеровка) — контур выреза, расширенный на ширину борта. */
export const FLUSH_REBATE = 15;
export const FLUSH_DEPTH = 7;
export function rebatePolygon(c: Pick<Countertop, 'points'>, x: CountertopCutout): Point[] | null {
  if (x.kind !== 'sink' || x.mount !== 'flush') return null;
  const r = FLUSH_REBATE;
  return cutoutPolygon(c, { ...x, width: x.width + 2 * r, depth: x.depth + 2 * r, inset: x.inset - r });
}

/** Ближайшая к точке сторона и расстояние до неё. */
export function nearestEdge(c: Pick<Countertop, 'points'>, p: Point): { k: number; d: number; t: number } {
  let best = { k: 0, d: Infinity, t: 0 };
  for (let k = 0; k < c.points.length; k++) {
    const e = ctEdge(c, k);
    const t = Math.max(0, Math.min(e.length, dot(sub(p, e.a), e.d)));
    const d = dist(p, add(e.a, scale(e.d, t)));
    if (d < best.d) best = { k, d, t };
  }
  return best;
}

/**
 * Объединение прямоугольников со сторонами по осям плана (шкафы под столешницей) —
 * контуры объединения. Повёрнутые не по осям не поддерживаются (вернётся пусто).
 */
export function orthoUnion(rects: Point[][]): Point[][] {
  const q = (v: number) => Math.round(v * 10) / 10;
  const boxes = rects.map((r) => ({
    x0: q(Math.min(...r.map((p) => p.x))),
    x1: q(Math.max(...r.map((p) => p.x))),
    y0: q(Math.min(...r.map((p) => p.y))),
    y1: q(Math.max(...r.map((p) => p.y))),
  }));
  const xs = [...new Set(boxes.flatMap((b) => [b.x0, b.x1]))].sort((a, b) => a - b);
  const ys = [...new Set(boxes.flatMap((b) => [b.y0, b.y1]))].sort((a, b) => a - b);
  const W = xs.length - 1;
  const H = ys.length - 1;
  if (W < 1 || H < 1) return [];
  const filled = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= W || j >= H) return false;
    const cx = (xs[i] + xs[i + 1]) / 2;
    const cy = (ys[j] + ys[j + 1]) / 2;
    return boxes.some((b) => cx > b.x0 && cx < b.x1 && cy > b.y0 && cy < b.y1);
  };
  // направленные рёбра границы (заполненное — слева по ходу в координатах сетки)
  const key = (i: number, j: number) => `${i},${j}`;
  const next = new Map<string, [number, number]>();
  for (let i = 0; i < W; i++)
    for (let j = 0; j < H; j++) {
      if (!filled(i, j)) continue;
      if (!filled(i, j - 1)) next.set(key(i, j), [i + 1, j]);
      if (!filled(i + 1, j)) next.set(key(i + 1, j), [i + 1, j + 1]);
      if (!filled(i, j + 1)) next.set(key(i + 1, j + 1), [i, j + 1]);
      if (!filled(i - 1, j)) next.set(key(i, j + 1), [i, j]);
    }
  const loops: Point[][] = [];
  const seen = new Set<string>();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop: [number, number][] = [];
    let cur = start;
    for (let guard = 0; guard < 100000 && !seen.has(cur); guard++) {
      seen.add(cur);
      const [i, j] = cur.split(',').map(Number);
      loop.push([i, j]);
      const nx = next.get(cur);
      if (!nx) break;
      cur = key(nx[0], nx[1]);
    }
    // убираем точки на прямой
    const pts = loop.map(([i, j]) => ({ x: xs[i], y: ys[j] }));
    const simple = pts.filter((p, idx) => {
      const a = pts[mod(idx - 1, pts.length)];
      const b = pts[mod(idx + 1, pts.length)];
      return Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) > 1e-6;
    });
    if (simple.length >= 3) loops.push(simple);
  }
  return loops;
}

/** Новая столешница из контура. */
export function makeCountertop(id: string, points: Point[], name = 'Столешница'): Countertop {
  return {
    id,
    name,
    points,
    thickness: 38,
    elevation: 850,
    edgeLocks: points.map(() => ({})),
    cornerLocks: points.map(() => null),
    cutouts: [],
  };
}

/** Площадь, мм². */
export const ctArea = (c: Pick<Countertop, 'points'>) => Math.abs(signedArea(c.points));

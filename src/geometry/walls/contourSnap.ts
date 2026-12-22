// Прилипание и выравнивание контуров на плане (20.12.2026): балки, короба, перепады пола и потолка. Без React/Konva.
import polygonClipping, { type MultiPolygon } from 'polygon-clipping';
import type { DuctBox, Id, Point, Variant } from '../../model/types';
import { isSolidWall } from '../../model/wallKind';
import { boxPolygon } from './boxes';
import { getDerived } from '../derived';
import type { SnapLine } from '../furniture/furnitureSnap';
import { pointInPolygon, signedArea } from '../polygon';
import { add, dist, dot, normalize, perp, scale, sub } from '../vec';

type Ring = [number, number][];
const ring = (pts: Point[]): Ring => [...pts, pts[0]].map((p) => [p.x, p.y]);
const toPts = (r: Ring): Point[] => r.slice(0, -1).map(([x, y]) => ({ x, y }));
const ringArea = (r: Ring) => Math.abs(signedArea(toPts(r)));
const areaMp = (mp: MultiPolygon) => mp.reduce((s, p) => s + p.reduce((t, r, i) => t + (i ? -1 : 1) * ringArea(r), 0), 0);

/** Тела стен (без границ и демонтажа). */
export const wallPolygons = (v: Variant): Point[][] => [...getDerived(v).geom.walls.values()].filter((g) => isSolidWall(g.wall) && g.polygon.length >= 3).map((g) => g.polygon);

/** Углы стен, коробов, колонн, балок и контуров перепадов — к ним прилипают точки и края. */
export function planCorners(v: Variant, skip?: Set<Id>): Point[] {
  return [...faceCorners(v, skip), ...Object.values(v.nodes).map((n) => ({ x: n.x, y: n.y }))];
}

/** То же без узлов стен (узел может быть посреди торца). */
function faceCorners(v: Variant, skip?: Set<Id>): Point[] {
  const out = wallPolygons(v).flat();
  for (const b of Object.values(v.boxes)) if (!skip?.has(b.id) && !b.round) out.push(...boxPolygon(b));
  for (const z of Object.values(v.levelZones ?? {})) if (!skip?.has(z.id)) out.push(...z.contour);
  return out;
}

const rotate = (p: Point, a: number): Point => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });

/** Направление осей комнаты (−45…45°, рад): по самой длинной стороне контура. */
export function contourAxis(poly: Point[]): number {
  let best = 0;
  let a = 0;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    if (dist(p, q) > best) {
      best = dist(p, q);
      a = Math.atan2(q.y - p.y, q.x - p.x);
    }
  });
  return a - Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
}

/**
 * Почти ровные стороны — ровно по осям (до tolDeg градусов). Вершина на углу стены стоит, двигается свободная;
 * обе вершины на углах стен — сторона остаётся косой (такие стены и есть).
 */
export function squareContour(points: Point[], corners: Point[], axis = 0, tolDeg = 3): Point[] {
  const n = points.length;
  if (n < 3) return points;
  const hard = points.map((p) => corners.some((c) => dist(c, p) < 1));
  const q = points.map((p) => rotate(p, -axis));
  const tol = Math.tan((tolDeg * Math.PI) / 180);
  for (const [c, o] of [
    ['x', 'y'],
    ['y', 'x'],
  ] as const) {
    const before = q.map((p) => ({ ...p }));
    const group = q.map((_, i) => i);
    const root = (i: number): number => (group[i] === i ? i : root(group[i]));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const off = Math.abs(before[i][c] - before[j][c]);
      if (off > Math.abs(before[i][o] - before[j][o]) * tol) continue;
      if (off > 1 && hard[i] && hard[j]) continue;
      group[root(i)] = root(j);
    }
    const sets = new Map<number, number[]>();
    q.forEach((_, i) => sets.set(root(i), [...(sets.get(root(i)) ?? []), i]));
    for (const ids of sets.values()) {
      if (ids.length < 2) continue;
      const on = ids.filter((i) => hard[i]);
      const src = on.length ? on : ids;
      // свободные вершины — вровень с вершиной на углу стены (нет таких — посередине)
      const value = on.length ? before[on[0]][c] : src.reduce((s, i) => s + before[i][c], 0) / src.length;
      for (const i of ids) if (!hard[i]) q[i] = { ...q[i], [c]: value };
    }
  }
  return q.map((p) => rotate(p, axis));
}

/** Контур без частей внутри стен (наибольший кусок). */
export function outsideWalls(v: Variant, poly: Point[]): Point[] {
  const walls = wallPolygons(v).map((w) => [ring(w)]);
  if (!walls.length || poly.length < 3) return poly;
  const parts = polygonClipping
    .difference([ring(poly)], ...walls)
    .map((p) => toPts(p[0] as Ring))
    .sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
  return parts[0]?.length >= 3 ? parts[0] : poly;
}

type Strip = Pick<DuctBox, 'x' | 'y' | 'rotation' | 'width' | 'depth'>;

/** Почти вдоль или поперёк стены рядом (до 5°) — ровно: точки у углов редко стоят точно друг против друга. */
function straightened(v: Variant, a: Point, b: Point): Point {
  const L = dist(a, b);
  const u = normalize(sub(b, a));
  let best: Point | null = null;
  let bd = Math.sin((5 * Math.PI) / 180);
  for (const poly of wallPolygons(v))
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length];
      if (dist(p, q) < 50 || Math.min(dist(p, a), dist(q, a), dist(p, b), dist(q, b)) > L + 2000) return;
      const w = normalize(sub(q, p));
      for (const d of [w, perp(w)]) {
        const off = Math.abs(dot(perp(d), u));
        if (off < bd - 1e-6) [best, bd] = [dot(d, u) < 0 ? scale(d, -1) : d, off];
      }
    });
  return best ? add(a, scale(best, dot(sub(b, a), best))) : b;
}

/**
 * Балка между двумя точками. Ось — по точкам; вбок сдвигается так, чтобы край встал на грань или угол стены (колонны)
 * рядом и чтобы балка не заходила в стену; концы, попавшие в стену, обрезаются по её грани. free — без выравнивания направления.
 */
export function beamFit(v: Variant, a: Point, b: Point, width: number, tol: number, free = false): Strip | null {
  const b0 = b;
  if (!free) b = straightened(v, a, b);
  const L0 = dist(a, b);
  if (L0 < 20) return null;
  const u = normalize(sub(b, a));
  const n = perp(u);
  const at = (t: number, s: number) => add(add(a, scale(u, t)), scale(n, s));
  const quad = (s: number, t0 = 0, t1 = L0) => [at(t0, s - width / 2), at(t1, s - width / 2), at(t1, s + width / 2), at(t0, s + width / 2)];
  // только стены рядом с балкой
  const near = (poly: Point[]) => {
    const q = poly.map((p) => ({ t: dot(sub(p, a), u), s: dot(sub(p, a), n) }));
    const lim = width * 1.5 + tol;
    return Math.max(...q.map((p) => p.t)) > -lim && Math.min(...q.map((p) => p.t)) < L0 + lim && Math.max(...q.map((p) => p.s)) > -lim && Math.min(...q.map((p) => p.s)) < lim;
  };
  const walls = wallPolygons(v).filter(near);
  const solids = [
    ...walls,
    ...Object.values(v.boxes)
      .filter((x) => x.role === 'column')
      .map(boxPolygon),
  ];
  const body = walls.length ? polygonClipping.union([ring(walls[0])], ...walls.slice(1).map((w) => [ring(w)])) : null;
  const shifts = new Set<number>([0]);
  /** Сдвиги, при которых край балки — по углу, на котором щёлкнули. */
  const picked = new Map<number, number>();
  // начало посреди торца стены — балка по её оси
  if (Object.values(v.nodes).some((q) => dist(q, a) < 5)) picked.set(0, 5.5);
  // вдоль грани стены или колонны — краем по этой грани
  for (const poly of solids)
    poly.forEach((p, i) => {
      const [d, e] = [sub(p, a), sub(poly[(i + 1) % poly.length], a)];
      const s = dot(d, n);
      if (Math.abs(s - dot(e, n)) > 1 || Math.max(dot(d, u), dot(e, u)) < 1 || Math.min(dot(d, u), dot(e, u)) > L0 - 1) return;
      for (const k of [width / 2, -width / 2]) if (Math.abs(s) < 5 || Math.abs(s + k) <= tol) shifts.add(Math.round((s + k) * 10) / 10);
    });
  for (const c of faceCorners(v)) {
    const t = dot(sub(c, a), u);
    const s = dot(sub(c, a), n);
    if (t < -tol || t > L0 + tol) continue;
    if (dist(c, b0) < 5) for (const k of [width / 2, -width / 2]) shifts.add(Math.round((s + k) * 10) / 10);
    // точка поставлена на этот угол (или линия идёт вдоль грани) — балка целиком по одну сторону от него
    const onAxis = Math.abs(s) < 5;
    const clicked = dist(c, a) < 5 ? 4 : dist(c, b0) < 5 ? 2 : 0;
    for (const k of [width / 2, -width / 2]) {
      const x = Math.round((s + k) * 10) / 10;
      if (onAxis || Math.abs(s + k) <= tol) shifts.add(x);
      if (clicked) picked.set(x, Math.max(clicked, picked.get(x) ?? 0));
    }
  }
  // участки у концов балки, занятые стеной больше чем на 2 мм ширины
  const ends = (mp: MultiPolygon) => {
    let [t0, t1] = [0, L0];
    for (const p of mp) {
      if (ringArea(p[0] as Ring) < 50) continue;
      const r = toPts(p[0] as Ring).map((q) => ({ t: dot(sub(q, a), u), s: dot(sub(q, a), n) }));
      if (Math.max(...r.map((q) => q.s)) - Math.min(...r.map((q) => q.s)) <= 2) continue;
      const lo = Math.min(...r.map((q) => q.t));
      const hi = Math.max(...r.map((q) => q.t));
      if (lo < 1 && hi < L0 * 0.6) t0 = Math.max(t0, hi);
      if (hi > L0 - 1 && lo > L0 * 0.4) t1 = Math.min(t1, lo);
    }
    return [t0, t1];
  };
  // опора: какая часть торцов лежит на стенах и колоннах
  const support = (s: number, t0: number, t1: number) => {
    let k = 0;
    for (let i = 0; i < 9; i++) {
      const y = s - width / 2 + ((i + 0.5) / 9) * width;
      for (const t of [t0 - 3, t1 + 3]) if (solids.some((w) => pointInPolygon(at(t, y), w))) k++;
    }
    return k;
  };
  let best: { s: number; t0: number; t1: number; score: number } | null = null;
  for (const s of shifts) {
    const mp = body ? polygonClipping.intersection([ring(quad(s))], body) : [];
    const [t0, t1] = ends(mp);
    if (t1 - t0 < 20) continue;
    const inside = mp.length ? areaMp(polygonClipping.intersection(mp, [ring(quad(s, t0, t1))])) : 0;
    const score = (inside / (width * L0)) * 1000 - support(s, t0, t1) - (s ? 1.5 : 0) - (picked.get(s) ?? 0) + Math.abs(s) / 1e4;
    if (!best || score < best.score - 1e-9) best = { s, t0, t1, score };
  }
  if (!best) return null;
  const m = at((best.t0 + best.t1) / 2, best.s);
  return { x: m.x, y: m.y, rotation: ((Math.atan2(u.y, u.x) * 180) / Math.PI + 360) % 360, width: best.t1 - best.t0, depth: width };
}

/** Прямоугольный короб / балка: края — вровень с ближними углами стен и колонн (по осям, где он ещё не прижат). */
export function alignEdges(v: Variant, b: DuctBox, exclude: Set<Id>, tol: number, lines: SnapLine[] = []): DuctBox {
  if (b.round) return b;
  const corners = planCorners(v, exclude);
  let at: Point = { x: b.x, y: b.y };
  const r = (b.rotation * Math.PI) / 180;
  const axes = [
    { u: { x: Math.cos(r), y: Math.sin(r) }, half: b.width / 2, side: b.depth / 2 },
    { u: { x: -Math.sin(r), y: Math.cos(r) }, half: b.depth / 2, side: b.width / 2 },
  ];
  for (const { u, half, side } of axes) {
    const n = perp(u);
    // край уже на грани стены или короба — по этой оси не сдвигаем
    const held = lines.some((l) => {
      const [p, q] = [sub(l.a, at), sub(l.b, at)];
      if (Math.abs(dot(sub(p, q), u)) > 1 || Math.abs(Math.abs(dot(p, u)) - half) > 0.5) return false;
      return Math.max(dot(p, n), dot(q, n)) > -side && Math.min(dot(p, n), dot(q, n)) < side;
    });
    if (held) continue;
    let best: number | null = null;
    for (const c of corners) {
      const d = sub(c, at);
      if (Math.abs(dot(d, n)) > side + tol) continue;
      for (const e of [half, -half]) {
        const s = dot(d, u) - e;
        if (Math.abs(s) <= tol && (best === null || Math.abs(s) < Math.abs(best))) best = s;
      }
    }
    if (best) at = add(at, scale(u, best));
  }
  return { ...b, x: at.x, y: at.y };
}

/** Примыкающие короба одного вида и высоты — одним контуром; null — не соприкасаются или получается дыра. */
export function unionBoxes(boxes: DuctBox[]): Point[] | null {
  if (boxes.length < 2) return null;
  const [f] = boxes;
  if (boxes.some((b) => b.round || b.role !== f.role || (b.elevation ?? 0) !== (f.elevation ?? 0) || b.height !== f.height)) return null;
  const mp = polygonClipping.union([ring(boxPolygon(f))], ...boxes.slice(1).map((b) => [ring(boxPolygon(b))]));
  if (mp.length !== 1 || mp[0].length !== 1) return null;
  const pts = toPts(mp[0][0] as Ring);
  // без лишних точек на прямых
  const out = pts.filter((p, i) => {
    const a = pts[(i - 1 + pts.length) % pts.length];
    const c = pts[(i + 1) % pts.length];
    return Math.abs(dot(normalize(perp(sub(c, a))), sub(p, a))) > 0.5;
  });
  return signedArea(out) < 0 ? out.reverse() : out;
}

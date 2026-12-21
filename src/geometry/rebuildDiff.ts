// Демонтаж / монтаж (ТЗ 29.11.2026, п. 16): сравнение исходной планировки с вариантом по ГЕОМЕТРИИ, а не по id стен.
// Стены: объединение тел (с узлами-ступицами) исходной B и варианта V; демонтаж = B − V, монтаж = V − B.
// Разделение стены без изменения формы даёт пустой дифф; один и тот же объём не считается дважды (участок отдаётся первой стене).
// Проёмы: в плоскости стены (s вдоль стены, z по высоте) — пробить = новый прямоугольник − прежние, заделать = прежний − новые;
// только там, где стена есть в обоих состояниях (снесённая/новая стена уже учтена в стенах — с вычетом пустот проёмов).
// Условные границы (virtual) не стены; помеченные «демонтаж» стены варианта считаются отсутствующими.
import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import { openingTotalWidth, openingName } from '../model/items';
import type { Id, Point, Variant, WallKind } from '../model/types';
import { isSolidWall } from '../model/wallKind';
import { computeWallGeometry, type WallGeometry } from './walls/joints';
import { openingGeom, wallPoint, type OpeningGeom } from './walls/openings';
import { openingOutline, polyArea as outlineArea, signedArea } from './walls/openingProfile';
import { cross, dot, normalize, sub } from './vec';

export interface WallPiece {
  /** Стена, к которой отнесён участок (в исходной — для демонтажа, в варианте — для монтажа). */
  wallId: Id;
  kind: WallKind;
  thickness: number;
  height: number;
  /** Участок в плане (многоугольники с отверстиями, мм). */
  polys: Point[][][];
  /** Площадь в плане, мм². */
  area: number;
  /** Длина вдоль стены ≈ площадь / толщина, мм. */
  length: number;
  /** Объём с вычетом пустот проёмов, мм³. */
  volume: number;
}

export interface OpeningChange {
  type: 'cut' | 'fill';
  /** Новый проём / расширение (cut), заделка / сужение (fill). */
  reason: 'new' | 'resize' | 'removed';
  openingId: Id;
  /** Чей проём: для cut — варианта, для fill — исходной. */
  label: string;
  /** Место в плане (вырез проёма в теле стены). */
  plan: Point[];
  /** Площадь в плоскости стены, мм², и объём, мм³. */
  area: number;
  volume: number;
  thickness: number;
  bearing: boolean;
}

export interface RebuildDiff {
  demolish: WallPiece[];
  mount: WallPiece[];
  cuts: OpeningChange[];
  fills: OpeningChange[];
  /** Затронуты несущие стены (нужно согласование с конструктором). */
  bearingTouched: boolean;
  empty: boolean;
}

/** Участок тоньше этого (мм, «средняя ширина» = 2·площадь/периметр) — шум совпадающих граней, не стройка. */
const SLIVER = 3;
/** Изменение проёма меньше этой площади (мм²) в плоскости стены не считается. */
const MIN_OPENING_AREA = 100 * 100;

const toRing = (pts: Point[]): [number, number][] => {
  const r = pts.map((p) => [p.x, p.y] as [number, number]);
  if (r.length && (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1])) r.push([r[0][0], r[0][1]]);
  return r;
};
const ringArea = (r: [number, number][]) => {
  let s = 0;
  for (let i = 0; i + 1 < r.length; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return Math.abs(s) / 2;
};
const ringPerim = (r: [number, number][]) => {
  let s = 0;
  for (let i = 0; i + 1 < r.length; i++) s += Math.hypot(r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1]);
  return s;
};
const polyArea = (p: Polygon) => p.reduce((s, r, i) => s + (i === 0 ? ringArea(r) : -ringArea(r)), 0);
const mpArea = (m: MultiPolygon) => m.reduce((s, p) => s + polyArea(p), 0);
/** Без тонких полосок-шумов. */
const solidParts = (m: MultiPolygon): MultiPolygon => m.filter((p) => {
  const a = polyArea(p);
  return a > 1 && (2 * a) / Math.max(1, ringPerim(p[0])) >= SLIVER;
});
const toPoints = (m: MultiPolygon): Point[][][] => m.map((p) => p.map((r) => r.slice(0, -1).map(([x, y]) => ({ x, y }))));

interface Body {
  id: Id;
  kind: WallKind;
  thickness: number;
  height: number;
  poly: Polygon;
}

/** Тела настоящих стен варианта (с узлами-ступицами, отнесёнными к первой стене узла). */
function bodies(v: Variant, g: WallGeometry): Body[] {
  const out: Body[] = [];
  for (const wg of g.walls.values()) {
    const w = wg.wall;
    if (!isSolidWall(w) || wg.polygon.length < 3) continue;
    out.push({ id: w.id, kind: w.kind, thickness: w.thickness, height: w.height, poly: [toRing(wg.polygon)] });
  }
  for (const h of g.hubs) {
    const owner = (g.nodeEdges.get(h.nodeId) ?? []).map((e) => v.walls[e.wallId]).find((w) => w && isSolidWall(w));
    if (owner && h.polygon.length >= 3) out.push({ id: owner.id, kind: owner.kind, thickness: owner.thickness, height: owner.height, poly: [toRing(h.polygon)] });
  }
  return out;
}

const union = (ps: Polygon[]): MultiPolygon => (ps.length ? polygonClipping.union(ps[0], ...ps.slice(1)) : []);

/** Участки области D, разложенные по стенам (каждый кусок — первой стене, которая его накрывает). */
function piecesBy(D: MultiPolygon, list: Body[], openings: OpeningGeom[]): WallPiece[] {
  let rest = D;
  const byWall = new Map<Id, { b: Body; m: MultiPolygon }>();
  for (const b of list) {
    if (!rest.length) break;
    const part = polygonClipping.intersection(rest, b.poly);
    if (!part.length) continue;
    rest = polygonClipping.difference(rest, b.poly);
    const prev = byWall.get(b.id);
    byWall.set(b.id, { b, m: prev ? polygonClipping.union(prev.m, part) : part });
  }
  const out: WallPiece[] = [];
  for (const { b, m } of byWall.values()) {
    const keep = solidParts(m);
    if (!keep.length) continue;
    const area = mpArea(keep);
    // пустоты проёмов этого состояния внутри участка — не объём стены
    let voids = 0;
    for (const og of openings) {
      const a = mpArea(polygonClipping.intersection(keep, [toRing(og.cut)]));
      if (a > 0) voids += a * voidHeight(og, b.height);
    }
    out.push({ wallId: b.id, kind: b.kind, thickness: b.thickness, height: b.height, polys: toPoints(keep), area, length: area / Math.max(1, b.thickness), volume: Math.max(0, area * b.height - voids) });
  }
  return out;
}

/** Сколько высоты стены в среднем занимает проём над единицей площади его выреза на плане (отверстие — по контуру, ниша — на свою глубину). */
function voidHeight(og: OpeningGeom, wallH: number): number {
  const o = og.opening;
  if (o.kind !== 'hole') return Math.min(o.height, wallH);
  const t = og.wall.wall.thickness;
  const part = o.cut?.kind === 'recess' ? Math.min(1, o.cut.depth / Math.max(1, t)) : 1;
  return (outlineArea(openingOutline(o)) / Math.max(1, o.width)) * part;
}

/** Проём в плоскости стены-ориентира: s — вдоль её направления (от общей точки), z — высота. Отверстие и арка — по контуру формы. */
function elevRect(og: OpeningGeom, origin: Point, dir: Point): Polygon {
  const o = og.opening;
  if (o.kind === 'hole' || (o.kind === 'passage' && o.shape && o.shape !== 'rect')) {
    const mid = (og.oMin + og.oMax) / 2;
    const pts = openingOutline(o).map((p) => ({ x: dot(sub(wallPoint(og, og.s0 + p.x, mid), origin), dir), y: p.y }));
    return [toRing(signedArea(pts) < 0 ? pts.reverse() : pts)];
  }
  const c = dot(sub(midOf(og), origin), dir);
  const w = openingTotalWidth(o);
  const z0 = o.sill;
  const z1 = o.sill + o.height;
  return [toRing([
    { x: c - w / 2, y: z0 },
    { x: c + w / 2, y: z0 },
    { x: c + w / 2, y: z1 },
    { x: c - w / 2, y: z1 },
  ])];
}
const midOf = (og: OpeningGeom): Point => {
  const s = (og.s0 + og.s1) / 2;
  return { x: og.wall.a.x + og.dir.x * s, y: og.wall.a.y + og.dir.y * s };
};

/** Проёмы на одной линии стены и перекрываются по длине — сравниваются как изменения одного проёма. */
function sameLine(a: OpeningGeom, b: OpeningGeom): boolean {
  if (Math.abs(cross(a.dir, b.dir)) > 0.01) return false;
  const off = Math.abs(cross(a.dir, sub(midOf(b), midOf(a))));
  if (off > Math.max(a.wall.wall.thickness, b.wall.wall.thickness)) return false;
  const sa = dot(midOf(a), a.dir);
  const sb = dot(midOf(b), a.dir);
  const ha = openingTotalWidth(a.opening) / 2;
  const hb = openingTotalWidth(b.opening) / 2;
  return sa - ha < sb + hb && sb - hb < sa + ha;
}


function openingChanges(type: 'cut' | 'fill', mine: OpeningGeom[], other: OpeningGeom[], wallsHere: MultiPolygon): OpeningChange[] {
  const out: OpeningChange[] = [];
  for (const og of mine) {
    // проём должен стоять в стене, которая есть и в другом состоянии: иначе он часть новой / снесённой стены
    const inWall = mpArea(polygonClipping.intersection(wallsHere, [toRing(og.cut)]));
    if (inWall < 0.5 * Math.max(1, mpArea([[toRing(og.cut)]]))) continue;
    const dir = normalize(og.dir);
    const origin = og.wall.a;
    const near = other.filter((x) => sameLine(og, x));
    const mineRect = elevRect(og, origin, dir);
    const diff = near.length ? polygonClipping.difference(mineRect, ...near.map((x) => elevRect(x, origin, dir))) : [mineRect];
    const area = mpArea(diff);
    if (area < MIN_OPENING_AREA) continue;
    // ниша вынимает только свою глубину
    const t = og.opening.cut?.kind === 'recess' ? Math.min(og.opening.cut.depth, og.wall.wall.thickness) : og.wall.wall.thickness;
    out.push({
      type,
      reason: near.length ? 'resize' : type === 'cut' ? 'new' : 'removed',
      openingId: og.opening.id,
      label: openingName(og.opening),
      plan: og.cut,
      area,
      volume: area * t,
      thickness: t,
      bearing: og.wall.wall.kind === 'bearing',
    });
  }
  return out;
}

const cache = new WeakMap<Variant, WeakMap<Variant, RebuildDiff>>();

/** Демонтаж и монтаж: что изменилось в варианте plan относительно исходной base. */
export function rebuildDiff(base: Variant, plan: Variant): RebuildDiff {
  let m = cache.get(plan);
  const hit = m?.get(base);
  if (hit) return hit;
  const gb = computeWallGeometry(base);
  const gp = computeWallGeometry(plan);
  const bb = bodies(base, gb);
  const bp = bodies(plan, gp);
  const B = union(bb.map((b) => b.poly));
  const P = union(bp.map((b) => b.poly));
  const ob = Object.values(base.openings ?? {}).map((o) => openingGeom(gb, o)).filter((x): x is OpeningGeom => !!x && isSolidWall(x.wall.wall));
  const op = Object.values(plan.openings ?? {}).map((o) => openingGeom(gp, o)).filter((x): x is OpeningGeom => !!x && isSolidWall(x.wall.wall));
  const demolish = piecesBy(polygonClipping.difference(B, P), bb, ob);
  const mount = piecesBy(polygonClipping.difference(P, B), bp, op);
  // проёмы — только в стенах, которые есть в обоих состояниях
  const both = polygonClipping.intersection(B, P);
  const cuts = openingChanges('cut', op, ob, both);
  const fills = openingChanges('fill', ob, op, both);
  const diff: RebuildDiff = {
    demolish,
    mount,
    cuts,
    fills,
    bearingTouched: demolish.some((p) => p.kind === 'bearing') || cuts.some((c) => c.bearing),
    empty: !demolish.length && !mount.length && !cuts.length && !fills.length,
  };
  if (!m) cache.set(plan, (m = new WeakMap()));
  m.set(base, diff);
  return diff;
}

/** Итоги для панели: длины в м, площади в м², объёмы в м³. */
export function diffTotals(d: RebuildDiff) {
  const sum = (xs: { volume: number }[]) => xs.reduce((s, x) => s + x.volume, 0) / 1e9;
  const len = (xs: WallPiece[]) => xs.reduce((s, x) => s + x.length, 0) / 1000;
  return {
    demolishLength: len(d.demolish),
    demolishVolume: sum(d.demolish) + sum(d.cuts),
    mountLength: len(d.mount),
    mountVolume: sum(d.mount) + sum(d.fills),
    cuts: d.cuts.length,
    fills: d.fills.length,
  };
}

// Вырезы проёмов в теле стены на плане (ТЗ 29.11, п. 21): стена рисуется с настоящим вырезом, а не закрашивается цветом фона.
// Отверстие и ниша режут стену, только если пересекают горизонтальное сечение (settings.planCutHeight): по ширине среза контура
// на этой высоте; ниша — только на свою глубину со своей стороны.
import polygonClipping, { type Polygon as PcPolygon } from 'polygon-clipping';
import type { Id, Point, Variant } from '../../model/types';
import { isSolidWall } from '../../model/wallKind';
import type { WallGeometry } from './joints';
import { openingOutline, spansAt } from './openingProfile';
import { openingGeom, wallPoint, type OpeningGeom } from './openings';

/** Вырезы проёма на плане (выпуклые четырёхугольники). Пусто — отверстие не задевает сечение (рисуется пунктиром). */
export function planCutPolys(og: OpeningGeom, cutZ: number): Point[][] {
  const o = og.opening;
  if (o.kind !== 'hole') return [og.wallCut];
  const spans = spansAt(openingOutline(o), cutZ);
  const [t0, t1] = holeDepthRange(og);
  return spans.map(([x0, x1]) => [wallPoint(og, og.s0 + x0, t0), wallPoint(og, og.s0 + x1, t0), wallPoint(og, og.s0 + x1, t1), wallPoint(og, og.s0 + x0, t1)]);
}

/** Где по толщине стены вынимается материал: сквозное — вся толщина (с запасом 1 мм), ниша — от своей грани на глубину. */
export function holeDepthRange(og: OpeningGeom): [number, number] {
  const c = og.opening.cut;
  if (c?.kind === 'recess') return c.side === 'max' ? [og.oMax - c.depth, og.oMax + 1] : [og.oMin - 1, og.oMin + c.depth];
  return [og.oMin - 1, og.oMax + 1];
}

const ring = (pts: Point[]): [number, number][] => {
  const r = pts.map((p) => [p.x, p.y] as [number, number]);
  return [...r, r[0]];
};

const cache = new WeakMap<Variant, { cutZ: number; geom: WallGeometry; map: Map<Id, Point[][]> }>();

/** Вырезы по стенам: проём режет свою стену и стены, совпавшие с ней (пара соседних комнат). */
export function wallPlanCuts(v: Variant, geom: WallGeometry, cutZ: number): Map<Id, Point[][]> {
  const hit = cache.get(v);
  if (hit && hit.cutZ === cutZ && hit.geom === geom) return hit.map;
  const map = new Map<Id, Point[][]>();
  const walls = [...geom.walls.values()].filter((g) => isSolidWall(g.wall));
  for (const o of Object.values(v.openings)) {
    const og = openingGeom(geom, o);
    if (!og) continue;
    for (const cut of planCutPolys(og, cutZ)) {
      const xs = cut.map((p) => p.x);
      const ys = cut.map((p) => p.y);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      for (const g of walls) {
        if (g.wall.id !== o.wallId) {
          const gx = g.polygon.map((p) => p.x);
          const gy = g.polygon.map((p) => p.y);
          if (Math.min(...gx) >= x1 || Math.max(...gx) <= x0 || Math.min(...gy) >= y1 || Math.max(...gy) <= y0) continue;
          // соседняя стена: только если вырез заметно в ней (совпавшая стена пары), а не касается торцом
          const inter = polygonClipping.intersection([ring(g.polygon)] as PcPolygon, [ring(cut)] as PcPolygon);
          const area = inter.reduce((s, poly) => s + Math.abs(ringArea(poly[0])), 0);
          if (area < 0.25 * Math.abs(ringArea(ring(cut)))) continue;
        }
        const list = map.get(g.wall.id) ?? [];
        list.push(cut);
        map.set(g.wall.id, list);
      }
    }
  }
  cache.set(v, { cutZ, geom, map });
  return map;
}

function ringArea(r: [number, number][]): number {
  let s = 0;
  for (let i = 0; i + 1 < r.length; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return s / 2;
}

/** Тело стены без вырезов: внешние контуры кусков. */
export function cutPolygon(poly: Point[], cuts: Point[][]): Point[][] {
  if (!cuts.length) return [poly];
  const mp = polygonClipping.difference([ring(poly)] as PcPolygon, ...cuts.map((c) => [ring(c)] as PcPolygon));
  return mp.map((p) => p[0].slice(0, -1).map(([x, y]) => ({ x, y })));
}

/** Отрезок без частей внутри выпуклых вырезов. */
export function cutSegment(seg: Point[], cuts: Point[][]): Point[][] {
  if (seg.length !== 2 || !cuts.length) return [seg];
  const [a, b] = seg;
  let parts: [number, number][] = [[0, 1]];
  for (const c of cuts) {
    const iv = convexInterval(a, b, c);
    if (!iv) continue;
    const next: [number, number][] = [];
    for (const [p0, p1] of parts) {
      if (iv[1] <= p0 || iv[0] >= p1) next.push([p0, p1]);
      else {
        if (iv[0] > p0) next.push([p0, iv[0]]);
        if (iv[1] < p1) next.push([iv[1], p1]);
      }
    }
    parts = next;
  }
  const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  return parts.filter(([p0, p1]) => (p1 - p0) * Math.hypot(b.x - a.x, b.y - a.y) > 0.5).map(([p0, p1]) => [at(p0), at(p1)]);
}

/** Часть отрезка a + t(b − a), t ∈ [0, 1], внутри выпуклого многоугольника (Кирус — Бек). */
function convexInterval(a: Point, b: Point, poly: Point[]): [number, number] | null {
  let t0 = 0;
  let t1 = 1;
  const d = { x: b.x - a.x, y: b.y - a.y };
  // ориентация многоугольника
  let area = 0;
  for (let i = 0; i < poly.length; i++) area += poly[i].x * poly[(i + 1) % poly.length].y - poly[(i + 1) % poly.length].x * poly[i].y;
  const sg = area >= 0 ? 1 : -1;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    // внутренняя нормаль ребра
    const n = { x: -(q.y - p.y) * sg, y: (q.x - p.x) * sg };
    const num = n.x * (a.x - p.x) + n.y * (a.y - p.y);
    const den = n.x * d.x + n.y * d.y;
    if (Math.abs(den) < 1e-12) {
      if (num < 0) return null;
      continue;
    }
    const t = -num / den;
    if (den > 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 >= t1) return null;
  }
  return [t0, t1];
}

// Мойка-объект поверх шкафов (13.12.2026): чаши уходят в шкафы под столешницей. Верх шкафа (крышка, царги) под чашей при монтаже
// выпиливают — в 3D он вырезается по чаше; боковины и перегородки не вырезают — их пересечение с чашей идёт в ⚠ (SINK_BOWL_HITS_PANEL).
// Без React и three.
import polygonClipping, { type Polygon } from 'polygon-clipping';
import { cabinetOf } from '../../model/cabinet';
import { defaultSinkObject, isSinkObject, sinkBowls } from '../../model/kitchenAppliance';
import type { FurnitureItem, Id, Point, Variant } from '../../model/types';
import { cabinetParts } from '../furniture/cabinetParts';
import { footprint, toWorld } from '../furniture/furniture';
import { overlap } from './countertopBuild';
import { ctxOf, paramOf } from '../families';
import { BASIN_INTO, basinBowls } from '../families/bath';

/** Чаша мойки в мировых координатах: контур (по габариту чаши) и низ, мм от пола. */
export interface BowlBox {
  sinkId: Id;
  poly: Point[];
  z0: number;
}

const cache = new WeakMap<Variant, BowlBox[]>();

/** Все чаши моек-объектов варианта. */
export function sinkObjectBowls(v: Variant): BowlBox[] {
  const hit = cache.get(v);
  if (hit) return hit;
  const out: BowlBox[] = [];
  for (const f of Object.values(v.furniture))
    if (isSinkObject(f))
      for (const b of sinkBowls(f.sinkObj ?? defaultSinkObject(), f.width, f.depth))
        out.push({
          sinkId: f.id,
          poly: [
            { x: b.x0, y: b.y0 },
            { x: b.x1, y: b.y0 },
            { x: b.x1, y: b.y1 },
            { x: b.x0, y: b.y1 },
          ].map((q) => toWorld(f, q)),
          z0: f.elevation,
        });
  // раковины ванной, чаша которых уходит в тумбу (встраиваемая, полувстраиваемая, подстольная, мебельная; 13.12.2026)
  for (const f of Object.values(v.furniture)) {
    const c = paramOf(f)?.family === 'basin' ? ctxOf(f) : null;
    const m = c?.s('mount');
    if (!c || !m || !BASIN_INTO.has(m)) continue;
    for (const b of basinBowls(f.width, f.depth, { wing: c.s('wing'), bowls: c.n('bowls'), mount: m }))
      out.push({
        sinkId: f.id,
        poly: [
          { x: b.x0, y: b.y0 },
          { x: b.x1, y: b.y0 },
          { x: b.x1, y: b.y1 },
          { x: b.x0, y: b.y1 },
        ].map((q) => toWorld(f, q)),
        z0: f.elevation + f.height - c.n('bowlD'),
      });
  }
  cache.set(v, out);
  return out;
}

/** Чаши, которые уходят в предмет f (по плану перекрываются и ниже его верха). */
export function bowlsInto(v: Variant, f: FurnitureItem): BowlBox[] {
  const fp = footprint(f);
  const top = f.elevation + f.height;
  return sinkObjectBowls(v).filter((b) => b.sinkId !== f.id && b.z0 < top - 1 && overlap(b.poly, fp) > 1);
}

const ring = (p: Point[]): [number, number][] => p.map((q) => [q.x, q.y]);

/**
 * Призма z0..z1 с контуром poly (мир) за вычетом чаш: ниже дна чаши — целиком, выше — без площади чаш.
 * Возвращает куски (контур + отверстия); ничего не задето — тот же кусок.
 */
export function cutByBowls(poly: Point[], z0: number, z1: number, bowls: BowlBox[]): { poly: Point[]; holes?: Point[][]; z0: number; z1: number }[] {
  const hit = bowls.filter((b) => b.z0 < z1 - 0.5 && overlap(b.poly, poly) > 0.5);
  if (!hit.length) return [{ poly, z0, z1 }];
  const zc = Math.max(z0, Math.min(...hit.map((b) => b.z0)));
  const out: { poly: Point[]; holes?: Point[][]; z0: number; z1: number }[] = [];
  if (zc - z0 > 0.5) out.push({ poly, z0, z1: zc });
  const rest = polygonClipping.difference([ring(poly)] as Polygon, ...hit.map((b) => [ring(b.poly)] as Polygon));
  for (const pg of rest) {
    const [outer, ...holes] = pg.map((r) => r.slice(0, -1).map(([x, y]) => ({ x, y })));
    if (outer.length >= 3) out.push({ poly: outer, ...(holes.length ? { holes } : {}), z0: zc, z1 });
  }
  return out;
}

/** Детали шкафа, которые под чашей подрезают по месту (крышка, царги; боковины и перегородки — с ⚠). */
export const CUT_UNDER_BOWL = new Set(['top', 'rail', 'side', 'partition', 'back', 'shelf']);

/** Чаша мойки задевает боковину / перегородку шкафа: какие пары (мойка, шкаф, деталь). */
export function bowlPanelHits(v: Variant): { sinkId: Id; cabinetId: Id; part: string }[] {
  const out: { sinkId: Id; cabinetId: Id; part: string }[] = [];
  if (!sinkObjectBowls(v).length) return out;
  for (const f of Object.values(v.furniture)) {
    const c = cabinetOf(f);
    if (!c) continue;
    const bowls = bowlsInto(v, f);
    if (!bowls.length) continue;
    for (const p of cabinetParts(f, c)) {
      if (p.role !== 'side' && p.role !== 'partition') continue;
      const poly = p.poly.map((q) => toWorld(f, q));
      const zTop = f.elevation + p.z1;
      for (const b of bowls)
        if (b.z0 < zTop - 1 && overlap(b.poly, poly) > 1 && !out.some((o) => o.sinkId === b.sinkId && o.cabinetId === f.id)) out.push({ sinkId: b.sinkId, cabinetId: f.id, part: p.name });
    }
  }
  return out;
}

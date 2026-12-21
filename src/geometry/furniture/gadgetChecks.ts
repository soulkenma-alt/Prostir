// Проверки техники вне кухонных модулей (13.12.2026):
// — техника сверху (чайник на столешнице, ТВ на тумбе): не помещается на хозяине, налезает на вырез / варочную / мойку / другую технику — замечание;
// — техника на шнуре: розетка (или свой вывод) не дальше 1,5 м — замечание, только если на плане уже есть электрика.
import polygonClipping, { type Polygon } from 'polygon-clipping';
import { pointType, systemLayer } from '../../model/engCatalog';
import { pointPos } from '../../model/eng';
import { inCounter } from '../../model/kitchenAppliance';
import type { FurnitureItem, Point, Variant } from '../../model/types';
import type { PlanWarning } from './clearance';
import { cutoutPolygon } from '../kitchen/countertop';
import { ctxOf, paramOf } from '../families';
import { mountTarget } from './fixtureMount';
import { footprint } from './furniture';
import { furniturePieces } from './furnitureShape';
import { pointInPolygon } from '../polygon';

/** Розетка не дальше, мм (в плане, от контура предмета). */
export const GADGET_SOCKET_REACH = 1500;

const isGadget = (f: FurnitureItem) => paramOf(f)?.family === 'gadget';
/** Техника, что стоит сверху на хозяине. */
export const ridesOnTop = (f: FurnitureItem) => !!f.mountOn && mountTarget(f) === 'top';

const ring = (p: Point[]): [number, number][] => p.map((q) => [q.x, q.y]);
const area = (m: [number, number][][][]) =>
  m.reduce((s, poly) => s + poly.reduce((t, r, i) => t + (i ? -1 : 1) * Math.abs(r.reduce((a, q, k) => a + q[0] * r[(k + 1) % r.length][1] - r[(k + 1) % r.length][0] * q[1], 0) / 2), 0), 0);

/** Площадь части a вне b, мм². */
function outside(a: Point[], b: Point[][]): number {
  try {
    return area(polygonClipping.difference([ring(a)] as Polygon, ...b.map((x) => [ring(x)] as Polygon)));
  } catch {
    return 0;
  }
}
function inter(a: Point[], b: Point[]): number {
  try {
    return area(polygonClipping.intersection([ring(a)] as Polygon, [ring(b)] as Polygon));
  } catch {
    return 0;
  }
}

/** Какие точки годятся под прибор: кондиционер — свой вывод, инвертор / бойлер / колонна — вывод или розетка, остальное — розетка. */
function wantsPoint(f: FurnitureItem, type: string): boolean {
  const cfg = paramOf(f)?.config ?? '';
  const socket = type.startsWith('socket');
  if (cfg === 'ac') return type === 'ac';
  if (cfg === 'inverter') return socket || type === 'outInverter' || type === 'output';
  if (cfg === 'boiler' || cfg === 'boilerFlat' || cfg === 'waterHeater') return socket || type === 'outBoiler' || type === 'output';
  if (cfg === 'laundryColumn') return socket || type === 'outWasher';
  return socket || type === 'output';
}

export function gadgetIssues(v: Variant): PlanWarning[] {
  const out: PlanWarning[] = [];
  const items = Object.values(v.furniture);
  // ── место сверху
  for (const f of items) {
    if (!ridesOnTop(f)) continue;
    const fp = footprint(f);
    const a = Math.abs(fp.reduce((s, q, i) => s + q.x * fp[(i + 1) % fp.length].y - fp[(i + 1) % fp.length].x * q.y, 0) / 2) || 1;
    const host = v.furniture[f.mountOn!];
    const ct = host ? undefined : v.countertops?.[f.mountOn!];
    const base = host ? furniturePieces(host) : ct ? [ct.points] : [];
    const off = outside(fp, base);
    // на столешнице мешают вырезы, приборы в ней и другая техника сверху на том же месте
    const blockers: { name: string; poly: Point[] }[] = [];
    if (ct) for (const x of ct.cutouts ?? []) blockers.push({ name: x.kind === 'sink' ? 'вырез под мойку' : x.kind === 'hob' ? 'вырез под варочную' : 'вырез', poly: cutoutPolygon(ct, x) });
    for (const o of items)
      if (o.id !== f.id && (inCounter(o) || (ridesOnTop(o) && o.mountOn === f.mountOn)) && Math.abs(o.elevation - f.elevation) < 200) blockers.push({ name: `«${o.name}»`, poly: footprint(o) });
    const hit = blockers.filter((b) => inter(fp, b.poly) > a * 0.05);
    if (off > a * 0.1 || hit.length) {
      const where = host ? `«${host.name}»` : 'столешнице';
      out.push({
        key: `gadget-room-${f.id}`,
        kind: 'cabinet',
        message: `${f.name}: не хватает места на ${where}${off > a * 0.1 ? ` — свисает на ${Math.round((off / a) * 100)}%` : ''}${hit.length ? ` — мешает ${[...new Set(hit.map((b) => b.name))].join(', ')}` : ''}`,
        furnitureIds: [f.id],
        level: 'note',
        polygon: fp,
      });
    }
  }
  // ── розетка у техники на шнуре: только если на плане есть электрика
  const points = Object.values(v.points ?? {});
  const electric = points.filter((p) => {
    const t = pointType(p.type);
    return t && systemLayer(t.system) === 'electric';
  });
  if (!electric.length) return out;
  for (const f of items) {
    if (!isGadget(f) || !ctxOf(f)?.b('cord')) continue;
    const fp = footprint(f);
    const near = electric.filter((p) => wantsPoint(f, p.type)).map((p) => pointPos(v, p));
    const d = Math.min(Infinity, ...near.map((s) => (pointInPolygon(s, fp) ? 0 : Math.min(...fp.map((q, i) => segDist(s, q, fp[(i + 1) % fp.length]))))));
    if (d <= GADGET_SOCKET_REACH) continue;
    const cfg = paramOf(f)?.config;
    const need = cfg === 'ac' ? 'вывода под кондиционер' : cfg === 'inverter' ? 'розетки или вывода под инвертор' : 'розетки';
    out.push({
      key: `gadget-socket-${f.id}`,
      kind: 'eng',
      message: `${f.name}: нет ${need} в пределах 1,5 м${Number.isFinite(d) ? ` (ближайшая — ${Math.round(d)} мм)` : ''} — добавьте в «Инженерии»`,
      furnitureIds: [f.id],
      level: 'note',
      polygon: fp,
    });
  }
  return out;
}

function segDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

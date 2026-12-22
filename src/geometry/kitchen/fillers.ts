// Доборы и свободные зазоры кухни (ТЗ «Регрессии UI/UX» §31). Зазор у нижнего шкафа (до стены, короба или соседа) от 5 до 150 мм —
// не ошибка, а вопрос: заполнить добором, увеличить обычный шкаф или оставить свободным. Не предлагается у отдельностоящей
// техники (её монтажные зазоры и вентиляция), у доборов и там, где пользователь решил оставить. Связанный добор следует за шкафом.
import type { FurnitureItem, Id, Point, Variant } from '../../model/types';
import { cabinetOf } from '../../model/cabinet';
import { add, cross, dot, scale, sub } from '../vec';
import { axes, footprint } from '../furniture/furniture';
import { getDerived } from '../derived';
import { pointInPolygon } from '../polygon';
import { boxOnFloor, boxPolygon } from '../walls/boxes';
import { isPassive } from '../families';
import { underCounter } from './countertopBuild';

export const GAP_MIN = 5;
export const GAP_MAX = 150;

export type GapSide = 'left' | 'right';

export interface KitchenGap {
  cabinetId: Id;
  side: GapSide;
  width: number;
  against: 'wall' | 'item';
  otherId?: Id;
}

export const isFiller = (f: Pick<FurnitureItem, 'type'>) => /filler/.test(f.type);
/** Отдельностоящая техника: её зазоры — монтажные (вентиляция, двери), их не заполняют. */
const keepsGap = (f: FurnitureItem) => /^(fridge|stove|washer|tall\.fridge)/.test(f.type) || !!f.fridgeFit;

/** Расстояние по лучу p + t·d до ближайшей стороны многоугольника (t > 0), иначе Infinity. */
function rayHit(p: Point, d: Point, poly: Point[], solid = true): number {
  // вплотную или внутри препятствия — ноль (контур комнаты — не препятствие, луч внутри него)
  if (solid && pointInPolygon(add(p, scale(d, 0.5)), poly)) return 0;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const e = sub(b, a);
    const den = cross(d, e);
    if (Math.abs(den) < 1e-9) continue;
    const ap = sub(a, p);
    const t = cross(ap, e) / den;
    const u = cross(ap, d) / den;
    if (t > -0.5 && u >= -1e-6 && u <= 1 + 1e-6) best = Math.min(best, Math.max(0, t));
  }
  return best;
}

/** Лучи от боковины шкафа (на четверти и трёх четвертях глубины): что ближе — стена, короб, мебель. */
export function sideClearance(v: Variant, f: FurnitureItem, side: GapSide, skip: Set<Id> = new Set()): { d: number; against: 'wall' | 'item'; otherId?: Id } {
  const { ux, uy } = axes(f);
  const s = side === 'right' ? 1 : -1;
  const dir = scale(ux, s);
  const room = getDerived(v).rooms.find((r) => pointInPolygon({ x: f.x, y: f.y }, r.contour));
  let best: { d: number; against: 'wall' | 'item'; otherId?: Id } = { d: Infinity, against: 'wall' };
  for (const k of [-0.25, 0.25]) {
    const p = add(add({ x: f.x, y: f.y }, scale(ux, (s * f.width) / 2)), scale(uy, k * f.depth));
    if (room) {
      const d = rayHit(p, dir, room.contour, false);
      if (d < best.d) best = { d, against: 'wall' };
    }
    for (const b of Object.values(v.boxes ?? {})) {
      if (!boxOnFloor(b)) continue;
      const d = rayHit(p, dir, boxPolygon(b));
      if (d < best.d) best = { d, against: 'wall' };
    }
    for (const g of Object.values(v.furniture)) {
      if (g.id === f.id || skip.has(g.id) || g.host || isPassive(g) || g.elevation >= f.elevation + f.height || g.elevation + g.height <= f.elevation) continue;
      const d = rayHit(p, dir, footprint(g));
      if (d < best.d) best = { d, against: 'item', otherId: g.id };
    }
  }
  return best;
}

/** Свободные зазоры у нижних шкафов (каждый — один раз). */
export function kitchenGaps(v: Variant): KitchenGap[] {
  const out: KitchenGap[] = [];
  const seen = new Set<string>();
  for (const f of Object.values(v.furniture)) {
    if (!cabinetOf(f) || !underCounter(f) || isFiller(f) || f.host) continue;
    for (const side of ['left', 'right'] as const) {
      if (f.gapsOk?.includes(side)) continue;
      const r = sideClearance(v, f, side);
      if (!(r.d > GAP_MIN && r.d <= GAP_MAX)) continue;
      const other = r.otherId ? v.furniture[r.otherId] : undefined;
      if (other && (keepsGap(other) || isFiller(other) || other.gapsOk?.length)) continue;
      // уже есть добор, привязанный к этой стороне
      if (Object.values(v.furniture).some((g) => g.fillerLink?.cabinetId === f.id && g.fillerLink.side === side)) continue;
      const key = other ? [f.id, other.id].sort().join('|') : `${f.id}|${side}`;
      if (seen.has(key)) continue;
      seen.add(key);
      // сосед развернут иначе (угол) — не зазор ряда
      if (other && Math.abs(dot(axes(other).ux, axes(f).ux)) < 0.99) continue;
      out.push({ cabinetId: f.id, side, width: Math.round(r.d), against: r.against, ...(r.otherId ? { otherId: r.otherId } : {}) });
    }
  }
  return out;
}

/** Добор у стороны шкафа: та же глубина, высота, уровень и поворот; центр — в зазоре. */
export function fillerPose(cab: FurnitureItem, side: GapSide, width: number): Pick<FurnitureItem, 'x' | 'y' | 'rotation' | 'depth' | 'height' | 'elevation' | 'width'> {
  const { ux } = axes(cab);
  const s = side === 'right' ? 1 : -1;
  const c = add({ x: cab.x, y: cab.y }, scale(ux, s * (cab.width / 2 + width / 2)));
  return { x: c.x, y: c.y, rotation: cab.rotation, depth: cab.depth, height: cab.height, elevation: cab.elevation, width };
}

/** Связанные доборы следуют за своим шкафом; «заполняющий» — по ширине зазора (от 5 до 150), иначе ширина прежняя. */
export function syncFillers(prev: Variant, next: Variant): Variant {
  let furniture: Record<Id, FurnitureItem> | null = null;
  for (const g of Object.values(next.furniture)) {
    const link = g.fillerLink;
    if (!link) continue;
    const cab = next.furniture[link.cabinetId];
    if (!cab) {
      // шкаф удалён — добор остаётся сам по себе
      const { fillerLink: _l, ...rest } = g;
      void _l;
      (furniture ??= { ...next.furniture })[g.id] = rest as FurnitureItem;
      continue;
    }
    if (prev.furniture[link.cabinetId] === cab && prev.furniture[g.id] === g) continue;
    let width = g.width;
    if (link.fill) {
      const r = sideClearance(next, cab, link.side, new Set([g.id]));
      if (Number.isFinite(r.d)) width = Math.max(GAP_MIN, Math.min(GAP_MAX, Math.round(r.d)));
    }
    const pose = fillerPose(cab, link.side, width);
    const same = Math.abs(pose.x - g.x) < 0.5 && Math.abs(pose.y - g.y) < 0.5 && pose.width === g.width && pose.rotation === g.rotation && pose.depth === g.depth && pose.height === g.height;
    if (same) continue;
    (furniture ??= { ...next.furniture })[g.id] = { ...g, ...pose, name: `Добор ${Math.round(width)}` };
  }
  return furniture ? { ...next, furniture } : next;
}

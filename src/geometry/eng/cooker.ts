// Розетка и газ отдельностоящей плиты (23.12.2026): за самой плитой их не ставят — до вилки и крана не добраться, а плита
// не встаёт вплотную к стене. Место — в соседнем нижнем шкафу или на стене сбоку. Без React и Konva.
import { cabinetOf } from '../../model/cabinet';
import { pointPos, pointSystem, wallHostAt } from '../../model/eng';
import { isCooker } from '../../model/kitchenAppliance';
import { SINK_CORNER_TYPES } from '../../model/kitchenLayout';
import type { EngPoint, FurnitureItem, Variant } from '../../model/types';
import { getDerived } from '../derived';
import { footprint, toLocal, toWorld } from '../furniture/furniture';
import { pointInPolygon } from '../polygon';

export const isSinkCabinet = (f: FurnitureItem): boolean => f.type === 'kitchen-sink' || SINK_CORNER_TYPES.has(f.type) || !!cabinetOf(f)?.sink;

/** От края прибора до середины вывода рядом с ним; дальше — через соседа, мм. */
const STEPS = [90, 390, 690];

/** Места сбоку от прибора (x в его осях), лучшие первыми: соседний шкаф, свободная стена, шкаф под мойкой. */
export function besideSpots(v: Variant | undefined, f: FurnitureItem): number[] {
  if (!v) return [f.width / 2 + STEPS[0]];
  const room = getDerived(v).rooms.find((r) => pointInPolygon(f, r.contour));
  const out: { x: number; cost: number }[] = [];
  for (const s of [-1, 1])
    STEPS.forEach((step, i) => {
      const x = s * (f.width / 2 + step);
      const at = toWorld(f, { x, y: 0 });
      if ((room && !pointInPolygon(at, room.contour)) || !wallHostAt(v, toWorld(f, { x, y: -f.depth / 2 }), 400)) return;
      const o = Object.values(v.furniture).find((c) => c.id !== f.id && !c.host && c.elevation < 300 && pointInPolygon(at, footprint(c)));
      if (!o) {
        if (!i) out.push({ x, cost: 1 });
        return;
      }
      if (!cabinetOf(o) || o.height > 1000 || /dishwasher|appliance/.test(o.type)) return;
      out.push({ x, cost: (isSinkCabinet(o) ? 2 : 0) + i * 0.4 });
    });
  return out.sort((a, b) => a.cost - b.cost).map((q) => q.x);
}

/** Розетка, вывод или газ — прямо за плитой. */
export function behindCooker(v: Variant, f: FurnitureItem, p: EngPoint): boolean {
  if (!isCooker(f) || !p.host || !['power', 'gas'].includes(pointSystem(p))) return false;
  const q = toLocal(f, pointPos(v, p));
  return Math.abs(q.x) < f.width / 2 && q.y < -f.depth / 2 + 60 && q.y > -f.depth / 2 - 250 && p.height < f.elevation + f.height;
}
export const cookerIssues = (v: Variant): { f: FurnitureItem; p: EngPoint }[] => {
  const list = Object.values(v.furniture).filter(isCooker);
  return list.flatMap((f) => Object.values(v.points ?? {}).flatMap((p) => (behindCooker(v, f, p) ? [{ f, p }] : [])));
};

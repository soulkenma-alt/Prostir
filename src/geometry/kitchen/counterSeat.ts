// Техника «в столешнице» (варочная панель, мойка-объект) стоит по фактической столешнице, а не на высоте из каталога
// (ТЗ UX-кухни §12, мерцание): иначе верх мойки или стекло панели оказываются в одной плоскости с верхом столешницы
// и в 3D мерцают, а при другой толщине столешницы прибор «тонет» или висит. Посадка — по типу монтажа:
// варочная — стекло лежит на столешнице; мойка накладная/врезная — бортик на столешнице, подстольная — бортик под ней,
// вровень — бортик в плоскости столешницы (вырез — по наружному контуру, граней внахлёст нет).
// Только данные — без React, Konva, three.
import type { Countertop, FurnitureItem, Variant } from '../../model/types';
import { inCounter, isHob, isSinkObject } from '../../model/kitchenAppliance';
import { overlap, underCounter } from './countertopBuild';
import { cabinetOf } from '../../model/cabinet';
import { dot, sub } from '../vec';
import { axes, footprint } from '../furniture/furniture';
import { signedArea } from '../polygon';

/** Толщина стекла варочной панели и бортика мойки в 3D (itemSolids). */
export const HOB_GLASS = 6;
export const SINK_RIM = 12;
/** Зазор над/под столешницей: грани прибора и столешницы не в одной плоскости (буфер глубины их различает). */
export const SEAT_GAP = 0.5;

/** Столешница под предметом: перекрытие в плане больше половины его площади. */
export function countertopUnder(v: Variant, f: FurnitureItem): Countertop | undefined {
  const fp = footprint(f);
  const a = Math.abs(signedArea(fp));
  return Object.values(v.countertops ?? {}).find((c) => overlap(fp, c.points) > 0.5 * a);
}

/** Высота установки (низ предмета) на этой столешнице; null — предмет не «в столешнице». */
export function seatElevation(f: FurnitureItem, c: Countertop): number | null {
  const top = c.elevation + c.thickness;
  if (isHob(f)) return top + SEAT_GAP + HOB_GLASS - f.height;
  if (isSinkObject(f)) {
    const m = f.sinkObj?.installationType;
    if (m === 'undermount') return c.elevation - SEAT_GAP - f.height;
    // вровень: борт в уступе, верх борта на 0,5 мм ниже столешницы
    if (m === 'flush') return top - SEAT_GAP - f.height;
    return top + SEAT_GAP + SINK_RIM - f.height;
  }
  return null;
}

/** Посадить технику «в столешнице» на столешницы под ней (вызывается при каждой записи и предпросмотре). */
export function seatCounterItems(v: Variant): Variant {
  if (!v.countertops || !Object.keys(v.countertops).length) return v;
  let furniture: Record<string, FurnitureItem> | null = null;
  for (const f of Object.values(v.furniture)) {
    if (!inCounter(f) || f.host) continue;
    const c = countertopUnder(v, f);
    if (!c) continue;
    const z = seatElevation(f, c);
    if (z === null || Math.abs(z - f.elevation) < 0.5) continue;
    furniture ??= { ...v.furniture };
    furniture[f.id] = { ...f, elevation: Math.round(z * 10) / 10 };
  }
  return furniture ? { ...v, furniture } : v;
}

/** Шкафы под прибором в столешнице: на каждом не меньше четверти площади прибора (сосед, задетый краем, не считается). */
export function cabinetsUnder(v: Pick<Variant, 'furniture'>, f: FurnitureItem): FurnitureItem[] {
  const fp = footprint(f);
  const area = Math.abs(signedArea(fp));
  return Object.values(v.furniture).filter((c) => c.id !== f.id && !inCounter(c) && c.elevation < 300 && (!!cabinetOf(c) || underCounter(c)) && overlap(fp, footprint(c)) > 0.25 * area);
}

/** Зазор от лицевой кромки прибора до фасадов шкафов (13.12.2026): прибор не нависает над дверцами. */
export const FRONT_KEEP = 0;

/** Прибор в столешнице не выходит вперёд за фасады шкафов под ним (сдвиг назад по своей оси глубины). */
export function keepOverCabinets(v: Pick<Variant, 'furniture'>, f: FurnitureItem): FurnitureItem {
  if (!inCounter(f)) return f;
  const under = cabinetsUnder(v, f);
  if (!under.length) return f;
  const { uy } = axes(f);
  const front = Math.max(...under.flatMap((c) => footprint(c).map((q) => dot(sub(q, { x: f.x, y: f.y }), uy))));
  const over = f.depth / 2 - (front - FRONT_KEEP);
  if (over <= 0.5) return f;
  return { ...f, x: f.x - uy.x * over, y: f.y - uy.y * over };
}

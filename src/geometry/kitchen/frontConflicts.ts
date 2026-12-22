// Последовательности действий (ТЗ «Умная кухня», сценарий З): два фасада разных предметов, которые нельзя открыть
// одновременно (посудомойка в углу и ящик на соседней стене, дверь холодильника и открытая духовка, ящики друг против друга).
// Уровни (согласовано): «не открывается совсем» — критично (это clearance.ts); «нельзя одновременно» — предупреждение (note);
// «открываются впритык» — рекомендация (note + soft). Без React и Konva.
import { cabinetOf } from '../../model/cabinet';
import { applianceBase } from '../../model/appliance';
import { doorPolys, fridgeAngles, fridgeHinge } from '../../model/fridgeFit';
import { hostedTogether } from '../../model/niches';
import type { FurnitureItem, Point, Variant } from '../../model/types';
import { openingZones } from '../furniture/cabinetZones';
import type { PlanWarning } from '../furniture/clearance';
import { convexOverlap, toLocal, toWorld } from '../furniture/furniture';

export interface FrontZone {
  item: FurnitureItem;
  /** «дверь», «ящик», «дверь посудомойки»… */
  label: string;
  kind: 'door' | 'drawer' | 'flap';
  /** Выпуклые многоугольники (мир). */
  polys: Point[][];
  z0: number;
  z1: number;
}

/** Откидная вниз дверь прибора (посудомойка, духовка): длина двери и полоса по высоте петли. */
function dropDoor(v: Variant, f: FurnitureItem, len: number, label: string, z: [number, number]): FrontZone {
  // у встроенного прибора дверь начинается от лица своего шкафа (фасада)
  const host = f.host ? v.furniture[f.host.cabinetId] : undefined;
  const y0 = host ? Math.max(f.depth / 2, toLocal(f, toWorld(host, { x: 0, y: host.depth / 2 })).y) : f.depth / 2;
  const poly = [
    { x: -f.width / 2, y: y0 },
    { x: f.width / 2, y: y0 },
    { x: f.width / 2, y: y0 + len },
    { x: -f.width / 2, y: y0 + len },
  ].map((q) => toWorld(f, q));
  return { item: f, label, kind: 'flap', polys: [poly], z0: f.elevation + z[0], z1: f.elevation + z[1] };
}

/** Зоны дверей техники, которых нет в конструкции шкафов: посудомойка, духовка, отдельностоящий холодильник. */
export function applianceFrontZones(v: Variant, f: FurnitureItem): FrontZone[] {
  if (cabinetOf(f)) return [];
  const base = applianceBase(f);
  if (!base) return [];
  switch (base.category) {
    case 'dishwasher':
      // открытая дверь лежит на высоте петли (~100 мм над низом)
      return [dropDoor(v, f, Math.min(720, f.height * 0.85), 'дверь посудомойки', [50, 200])];
    case 'oven':
    case 'cooker':
      return [dropDoor(v, f, Math.min(560, (base.category === 'cooker' ? 600 : f.height) * 0.8), 'дверь духовки', [0, 60])];
    case 'fridge':
    case 'fridge-freezer': {
      if (base.installation === 'built-in') return []; // дверь — фасад шкафа (его зона уже есть)
      const surround = f.host ? v.furniture[f.host.cabinetId] : undefined;
      const hinge = fridgeHinge(surround?.fridgeFit, f);
      const need = fridgeAngles(f).door;
      const polys: Point[][] = [];
      for (let a = 15; a <= need; a += 15) polys.push(doorPolys(f.width, f.depth, hinge, a).door.map((q) => toWorld(f, q)));
      return [{ item: f, label: 'дверь холодильника', kind: 'door', polys, z0: f.elevation, z1: f.elevation + f.height }];
    }
    default:
      return [];
  }
}

/** Все зоны открывания проекта: фасады корпусной мебели (без ручек) и двери техники. */
export function allFrontZones(v: Variant): FrontZone[] {
  const out: FrontZone[] = [];
  for (const f of Object.values(v.furniture)) {
    const c = cabinetOf(f);
    if (c) {
      for (const z of openingZones(f, c)) out.push({ item: f, label: z.name.toLowerCase(), kind: z.kind, polys: [z.polys[0]], z0: z.z0, z1: z.z1 });
    } else out.push(...applianceFrontZones(v, f));
  }
  return out;
}

const NEAR = 50;
/** Предметы смотрят в одну сторону (один ряд) — «впритык» там нормально, проверяем только перекрытие. */
const sameFacing = (a: FurnitureItem, b: FurnitureItem) => {
  const d = (((a.rotation - b.rotation) % 360) + 360) % 360;
  return d < 30 || d > 330;
};

/** Пары фасадов разных предметов: нельзя открыть одновременно / открываются впритык. */
export function frontConflicts(v: Variant): PlanWarning[] {
  const zones = allFrontZones(v);
  const out: PlanWarning[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < zones.length; i++) {
    for (let j = i + 1; j < zones.length; j++) {
      const a = zones[i];
      const b = zones[j];
      if (a.item.id === b.item.id || hostedTogether(a.item, b.item)) continue;
      if (Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) <= 1) continue;
      const pair = [a.item.id, b.item.id].sort().join('|');
      const overlap = a.polys.some((p) => b.polys.some((q) => convexOverlap(p, q, 10)));
      const near = !overlap && !sameFacing(a.item, b.item) && a.polys.some((p) => b.polys.some((q) => convexOverlap(p, q, -NEAR)));
      if (!overlap && !near) continue;
      const key = `${overlap ? 'both' : 'near'}-${pair}`;
      if (seen.has(key)) continue; // одна запись на пару предметов (самая важная — первая найденная)
      if (near && seen.has(`both-${pair}`)) continue;
      seen.add(key);
      const what = `${a.item.name} (${a.label}) и ${b.item.name} (${b.label})`;
      out.push(
        overlap
          ? {
              key,
              kind: 'zone',
              message: `Нельзя открыть одновременно: ${what} — открывайте по очереди или разнесите их (добор, другой угловой, ящики дальше от угла)`,
              furnitureIds: [a.item.id, b.item.id],
              level: 'note',
              polygon: a.polys[a.polys.length - 1],
            }
          : {
              key,
              kind: 'zone',
              message: `Открываются впритык (меньше ${NEAR} мм между открытыми фасадами): ${what} — неудобно, можно задеть рукой`,
              furnitureIds: [a.item.id, b.item.id],
              level: 'note',
              soft: true,
              polygon: a.polys[a.polys.length - 1],
            },
      );
    }
  }
  // если для пары есть «нельзя одновременно», «впритык» той же пары (найденное раньше) — лишнее
  return out.filter((w) => !(w.key.startsWith('near-') && seen.has(`both-${w.key.slice(5)}`)));
}

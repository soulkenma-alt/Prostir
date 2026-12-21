// Смета корпусной мебели по деталям (14.12.2026): ДСП и ХДФ — м² и листы с раскроем, фасады — м², кромка — м по видимым
// (лицевым) кромкам корпуса, фурнитура — петли по высоте двери, направляющие парой на ящик, ручки, ножки, подъёмники.
// Детали — те же, что в 3D и на схеме (cabinetParts). Без React/Konva.
import { cabinetOf } from '../../model/cabinet';
import { hingesFor, kitOf, legsFor, type EstimateSettings, type HwType, type SheetSpec } from '../../model/estimateSettings';
import type { FurnitureItem, Id, Variant } from '../../model/types';
import { cabinetParts, type CabinetPart } from '../furniture/cabinetParts';

export interface Panel {
  /** Длина и ширина детали (a ≥ b), мм. */
  a: number;
  b: number;
  t: number;
  name: string;
}

export interface CabinetBreakdown {
  id: Id;
  name: string;
  kit: string;
  body: Panel[];
  back: Panel[];
  /** Фасады, м². */
  fronts: number;
  frontCount: number;
  /** Кромка, мм. */
  edge: number;
  hw: Partial<Record<HwType, number>>;
}

const BODY_ROLES = new Set(['side', 'bottom', 'top', 'rail', 'partition', 'shelf', 'plinth', 'drawerBox', 'back']);
const FRONT_ROLES = new Set(['door', 'flap', 'drawerFront']);
/** Тоньше — ХДФ (задняя стенка, дно ящика). */
const THIN = 6;

function dims(p: CabinetPart): { dx: number; dy: number; dz: number } {
  const xs = p.poly.map((q) => q.x);
  const ys = p.poly.map((q) => q.y);
  return { dx: Math.max(...xs) - Math.min(...xs), dy: Math.max(...ys) - Math.min(...ys), dz: p.z1 - p.z0 };
}

/** Детали, площади, кромка и фурнитура одного шкафа (null — не корпусная мебель). */
export function cabinetBreakdown(f: FurnitureItem, es: EstimateSettings): CabinetBreakdown | null {
  const c = cabinetOf(f);
  if (!c) return null;
  const parts = cabinetParts(f, c);
  const body: Panel[] = [];
  const back: Panel[] = [];
  let fronts = 0;
  let frontCount = 0;
  let edge = 0;
  const hw: Partial<Record<HwType, number>> = {};
  const inc = (k: HwType, n: number) => (hw[k] = (hw[k] ?? 0) + n);
  const drawers = new Set<string>();
  for (const p of parts) {
    const { dx, dy, dz } = dims(p);
    const t = Math.min(dx, dy, dz);
    if (t <= 0.5) continue;
    const [a, b] = [dx, dy, dz].sort((m, n) => n - m);
    const dm = /:drawer:([^:]+)/.exec(p.key);
    if (dm && (p.role === 'drawerFront' || p.role === 'drawerBox')) drawers.add(dm[1]);
    if (FRONT_ROLES.has(p.role)) {
      fronts += (a * b) / 1e6;
      frontCount++;
      if (p.role === 'door') inc('hinge', hingesFor(dz));
      if (p.role === 'flap') {
        inc('hinge', 2);
        inc('lift', 1);
      }
      continue;
    }
    if (p.role === 'handle') {
      inc('handle', 1);
      continue;
    }
    if (p.role === 'leg') {
      inc('leg', 1);
      continue;
    }
    if (!BODY_ROLES.has(p.role)) continue;
    const panel = { a: Math.round(a), b: Math.round(b), t: Math.round(t), name: p.name };
    if (t < THIN) {
      back.push(panel);
      continue;
    }
    body.push(panel);
    // лицевая кромка: стоячая деталь (тонкая по x) — по высоте, лежачая (тонкая по z) — по ширине; планки и цоколь — по длине
    if (p.role === 'back') continue;
    if (t === dx) edge += dz;
    else if (t === dz) edge += dx;
    else if (p.role === 'rail' || p.role === 'plinth') edge += dx;
  }
  inc('slide', drawers.size);
  if (!hw.leg && c.base?.kind === 'legs') inc('leg', legsFor(f.width));
  return { id: f.id, name: f.name, kit: kitOf(es, f.hwKit).id, body, back, fronts, frontCount, edge, hw };
}

export interface SheetNest {
  sheets: number;
  /** Площадь деталей, м². */
  area: number;
  /** Отход, %. */
  waste: number;
  /** Детали больше листа (не раскраиваются). */
  tooBig: number;
}

const KERF = 4;
const TRIM = 10;

/** Раскрой деталей на листы: полки по высоте (первая подходящая, от крупных), поворот детали разрешён. */
export function nestSheets(panels: Panel[], sheet: Pick<SheetSpec, 'length' | 'width'>): SheetNest {
  const L = sheet.length - 2 * TRIM;
  const W = sheet.width - 2 * TRIM;
  const area = panels.reduce((s, p) => s + (p.a * p.b) / 1e6, 0);
  let tooBig = 0;
  // деталь кладём длинной стороной вдоль листа, если влезает
  const items = panels
    .map((p) => (p.a <= L && p.b <= W ? { l: p.a, h: p.b } : p.b <= L && p.a <= W ? { l: p.b, h: p.a } : null))
    .filter((x): x is { l: number; h: number } => {
      if (!x) tooBig++;
      return !!x;
    })
    .sort((x, y) => y.h - x.h || y.l - x.l);
  const sheets: { used: number; shelves: { h: number; l: number }[] }[] = [];
  for (const it of items) {
    let placed = false;
    for (const s of sheets) {
      const sh = s.shelves.find((q) => q.h >= it.h && L - q.l >= it.l);
      if (sh) {
        sh.l += it.l + KERF;
        placed = true;
        break;
      }
      if (W - s.used >= it.h) {
        s.shelves.push({ h: it.h, l: it.l + KERF });
        s.used += it.h + KERF;
        placed = true;
        break;
      }
    }
    if (!placed) sheets.push({ used: it.h + KERF, shelves: [{ h: it.h, l: it.l + KERF }] });
  }
  const n = sheets.length;
  const full = (n * sheet.length * sheet.width) / 1e6;
  return { sheets: n, area, waste: full > 0 ? Math.max(0, Math.round((1 - area / full) * 100)) : 0, tooBig };
}

export interface FurnitureMaterials {
  cabinets: CabinetBreakdown[];
  body: SheetNest;
  back: SheetNest;
  fronts: number;
  frontCount: number;
  /** Кромка, м (с запасом 10%). */
  edge: number;
  /** Фурнитура по комплектам: id комплекта → вид → штук. */
  hw: Record<string, Partial<Record<HwType, number>>>;
}

const sheetCost = (s: SheetSpec, n: SheetNest) => (s.price === undefined ? undefined : s.per === 'sheet' ? n.sheets * s.price : n.area * s.price);

/** Материалы и фурнитура всей корпусной мебели (ids — только эти предметы; нет — вся). */
export function furnitureMaterials(v: Variant, es: EstimateSettings, ids?: Set<Id>): FurnitureMaterials {
  const cabinets = Object.values(v.furniture)
    .filter((f) => !ids || ids.has(f.id))
    .map((f) => cabinetBreakdown(f, es))
    .filter((x): x is CabinetBreakdown => !!x);
  const hw: FurnitureMaterials['hw'] = {};
  for (const c of cabinets) {
    const k = (hw[c.kit] ??= {});
    for (const [t, n] of Object.entries(c.hw) as [HwType, number][]) k[t] = (k[t] ?? 0) + n;
  }
  return {
    cabinets,
    body: nestSheets(
      cabinets.flatMap((c) => c.body),
      es.body,
    ),
    back: nestSheets(
      cabinets.flatMap((c) => c.back),
      es.back,
    ),
    fronts: Math.round(cabinets.reduce((s, c) => s + c.fronts, 0) * 100) / 100,
    frontCount: cabinets.reduce((s, c) => s + c.frontCount, 0),
    edge: Math.round((cabinets.reduce((s, c) => s + c.edge, 0) / 1000) * 1.1 * 10) / 10,
    hw,
  };
}

export interface MaterialsCost {
  body?: number;
  back?: number;
  fronts?: number;
  edge?: number;
  hw: { kit: string; type: HwType; qty: number; price?: number; cost?: number }[];
  total: number;
  missing: number;
}

/** Стоимость по ценам из настроек (пустая цена — не в сумме, считается «без цены»). */
export function materialsCost(m: FurnitureMaterials, es: EstimateSettings): MaterialsCost {
  let total = 0;
  let missing = 0;
  const acc = (x: number | undefined, used: boolean) => {
    if (!used) return undefined;
    if (x === undefined) missing++;
    else total += x;
    return x;
  };
  const body = acc(sheetCost(es.body, m.body), m.body.sheets > 0);
  const back = acc(sheetCost(es.back, m.back), m.back.sheets > 0);
  const fronts = acc(es.facadePrice === undefined ? undefined : m.fronts * es.facadePrice, m.fronts > 0);
  const edge = acc(es.edgePrice === undefined ? undefined : m.edge * es.edgePrice, m.edge > 0);
  const hw: MaterialsCost['hw'] = [];
  for (const [kit, types] of Object.entries(m.hw))
    for (const [type, qty] of Object.entries(types) as [HwType, number][]) {
      if (!qty) continue;
      const price = es.kits.find((k) => k.id === kit)?.prices[type];
      const cost = price === undefined ? undefined : qty * price;
      acc(cost, true);
      hw.push({ kit, type, qty, ...(price !== undefined ? { price, cost } : {}) });
    }
  return { body, back, fronts, edge, hw, total: Math.round(total * 100) / 100, missing };
}

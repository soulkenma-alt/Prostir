// Встроенная техника в нишах шкафов: какая техника в какую нишу подходит, где она стоит, синхронизация с шкафом.
import { axes, footprint, toWorld } from '../geometry/furniture/furniture';
import { pointInPolygon } from '../geometry/polygon';
import { checkFit, installSpecOf, nicheKindsFor, type ApplianceInstallSpec, type FitResult } from './appliance';
import { cabinetOf, fitResize, frameOf, panelT, sectionSpans, type CabinetSpec, type NicheKind, type NicheSpec, type SectionSpec } from './cabinet';
import { builtInNeed, fitAuto, fitLocked, fridgeGaps, fridgeSpec, isBuiltInFridgeCabinet, isFreestandingFridge, surroundTarget } from './fridgeFit';
import { isFridgeSurround } from './kitchenAppliance';
import { dwLayout } from './dishwasherModule';
import type { FurnitureItem, Id, Variant } from './types';

/** Тип ниши, в которую встраивается техника (null — не встраивается). */
export function applianceKind(f: Pick<FurnitureItem, 'type' | 'width' | 'height' | 'depth'> & { install?: ApplianceInstallSpec }): NicheKind | null {
  const s = installSpecOf(f);
  return s ? (nicheKindsFor(s)[0] ?? null) : null;
}

export const NICHE_NAMES: Record<NicheKind, string> = {
  oven: 'духовка',
  microwave: 'микроволновка',
  dishwasher: 'посудомойка',
  fridge: 'холодильник',
  fridgeFree: 'холодильник отдельностоящий (обрамление)',
  washer: 'стиральная / сушильная',
  any: 'любая техника',
};

/** Ниши духовки, СВЧ и обрамления открыты (видна техника); посудомойка, встроенный холодильник, машинка — за фасадом шкафа. */
export const nicheCovered = (k: NicheKind) => k === 'dishwasher' || k === 'fridge' || k === 'washer';

export interface NicheGeom {
  section: SectionSpec;
  niche: NicheSpec;
  /** Внутренняя ширина секции и низ/верх ниши от низа предмета, мм (локальные оси шкафа). */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Фасадная плоскость и глубина корпуса. */
  yFront: number;
  bodyDepth: number;
  /** Ниша от пола (модуль под посудомойку): техника стоит на полу, а не по центру высоты. */
  floor?: boolean;
}

/** Все ниши шкафа с геометрией. */
export function cabinetNiches(cab: Pick<FurnitureItem, 'width' | 'depth' | 'height'> & { wallGap?: number }, c: CabinetSpec): NicheGeom[] {
  // без задней стенки ниша доходит до стены: отступ от стены (сервисный зазор) — тоже глубина ниши
  const rear = c.backKind === 'none' ? Math.max(0, cab.wallGap ?? 0) : 0;
  if (c.shape || c.corner) return [];
  const fr = frameOf(cab, c);
  const spans = sectionSpans(c, fr);
  const fz0 = fr.b0 + c.gap / 2;
  const out: NicheGeom[] = [];
  const dwz = dwLayout(cab, c);
  c.sections.forEach((s, i) => {
    for (const n of s.niches ?? []) {
      // модуль под посудомойку: ниша машины — от пола до низа столешницы, по глубине — до стены (дна, верха и задней стенки над ней нет)
      if (dwz && n.kind === 'dishwasher') {
        // машина за фасадом: её лицо — у тыльной плоскости фасада (фасад висит на её двери)
        out.push({ section: s, niche: n, x0: spans[i].x0, x1: spans[i].x1, z0: 0, z1: fr.H, yFront: fr.yFront, bodyDepth: fr.yFront - fr.yBack + Math.max(0, cab.wallGap ?? 0), floor: true });
        continue;
      }
      out.push({ section: s, niche: n, x0: spans[i].x0, x1: spans[i].x1, z0: fz0 + n.bottom, z1: fz0 + n.bottom + n.height, yFront: fr.yFront + c.facade, bodyDepth: fr.yFront - fr.yBack + rear });
    }
  });
  return out;
}

type Appliance = Pick<FurnitureItem, 'type' | 'width' | 'height' | 'depth'> & { install?: ApplianceInstallSpec; storageOnly?: boolean };

/** Проверка техники в нише по её установочным данным (паспорт / свои / пример редактора). null — не техника. */
export function nicheFit(a: Appliance, g: NicheGeom): FitResult | null {
  const s = installSpecOf(a);
  if (!s) return null;
  // открытое обрамление: холодильник может выступать вперёд — глубину не ограничивает
  const depth = g.niche.kind === 'fridgeFree' ? 1e6 : g.bodyDepth;
  return checkFit(s, { width: a.width, height: a.height, depth: a.depth }, { kind: g.niche.kind, covered: nicheCovered(g.niche.kind), width: g.x1 - g.x0, height: g.z1 - g.z0, depth }, { storage: a.storageOnly });
}

/** Можно ли поставить технику в нишу: не «нельзя» (непроверенный монтаж — можно, с предупреждением). */
export function fitsNiche(a: Appliance, g: NicheGeom, cab?: Pick<FurnitureItem, 'type' | 'fridgeFit'>): boolean {
  // обрамление с автоподгонкой примет любой отдельностоящий холодильник — само подстроится под него
  if (cab && g.niche.kind === 'fridgeFree' && isFridgeSurround(cab) && fitAuto(cab) && isFreestandingFridge(a)) return true;
  const r = nicheFit(a, g);
  return !!r && r.status !== 'invalid';
}

/** Где стоит техника в нише: по центру ниши, лицом вровень с фасадами шкафа. */
export function placeInNiche(cab: FurnitureItem, g: NicheGeom, a: Pick<FurnitureItem, 'type' | 'width' | 'height' | 'depth'>): { x: number; y: number; rotation: number; elevation: number } {
  const lx = (g.x0 + g.x1) / 2;
  if (g.niche.kind === 'fridgeFree') {
    // обрамление: холодильник на полу ниши, сзади — воздушный зазор; вперёд может выступать
    const c = cabinetOf(cab);
    const rear = fridgeGaps(cab.fridgeFit, a as FurnitureItem).rear;
    const p = toWorld(cab, { x: lx, y: -cab.depth / 2 + rear + a.depth / 2 });
    return { x: p.x, y: p.y, rotation: cab.rotation, elevation: Math.round((cab.elevation + (c ? frameOf(cab, c).z0 : 0)) * 10) / 10 };
  }
  const ly = g.yFront - a.depth / 2;
  const p = toWorld(cab, { x: lx, y: ly });
  const z = g.floor ? g.z0 : g.z0 + Math.max(0, (g.niche.height - a.height) / 2);
  return { x: p.x, y: p.y, rotation: cab.rotation, elevation: Math.round((cab.elevation + z) * 10) / 10 };
}

/** Обрамление / шкаф встроенного холодильника с автоподгонкой: размеры под стоящий в нём холодильник (закреплённые не меняются). */
export function fitFridgeHousings(v: Variant): Variant {
  let furniture: Record<Id, FurnitureItem> | null = null;
  for (const cab of Object.values(v.furniture)) {
    const surround = isFridgeSurround(cab);
    if ((!surround && !isBuiltInFridgeCabinet(cab)) || !fitAuto(cab)) continue;
    const c = cabinetOf(cab);
    const a = Object.values(v.furniture).find((x) => x.host?.cabinetId === cab.id && fridgeSpec(x));
    if (!c || !a) continue;
    const next = surround ? fitSurround(cab, c, a) : fitBuiltIn(cab, c, a);
    if (next === cab) continue;
    furniture = furniture ?? { ...v.furniture };
    furniture[cab.id] = next;
  }
  return furniture ? { ...v, furniture } : v;
}

/**
 * Холодильник внутри обрамления / шкафа встроенного холодильника, но не привязанный к нише (обрамление поставили поверх
 * стоящего холодильника, собрали кухню вокруг него и т. п.): привязать к свободной нише — дальше подгонка и посадка, как при
 * переносе холодильника в нишу.
 */
export function captureFridges(v: Variant): Variant {
  let furniture: Record<Id, FurnitureItem> | null = null;
  const free = Object.values(v.furniture).filter((x) => !x.host && fridgeSpec(x));
  if (!free.length) return v;
  const taken = new Set<Id>();
  for (const cab of Object.values(v.furniture)) {
    const surround = isFridgeSurround(cab);
    if (!surround && !isBuiltInFridgeCabinet(cab)) continue;
    const c = cabinetOf(cab);
    if (!c) continue;
    const fp = footprint(cab);
    // внутри: центр холодильника в контуре корпуса и не меньше половины его площади (сетка 5×5 точек) — наложили, а не задели краем
    const inside = (x: FurnitureItem) => {
      if (!pointInPolygon({ x: x.x, y: x.y }, fp)) return false;
      let n = 0;
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) if (pointInPolygon(toWorld(x, { x: x.width * ((i + 0.5) / 5 - 0.5), y: x.depth * ((j + 0.5) / 5 - 0.5) }), fp)) n++;
      return n >= 13;
    };
    for (const g of cabinetNiches(cab, c)) {
      if (g.niche.kind !== (surround ? 'fridgeFree' : 'fridge') || nicheTaken(furniture ? { ...v, furniture } : v, cab.id, g.niche.id)) continue;
      const a = free.find((x) => !taken.has(x.id) && x.id !== cab.id && inside(x) && (surround ? isFreestandingFridge(x) : true) && fitsNiche(x, g, cab));
      if (!a) continue;
      taken.add(a.id);
      furniture = furniture ?? { ...v.furniture };
      furniture[a.id] = { ...a, host: { cabinetId: cab.id, sectionId: g.section.id, nicheId: g.niche.id } };
    }
  }
  return furniture ? { ...v, furniture } : v;
}

/** Новые размеры корпуса: задняя кромка и середина по ширине на месте; конструкция подгоняется. */
function resizeHousing(cab: FurnitureItem, dims: { width: number; height: number; depth: number }): FurnitureItem {
  const same = Math.abs(dims.width - cab.width) < 0.5 && Math.abs(dims.height - cab.height) < 0.5 && Math.abs(dims.depth - cab.depth) < 0.5;
  if (same) return cab;
  const fit = fitResize(cab, dims);
  const dd = dims.depth - cab.depth;
  const { uy } = axes(cab);
  return { ...cab, ...fit.patch, x: cab.x + uy.x * (dd / 2), y: cab.y + uy.y * (dd / 2) };
}

function fitSurround(cab: FurnitureItem, c: CabinetSpec, a: FurnitureItem): FurnitureItem {
  const t = surroundTarget(cab, c, a);
  const pick = (d: 'width' | 'height' | 'depth') => (fitLocked(cab, d) ? cab[d] : t[d]);
  const next = resizeHousing(cab, { width: pick('width'), height: pick('height'), depth: pick('depth') });
  // ниша — во всю внутреннюю высоту (от пола до верхней панели)
  const nc = cabinetOf(next)!;
  const fr = frameOf(next, nc);
  const fz0 = fr.b0 + nc.gap / 2;
  const h = Math.round(fr.z1 - fz0);
  let changed = false;
  const sections = nc.sections.map((s) => {
    if (!s.niches?.some((n) => n.kind === 'fridgeFree' && (n.bottom !== 0 || n.height !== h))) return s;
    changed = true;
    return { ...s, niches: s.niches.map((n) => (n.kind === 'fridgeFree' ? { ...n, bottom: 0, height: h } : n)) };
  });
  return changed ? { ...next, cabinet: { ...nc, sections } } : next;
}

/** Встроенный: монтажная ниша из паспорта (или примера) — высота ниши точно, корпус растёт, только если не помещается. */
function fitBuiltIn(cab: FurnitureItem, c: CabinetSpec, a: FurnitureItem): FurnitureItem {
  const need = builtInNeed(a);
  const g = cabinetNiches(cab, c).find((x) => x.niche.kind === 'fridge' && x.section.id === a.host?.sectionId);
  if (!g) return cab;
  const sides = panelT(c, 'left') + panelT(c, 'right');
  const fr = frameOf(cab, c);
  const width = !fitLocked(cab, 'width') && g.x1 - g.x0 < need.width ? need.width + sides : cab.width;
  const depth = !fitLocked(cab, 'depth') && g.bodyDepth < need.depth ? Math.ceil(need.depth + (cab.depth - g.bodyDepth)) : cab.depth;
  const top = g.z0 + need.height + (cab.height - fr.z1);
  const height = !fitLocked(cab, 'height') && top > cab.height ? Math.ceil(top) : cab.height;
  let next = resizeHousing(cab, { width, height, depth });
  const nc = cabinetOf(next)!;
  let changed = false;
  const sections = nc.sections.map((s) => {
    if (s.id !== g.section.id || !s.niches?.some((n) => n.id === g.niche.id && n.height !== need.height)) return s;
    changed = true;
    return { ...s, niches: s.niches.map((n) => (n.id === g.niche.id ? { ...n, height: need.height } : n)) };
  });
  if (changed) next = { ...next, cabinet: { ...nc, sections } };
  return next;
}

/** Найти нишу по ссылке техники. */
export function hostNiche(v: Variant, a: FurnitureItem): { cab: FurnitureItem; g: NicheGeom } | null {
  const h = a.host;
  const cab = h ? v.furniture[h.cabinetId] : undefined;
  const c = cab ? cabinetOf(cab) : null;
  if (!h || !cab || !c) return null;
  const g = cabinetNiches(cab, c).find((x) => x.section.id === h.sectionId && x.niche.id === h.nicheId);
  return g ? { cab, g } : null;
}

/** Техника стоит в своих нишах (после правки или переноса шкафа). Пропавшая ниша — техника остаётся на месте без привязки. */
export function syncHosted(v: Variant): Variant {
  let furniture: Record<Id, FurnitureItem> | null = null;
  for (const a of Object.values(v.furniture)) {
    if (!a.host) continue;
    const hn = hostNiche(v, a);
    let next: FurnitureItem;
    if (!hn) {
      const { host: _h, ...rest } = a;
      void _h;
      next = rest;
    } else {
      const p = placeInNiche(hn.cab, hn.g, a);
      if (Math.abs(p.x - a.x) < 0.01 && Math.abs(p.y - a.y) < 0.01 && p.rotation === a.rotation && Math.abs(p.elevation - a.elevation) < 0.01) continue;
      next = { ...a, ...p };
    }
    furniture = furniture ?? { ...v.furniture };
    furniture[a.id] = next;
  }
  return furniture ? { ...v, furniture } : v;
}

/** Занята ли ниша другой техникой. */
export function nicheTaken(v: Variant, cabinetId: Id, nicheId: Id, except?: Id): FurnitureItem | undefined {
  return Object.values(v.furniture).find((x) => x.id !== except && x.host?.cabinetId === cabinetId && x.host.nicheId === nicheId);
}

/** Связаны ли два предмета встраиванием (техника внутри шкафа) — тогда их пересечение не ошибка. */
export const hostedTogether = (a: FurnitureItem, b: FurnitureItem) => a.host?.cabinetId === b.id || b.host?.cabinetId === a.id;

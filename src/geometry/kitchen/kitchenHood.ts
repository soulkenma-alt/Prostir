// Вытяжка в собранной кухне (ТЗ UX-кухни §18, P0): если вытяжка выбрана, в плане появляется НАСТОЯЩИЙ прибор
// (тот же 'hoodApp', что и в каталоге), а не пустое место. Конструкция задаёт верхний ряд:
//   телескопическая / полновстраиваемая — шкаф под вытяжку ('wall.hood.housing') на месте над варочной, прибор внутри, связь linkedId;
//   подвесная — прибор, над ним укороченный шкаф (если есть верхний ряд);
//   купольная / наклонная — самостоятельный прибор между шкафами (место над варочной свободно);
//   островная — у стены не ставится (только над островом) — пояснение в problems.
// Без верхнего ряда вытяжка не пропадает: самостоятельная — сама, встраиваемая — с отдельным шкафом.
// Высота низа вытяжки — от верха варочной (столешницы) на HOOD_DESIGN_CLEARANCE: проектный ориентир, не норма; точное
// значение — из инструкций вытяжки и панели (проверка UNVERIFIED_HOOD_CLEARANCE в kitchenChecks).
// Только данные — без React, Konva, three.
import { catalogEntry } from '../../model/catalog';
import { furnitureFromCatalog } from '../../model/items';
import { installSpecOf } from '../../model/appliance';
import { HOOD_NAMES, housingModeFor, type HeatSource, type HoodKind } from '../../model/kitchenAppliance';
import type { KitchenBuildSpec } from '../../model/kitchenLayout';
import { lowerHeight, PROGRAM, type ResolvedProfile } from '../../model/sizeProfiles';
import type { FurnitureItem } from '../../model/types';
import type { KitchenArm, PlanSegment } from './kitchenPlan';
import { add, scale } from '../vec';
import { purchases } from '../../model/ownership';

/** Роль места варочной в сборщике (kitchenSmart ROLE.hob): там может стоять и шкаф под духовку под варочной. */
const HOB_ROLE = 'В';

/** Проектное расстояние от варочной до низа вытяжки, мм (ориентир; сверить с инструкциями). */
export const HOOD_DESIGN_CLEARANCE = 650;

/**
 * Проектная высота низа вытяжки над варочной по конструкции и нагреву (ТЗ «Регрессии» §21.3): не одна норма для всех —
 * над газом выше (+100), наклонная — ниже (−100: её низ дальше от конфорок). Ориентир, не требование: точное — из инструкций.
 */
export function designClearance(kind: HoodKind, heat?: HeatSource): number {
  const gas = heat === 'gas' || heat === 'mixed';
  return HOOD_DESIGN_CLEARANCE + (gas ? 100 : 0) - (kind === 'angled' ? 100 : 0);
}

/** Сечение воздуховода по умолчанию (пример редактора), мм — для проверки полок шкафа под вытяжку. */
const DUCT = { width: 150, depth: 150 };

/** Габариты прибора по конструкции: глубина и высота (ширина — по месту). */
function hoodSize(kind: HoodKind, housingDepth: number): { depth: number; height: number } {
  switch (kind) {
    case 'telescopic':
      return { depth: Math.max(250, housingDepth - 30), height: 180 };
    case 'fully_integrated':
      return { depth: Math.max(250, housingDepth - 30), height: 300 };
    case 'under_cabinet':
      return { depth: 450, height: 150 };
    case 'angled':
      return { depth: 380, height: 650 };
    default:
      return { depth: 500, height: 800 };
  }
}

/** Место над варочной: плечо и отрезок вдоль него (нижний ряд: шкаф под варочную, посудомойка под варочной, своя плита). */
function hobSpan(segments: PlanSegment[]): { arm: number; t0: number; t1: number } | null {
  for (const s of segments) {
    if (s.tier !== 'lower') continue;
    for (const p of s.slots)
      if (p.slot.kind === 'hob' || p.slot.hobAbove || p.slot.role === HOB_ROLE || (p.item && /^(stove|hob)/.test(p.item.type))) return { arm: s.arm, t0: p.t0, t1: p.t1 };
  }
  return null;
}

/** Свободное место верхнего ряда под вытяжку (роль 'hood'), если оно есть над этим отрезком. */
function upperHoodSlot(segments: PlanSegment[], arm: number, t0: number, t1: number): { t0: number; t1: number } | null {
  for (const s of segments) {
    if (s.tier !== 'upper' || s.arm !== arm) continue;
    for (const p of s.slots) if (p.slot.role === 'hood' && p.t1 > t0 + 1 && p.t0 < t1 - 1) return { t0: p.t0, t1: p.t1 };
  }
  return null;
}

/** Предмет у стены плеча: середина по ходу t, спинкой к стене, своя глубина. */
function atWall(f: FurnitureItem, arm: KitchenArm, t: number, depth: number): FurnitureItem {
  const at = add(add(arm.S, scale(arm.u, t)), scale(arm.out, depth / 2));
  const rotation = (Math.atan2(-arm.out.x, arm.out.y) * 180) / Math.PI;
  return { ...f, x: at.x, y: at.y, depth, rotation: Math.round((((rotation % 360) + 360) % 360) * 1e6) / 1e6 };
}

/**
 * Вытяжка и (если нужен) шкаф под неё для готового плана кухни. upper — модули верхнего ряда плана (для глубины, высоты).
 * Возвращает новые предметы и пояснения.
 */
export function kitchenHoodItems(
  spec: KitchenBuildSpec,
  arms: KitchenArm[],
  segments: PlanSegment[],
  items: FurnitureItem[],
  profile?: ResolvedProfile,
  /** Своя купленная вытяжка: переезжает со своими размерами (ширина, глубина, высота — её). */
  own?: FurnitureItem,
): { items: FurnitureItem[]; notes: string[] } {
  const want = spec.hood;
  if (!want) return { items: [], notes: [] };
  const notes0: string[] = [];
  const kind = want.kind;
  if (kind === 'island') return { items: [], notes: [`Вытяжка «${HOOD_NAMES.island}» ставится только над островом с потолочным креплением, а островную кухню сборщик не строит — у стены не поставлена; выберите другую конструкцию`] };
  const span = hobSpan(segments);
  if (!span) return { items: [], notes: ['Вытяжка: в кухне нет варочной — не поставлена'] };
  const arm = arms.find((a) => a.index === span.arm);
  if (!arm) return { items: [], notes: [] };
  const pv = profile?.values ?? PROGRAM;
  const worktop = lowerHeight(pv) + pv.countertopThickness;
  const hob = segments.flatMap((s) => s.slots).find((p) => p.t0 === span.t0 && p.t1 === span.t1 && p.item)?.item;
  const cookZ = hob && /^(stove)/.test(hob.type) ? hob.elevation + hob.height : worktop;
  const uppers = items.filter((f) => f.tier === 'upper' && f.type === 'kitchenUpper');
  const upperZ = uppers[0]?.elevation ?? pv.wallBottomZ;
  const upperTop = uppers[0] ? uppers[0].elevation + uppers[0].height : pv.wallBottomZ + pv.wallHeight;
  const upperDepth = uppers[0]?.depth ?? pv.wallOuterDepth;
  // ширина: место в верхнем ряду над варочной, иначе — ширина варочной (типовые 450 / 600 / 900)
  const slot = upperHoodSlot(segments, span.arm, span.t0, span.t1);
  const hobW = span.t1 - span.t0;
  const width0 = slot ? Math.min(slot.t1 - slot.t0, Math.max(450, hobW)) : Math.max(450, hobW);
  // ширина модели задана — она (в месте верхнего ряда — если помещается)
  const width = want.size?.width ? (slot ? Math.min(slot.t1 - slot.t0, want.size.width) : want.size.width) : width0;
  if (want.size?.width && slot && want.size.width > slot.t1 - slot.t0) notes0.push(`Вытяжка ${want.size.width} мм шире места в верхнем ряду (${Math.round(slot.t1 - slot.t0)}) — поставлена шириной места; проверьте модель`);
  const mid = slot ? (slot.t0 + slot.t1) / 2 : (span.t0 + span.t1) / 2;
  const tMid = slot ? Math.max(slot.t0 + width / 2, Math.min(slot.t1 - width / 2, (span.t0 + span.t1) / 2)) : mid;
  const clear = want.clearance ?? designClearance(kind, spec.appliances?.hob?.heat);
  const bottom = Math.round(cookZ + clear);
  const exhaust = (want.air ?? 'exhaust') === 'exhaust';
  const card = catalogEntry('hoodApp');
  if (!card) return { items: [], notes: [] };
  const mode = housingModeFor(kind);
  const out: FurnitureItem[] = [];
  const notes: string[] = [...notes0];
  const def = hoodSize(kind, upperDepth);
  const size = own ? { depth: own.depth, height: own.height } : { depth: want.size?.depth ?? def.depth, height: want.size?.height ?? def.height };
  const base = own ?? furnitureFromCatalog(card, { x: 0, y: 0 }, 0, profile);
  let hood: FurnitureItem = own
    ? atWall({ ...own, hoodKind: own.hoodKind ?? kind }, arm, tMid, own.depth)
    : atWall({ ...base, width, height: size.height, hoodKind: kind, name: `Вытяжка ${HOOD_NAMES[kind].toLowerCase()} ${Math.round(width)}` }, arm, tMid, size.depth);
  // отвод воздуха — воздуховод (сечение — пример, для проверки полок); рециркуляция — без воздуховода
  if (!own && (exhaust || want.clearance)) hood = { ...hood, install: { ...(hood.install ?? installSpecOf(hood) ?? {}), ...(exhaust ? { duct: DUCT } : {}), ...(want.clearance ? { hoodMinClearance: { [spec.appliances?.hob?.heat ?? 'induction']: want.clearance } } : {}) } as FurnitureItem['install'] };
  if (purchases.on && want.bought && !own) hood = { ...hood, bought: true, assembly: 'packed' };
  const hcard = catalogEntry('wall.hood.housing');
  if (mode && mode !== 'under_cabinet' && hcard) {
    // шкаф под встраиваемую / телескопическую: верх — по верхнему ряду, низ — не ниже проектной высоты над варочной
    const z0 = Math.max(upperZ, bottom);
    const hs0 = furnitureFromCatalog(hcard, { x: 0, y: 0 }, 0, profile);
    const housing = atWall({ ...hs0, width, elevation: z0, height: Math.max(300, upperTop - z0), housingMode: mode, tier: 'upper', name: `${hcard.name} ${Math.round(width)}` }, arm, tMid, upperDepth);
    hood = { ...hood, elevation: z0, linkedId: housing.id };
    out.push({ ...housing, linkedId: hood.id }, hood);
    if (z0 > upperZ) notes.push(`Шкаф под вытяжку выше остальных на ${Math.round(z0 - upperZ)} мм — чтобы низ вытяжки был в ${clear} мм над варочной (сверьте с инструкцией)`);
    notes.push(exhaust ? 'Шкаф под вытяжку: воздуховод проходит через шкаф — полок в нём нет, фильтры снимаются снизу' : 'Шкаф под вытяжку: рециркуляция (угольный фильтр) — воздуховода нет, полку над вытяжкой можно поставить');
    if (!spec.upper) notes.push('Верхнего ряда нет — для встраиваемой вытяжки поставлен отдельный шкаф');
  } else if (mode === 'under_cabinet' && hcard && spec.upper) {
    hood = { ...hood, elevation: bottom };
    const z0 = bottom + size.height;
    const hs0 = furnitureFromCatalog(hcard, { x: 0, y: 0 }, 0, profile);
    if (upperTop - z0 >= 250) {
      const housing = atWall({ ...hs0, width, elevation: z0, height: upperTop - z0, housingMode: mode, tier: 'upper', name: `${hcard.name} ${Math.round(width)}` }, arm, tMid, upperDepth);
      hood = { ...hood, linkedId: housing.id };
      out.push({ ...housing, linkedId: hood.id }, hood);
    } else out.push(hood);
  } else {
    // самостоятельная (купольная, наклонная; подвесная без верхнего ряда): короб воздуховода — до верха верхнего ряда
    const h = kind === 'chimney' && !want.size?.height ? Math.max(size.height, upperTop - bottom) : size.height;
    hood = { ...hood, elevation: bottom, height: Math.round(h) };
    out.push(hood);
  }
  return { items: out, notes };
}

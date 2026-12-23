// «Умная» автосборка кухни (ТЗ «Умная кухня», этап 2), без React и стора. Сначала функциональная структура, потом шкафы:
// стороны комнаты → формы (прямая / Г / П) → порядок зон (холодильник, мойка с посудомойкой, рабочая поверхность, варка)
// → места в рядах → своя (купленная) мебель в свободные места → остальное — стандартными модулями. Геометрия — тот же
// planKitchen (места рядов передаются как правленые `spec.slots`). Каждый вариант объясняется: плюсы, минусы, что докупить.
import type { FurnitureItem, Id, Point, Variant } from '../../model/types';
import { EXTRA_NAMES, EXTRA_SHORT, PENINSULA_RESERVE, type KitchenExtraKind } from './kitchenExtra';
import {
  CORNER_NAMES,
  isBlindCorner,
  isSinkCorner,
  SINK_CORNER_TYPES,
  SLOT_NAMES,
  TALL_KINDS,
  type CornerFill,
  type CornerKind,
  type KitchenBuildSpec,
  type KitchenShape,
  type KitchenSlot,
  type KitchenWallRef,
  type SlotKind,
} from '../../model/kitchenLayout';
import { pointType } from '../../model/engCatalog';
import { moduleTypeOf } from '../../model/moduleRegistry';
import { cabinetOf } from '../../model/cabinet';
import { MECH_NAMES } from '../../model/cornerMechanism';
import type { ResolvedProfile } from '../../model/sizeProfiles';
import { autoSlots, fridgeSurroundWidth, planKitchen, withoutOld, type KitchenPlan, type PlanSegment } from './kitchenPlan';
import { isFreestandingFridge } from '../../model/fridgeFit';
import { getDerived, type NamedRoom, type NamedZone } from '../derived';
import { pointPos } from '../../model/eng';
import { roomSurfaces } from '../walls/surfaces';
import { dist, dot, normalize, sub } from '../vec';
import { footprint } from '../furniture/furniture';
import { pointInPolygon } from '../polygon';
import { hotZoneIssues, simultaneousPlaces, workEnv, workZones, type HotZoneMode, type WorkEnv, type WorkZone } from './kitchenWork';
import { shapeForKind, sinkCabinetFor, sinkOptionName, type SinkChoice, type SinkKind, type SinkMode, type SinkMount, type SinkOption } from '../../model/sink';
import { SINK_SHAPE_NAMES } from '../../model/kitchenAppliance';
import { HOOD_NAMES, isHob, isHood, isHoodHousing, type HoodKind } from '../../model/kitchenAppliance';
import { isBought, purchases } from '../../model/ownership';

/** Автоматический подбор мойки: обычная прямоугольная с одной чашей или полторы — какая лучше встанет (врезные, типовые размеры). */
export const AUTO_SINKS: SinkOption[] = [
  { id: 'single', shape: 'rect', kind: 'single', mount: 'inset' },
  { id: 'one_and_half', shape: 'rect', kind: 'one_and_half', mount: 'inset' },
];

/** Режим выбора мойки (нет — «из разрешённых», как в прежних ответах). */
export const sinkModeOf = (n: Pick<KitchenNeeds, 'sinkMode'>): SinkMode => n.sinkMode ?? 'allowed';

/** Прежние ответы (sinkKind / sinkKinds / sinkBowl / sinkMount) — списком моек: id = вид чаш, чаша — у первой отмеченной, остальные — типовые. */
export function legacySinkOptions(n: KitchenNeeds): SinkOption[] {
  const kinds = n.sinkKinds?.length ? n.sinkKinds : [n.sinkKind ?? 'single'];
  const first = n.sinkKind && kinds.includes(n.sinkKind) ? n.sinkKind : kinds[0];
  const list = kinds.map((k): SinkOption => ({ id: k, shape: shapeForKind(k), kind: k, mount: n.sinkMount ?? 'inset', ...(k === first && n.sinkBowl ? { bowl: n.sinkBowl } : {}) }));
  return [...list.filter((o) => o.id === first), ...list.filter((o) => o.id !== first)];
}

/**
 * Допустимые мойки по ответам (ТЗ «Регрессии» §18.5–18.6): конкретная модель — одна; из разрешённых — свои у каждой
 * (форма, чаши, размеры, монтаж); авто — типовые. Прежние ответы переносятся (legacySinkOptions). Мойка уже стоит — пусто.
 */
export function sinkOptionsOf(n: KitchenNeeds): SinkOption[] {
  if (n.sink === 'have') return [];
  const mode = sinkModeOf(n);
  if (mode === 'auto') return AUTO_SINKS;
  const list = n.sinkOptions?.length ? n.sinkOptions : legacySinkOptions(n);
  return mode === 'exact' ? list.slice(0, 1) : list;
}

/** Мойка, с которой сейчас строится вариант: выбранная перебором (sinkPick) или первая допустимая. */
export function currentSinkOption(n: KitchenNeeds): SinkOption | null {
  const list = sinkOptionsOf(n);
  return list.find((o) => o.id === n.sinkPick) ?? list[0] ?? null;
}

export const sinkChoiceFromOption = (o: SinkOption): SinkChoice => ({
  kind: o.kind,
  shape: o.kind === 'corner' ? 'corner' : o.shape,
  mount: o.mount,
  ...(o.bowl ? { bowl: o.bowl } : {}),
  ...(o.wingSide ? { wingSide: o.wingSide } : {}),
  ...(o.width ? { width: o.width } : {}),
  ...(o.depth ? { depth: o.depth } : {}),
});

/** Название мойки для подписей. */
export const sinkLabel = (o: SinkOption) => sinkOptionName(o, SINK_SHAPE_NAMES);

/** Мойка, которую выбрали в мастере (её ещё нет); null — мойка уже есть, шкаф — по ширине из ответа. */
export function sinkChoiceOf(n: KitchenNeeds): SinkChoice | null {
  const o = currentSinkOption(n);
  return o ? sinkChoiceFromOption(o) : null;
}

/** Ширина шкафа под мойку по ответам (угловая мойка вне угла — 800, с минусом в варианте). */
export function sinkWidthOf(n: KitchenNeeds): number {
  const c = sinkChoiceOf(n);
  if (!c) return n.sinkWidth;
  return sinkCabinetFor(c).width || 800;
}

/**
 * Нижний угловой с учётом мойки: угловая мойка и «подобрать» → любой угловой под мойку ('anySink'). Отмечена мойка не с одной чашей
 * (полторы, две, с крылом) — угловые под мойку не предлагаются ('noSink'): в них своя мойка с одной чашей, и выбранная мойка молча
 * не выполнялась бы.
 */
export const cornerWant = (n: KitchenNeeds): 'auto' | 'anySink' | 'noSink' | CornerKind[] => {
  const set = cornerSet(n);
  if (set) return set;
  const c = sinkChoiceOf(n);
  if (c?.kind === 'corner') return 'anySink';
  const kinds = sinkOptionsOf(n).map((o) => o.kind);
  return kinds.some((k) => k !== 'single' && k !== 'corner') ? 'noSink' : 'auto';
};

/** Форма корпуса нижнего углового — отдельно от назначения (под мойку). */
export type CornerShape = 'L' | 'blind' | 'diagonal';
const PLAIN: Record<CornerShape, CornerKind> = { L: 'L', blind: 'blind', diagonal: 'diagonal' };
const FOR_SINK: Record<CornerShape, CornerKind> = { L: 'sink', blind: 'blindSink', diagonal: 'diagonalSink' };

/** Допустимые угловые из формы корпуса и назначения (пусто — «подобрать любой»). */
export function cornersFrom(shapes: CornerShape[], use: 'plain' | 'sink' | 'both' = 'plain'): CornerKind[] {
  const out: CornerKind[] = [];
  for (const s of shapes) {
    if (use !== 'sink') out.push(PLAIN[s]);
    if (use !== 'plain') out.push(FOR_SINK[s]);
  }
  return out;
}

/** Форма и назначение по списку угловых (прежние ответы). */
export function cornerParts(n: Pick<KitchenNeeds, 'corner' | 'corners' | 'cornerShapes' | 'cornerUse'>): { shapes: CornerShape[]; use: 'plain' | 'sink' | 'both' } {
  if (n.cornerShapes) return { shapes: n.cornerShapes, use: n.cornerUse ?? 'plain' };
  const set = cornerSet(n) ?? [];
  const shapes = (['L', 'blind', 'diagonal'] as CornerShape[]).filter((s) => set.includes(PLAIN[s]) || set.includes(FOR_SINK[s]));
  const plain = set.some((k) => (Object.values(PLAIN) as CornerKind[]).includes(k));
  const sink = set.some((k) => (Object.values(FOR_SINK) as CornerKind[]).includes(k));
  return { shapes, use: plain && sink ? 'both' : sink ? 'sink' : 'plain' };
}

/** Выбранные пользователем угловые; null — «подобрать» (любой). */
export function cornerSet(n: Pick<KitchenNeeds, 'corner' | 'corners'>): CornerKind[] | null {
  if (n.corners?.length) return n.corners;
  return n.corner && n.corner !== 'auto' ? [n.corner] : null;
}

/**
 * Что можно менять, если кухня не помещается (ТЗ «Регрессии» §25.1). Купленная мебель сохраняет свои размеры и конструкцию
 * всегда — её сборщик не меняет (только вручную, отдельным действием).
 */
export interface CompromisePolicy {
  reduceWorktop: boolean;
  changeDishwasherWidth: boolean;
  changeSinkConfiguration: boolean;
  resizeOrdinaryCabinets: boolean;
  changeCornerConstruction: boolean;
  changeHoodKind: boolean;
}

export const COMPROMISE_NAMES: Record<keyof CompromisePolicy, string> = {
  reduceWorktop: 'Можно уменьшить рабочую поверхность',
  changeDishwasherWidth: 'Можно заменить посудомойку 600 мм на 450 мм',
  changeSinkConfiguration: 'Можно изменить форму мойки',
  resizeOrdinaryCabinets: 'Можно изменить размеры обычных шкафов',
  changeCornerConstruction: 'Можно изменить конструкцию углового шкафа',
  changeHoodKind: 'Можно изменить тип вытяжки',
};

/** Разрешения из ответов: нет раздельных — старое «можно уменьшить» (рабочая поверхность и посудомойка 45). */
export function compromiseOf(n: Pick<KitchenNeeds, 'allowCompact' | 'compromise'>): CompromisePolicy {
  const legacy = n.allowCompact !== false;
  const c = n.compromise;
  return {
    reduceWorktop: c?.reduceWorktop ?? legacy,
    changeDishwasherWidth: c?.changeDishwasherWidth ?? (c ? false : legacy),
    changeSinkConfiguration: c?.changeSinkConfiguration ?? false,
    resizeOrdinaryCabinets: c?.resizeOrdinaryCabinets ?? true,
    changeCornerConstruction: c?.changeCornerConstruction ?? false,
    changeHoodKind: c?.changeHoodKind ?? false,
  };
}

/** Желаемая рабочая поверхность между мойкой и варочной по ответам, мм (без компромисса). */
export const desiredWork = (n: Pick<KitchenNeeds, 'cooking' | 'cooks' | 'worktop'>): number => (n.cooking === 'much' || n.cooks > 1 ? 900 : 600) + (n.worktop === 'more' ? 300 : 0);

/** Что уже стоит закреплённым (§29): такой прибор / мойку сборщик второй раз не ставит. */
export type LockedRole = 'fridge' | 'sink' | 'dish' | 'hob' | 'oven' | 'hood';

/** Роль закреплённого предмета (нет — обычный шкаф). */
export function lockedRoleOf(f: FurnitureItem): LockedRole | null {
  if (/^fridge/.test(f.type) || f.type === 'tall.fridge.freestanding') return 'fridge';
  if (f.type === 'kitchen-sink' || SINK_CORNER_TYPES.has(f.type) || f.type === 'plumbing.sink') return 'sink';
  if (/^dishwasher/.test(f.type) || f.type === 'base.dishwasher') return 'dish';
  if (isHob(f) || f.type === 'stove') return 'hob';
  if (f.type === 'oven') return 'oven';
  if (isHood(f)) return 'hood';
  return null;
}

/** Приоритет порядка вариантов (§26.4). */
export type KitchenPriority = 'balance' | 'worktop' | 'storage' | 'passage' | 'cooks' | 'hob' | 'corner';
export const PRIORITY_NAMES: Record<KitchenPriority, string> = {
  balance: 'Баланс',
  worktop: 'Больше столешницы',
  storage: 'Больше хранения',
  passage: 'Лучше проходы',
  cooks: 'Удобнее двум готовящим',
  hob: 'Безопаснее варочная',
  corner: 'Удобнее угловой',
};

/** Показатели варианта — все считаются по расстановке (хранение — объём корпусов шкафов без техники, ориентировочно). */
export interface CandidateMetrics {
  /** Объём шкафов для хранения, л. */
  storage: number;
  /** Ближайший проход / дверь от горячей зоны, мм (нет рядом — Infinity). */
  hotGap: number;
  /** Угловой: 2 — механизм или диагональный (весь угол доступен), 1 — Г / под мойку, 0 — глухой или нет углового. */
  corner: number;
  /** Замечаний по проходам и открыванию (ставит финальная проверка). */
  passage?: number;
}

/** Значение приоритета (больше — лучше); баланс — 0 (решает общая оценка). */
export function priorityValue(c: Pick<SmartCandidate, 'metrics' | 'surface'>, p: KitchenPriority | undefined): number {
  const m = c.metrics;
  switch (p) {
    case 'worktop':
      return c.surface?.usable ?? 0;
    case 'storage':
      return m?.storage ?? 0;
    case 'passage':
      return -(m?.passage ?? 0);
    case 'cooks':
      return c.surface?.places ?? 0;
    case 'hob':
      return Math.min(m?.hotGap ?? 0, 5000);
    case 'corner':
      return m?.corner ?? 0;
    default:
      return 0;
  }
}

/** Объём шкафов для хранения (без техники, ниш под технику, мойки — там сифон), л. */
function storageLiters(items: FurnitureItem[]): number {
  let mm3 = 0;
  for (const f of items) {
    const c = cabinetOf(f);
    if (!c || isDevice(f) || isHoodHousing(f) || /sink|appliance|fridge|filler|surround|hood/i.test(`${f.type}`)) continue;
    mm3 += f.width * f.height * f.depth;
  }
  return Math.round(mm3 / 1e6);
}

/** Вытяжка «автоматически»: есть верхний ряд — телескопическая в шкафу, нет — купольная. */
export const autoHoodKind = (n: Pick<KitchenNeeds, 'upper'>): HoodKind => (n.upper ? 'telescopic' : 'chimney');

/** Допустимые вытяжки по ответам: конкретная — одна, авто — по верхнему ряду, из разрешённых — отмеченные. */
export function hoodKindsOf(n: KitchenNeeds): HoodKind[] {
  if (n.hood === 'no' || n.hob === 'no') return [];
  const mode = n.hoodMode ?? 'allowed';
  if (mode === 'auto') return [autoHoodKind(n)];
  if (mode === 'exact') return [n.hoodKind ?? 'chimney'];
  return n.hoodKinds?.length ? n.hoodKinds : [n.hoodKind ?? 'chimney'];
}

/** Вытяжка текущего варианта: своя купленная — её конструкция, иначе выбранная перебором (`hoodKind`) из допустимых. */
function hoodKindFor(n: KitchenNeeds, own?: FurnitureItem): HoodKind {
  const list = hoodKindsOf(n);
  if (n.hoodKind && list.includes(n.hoodKind)) return n.hoodKind;
  return list[0] ?? own?.hoodKind ?? 'chimney';
}

/** Посудомойка под варочной (по ответу «под варочной»; «как удобнее» — решает перебор в smartCandidates). */
const dishUnderHob = (n: KitchenNeeds) => n.dishwasher !== 'no' && n.hob !== 'no' && n.dishwasherPlace === 'hob';

export type Have = 'have' | 'buy' | 'no';

/** Ответы опроса. Вопросы задаются только те, что влияют на компоновку (см. `wizardQuestions`). */
export interface KitchenNeeds {
  /**
   * В комнате стоит прошлая кухня, не собранная мастером (`strayKitchenItems`): true — заменить новой (убрать её предметы
   * той же командой), false — оставить как есть; нет — не спрашивали.
   */
  clearOld?: boolean;
  /** Помещение (метка комнаты) и форма. */
  roomLabel: Id | null;
  shape: 'auto' | KitchenShape;
  /** Несколько форм сразу (13.12.2026): пусто / нет — по `shape`; иначе — только отмеченные. */
  shapes?: KitchenShape[];
  /** Нижний угловой: «подобрать» — перебираются все виды; иначе — только выбранный (нет значения — подобрать). */
  corner?: 'auto' | CornerKind;
  /**
   * Допустимые угловые (мультивыбор, ТЗ UX-кухни §15): пусто / нет — подобрать из всех; один — только он; несколько — из выбранных.
   * Старое `corner` (один вид) читается, если списка нет.
   */
  corners?: CornerKind[];
  upper: boolean;
  fridge: Have;
  fridgeKind: 'free' | 'builtIn';
  fridgeWidth: number;
  /** Отдельностоящий холодильник в обрамлении (боковины и верх в цвет кухни) или открыто, сбоку от шкафов. */
  fridgeSurround?: boolean;
  hob: Have;
  hobWidth: number;
  /** Нагрев новой варочной (ТЗ «Регрессии» §16.3): индукция (нет — она), электрическая, газовая (нужен вывод газа). */
  hobHeat?: HobHeat;
  /** Конфорок / зон (нет — по ширине: до 400 — 2, иначе 4). Меняет рисунок прибора в 2D и 3D. */
  hobZones?: number;
  oven: Have;
  ovenPlace: 'underHob' | 'tall';
  microwave: Have;
  microwavePlace: 'tall' | 'upper' | 'counter';
  dishwasher: Have;
  dishwasherWidth: number;
  /** Где посудомойка: у мойки, под варочной (духовка тогда в пенале) или «как удобнее» — у мойки, а если не помещается — под варочной. */
  dishwasherPlace?: 'sink' | 'hob' | 'auto';
  hood: Have;
  /** Конструкция вытяжки (нет — купольная): определяет верхний ряд над варочной (шкаф под встраиваемую и т. п.). */
  hoodKind?: HoodKind;
  /** Допустимые вытяжки (§18 «из выбранных»): несколько — варианты с каждой; нет — только `hoodKind`. */
  hoodKinds?: HoodKind[];
  /** Вытяжка (ТЗ «Регрессии» §21.1): конкретная модель / из разрешённых / автоматически (нет — из разрешённых). */
  hoodMode?: 'exact' | 'allowed' | 'auto';
  /** Размеры конкретной модели, мм (нет — по месту и конструкции). */
  hoodSize?: { width?: number; depth?: number; height?: number };
  /** От варочной до низа вытяжки по инструкции, мм (нет — проектный ориентир). */
  hoodClearance?: number;
  /** Отвод воздуха или рециркуляция (нет — отвод). */
  hoodAir?: 'exhaust' | 'recirc';
  /** Мойка: уже есть (своя ширина шкафа) или ещё нет — тогда шкаф подбирается под выбранную (sinkKind, sinkBowl, sinkMount). Нет — 'buy'. */
  sink?: 'have' | 'buy';
  sinkKind?: SinkKind;
  /** Допустимые мойки (§14 «подобрать из выбранных»): несколько — варианты с каждой; нет — только `sinkKind`. */
  sinkKinds?: SinkKind[];
  /** Ширина основной чаши изнутри, мм; нет — «не знаю» (типовая). */
  sinkBowl?: number;
  sinkMount?: SinkMount;
  /** Мойка (ТЗ «Регрессии» §18.4): конкретная модель / из разрешённых / автоматически (нет — из разрешённых). */
  sinkMode?: SinkMode;
  /** Допустимые мойки со своими размерами (нет — по прежним sinkKind / sinkKinds). */
  sinkOptions?: SinkOption[];
  /** Мойка текущего перебора (id из допустимых) — одноразовое, не сохраняется. */
  sinkPick?: string;
  /** Предложить и варианты с островом / полуостровом / обеденным столом / островом-столом (нет — без них). */
  extras?: KitchenExtraKind[];
  /** Дополнительный предмет текущего перебора — одноразовое, не сохраняется. */
  extraPick?: KitchenExtraKind;
  /** Ширина шкафа под мойку, когда мойка уже есть. */
  sinkWidth: number;
  /** Антресоли до потолка: второй ряд над верхними шкафами и над холодильником / пеналами. */
  mezzanine?: boolean;
  /** Мелкая техника на столешнице (чайник, кофемашина…) — нужен свободный участок. */
  small: boolean;
  cooks: number;
  /** Рост того, кто готовит чаще (нет — не спрашивали / рост жильцов из настроек). */
  cookHeight?: number;
  cooking: 'rare' | 'daily' | 'much';
  worktop: 'normal' | 'more';
  storage: 'drawers' | 'doors' | 'any';
  /** Простые решения / удобство (ящики, механизмы — когда решают задачу). */
  style: 'simple' | 'comfort';
  mechanisms: boolean;
  /** Угловые раздельно (ТЗ «Регрессии» §19.2): форма корпуса и назначение (обычный / под мойку) → `corners`. */
  cornerShapes?: CornerShape[];
  cornerUse?: 'plain' | 'sink' | 'both';
  /** Допустимое наполнение нижнего углового (нет — по `mechanisms`: полки или + механизмы). */
  cornerFills?: CornerFill[];
  /** Фасад Г-образного: книжка / две двери / подобрать. */
  cornerDoor?: 'fold' | 'separate' | 'auto';
  /** Сторона складывания книжки (нет / auto — подбирается). */
  cornerFold?: 'auto' | 'A' | 'B';
  /** Верхний угловой (нет / auto — по нижнему). */
  upperCorner?: 'auto' | 'L' | 'diagonal' | 'none';
  /** Стены будущей кухни (ключи сторон комнаты `sideKey`); нет / пусто — программа выбирает сама по всем стенам. */
  sides?: string[];
  /** Отмеченных стен прежней кухни больше нет (не сохраняется): мастер выбирает стены сам и говорит об этом. */
  sidesLost?: number;
  /** Купленные предметы, которые использовать (id на плане или в «Моей мебели»). */
  own: Id[];
  /**
   * Разрешение на компромисс, когда не помещается (ТЗ UX-кухни §26): посудомойка 45 см и рабочая поверхность 45 см.
   * false — не уменьшать (такие варианты не предлагаются); true / нет ответа — можно, вариант помечается «компромиссным».
   */
  allowCompact?: boolean;
  /** Раздельные разрешения на компромисс (ТЗ «Регрессии» §25); нет — по `allowCompact` (рабочая поверхность и посудомойка). */
  compromise?: Partial<CompromisePolicy>;
  /** Буфер горячей зоны: варочная не ближе этого к двери / проходу, мм (300–600; нет — HOT_BUFFER). Предпочтение, не норма. */
  hotBuffer?: number;
  /** Порядок вариантов (§26.4): по чему сравнивать прежде общей оценки (нет — баланс). */
  priority?: KitchenPriority;
  /** Внутреннее (не сохраняется): места, уже занятые закреплёнными модулями (§29) — новые такие не ставятся. */
  lockedRoles?: LockedRole[];
  /** Варочная возле входа и проходов (§24.3): обычная проверка / избегать / строго исключать (нет — избегать). */
  hotZone?: HotZoneMode;
  /** Внутреннее: компромисс, когда не помещается (посудомойка 450, рабочая поверхность 450). */
  compact?: boolean;
}

export type HobHeat = 'induction' | 'electric' | 'gas';
/** Новая варочная — газовая (своя купленная — по её данным, в сравнении не учитывается). */
export const gasHob = (n: Pick<KitchenNeeds, 'hob' | 'hobHeat'>): boolean => n.hob !== 'no' && n.hobHeat === 'gas';
export const HOB_HEAT_NAMES: Record<HobHeat, string> = { induction: 'Индукционная', electric: 'Электрическая', gas: 'Газовая' };
/** Ширины варочной под число зон: 2 — домино 300 / 450, 5 — от 750. */
export const HOB_ZONE_WIDTHS: Record<number, number[]> = { 2: [300, 450], 3: [450, 600], 4: [600, 750], 5: [750, 900] };

export const DEFAULT_NEEDS: KitchenNeeds = {
  roomLabel: null,
  shape: 'auto',
  upper: true,
  fridge: 'buy',
  fridgeKind: 'free',
  fridgeSurround: true,
  fridgeWidth: 600,
  hob: 'buy',
  hobWidth: 600,
  oven: 'buy',
  ovenPlace: 'underHob',
  microwave: 'no',
  microwavePlace: 'upper',
  dishwasher: 'buy',
  dishwasherWidth: 600,
  dishwasherPlace: 'auto',
  hood: 'buy',
  sink: 'buy',
  sinkKind: 'single',
  sinkMount: 'inset',
  sinkWidth: 600,
  small: true,
  cooks: 1,
  cooking: 'daily',
  worktop: 'normal',
  storage: 'any',
  style: 'simple',
  mechanisms: false,
  own: [],
};

export interface SmartCandidate {
  spec: KitchenBuildSpec;
  plan: KitchenPlan;
  /** Порядок зон по ходу ряда (для подписи и различия вариантов). */
  order: string;
  title: string;
  pros: string[];
  cons: string[];
  /** Пояснения по препятствиям (двери, окна, короба) — как решено. */
  notes: string[];
  ownUsed: Id[];
  ownMissed: { id: Id; reason: string }[];
  toBuy: { name: string; count: number }[];
  /** Внутренний вес для упорядочивания (не «лучший»). */
  score: number;
  /** Рабочая поверхность по фактическим местам (§21). */
  surface?: WorkSurface;
  /** Сочетание из мультивыбора (мойка / вытяжка), подпись в названии; нет — выбрано по одному. */
  combo?: string;
  /**
   * Итог финальной проверки (ТЗ UX-кухни §27; ставит proposeVariants по готовой расстановке): ok — все обязательные требования
   * соблюдены; compromise — что-то изменено, чтобы поместилось (причины в cons); problem — критичное или не построилось.
   * Нет — не проверен (такой вариант не показывается).
   */
  status?: 'ok' | 'compromise' | 'problem';
  /** Устойчивый id варианта (хэш точной подписи; у модификации — «id~мойка/вытяжка»), не порядковый номер. */
  id?: string;
  /** Планировка (хэш `layoutKey`): близкие варианты одной планировки — одна карточка. */
  layoutId?: string;
  /** Как найден — по нему строятся модификации. */
  recipe?: CandidateRecipe;
  /** Мойка и вытяжка этого варианта (модификация). */
  mod?: VariantMod;
  /** Сколько близких вариантов в его планировке (с ним). */
  groupSize?: number;
  /** Показатели для порядка по приоритетам (§26.4). */
  metrics?: CandidateMetrics;
  /** Нарушенные обязательные правила кухни (варочная у края / у высокого, мало места между мойкой и варочной) — вариант проблемный. */
  broken?: string[];
  /** Нарушает строгое ограничение (горячая зона «строго исключать») — не показывается, пока есть другие; причина. */
  excluded?: string;
}

/** Сторона комнаты для кухни: подряд идущие участки стен на одной прямой. */
export interface RoomSide {
  walls: KitchenWallRef[];
  a: Point;
  b: Point;
  length: number;
}

const near = (p: Point, q: Point) => dist(p, q) < 2;

/** Устойчивый ключ стороны комнаты: первая стена и сторона (переживает перерисовку подписи, длину и т. п.). */
export const sideKey = (s: RoomSide): string => `${s.walls[0].wallId}:${s.walls[0].side}`;
/** Сторона отмечена, если отмечена любая её стена (сторона из нескольких стен, стену добавили / удалили). */
export const sidePicked = (s: RoomSide, picked: Set<string>): boolean => s.walls.some((w) => picked.has(`${w.wallId}:${w.side}`));
/** Сохранённые ключи сторон → нынешние стороны комнаты; `lost` — сколько отмеченных стен уже нет. */
export function currentSides(v: Variant, room: NamedRoom, keys: string[]): { sides: string[]; lost: number } {
  const all = roomSides(v, room);
  const sides: string[] = [];
  let lost = 0;
  for (const k of keys) {
    const sd = all.find((s) => sidePicked(s, new Set([k])));
    if (!sd) lost++;
    else if (!sides.includes(sideKey(sd))) sides.push(sideKey(sd));
  }
  return { sides, lost };
}

/** Id комнаты для опроса: метка (переживает правку стен) или ключ контура. */
export const roomId = (r: NamedRoom): Id => r.labelId ?? r.key;

/** Комнаты, где можно собрать кухню: сначала кухни и кухни-гостиные. */
/** Помещение для кухни: комната или зона комнаты (`roomKey` — ключ комнаты зоны). */
export type KitchenRoom = NamedRoom & { roomKey?: string };
const KITCHEN_WORD = /кух|kitchen/i;

/** Зоны комнаты как помещения: кухня ставится в своей зоне, граница зоны — сторона, как «Граница». */
function zoneRooms(v: Variant, r: NamedRoom): KitchenRoom[] {
  // кухонная зона: по названию; не названа — где вода, газ, канализация или кухонная мебель, иначе меньшая (в кухне-гостиной)
  let kitchenKey = r.zones.find((z) => KITCHEN_WORD.test(z.name))?.key;
  if (!kitchenKey && (r.type === 'kitchenLiving' || r.type === 'kitchen')) {
    const hints = (z: NamedZone) =>
      Object.values(v.points ?? {}).filter((p) => ['cold', 'hot', 'drain', 'gas'].includes(pointType(p.type)?.system ?? '') && pointInPolygon(pointPos(v, p), z.contour)).length +
      Object.values(v.furniture).filter((f) => !!moduleTypeOf(f) && pointInPolygon(f, z.contour)).length;
    kitchenKey = [...r.zones].sort((a, b) => hints(b) - hints(a) || a.area - b.area)[0]?.key;
  }
  return r.zones.map((z) => ({
    ...r,
    key: z.key,
    labelId: z.labelId,
    name: z.name,
    type: z.key === kitchenKey ? 'kitchen' : r.type === 'kitchenLiving' || r.type === 'kitchen' ? 'living' : r.type,
    displayName: `${r.displayName || r.name} — ${z.name}`,
    contour: z.contour,
    holes: z.holes,
    refPolygon: z.refPolygon,
    area: z.area,
    totalArea: z.area,
    perimeter: z.perimeter,
    labelPoint: z.labelPoint,
    sides: z.sides,
    zones: [],
    roomKey: r.key,
  }));
}

/** Помещения для кухни: сначала кухни (и кухонные зоны), затем кухни-гостиные, затем прочие; зоны — перед своей комнатой целиком. */
export function kitchenRooms(v: Variant): KitchenRoom[] {
  const list: KitchenRoom[] = getDerived(v).rooms.flatMap((r) => (r.zones.length >= 2 ? [...zoneRooms(v, r), r] : [r]));
  const rank = (r: KitchenRoom) => (r.type === 'kitchen' ? 0 : r.type === 'kitchenLiving' ? 1 : 2) + (r.zones.length >= 2 ? 0.5 : 0);
  return list.sort((a, b) => rank(a) - rank(b) || b.area - a.area);
}

/** Стороны комнаты по обходу: участки стен на одной прямой — одна сторона; «Граница» и короба разрывают. */
export function roomSides(v: Variant, room: NamedRoom): RoomSide[] {
  const edges = roomSurfaces(v, room).walls;
  if (!edges.length) return [];
  // начать с излома, чтобы сторона не разрезалась началом контура
  const dir = (e: (typeof edges)[number]) => normalize(sub(e.b, e.a));
  const turns = (i: number) => {
    const p = edges[(i + edges.length - 1) % edges.length];
    const q = edges[i];
    return !p.wallId || !q.wallId || dot(dir(p), dir(q)) < 0.9995 || !near(p.b, q.a);
  };
  const start = Math.max(
    0,
    edges.findIndex((_, i) => turns(i)),
  );
  const sides: RoomSide[] = [];
  let cur: RoomSide | null = null;
  for (let k = 0; k < edges.length; k++) {
    const i = (start + k) % edges.length;
    const e = edges[i];
    if (!e.wallId) {
      cur = null;
      continue;
    }
    if (cur && !turns(i)) {
      if (!cur.walls.some((w) => w.wallId === e.wallId)) cur.walls.push({ wallId: e.wallId, side: e.side });
      cur.b = e.b;
      cur.length += e.length;
    } else {
      cur = { walls: [{ wallId: e.wallId, side: e.side }], a: e.a, b: e.b, length: e.length };
      sides.push(cur);
    }
  }
  // висящая «Граница» (одним концом в стену): обе её стороны в контуре — отдельные стороны, вдоль каждой можно ставить ряд
  // ребро контура по нескольким стенам на одной прямой приписано одной из них — добавить остальные (сборщик берёт плечо по всем стенам стороны)
  const geom = getDerived(v).geom;
  for (const sd of sides) {
    const d = normalize(sub(sd.b, sd.a));
    const n = { x: -d.y, y: d.x };
    // стены стороны — все, что лежат на её линии и заходят на неё больше чем на 50 мм (стена только касается концом — не её)
    const onSide = (w: KitchenWallRef) => {
      const g = geom.walls.get(w.wallId);
      if (!g) return false;
      const face = w.side === 'min' ? g.minFace : g.maxFace;
      if (face.some((p) => Math.abs(dot(sub(p, sd.a), n)) > 3)) return false;
      const t = face.map((p) => dot(sub(p, sd.a), d));
      return Math.min(Math.max(...t), sd.length) - Math.max(Math.min(...t), 0) > 50;
    };
    // другая сторона той же стены не добавляется (у «Границы» нулевой толщины обе стороны на одной линии — это разные стороны кухни)
    const all = [...sd.walls, ...room.sides.filter((rs) => !sd.walls.some((w) => w.wallId === rs.wallId))];
    const kept = all.filter(onSide);
    if (kept.length) sd.walls = kept;
    // порядок стен — по ходу стороны
    const at = (w: KitchenWallRef) => {
      const g = geom.walls.get(w.wallId)!;
      const f = w.side === 'min' ? g.minFace : g.maxFace;
      return Math.min(...f.map((p) => dot(sub(p, sd.a), d)));
    };
    sd.walls.sort((x, y) => at(x) - at(y));
  }
  return sides;
}

/** Отмеченная вручную сторона — от одного модуля. */
export const PICKED_MIN = 600;

/** Формы кухни, которые помещаются в комнате: прямая по одной стороне, Г — две соседние, П — три подряд. */
export function shapeCandidates(v: Variant, room: NamedRoom, shape: KitchenNeeds['shape'] | KitchenShape[], only?: string[]): { shape: KitchenShape; walls: KitchenWallRef[]; sides: RoomSide[] }[] {
  // выбранные стены: кухня только по ним (прямая — по любой из них, Г / П — по соседним выбранным)
  const pick = only?.length ? new Set(only) : null;
  const sides = roomSides(v, room);
  const n = sides.length;
  const out: { shape: KitchenShape; walls: KitchenWallRef[]; sides: RoomSide[] }[] = [];
  const adjacent = (s: RoomSide, t: RoomSide) => near(s.b, t.a);
  // две стороны висящей «Границы» — туда и обратно, это не угол
  const backwards = (s: RoomSide, t: RoomSide) => dot(normalize(sub(s.b, s.a)), normalize(sub(t.b, t.a))) < -0.99;
  const want = (sh: KitchenShape) => (Array.isArray(shape) ? !shape.length || shape.includes(sh) : shape === 'auto' || shape === sh);
  // сторону отметили сами (короткая «Граница», простенок) — хватит места на один модуль
  const long = (sd: RoomSide, min: number) => sd.length >= (pick && sidePicked(sd, pick) ? PICKED_MIN : min);
  if (want('straight')) for (const s of sides) if (long(s, 1500)) out.push({ shape: 'straight', walls: s.walls, sides: [s] });
  if (n >= 2 && want('L'))
    for (let i = 0; i < n; i++) {
      const s = sides[i];
      const t = sides[(i + 1) % n];
      if (s !== t && adjacent(s, t) && !backwards(s, t) && long(s, 1200) && long(t, 1200)) out.push({ shape: 'L', walls: [...s.walls, ...t.walls], sides: [s, t] });
    }
  if (n >= 3 && want('U'))
    for (let i = 0; i < n; i++) {
      const s = sides[i];
      const t = sides[(i + 1) % n];
      const u = sides[(i + 2) % n];
      if (adjacent(s, t) && adjacent(t, u) && s !== u && !backwards(s, t) && !backwards(t, u) && long(t, 1800)) out.push({ shape: 'U', walls: [...s.walls, ...t.walls, ...u.walls], sides: [s, t, u] });
    }
  return pick ? out.filter((c) => c.sides.every((sd) => sidePicked(sd, pick))) : out;
}

/** Кэш: одна и та же заготовка (форма, стены, угловой) строится для обоих шаблонов, обоих концов и каждого сочетания мойки / вытяжки. */
const autoCache = new WeakMap<Variant, Map<string, { profile?: ResolvedProfile; r: ReturnType<typeof withAutoChoicesRaw> }>>();
function withAutoChoices(v: Variant, spec: KitchenBuildSpec, profile?: ResolvedProfile): { spec: KitchenBuildSpec; plan: KitchenPlan; notes: string[] } {
  const key = JSON.stringify(spec);
  let m = autoCache.get(v);
  if (!m) autoCache.set(v, (m = new Map()));
  const hit = m.get(key);
  if (hit && hit.profile === profile) return { ...hit.r, notes: [...hit.r.notes] };
  const r = withAutoChoicesRaw(v, spec, profile);
  m.set(key, { profile, r });
  return { ...r, notes: [...r.notes] };
}

/** Препятствия без решения — «продолжить» (модули до и после, само препятствие свободно); пояснения для варианта. */
function withAutoChoicesRaw(v: Variant, spec: KitchenBuildSpec, profile?: ResolvedProfile): { spec: KitchenBuildSpec; plan: KitchenPlan; notes: string[] } {
  let s = spec;
  let plan = planKitchen(v, s, profile);
  const notes: string[] = [];
  for (let k = 0; k < 4 && !plan.error && plan.pending; k++) {
    const choices = { ...s.choices };
    for (const o of plan.obstacles)
      if (!o.choice) {
        choices[o.key] = 'continue';
        const what = o.window ? 'низкий подоконник — под окном свободно' : 'ряд прерывается, проход свободен';
        const line = `«${o.name}» (${o.tier === 'lower' ? 'нижний' : 'верхний'} ряд): ${what}`;
        if (!notes.includes(line)) notes.push(line);
      }
    s = { ...s, choices };
    plan = planKitchen(v, s, profile);
  }
  return { spec: s, plan, notes };
}

interface Lane {
  key: string;
  arm: number;
  t0: number;
  t1: number;
  len: number;
}

/** Элемент функциональной структуры: место с ролью; work — рабочая поверхность (под ней — обычные шкафы). */
interface Elem {
  kind: SlotKind;
  width: number;
  /** Только если есть место (не встал — не «не поместилось»): шкаф у варочной со стороны края ряда. */
  soft?: boolean;
  /** Холодильник в обрамлении: ширина холодильника (width — обрамления). */
  surround?: number;
  role: string;
  itemId?: Id;
  bought?: boolean;
  tall?: boolean;
  sink?: SinkChoice;
  hobAbove?: boolean;
  /** С начала следующего участка (варочная на другом плече, у угла — шаблон «C»). */
  newLane?: boolean;
}

const ROLE = { fridge: 'Х', oven: 'Д', sink: 'М', dish: 'П', hob: 'В', work: '▭', land: '▭' } as const;
const ROLE_NAMES: Record<string, string> = { Х: 'холодильник', Д: 'пенал с духовкой', М: 'мойка', П: 'посудомойка', В: 'варочная', '▭': 'рабочая поверхность' };

/** Прибор (варочная, духовка, СВЧ, вытяжка): ставится как прибор, а не модулем ряда. */
export const isDevice = (f: Pick<FurnitureItem, 'type'>) => isHob(f) || isHood(f) || /^(oven|microwave)/.test(f.type);

/** Техника настоящими приборами по ответам; свой купленный прибор — его id (переедет со своими размерами). */
export function devicesFor(n: KitchenNeeds, own: FurnitureItem[]): NonNullable<KitchenBuildSpec['appliances']> {
  const ownHob = own.find((f) => isHob(f));
  const ownOven = own.find((f) => f.type === 'oven');
  const ownMw = own.find((f) => /^microwave/.test(f.type));
  return {
    ...(n.hob !== 'no'
      ? {
          hob: ownHob
            ? { type: ownHob.type as 'hobInduction' | 'hobElectric', itemId: ownHob.id }
            : { type: n.hobHeat && n.hobHeat !== 'induction' ? ('hobElectric' as const) : ('hobInduction' as const), heat: n.hobHeat ?? 'induction', ...(n.hobZones ? { zones: n.hobZones } : {}) },
        }
      : {}),
    ...(n.oven !== 'no' ? { oven: ownOven ? { itemId: ownOven.id } : {} } : {}),
    ...(n.microwave !== 'no' ? { microwave: { place: n.microwavePlace, ...(ownMw ? { itemId: ownMw.id } : {}) } } : {}),
  };
}

/** Обязательные элементы по ответам: холодильник, пенал под духовку, мойка, посудомойка, варочная, рабочая поверхность. */
function requiredElems(n: KitchenNeeds, own: FurnitureItem[], profile?: ResolvedProfile): { tall: Elem[]; sink: Elem[]; hob: Elem; work: number } {
  const ownOf = (pred: (f: FurnitureItem) => boolean) => own.find(pred);
  const tall: Elem[] = [];
  const locked = new Set(n.lockedRoles ?? []);
  if (n.fridge !== 'no' && !locked.has('fridge')) {
    const f = ownOf((x) => /^fridge/.test(x.type) && x.type !== 'fridgeBuiltIn');
    const wrap = n.fridgeSurround !== false;
    if (f) {
      const sw = wrap && !f.host && isFreestandingFridge(f) ? fridgeSurroundWidth(f.width, profile, f) : 0;
      tall.push({ kind: 'own', width: sw || f.width, role: ROLE.fridge, itemId: f.id, tall: true, ...(sw ? { surround: f.width } : {}) });
    } else if (n.fridgeKind === 'builtIn') tall.push({ kind: 'fridgeBuiltIn', width: 600, role: ROLE.fridge, tall: true });
    else if (wrap)
      tall.push({ kind: 'fridge', width: fridgeSurroundWidth(n.fridgeWidth, profile), surround: n.fridgeWidth, role: ROLE.fridge, bought: purchases.on && n.fridge === 'have', tall: true });
    else tall.push({ kind: 'fridge', width: n.fridgeWidth, role: ROLE.fridge, bought: purchases.on && n.fridge === 'have', tall: true });
  }
  // посудомойка под варочной — духовке под ней места нет: она в пенале
  const dishHob = dishUnderHob(n);
  if (n.oven !== 'no' && !locked.has('oven') && (n.ovenPlace === 'tall' || dishHob)) tall.push({ kind: 'ovenTall', width: 600, role: ROLE.oven, tall: true });
  // микроволновка в пенале: в том же пенале над духовкой, а если духовка под варочной — свой пенал с нишей
  if (n.microwave !== 'no' && n.microwavePlace === 'tall' && !tall.some((t) => t.kind === 'ovenTall')) tall.push({ kind: 'ovenTall', width: 600, role: ROLE.oven, tall: true });
  const choice = sinkChoiceOf(n);
  const sink: Elem[] = locked.has('sink') ? [] : [{ kind: 'sink', width: sinkWidthOf(n), role: ROLE.sink, ...(choice && choice.kind !== 'corner' ? { sink: choice } : {}) }];
  const d = n.dishwasher !== 'no' ? ownOf((x) => /^dishwasher/.test(x.type)) : undefined;
  const dish: Elem | null =
    n.dishwasher === 'no' || locked.has('dish')
      ? null
      : d
        ? { kind: 'own', width: d.width, role: ROLE.dish, itemId: d.id }
        : { kind: 'dishwasher', width: n.dishwasherWidth, role: ROLE.dish, bought: purchases.on && n.dishwasher === 'have' };
  if (dish && !dishHob) sink.push(dish);
  const underOven = n.oven !== 'no' && !locked.has('oven') && n.ovenPlace === 'underHob' && !dishHob;
  const hob: Elem =
    dishHob && dish
      ? { ...dish, role: ROLE.hob, hobAbove: true }
      : locked.has('hob')
        ? { kind: 'drawers', width: 0, role: '' }
        : { kind: n.hob === 'no' && !underOven ? 'drawers' : underOven ? 'appliance' : 'hob', width: Math.max(n.hobWidth, underOven ? 600 : 300), role: n.hob === 'no' ? '▭' : ROLE.hob };
  // микроволновка на столешнице занимает ~450 мм рабочей поверхности
  const micro = n.microwave !== 'no' && n.microwavePlace === 'counter' ? 450 : 0;
  const work = n.compact ? 450 + micro : (n.cooking === 'much' || n.cooks > 1 ? 900 : 600) + (n.worktop === 'more' ? 300 : 0) + micro;
  return { tall, sink, hob, work };
}

/** Раскладка элементов по участкам нижнего ряда по ходу: что не влезло в участок — в следующий. */
function placeElems(lanes: Lane[], seq: Elem[]): { lists: Elem[][]; used: number[]; dropped: { e: Elem; free: number }[] } {
  const lists: Elem[][] = lanes.map(() => []);
  const used = lanes.map(() => 0);
  const dropped: { e: Elem; free: number }[] = [];
  let li = 0;
  for (const e of seq) {
    let j = e.newLane && lists[li].length ? li + 1 : li;
    while (j < lanes.length && lanes[j].len - used[j] < e.width - 0.5) j++;
    // «по возможности» — только рядом с предыдущим (в том же участке), не на другой стене
    if (j >= lanes.length || (e.soft && j !== li)) {
      dropped.push({ e, free: Math.max(0, ...lanes.map((l, k) => (k >= li ? l.len - used[k] : 0))) });
      continue;
    }
    lists[j].push(e);
    used[j] += e.width;
    li = j;
  }
  return { lists, used, dropped };
}

const fillKind = (n: KitchenNeeds, nearHob: boolean): SlotKind =>
  nearHob && n.storage !== 'doors' ? 'drawers' : n.storage === 'drawers' || (n.style === 'comfort' && n.storage === 'any') ? 'drawers' : 'door';

/** Места участка по ходу ряда (walk) → порядок для planKitchen (у плеча, которое заполняется от угла, — обратный). */
function toSlots(key: string, list: Elem[], dir: number): KitchenSlot[] {
  const slots = list.map((e, i) => ({
    id: `${key}:s${i}`,
    kind: e.kind,
    width: e.width,
    locked: true,
    ...(e.itemId ? { itemId: e.itemId } : {}),
    ...(e.bought ? { bought: true } : {}),
    ...(e.surround ? { surround: e.surround } : {}),
    ...(e.sink ? { sink: e.sink } : {}),
    ...(e.hobAbove ? { hobAbove: true } : {}),
    role: e.role,
  }));
  return dir > 0 ? slots : slots.reverse();
}

/**
 * Порядок зон: 'A' — холодильник → мойка → работа → варка, 'B' — холодильник → варка → работа → мойка; «…s» — высокие
 * в разных концах: холодильник в начале, пенал (духовка, СВЧ) — в самом конце ряда; 'C' — высокие и мойка на одном плече,
 * варочная — на другом, у углового (по обе стороны от неё столешница), рабочая зона — сколько поместится.
 */
export type KitchenTemplate = 'A' | 'B' | 'C' | 'As' | 'Bs' | 'Cs';
const TEMPLATES: KitchenTemplate[] = ['A', 'B', 'C', 'As', 'Bs', 'Cs'];

const armDir = (arms: number, i: number) => (arms > 1 && i === 0 ? -1 : 1);

/**
 * Один вариант: форма и стены, порядок зон (template: 'A' — холодильник → мойка → работа → варка, 'B' — холодильник → варка →
 * работа → мойка), высокие у начала или у конца ряда.
 */
function buildCandidate(
  v: Variant,
  n: KitchenNeeds,
  base: { shape: KitchenShape; walls: KitchenWallRef[]; corner?: CornerCfg },
  template: KitchenTemplate,
  fromEnd: boolean,
  own: FurnitureItem[],
  replace: Id | undefined,
  profile?: ResolvedProfile,
): SmartCandidate | null {
  const cc = base.corner ?? { kind: 'L' as const };
  const spec0: KitchenBuildSpec = {
    shape: base.shape,
    walls: base.walls,
    corner: cc.kind,
    ...(cc.flip ? { cornerFlip: cc.flip } : {}),
    ...(cc.lock ? { cornerLock: cc.lock } : {}),
    lower: true,
    upper: n.upper,
    ...(n.mezzanine ? { mezzanine: true } : {}),
    ...(n.mechanisms ? { cornerMechanism: true } : {}),
    ...(n.cornerFills?.length ? { cornerFills: n.cornerFills } : {}),
    ...(n.cornerDoor ? { cornerDoor: n.cornerDoor } : {}),
    ...(n.cornerFold && n.cornerFold !== 'auto' ? { cornerFold: n.cornerFold } : {}),
    ...(n.upperCorner && n.upperCorner !== 'auto' ? { upperCorner: n.upperCorner } : {}),
    choices: {},
    slots: {},
    ...(replace ? { replace } : {}),
  };
  const auto = withAutoChoices(v, spec0, profile);
  if (auto.plan.error || auto.plan.pending) return null;
  const arms = auto.plan.arms.length;
  let lanes: Lane[] = auto.plan.segments
    .filter((s) => s.tier === 'lower' && s.kind === 'fill')
    .map((s) => ({ key: s.key, arm: s.arm, t0: s.t0, t1: s.t1, len: s.t1 - s.t0 }))
    .sort((a, b) => a.arm - b.arm || a.t0 - b.t0);
  if (!lanes.length) return null;
  if (fromEnd) lanes = [...lanes].reverse();
  // полуостров: в конце ряда (по ходу — дальше от высоких) место под стойку и проход у стены
  const reserve = n.extraPick === 'peninsula' ? PENINSULA_RESERVE : 0;
  const lastLane = lanes.length - 1;
  if (reserve) {
    if (lanes[lastLane].len < reserve + 1200) return null;
    lanes[lastLane] = { ...lanes[lastLane], len: lanes[lastLane].len - reserve };
  }
  const req = requiredElems(n, own, profile);
  // высокие в разных концах: пенал — в конец последнего участка (место отложено заранее)
  const far: Elem[] = template.endsWith('s') ? req.tall.filter((e) => e.kind === 'ovenTall') : [];
  if (template.endsWith('s')) {
    if (!far.length || far.length === req.tall.length || reserve) return null;
    const w = far.reduce((q, e) => q + e.width, 0);
    if (lanes[lastLane].len < w + 600) return null;
    req.tall = req.tall.filter((e) => !far.includes(e));
    lanes[lastLane] = { ...lanes[lastLane], len: lanes[lastLane].len - w };
  }
  const tpl = template[0] as 'A' | 'B' | 'C';
  if (tpl === 'C' && (arms < 2 || lanes.length < 2)) return null;
  // мойка в угловом: в рядах её нет, посудомойка — вплотную к угловому (короткий слив)
  const sinkCorner = isSinkCorner(cc.kind) && base.shape === 'L';
  const dishNear = sinkCorner ? req.sink.find((e) => e.role === ROLE.dish) : undefined;
  if (sinkCorner) req.sink = [];
  // свои (купленные) нижние шкафы: сначала — под рабочую поверхность между мойкой и варочной, остальные — в свободные места
  const ownLower = own
    .filter((f) => !isDevice(f) && f.tier !== 'upper' && f.elevation < 300 && f.height < 1500 && !req.tall.some((t) => t.itemId === f.id) && !req.sink.some((t) => t.itemId === f.id))
    .sort((a, b) => b.width - a.width);
  const workOwn: Elem[] = [];
  for (let sum = 0, i = 0; i < ownLower.length && sum < req.work - 0.5;) {
    const f = ownLower[i];
    if (sum + f.width <= req.work + (n.compact ? 0 : 450)) {
      workOwn.push({ kind: 'own', width: f.width, role: '★', itemId: f.id });
      sum += f.width;
      ownLower.splice(i, 1);
    } else i++;
  }
  // рабочая зона — из основных ширин (900 → 450 + 450, 1200 → 600 + 600), а не одним нестандартным шкафом
  const work: Elem[] = workOwn.length ? workOwn : autoSlots('work', req.work, 'lower').map((x, i) => ({ kind: fillKind(n, true), width: x.width, role: i === 0 ? ROLE.work : '' }));
  const seq: Elem[] =
    tpl === 'A'
      ? // за варочной — шкаф 400 (место поставить сковороду), а не край ряда у прохода
        [...req.tall, ...req.sink, ...work, req.hob, ...(req.hob.width > 0 && req.hob.role === ROLE.hob ? [{ kind: fillKind(n, true), width: HOB_SIDE, role: ROLE.land, soft: true } as Elem] : [])]
      : tpl === 'C'
        ? [...req.tall, ...req.sink, ...(req.hob.width > 0 ? [{ ...req.hob, newLane: true }] : []), ...work.map((e) => ({ ...e, soft: true }))]
        : [...req.tall, ...(req.tall.length ? [{ kind: fillKind(n, false), width: 400, role: ROLE.land } as Elem] : []), req.hob, ...work, ...[...req.sink].reverse()];
  let placed = placeElems(
    lanes,
    seq.filter((e) => e.width > 0),
  );
  // приборы и мойка важнее рабочей зоны: не встал прибор, а рабочая зона стоит — раскладка без неё (рабочая зона — «не поместилась»)
  placed.dropped = placed.dropped.filter((d) => !d.e.soft);
  const lostAppliance = (pl: typeof placed) => pl.dropped.some((d) => !work.includes(d.e) && d.e.role !== ROLE.land && !d.e.itemId);
  if (lostAppliance(placed) && compromiseOf(n).reduceWorktop) {
    const bare = placeElems(
      lanes,
      seq.filter((e) => !(work.includes(e) && !e.itemId) && e.role !== ROLE.land),
    );
    if (!lostAppliance(bare)) placed = { ...bare, dropped: [...bare.dropped, ...work.filter((e) => !e.itemId).map((e) => ({ e, free: 0 }))] };
  }
  if (dishNear) {
    // у угла: плечо 2 в начале или, если там тесно, плечо 1 в конце (порядок участков — естественный, без «с конца»)
    const nat = (j: number) => (fromEnd ? lanes.length - 1 - j : j);
    const order = lanes.map((_, j) => j).sort((a, b) => nat(a) - nat(b));
    const second = order.find((j) => lanes[j].arm === 1);
    const first = [...order].reverse().find((j) => lanes[j].arm === 0);
    const put = (j: number | undefined, atStart: boolean) => {
      if (j === undefined || lanes[j].len - placed.used[j] < dishNear.width - 0.5) return false;
      // при обходе с конца порядок в участке потом переворачивается — «в начало» становится «в конец»
      if (atStart !== fromEnd) placed.lists[j].unshift(dishNear);
      else placed.lists[j].push(dishNear);
      placed.used[j] += dishNear.width;
      return true;
    };
    if (!put(second, true) && !put(first, false)) placed.dropped.push({ e: dishNear, free: 0 });
  }
  const ownMissed: { id: Id; reason: string }[] = [];
  for (const f of ownLower) {
    let best = -1;
    for (let j = 0; j < lanes.length; j++) if (lanes[j].len - placed.used[j] >= f.width - 0.5 && (best < 0 || lanes[j].len - placed.used[j] > lanes[best].len - placed.used[best])) best = j;
    if (best < 0) {
      const most = Math.max(0, ...lanes.map((l, j) => l.len - placed.used[j]));
      ownMissed.push({ id: f.id, reason: `нужно ${Math.round(f.width)} мм, а после техники и мойки свободно не больше ${Math.round(most)} мм подряд` });
      continue;
    }
    placed.lists[best].push({ kind: 'own', width: f.width, role: '★', itemId: f.id });
    placed.used[best] += f.width;
  }
  // остаток участков — стандартные модули (у варочной — ящики)
  for (let j = 0; j < lanes.length; j++) {
    const hobHere = placed.lists[j].some((e) => e.role === ROLE.hob);
    const rest = lanes[j].len - placed.used[j];
    if (rest >= 150) {
      for (const s of autoSlots(lanes[j].key, rest, 'lower')) placed.lists[j].push({ kind: s.kind === 'door' ? fillKind(n, hobHere) : s.kind, width: s.width, role: '' });
      placed.used[j] = placed.lists[j].reduce((q, e) => q + e.width, 0);
    }
    // остаток 50 мм и больше ушёл бы в широкий добор — ширины обычных шкафов (рабочая зона, заполнение) подбираются заново
    // на всю их длину + остаток: остаётся меньше 50 (зазор или узкий добор)
    const left = lanes[j].len - placed.used[j];
    if (left < 50 || !compromiseOf(n).resizeOrdinaryCabinets) continue;
    const list = placed.lists[j];
    const flex = list
      .map((e, i) => ({ e, i }))
      .filter(({ e }) => !e.itemId && !e.surround && (e.kind === 'door' || e.kind === 'drawers' || e.kind === 'cargo') && (e.role === '' || e.role === ROLE.work || e.role === ROLE.land));
    if (!flex.length) continue;
    const total = flex.reduce((q, x) => q + x.e.width, 0) + left;
    const fresh = autoSlots(lanes[j].key, total, 'lower');
    if (total - fresh.reduce((q, x) => q + x.width, 0) >= left) continue;
    const role = flex.find((x) => x.e.role)?.e.role ?? '';
    const at = flex[0].i;
    const kept = list.filter((_, i) => !flex.some((x) => x.i === i));
    const add: Elem[] = fresh.map((x, k) => ({ kind: x.kind === 'door' ? fillKind(n, hobHere) : x.kind, width: x.width, role: k === 0 ? role : '' }));
    placed.lists[j] = [...kept.slice(0, at), ...add, ...kept.slice(at)];
    placed.used[j] = placed.lists[j].reduce((q, e) => q + e.width, 0);
  }
  if (reserve) placed.lists[lastLane].push({ kind: 'free', width: reserve, role: PENINSULA_ROLE });
  if (far.length) {
    placed.lists[lastLane].push(...far);
    placed.used[lastLane] += far.reduce((q, e) => q + e.width, 0);
    lanes[lastLane] = { ...lanes[lastLane], len: lanes[lastLane].len + far.reduce((q, e) => q + e.width, 0) };
  }
  // варочная не на краю участка и не вплотную к высокому: меняется местами с соседним обычным шкафом (не уже 300);
  // край участка у углового шкафа — не край ряда
  const lower = auto.plan.segments.filter((x) => x.tier === 'lower');
  const cornerAtT = (l: Lane, atT1: boolean) =>
    atT1 ? l.arm < arms - 1 && !lower.some((x) => x.arm === l.arm && x.t0 >= l.t1 - 1 && x.key !== l.key) : l.arm > 0 && !lower.some((x) => x.arm === l.arm && x.t1 <= l.t0 + 1 && x.key !== l.key);
  for (let j = 0; j < placed.lists.length; j++) {
    const list = placed.lists[j];
    const i = list.findIndex((e) => e.role === ROLE.hob);
    if (i < 0) continue;
    // где начало списка: места плеча ставятся от угла (toSlots переворачивает список у плеча с dir < 0), обход «с конца»
    // переворачивает ещё раз — в итоге начало списка у t0, а при обходе с конца — у t1
    const startAtT0 = !fromEnd;
    const cornerStart = cornerAtT(lanes[j], !startAtT0);
    const cornerEnd = cornerAtT(lanes[j], startAtT0);
    // шаблон «C»: варочная — вплотную к угловому (столешница углового с одной стороны, шкафы — с другой)
    if (tpl === 'C' && cornerStart !== cornerEnd) {
      const [h] = list.splice(i, 1);
      if (cornerStart) list.unshift(h);
      else list.push(h);
      continue;
    }
    const plain = (e?: Elem) =>
      !!e && !e.itemId && !e.surround && (e.kind === 'door' || e.kind === 'drawers' || e.kind === 'cargo') && e.width >= 300 && (e.role === '' || e.role === ROLE.work || e.role === ROLE.land);
    const bad = (k: number) => (k < 0 ? !cornerStart : k >= list.length ? !cornerEnd : !!list[k].tall);
    if (bad(i + 1) && plain(list[i - 1]) && !bad(i - 2) && list[i - 2]?.role !== ROLE.sink) [list[i - 1], list[i]] = [list[i], list[i - 1]];
    else if (bad(i - 1) && plain(list[i + 1]) && !bad(i + 2) && list[i + 2]?.role !== ROLE.sink) [list[i + 1], list[i]] = [list[i], list[i + 1]];
  }
  if (fromEnd) {
    lanes = [...lanes].reverse();
    placed.lists.reverse();
    for (const l of placed.lists) l.reverse();
  }
  const slots: Record<string, KitchenSlot[]> = {};
  lanes.forEach((l, j) => (slots[l.key] = toSlots(l.key, placed.lists[j], armDir(arms, l.arm))));
  // вытяжка выбрана — в плане настоящий прибор (kitchenHood), а не только свободное место над варочной
  const ownHood = own.find((f) => isHood(f));
  let spec: KitchenBuildSpec = {
    ...auto.spec,
    slots,
    ...(n.hood !== 'no' && n.hob !== 'no' && !n.lockedRoles?.some((r) => r === 'hood' || r === 'hob')
      ? {
          hood: {
            kind: hoodKindFor(n, ownHood),
            ...(purchases.on && n.hood === 'have' ? { bought: true } : {}),
            ...(ownHood ? { itemId: ownHood.id } : {}),
            ...(!ownHood && n.hoodSize && (n.hoodSize.width || n.hoodSize.depth || n.hoodSize.height) ? { size: n.hoodSize } : {}),
            ...(n.hoodClearance ? { clearance: n.hoodClearance } : {}),
            ...(n.hoodAir ? { air: n.hoodAir } : {}),
          },
        }
      : {}),
    appliances: devicesFor(n, own),
    ...(n.extraPick ? { extra: n.extraPick } : {}),
  };
  let plan = planKitchen(v, spec, profile);
  if (plan.error || plan.extraOk === false) return null;
  // верхний ряд: над варочной — свободно (вытяжка), над высокими — уже пусто; свои верхние — в ряд
  if (n.upper) {
    const hob = findRole(plan, ROLE.hob);
    const ownUpper = own.filter((f) => !isDevice(f) && (f.tier === 'upper' || f.elevation >= 1000)).sort((a, b) => b.width - a.width);
    const upSlots: Record<string, KitchenSlot[]> = {};
    for (const s of plan.segments.filter((x) => x.tier === 'upper' && x.kind === 'fill')) {
      const dir = armDir(arms, s.arm);
      const len = s.t1 - s.t0;
      // отрезок над варочной — от «якоря» участка (у плеча от угла — от t1)
      const h = hob && hob.arm === s.arm && hob.t1 > s.t0 + 1 && hob.t0 < s.t1 - 1 ? (dir > 0 ? [hob.t0 - s.t0, hob.t1 - s.t0] : [s.t1 - hob.t1, s.t1 - hob.t0]) : null;
      const list: KitchenSlot[] = [];
      const fill = (w: number, tag: string) => {
        let rest = w;
        for (const f of [...ownUpper]) {
          if (f.width <= rest + 0.5) {
            list.push({ id: `${s.key}:o${f.id}`, kind: 'own', width: f.width, locked: true, itemId: f.id, role: '★' });
            ownUpper.splice(ownUpper.indexOf(f), 1);
            rest -= f.width;
          }
        }
        for (const x of autoSlots(`${s.key}:${tag}`, rest, 'upper')) list.push({ ...x, id: `${s.key}:${tag}${list.length}`, locked: true });
      };
      // свои верхние — по-прежнему в ряд; иначе верхние — точно над нижними (та же ширина, швы совпадают), над варочной — вытяжка
      const aligned = ownUpper.length ? null : upperOverLower(plan, s, dir, hob?.arm === s.arm ? hob : null);
      if (aligned) list.push(...aligned);
      else if (h) {
        const before = Math.max(0, h[0]);
        fill(before, 'a');
        const sum = list.reduce((q, x) => q + x.width, 0);
        list.push({ id: `${s.key}:hood`, kind: 'free', width: Math.max(0, Math.min(len, h[1]) - sum), locked: true, role: 'hood' });
        fill(Math.max(0, len - Math.min(len, h[1])), 'b');
      } else fill(len, 'a');
      upSlots[s.key] = list;
    }
    spec = { ...spec, slots: { ...spec.slots, ...upSlots } };
    plan = planKitchen(v, spec, profile);
    if (plan.error || plan.extraOk === false) return null;
    for (const f of ownUpper) ownMissed.push({ id: f.id, reason: 'в верхнем ряду нет свободного места такой ширины' });
  }
  for (const d of placed.dropped) if (d.e.itemId) ownMissed.push({ id: d.e.itemId, reason: `нужно ${Math.round(d.e.width)} мм, свободно ${Math.round(d.free)} мм` });
  const ownUsed = own.map((f) => f.id).filter((id) => plan.items.some((x) => x.id === id));
  const order = (
    placed.lists
      .flat()
      .filter((e) => e.role && e.role !== '▭' && e.role !== '★')
      .map((e) => e.role) as string[]
  ).join(' ');
  return analyze(v, n, { spec, plan, notes: auto.notes, order, dropped: placed.dropped.filter((d) => !d.e.itemId).map((d) => d.e), ownUsed, ownMissed, own, work: req.work });
}

/** Буфер горячей зоны по умолчанию, мм (ТЗ UX-кухни §22: настраиваемый 300–600). */
export const HOT_BUFFER = 400;

/** Слот нижнего ряда без рабочей столешницы: мойка, варочная, техника, высокие. */
function busySlot(q: PlanSegment['slots'][number]): boolean {
  return (
    q.slot.role === ROLE.sink ||
    q.slot.role === ROLE.hob ||
    TALL_KINDS.includes(q.slot.kind) ||
    /^(dishwasher|appliance|fridge)/.test(q.slot.kind) ||
    !!(q.item && (q.item.height > 1500 || /^(stove|fridge|dishwasher|base.dishwasher)/.test(q.item.type)))
  );
}

/** Свободные шкафы (длина столешницы) между двумя местами нижнего ряда по ходу кухни, через углы — угловой не в счёт. */
function freeBetween(plan: KitchenPlan, A: { arm: number; t0: number; t1: number }, B: { arm: number; t0: number; t1: number }): number {
  const [a, b] = A.arm < B.arm || (A.arm === B.arm && A.t0 <= B.t0) ? [A, B] : [B, A];
  let sum = 0;
  for (const g of plan.segments)
    for (const q of g.slots) {
      if (g.tier !== 'lower' || busySlot(q)) continue;
      const inside =
        a.arm === b.arm ? g.arm === a.arm && q.t0 >= a.t1 - 1 && q.t1 <= b.t0 + 1 : (g.arm === a.arm && q.t0 >= a.t1 - 1) || (g.arm === b.arm && q.t1 <= b.t0 + 1) || (g.arm > a.arm && g.arm < b.arm);
      if (inside) sum += q.t1 - q.t0;
    }
  // через угол: столешница углового шкафа — рабочая поверхность там, где она выходит за глубину соседнего ряда
  // (Г-угловой 900 × 900 — по 300 с каждой стороны; глухой — вдоль плеча с дверцей)
  if (a.arm !== b.arm && a.arm >= 0 && plan.cornerItems.some((f) => f.tier !== 'upper' && f.elevation < 300)) {
    const lower = plan.segments.filter((g) => g.tier === 'lower');
    for (let k = a.arm; k < b.arm; k++) {
      const arm = plan.arms.find((x) => x.index === k);
      const onA = lower.filter((g) => g.arm === k);
      const onB = lower.filter((g) => g.arm === k + 1);
      if (!arm || !onA.length || !onB.length) continue;
      const spanA = arm.length - Math.max(...onA.map((g) => g.t1));
      const spanB = Math.min(...onB.map((g) => g.t0));
      sum += Math.max(0, spanA - CORNER_DEAD) + Math.max(0, spanB - CORNER_DEAD);
    }
  }
  return sum;
}
/** Глубина нижнего ряда: столешница углового в пределах неё — «мёртвый» угол, не рабочее место. */
const CORNER_DEAD = 600;

/** Место с ролью в готовом плане: плечо и отрезок. */
const UPPER_WIDTHS = [300, 400, 450, 500, 600, 800];

/**
 * Верхний участок над нижними модулями: над каждым нижним — верхний той же ширины (не бывает такой — две равные половины),
 * над варочной — место вытяжки той же ширины; там, где внизу модуля нет, — типовые ширины, что не встало — пусто.
 * Порядок — от якоря участка (dir). null — внизу на этом участке ничего нет.
 */
/** Место под полуостров в конце ряда: верхних над ним нет (там проход к стойке). */
const PENINSULA_ROLE = 'peninsula';
/** Столешница сбоку от варочной, мм — с обеих сторон. */
export const HOB_SIDE = 400;
/** Наименьшая столешница между мойкой и варочной, мм (хорошо — рабочая зона по ответам, от 600). */
export const SINK_HOB_MIN = 400;

export function upperOverLower(plan: KitchenPlan, s: PlanSegment, dir: number, hob: { t0: number; t1: number } | null): KitchenSlot[] | null {
  const lows = (plan.segments as PlanSegment[])
    .filter((x) => x.tier === 'lower' && x.arm === s.arm)
    .flatMap((x) => x.slots)
    .filter((p) => ((p.item && p.item.height <= 1500) || p.slot.role === PENINSULA_ROLE) && p.t1 > s.t0 + 1 && p.t0 < s.t1 - 1)
    .sort((a, b) => a.t0 - b.t0);
  if (!lows.some((p) => p.item)) return null;
  type Piece = { t0: number; t1: number; kind: 'gap' | 'match' | 'hood' | 'none' };
  const pieces: Piece[] = [];
  let cur = s.t0;
  for (const p of lows) {
    if (p.t1 <= cur + 0.5) continue;
    if (p.t0 > cur + 0.5) pieces.push({ t0: cur, t1: Math.min(p.t0, s.t1), kind: 'gap' });
    const a = Math.max(p.t0, cur);
    const b = Math.min(p.t1, s.t1);
    const isHob = !!hob && Math.abs(hob.t0 - p.t0) < 1 && Math.abs(hob.t1 - p.t1) < 1;
    pieces.push({ t0: a, t1: b, kind: !p.item ? 'none' : isHob ? 'hood' : a - p.t0 > 0.5 || p.t1 - b > 0.5 ? 'gap' : 'match' });
    cur = b;
    if (cur >= s.t1 - 0.5) break;
  }
  if (cur < s.t1 - 0.5) pieces.push({ t0: cur, t1: s.t1, kind: 'gap' });
  // над узким нижним (бутылочница, карго, добор) верхнего такой ширины нет — кусок сливается с соседними пустыми
  for (const p of pieces) if (p.kind === 'match' && p.t1 - p.t0 < 299.5) p.kind = 'gap';
  for (let i = pieces.length - 1; i > 0; i--)
    if (pieces[i].kind === 'gap' && pieces[i - 1].kind === 'gap') {
      pieces[i - 1].t1 = pieces[i].t1;
      pieces.splice(i, 1);
    }
  // по ходу t; у направления заполнения −1 — в обратном порядке
  const seq: Omit<KitchenSlot, 'id'>[] = [];
  const add = (x: Omit<KitchenSlot, 'id'>) => x.width > 0.5 && seq.push(x);
  pieces.forEach((pc, i) => {
    const w = pc.t1 - pc.t0;
    if (pc.kind === 'none') return add({ kind: 'free', width: w });
    if (pc.kind === 'hood') return add({ kind: 'free', width: w, role: 'hood' });
    if (pc.kind === 'match') {
      if (UPPER_WIDTHS.some((x) => Math.abs(x - w) < 0.5)) return add({ kind: 'door', width: Math.round(w) });
      const half = w / 2;
      if (UPPER_WIDTHS.some((x) => Math.abs(x - half) < 0.5)) {
        add({ kind: 'door', width: Math.round(half) });
        return add({ kind: 'door', width: Math.round(half) });
      }
    }
    const fill = autoSlots(`${s.key}:g${i}`, w, 'upper');
    const left = w - fill.reduce((q, x) => q + x.width, 0);
    // остаток — с той стороны, где нет соседнего верхнего (у углового, у стены, у пустого места): шкафы стоят вплотную друг к другу
    // и над своими нижними, без щелей между ними
    const prevCab = i > 0 && pieces[i - 1].kind !== 'none' && pieces[i - 1].kind !== 'hood';
    const nextCab = i < pieces.length - 1 && pieces[i + 1].kind !== 'none' && pieces[i + 1].kind !== 'hood';
    const before = !prevCab && nextCab;
    if (before) add({ kind: 'free', width: left });
    for (const x of fill) add({ kind: x.kind, width: x.width });
    if (!before) add({ kind: 'free', width: left });
  });
  if (dir < 0) seq.reverse();
  // пустое место в конце заполнения не нужно
  while (seq.length && seq[seq.length - 1].kind === 'free' && !seq[seq.length - 1].role) seq.pop();
  return seq.map((x, i) => ({ ...x, id: `${s.key}:u${i}`, locked: true }));
}

function findRole(plan: KitchenPlan, role: string): { arm: number; t0: number; t1: number; item?: FurnitureItem } | null {
  for (const s of plan.segments as PlanSegment[]) for (const p of s.slots) if (p.slot.role === role && s.tier === 'lower') return { arm: s.arm, t0: p.t0, t1: p.t1, item: p.item };
  // мойка в угловом: своего плеча нет (arm −1 — расстояния по центрам)
  const ci = role === ROLE.sink ? plan.cornerItems.find((f) => SINK_CORNER_TYPES.has(f.type)) : undefined;
  if (ci) return { arm: -1, t0: 0, t1: 900, item: ci };
  return null;
}

/** Оценка и объяснения варианта. */
function analyze(
  v: Variant,
  n: KitchenNeeds,
  c: { spec: KitchenBuildSpec; plan: KitchenPlan; notes: string[]; order: string; dropped: Elem[]; ownUsed: Id[]; ownMissed: { id: Id; reason: string }[]; own: FurnitureItem[]; work: number },
): SmartCandidate {
  const { plan } = c;
  const room = kitchenRooms(v).find((r) => roomId(r) === n.roomLabel) ?? kitchenRooms(v)[0];
  const pros: string[] = [];
  const cons: string[] = [];
  let score = 0;
  // обязательные правила кухни: нарушен хоть одно — вариант «проблемный» (показывается с причиной, не среди подходящих)
  const broken: string[] = [];
  const S = findRole(plan, ROLE.sink);
  const H = findRole(plan, ROLE.hob);
  const F = findRole(plan, ROLE.fridge);
  const D = findRole(plan, ROLE.dish);
  const center = (r: { item?: FurnitureItem } | null) => (r?.item ? { x: r.item.x, y: r.item.y } : null);
  // рабочая поверхность между мойкой и варкой
  if (S && H) {
    // свободная столешница между ними — без посудомойки, техники, углового (а не расстояние по прямой)
    const gap = S.arm < 0 || H.arm < 0 ? dist(center(S)!, center(H)!) - (S.t1 - S.t0 + (H.t1 - H.t0)) / 2 : freeBetween(plan, S, H);
    if (gap >= c.work - 1) {
      pros.push(`Между мойкой и варочной — ${Math.round(gap / 10) * 10} мм рабочей поверхности`);
      score += 3;
    } else if (gap >= 450) {
      cons.push(`Между мойкой и варочной только ${Math.round(gap)} мм — для подготовки маловато (хорошо от ${c.work})`);
      score -= 2;
    } else {
      // рядом по-настоящему — только если между ними ничего нет; иначе между ними техника или угловой, но не столешница для работы
      const adjacent = S.arm === H.arm && Math.max(H.t0 - S.t1, S.t0 - H.t1) < 50;
      cons.push(
        adjacent
          ? `Мойка и варочная вплотную — брызги и негде резать`
          : `Между мойкой и варочной нет места для работы: свободной столешницы ${Math.max(0, Math.round(gap))} мм (между ними техника или угловой)`,
      );
      score -= 5;
    }
    if (gap < SINK_HOB_MIN) {
      broken.push(`между мойкой и варочной ${Math.max(0, Math.round(gap))} мм столешницы (нужно от ${SINK_HOB_MIN})`);
    }
  }
  // варочная у края ряда / у высокого: нужен «посадочный» участок хотя бы 300 с каждой стороны
  if (H) {
    const seg = plan.segments.find((s) => s.tier === 'lower' && s.arm === H.arm && s.t0 <= H.t0 + 1 && s.t1 >= H.t1 - 1);
    const arm = plan.arms[H.arm];
    const lows = [...plan.items, ...plan.cornerItems].filter((f) => f.elevation < 300 && f.height < 1200 && f !== H.item);
    // у конца участка вплотную стоит нижний шкаф (угловой, соседний участок) — столешница продолжается, это не край
    const counterAt = (t: number) => {
      if (!arm) return false;
      const p = { x: arm.S.x + arm.u.x * t + arm.out.x * 300, y: arm.S.y + arm.u.y * t + arm.out.y * 300 };
      return lows.some((f) => pointInPolygon(p, footprint(f)));
    };
    const left = seg ? H.t0 - seg.t0 + (counterAt(seg.t0 - 40) ? HOB_SIDE : 0) : 0;
    const right = seg ? seg.t1 - H.t1 + (counterAt(seg.t1 + 40) ? HOB_SIDE : 0) : 0;
    const tallNear = plan.segments.some(
      (s) => s.tier === 'lower' && s.arm === H.arm && s.slots.some((p) => (p.slot.role === ROLE.fridge || p.slot.role === ROLE.oven) && (Math.abs(p.t1 - H.t0) < 1 || Math.abs(p.t0 - H.t1) < 1)),
    );
    if (tallNear) {
      cons.push(
        gasHob(n) ? 'Газовая варочная вплотную к высокому шкафу — открытый огонь у боковины; отступ — по инструкции модели' : 'Варочная вплотную к высокому шкафу — жар и нет места поставить кастрюлю',
      );
      score -= gasHob(n) ? 6 : 4;
      broken.push('варочная вплотную к высокому шкафу');
    } else if (Math.min(left, right) < 300 && seg) {
      // не «мелочь»: край ряда у варочной — обычно ещё и проход, ручки сковород наружу
      cons.push(`Компромисс: варочная у самого края ряда (сбоку ${Math.round(Math.min(left, right))} мм, нужно от ${HOB_SIDE}) — некуда поставить сковороду, ручки над проходом`);
      score -= 8;
      broken.push(`варочная у края ряда (сбоку ${Math.round(Math.min(left, right))} мм)`);
    }
  }
  // горячая зона (ТЗ «Регрессии» §24): варочная и место готовящего — у входов и дверей с любой стены комнаты, у путей между
  // ними и к столу (путь — прямая между точками у дверей: приблизительно, не моделирование движения). Буфер — ориентир, не норма.
  let excluded: string | undefined;
  let hotGap = Infinity;
  if (H) {
    const buf = n.hotBuffer ?? HOT_BUFFER;
    const mode = n.hotZone ?? 'avoid';
    const issues: { what: string; distance: number }[] = [];
    const doors = plan.obstacles.filter((o) => o.arm === H.arm && /^(lower|upper):(o|way|swing):/.test(o.key));
    const near = Math.min(...doors.map((o) => Math.max(0, o.t0 - H.t1, H.t0 - o.t1)));
    if (Number.isFinite(near) && near < buf) issues.push({ what: 'дверь / проход', distance: Math.round(near) });
    if (H.item && room)
      for (const x of hotZoneIssues(
        v,
        H.item,
        room.contour,
        buf,
        new Set(plan.items.map((f) => f.id)),
        [...plan.items, ...plan.cornerItems].filter((f) => f.elevation < 300).map((f) => footprint(f)),
      ))
        if (!issues.some((y) => y.what === x.what)) issues.push(x);
    issues.sort((a, b) => a.distance - b.distance);
    if (issues.length) hotGap = issues[0].distance;
    if (issues.length) {
      const w = issues[0];
      cons.push(
        `Варочная у входа: ${issues
          .slice(0, 2)
          .map((x) => `${x.what} — ${x.distance} мм`)
          .join('; ')} (желательно от ${buf}; путь оценён приблизительно) — проходя, можно задеть ручку сковороды`,
      );
      score -= mode === 'normal' ? (w.distance < buf / 2 ? 2 : 1) : w.distance < buf / 2 ? 5 : 3;
      if (mode === 'strict') excluded = `варочная ближе ${buf} мм: ${w.what}`;
      else if (mode === 'avoid') {
        // вплотную к двери — не «желательно», а правило (кроме «обычно» в ответах); путь между дверями — прямая, оценка
        // приблизительная (в кухне-гостиной он часто идёт через всю комнату мимо обоих рядов) — компромисс, а не запрет
        const door = issues.find((x) => !x.what.startsWith('путь'));
        if (door && door.distance < buf / 2) broken.push(`варочная у прохода (${door.what} — ${door.distance} мм)`);
        else if (w.distance < buf / 2) cons.push(`Компромисс: варочная рядом с путём через комнату (${w.what}, ~${w.distance} мм) — держите ручки сковород к стене`);
      }
    }
  }
  // окно: мойка под окном — удобно, варочная под окном — штора и сквозняк
  const win = plan.obstacles.filter((o) => o.window);
  const under = (r: { arm: number; t0: number; t1: number } | null) => !!r && win.some((o) => o.arm === r.arm && o.t1 > r.t0 + 50 && o.t0 < r.t1 - 50);
  if (under(H)) {
    cons.push('Варочная под окном — штора и сквозняк рядом с огнём, окно трудно открыть');
    score -= 6;
  }
  if (under(S)) {
    pros.push('Мойка у окна — светло');
    score += 2;
  }
  if (F && H && F.arm === H.arm && (Math.abs(F.t1 - H.t0) < 1 || Math.abs(F.t0 - H.t1) < 1)) {
    cons.push('Холодильник вплотную к варочной — нагрев боковой стенки');
    score -= 3;
  }
  const nearCorner = !!D?.item && !!S?.item && S.arm < 0 && dist(D.item, S.item) < 900;
  if (D && S && ((D.arm === S.arm && (Math.abs(D.t1 - S.t0) < 1 || Math.abs(D.t0 - S.t1) < 1)) || nearCorner)) {
    pros.push(n.dishwasher === 'buy' ? 'Место под посудомойку рядом с мойкой зарезервировано (пока можно поставить съёмный шкаф)' : 'Посудомойка рядом с мойкой — короткий слив');
    score += 2;
  }
  // посудомойка под варочной: мойка и рабочая зона свободнее, но слив длиннее и духовка — в пенале
  if (dishUnderHob(n) && H?.item) {
    const far = S?.item ? dist(H.item, S.item) : 0;
    pros.push('Посудомойка под варочной — у мойки больше места под шкафы');
    if (far > 1500) {
      cons.push(`Посудомойка в ${(far / 1000).toFixed(1).replace('.', ',')} м от мойки — длинный слив (обычно шланг до 1,5 м, дальше — удлинитель и уклон)`);
      score -= 2;
    }
    if (n.oven !== 'no') cons.push('Духовка не под варочной, а в пенале — нужен высокий шкаф');
  }
  if (sinkChoiceOf(n)?.kind === 'corner' && !plan.cornerItems.some((f) => SINK_CORNER_TYPES.has(f.type)))
    cons.push('Угловая мойка: в этом варианте нет углового под мойку — шкаф 800, мойку лучше выбрать обычную');
  // канализация: мойка ближе к стояку
  const drains = Object.values(v.points ?? {}).filter((p) => pointType(p.type)?.system === 'drain');
  const sc = center(S);
  if (sc && drains.length) {
    const d = Math.min(...drains.map((p) => dist(p, sc)));
    if (d < 1500) {
      pros.push(`Мойка у канализации (${(d / 1000).toFixed(1).replace('.', ',')} м)`);
      score += 2;
    } else if (d > 3000) {
      cons.push(`До канализации от мойки ${(d / 1000).toFixed(1).replace('.', ',')} м — длинный слив с уклоном`);
      score -= 2;
    }
  }
  // газовая варочная: нужен вывод газа; чем ближе к нему, тем короче подводка (длина шланга и перенос трубы — по местным правилам)
  const hc = center(H);
  if (gasHob(n) && H) {
    const gas = Object.values(v.points ?? {}).filter((p) => pointType(p.type)?.system === 'gas' && pointType(p.type)?.type !== 'gasMeter');
    if (!gas.length) {
      cons.push('Газовая варочная: на плане нет вывода газа — добавьте точку «Вывод газа» (Инженерия → Газ), иначе место варочной не проверено');
      score -= 1;
    } else if (hc) {
      const d = Math.min(...gas.map((p) => dist(p, hc)));
      if (d <= 1200) {
        pros.push(`Газовая варочная у вывода газа (${(d / 1000).toFixed(1).replace('.', ',')} м)`);
        score += 2;
      } else {
        cons.push(`До вывода газа от варочной ${(d / 1000).toFixed(1).replace('.', ',')} м — подводку придётся переносить (длину и способ — по местным правилам и с газовой службой)`);
        score -= d > 2500 ? 4 : 2;
      }
    }
  }
  // треугольник холодильник — мойка — варочная
  const fc = center(F);
  if (fc && sc && hc) {
    const tri = dist(fc, sc) + dist(sc, hc) + dist(hc, fc);
    if (tri > 7900) {
      cons.push(`Холодильник, мойка и варочная далеко друг от друга (${(tri / 1000).toFixed(1).replace('.', ',')} м по кругу) — много шагов`);
      score -= 2;
    } else if (tri >= 3600) score += 1;
  }
  if (n.microwave !== 'no')
    pros.push(
      n.microwavePlace === 'tall'
        ? n.oven !== 'no' && n.ovenPlace === 'tall'
          ? 'Микроволновка — в пенале над духовкой, на уровне глаз'
          : 'Микроволновка — в своём пенале на уровне глаз'
        : n.microwavePlace === 'counter'
          ? 'Под микроволновку на столешнице добавлено 450 мм рабочей поверхности'
          : 'Микроволновка — на полке верхнего шкафа (нужна розетка над столешницей)',
    );
  for (const e of c.dropped) {
    cons.push(`Не поместилось: ${ROLE_NAMES[e.role] ?? SLOT_NAMES[e.kind]} ${Math.round(e.width)} мм`);
    score -= 10;
  }
  // купленная мебель
  if (c.own.length) {
    if (c.ownUsed.length) pros.push(`Используются ваши шкафы: ${c.ownUsed.length} из ${c.own.length}`);
    score += 5 * c.ownUsed.length - 8 * c.ownMissed.length;
  }
  for (const m of c.ownMissed) {
    const f = c.own.find((x) => x.id === m.id);
    cons.push(`Не поместился ваш «${f?.name ?? 'шкаф'}»: ${m.reason} — останется неразмещённым`);
  }
  // верхний ряд выше удобного: верхняя полка дальше ~1,2 роста — нужна подставка (или подъёмный механизм)
  const upTop = Math.max(0, ...plan.items.filter((f) => f.tier === 'upper').map((f) => f.elevation + f.height));
  if (n.cookHeight && upTop && upTop - 150 > n.cookHeight * 1.2) {
    cons.push(
      `Верхняя полка навесных (~${Math.round(upTop - 150)} мм) выше удобного для роста ${n.cookHeight} — понадобится подставка${n.mechanisms ? '; можно взять подъёмные механизмы или «лифт» для полок' : ''}`,
    );
    score -= 1;
  }
  // рабочая поверхность по фактическим местам (§21): свободная — без мойки, варочной, техники на столешнице
  const surface = workSurface(plan, n, room ? workEnv(v, plan, room.contour) : undefined);
  const freeTop = surface.free;
  // готовящие (§22): не длина столешницы, а независимые места — участок годится (длина, глубина, подход), места не пересекаются
  if (n.cooks >= 2) {
    const need = Math.min(3, n.cooks);
    const list = surface.list ?? [];
    const blocked = list.find((z) => z.why && !/короче|мельче/.test(z.why));
    const clash = simultaneousPlaces(list).clash.length > 0;
    if (surface.places >= need) {
      pros.push(`${need === 2 ? 'Два' : 'Три'} рабочих места, где можно работать одновременно, не мешая друг другу`);
      score += 1.5;
    } else {
      const why = [blocked ? `участок: ${blocked.why}` : '', clash ? 'места у противоположных рядов пересекаются — проход узок для двоих спиной к спине' : ''].filter(Boolean).join('; ');
      cons.push(
        `Одновременно работать могут ${surface.places} из ${n.cooks >= 3 ? '3 и более' : need}: независимых рабочих мест (от ${600 / 10} см, с местом перед столешницей) не хватает${why ? ` (${why})` : ''}${need >= 3 ? ' — третье место в этой кухне не помещается' : ''}`,
      );
      score -= 2 * (need - surface.places);
    }
    // мойка и варочная — у каждой свой человек: места перед ними не должны совпадать
    if (S?.item && H?.item && S.arm === H.arm && dist(S.item, H.item) < 900) {
      cons.push('Мойка и варочная рядом — двоим у них тесно: один у мойки мешает другому у плиты');
      score -= 1;
    }
  }
  if (freeTop > 0) pros.push(`Свободной столешницы ~${(freeTop / 1000).toFixed(1).replace('.', ',')} м${n.small && freeTop < 1200 ? ' (мелкой технике тесновато)' : ''}`);
  // мелкая техника (чайник, кофемашина, тостер) постоянно стоит на столешнице — ей нужен свой участок помимо места для работы
  if (n.small && surface.zones < 2) {
    cons.push(`Мелкой технике нет своего места: свободных участков от 60 см — ${surface.zones} (нужно 2: для работы и для техники)`);
    score -= 1.5;
  }
  // широкий добор (≥ 50 мм) там, где ширины подобрать нечем: на участке только техника и мойка — заметно и стоит денег
  for (const g of plan.segments) {
    const last = g.slots[g.slots.length - 1]?.item;
    if (g.restKind !== 'filler' || g.rest < 50 || (last && last.height > 1500)) continue;
    cons.push(`Широкий добор ${Math.round(g.rest)} мм: на участке только техника и мойка — шкафы по ширине не подобрать`);
    score -= 1;
  }
  score += Math.min(4, freeTop / 600) + Math.min(2, surface.longest / 900);
  for (const f of plan.cornerItems) {
    const m = cabinetOf(f)?.mechanism;
    if (m) pros.push(`В угловом — ${MECH_NAMES[m.kind]}: дальний угол достаётся без «ныряния» (размеры сверить с паспортом механизма)`);
  }
  // высокий шкаф вплотную к угловому: дверь углового упирается в его боковину
  const tallAtCorner = plan.cornerItems.some((ci) => ci.tier !== 'upper' && plan.items.some((f) => f !== ci && f.height > 1500 && f.elevation < 300 && touches(ci, f)));
  if (tallAtCorner) {
    cons.push('Высокий шкаф вплотную к угловому — дверь углового упрётся в его боковину; лучше отодвинуть высокий от угла');
    score -= 5;
  }
  for (const p of plan.problems.filter((p) => !/без решения/.test(p))) cons.push(p);
  const toBuy = new Map<string, number>();
  const ownIds = new Set(c.ownUsed);
  for (const f of plan.items) if (!ownIds.has(f.id) && !isBought(f)) toBuy.set(f.name, (toBuy.get(f.name) ?? 0) + 1);
  return {
    surface,
    spec: c.spec,
    plan,
    order: c.order,
    title: '',
    pros,
    cons,
    notes: c.notes,
    ownUsed: c.ownUsed,
    ownMissed: c.ownMissed,
    toBuy: [...toBuy].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    score,
    metrics: { storage: storageLiters(plan.items), hotGap, corner: cornerComfort(plan) },
    ...(excluded ? { excluded } : {}),
    ...(broken.length ? { broken } : {}),
  };
}

const SHAPE_WORD: Record<KitchenShape, string> = { straight: 'Прямая', L: 'Г-образная', U: 'П-образная' };

/** Плюсы и минусы вида углового — в описании варианта (вес небольшой: решают размеры и порядок зон). */
const CORNER_INFO: Record<CornerKind, { word: string; pros: string[]; cons: string[]; score: number }> = {
  L: {
    word: 'угловой Г',
    pros: ['Угловой Г-образный — самый вместительный, полки в обоих плечах; можно поставить карусель'],
    cons: ['У Г-образного дверь узкая (около 300 мм) — крупные кастрюли проходят с трудом'],
    score: 0,
  },
  diagonal: {
    word: 'угловой диагональный',
    pros: ['Диагональный угловой — широкая дверь, угол хорошо виден и доступен'],
    cons: ['Диагональный выступает в угол: столешница со скосом'],
    score: 0.5,
  },
  sink: {
    word: 'мойка в углу',
    pros: ['Мойка в угловом — прямые участки свободны под работу и варку'],
    cons: ['До мойки в углу тянуться дальше; под ней только дверь, без ящиков'],
    score: 0,
  },
  diagonalSink: {
    word: 'мойка в диагональном',
    pros: ['Мойка на скосе диагонального углового — широкая дверь, к мойке удобно подойти; прямые участки свободны под работу'],
    cons: ['Диагональный выступает в угол: столешница со скосом; под мойкой только дверь'],
    score: 0.3,
  },
  blind: { word: 'глухой угол', pros: [], cons: [], score: 0 },
  blindSink: {
    word: 'глухой угол под мойку',
    pros: ['Мойка у угла над дверной частью — прямые участки свободны под работу'],
    cons: ['Глухая часть под мойкой труднодоступна; под мойкой только дверь'],
    score: 0,
  },
};

/** Удобство углового: механизм или диагональный — 2, Г / под мойку — 1, глухой / нет — 0. */
function cornerComfort(plan: KitchenPlan): number {
  const lower = plan.cornerItems.filter((f) => f.tier !== 'upper');
  if (!lower.length) return 0;
  return Math.min(...lower.map((f) => (cabinetOf(f)?.mechanism || /diagonal/.test(f.type) ? 2 : /blind/.test(f.type) ? 0 : 1)));
}

/** Предметы касаются (или почти) в плане. */
function touches(a: FurnitureItem, b: FurnitureItem): boolean {
  const box = (p: Point[]) => ({ x0: Math.min(...p.map((q) => q.x)), x1: Math.max(...p.map((q) => q.x)), y0: Math.min(...p.map((q) => q.y)), y1: Math.max(...p.map((q) => q.y)) });
  const A = box(footprint(a));
  const B = box(footprint(b));
  return A.x0 <= B.x1 + 5 && B.x0 <= A.x1 + 5 && A.y0 <= B.y1 + 5 && B.y0 <= A.y1 + 5;
}

/** Угловой шкаф варианта: Г-образный или «слепой угол» с ориентацией у каждого угла (true — глухая часть вдоль следующей стены). */
export interface CornerCfg {
  kind: CornerKind;
  flip?: Record<number, boolean>;
  lock?: Record<number, boolean>;
}

/**
 * Угловые для формы: Г-образный и «слепой угол» во всех ориентациях (обе у каждого угла — не считаем исходную неизменной).
 * Ориентация, закреплённая пользователем в пересобираемой кухне на тех же стенах, не меняется.
 */
function cornerConfigs(shape: KitchenShape, walls: KitchenWallRef[], locked?: KitchenBuildSpec, want: 'auto' | 'anySink' | 'noSink' | CornerKind[] = 'auto'): CornerCfg[] {
  const k = shape === 'L' ? 1 : shape === 'U' ? 2 : 0;
  if (!k) return [{ kind: 'L' }];
  const all = cornerConfigsAll(shape, k, walls, locked);
  // «мойка в углу» — любой угловой под мойку (Г, глухой, диагональный)
  const only = want === 'auto' ? all : all.filter((c) => (want === 'anySink' ? isSinkCorner(c.kind) : want === 'noSink' ? !isSinkCorner(c.kind) : want.includes(c.kind)));
  return only.length ? only : all;
}

function cornerConfigsAll(shape: KitchenShape, k: number, walls: KitchenWallRef[], locked?: KitchenBuildSpec): CornerCfg[] {
  const sameWalls = !!locked && locked.walls.length === walls.length && locked.walls.every((w, i) => w.wallId === walls[i].wallId && w.side === walls[i].side);
  const lock = sameWalls && isBlindCorner(locked!.corner) && locked!.cornerLock ? locked!.cornerLock : undefined;
  const lockKind = lock && Object.values(lock).some(Boolean) ? locked!.corner : undefined;
  // угловой под мойку — только в Г-образной (в П было бы две мойки)
  const out: CornerCfg[] = lockKind ? [] : [{ kind: 'L' }, { kind: 'diagonal' }, ...(shape === 'L' ? [{ kind: 'sink' as const }, { kind: 'diagonalSink' as const }] : [])];
  const blinds: CornerKind[] = lockKind ? [lockKind] : shape === 'L' ? ['blind', 'blindSink'] : ['blind'];
  for (let mask = 0; mask < 1 << k; mask++) {
    const flip: Record<number, boolean> = {};
    let ok = true;
    for (let i = 0; i < k; i++) {
      flip[i] = !!((mask >> i) & 1);
      if (lock?.[i] && !!locked!.cornerFlip?.[i] !== flip[i]) ok = false;
    }
    if (ok) for (const kind of blinds) out.push({ kind, flip, ...(lock ? { lock } : {}) });
  }
  return out;
}

const lostWidth = (c: SmartCandidate) => c.plan.segments.reduce((n, sg) => n + sg.dropped.reduce((w, d) => w + d.width, 0), 0);

/** Ход поиска для индикатора: этап и фактический счётчик (без выдуманных процентов). */
export interface SearchProgress {
  stage: 'search' | 'check';
  done: number;
  total: number;
}

/** Выполнить генератор до конца синхронно (тесты, сборка без окна). */
export function drain<T>(g: Generator<unknown, T>): T {
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/**
 * Все допустимые варианты для комнаты (без отбора): формы × порядок зон × у какого конца высокие. Точные дубли убраны
 * (`exactKey`). Купленные — `own` (предметы на плане или в «Моей мебели»).
 */
export function smartCandidates(v0: Variant, n: KitchenNeeds, own: FurnitureItem[], opts: { replace?: Id; profile?: ResolvedProfile } = {}): SmartCandidate[] {
  return drain(smartSearch(v0, n, own, opts));
}

/**
 * Поиск по частям (ТЗ «Регрессии UI/UX», §9–10): после каждой заготовки (форма и стены × шаблон зон × конец ряда) — шаг
 * генератора, чтобы окно отвечало и поиск можно было прервать. Мультивыбор моек: отдельный перебор — только для мойки,
 * которой нужен шкаф другой ширины (или угловой); остальные мойки и все отмеченные вытяжки — модификации готовой планировки
 * (`buildVariantMod`), без нового перебора.
 */
export function* smartSearch(v0: Variant, n: KitchenNeeds, own: FurnitureItem[], opts: { replace?: Id; profile?: ResolvedProfile } = {}): Generator<SearchProgress, SmartCandidate[]> {
  // «заменить прошлую кухню»: её предметы в комнате убираются той же сборкой — варианты считаются без них
  const removeOld = n.clearOld ? strayKitchenItems(v0, n).map((f) => f.id) : [];
  const v = withoutOld(v0, removeOld);
  const units = layoutCombos(n).flatMap((cb) => searchUnits(v, { ...n, ...cb.patch }, opts).map((u) => ({ cb, u })));
  const out: SmartCandidate[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < units.length; i++) {
    const { cb, u } = units[i];
    for (const c of runUnit(v, { ...n, ...cb.patch }, own, opts, u, cb.patch)) {
      const key = exactKey(c);
      if (seen.has(key)) continue;
      seen.add(key);
      const t = cb.label ? { ...c, title: c.title + cb.label, combo: cb.label, recipe: { ...c.recipe!, decor: { ...c.recipe!.decor, title: c.title + cb.label } } } : c;
      out.push({ ...t, id: hash(key), layoutId: hash(layoutKey(t)), mod: modOf(n, cb.patch) });
    }
    yield { stage: 'search', done: i + 1, total: units.length };
  }
  // остров, полуостров, стол: к лучшим планировкам — по варианту с каждым отмеченным (где помещается с проходами)
  const extras = n.extras ?? [];
  if (extras.length) {
    const base = [...out]
      .filter((c) => c.status !== 'problem' && c.recipe)
      .sort((a, b) => b.score - a.score)
      .filter((c, i, l) => l.findIndex((x) => x.layoutId === c.layoutId) === i)
      .slice(0, 4);
    for (let ki = 0; ki < extras.length; ki++) {
      const k = extras[ki];
      for (const c of base) {
        const r = c.recipe!;
        const nn: KitchenNeeds = { ...n, ...r.patch, extraPick: k };
        const b = buildCandidate(v, nn, { shape: r.shape, walls: r.walls, corner: r.corner }, r.template, r.fromEnd, own, opts.replace, opts.profile);
        if (!b) continue;
        const d = withDecor(b, r.decor);
        const label = ` · ${EXTRA_SHORT[k]}`;
        const t: SmartCandidate = {
          ...d,
          title: c.title + label,
          combo: (c.combo ?? '') + label,
          pros: [`${EXTRA_NAMES[k]} с проходом вокруг`, ...d.pros],
          recipe: { ...r, patch: { ...r.patch, extraPick: k }, decor: { ...r.decor, title: c.title + label } },
          mod: c.mod,
        };
        const key = exactKey(t) + ':' + k;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ ...t, id: hash(key), layoutId: hash(layoutKey(t) + ':' + k) });
      }
      yield { stage: 'search', done: units.length, total: units.length };
    }
  }
  if (removeOld.length) for (const c of out) c.spec = { ...c.spec, removeOld };
  return out;
}

/** Модификация планировки: другая мойка (шкаф той же ширины) и / или вытяжка. */
export interface VariantMod {
  /** id допустимой мойки (`SinkOption.id`). */
  sinkKind?: string;
  hoodKind?: HoodKind;
}
export const modKey = (m: VariantMod) => `${m.sinkKind ?? ''}/${m.hoodKind ?? ''}`;

/** Какая мойка и вытяжка у варианта (для выбора модификаций). */
function modOf(n: KitchenNeeds, patch: Partial<KitchenNeeds>): VariantMod {
  const sinkKind = patch.sinkPick ?? currentSinkOption(n)?.id;
  const hoodKind = n.hood !== 'no' && n.hob !== 'no' ? (patch.hoodKind ?? hoodKindFor(n)) : undefined;
  return { ...(sinkKind ? { sinkKind } : {}), ...(hoodKind ? { hoodKind } : {}) };
}

/** Мойка: отдельная планировка нужна, только если меняется шкаф (ширина) или мойка угловая. */
const sinkLayoutKey = (n: KitchenNeeds, id: string) => {
  const o = sinkOptionsOf(n).find((x) => x.id === id);
  return `${o?.kind === 'corner' ? 'corner' : ''}${sinkWidthOf({ ...n, sinkPick: id })}`;
};
/** Несколько допустимых моек — их id (одна — перебирать нечего). */
const sinkIds = (n: KitchenNeeds) => {
  const l = sinkOptionsOf(n);
  return l.length > 1 ? l.map((o) => o.id) : [];
};
const sinkName = (n: KitchenNeeds, id: string) => {
  const o = sinkOptionsOf(n).find((x) => x.id === id);
  return o ? sinkLabel(o).toLowerCase() : id;
};

/**
 * Мультивыбор моек: по одному перебору на каждый шкаф под мойку (ширина / угловая); подпись в названии — только если таких
 * несколько. Отмеченные вытяжки и мойки с тем же шкафом — модификации (`modOptions`).
 */
export function layoutCombos(n: KitchenNeeds): { patch: Partial<KitchenNeeds>; label: string }[] {
  const kinds = sinkIds(n);
  if (!kinds.length) return [{ patch: {}, label: '' }];
  const groups = new Map<string, string[]>();
  for (const k of kinds) groups.set(sinkLayoutKey(n, k), [...(groups.get(sinkLayoutKey(n, k)) ?? []), k]);
  return [...groups.values()].map((ks) => ({
    patch: { sinkPick: ks[0] },
    label: groups.size > 1 ? ` · мойка: ${ks.map((x) => sinkName(n, x)).join(' / ')}` : '',
  }));
}

/** Все отмеченные сочетания мойки и вытяжки (без ограничения числа): их покрывают планировки вместе с модификациями. */
export function choiceCombos(n: KitchenNeeds): { patch: Partial<KitchenNeeds>; label: string }[] {
  const ids = sinkIds(n);
  const sinks: (string | null)[] = ids.length ? ids : [null];
  const hk0 = hoodKindsOf(n);
  const hoods: (HoodKind | null)[] = hk0.length > 1 ? hk0 : [null];
  const out: { patch: Partial<KitchenNeeds>; label: string }[] = [];
  for (const sk of sinks)
    for (const hk of hoods)
      out.push({
        patch: { ...(sk ? { sinkPick: sk } : {}), ...(hk ? { hoodKind: hk } : {}) },
        label: (sk ? ` · мойка: ${sinkName(n, sk)}` : '') + (hk ? ` · вытяжка: ${HOOD_NAMES[hk].toLowerCase()}` : ''),
      });
  return out;
}

/** Модификации варианта: мойки с тем же шкафом и отмеченные вытяжки (пусто — выбирать нечего). */
export function modOptions(n: KitchenNeeds, c: Pick<SmartCandidate, 'mod'> & { plan?: Pick<KitchenPlan, 'items' | 'cornerItems'> }): { sinks: string[]; hoods: HoodKind[] } {
  const cur = c.mod ?? {};
  // мойка в угловом шкафу — своя (одна чаша): переключать нечего
  const cornerSink = !!c.plan && [...c.plan.items, ...c.plan.cornerItems].some((f) => SINK_CORNER_TYPES.has(f.type));
  const sinks = !cornerSink && cur.sinkKind ? sinkIds(n).filter((k) => sinkLayoutKey(n, k) === sinkLayoutKey(n, cur.sinkKind!)) : [];
  const hk0 = hoodKindsOf(n);
  const hoods = hk0.length > 1 ? hk0 : [];
  return { sinks: sinks.length > 1 ? sinks : [], hoods };
}

/**
 * Модификация по рецепту варианта (та же планировка: стены, угловой, порядок зон) с другой мойкой / вытяжкой — одна сборка
 * вместо перебора. null — с этой модификацией планировка не строится.
 */
export function buildVariantMod(v0: Variant, n: KitchenNeeds, c: SmartCandidate, mod: VariantMod, own: FurnitureItem[], opts: { replace?: Id; profile?: ResolvedProfile } = {}): SmartCandidate | null {
  const r = c.recipe;
  if (!r) return null;
  const v = withoutOld(v0, c.spec.removeOld ?? []);
  const m: VariantMod = { ...c.mod, ...mod };
  const nn: KitchenNeeds = {
    ...n,
    ...r.patch,
    ...(m.sinkKind ? { sinkPick: m.sinkKind } : {}),
    ...(m.hoodKind ? { hoodKind: m.hoodKind } : {}),
  };
  const b = buildCandidate(v, nn, { shape: r.shape, walls: r.walls, corner: r.corner }, r.template, r.fromEnd, own, opts.replace, opts.profile);
  if (!b) return null;
  const d = withDecor(b, r.decor);
  return {
    ...d,
    combo: c.combo,
    recipe: r,
    mod: m,
    layoutId: c.layoutId,
    id: `${(c.id ?? hash(exactKey(c))).split('~')[0]}~${modKey(m)}`,
    ...(c.spec.removeOld ? { spec: { ...d.spec, removeOld: c.spec.removeOld } } : {}),
  };
}

/** Плюсы, минусы и вес, добавленные перебором (угловой, запасной ход, «все выбранные стены»). */
function withDecor(c: SmartCandidate, d: CandidateRecipe['decor']): SmartCandidate {
  return { ...c, title: d.title, pros: [...d.prePros, ...c.pros, ...d.pros], cons: [...d.preCons, ...c.cons, ...d.cons], score: c.score + d.score };
}

/** Как найден вариант: по рецепту строятся его модификации без нового перебора. */
export interface CandidateRecipe {
  shape: KitchenShape;
  walls: KitchenWallRef[];
  corner: CornerCfg;
  template: KitchenTemplate;
  fromEnd: boolean;
  /** Поправки ответов, с которыми найден (мойка мультивыбора, посудомойка под варочной, компромисс по размерам). */
  patch: Partial<KitchenNeeds>;
  decor: { title: string; prePros: string[]; preCons: string[]; pros: string[]; cons: string[]; score: number };
}

interface SearchUnit {
  sc: ReturnType<typeof shapeCandidates>[number];
  cfgs: CornerCfg[];
  template: KitchenTemplate;
  fromEnd: boolean;
  only?: string[];
}

function searchUnits(v: Variant, n: KitchenNeeds, opts: { replace?: Id }): SearchUnit[] {
  const prevSpec = opts.replace ? v.kitchens?.[opts.replace]?.spec : undefined;
  const room = kitchenRooms(v).find((r) => roomId(r) === n.roomLabel) ?? kitchenRooms(v)[0];
  if (!room) return [];
  const only = n.sides?.length ? n.sides : undefined;
  const out: SearchUnit[] = [];
  for (const sc of shapeCandidates(v, room, n.shapes?.length ? n.shapes : n.shape, only)) {
    const cfgs = cornerConfigs(sc.shape, sc.walls, prevSpec, cornerWant(n));
    for (const template of TEMPLATES) for (const fromEnd of [false, true]) out.push({ sc, cfgs, template, fromEnd, only });
  }
  return out;
}

/** Одна заготовка: все угловые × запасные ходы (посудомойка под варочной, компромисс по размерам). */
function runUnit(v: Variant, n: KitchenNeeds, own: FurnitureItem[], opts: { replace?: Id; profile?: ResolvedProfile }, u: SearchUnit, base: Partial<KitchenNeeds>): SmartCandidate[] {
  const { sc, cfgs, template, fromEnd, only } = u;
  const lens = sc.sides.map((s) => Math.round(s.length / 10) * 10);
  const dropped = (c: SmartCandidate | null) => !c || c.cons.some((x) => x.startsWith('Не поместилось'));
  type Built = { corner: CornerCfg; c: SmartCandidate | null; patch: Partial<KitchenNeeds>; prePros: string[]; preCons: string[]; pre: number };
  // сначала — все угловые и обе ориентации глухого угла; только если нигде всё не помещается — компромисс по размерам
  const byCfg: Built[] = cfgs.map((corner) => ({
    corner,
    c: buildCandidate(v, n, { ...sc, corner }, template, fromEnd, own, opts.replace, opts.profile),
    patch: base,
    prePros: [],
    preCons: [],
    pre: 0,
  }));
  // «как удобнее»: у мойки не помещается — посудомойка под варочной (духовка в пенале)
  if (byCfg.every((x) => dropped(x.c)) && (n.dishwasherPlace ?? 'auto') === 'auto' && n.dishwasher !== 'no' && n.hob !== 'no') {
    const patch: Partial<KitchenNeeds> = { ...base, dishwasherPlace: 'hob' };
    for (const x of byCfg) {
      const alt = buildCandidate(v, { ...n, ...patch }, { ...sc, corner: x.corner }, template, fromEnd, own, opts.replace, opts.profile);
      if (alt && !dropped(alt)) Object.assign(x, { c: alt, patch, prePros: ['У мойки посудомойке не хватило места — она под варочной'] });
    }
  }
  // компромиссы — только разрешённые (§25): каждый отдельно, с пояснением «с желаемых … до …, разрешено вами»
  const pol = compromiseOf(n);
  const dish45 = pol.changeDishwasherWidth && n.dishwasher === 'buy' && n.dishwasherWidth > 450;
  if (byCfg.every((x) => dropped(x.c)) && (pol.reduceWorktop || dish45)) {
    const patch: Partial<KitchenNeeds> = { ...base, ...(pol.reduceWorktop ? { compact: true } : {}), ...(dish45 ? { dishwasherWidth: 450 } : {}) };
    const what = [pol.reduceWorktop ? `рабочая поверхность уменьшена с желаемых ${desiredWork(n)} до 450 мм` : '', dish45 ? `посудомойка ${n.dishwasherWidth} → 450 мм` : ''].filter(Boolean);
    for (const x of byCfg) {
      const alt = buildCandidate(v, { ...n, ...patch }, { ...sc, corner: x.corner }, template, fromEnd, own, opts.replace, opts.profile);
      if (alt && !dropped(alt)) Object.assign(x, { c: alt, patch, prePros: [], preCons: [`Компромисс (разрешено вами): ${what.join('; ')}`], pre: -2 });
    }
  }
  // мойка проще (одинарная прямоугольная), если с выбранной не помещается
  const sc0 = sinkChoiceOf(n);
  if (byCfg.every((x) => dropped(x.c)) && pol.changeSinkConfiguration && sc0 && (sc0.kind !== 'single' || (sc0.width ?? 0) > 500)) {
    const single: SinkOption = { id: 'compromise-single', shape: 'rect', kind: 'single', mount: sc0.mount ?? 'inset' };
    const patch: Partial<KitchenNeeds> = { ...base, ...(pol.reduceWorktop ? { compact: true } : {}), sinkMode: 'exact', sinkOptions: [single], sinkPick: single.id };
    for (const x of byCfg) {
      const alt = buildCandidate(v, { ...n, ...patch }, { ...sc, corner: x.corner }, template, fromEnd, own, opts.replace, opts.profile);
      if (alt && !dropped(alt)) Object.assign(x, { c: alt, patch, prePros: [], preCons: ['Компромисс (разрешено вами): мойка заменена на одинарную — с выбранной не помещалось'], pre: -2 });
    }
  }
  // другой угловой, если с выбранными не помещается
  if (byCfg.every((x) => dropped(x.c)) && pol.changeCornerConstruction && sc.shape !== 'straight') {
    const tried = new Set(cfgs.map((c) => c.kind));
    for (const corner of cornerConfigs(sc.shape, sc.walls, undefined, 'auto').filter((c) => !tried.has(c.kind))) {
      const alt = buildCandidate(v, n, { ...sc, corner }, template, fromEnd, own, opts.replace, opts.profile);
      if (alt && !dropped(alt)) {
        byCfg.push({ corner, c: alt, patch: base, prePros: [], preCons: [`Компромисс (разрешено вами): угловой — ${CORNER_NAMES[corner.kind].toLowerCase()}, с выбранным не помещалось`], pre: -2 });
        break;
      }
    }
  }
  // вытяжка другой конструкции, если выбранная не встала
  if (pol.changeHoodKind && n.hood !== 'no' && n.hob !== 'no')
    for (const x of byCfg) {
      if (!x.c || x.c.plan.items.some(isHood) || hoodKindFor({ ...n, ...x.patch }) === autoHoodKind(n)) continue;
      const patch: Partial<KitchenNeeds> = { ...x.patch, hoodMode: 'exact', hoodKind: autoHoodKind(n) };
      const alt = buildCandidate(v, { ...n, ...patch }, { ...sc, corner: x.corner }, template, fromEnd, own, opts.replace, opts.profile);
      if (alt && alt.plan.items.some(isHood))
        Object.assign(x, { c: alt, patch, preCons: [...x.preCons, `Компромисс (разрешено вами): вытяжка — ${HOOD_NAMES[autoHoodKind(n)].toLowerCase()}, выбранная не встала`], pre: x.pre - 1 });
    }
  const blind0Of = (k: CornerKind) => byCfg.find((x) => x.corner.kind === k && !Object.values(x.corner.flip ?? {}).some(Boolean))?.c ?? null;
  const out: SmartCandidate[] = [];
  for (const { corner, c, patch, prePros, preCons, pre } of byCfg) {
    if (!c) continue;
    let cornerWord = '';
    const pros: string[] = [];
    const cons: string[] = [];
    let score = pre;
    if (isBlindCorner(corner.kind)) {
      const blind0 = blind0Of(corner.kind);
      const flips = Object.entries(corner.flip ?? {});
      const along = flips.map(([i, f]) => Math.round(sc.sides[Number(i) + (f ? 1 : 0)].length / 10) * 10);
      const info = CORNER_INFO[corner.kind];
      cornerWord = ` · ${info.word}`;
      pros.push(`Глухой угол: глухая часть вдоль стены ${along.join(' и ')} мм`, ...info.pros);
      // зеркальный разворот помог: меньше выпало или больше своих шкафов
      if (flips.some(([, f]) => f) && blind0 && (lostWidth(c) < lostWidth(blind0) - 1 || c.ownUsed.length > blind0.ownUsed.length))
        pros.push(
          `Глухой угол развёрнут зеркально — так помещается больше${c.ownUsed.length > blind0.ownUsed.length ? ' ваших шкафов' : ` (на ${Math.round(lostWidth(blind0) - lostWidth(c))} мм модулей)`}`,
        );
      cons.push(...info.cons);
    } else if (sc.shape !== 'straight' && !c.plan.cornerItems.some((f) => f.elevation < 300)) {
      // угол у двери — угловой не поставлен
      cornerWord = ' · угол свободен';
    } else if (sc.shape !== 'straight') {
      const info = CORNER_INFO[corner.kind];
      cornerWord = ` · ${info.word}`;
      pros.push(...info.pros);
      cons.push(...info.cons);
      score += info.score;
    }
    // выбраны стены — выше те варианты, что занимают их все
    if (only && only.length > 1 && sc.sides.length === only.length) {
      score += 4;
      pros.push('Занимает все выбранные вами стены');
    }
    const decor = { title: `${SHAPE_WORD[sc.shape]} · ${lens.join(' + ')} мм${cornerWord}`, prePros, preCons, pros, cons, score };
    out.push({ ...withDecor(c, decor), recipe: { shape: sc.shape, walls: sc.walls, corner, template, fromEnd, patch, decor } });
  }
  return out;
}

/** Короткий устойчивый хэш строки (id вариантов и планировок вместо порядкового номера). */
export function hash(s: string): string {
  let h1 = 5381;
  let h2 = 52711;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1, 33) ^ ch;
    h2 = Math.imul(h2, 31) ^ ch;
  }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
}

/** Точный дубль: те же места (виды, ширины, роли, мойка), стены, угловой и вытяжка — кухня строится одинаково. */
export function exactKey(c: Pick<SmartCandidate, 'spec'>): string {
  const s = c.spec;
  const slots = Object.keys(s.slots ?? {})
    .sort()
    .map((k) => [k, s.slots[k].map((q) => [q.kind, Math.round(q.width), q.role ?? '', q.sink ?? null, q.hobAbove ?? false, q.surround ?? null, q.itemId ?? null])]);
  return JSON.stringify([s.shape, s.walls.map((w) => `${w.wallId}:${w.side}`), s.corner, s.cornerFlip ?? null, s.cornerLock ?? null, s.hood ?? null, s.mezzanine ?? false, s.upper ?? true, slots]);
}

/**
 * Подпись планировки (ТЗ §7.4): стены, нижний угловой и где стоят функциональные места — холодильник, мойка, посудомойка,
 * варочная, духовка, пеналы (плечо, ярус, начало и ширина места с точностью 10 см). Не входят название, порядковый номер,
 * id предметов, обычные шкафы и доборы, вид мойки той же ширины и вытяжка — это модификации одной планировки.
 */
export function layoutKey(c: Pick<SmartCandidate, 'spec' | 'plan'>): string {
  const fn: string[] = [];
  for (const s of c.plan.segments)
    for (const p of s.slots) {
      const role = p.slot.role ?? '';
      const key = /^[ХДМПВ]$/.test(role) ? role : s.tier === 'lower' && p.item && p.item.height > 1500 ? 'T' : null;
      if (key) fn.push(`${s.tier}${s.arm}:${key}:${Math.round(p.t0 / 100)}:${Math.round((p.t1 - p.t0) / 100)}`);
    }
  fn.sort();
  const corner = c.plan.cornerItems
    .filter((f) => f.elevation < 300)
    .map((f) => f.type)
    .sort()
    .join(',');
  return [c.spec.shape, c.spec.walls.map((w) => `${w.wallId}:${w.side}`).join(','), corner, fn.join(';')].join('|');
}

/** Группы планировок: близкие варианты (одна подпись) — одна группа; лучший по весу — первым, группы — по лучшему. */
export function groupLayouts(list: SmartCandidate[]): SmartCandidate[][] {
  const by = new Map<string, SmartCandidate[]>();
  for (const c of list) {
    const k = c.layoutId ?? hash(layoutKey(c));
    by.set(k, [...(by.get(k) ?? []), c]);
  }
  return [...by.values()].map((g) => [...g].sort((a, b) => b.score - a.score)).sort((a, b) => b[0].score - a[0].score);
}

/**
 * Отбор 2–3 действительно разных: сначала лучший по весу в каждой форме (прямая / Г / П), затем — другой порядок зон или
 * другие стороны комнаты; одинаковые на вид (та же форма, порядок зон и длины сторон) не повторяются.
 */
export function pickDistinct(list: SmartCandidate[], max = 3, priority?: KitchenPriority): SmartCandidate[] {
  const sorted = [...list].sort((a, b) => priorityValue(b, priority) - priorityValue(a, priority) || b.score - a.score);
  const picked: SmartCandidate[] = [];
  // одна планировка — одна карточка (подпись по фактической расстановке, а не название)
  const look = (c: SmartCandidate) => c.layoutId ?? `${c.title}|${c.order}`;
  const walls = (c: SmartCandidate) => `${c.spec.shape}|${c.spec.walls.map((w) => w.wallId).join(',')}`;
  const add = (ok: (c: SmartCandidate) => boolean) => {
    for (const c of sorted) if (picked.length < max && !picked.includes(c) && !picked.some((p) => look(p) === look(c)) && ok(c)) picked.push(c);
  };
  add((c) => !picked.some((p) => p.spec.shape === c.spec.shape));
  // холодильник и пенал в разных концах — другая планировка, хотя бы одна такая карточка
  const split = (c: SmartCandidate) => !!c.recipe?.template.endsWith('s');
  add((c) => split(c) && !picked.some(split));
  // мультивыбор: каждое отмеченное сочетание (мойка, вытяжка) — хотя бы один вариант
  add((c) => !!c.combo && !picked.some((p) => p.combo === c.combo));
  add((c) => !picked.some((p) => walls(p) === walls(c)));
  add(() => true);
  return picked;
}

// ───────────── подписи техники в предпросмотре (ТЗ UX-кухни §28) ─────────────

/** Ярус предмета в предпросмотре: нижний (вместе с высокими), верхний, антресоль. */
export type PreviewTier = 'lower' | 'upper' | 'mezz';
export function previewTier(f: FurnitureItem): PreviewTier {
  if (f.type === 'wall.mezzanine' || /^Антресоль/.test(f.name)) return 'mezz';
  if (f.tier === 'upper' || f.elevation >= 1000 || isHood(f) || isHoodHousing(f)) return 'upper';
  return 'lower';
}

/**
 * Подписи техники варианта — по фактическому содержимому места, понятными словами (не «ПММ»): холодильник, мойка,
 * посудомойка, варочная (с духовкой / посудомойкой под ней), пенал «Духовка + СВЧ», вытяжка, стиральная, морозильная.
 * Обычные шкафы, ящики, доборы, антресоли, пустые пеналы — без подписи. Прибор внутри шкафа (холодильник в обрамлении,
 * вытяжка в своём шкафу) подписывается один раз — у того, что видно на плане.
 */
export function previewLabels(c: Pick<SmartCandidate, 'plan'>, n: KitchenNeeds): Map<Id, string> {
  const out = new Map<Id, string>();
  const role = new Map<Id, string>();
  for (const s of c.plan.segments) for (const p of s.slots) if (p.item && p.slot.role) role.set(p.item.id, p.slot.role);
  const hobOver = [...role.entries()].find(([, r]) => r === ROLE.hob);
  const hobItem = hobOver ? c.plan.items.find((f) => f.id === hobOver[0]) : undefined;
  const ovenUnderHob = !!hobItem && hobItem.type === 'kitchen-appliance';
  for (const f of c.plan.items) {
    if (f.host) continue; // встроен в шкаф — подпись у шкафа
    const r = role.get(f.id);
    let t = '';
    if (r === ROLE.hob)
      t =
        f.type === 'kitchen-appliance'
          ? n.oven !== 'no'
            ? 'Варочная + духовка'
            : 'Варочная'
          : /^dishwasher/.test(f.type) || f.type === 'base.dishwasher' || f.hobAbove
            ? 'Варочная + посудомойка'
            : 'Варочная';
    else if (r === ROLE.fridge || /^fridge/.test(f.type) || f.type === 'tall.fridge.freestanding') t = 'Холодильник';
    else if (r === ROLE.sink || SINK_CORNER_TYPES.has(f.type) || f.type === 'plumbing.sink') t = 'Мойка';
    else if (r === ROLE.dish || /^dishwasher/.test(f.type) || f.type === 'base.dishwasher') t = 'Посудомойка';
    else if (r === ROLE.oven || f.type === 'kitchenTallOven') {
      const oven = n.oven !== 'no' && !ovenUnderHob;
      const micro = n.microwave !== 'no' && n.microwavePlace === 'tall';
      t = [oven ? 'Духовка' : '', micro ? 'СВЧ' : ''].filter(Boolean).join(' + ');
    } else if (/^microwave/.test(f.type))
      t = 'СВЧ'; // на столешнице — свой прибор
    else if (isHood(f)) t = 'Вытяжка';
    else if (/^washer/.test(f.type)) t = 'Стиральная';
    else if (/freezer/i.test(f.type)) t = 'Морозильная';
    if (t) out.set(f.id, t);
  }
  return out;
}

/** Короткие обозначения техники на схеме варианта (решение пользователя 25.11.2026); в перечне под схемой — полные слова. */
export const PREVIEW_SHORT: Record<string, string> = {
  Холодильник: 'Х',
  Мойка: 'М',
  Посудомойка: 'ПМ',
  Варочная: 'В',
  Духовка: 'ДШ',
  СВЧ: 'СВЧ',
  Вытяжка: 'ВТ',
  Стиральная: 'СМ',
  Морозильная: 'МК',
};
/** «Варочная + духовка» → «В+ДШ». */
export const previewShort = (label: string) =>
  label
    .split(' + ')
    .map((x) => PREVIEW_SHORT[x[0].toUpperCase() + x.slice(1)] ?? x)
    .join('+');

/** Перечень размещённой техники (подписи без повторов) + то, что стоит без своего объекта (СВЧ на полке / столешнице). */
export function previewApplianceList(c: Pick<SmartCandidate, 'plan'>, n: KitchenNeeds): string[] {
  // СВЧ на столешнице — прибор с подписью «СВЧ» на схеме; в перечне — с местом
  const list = [...previewLabels(c, n).values()].map((x) => (x === 'СВЧ' ? 'СВЧ (на столешнице)' : x));
  if (n.microwave !== 'no' && n.microwavePlace === 'upper') list.push('СВЧ (на полке верхнего шкафа)');
  const count = new Map<string, number>();
  for (const x of list) count.set(x, (count.get(x) ?? 0) + 1);
  return [...count.entries()].map(([x, k]) => (k > 1 ? `${x} ×${k}` : x));
}

// ───────────── комплектация (ТЗ UX-кухни §27, §39) ─────────────

/**
 * Чего из заказанного в опросе нет в готовой кухне: холодильник, мойка, варочная, посудомойка, духовка, вытяжка.
 * Проверяется по фактическим предметам (а не по ролям мест): место без предмета — не прибор.
 */
export function missingRequired(n: KitchenNeeds, items: FurnitureItem[]): string[] {
  const has = (pred: (f: FurnitureItem) => boolean) => items.some(pred);
  const out: string[] = [];
  if (n.fridge !== 'no' && !has((f) => /^fridge/.test(f.type) || f.type === 'tall.fridge.freestanding')) out.push('холодильник');
  if (!has((f) => f.type === 'kitchen-sink' || SINK_CORNER_TYPES.has(f.type) || f.type === 'plumbing.sink')) out.push('мойка');
  // сам прибор, а не шкаф под него или место (ТЗ «Регрессии UI/UX» §17.2): шкаф под варочную / духовку — не прибор
  if (n.hob !== 'no' && !has((f) => isHob(f) || f.type === 'stove')) out.push('варочная');
  if (n.dishwasher !== 'no' && !has((f) => /^dishwasher/.test(f.type))) out.push('посудомойка');
  if (n.oven !== 'no' && !has((f) => f.type === 'oven' || f.type === 'stove')) out.push('духовка');
  // СВЧ в пенале и на столешнице — прибор; на полке верхнего шкафа — пока место (пояснение в варианте)
  if (n.microwave !== 'no' && n.microwavePlace !== 'upper' && !has((f) => /^microwave/.test(f.type))) out.push('микроволновка');
  if (n.hood !== 'no' && n.hob !== 'no' && hoodKindFor(n) !== 'island' && !has(isHood)) out.push('вытяжка');
  return out;
}

// ───────────── прошлая кухня в комнате (решение пользователя 25.11.2026) ─────────────

/**
 * Предметы прошлой кухни в выбранной комнате, которые мастер не собирал: кухонные модули, доборы, кухонная техника — не в
 * составе кухни (`variant.kitchens`), не купленные и не отмеченные «моя мебель». Они мешают новой кухне (углы, проходы) —
 * мастер спрашивает, заменить ли их.
 */
export function strayKitchenItems(v: Variant, n: Pick<KitchenNeeds, 'roomLabel' | 'own'>): FurnitureItem[] {
  const room = kitchenRooms(v).find((r) => roomId(r) === n.roomLabel) ?? kitchenRooms(v)[0];
  if (!room) return [];
  const inKitchen = new Set(Object.values(v.kitchens ?? {}).flatMap((k) => [...k.corners, ...k.furniture]));
  const own = new Set(n.own);
  return Object.values(v.furniture).filter((f) => {
    if (inKitchen.has(f.id) || own.has(f.id) || isBought(f) || f.host) return false;
    const mt = moduleTypeOf(f);
    const kitchenish = !!mt && mt !== 'legacy.custom' ? true : /^kitchen|^fridge|^dishwasher|^hood|^hob|^oven|^microwave|^stove/.test(f.type);
    return kitchenish && pointInPolygon({ x: f.x, y: f.y }, room.contour);
  });
}

/** «Добор 100 ×3, Тумба под мойку 600» — коротко для вопроса. */
export function strayList(items: FurnitureItem[]): string {
  const count = new Map<string, number>();
  for (const f of items) count.set(f.name, (count.get(f.name) ?? 0) + 1);
  const parts = [...count.entries()].map(([name, k]) => (k > 1 ? `${name} ×${k}` : name));
  return parts.length > 6 ? `${parts.slice(0, 6).join(', ')} и ещё ${parts.length - 6}` : parts.join(', ');
}

// ───────────── рабочая поверхность (ТЗ UX-кухни §21) ─────────────

export interface WorkSurface {
  /** Вся столешница над нижними модулями (без высоких), мм по длине. */
  total: number;
  /** Свободная: без мойки, варочной, СВЧ на столешнице. */
  free: number;
  /** Самый длинный непрерывный свободный участок. */
  longest: number;
  /** Рабочих зон — свободных участков не короче 600 мм. */
  zones: number;
  /** Площадь всей столешницы и свободная, мм² (по глубине модулей; длину и площадь не смешиваем). */
  area: number;
  freeArea: number;
  /** Свободная полезная длина: только участки, пригодные для работы (длина, глубина, подход). */
  usable: number;
  /** Сколько человек могут работать одновременно, не мешая друг другу (места не пересекаются). */
  places: number;
  /** Участки — для пояснений и тестов. */
  list?: WorkZone[];
}

/**
 * Свободные участки после СВЧ на столешнице: СВЧ (~500 мм) занимает самый длинный участок, где помещается; самый длинный
 * после этого — заново, максимумом (ТЗ «Регрессии UI/UX» §23.1: прежде брался первый элемент уже не отсортированного списка).
 */
export function runsAfterMicrowave(runs: number[], microwave: boolean, width = 500): number[] {
  const out = [...runs];
  if (microwave && out.length) {
    const fit = out.map((r, i) => ({ r, i })).filter(({ r }) => r >= width);
    const at = (fit.length ? fit : out.map((r, i) => ({ r, i }))).sort((a, b) => b.r - a.r)[0].i;
    out[at] = Math.max(0, out[at] - width);
  }
  return out;
}

/**
 * Рабочая поверхность готового плана: по местам нижнего ряда (у каждого плеча — отрезки вдоль стены). Мойка и варочная — не
 * рабочие; высокие и отдельностоящие приборы — без столешницы; СВЧ на столешнице занимает ~500 мм самого длинного участка.
 * Угловой шкаф — столешница есть, но тянуться в угол далеко: в «свободную» не входит и участки разрывает.
 */
export function workSurface(plan: KitchenPlan, n: Pick<KitchenNeeds, 'microwave' | 'microwavePlace'>, env?: WorkEnv): WorkSurface {
  let total = 0;
  let area = 0;
  for (const g of plan.segments)
    if (g.tier === 'lower')
      for (const q of g.slots) {
        if (TALL_KINDS.includes(q.slot.kind) || (q.item && q.item.height > 1500)) continue;
        total += q.t1 - q.t0;
        area += (q.t1 - q.t0) * (q.item?.depth ?? 600);
      }
  const list = workZones(plan, { microwaveOnCounter: n.microwave !== 'no' && n.microwavePlace === 'counter', env, roles: { sink: ROLE.sink, hob: ROLE.hob } });
  const free = list.reduce((s, z) => s + z.usableLength, 0);
  const good = list.filter((z) => !z.why);
  return {
    total,
    free,
    longest: Math.max(0, ...list.map((z) => z.usableLength)),
    zones: good.length,
    area,
    freeArea: list.reduce((s, z) => s + z.usableLength * z.usableDepth, 0),
    usable: good.reduce((s, z) => s + z.usableLength, 0),
    places: simultaneousPlaces(list).places,
    list,
  };
}

// «Собрать кухню» с опросом (ТЗ «Умная кухня», этап 2): окно с шагами Помещение → Моя мебель → Техника → Потребности →
// Варианты; «Посмотреть» — окно сворачивается, вариант — предпросмотр на плане (тот же kitchenBuild, правится в панели);
// «Применить» — одна команда истории (createKitchen). Ответы и варианты — только в сторе, не в проекте.
import { catalogEntry } from '../model/catalog';
import { getActiveVariant, uid } from '../model/factory';
import { furnitureFromCatalog } from '../model/items';
import { boughtItems, isLocked, type Assembly, type KitchenLock } from '../model/ownership';
import { planKitchen } from '../geometry/kitchen/kitchenPlan';
import { footprint } from '../geometry/furniture/furniture';
import { isHood } from '../model/kitchenAppliance';
import type { FurnitureItem, Id, Variant } from '../model/types';
import { CORNER_NAMES, CORNER_TYPE, type CornerKind, type KitchenLayout } from '../model/kitchenLayout';
import { pointInPolygon } from '../geometry/polygon';
import { getDerived, getWarnings, passageRule } from '../geometry/derived';
import {
  buildVariantMod,
  type HobHeat,
  cornerSet,
  DEFAULT_NEEDS,
  drain,
  groupLayouts,
  kitchenRooms,
  lockedRoleOf,
  type LockedRole,
  missingRequired,
  modKey,
  modOptions,
  pickDistinct,
  roomId,
  roomSides,
  sideKey,
  currentSides,
  smartSearch,
  type KitchenNeeds,
  type SearchProgress,
  type SmartCandidate,
  type VariantMod,
} from '../geometry/kitchen/kitchenSmart';
import { activeProfile, commitVariant, flash, useEditor } from '../store/editor';
import { switchTool } from '../tools';
import { refreshKitchenPreview } from '../tools/kitchenTool';
import { buildKitchenInto, cancelKitchenBuild, createKitchen } from './kitchenBuildActions';
import { captureFridges, fitFridgeHousings, syncHosted } from '../model/niches';
import { selectedRoom } from './actions';
import { rebuiltFixtures } from './fixtureActions';
import { heatSourceOf, hobZonesOf, isHob } from '../model/kitchenAppliance';

/** Нагрев варочной для ответа мастера (комбинированная — как индукция). */
const hobHeatOf = (f: FurnitureItem): HobHeat => {
  const h = heatSourceOf(f);
  return h === 'mixed' ? 'induction' : h;
};

export const WIZARD_STEPS = ['Помещение', 'Мебель', 'Техника', 'Удобство', 'Результаты'] as const;
/** Вопрос шага (ТЗ «Регрессии» §15): заголовок содержимого. */
export const WIZARD_QUESTIONS = ['Где будет кухня?', 'Какая мебель нужна?', 'Какая техника нужна?', 'Как должно быть удобно?', 'Результаты'] as const;

export interface KitchenWizardState {
  step: number;
  needs: KitchenNeeds;
  /** Пересобрать эту кухню (её обычные модули заменятся, ваши — как в этапе 1). */
  replace?: Id;
  results: SmartCandidate[] | null;
  /** Сколько всего допустимых вариантов нашлось (до отбора). */
  found: number;
  /** Просмотр варианта на плане (окно свёрнуто). */
  viewing: number | null;
  /** Текущий вариант в листалке (телефон: одна карточка, «Вариант N из M ‹ ›»). */
  current?: number;
  /** Ярус на схемах вариантов (нижние / верхние / антресоли / все): только вид, вариант и геометрия не меняются. */
  tier?: 'lower' | 'upper' | 'mezz' | 'all';
  /** «Показать ещё»: сколько раз нажали (сбрасывается при смене ответов). */
  more?: number;
  /** Идёт подбор: этап и фактический счётчик; requestId — защита от устаревшего результата. */
  busy?: { requestId: number; stage: SearchProgress['stage']; done: number; total: number; more?: boolean };
  /** Раскрытая карточка (id варианта): переживает просмотр на плане и «Показать ещё». */
  expanded?: string | null;
  /** Все найденные разные планировки показаны. */
  exhausted?: boolean;
  /** Прокрутка списка вариантов (вернуть после просмотра на плане). */
  scroll?: number;
  /** Ограничения помещения и строгих настроек — показать над вариантами (§22.3, §24.4). */
  limits?: string[];
  /** Закрепления в карточке варианта до применения (§29): карточка и предметы варианта. */
  previewLocks?: { card: string; items: Record<Id, KitchenLock> };
}

const variant = () => getActiveVariant(useEditor.getState().project);
const st = () => useEditor.getState().kitchenWizard;
const set = (w: Partial<KitchenWizardState>) => {
  const cur = st();
  if (cur) useEditor.setState({ kitchenWizard: { ...cur, ...w } });
};

/** Кухонная мебель и техника, которую можно использовать в сборке (купленная). */
export function ownKitchenItems(v: Variant): { item: FurnitureItem; placed: boolean }[] {
  return boughtItems(v).filter(({ item }) => {
    const e = catalogEntry(item.type);
    return !!e && (e.category.startsWith('Кухня') || /^(fridge|dishwasher|hob|oven|microwave|hood)/.test(item.type)) && !/filler/.test(item.type);
  });
}

/** Ответы, известные из проекта: выбранная или кухонная комната, купленная техника, рост жильцов. */
function knownNeeds(v: Variant): KitchenNeeds {
  const s = useEditor.getState();
  const rooms = kitchenRooms(v);
  const picked = selectedRoom();
  const sel = picked ? (rooms.find((r) => r.roomKey === picked.key && r.type === 'kitchen') ?? rooms.find((r) => r.key === picked.key)) : undefined;
  const own = ownKitchenItems(v);
  const has = (re: RegExp) => own.find(({ item }) => re.test(item.type))?.item;
  const fridge = has(/^fridge(?!BuiltIn$)/);
  const dish = has(/^dishwasher/);
  const sinkCab = has(/^kitchen-sink$/);
  const hob = has(/^hob/);
  const oven = has(/^oven$/);
  const mw = has(/^microwave/);
  const hood = has(/^hood/);
  const heights = s.project.settings.userHeights ?? [];
  return {
    ...DEFAULT_NEEDS,
    roomLabel: sel ? roomId(sel) : rooms[0] ? roomId(rooms[0]) : null,
    ...(fridge ? { fridge: 'have' as const, fridgeKind: 'free' as const, fridgeWidth: Math.round(fridge.width) } : {}),
    ...(dish ? { dishwasher: 'have' as const, dishwasherWidth: dish.width < 500 ? 450 : 600 } : {}),
    ...(sinkCab ? { sink: 'have' as const, sinkWidth: Math.round(sinkCab.width) } : {}),
    // купленная техника — ответы по ней (размеры — у самого прибора, сборка его переставит)
    ...(hob ? { hob: 'have' as const, hobWidth: Math.round(hob.width / 150) * 150 || 600, hobHeat: hobHeatOf(hob), hobZones: hobZonesOf(hob) } : {}),
    ...(oven ? { oven: 'have' as const } : {}),
    ...(mw ? { microwave: 'have' as const, microwavePlace: mw.type === 'microwaveBuiltIn' ? ('tall' as const) : ('counter' as const) } : {}),
    ...(hood ? { hood: 'have' as const, ...(hood.hoodKind ? { hoodKind: hood.hoodKind } : {}) } : {}),
    ...(heights.length ? { cookHeight: Math.max(...heights) } : {}),
    own: own.filter(({ item }) => item.intent !== 'undecided').map(({ item }) => item.id),
  };
}

/** Разовые поля — не запоминаются: купленное считается заново, «прошлая кухня» и компромисс — по ситуации. */
const NOT_SAVED: (keyof KitchenNeeds)[] = ['own', 'clearOld', 'compact', 'sinkPick', 'extraPick', 'lockedRoles', 'sidesLost'];

/** Ответы мастера для хранения в кухне (`KitchenBuildSpec.wizard`). */
export function savedNeeds(n: KitchenNeeds): Record<string, unknown> {
  const out: Record<string, unknown> = { ...n };
  for (const k of NOT_SAVED) delete out[k];
  return out;
}

/**
 * Предпочтения пользователя (ТЗ «Регрессии» §33): переходят на новую кухню. Всё остальное в ответах — параметры конкретной кухни
 * (форма, стены, мойки и их размеры, вытяжка, угловые, техника и её реальные размеры) — только у своей кухни; одноразовое
 * (свои предметы, перебор, закреплённые места) не сохраняется (NOT_SAVED); состояние окна (шаг, карточки, ярус) — не в ответах.
 */
export const PREF_KEYS: (keyof KitchenNeeds)[] = [
  'cooks',
  'cookHeight',
  'cooking',
  'worktop',
  'storage',
  'style',
  'mechanisms',
  'small',
  'priority',
  'hotZone',
  'hotBuffer',
  'compromise',
  'allowCompact',
];

/**
 * Ответы при открытии мастера: «Изменить кухню» — её сохранённые ответы (нет — восстановленные по составу кухни);
 * новая кухня — предпочтения пользователя из последней собранной мастером кухни (параметры той кухни не переносятся).
 * Купленное — как сейчас на плане.
 */
export function restoredNeeds(v: Variant, k: KitchenLayout | undefined): KitchenNeeds {
  const base = knownNeeds(v);
  const fixed = { own: base.own, ...(base.cookHeight ? { cookHeight: base.cookHeight } : {}) };
  if (k) return withCurrentSides(v, { ...base, ...(k.spec.wizard ? (k.spec.wizard as Partial<KitchenNeeds>) : needsFromKitchen(v, k)), ...fixed });
  const last = Object.values(v.kitchens ?? {})
    .filter((x) => x.spec.wizard)
    .pop();
  if (!last) return base;
  const saved = last.spec.wizard as Partial<KitchenNeeds>;
  const prefs = Object.fromEntries(PREF_KEYS.filter((key) => saved[key] !== undefined).map((key) => [key, saved[key]]));
  return { ...base, ...prefs, roomLabel: base.roomLabel, ...fixed };
}

/** Сохранённые стены → нынешние стороны комнаты; какой-то стены нет — стены выбираются заново (форма тоже), с пояснением. */
function withCurrentSides(v: Variant, n: KitchenNeeds): KitchenNeeds {
  if (!n.sides?.length) return n;
  const room = kitchenRooms(v).find((r) => roomId(r) === n.roomLabel);
  if (!room) return { ...n, sides: undefined };
  const { sides, lost } = currentSides(v, room, n.sides);
  if (!lost) return { ...n, sides };
  return { ...n, sides: undefined, shapes: undefined, shape: 'auto', sidesLost: lost };
}

/** Кухня собрана до того, как мастер запоминал ответы: ответы — по её составу (форма, стены, угловой, техника и места). */
export function needsFromKitchen(v: Variant, k: KitchenLayout): Partial<KitchenNeeds> {
  const sp = k.spec;
  const items = [...k.corners, ...k.furniture].map((id) => v.furniture[id]).filter((f): f is FurnitureItem => !!f);
  const slots = Object.entries(sp.slots ?? {})
    .filter(([key]) => key.startsWith('lower'))
    .flatMap(([, l]) => l);
  const has = (kind: string) => slots.find((q) => q.kind === kind);
  const out: Partial<KitchenNeeds> = { shape: sp.shape, upper: sp.upper !== false, ...(sp.mezzanine ? { mezzanine: true } : {}) };
  if (k.corners.some((id) => v.furniture[id] && !/upper/i.test(v.furniture[id].type))) out.corners = [sp.corner];
  // стены — стороны комнаты, чьи стены есть в сборке
  const room = kitchenRooms(v).find((r) => items.some((f) => pointInPolygon({ x: f.x, y: f.y }, r.contour)));
  if (room) {
    out.roomLabel = roomId(room);
    const ws = new Set(sp.walls.map((w) => `${w.wallId}:${w.side}`));
    const sides = roomSides(v, room)
      .filter((sd) => sd.walls.some((w) => ws.has(`${w.wallId}:${w.side}`)))
      .map(sideKey);
    if (sides.length) out.sides = sides;
  }
  const fridge = has('fridge');
  const fridgeIn = has('fridgeBuiltIn');
  if (fridge) Object.assign(out, { fridgeKind: 'free', fridgeWidth: fridge.surround ?? fridge.width, fridgeSurround: !!fridge.surround || items.some((f) => f.type === 'tall.fridge.freestanding') });
  else if (fridgeIn) Object.assign(out, { fridgeKind: 'builtIn', fridgeWidth: fridgeIn.width });
  else if (!items.some((f) => /^fridge/.test(f.type))) out.fridge = 'no';
  const dish = has('dishwasher') ?? slots.find((q) => q.hobAbove);
  if (dish) Object.assign(out, { dishwasherWidth: dish.width < 500 ? 450 : 600, dishwasherPlace: dish.hobAbove ? 'hob' : 'sink' });
  else out.dishwasher = 'no';
  const hob = has('hob') ?? slots.find((q) => q.role === 'В');
  if (hob) out.hobWidth = hob.width;
  const hobItem = items.find((f) => isHob(f));
  if (hobItem) Object.assign(out, { hobHeat: hobHeatOf(hobItem), hobZones: hobZonesOf(hobItem) });
  if (has('ovenTall')) out.ovenPlace = 'tall';
  else if (!has('appliance')) out.oven = 'no';
  const tallOven = items.find((f) => /^kitchenTallOven/.test(f.type));
  if (tallOven && /СВЧ|микро/i.test(tallOven.name)) Object.assign(out, { microwave: 'buy', microwavePlace: 'tall' });
  if (sp.hood) Object.assign(out, { hood: sp.hood.bought ? 'have' : 'buy', hoodKind: sp.hood.kind });
  const sinkSlot = has('sink');
  if (sinkSlot?.sink) {
    const s = sinkSlot.sink;
    // мойка кухни — одна «разрешённая» со своими формой, чашами и размерами (как её собрали)
    Object.assign(out, {
      sinkKind: s.kind,
      sinkMount: s.mount,
      ...(s.bowl ? { sinkBowl: s.bowl } : {}),
      sinkMode: 'allowed',
      sinkOptions: [
        {
          id: s.kind,
          kind: s.kind,
          shape: s.kind === 'corner' ? 'corner' : (s.shape ?? 'rect'),
          mount: s.mount ?? 'inset',
          ...(s.bowl ? { bowl: s.bowl } : {}),
          ...(s.wingSide ? { wingSide: s.wingSide } : {}),
          ...(s.width ? { width: s.width } : {}),
          ...(s.depth ? { depth: s.depth } : {}),
        },
      ],
    });
  }
  return out;
}

/** Открыть сборщик (из каталога; replace — изменить существующую кухню без дубликата). */
export function openKitchenWizard(replace: Id | null): void {
  cancelKitchenBuildIfAny();
  const v = variant();
  if (!getDerived(v).rooms.length) {
    flash('Сначала нарисуйте кухню: стены и комнату — сборщик расставляет мебель по стенам комнаты');
    return;
  }
  const k = replace ? v.kitchens?.[replace] : undefined;
  const needs0 = restoredNeeds(v, k);
  useEditor.setState({ kitchenWizard: { step: 0, needs: k ? withKitchenLocks(v, k, needs0) : needs0, ...(k ? { replace: k.id } : {}), results: null, found: 0, viewing: null } });
}

/**
 * Закреплённые модули кухни (§29) в ответах пересборки: их приборы и мойка второй раз не ставятся; закреплённые без положения
 * (только размеры / конструкция) — «свои»: сборщик переставляет их как есть. Закреплённое положение — оставляется (keptInRebuild).
 */
export function withKitchenLocks(v: Variant, k: KitchenLayout, n: KitchenNeeds): KitchenNeeds {
  const roles = new Set<LockedRole>(n.lockedRoles ?? []);
  const own = new Set(n.own);
  for (const id of [...k.corners, ...k.furniture]) {
    const f = v.furniture[id];
    if (!f?.kitchenLock || !isLocked(f)) continue;
    const role = lockedRoleOf(f);
    if (role && (f.kitchenLock.position || (role !== 'fridge' && role !== 'dish'))) roles.add(role);
    if (!f.kitchenLock.position && !f.host) own.add(id);
  }
  return roles.size || own.size !== n.own.length ? { ...n, own: [...own], lockedRoles: [...roles] } : n;
}

function cancelKitchenBuildIfAny(): void {
  if (useEditor.getState().kitchenBuild) cancelKitchenBuild();
}

export function closeKitchenWizard(): void {
  if (st()?.viewing !== null) cancelKitchenBuildIfAny();
  useEditor.setState({ kitchenWizard: null });
}

/** Ярус на схемах вариантов (запоминается, пока открыт сборщик). */
export function setPreviewTierView(tier: NonNullable<KitchenWizardState['tier']>): void {
  set({ tier });
}

export function setWizardStep(step: number): void {
  set({ step: Math.max(0, Math.min(WIZARD_STEPS.length - 1, step)) });
}

/** Ответ на вопрос; варианты после смены ответа считаются заново (по кнопке). */
export function setNeeds(patch: Partial<KitchenNeeds>): void {
  const w = st();
  // ответы изменились — идущий подбор и сеанс устарели
  session = null;
  if (w) set({ needs: { ...w.needs, ...patch, ...('sides' in patch ? { sidesLost: undefined } : {}) }, results: null, more: 0, busy: undefined, expanded: null, exhausted: false });
}

export function toggleOwn(id: Id, on: boolean): void {
  const w = st();
  if (!w) return;
  setNeeds({ own: on ? [...new Set([...w.needs.own, id])] : w.needs.own.filter((x) => x !== id) });
}

/** Свои предметы, которые реально можно двигать: установленный — только если стоит на плане (он остаётся препятствием). */
function usableOwn(v: Variant, ids: Id[]): FurnitureItem[] {
  return ids.map((id) => v.furniture[id] ?? v.unplaced?.[id]).filter((f): f is FurnitureItem => !!f && f.assembly !== 'installed');
}

/** Сколько показывать: подходящих, компромиссных, проблемных (проблемные — отдельно, «не рекомендованы»). */
const SHOW = { ok: 3, compromise: 2, problem: 2 };
/** На каждое «Показать ещё» — столько же подходящих и компромиссных сверху. */
const SHOW_MORE = { ok: 3, compromise: 2, problem: 0 };
/** Сколько планировок проверять сразу и на каждое «Показать ещё». */
const CHECK_FIRST = 12;
const CHECK_MORE = 8;

/**
 * Сеанс подбора (ТЗ «Регрессии UI/UX» §9.6): найденные планировки и что уже проверено. «Показать ещё» продолжает проверку
 * отсюда, без нового перебора; смена ответов или плана сеанс сбрасывает. В сторе — только показанные варианты.
 */
interface Session {
  needs: KitchenNeeds;
  v: Variant;
  replace?: Id;
  own: FurnitureItem[];
  profile: ReturnType<typeof activeProfile>;
  /** Планировки (группы близких вариантов), лучшие — первыми. */
  groups: SmartCandidate[][];
  /** Проверенные представители планировок (по layoutId). */
  checked: Map<string, SmartCandidate>;
  /** Модификации (мойка / вытяжка), уже построенные и проверенные. */
  mods: Map<string, SmartCandidate | null>;
  ctx: CheckCtx;
}
let session: Session | null = null;
let requestSeq = 0;

/** Замеры последнего подбора, мс (диагностика и отчёт; в DEV — window.__kwTiming). */
export const kitchenTiming: Record<string, number> = {};
const mark = (name: string, t0: number) => {
  kitchenTiming[name] = Math.round(performance.now() - t0);
  if (import.meta.env?.DEV && typeof window !== 'undefined') (window as unknown as { __kwTiming: typeof kitchenTiming }).__kwTiming = kitchenTiming;
};

interface CheckCtx {
  rule: ReturnType<typeof passageRule>;
  materials: ReturnType<typeof useEditor.getState>['project']['materials'];
  /** Критичное, которое было в проекте до сборки, — не заслуга варианта. */
  before: Set<string>;
  cset: CornerKind[] | null;
  ctypes: Set<string>;
}

/**
 * Финальная проверка варианта по готовой расстановке (как после «Применить»): построилась ли кухня, критичные замечания,
 * вся ли заказанная техника стоит. Ставит status, дополняет минусы и вес.
 */
function verify(v: Variant, n: KitchenNeeds, c: SmartCandidate, x: CheckCtx): SmartCandidate {
  const r = buildKitchenInto(v, c.spec, c.plan);
  if ('error' in r) return { ...c, status: 'problem', cons: [`Не удалось построить: ${r.error}`, ...c.cons], score: c.score - 20 };
  const cons = [...c.cons];
  const notesOut = [...c.notes];
  const built = syncHosted(fitFridgeHousings(captureFridges(r.variant)));
  const ids = new Set(c.plan.items.map((f) => f.id));
  const ws = getWarnings(built, x.rule, x.materials).filter(
    (w) => w.kind !== 'geometry' && !w.key.startsWith('kit-KITCHEN_GAP') && (w.furnitureIds.some((id) => ids.has(id)) || (w.level === 'critical' && !x.before.has(w.key))),
  );
  const crit = ws.filter((w) => w.level === 'critical');
  if (crit.length) cons.unshift(`Критично (так нельзя оставить): ${crit[0].message}${crit.length > 1 ? ` (и ещё ${crit.length - 1})` : ''}`);
  // «монтаж не подтверждён» / «зазоры предварительные» — про данные модели прибора, не про расстановку: варианты не различают;
  // «нельзя открыть одновременно» / «впритык» — пары соседних фасадов: информация, а не неудобство (в оценку не идут)
  const pairs = ws.filter((w) => /^(both|near)-/.test(w.key));
  const notes = ws.filter((w) => w.level !== 'critical' && !pairs.includes(w) && !/UNVERIFIED|монтаж не подтверждён/.test(w.message));
  if (notes.length) cons.push(`Замечаний по открыванию и проходам: ${notes.length} — например, «${notes[0].message}»`);
  if (pairs.length) notesOut.push(`Соседние фасады, которые открываются по очереди (не одновременно): ${pairs.length}`);
  // фактическая комплектация: всё заказанное стоит в кухне (а не только место под него)
  const lost = missingRequired(n, [...c.plan.items.map((f) => built.furniture[f.id] ?? f), ...c.plan.kept.map((id) => built.furniture[id]).filter((f): f is FurnitureItem => !!f)]);
  if (lost.length) cons.unshift(`Не поставлено: ${lost.join(', ')}`);
  // выбранный в опросе угловой не встал (угол оставлен свободным) — изменение заказанного, а не «всё соблюдено»
  if (x.cset && c.spec.shape !== 'straight' && !c.plan.items.some((f) => x.ctypes.has(f.type)))
    cons.unshift(`Компромисс: ${x.cset.length > 1 ? 'выбранный угловой' : `${CORNER_NAMES[x.cset[0]]} угловой`} не поставлен — угол оставлен свободным`);
  // Г / П без единого модуля на одном из плеч — по сути другая форма
  const filled = (k: number) => c.plan.segments.some((g) => g.arm === k && g.tier === 'lower' && (g.slots.some((q) => q.item) || !!g.filler));
  const emptyArms = c.spec.shape === 'straight' || c.plan.cornerItems.length ? 0 : c.plan.arms.filter((a) => !filled(a.index)).length;
  if (emptyArms) cons.unshift(`Компромисс: на ${emptyArms === 1 ? 'одной стороне' : `${emptyArms} сторонах`} нет ни одного нижнего модуля — фактически другая форма кухни`);
  if (c.excluded) cons.unshift(`Нарушает строгое ограничение: ${c.excluded}`);
  if (c.broken?.length) cons.unshift(`Нарушено правило кухни: ${c.broken.join('; ')}`);
  const compromise = cons.some((t) => /^(Компромисс|Не поместилось)/.test(t)) || c.ownMissed.length > 0;
  return {
    ...c,
    cons,
    notes: notesOut,
    score: c.score - (crit.length * 8 + Math.min(3, notes.length * 0.5) + lost.length * 10),
    metrics: { ...(c.metrics ?? { storage: 0, hotGap: Infinity, corner: 0 }), passage: notes.length + crit.length },
    status: crit.length || lost.length || c.excluded || c.broken?.length ? 'problem' : compromise ? 'compromise' : 'ok',
  };
}

const RANK = { ok: 2, compromise: 1, problem: 0 } as const;

/** Проверить планировку: лучший вариант; проблемный — пробуем следующий близкий (до 3), берём лучший по статусу. */
function checkGroup(s: Session, g: SmartCandidate[]): SmartCandidate {
  let best: SmartCandidate | null = null;
  for (const c of g.slice(0, 3)) {
    const r = verify(s.v, s.needs, c, s.ctx);
    if (!best || RANK[r.status!] > RANK[best.status!] || (r.status === best.status && r.score > best.score)) best = r;
    if (best.status !== 'problem') break;
  }
  const out = { ...best!, groupSize: g.length };
  s.checked.set(g[0].layoutId!, out);
  return out;
}

/** Какие планировки проверить первыми: лучшие по весу, лучшая каждой формы (и каждого шкафа под мойку), с выбранным угловым. */
function firstToCheck(s: Session): SmartCandidate[][] {
  const gs = s.groups;
  const wantCorner = !!s.ctx.cset;
  const shapes = ['straight', 'L', 'U'] as const;
  const combos = [...new Set(gs.map((g) => g[0].combo).filter((x): x is string => !!x))];
  return [
    ...new Set([
      ...gs.slice(0, CHECK_FIRST),
      ...shapes.flatMap((sh) => gs.filter((g) => g[0].spec.shape === sh).slice(0, wantCorner && sh !== 'straight' ? 4 : 1)),
      ...combos.flatMap((cb) => gs.filter((g) => g[0].combo === cb).slice(0, 3)),
      ...(wantCorner ? [...s.ctx.ctypes].flatMap((t) => gs.filter((g) => g[0].plan.cornerItems.some((f) => f.type === t)).slice(0, 2)) : []),
    ]),
  ];
}

/** Отбор показа из проверенных: по статусам, разные планировки; выбран угловой — сначала кухни с ним. */
function pickShown(s: Session, extra: number, exclude: Set<string>): SmartCandidate[] {
  const all = [...s.checked.values()].filter((c) => !exclude.has(c.layoutId!));
  const corner = (xs: SmartCandidate[]) => {
    if (!s.ctx.cset) return xs;
    const has = xs.filter((c) => c.plan.cornerItems.some((f) => s.ctx.ctypes.has(f.type)));
    return has.length ? has : xs.filter((c) => c.spec.shape !== 'straight');
  };
  const combos = new Set(all.map((c) => c.combo).filter(Boolean)).size;
  const group = (st: NonNullable<SmartCandidate['status']>, n: number) => pickDistinct(corner(all.filter((c) => c.status === st)), n, s.needs.priority);
  if (extra < 0) return [...group('ok', SHOW.ok + Math.max(0, combos - 1)), ...group('compromise', SHOW.compromise + Math.max(0, combos - 1)), ...group('problem', SHOW.problem)];
  return [...group('ok', SHOW_MORE.ok), ...group('compromise', SHOW_MORE.compromise)];
}

type Payload = Partial<KitchenWizardState>;

/** Подбор по частям: поиск → группы планировок → проверка лучших → отбор показа. Возвращает, что записать в стор. */
function* proposeGen(): Generator<SearchProgress, Payload | null> {
  const w = st();
  if (!w) return null;
  const t0 = performance.now();
  const v = variant();
  const profile = activeProfile();
  const own = usableOwn(v, w.needs.own);
  const found0: SmartCandidate[] = yield* smartSearch(v, w.needs, own, { replace: w.replace, profile });
  // строгие ограничения (§24.4 «строго исключать»): нарушающие не показываются, пока есть другие; иначе — показываются с пояснением
  const allowed = found0.filter((c) => !c.excluded);
  const all = allowed.length ? allowed : found0;
  const limits: string[] = [];
  if (allowed.length < found0.length)
    limits.push(
      allowed.length
        ? `Исключено вариантов с варочной у прохода: ${found0.length - allowed.length} (настройка «Строго исключать»)`
        : 'Все варианты нарушают «Строго исключать» для варочной у прохода — показаны с пояснением; ослабьте ограничение или уменьшите буфер',
    );
  // правила кухни (варочная не у края / прохода / высокого, столешница между мойкой и варочной): ни один вариант их не выполняет — сказать прямо
  if (all.length && all.every((c) => c.broken?.length)) {
    const why = [...new Set(all.flatMap((c) => c.broken!.map((b) => b.replace(/ \(.*\)$/, ''))))].slice(0, 3);
    limits.push(`Нормальной кухни по этим стенам не получается: ${why.join('; ')}. Варианты — в «Проблемных»; попробуйте другие стены, без посудомойки или с духовкой под варочной.`);
  }
  // готовящие (§22.3): если ни один вариант не даёт нужного числа независимых мест — объяснить, а не обещать невозможное
  const cooks = Math.min(3, w.needs.cooks);
  const bestPlaces = Math.max(0, ...all.map((c) => c.surface?.places ?? 0));
  if (cooks >= 2 && all.length && bestPlaces < cooks)
    limits.push(
      `Одновременно работать ${cooks >= 3 ? 'троим и более' : 'двоим'} в этом помещении не получается: в лучшем варианте независимых рабочих мест — ${bestPlaces}. Нужна длиннее столешница или шире проход`,
    );
  mark('search', t0);
  const t1 = performance.now();
  const rule = passageRule(useEditor.getState().project.settings);
  const materials = useEditor.getState().project.materials;
  const cset = cornerSet(w.needs);
  const s: Session = {
    needs: w.needs,
    v,
    replace: w.replace,
    own,
    profile,
    groups: groupLayouts(all),
    checked: new Map(),
    mods: new Map(),
    ctx: {
      rule,
      materials,
      before: new Set(
        getWarnings(v, rule, materials)
          .filter((x) => x.level === 'critical')
          .map((x) => x.key),
      ),
      cset,
      ctypes: new Set((cset ?? []).map((k) => CORNER_TYPE[k])),
    },
  };
  mark('group', t1);
  const t2 = performance.now();
  const first = firstToCheck(s);
  for (let i = 0; i < first.length; i++) {
    checkGroup(s, first[i]);
    yield { stage: 'check', done: i + 1, total: first.length };
  }
  mark('check', t2);
  const t3 = performance.now();
  const picked = pickShown(s, -1, new Set());
  mark('pick', t3);
  mark('total', t0);
  session = s;
  // закреплённые модули (§29): новый вариант невозможен — объяснить
  const k = w.replace ? v.kitchens?.[w.replace] : undefined;
  const lockedHere = k ? [...k.corners, ...k.furniture].map((id) => v.furniture[id]).filter((f): f is FurnitureItem => !!f && isLocked(f)) : [];
  if (lockedHere.length && !picked.some((c) => c.status !== 'problem'))
    limits.push(
      `С закреплёнными (${lockedHere.map((f) => f.name).join(', ')}) остальное не собирается без проблем: им мешают стены, проёмы или техника. Снимите часть закреплений (в свойствах предмета) или выберите другие стены`,
    );
  if (!picked.length) flash('Не нашлось ни одного варианта: стороны комнаты слишком короткие или заняты. Попробуйте другую форму или «Выбрать стены вручную»');
  return { results: picked, found: s.groups.length, step: WIZARD_STEPS.length - 1, current: 0, expanded: null, more: 0, limits };
}

/** «Показать ещё»: проверить следующие планировки из того же сеанса и добавить новые разные — без нового перебора. */
function* moreGen(): Generator<SearchProgress, Payload | null> {
  const w = st();
  const s = session;
  if (!w || !s || !w.results) return null;
  const shown = new Set(w.results.map((c) => c.layoutId!));
  let add: SmartCandidate[] = pickShown(s, 1, shown);
  let done = 0;
  // проверенных непоказанных мало — проверяем следующие планировки порциями, пока не найдутся новые или не кончатся
  // не больше двух порций за нажатие: кнопка остаётся, если планировки ещё есть
  for (let batch = 0; batch < 2 && add.length < SHOW_MORE.ok; batch++) {
    const next = s.groups.filter((g) => !s.checked.has(g[0].layoutId!)).slice(0, CHECK_MORE);
    if (!next.length) break;
    for (const g of next) {
      checkGroup(s, g);
      yield { stage: 'check', done: ++done, total: done + s.groups.filter((x) => !s.checked.has(x[0].layoutId!)).length };
    }
    add = pickShown(s, 1, shown);
  }
  const results = [...w.results, ...add];
  return { results, more: (w.more ?? 0) + 1, exhausted: !moreLeft(s, results) };
}

/** Применить итог подбора, если он не устарел (ответы и план те же, запрос — последний). */
function finish(id: number, p: Payload | null): void {
  const w = st();
  if (!w || (w.busy && w.busy.requestId !== id)) return;
  set({ ...(p ?? {}), busy: undefined });
}

/** Следующая порция — отдельной задачей (MessageChannel: без минимальной задержки setTimeout и дросселирования таймеров). */
function later(f: () => void): void {
  if (typeof MessageChannel === 'undefined') {
    setTimeout(f, 0);
    return;
  }
  const ch = new MessageChannel();
  ch.port1.onmessage = () => {
    ch.port1.close();
    f();
  };
  ch.port2.postMessage(null);
}

/** Запустить подбор (или «Показать ещё») частями: окно отвечает, ход виден, можно отменить. */
export function startProposal(more = false): void {
  const w = st();
  if (!w) return;
  const id = ++requestSeq;
  const gen = more ? moreGen() : proposeGen();
  const v0 = variant();
  set({ busy: { requestId: id, stage: more ? 'check' : 'search', done: 0, total: 0, more }, ...(more ? {} : { step: WIZARD_STEPS.length - 1 }) });
  const tick = () => {
    const cur = st();
    if (!cur || cur.busy?.requestId !== id) return; // отменён или начат новый
    if (variant() !== v0) {
      set({ busy: undefined });
      flash('План изменился во время подбора — подбор остановлен, нажмите «Предложить варианты» ещё раз');
      return;
    }
    const t0 = performance.now();
    let last: SearchProgress | null = null;
    // порциями ~30 мс: между ними браузер рисует и обрабатывает нажатия (в том числе «Отменить»)
    while (performance.now() - t0 < 30) {
      const r = gen.next();
      if (r.done) {
        finish(id, r.value);
        return;
      }
      last = r.value;
    }
    if (last) set({ busy: { requestId: id, ...last, more } });
    later(tick);
  };
  later(tick);
}

/** Остановить подбор: результаты не публикуются, ответы и прежний список остаются. */
export function cancelProposal(): void {
  if (st()?.busy) set({ busy: undefined });
}

/**
 * Подбор целиком сразу (тесты, вкладка «План» без готовых вариантов). Окно — через startProposal.
 */
export function proposeVariants(): void {
  if (!st()) return;
  ++requestSeq;
  set({ busy: undefined });
  const p = drain(proposeGen());
  if (p) set(p);
}

/** «Показать ещё» (ТЗ §9.6): следующие проверенные разные планировки, уже показанные остаются на местах. */
export function showMoreVariants(): void {
  if (!st()?.results) return;
  const p = drain(moreGen());
  if (p) set(p);
}

/** Есть ли ещё не показанные планировки (непроверенные или проверенные, но не попавшие в показ). */
export const hasMoreVariants = (w: KitchenWizardState): boolean => !!w.results && !w.exhausted && !!session && moreLeft(session, w.results);

/** Остались непроверенные планировки или проверенные, которые ещё можно показать. */
function moreLeft(s: Session, shown: SmartCandidate[]): boolean {
  return s.groups.some((g) => !s.checked.has(g[0].layoutId!)) || pickShown(s, 1, new Set(shown.map((c) => c.layoutId!))).length > 0;
}

/** Варианты модификаций карточки (мойки того же шкафа, отмеченные вытяжки). */
export function variantMods(c: SmartCandidate): ReturnType<typeof modOptions> {
  const w = st();
  return w ? modOptions(w.needs, c) : { sinks: [], hoods: [] };
}

/**
 * Выбрать модификацию в карточке (другая мойка / вытяжка): та же планировка строится заново одной сборкой и проверяется;
 * карточка меняется на месте, раскрытие сохраняется. Не строится — сообщение, карточка прежняя.
 */
export function chooseVariantMod(id: string, mod: VariantMod): void {
  const w = st();
  const s = session;
  if (!w?.results || !s) return;
  const i = w.results.findIndex((c) => c.id === id);
  if (i < 0) return;
  const c = w.results[i];
  const key = `${c.layoutId}|${modKey({ ...c.mod, ...mod })}`;
  let next = s.mods.get(key);
  if (next === undefined) {
    const b = buildVariantMod(s.v, s.needs, c, mod, s.own, { replace: s.replace, profile: s.profile });
    next = b ? { ...verify(s.v, s.needs, b, s.ctx), groupSize: c.groupSize } : null;
    s.mods.set(key, next);
  }
  if (!next) {
    flash('С этой мойкой или вытяжкой планировка не строится — нужна отдельная планировка (другие ответы)');
    return;
  }
  const results = w.results.map((x, k) => (k === i ? next! : x));
  set({ results, expanded: w.expanded === id ? next.id : w.expanded });
  // этот вариант сейчас на плане — предпросмотр и «Применить» по новой модификации
  if (w.viewing === i) {
    useEditor.setState({ kitchenBuild: { ...next.spec, wizard: savedNeeds(w.needs) } });
    refreshKitchenPreview();
  }
}

/** Раскрыть / свернуть карточку (одна раскрыта; раскрытие не меняет проект и не пересчитывает). */
export function toggleVariant(id: string): void {
  const w = st();
  if (!w) return;
  const i = w.results?.findIndex((c) => c.id === id) ?? -1;
  set({ expanded: w.expanded === id ? null : id, ...(i >= 0 ? { current: i } : {}) });
}

/** Запомнить прокрутку списка вариантов (вернуть после просмотра на плане). */
export function rememberVariantsScroll(y: number): void {
  const w = st();
  if (w && w.scroll !== y) useEditor.setState({ kitchenWizard: { ...w, scroll: y } });
}

/** «Посмотреть»: окно сворачивается, вариант — на плане (предпросмотр «Собрать кухню», правится в панели справа). */
export function viewVariant(i: number): void {
  const w = st();
  const c = w?.results?.[i];
  if (!w || !c) return;
  useEditor.setState({ kitchenPlace: 'build', kitchenRun: null });
  if (useEditor.getState().tool !== 'kitchen') switchTool('kitchen');
  // на телефоне нижняя панель не закрывает план — её можно открыть самому
  useEditor.setState({ kitchenBuild: { ...c.spec, wizard: savedNeeds(w.needs) }, panelOpen: typeof window === 'undefined' || window.innerWidth > 760 });
  set({ viewing: i, current: i });
  refreshKitchenPreview();
}

export function stepVariant(dir: -1 | 1): void {
  const w = st();
  if (!w?.results?.length || w.viewing === null) return;
  viewVariant((w.viewing + dir + w.results.length) % w.results.length);
}

/** Листать варианты в окне (телефон), не уходя на план. */
export function pickCurrent(dir: -1 | 1): void {
  const w = st();
  if (!w?.results?.length) return;
  const n = w.results.length;
  set({ current: ((w.current ?? 0) + dir + n) % n });
}

/** Вкладка «План» на телефоне: показать текущий вариант на плане (вариантов нет — сначала подобрать). */
export function showPlanTab(): void {
  if (!st()?.results) proposeVariants();
  const w = st();
  if (w?.results?.length) viewVariant(Math.min(w.current ?? 0, w.results.length - 1));
}

export function backToVariants(): void {
  cancelKitchenBuildIfAny();
  set({ viewing: null, step: WIZARD_STEPS.length - 1 });
}

/** Применить: одна команда (Ctrl+Z — как было); правки мест в панели справа — тоже учтутся. */
/** Закрепить предмет в карточке варианта (положение / размеры / конструкция — отдельно). Другая карточка — закрепления заново. */
export function setPreviewLock(card: string, id: Id, patch: Partial<KitchenLock>): void {
  const w = st();
  if (!w) return;
  const items = w.previewLocks?.card === card ? { ...w.previewLocks.items } : {};
  const next = { ...(items[id] ?? {}), ...patch };
  if (isLocked({ kitchenLock: next })) items[id] = next;
  else delete items[id];
  set({ previewLocks: Object.keys(items).length ? { card, items } : undefined });
}

/** С выбранным закрепляется и то, что на нём или в нём: встроенная техника, варочная над шкафом, вытяжка над ним и её шкаф. */
export function lockGroup(items: FurnitureItem[], id: Id): Id[] {
  const f = items.find((x) => x.id === id);
  if (!f) return [];
  const fp = footprint(f);
  const out = new Set<Id>([id]);
  for (const g of items) {
    if (g.host?.cabinetId === id) out.add(g.id);
    else if ((isHob(g) || isHood(g)) && pointInPolygon({ x: g.x, y: g.y }, fp)) out.add(g.id);
  }
  for (const g of items) if (out.has(g.id) && g.linkedId) out.add(g.linkedId);
  for (const g of items) if (g.linkedId && out.has(g.linkedId)) out.add(g.id);
  return [...out];
}

/**
 * «Применить и подобрать остальные» (§29): вариант применяется (одна команда, Ctrl+Z — отменить), закреплённые получают отметку,
 * подбор начинается заново как пересборка этой кухни. Закреплённое положение — предмет стоит, модули вокруг; только размеры /
 * конструкция — сборщик переставляет его как есть. Такие приборы и мойку второй раз не ставит.
 */
export function applyWithLocks(i: number, run: 'now' | 'parts' = 'parts'): void {
  const w = st();
  const c = w?.results?.[i];
  if (!w || !c || !w.previewLocks || w.previewLocks.card !== (c.id ?? String(i))) return;
  viewVariant(i);
  const b = useEditor.getState().kitchenBuild;
  if (!b) return;
  const plan = planKitchen(variant(), b, activeProfile());
  const r = buildKitchenInto(variant(), b, plan);
  if ('error' in r) {
    flash(r.error);
    return;
  }
  const furniture = { ...r.variant.furniture };
  const all = Object.values(furniture);
  const roles = new Set<LockedRole>();
  const moved: Id[] = [];
  // id модулей при сборке новые: закреплённый предмет карточки — тот же тип на том же месте
  const same = (id: Id): Id | undefined => {
    const f = c.plan.items.find((x) => x.id === id) ?? variant().furniture[id];
    if (!f) return undefined;
    return all
      .filter((g) => g.type === f.type && Math.abs(g.elevation - f.elevation) < 50)
      .sort((a, b) => Math.hypot(a.x - f.x, a.y - f.y) - Math.hypot(b.x - f.x, b.y - f.y))
      .find((g) => Math.hypot(g.x - f.x, g.y - f.y) < 100)?.id;
  };
  for (const [id0, lk] of Object.entries(w.previewLocks.items)) {
    const id = same(id0);
    if (!id) continue;
    for (const gid of lockGroup(all, id)) {
      const f = furniture[gid];
      if (!f) continue;
      furniture[gid] = { ...f, kitchenLock: lk };
      const role = lockedRoleOf(f);
      // холодильник и посудомойку без закреплённого положения сборщик сам переставляет как свои (размеры те же)
      if (role && (lk.position || (role !== 'fridge' && role !== 'dish'))) roles.add(role);
      if (!lk.position && !f.host && gid === id) moved.push(gid);
    }
  }
  commitVariant('Собрать кухню и закрепить модули', rebuiltFixtures({ ...r.variant, furniture }, [...r.layout.corners, ...r.layout.furniture]).variant);
  useEditor.setState({ kitchenBuild: null, kitchenPlace: 'single' });
  switchTool('select');
  const needs: KitchenNeeds = { ...w.needs, own: [...new Set([...w.needs.own, ...moved])], lockedRoles: [...roles] };
  useEditor.setState({ kitchenWizard: { step: WIZARD_STEPS.length - 1, needs, replace: r.layout.id, results: null, found: 0, viewing: null, tier: w.tier } });
  flash(`Кухня применена, закреплено: ${Object.keys(w.previewLocks.items).length}. Подбираю остальные модули вокруг закреплённых — Ctrl+Z отменит применение`);
  if (run === 'now') proposeVariants();
  else startProposal();
}

export function applyVariant(i?: number): void {
  const w = st();
  if (!w) return;
  // всегда по текущей карточке (модификацию могли выбрать после просмотра)
  if (i !== undefined) viewVariant(i);
  createKitchen();
  if (!useEditor.getState().kitchenBuild) useEditor.setState({ kitchenWizard: null });
}

/** Добавить купленные шкафы в «Мою кухонную мебель» (не на план) — дальше их ставит сборщик или вы вручную. */
export function addBoughtItems(type: string, width: number, count: number, assembly: Assembly): void {
  const e = catalogEntry(type);
  if (!e) return;
  const v = variant();
  const unplaced = { ...(v.unplaced ?? {}) };
  const ids: Id[] = [];
  for (let k = 0; k < Math.max(1, Math.min(20, Math.round(count))); k++) {
    const f = furnitureFromCatalog(e, { x: 0, y: 0 }, 0, activeProfile());
    const id = uid();
    unplaced[id] = { ...f, id, width, name: `${e.name} ${Math.round(width)}`, bought: true, assembly };
    ids.push(id);
  }
  commitVariant(`Купленная мебель: ${e.name} ×${ids.length}`, { ...v, unplaced });
  const w = st();
  if (w) setNeeds({ own: [...w.needs.own, ...ids] });
}

/** Фото к предмету (на плане или в «Моей мебели»): только справка — размеры по нему вводит пользователь. */
export function setItemPhoto(id: Id, photo: string | undefined): void {
  const v = variant();
  if (v.furniture[id]) commitVariant(photo ? 'Фото предмета' : 'Убрать фото', { ...v, furniture: { ...v.furniture, [id]: { ...v.furniture[id], photo } } });
  else if (v.unplaced?.[id]) commitVariant(photo ? 'Фото предмета' : 'Убрать фото', { ...v, unplaced: { ...v.unplaced, [id]: { ...v.unplaced[id], photo } } });
}

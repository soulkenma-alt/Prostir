// Параметрический корпус мебели: модуль → корпус → секции → полки / ящики / фасады → ручки.
// Только данные и правила раскладки (без React, Konva, three) — из них строятся детали (geometry/cabinetParts.ts).
import { catalogEntry, type SymbolKind } from './catalog';
import type { PartLook } from './partLooks';
import { materialColor, materialDef } from './materials';
import { fitZones } from './cabinetStack';
import { uid } from './factory';
import type { FurnitureItem, Id } from './types';
import type { DrawerNotch, SinkSpec } from './sink';
import type { CornerMechanism } from './cornerMechanism';
import { DW_TYPE, dwPatch, dwSections, type DishwasherModuleSpec } from './dishwasherModule';

/** Ниша под встроенную технику: тип, низ (от низа фасадной зоны секции) и высота, мм. */
/** fridgeFree — открытая ниша-обрамление отдельностоящего холодильника; washer — стиральная/сушильная. */
export type NicheKind = 'oven' | 'microwave' | 'dishwasher' | 'fridge' | 'fridgeFree' | 'washer' | 'any';
export interface NicheSpec {
  id: Id;
  kind: NicheKind;
  bottom: number;
  height: number;
}

/** blind — глухая фальш-панель (слепая часть углового модуля): не открывается, без ручки. */
export type FrontKind = 'doors' | 'drawers' | 'open' | 'flap' | 'blind';
/** Открывание: дверь влево/вправо (петли слева/справа), откидная вверх/вниз, подъёмник, купе. */
export type OpenKind = 'left' | 'right' | 'up' | 'down' | 'lift' | 'sliding';
/** combo — комбинированный: стекло сверху, глухая часть снизу. */
export type FacadeStyle = 'flat' | 'frame' | 'panel' | 'glass' | 'combo';

/** Свои настройки отдельного фасада (ключ — «door:0», «door:r1:0», «flap», «drawer:<id>», «blind»). */
export interface FacadeOverride {
  color?: string;
  material?: string;
  style?: FacadeStyle;
  /** Комбинированный: доля стекла сверху (0.2…0.9). */
  glassShare?: number;
  /** Своя ручка этого фасада (поверх ручки секции и шкафа). */
  handle?: Partial<HandleSpec>;
}
export type HandleKind = 'bar' | 'knob' | 'edge' | 'integrated' | 'gola' | 'profileV' | 'profileH' | 'inset' | 'none';
export type DrawerFill = 'none' | 'organizer' | 'basket' | 'dividers' | 'waste';

export interface HandleSpec {
  kind: HandleKind;
  /** Длина скобы / профиля, мм. */
  length: number;
  orientation: 'vertical' | 'horizontal';
  /** Где на двери: вверху, посередине, внизу (у ящика — всегда по центру сверху). */
  place: 'top' | 'middle' | 'bottom';
  /** Отступ от края двери (со стороны ручки), мм. */
  offsetEdge: number;
  /** Отступ от верхнего/нижнего края, мм. */
  offsetY: number;
  color: string;
}

export interface ShelfSpec {
  id: Id;
  /** Верх полки от дна секции (внутри корпуса), мм. */
  z: number;
  /** Глубина, мм; null — на всю глубину минус отступ от фасада. */
  depth: number | null;
  /** Толщина, мм; null — как корпус. */
  thickness: number | null;
}

export interface DrawerSpec {
  id: Id;
  /** Высота фасада ящика, мм. */
  height: number;
  fill: DrawerFill;
  /** Глубина короба (длина направляющих), мм; нет — корпус без 50 мм. */
  depth?: number;
}

/** Выдвижная сетчатая корзина: низ от дна секции и высота бортика, мм. */
export interface BasketSpec {
  id: Id;
  z: number;
  height: number;
}

/** Вертикальная перегородка внутри секции: центр от левого края секции, низ и верх от дна секции, мм. */
export interface DividerSpec {
  id: Id;
  x: number;
  z0: number;
  z1: number;
}

/** Детали корпуса, которые настраиваются по отдельности. */
export type PanelKey = 'left' | 'right' | 'top' | 'bottom' | 'back';
export const PANEL_NAMES: Record<PanelKey, string> = { left: 'Левая боковина', right: 'Правая боковина', back: 'Задняя стенка', top: 'Верх', bottom: 'Дно' };

/** Своя деталь корпуса: материал/цвет (при «по деталям»), толщина, есть ли она вообще. */
export interface PanelSpec {
  material?: string;
  color?: string;
  thickness?: number;
  off?: boolean;
}

/** Тип шкафа целиком: все секции одинаковые; combo — каждая секция настраивается отдельно. */
export type CabinetLayout = 'doors' | 'drawers' | 'open' | 'combo';

export interface SectionSpec {
  id: Id;
  /** Внутренняя ширина, мм; null — делят остаток поровну. */
  width: number | null;
  shelves: ShelfSpec[];
  /** equal — полки всегда равномерно (пересчитываются при смене высоты); manual — как расставлены. */
  shelfMode: 'equal' | 'manual';
  drawers: DrawerSpec[];
  drawerMode: 'equal' | 'manual';
  front: FrontKind;
  doors: 1 | 2;
  opening: OpenKind;
  style: FacadeStyle;
  /** Штанга для одежды. */
  rod: boolean;
  /** Высота штанги (верх) от дна секции, мм; нет — под верхней полкой. */
  rodZ?: number;
  /** Выдвижные корзины (за фасадом). */
  baskets?: BasketSpec[];
  /** Вертикальные перегородки внутри секции (на части высоты). */
  dividers?: DividerSpec[];
  /** Своя ручка секции (иначе — общая). */
  handle?: Partial<HandleSpec>;
  /** Ящики внутри, за дверью (у них свой передний щиток в цвет корпуса), а не на фасаде. */
  drawersInside?: boolean;
  /** Ниши под встроенную технику (духовка, СВЧ — открытые; посудомойка, холодильник — за фасадом). */
  niches?: NicheSpec[];
  /** Ящики над дверью (сверху секции), а не под ней. */
  drawersOnTop?: boolean;
  /** Две двери: доля ширины первой (0.5 — поровну). */
  doorSplit?: number;
  /** Деление по высоте: высоты верхних рядов дверей (антресоль и т.п.), мм; нижний ряд — остаток. */
  rows?: number[];
  /** Свои цвет/материал/вид у отдельных фасадов. */
  facades?: Record<string, FacadeOverride>;
  /**
   * Зоны по высоте фасадной части секции, снизу вверх (model/cabinetStack.ts). Есть — раскладка фасадов строится только по ним,
   * а drawers/niches/front/doors — их зеркало для остального кода. Нет — старая раскладка (ящики снизу, ниши, двери в остатке).
   */
  zones?: ZoneSpec[];
  /** Ширина секции закреплена: подгонка и правка соседних секций её не меняют. */
  widthLock?: boolean;
}

/** Что в зоне секции: ящик, распашная дверь (1–2), откидной фасад, открытая часть, ниша под технику, глухая панель. */
export type ZoneKind = 'drawer' | 'door' | 'flap' | 'open' | 'niche' | 'blind' | 'split';

/** Колонка зоны «split» (деление по вертикали): ширина фасада (null — делит остаток), замок, свои зоны снизу вверх. */
export interface ZoneCol {
  id: Id;
  width: number | null;
  lock?: boolean;
  zones: ZoneSpec[];
}

/** Зона по высоте секции — свой фасад/механизм, своя высота и замок. id устойчивый (у ящика = id ящика). */
export interface ZoneSpec {
  id: Id;
  kind: ZoneKind;
  /** Высота фасада (у ниши и открытой части — проёма), мм; null — «авто»: делит остаток секции. */
  height: number | null;
  /** Высота закреплена пользователем: решатель её не меняет. */
  lock?: boolean;
  /** Дверь: 1 или 2 створки, открывание, доля первой створки. Откидной: открывание up/down/lift. */
  doors?: 1 | 2;
  opening?: OpenKind;
  doorSplit?: number;
  /** Ящик: наполнение и глубина короба. */
  fill?: DrawerFill;
  depth?: number;
  /** П-образная выемка ящика (под мойкой — вокруг сифона), model/sink.ts. */
  notch?: DrawerNotch;
  /** Ниша под технику (sec.niches): у зоны «ниша» — сама ниша (открытая), у двери — ниша за ней (посудомойка, холодильник). */
  nicheId?: Id;
  /** Зона «split»: колонки слева направо (полное дерево секций, `model/sectionTree.ts`). */
  cols?: ZoneCol[];
}

/** Общий фасад на несколько соседних секций: закрывает их фасады целиком по высоте или в пределах z0…z1 (от низа шкафа, мм). */
export interface FrontSpan {
  id: string;
  sections: string[];
  kind: 'door' | 'doors' | 'flap';
  /** Дверь: left / right — сторона петель, sliding; откидной: up / down / lift. */
  opening: OpenKind;
  /** Доля левой двери у «Две двери» (нет — поровну). */
  split?: number;
  z0?: number;
  z1?: number;
}

export interface CabinetSpec {
  /** Толщина корпуса (ЛДСП), задней стенки (ХДФ), фасада; зазор между фасадами, мм. */
  body: number;
  back: number;
  backKind: 'groove' | 'overlay' | 'none';
  /** Задняя стенка из ДСП как корпус (толщина и материал корпуса; накладная) — нет: ХДФ 3 (13.12.2026). */
  backBoard?: boolean;
  /**
   * Декоративная задняя панель в цвет фасада (спина видна: остров, полуостров, ряд вдоль «Границы» или границы зоны), толщина, мм;
   * нет / 0 — нет. Панель в пределах глубины предмета: корпус мельче на её толщину (21.12.2026).
   */
  backPanel?: number;
  facade: number;
  gap: number;
  base: { kind: 'none' | 'plinth' | 'legs'; height: number; setback: number };
  /** Верх: сплошная крышка или две царги (под столешницу). */
  topKind: 'full' | 'rails';
  /** Отступ полок от фасада, мм. */
  shelfInset: number;
  bodyColor: string;
  facadeColor: string;
  /** Детали корпуса по отдельности: толщина и «есть/нет» — всегда, материал — при bodyPerPart. */
  panels?: Partial<Record<PanelKey, PanelSpec>>;
  /** Материал корпуса задаётся по деталям (иначе — один на весь корпус). */
  bodyPerPart?: boolean;
  /** Отделка по деталям (model/partLooks.ts): ключ детали или «role:<группа>» → свой материал / цвет. */
  looks?: Record<string, PartLook>;
  /** Тип шкафа; нет — определяется по секциям (layoutOf). */
  layout?: CabinetLayout;
  /** Готовая конфигурация, из которой собран шкаф: id и «отпечаток» секций сразу после выбора (model/cabinetPresets.ts). */
  preset?: { id: string; sig: string };
  /** Материалы (model/materials.ts); нет — просто цвет. */
  bodyMaterial?: string;
  facadeMaterial?: string;
  /**
   * Нестандартный корпус: trapezoid — торцевой со скошенным фасадом (size — глубина узкого торца);
   * diagonal — угловой со скошенным фасадом (size — глубина плеч); radius — радиусный торец, открытые полки (size — радиус).
   * side — где узкая/скошенная сторона. size2 — у диагонального глубина бокового плеча (нет — как size).
   */
  shape?: { kind: 'trapezoid' | 'diagonal' | 'radius'; side: 'left' | 'right'; size: number; size2?: number };
  /** Угловой механизм — вид наполнения (model/cornerMechanism.ts); полки углового пространства он заменяет, данные полок сохраняются. */
  mechanism?: CornerMechanism;
  sections: SectionSpec[];
  /** Общие фасады на несколько соседних секций (model/frontSpans.ts); нет — у каждой секции свои. */
  spans?: FrontSpan[];
  handle: HandleSpec;
  /**
   * Г-образный угловой модуль: стены сзади и сбоку (side). Длины плеч — ширина (вдоль задней стены) и глубина (вдоль боковой)
   * предмета; глубины плеч (корпус + фасад) — depthBack и depthSide, независимо. leg — прежний формат (одна глубина обоих
   * плеч): читается, если новых полей нет (cornerDepths), при открытии файла переводится миграцией 6 → 7.
   * Полки — Г-образные (у секции 0); фасады плеча вдоль задней стены — секция 0, бокового — секция 1.
   */
  /** Назначение «под мойку» (model/sink.ts): мойка и защищённые объёмы под ней. */
  sink?: SinkSpec;
  /**
   * Тумба под мойку без своей мойки (13.12.2026): мойка — отдельным предметом поверх (например, одна на две тумбы по 450)
   * или не нужна. Своей чаши нет, вырез столешницы над тумбой сам не делается. Ставится при ручной расстановке и «Не под мойку».
   */
  sinkOff?: true;
  /** Модуль под посудомоечную машину (model/dishwasherModule.ts): ширина машины, хранение рядом, механизм фасада. */
  dishwasher?: DishwasherModuleSpec;
  /** Скос верха (мансарда, под лестницей): на стороне side высота low, к другой стороне — до полной высоты; детали срезаются по линии. */
  slope?: { side: 'left' | 'right'; low: number };
  /** Подсветка: LED-лента под верхом каждой секции (и под полками — shelves). */
  light?: { kind: 'top' | 'shelves'; color?: string };
  /** Бортик сверху (пеленальный комод): высота бортика, мм — корпус ниже на эту высоту, бортик по бокам и сзади. */
  topper?: number;
  corner?: {
    kind: 'L';
    side: 'left' | 'right';
    leg: number;
    depthBack?: number;
    depthSide?: number;
    /** Полки: 'L' — общие Г-образные (полки секции 0, по умолчанию), 'legs' — свои в каждом плече (секция 0 — вдоль стены с углом, секция 1 — боковое). */
    shelves?: 'L' | 'legs';
    /** Планка у угла (заглушка), мм: фасады обоих плеч начинаются дальше от угла — ящики и ручки не задевают друг друга. Нет — 0. */
    filler?: number;
    /** Фасад плеч: 'fold' — дверь-книжка (по умолчанию: по двери в каждом плече, без планки), 'separate' — две отдельные двери. */
    door?: 'fold' | 'separate';
    /** Книжка: петли на корпусе — у торца плеча вдоль задней стены ('A', по умолчанию) или бокового ('B'). */
    foldHinge?: 'A' | 'B';
  };
}

/** Корпусная мебель — та, у которой есть конструктор. */
const CABINET_SYMBOLS = new Set<SymbolKind>([
  'kitchenCabinet',
  'kitchenSink',
  'kitchenHob',
  'kitchenUpper',
  'kitchenCorner',
  'kitchenTall',
  'kitchenDrawers',
  'kitchenBottle',
  'kitchenOpen',
  'kitchenAppliance',
  'kitchenDishwasher',
  'fridgeBuiltIn',
  'wardrobe',
  'chest',
  'nightstand',
  'tvStand',
  'shoeCabinet',
  'shelving',
]);

export function isCabinet(f: Pick<FurnitureItem, 'type'>): boolean {
  const e = catalogEntry(f.type);
  return !!e && (CABINET_SYMBOLS.has(e.symbol) || f.type === 'vanity');
}

export const DEFAULT_HANDLE: HandleSpec = { kind: 'bar', length: 128, orientation: 'vertical', place: 'top', offsetEdge: 40, offsetY: 60, color: '#6b7078' };

// Идентификаторы деталей конструкции по умолчанию — детерминированные (по порядку), чтобы конструкция,
// ещё не сохранённая в предмете, давала те же id при каждом чтении (панель и команды ссылаются на них).
let seq: (() => string) | null = null;
const nextId = () => (seq ? seq() : uid());

const niche = (kind: NicheKind, bottom: number, height: number): NicheSpec => ({ id: nextId(), kind, bottom, height });
export const newNiche = (kind: NicheKind, bottom: number, height: number): NicheSpec => ({ id: uid(), kind, bottom, height });
/** Ниша с устойчивым id при сборке шкафа по умолчанию (defaultCabinet), иначе — новый id. */
export const seqNiche = (kind: NicheKind, bottom: number, height: number): NicheSpec => niche(kind, bottom, height);
const shelf = (z: number): ShelfSpec => ({ id: nextId(), z, depth: null, thickness: null });
const drawer = (height: number): DrawerSpec => ({ id: nextId(), height, fill: 'none' });

export function section(p: Partial<SectionSpec> = {}): SectionSpec {
  return { id: nextId(), width: null, shelves: [], shelfMode: 'equal', drawers: [], drawerMode: 'equal', front: 'doors', doors: 1, opening: 'left', style: 'flat', rod: false, ...p };
}

/** Секция с n полками «поровну» (положения пересчитываются в раскладке). */
const withShelves = (n: number, p: Partial<SectionSpec> = {}) => section({ shelves: Array.from({ length: n }, () => shelf(0)), ...p });
const withDrawers = (n: number, p: Partial<SectionSpec> = {}) => section({ front: 'drawers', drawers: Array.from({ length: n }, () => drawer(0)), ...p });

/** Конструкция по умолчанию для типа предмета (каталог: корпус ЛДСП 16, ХДФ 3, фасад 18, зазор 2). */
export function defaultCabinet(f: Pick<FurnitureItem, 'type' | 'width' | 'height' | 'tier'>): CabinetSpec {
  let n = 0;
  seq = () => `d${n++}`;
  try {
    return buildDefault(f);
  } finally {
    seq = null;
  }
}

function buildDefault(f: Pick<FurnitureItem, 'type' | 'width' | 'height' | 'tier'>): CabinetSpec {
  const sym = catalogEntry(f.type)?.symbol;
  const kitchen = sym?.startsWith('kitchen') || sym === 'fridgeBuiltIn';
  const upper = f.tier === 'upper' || sym === 'kitchenUpper';
  const base: CabinetSpec['base'] = upper ? { kind: 'none', height: 0, setback: 0 } : kitchen ? { kind: 'legs', height: 100, setback: 50 } : { kind: 'plinth', height: 60, setback: 20 };
  const two = f.width >= 700;
  const doors = (n: number, p: Partial<SectionSpec> = {}) => withShelves(n, { doors: two ? 2 : 1, ...p });
  let sections: SectionSpec[];
  // нестандартные корпуса по типу из каталога
  const SHAPES: Record<string, CabinetSpec['shape']> = {
    'kitchen-end-trapezoid': { kind: 'trapezoid', side: 'right', size: 300 },
    'kitchen-end-radius': { kind: 'radius', side: 'right', size: 300 },
    'kitchen-upper-diagonal': { kind: 'diagonal', side: 'right', size: 320 },
    'kitchen-upper-radius': { kind: 'radius', side: 'right', size: 300 },
    'kitchen-tall-corner': { kind: 'diagonal', side: 'right', size: 600 },
    // ТЗ «Мебель → Кухня» §3: новые угловые и торцевые
    'base.corner.diagonal': { kind: 'diagonal', side: 'right', size: 600 },
    'base.corner.diagonal.sink': { kind: 'diagonal', side: 'right', size: 600 },
    'wall.end.chamfer': { kind: 'trapezoid', side: 'right', size: 200 },
    'tall.end.chamfer': { kind: 'trapezoid', side: 'right', size: 300 },
    'tall.end.radius': { kind: 'radius', side: 'right', size: 300 },
    'hall.cornerShoe': { kind: 'diagonal', side: 'right', size: 300 },
  };
  /** «Глухой угол» верхний/высокий: глухая зона (проектный пример — 400 у высокого, глубина ряда у верхнего), с ней — боковина и половина перегородки. */
  const BLIND: Record<string, number> = { 'tall.corner.blind': 400, 'wall.corner.blind': 320 };
  const shape = SHAPES[f.type];
  const DRAWERS: Record<string, number> = { 'kitchen-drawers-2': 2, 'kitchen-drawers-4': 4, chestTall: 6 };
  const dwSpec: DishwasherModuleSpec | null = f.type === DW_TYPE ? { applianceWidth: f.width < 525 ? 450 : 600, storage: 'none', storageKind: 'shelves', front: 'appliance' } : null;
  if (dwSpec) {
    sections = dwSections(dwSpec, f);
  } else if (DRAWERS[f.type]) {
    sections = [withDrawers(DRAWERS[f.type])];
  } else if (f.type === 'kitchenTallOven') {
    // пенал: 2 ящика снизу, ниша духовки 600, над ней ниша СВЧ 380, сверху дверь
    sections = [section({ doors: 1, drawers: [drawer(250), drawer(250)], drawerMode: 'manual', niches: [niche('oven', 504, 600), niche('microwave', 1106, 380)] })];
  } else if (f.type === 'kitchen-appliance') {
    // под варочной: ящик снизу, над ним ниша духовки
    // ящик — то, что осталось под нишей 600 (у низкого корпуса по профилю, 820, — ниже 140, ниша не выходит за крышку)
    const inner = f.height - base.height - 2 * 16;
    const dh = Math.max(60, Math.min(140, Math.floor(inner - 600 - 2)));
    sections = [section({ doors: 1, drawers: [drawer(dh)], drawerMode: 'manual', niches: [niche('oven', dh + 2, 600)] })];
  } else if (f.type === 'fridgeBuiltIn' || f.type === 'fridgeBuiltInApp') {
    sections = [section({ doors: 1, niches: [niche('fridge', 0, 1780)] })];
  } else if (f.type === 'kitchen-drawer-door') {
    sections = [withShelves(1, { doors: 1, drawers: [drawer(150)], drawerMode: 'manual', drawersOnTop: true })];
  } else if (f.type === 'wardrobeDrawers') {
    sections = [withShelves(3, { drawers: [drawer(200), drawer(200)], drawerMode: 'manual', opening: 'left' }), withShelves(3, { drawers: [drawer(200), drawer(200)], drawerMode: 'manual', opening: 'right' })];
  } else if (BLIND[f.type]) {
    sections = [section({ front: 'blind', width: BLIND[f.type] - 24 }), withShelves(f.height > 1500 ? 4 : 1, { doors: 1, opening: 'right' })];
  } else if (f.type === 'base.appliance') {
    // ниша под прочую встраиваемую технику снизу, над ней дверь
    sections = [section({ doors: 1, niches: [niche('any', 0, 600)] })];
  } else if (f.type === 'tall.fridge.freestanding') {
    // обрамление обычного холодильника: боковины и верх, открытая ниша на всю высоту, фасада перед прибором нет
    sections = [section({ doors: 1, niches: [niche('fridgeFree', 0, f.height - 18)] })];
  } else if (f.type === 'wall.mezzanine' || f.type === 'wall.hood.housing') {
    sections = [doors(0)];
  } else if (f.type === 'base.end.open' || f.type === 'wall.end.open' || f.type === 'tall.end.open') {
    sections = [withShelves(f.height > 1500 ? 4 : f.height > 500 ? 2 : 1, { front: 'open' })];
  } else if (f.type === 'wardrobeSliding' || f.type === 'wardrobe.builtIn') {
    // купе: двери-купе по секциям, чётные — штанга, нечётные — полки
    const n = Math.max(2, Math.round(f.width / 900));
    sections = Array.from({ length: n }, (_, i) => (i % 2 === 0 ? section({ shelves: [shelf(f.height - 450)], shelfMode: 'manual', rod: true, opening: 'sliding' }) : withShelves(5, { opening: 'sliding' })));
  } else if (f.type === 'wardrobe.walkIn') {
    // открытая система: штанга с полкой, полки, две штанги, корзины
    const n = Math.max(1, Math.round(f.width / 700));
    const top = f.height - 400;
    sections = Array.from({ length: n }, (_, i) =>
      i % 3 === 0
        ? section({ front: 'open', shelves: [shelf(top)], shelfMode: 'manual', rod: true })
        : i % 3 === 1
          ? withShelves(6, { front: 'open' })
          : section({ front: 'open', shelves: [shelf(top)], shelfMode: 'manual', rod: true, rodZ: top - 60, baskets: [{ id: nextId(), z: 100, height: 200 }, { id: nextId(), z: 400, height: 200 }] }),
    );
  } else if (f.type === 'wardrobe.showcase') {
    sections = [withShelves(4, { doors: two ? 2 : 1, style: 'glass' })];
  } else if (f.type === 'bath.tall' || f.type === 'balcony.cabinet') {
    sections = [withShelves(f.height > 1500 ? 4 : 2, { doors: two ? 2 : 1 })];
  } else if (f.type === 'kids.changing') {
    sections = [withDrawers(3)];
  } else if (f.type === 'wardrobe.slope') {
    sections = [section({ shelves: [shelf(Math.min(f.height - 450, 1400))], shelfMode: 'manual', rod: true, opening: 'left' }), withShelves(4, { opening: 'right' })];
  } else if (f.type === 'kitchen-corner-blind') {
    // слепой угол: глухая панель у стены (её закрывает соседний ряд) + дверь
    sections = [section({ front: 'blind', width: Math.max(150, f.width - 450 - 3 * 16) }), withShelves(1, { doors: 1, opening: 'right' })];
  } else if (f.type === 'base.corner.blind.sink') {
    // глухой угол под мойку: дверная часть 600 (мойка над ней, без полок — сифон), глухая — под соседним рядом
    sections = [section({ front: 'blind', width: Math.max(150, f.width - 600 - 3 * 16) }), withShelves(0, { doors: 1, opening: 'right' })];
  } else if (f.type === 'base.corner.diagonal.sink') {
    // диагональный под мойку: широкая дверь на скосе, без полок (сифон)
    sections = [withShelves(0, { doors: 1, opening: 'left' })];
  } else if (shape) {
    sections = shape.kind === 'radius' ? [withShelves(2, { front: 'open' })] : [withShelves(f.height > 1500 ? 4 : 1, { doors: 1, opening: 'left' })];
  } else switch (sym) {
    case 'kitchenDrawers':
      sections = [withDrawers(3)];
      break;
    case 'kitchenSink':
    case 'kitchenAppliance':
      sections = [doors(0)];
      break;
    case 'kitchenOpen':
      sections = [withShelves(1, { front: 'open' })];
      break;
    case 'kitchenBottle':
      sections = [withShelves(2, { front: 'doors', doors: 1 })];
      break;
    case 'kitchenTall':
    case 'fridgeBuiltIn':
      sections = [withShelves(4, { doors: two ? 2 : 1 })];
      break;
    case 'kitchenUpper':
      sections = [doors(1)];
      break;
    case 'kitchenCorner':
      sections = [withShelves(f.height > 1500 ? 4 : 1, { doors: 1 })];
      break;
    case 'wardrobe': {
      const n = Math.max(1, Math.round(f.width / 500));
      sections = Array.from({ length: n }, (_, i) => (i % 2 === 0 ? section({ shelves: [shelf(f.height - 450)], shelfMode: 'manual', rod: true, opening: 'left' }) : withShelves(4, { opening: 'right' })));
      break;
    }
    case 'chest':
      sections = [withDrawers(4)];
      break;
    case 'nightstand':
      sections = [withDrawers(f.type === 'nightstand.small' || f.type === 'nightstand.wall' ? 1 : 2)];
      break;
    case 'tvStand':
      sections = [withShelves(1, { front: 'flap', opening: 'down' }), withDrawers(1), withShelves(1, { front: 'flap', opening: 'down' })];
      break;
    case 'shoeCabinet':
      // откидные секции одна над другой (13.12.2026: была одна откидная во всю высоту)
      sections = [withShelves(1, { front: 'flap', opening: 'down', zones: [{ id: 'sf0', kind: 'flap', height: null, opening: 'down' }, { id: 'sf1', kind: 'flap', height: null, opening: 'down' }] })];
      break;
    case 'shelving':
      sections = [withShelves(4, { front: 'open' })];
      break;
    default:
      sections = [doors(1)];
  }
  const surround = f.type === 'tall.fridge.freestanding';
  const room = !kitchen || f.type === 'wardrobe.corner' || f.type === 'bath.mirrorCabinet' || f.type === 'bath.overWasher';
  // встроенный — без боковин, верха и задней стенки (стены ниши); гардеробная система — без задней стенки;
  // нижний шкаф под духовку — без задней стенки (вентиляция, духовка уходит в сервисный зазор у стены)
  const builtIn = f.type === 'wardrobe.builtIn';
  const noBack = surround || builtIn || f.type === 'wardrobe.walkIn' || f.type === 'kitchen-appliance';
  const extra: Partial<CabinetSpec> = {
    ...(builtIn ? { panels: { left: { off: true }, right: { off: true }, top: { off: true } } } : {}),
    ...(f.type === 'wardrobe.slope' ? { slope: { side: 'right' as const, low: Math.round(f.height * 0.55) } } : {}),
    ...(f.type === 'bath.mirrorCabinet' ? { facadeMaterial: 'mirror' } : {}),
    ...(f.type === 'wardrobeSliding' ? { facadeMaterial: 'mirror' } : {}),
    ...(f.type === 'kids.changing' ? { topper: 100 } : {}),
    ...(dwSpec ? dwPatch(dwSpec) : {}),
    ...(f.type === 'wardrobe.corner' ? { corner: { kind: 'L' as const, side: 'left' as const, leg: 600 } } : {}),
  };
  return {
    body: 16,
    back: 3,
    backKind: noBack ? 'none' : 'groove',
    facade: 18,
    gap: 2,
    base: surround ? { kind: 'none', height: 0, setback: 0 } : room && kitchen && !upper ? { kind: 'plinth', height: 60, setback: 20 } : base,
    topKind: kitchen && !room && !upper && sym !== 'kitchenTall' && sym !== 'fridgeBuiltIn' && f.height <= 1500 ? 'rails' : 'full',
    shelfInset: 20,
    bodyColor: '#efeae2',
    facadeColor: '#f7f5f1',
    sections,
    ...(surround ? { panels: { bottom: { off: true } } } : {}),
    ...(shape ? { shape } : {}),
    ...(sym === 'kitchenCorner' ? { corner: { kind: 'L' as const, side: 'left' as const, leg: upper ? 350 : 600 } } : {}),
    handle: { ...DEFAULT_HANDLE, ...(kitchen && !room && !upper ? { place: 'top' as const } : {}), ...(upper ? { place: 'bottom' as const } : {}) },
    ...extra,
  };
}

/** Конструкция предмета: сохранённая или по умолчанию (старые файлы — без неё). */
export function cabinetOf(f: FurnitureItem): CabinetSpec | null {
  if (!isCabinet(f)) return null;
  return f.cabinet ?? defaultCabinet(f);
}

// ───────────── Раскладка (общая для деталей, чертежа и проверок) ─────────────

export interface Frame {
  W: number;
  D: number;
  H: number;
  /** Низ корпуса (над цоколем/ножками). */
  b0: number;
  /** Внутренние границы. */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Корпус по глубине: от задней грани до передней (фасад — перед ним). */
  yBack: number;
  yFront: number;
}

export function frameOf(f: Pick<FurnitureItem, 'width' | 'depth' | 'height'>, c: CabinetSpec): Frame {
  const W = f.width;
  const D = f.depth;
  const H = f.height;
  const b0 = c.base.kind === 'none' ? 0 : Math.min(c.base.height, H / 2);
  const yFront = D / 2 - (c.sections.every((s) => s.front === 'open') ? 0 : c.facade);
  return { W, D, H, b0, x0: -W / 2 + panelT(c, 'left'), x1: W / 2 - panelT(c, 'right'), z0: b0 + panelT(c, 'bottom'), z1: H - panelT(c, 'top'), yBack: -D / 2 + backPanelT(c), yFront };
}

/** Толщина декоративной задней панели (0 — нет; у угловых и нестандартных корпусов не ставится). */
export const backPanelT = (c: CabinetSpec): number => (c.corner || c.shape ? 0 : Math.max(0, Math.min(c.backPanel ?? 0, 50)));
/** Типовая толщина декоративной задней панели — как фасад. */
export const BACK_PANEL = 18;

/** Толщина детали корпуса (0 — детали нет). У нестандартных и угловых корпусов — общая толщина. */
export function panelT(c: CabinetSpec, k: Exclude<PanelKey, 'back'>): number {
  if (c.corner || c.shape) return c.body;
  const p = c.panels?.[k];
  return p?.off ? 0 : (p?.thickness ?? c.body);
}

/** Материал и цвет детали корпуса: свои (при «по деталям») или общие. */
export function panelLook(c: CabinetSpec, k: PanelKey): { material?: string; color?: string } | null {
  if (!c.bodyPerPart) return null;
  const p = c.panels?.[k];
  if (!p || (!p.material && !p.color)) return null;
  return p.material ? { material: p.material } : { color: p.color };
}

/** Тип шкафа по секциям: двери/откидные — «с дверцами», все ящики, все открытые, иначе комбинированный. */
export function layoutOf(c: CabinetSpec): CabinetLayout {
  if (c.layout) return c.layout;
  const kinds = new Set(c.sections.map((s) => (s.front === 'flap' ? 'doors' : s.front)));
  if (kinds.size === 1) {
    const k = [...kinds][0];
    if (k === 'doors' || k === 'drawers' || k === 'open') return k;
  }
  return 'combo';
}

/** Сделать все секции одного типа (для «с дверцами / с ящиками / открытый»); комбинированный — секции не трогаем. */
export function applyLayout(c: CabinetSpec, layout: CabinetLayout): CabinetSpec {
  if (layout === 'combo') return { ...c, layout };
  const sections = c.sections.map((s) => {
    if (layout === 'drawers') return { ...s, front: 'drawers' as const, drawersInside: false, drawers: s.drawers.length && !s.drawersInside ? s.drawers : [newDrawer(0), newDrawer(0), newDrawer(0)], drawerMode: 'equal' as const };
    if (layout === 'open') return { ...s, front: 'open' as const };
    // с дверцами: наружные ящики остаются (дверь + ящики), откидной остаётся откидным
    return s.front === 'doors' || s.front === 'flap' ? s : { ...s, front: 'doors' as const, opening: 'left' as const, drawers: s.front === 'drawers' ? [] : s.drawers };
  });
  return { ...c, layout, sections };
}

/** Область правки секции: только выбранная секция или все секции шкафа (явный выбор, не по типу шкафа). */
export type SectionScope = 'section' | 'all';

/**
 * Применить правку секции в заданной области. Правка одной секции в «одинаковом» шкафу делает его комбинированным
 * (тип — по секциям), остальные секции не трогаются.
 */
export function patchSections(c: CabinetSpec, sid: Id, patch: Partial<SectionSpec> | ((s: SectionSpec) => Partial<SectionSpec>), scope: SectionScope = 'section'): CabinetSpec {
  const all = scope === 'all';
  const sections = c.sections.map((s) => (all || s.id === sid ? { ...s, ...(typeof patch === 'function' ? patch(s) : patch) } : s));
  return { ...c, ...(all || c.sections.length === 1 ? {} : { layout: undefined }), sections };
}

export function newBasket(z: number, height = 150): BasketSpec {
  return { id: uid(), z, height };
}

export function newDivider(x: number, z0: number, z1: number): DividerSpec {
  return { id: uid(), x, z0, z1 };
}

/** Ширины секций (внутренние) и их положения по x. Свободные (null) делят остаток. */
export function sectionSpans(c: CabinetSpec, fr: Frame): { x0: number; x1: number }[] {
  const n = c.sections.length;
  const inner = fr.x1 - fr.x0 - (n - 1) * c.body;
  const fixed = c.sections.reduce((s, x) => s + (x.width ?? 0), 0);
  const autos = c.sections.filter((x) => x.width === null).length;
  const autoW = autos ? Math.max(50, (inner - fixed) / autos) : 0;
  // заданные ширины не сходятся с корпусом — подгоняются только незакреплённые (закреплённые — как заданы);
  // подогнать нельзя — рисуются как заданы (ошибка — sectionWidthError)
  const widths = c.sections.map((x) => x.width ?? autoW);
  const sum = widths.reduce((a, b) => a + b, 0);
  const lockedSum = c.sections.reduce((a, x, i) => a + (x.widthLock && x.width !== null ? widths[i] : 0), 0);
  const freeN = c.sections.filter((x) => !(x.widthLock && x.width !== null)).length;
  const k = sum - lockedSum > 0 && inner - lockedSum >= 50 * freeN ? (inner - lockedSum) / (sum - lockedSum) : 1;
  const out: { x0: number; x1: number }[] = [];
  let x = fr.x0;
  for (const [i, w] of widths.entries()) {
    const ww = c.sections[i].widthLock && c.sections[i].width !== null ? w : w * k;
    out.push({ x0: x, x1: x + ww });
    x += ww + c.body;
  }
  return out;
}

/** Свободная ширина для заданных секций: сколько осталось на «авто». */
export function sectionWidthError(f: Pick<FurnitureItem, 'width' | 'depth' | 'height'>, c: CabinetSpec): string | null {
  const fr = frameOf(f, c);
  const inner = fr.x1 - fr.x0 - (c.sections.length - 1) * c.body;
  const fixed = c.sections.reduce((s, x) => s + (x.width ?? 0), 0);
  const autos = c.sections.filter((x) => x.width === null).length;
  if (fixed > inner + 0.5 || (autos === 0 && Math.abs(fixed - inner) > 0.5)) return `Сумма ширин секций ${Math.round(fixed)} мм, а внутри корпуса ${Math.round(inner)} мм`;
  if (autos && (inner - fixed) / autos < 100) return 'Свободным секциям остаётся меньше 100 мм';
  return null;
}

/** Высота фасадной части секции снизу вверх: ящики (снизу) и двери над ними. */
export function drawerHeights(sec: SectionSpec, frontH: number, gap: number): number[] {
  const n = sec.drawers.length;
  if (!n) return [];
  if (sec.front === 'drawers' && sec.drawerMode === 'equal') return sec.drawers.map(() => (frontH - gap * (n - 1)) / n);
  return sec.drawers.map((d) => d.height || 150);
}

/** Положения полок (верх полки от дна секции) с учётом режима «поровну». */
export function shelfLevels(sec: SectionSpec, innerH: number, body: number): number[] {
  const n = sec.shelves.length;
  if (!n) return [];
  if (sec.shelfMode === 'equal') {
    // равные просветы между дном, полками и крышкой
    const clear = (innerH - n * body) / (n + 1);
    return sec.shelves.map((_, i) => (i + 1) * clear + (i + 1) * body);
  }
  return sec.shelves.map((s) => Math.max(body, Math.min(innerH, s.z)));
}

/** Высота штанги (верх) от дна секции: своя или на 60 мм ниже верхней полки (без полок — под крышкой). */
export function rodLevel(sec: SectionSpec, innerH: number, body: number): number {
  if (sec.rodZ !== undefined) return Math.max(100, Math.min(innerH - 30, sec.rodZ));
  const lv = shelfLevels(sec, innerH, body);
  return lv.length ? Math.max(...lv) - 60 : innerH - 80;
}

export function newShelf(z: number): ShelfSpec {
  return shelf(z);
}

export function newDrawer(height: number): DrawerSpec {
  return drawer(height);
}

// ───────────── Угловые модули: плечи и сторона стены ─────────────

/** Наименьшая глубина плеча, мм. */
export const CORNER_DEPTH_MIN = 150;

/**
 * Глубины плеч Г-образного модуля (корпус + фасад), мм, как их строит cabinetParts. Прежний формат (только leg) —
 * min(leg, W − 100, D − 100) у обоих, как раньше; новый — каждая своя, не больше длины другого плеча − 100.
 */
export function cornerDepths(f: Pick<FurnitureItem, 'width' | 'depth'>, c: CabinetSpec): { back: number; side: number } {
  const k = c.corner!;
  const lim = (v: number, max: number) => Math.max(CORNER_DEPTH_MIN, Math.min(v, max));
  if (k.depthBack === undefined && k.depthSide === undefined) {
    const leg = lim(k.leg, Math.min(f.width - 100, f.depth - 100));
    return { back: leg, side: leg };
  }
  return { back: lim(k.depthBack ?? k.leg, f.depth - 100), side: lim(k.depthSide ?? k.leg, f.width - 100) };
}

/** Перевод прежнего corner.leg в независимые глубины — тот же контур (миграция файла 6 → 7, детерминированно). */
export function migrateCornerLeg(f: Pick<FurnitureItem, 'width' | 'depth'>, c: CabinetSpec): CabinetSpec {
  if (!c.corner || c.corner.depthBack !== undefined || c.corner.depthSide !== undefined) return c;
  const d = cornerDepths(f, c);
  return { ...c, corner: { ...c.corner, depthBack: d.back, depthSide: d.side } };
}

/**
 * Фасады плеч Г-образного модуля — в своих секциях: секция 1 (боковое плечо) создаётся из прежней двери «door:1» секции 0
 * (id детерминированный: «<секция 0>-b»), настройки фасада переносятся. Остальное не меняется.
 */
export function cornerLegSections(c: CabinetSpec): CabinetSpec {
  if (!c.corner || c.sections.length !== 1) return c;
  const s0 = c.sections[0];
  const { ['door:1']: lookB, ...restA } = s0.facades ?? {};
  const b: SectionSpec = {
    id: `${s0.id}-b`,
    width: null,
    shelves: [],
    shelfMode: 'equal',
    drawers: [],
    drawerMode: 'equal',
    front: s0.front === 'open' ? 'open' : 'doors',
    doors: 1,
    opening: 'right',
    style: s0.style,
    rod: false,
    ...(s0.handle ? { handle: s0.handle } : {}),
    ...(lookB ? { facades: { 'door:0': lookB } } : {}),
  };
  const a: SectionSpec = { ...s0, opening: 'right', ...(s0.facades ? { facades: restA } : {}) };
  if (a.facades && !Object.keys(a.facades).length) delete a.facades;
  return { ...c, sections: [a, b] };
}

// ───────────── Угловые модули: сторона стены ─────────────

/** С какой стороны у модуля стена сбоку: Г-образный — corner.side, «слепой угол» — где глухая панель; иначе null. */
export function cornerSideOf(c: CabinetSpec): 'left' | 'right' | null {
  if (c.corner) return c.corner.side;
  if (c.sections.length > 1) {
    if (c.sections[0].front === 'blind') return 'left';
    if (c.sections[c.sections.length - 1].front === 'blind') return 'right';
  }
  return null;
}

const flipOpening = (o: OpenKind): OpenKind => (o === 'left' ? 'right' : o === 'right' ? 'left' : o);

/** Развернуть угловой модуль к стене с другой стороны: Г — зеркально, «слепой угол» — секции в обратном порядке, петли напротив. */
export function withCornerSide(c: CabinetSpec, side: 'left' | 'right'): CabinetSpec {
  const cur = cornerSideOf(c);
  if (!cur || cur === side) return c;
  if (c.corner) return { ...c, corner: { ...c.corner, side } };
  return { ...c, sections: [...c.sections].reverse().map((s) => ({ ...s, opening: flipOpening(s.opening), ...(s.doorSplit !== undefined ? { doorSplit: 1 - s.doorSplit } : {}) })) };
}

// ───────────── Автопересчёт зависимых значений ─────────────

type Size = Pick<FurnitureItem, 'width' | 'depth' | 'height'>;

/** Высота фасадной зоны: от низа корпуса до верха, без профиля Gola и зазора. */
export function frontZoneH(f: Size, c: CabinetSpec): number {
  const fr = frameOf(f, c);
  return fr.H - fr.b0 - c.gap - (c.handle.kind === 'gola' ? 30 : 0);
}

/** Внутренняя ширина под секции (без перегородок между ними). */
export function sectionsInner(f: Size, c: CabinetSpec): number {
  const fr = frameOf(f, c);
  return fr.x1 - fr.x0 - (c.sections.length - 1) * c.body;
}

/** Ящики секции, высоты которых заданы числами (а не делят фасад поровну). */
const drawersFixed = (s: SectionSpec) => s.drawers.length > 0 && !(s.front === 'drawers' && s.drawerMode === 'equal');

/** Самая низкая дверь под ящиками, мм. */
const MIN_DOOR = 100;

/** Сколько по высоте отведено ящикам секции (наружным — фасадная зона без минимальной двери, внутренним — корпус). */
function drawerRoom(f: Size, c: CabinetSpec, s: SectionSpec): number {
  const n = s.drawers.length;
  if (s.drawersInside && s.front !== 'drawers') {
    const fr = frameOf(f, c);
    return fr.z1 - fr.z0 - 10 - c.gap * (n - 1);
  }
  const front = frontZoneH(f, c);
  if (s.front === 'drawers') return front - c.gap * (n - 1);
  const rows = (s.rows ?? []).reduce((a, h) => a + h + c.gap, 0);
  return front - c.gap * n - rows - MIN_DOOR;
}

const round = (x: number) => Math.round(x);
const sumOf = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** Пропорционально к сумме target (целые мм, остаток — последнему). */
function scaleTo(xs: number[], target: number, min = 0): number[] {
  const s = sumOf(xs);
  if (s <= 0) return xs;
  const out = xs.map((x) => Math.max(min, round((x * target) / s)));
  out[out.length - 1] += round(target) - sumOf(out);
  return out;
}

/**
 * Подогнать заданные числами размеры конструкции под корпус после правки (размеров предмета, толщин, основания, числа секций/ящиков).
 * Значения «авто» / «поровну» считаются при раскладке сами; ручные не трогаем, пока помещаются.
 * Не помещаются (или ящики раньше точно заполняли фасад) — пропорционально подгоняем и возвращаем, что изменилось.
 */
export function fitCabinet(f: Size, c: CabinetSpec, prev?: { f: Size; c: CabinetSpec }): { cabinet: CabinetSpec; notes: string[] } {
  const notes: string[] = [];
  let sections = c.sections;
  const fr = frameOf(f, c);
  const innerH = fr.z1 - fr.z0;
  const pfr = prev ? frameOf(prev.f, prev.c) : null;
  const prevInnerH = pfr ? pfr.z1 - pfr.z0 : innerH;
  const many = sections.length > 1;

  // ширины секций
  if (!c.corner && !c.shape) {
    const n = sections.length;
    const inner = sectionsInner(f, c);
    const fixedIdx = sections.map((s, i) => (s.width !== null ? i : -1)).filter((i) => i >= 0);
    const fixed = sumOf(fixedIdx.map((i) => sections[i].width!));
    const autos = n - fixedIdx.length;
    if (n === 1 && fixedIdx.length) {
      if (Math.abs(fixed - inner) > 0.5 && !sections[0].widthLock) sections = [{ ...sections[0], width: null }];
    } else if (fixedIdx.length) {
      let target: number | null = null;
      if (autos === 0 && Math.abs(fixed - inner) > 0.5) target = inner;
      // секциям «авто» не хватает места — все секции делят корпус в прежних пропорциях (авто — как средняя заданная)
      else if (autos > 0 && (inner - fixed) / autos < 100) target = (inner * fixed) / (fixed + (autos * fixed) / fixedIdx.length);
      // закреплённые ширины не меняются — подгоняются только остальные заданные
      const freeIdx = fixedIdx.filter((i) => !sections[i].widthLock);
      const lockedSum = sumOf(fixedIdx.filter((i) => sections[i].widthLock).map((i) => sections[i].width!));
      if (target !== null && freeIdx.length && target - lockedSum >= 50 * freeIdx.length) {
        const before = freeIdx.map((i) => sections[i].width!);
        const after = scaleTo(before, target - lockedSum, 50);
        sections = sections.map((s, i) => (freeIdx.includes(i) ? { ...s, width: after[freeIdx.indexOf(i)] } : s));
        notes.push(`ширины секций ${before.map(round).join(' + ')} → ${after.join(' + ')}`);
      }
    }
  }

  sections = sections.map((s, si) => {
    let out = s;
    const ps = prev?.c.sections.find((x) => x.id === s.id);
    const where = many ? ` секции ${si + 1}` : '';
    if (s.zones) {
      const z = fitZones(f, c, s, where);
      if (z.note) notes.push(z.note);
      out = z.sec;
      return fitInside(out, where);
    }
    // ящики, заданные числами
    if (drawersFixed(s)) {
      const hs = s.drawers.map((d) => d.height || 150);
      const room = drawerRoom(f, c, s);
      const sum = sumOf(hs);
      // ящики во весь фасад, которые точно его заполняли, — следуют за высотой шкафа
      const filled =
        s.front === 'drawers' && !!prev && !!ps && ps.drawers.length === s.drawers.length && Math.abs(sumOf(ps.drawers.map((d) => d.height || 150)) - drawerRoom(prev.f, prev.c, ps)) <= 1;
      if ((sum > room + 0.5 || (filled && Math.abs(sum - room) > 0.5)) && room > 40 * hs.length) {
        const nh = scaleTo(hs, room, 40);
        out = { ...out, drawers: s.drawers.map((d, i) => ({ ...d, height: nh[i] })) };
        notes.push(`${s.drawersInside ? 'внутренние ящики' : 'ящики'}${where} ${hs.map(round).join(' + ')} → ${nh.join(' + ')}`);
      }
    }
    return fitInside(out, where);
  });
  /** Наполнение секции не выше корпуса: полки, штанга, корзины, перегородки. */
  function fitInside(s0: SectionSpec, where: string): SectionSpec {
    let out = s0;
    const s = s0;
    // полки, расставленные вручную: не помещаются — опускаем все пропорционально
    if (s.shelfMode === 'manual' && s.shelves.length) {
      const maxZ = Math.max(...s.shelves.map((x) => x.z));
      if (maxZ > innerH + 0.5) {
        const k = Math.min(prevInnerH > innerH ? innerH / prevInnerH : 1, (innerH - c.body) / maxZ);
        out = { ...out, shelves: s.shelves.map((x) => ({ ...x, z: round(x.z * k) })), ...(s.rodZ !== undefined ? { rodZ: round(s.rodZ * k) } : {}) };
        notes.push(`полки${where} опущены`);
      }
    }
    if (out.rodZ !== undefined && out.rodZ > innerH - 30) out = { ...out, rodZ: round(innerH - 60) };
    // ряды дверей сверху (антресоль)
    const rows = s.rows ?? [];
    if (rows.length) {
      const below = s.front === 'doors' && !s.drawersInside ? sumOf(s.drawers.map((d) => (d.height || 150) + c.gap)) : 0;
      const room = frontZoneH(f, c) - 150 - c.gap * rows.length - below;
      if (sumOf(rows) > room + 0.5 && room > 100 * rows.length) {
        const nr = scaleTo(rows, room, 100);
        out = { ...out, rows: nr };
        notes.push(`ряды дверей${where} ${rows.map(round).join(' + ')} → ${nr.join(' + ')}`);
      }
    }
    // корзины и перегородки — не выше корпуса
    if (s.baskets?.some((b) => b.z + b.height > innerH)) {
      out = { ...out, baskets: s.baskets.map((b) => (b.z + b.height > innerH ? { ...b, z: Math.max(0, round(innerH - b.height - 10)) } : b)) };
      notes.push(`корзины${where} опущены`);
    }
    if (s.dividers?.some((d) => d.z1 > innerH + 0.5)) {
      out = { ...out, dividers: s.dividers.map((d) => (d.z1 > innerH ? { ...d, z1: round(innerH), z0: Math.min(d.z0, round(innerH) - 50) } : d)) };
      notes.push(`перегородки${where} укорочены`);
    }
    return out;
  }
  const changed = sections.length !== c.sections.length || sections.some((s, i) => s !== c.sections[i]);
  return { cabinet: changed ? { ...c, sections } : c, notes };
}

/**
 * Ширина одной секции числом: остальные заданные числами секции подгоняются пропорционально, чтобы сумма сошлась с корпусом
 * (если есть секции «авто» — они берут остаток сами).
 */
export function setSectionWidth(f: Size, c: CabinetSpec, sid: Id, w: number | null): CabinetSpec {
  const sections = c.sections.map((s) => (s.id === sid ? { ...s, width: w } : s));
  if (w === null || sections.some((s) => s.width === null)) return { ...c, sections };
  const others = sections.filter((s) => s.id !== sid && !s.widthLock);
  if (sections.length === 1) return sections[0].widthLock ? { ...c, sections } : { ...c, sections: [{ ...sections[0], width: null }] };
  // закреплённые соседи стоят; нет незакреплённых — ширина не сойдётся (команда откажет с сообщением)
  const lockedSum = sumOf(sections.filter((s) => s.id !== sid && s.widthLock).map((s) => s.width!));
  const rest = sectionsInner(f, c) - w - lockedSum;
  if (!others.length || rest < 50 * others.length) return { ...c, sections };
  const nw = scaleTo(others.map((s) => s.width!), rest, 50);
  return { ...c, sections: sections.map((s) => (others.includes(s) ? { ...s, width: nw[others.indexOf(s)] } : s)) };
}

/** Высота одного ящика: в секции «ящики во весь фасад» остальные делят остаток пропорционально, иначе меняется только он. */
export function setDrawerHeightFit(f: Size, c: CabinetSpec, sid: Id, drawerId: Id, h: number): CabinetSpec {
  const s = c.sections.find((x) => x.id === sid);
  if (!s) return c;
  const inner = !!s.drawersInside && s.front !== 'drawers';
  const fr = frameOf(f, c);
  const own = drawerHeights(s, inner ? fr.z1 - fr.z0 : frontZoneH(f, c), c.gap);
  const i = s.drawers.findIndex((d) => d.id === drawerId);
  let hs = own.map((x, j) => (j === i ? h : x));
  if (s.front === 'drawers' && hs.length > 1) {
    const room = drawerRoom(f, c, s);
    const others = hs.filter((_, j) => j !== i);
    if (room - h >= 40 * others.length) {
      const no = scaleTo(others, room - h, 40);
      let k = 0;
      hs = hs.map((x, j) => (j === i ? x : no[k++]));
    }
  }
  return { ...c, sections: c.sections.map((x) => (x.id === sid ? { ...x, drawerMode: 'manual' as const, drawers: x.drawers.map((d, j) => ({ ...d, height: round(hs[j]) })) } : x)) };
}

/** Сообщение внизу о подгонке. */
export function fitMessage(notes: string[]): string {
  return `Подогнано под размеры шкафа: ${notes.join('; ')}`;
}

/** Правка предмета с новыми размерами: сохранённая конструкция подгоняется (что не помещается — пропорционально). */
export function fitResize(f: FurnitureItem, patch: Partial<FurnitureItem>): { patch: Partial<FurnitureItem>; notes: string[] } {
  if (patch.cabinet || !f.cabinet || !isCabinet(f) || (patch.width === undefined && patch.height === undefined && patch.depth === undefined)) return { patch, notes: [] };
  const next = { ...f, ...patch };
  const fit = fitCabinet(next, f.cabinet, { f, c: f.cabinet });
  return fit.cabinet === f.cabinet ? { patch, notes: [] } : { patch: { ...patch, cabinet: fit.cabinet }, notes: fit.notes };
}

/**
 * Число ящиков в секции: меньше — оставшиеся делят прежнюю общую высоту (освободившееся место не становится новой дверцей);
 * больше — новые высотой h, а в секции с нишами (высота ограничена нишей сверху) все делят прежнюю высоту поровну.
 */
export function resizeDrawerList(s: Pick<SectionSpec, 'drawers' | 'niches'>, n: number, h: number, gap: number): DrawerSpec[] {
  const k = Math.max(0, Math.min(10, Math.round(n)));
  const old = s.drawers;
  const list = Array.from({ length: k }, (_, i) => old[i] ?? { ...newDrawer(h), depth: old[0]?.depth });
  if (!k || !old.length || k === old.length) return list;
  const total = sumOf(old.map((d) => d.height || 150)) + gap * (old.length - 1);
  if (k > old.length && !s.niches?.length) return list;
  const each = (total - gap * (k - 1)) / k;
  if (k < old.length) {
    // оставшиеся — в прежних пропорциях на ту же высоту
    const hs = scaleTo(list.map((d) => d.height || 150), total - gap * (k - 1), 40);
    return list.map((d, i) => ({ ...d, height: hs[i] }));
  }
  return each >= 60 ? list.map((d) => ({ ...d, height: round(each) })) : list;
}

// ───────────── Цвет/материал фасадов с явной областью ─────────────

/** Область правки внешнего вида: только выбранный фасад, все фасады секции, весь шкаф. */
export type LookScope = 'part' | 'section' | 'cabinet';

/** Свой материал/цвет фасада: material главнее; null — убрать свой (вернуть унаследованный). */
export type FacadeLook = { material?: string; color?: string } | null;

function withLook(ov: FacadeOverride | undefined, look: FacadeLook): FacadeOverride | undefined {
  const { material: _m, color: _c, ...rest } = ov ?? {};
  void _m;
  void _c;
  const next: FacadeOverride = look ? { ...rest, ...(look.material ? { material: look.material } : { color: look.color }) } : rest;
  return Object.keys(next).length ? next : undefined;
}

function setOverrides(sec: SectionSpec, keys: string[], look: FacadeLook): SectionSpec {
  const facades = { ...(sec.facades ?? {}) };
  for (const k of keys) {
    const n = withLook(facades[k], look);
    if (n) facades[k] = n;
    else delete facades[k];
  }
  return { ...sec, facades };
}

/**
 * Назначить материал/цвет фасадам в заданной области. part — только фасад key; section — фасады секции sectionKeys;
 * cabinet — общий цвет фасадов шкафа, свои материал/цвет у отдельных фасадов снимаются (вид, доля стекла остаются).
 */
export function applyFacadeLook(c: CabinetSpec, sid: Id, key: string, sectionKeys: string[], look: FacadeLook, scope: LookScope): CabinetSpec {
  if (scope === 'cabinet') {
    if (!look) return c;
    const sections = c.sections.map((s) => (s.facades ? setOverrides(s, Object.keys(s.facades), null) : s));
    return look.material ? { ...c, facadeMaterial: look.material, sections } : { ...c, facadeMaterial: undefined, facadeColor: look.color ?? c.facadeColor, sections };
  }
  const keys = scope === 'section' ? [...new Set([...sectionKeys, key])] : [key];
  return { ...c, sections: c.sections.map((s) => (s.id === sid ? setOverrides(s, keys, look) : s)) };
}

/** Цвет корпуса по умолчанию (новый шкаф). */
export const DEFAULT_BODY_COLOR = '#efeae2';

/** Вид корпуса сверху (крышка): своя деталь «Верх» → корпус; null — корпус по умолчанию (на плане без заливки). */
export function cabinetTopLook(c: CabinetSpec): { color: string; material?: string } | null {
  const own = panelLook(c, 'top');
  if (own) return own.material ? { color: materialColor(own.material, c.bodyColor), material: own.material } : { color: own.color! };
  if (c.bodyMaterial && materialDef(c.bodyMaterial)) return { color: materialColor(c.bodyMaterial, c.bodyColor), material: c.bodyMaterial };
  return c.bodyColor && c.bodyColor.toLowerCase() !== DEFAULT_BODY_COLOR ? { color: c.bodyColor } : null;
}

/**
 * Полки углового Г: 'L' — общие Г-образные (полки секции 0), 'legs' — свои в каждом плече.
 * При переходе на 'legs' плечи разделяются (cornerLegSections), боковое получает копию полок с новыми id (те же высоты) —
 * вид и габарит не меняются, дальше плечи правятся независимо. Обратно — полки бокового плеча убираются (Г-полки — секции 0).
 */
export function setCornerShelves(c: CabinetSpec, mode: 'L' | 'legs', newId: () => Id): CabinetSpec {
  if (!c.corner) return c;
  if (mode === 'legs') {
    const split = cornerLegSections(c);
    if (split.sections.length < 2) return c;
    const [a, b] = split.sections;
    const copy = b.shelves.length ? b : { ...b, shelves: a.shelves.map((s) => ({ ...s, id: newId() })), shelfMode: a.shelfMode };
    return { ...split, corner: { ...split.corner!, shelves: 'legs' }, sections: [a, copy, ...split.sections.slice(2)] };
  }
  const { shelves: _drop, ...rest } = c.corner;
  void _drop;
  return { ...c, corner: rest, sections: c.sections.map((s, i) => (i === 1 ? { ...s, shelves: [] } : s)) };
}

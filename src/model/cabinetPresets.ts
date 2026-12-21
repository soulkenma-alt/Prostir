// Готовые конфигурации шкафов: вместо почти одинаковых моделей в каталоге («шкаф с 2 / 3 / 4 ящиками»)
// одна модель + быстрый выбор. Пресет меняет конструкцию (и при необходимости размеры) нового или поставленного шкафа.
import { defaultCabinet, newBasket, newDrawer, newShelf, section, type CabinetSpec, type SectionSpec } from './cabinet';
import type { FurnitureItem } from './types';
import { DW_PRESETS, dwLayout, dwNicheWidth, dwPatch, dwPresetOf, dwSections, normalizeDw, type DishwasherModuleSpec } from './dishwasherModule';

export interface CabinetPreset {
  id: string;
  name: string;
  /** Размеры, которые пресет задаёт (остальные — как у шкафа). */
  size?: Partial<Pick<FurnitureItem, 'width' | 'depth' | 'height'>>;
  sections: (f: Pick<FurnitureItem, 'width' | 'height'>) => SectionSpec[];
  /** Что ещё меняет в корпусе (материал фасадов, задняя стенка, детали…). */
  patch?: Partial<CabinetSpec>;
}

const drawers = (n: number, p: Partial<SectionSpec> = {}) => section({ front: 'drawers', drawers: Array.from({ length: n }, () => newDrawer(0)), drawerMode: 'equal', ...p });
const shelves = (n: number, p: Partial<SectionSpec> = {}) => section({ shelves: Array.from({ length: n }, () => newShelf(0)), ...p });
/** Обувница: n откидных секций одна над другой (у каждой — своя наклонная полка), 13.12.2026. */
export const shoeFlaps = (n: number) =>
  section({ front: 'flap', opening: 'down', shelves: Array.from({ length: n - 1 }, () => newShelf(0)), zones: Array.from({ length: n }, (_, i) => ({ id: `sf${i}`, kind: 'flap' as const, height: null, opening: 'down' as const })) });
/** Ящики разной высоты (доли фасадной зоны). */
const drawerShares = (shares: number[], frontH: number, gap = 2) => {
  const avail = frontH - gap * (shares.length - 1);
  const sum = shares.reduce((a, b) => a + b, 0);
  return section({ front: 'drawers', drawerMode: 'manual', drawers: shares.map((s) => newDrawer(Math.round((avail * s) / sum))) });
};
/** Секции шкафа с дверцами: чётные — со штангой и полкой сверху, нечётные — полки. */
const wardrobeSections = (n: number, h: number) =>
  Array.from({ length: n }, (_, i) =>
    i % 2 === 0 ? section({ shelves: [newShelf(h - 450)], shelfMode: 'manual', rod: true, opening: 'left' }) : shelves(4, { opening: 'right' }),
  );

/** Фасадная зона нижнего шкафа: высота − ножки 100 − зазор. */
const frontLower = (f: Pick<FurnitureItem, 'height'>) => f.height - 100 - 2;

/** Пресеты «Нижнего шкафа» — ID из ТЗ «Мебель → Кухня» §6.4. Стартовые ширины: 1 дверь 450, 2 двери 800, две колонки 900. */
const BASE_STORAGE: CabinetPreset[] = [
  { id: 'one_door', name: '1 дверь', size: { width: 450 }, sections: () => [shelves(1, { doors: 1 })] },
  { id: 'two_doors', name: '2 двери', size: { width: 800 }, sections: () => [shelves(1, { doors: 2 })] },
  { id: 'two_drawers', name: '2 ящика', sections: () => [drawers(2)] },
  { id: 'three_drawers', name: '3 ящика', sections: () => [drawers(3)] },
  { id: 'four_drawers', name: '4 ящика', sections: () => [drawers(4)] },
  // ящики снизу вверх: малые — сверху
  { id: 'small_plus_two_large', name: '1 малый + 2 больших', sections: (f) => [drawerShares([2, 2, 1], frontLower(f))] },
  { id: 'two_small_plus_large', name: '2 малых + 1 большой', sections: (f) => [drawerShares([2, 1, 1], frontLower(f))] },
  { id: 'top_drawer_and_door', name: 'Ящик сверху + дверь', sections: () => [shelves(1, { doors: 1, drawers: [newDrawer(150)], drawerMode: 'manual', drawersOnTop: true })] },
  { id: 'door_and_two_bottom_drawers', name: 'Дверь + 2 ящика снизу', sections: () => [section({ doors: 1, drawers: [newDrawer(180), newDrawer(180)], drawerMode: 'manual' })] },
  { id: 'door_with_inner_drawers', name: 'Дверь + внутренние ящики', sections: () => [section({ doors: 1, drawers: [newDrawer(150), newDrawer(150)], drawerMode: 'manual', drawersInside: true })] },
  { id: 'drawers_plus_door_two_columns', name: '2 секции: ящики + дверь', size: { width: 900 }, sections: () => [drawers(3), shelves(1, { doors: 1 })] },
  { id: 'fold_down', name: 'Откидная вниз', sections: () => [shelves(1, { front: 'flap', opening: 'down' })] },
  { id: 'open', name: 'Открытый', sections: () => [shelves(1, { front: 'open' })] },
];

/** Шкаф под варочную (ТЗ v2 §6): назначение не задаёт фасад — дверцы, 2/3/4 ящика, ящик + дверцы, внутренние ящики; ширина — как у шкафа (по варочной). */
const noSize = (ids: string[]) => ids.map((id) => BASE_STORAGE.find((p) => p.id === id)!).map((p) => ({ ...p, size: undefined }));
const HOB: CabinetPreset[] = [
  ...noSize(['two_doors', 'one_door']).map((p) => (p.id === 'two_doors' ? { ...p, id: 'hob_doors', name: 'Дверцы', sections: (f: Pick<FurnitureItem, 'width' | 'height'>) => [shelves(1, { doors: f.width >= 600 ? 2 : 1 })] } : p)),
  ...noSize(['two_drawers', 'three_drawers', 'four_drawers', 'small_plus_two_large', 'two_small_plus_large', 'top_drawer_and_door', 'door_with_inner_drawers']),
];
/** Шкаф под мойку: дверцы (внутри — чаша, сифон и трубы; полок и ящиков на всю глубину нет). */
const SINK: CabinetPreset[] = [
  { id: 'sink_doors', name: 'Дверцы', sections: (f) => [section({ doors: f.width >= 600 ? 2 : 1 })] },
  { id: 'sink_one_door', name: '1 дверь', sections: () => [section({ doors: 1 })] },
  { id: 'sink_open', name: 'Открытый (под трубы)', sections: () => [section({ front: 'open' })] },
];

/** Пресеты по типу предмета каталога. */
const slide = (n: number, h: number) => wardrobeSections(n, h).map((x) => ({ ...x, opening: 'sliding' as const }));
const WARDROBE: CabinetPreset[] = [
  { id: 'w2', name: '2 двери', size: { width: 1000, height: 2200 }, sections: (f) => wardrobeSections(2, f.height) },
  { id: 'w3', name: '3 двери', size: { width: 1500, height: 2200 }, sections: (f) => wardrobeSections(3, f.height) },
  { id: 'w4', name: '4 двери', size: { width: 1800, height: 2400 }, sections: (f) => wardrobeSections(4, f.height) },
  {
    id: 'wdr',
    name: 'С ящиками внизу',
    size: { width: 1000, height: 2200 },
    sections: () => [shelves(3, { drawers: [newDrawer(200), newDrawer(200)], drawerMode: 'manual', opening: 'left' }), shelves(3, { drawers: [newDrawer(200), newDrawer(200)], drawerMode: 'manual', opening: 'right' })],
  },
  { id: 'wslide', name: 'Купе', size: { width: 2000, height: 2400 }, sections: (f) => slide(2, f.height) },
  { id: 'wmez', name: 'С антресолью', size: { width: 1200, height: 2400 }, sections: (f) => wardrobeSections(2, f.height).map((x) => ({ ...x, rows: [450] })) },
];
const SLIDING: CabinetPreset[] = [
  { id: 's2', name: '2 двери-купе', size: { width: 1600 }, sections: (f) => slide(2, f.height) },
  { id: 's3', name: '3 двери-купе', size: { width: 2400 }, sections: (f) => slide(3, f.height) },
  { id: 's2m', name: '2 двери, зеркало', size: { width: 1600 }, sections: (f) => slide(2, f.height), patch: { facadeMaterial: 'mirror' } },
  { id: 's3m', name: '3 двери, зеркало', size: { width: 2400 }, sections: (f) => slide(3, f.height), patch: { facadeMaterial: 'mirror' } },
];
const rodSec = (h: number, double = false) => section({ front: 'open', shelves: [newShelf(h - 400)], shelfMode: 'manual', rod: true, ...(double ? { rodZ: h - 460 } : {}) });
const WALK_IN: CabinetPreset[] = [
  { id: 'gw-rod-shelves', name: 'Штанга + полки', size: { width: 1400 }, sections: (f) => [rodSec(f.height), shelves(6, { front: 'open' })] },
  { id: 'gw-full', name: 'Штанга, полки, корзины', size: { width: 2100 }, sections: (f) => [rodSec(f.height), shelves(6, { front: 'open' }), section({ front: 'open', shelves: [newShelf(f.height - 400)], shelfMode: 'manual', baskets: [newBasket(100, 200), newBasket(400, 200), newBasket(700, 200)] })] },
  { id: 'gw-double', name: 'Две штанги (короткая одежда)', size: { width: 1400 }, sections: (f) => [section({ front: 'open', shelves: [newShelf(f.height - 400), newShelf(Math.round((f.height - 400) / 2))], shelfMode: 'manual', rod: true }), shelves(6, { front: 'open' })] },
  { id: 'gw-shoes', name: 'С полками для обуви', size: { width: 1400 }, sections: (f) => [rodSec(f.height), shelves(8, { front: 'open' })] },
  { id: 'gw-shelves', name: 'Стеллаж (только полки)', size: { width: 600 }, sections: () => [shelves(6, { front: 'open' })] },
  // 13.12.2026: с задней стенкой — ДСП как корпус (открытая система у стены без отделки, у перегородки)
  { id: 'gw-back', name: 'С задней стенкой (ДСП)', size: { width: 1400 }, patch: { backKind: 'overlay', back: 16, backBoard: true }, sections: (f) => [rodSec(f.height), shelves(6, { front: 'open' })] },
];
const SHOWCASE: CabinetPreset[] = [
  { id: 'v-glass', name: 'Стеклянные двери', sections: (f) => [shelves(4, { doors: f.width >= 700 ? 2 : 1, style: 'glass' })] },
  { id: 'v-glass-drawers', name: 'Стекло + ящики снизу', sections: (f) => [shelves(3, { doors: f.width >= 700 ? 2 : 1, style: 'glass', drawers: [newDrawer(180), newDrawer(180)], drawerMode: 'manual' })] },
  { id: 'v-combo', name: 'Стекло сверху, глухие снизу', sections: (f) => [shelves(4, { doors: f.width >= 700 ? 2 : 1, style: 'combo' })] },
  { id: 'v-open', name: 'Открытые полки', sections: () => [shelves(4, { front: 'open' })] },
];
const SHOE: CabinetPreset[] = [
  { id: 'sh-flap2', name: '2 откидных секции', sections: () => [shoeFlaps(2)] },
  { id: 'sh-flap3', name: '3 откидных секции', size: { height: 1250 }, sections: () => [shoeFlaps(3)] },
  { id: 'sh-doors', name: 'Двери и полки', sections: (f) => [shelves(3, { doors: f.width >= 700 ? 2 : 1 })] },
  { id: 'sh-open', name: 'Открытые полки', sections: () => [shelves(3, { front: 'open' })] },
];
const TALL_DOORS: CabinetPreset[] = [
  { id: 't-doors', name: 'Двери и полки', sections: (f) => [shelves(f.height > 1500 ? 4 : 2, { doors: f.width >= 700 ? 2 : 1 })] },
  { id: 't-drawers', name: 'Дверь + ящики снизу', sections: () => [shelves(3, { doors: 1, drawers: [newDrawer(200), newDrawer(200)], drawerMode: 'manual' })] },
  { id: 't-open', name: 'Открытые полки', sections: () => [shelves(4, { front: 'open' })] },
];
const BALCONY: CabinetPreset[] = [
  { id: 'b-tall', name: 'Высокий', size: { height: 1800 }, sections: (f) => [shelves(4, { doors: f.width >= 700 ? 2 : 1 })], patch: { panels: undefined, backKind: 'groove' } },
  { id: 'b-low', name: 'Низкий (под подоконник)', size: { height: 800 }, sections: (f) => [shelves(1, { doors: f.width >= 700 ? 2 : 1 })], patch: { panels: undefined, backKind: 'groove' } },
  { id: 'b-built', name: 'Встроенный до потолка', size: { height: 2500 }, sections: (f) => [shelves(5, { doors: f.width >= 700 ? 2 : 1, rows: [450] })], patch: { panels: { left: { off: true }, right: { off: true }, top: { off: true } }, backKind: 'none' } },
];

export const flaps = (n = 1) => shelves(n, { front: 'flap', opening: 'down' });
const openSec = (n = 1) => shelves(n, { front: 'open' });
const TV_PRESETS: CabinetPreset[] = [
  { id: 'tv-fdf', name: 'Откидная · ящик · откидная', sections: () => [flaps(), drawers(1), flaps()] },
  { id: 'tv-open', name: 'Открытые полки', sections: () => [openSec(), openSec(), openSec()] },
  { id: 'tv-doors', name: 'Две дверцы и полка посередине', sections: () => [section({ front: 'doors', doors: 1 }), openSec(), section({ front: 'doors', doors: 1, opening: 'right' })] },
  { id: 'tv-drawers', name: 'Ящики (3 секции по 2)', sections: () => [drawers(2), drawers(2), drawers(2)] },
  { id: 'tv-long', name: 'Длинная 2000 (4 секции)', size: { width: 2000 }, sections: () => [flaps(), openSec(), drawers(1), flaps()] },
  { id: 'tv-low', name: 'Низкая 350, ящики', size: { height: 350 }, sections: () => [drawers(1), drawers(1), drawers(1)] },
  { id: 'tv-small', name: 'Компактная 1000', size: { width: 1000 }, sections: () => [openSec(), flaps()] },
];
const NIGHT_PRESETS: CabinetPreset[] = [
  { id: 'n-2dr', name: '2 ящика', sections: () => [drawers(2)] },
  { id: 'n-3dr', name: '3 ящика', size: { height: 650 }, sections: () => [drawers(3)] },
  { id: 'n-1dr', name: '1 ящик (низкая 400)', size: { height: 400 }, sections: () => [drawers(1)] },
  { id: 'n-door', name: 'Дверца', sections: () => [section({ front: 'doors', doors: 1, shelves: [newShelf(0)] })] },
  { id: 'n-open', name: 'Открытая полка', sections: () => [shelves(1, { front: 'open' })] },
];

const CABINET_PRESETS: Record<string, CabinetPreset[]> = {
  wardrobe: WARDROBE,
  'wardrobe.builtIn': [...SLIDING, ...WARDROBE.filter((x) => x.id !== 'wslide')],
  wardrobeSliding: SLIDING,
  'wardrobe.walkIn': WALK_IN,
  'wardrobe.showcase': SHOWCASE,
  hallWardrobe: WARDROBE,
  'kids.wardrobe': WARDROBE,
  shoeCabinet: SHOE,
  'bath.tall': TALL_DOORS,
  'balcony.cabinet': BALCONY,
  // «Нижний шкаф» (base.storage, §6.4): все варианты дверей и ящиков — пресеты одной карточки
  'kitchen-cabinet': BASE_STORAGE,
  // старые карточки «Шкаф с ящиками» — те же пресеты
  'kitchen-drawers': BASE_STORAGE,
  'kitchen-hob': HOB,
  'kitchen-sink': SINK,
  // «Верхний шкаф» (wall.storage)
  kitchenUpper: [
    { id: 'one_door', name: '1 дверь', size: { width: 450 }, sections: () => [shelves(1, { doors: 1 })] },
    { id: 'two_doors', name: '2 двери', size: { width: 800 }, sections: () => [shelves(1, { doors: 2 })] },
    { id: 'lift_up', name: 'Подъёмник', sections: () => [shelves(1, { front: 'flap', opening: 'lift' })] },
    { id: 'fold_up', name: 'Откидная вверх', sections: () => [shelves(1, { front: 'flap', opening: 'up' })] },
    { id: 'open', name: 'Открытый', sections: () => [shelves(1, { front: 'open' })] },
    { id: 'shelves', name: '2 полки за дверью', sections: (f) => [shelves(2, { doors: f.width >= 700 ? 2 : 1 })] },
  ],
  'wall.mezzanine': [
    { id: 'one_door', name: '1 дверь', sections: () => [shelves(0, { doors: 1 })] },
    { id: 'two_doors', name: '2 двери', size: { width: 800 }, sections: () => [shelves(0, { doors: 2 })] },
    { id: 'lift_up', name: 'Подъёмник', sections: () => [shelves(0, { front: 'flap', opening: 'lift' })] },
  ],
  // «Пенал» (tall.storage)
  kitchenTall: [
    { id: 'doors_and_4_shelves', name: 'Двери и 4 полки', sections: (f) => [shelves(4, { doors: f.width >= 700 ? 2 : 1 })] },
    { id: 'upper_door_lower_drawers', name: 'Дверь сверху, ящики снизу', sections: () => [shelves(3, { doors: 1, drawers: [newDrawer(250), newDrawer(250), newDrawer(250)], drawerMode: 'manual' })] },
    { id: 'all_drawers', name: 'Только ящики', sections: () => [drawers(6)] },
    { id: 'open', name: 'Открытый', sections: () => [shelves(4, { front: 'open' })] },
  ],
  // модуль под посудомойку (п. 39–40): пять готовых конфигураций
  'base.dishwasher': DW_PRESETS.map((p) => ({ id: p.id, name: p.name, size: { width: p.width }, sections: (f) => dwSections(p.spec, f), patch: dwPatch(p.spec) })),
  // ТВ-тумбы и прикроватные (13.12.2026: «больше разнообразия»)
  tvStand: TV_PRESETS,
  'tvStand.wall': TV_PRESETS,
  nightstand: NIGHT_PRESETS,
  'nightstand.small': NIGHT_PRESETS,
  'nightstand.wall': NIGHT_PRESETS,
  chest: [
    { id: 'c3', name: '3 ящика', sections: () => [drawers(3)] },
    { id: 'c4', name: '4 ящика', sections: () => [drawers(4)] },
    { id: 'c5', name: '5 ящиков', size: { height: 1050 }, sections: () => [drawers(5)] },
    { id: 'c6', name: '6 ящиков (высокий)', size: { width: 600, height: 1200 }, sections: () => [drawers(6)] },
    { id: 'c23', name: 'Широкий: 2 ряда по 3', size: { width: 1200 }, sections: () => [drawers(3), drawers(3)] },
  ],
};

/** Пресеты для предмета (по типу). */
export function presetsFor(type: string): CabinetPreset[] {
  return CABINET_PRESETS[type] ?? [];
}

/** Применить пресет: размеры пресета + конструкция с его секциями (корпус, материалы и ручки — как были). Шкаф помнит пресет. */
export function applyPreset(f: FurnitureItem, base: CabinetSpec | null, p: CabinetPreset): Partial<FurnitureItem> {
  // модуль под посудомойку — с сохранением ниши (машина остаётся в ней)
  const dp = base?.dishwasher ? DW_PRESETS.find((x) => x.id === p.id) : undefined;
  if (dp && base) return dwRebuild(f, base, dp.spec, dp.width);
  const size = { width: f.width, height: f.height, ...p.size };
  const c = base ?? defaultCabinet({ ...f, ...size });
  const sections = p.sections(size);
  const cabinet: CabinetSpec = { ...c, ...p.patch, layout: undefined, sections, preset: { id: p.id, sig: presetSignature(sections) } };
  return { ...p.size, cabinet };
}

/**
 * «Отпечаток» конструкции секций без id и без высот, которые считаются сами (поровну, авто): что за фасады, сколько ящиков,
 * дверей, полок, заданные числами высоты (с точностью 5 мм — подгонка корпуса их не сдвигает), зоны, свои фасады.
 * Совпадает с запомненным при выборе пресета — шкаф «как в готовой конфигурации», иначе — «изменено вручную».
 */
export function presetSignature(sections: SectionSpec[]): string {
  const r5 = (v: number | null | undefined) => (v === null || v === undefined ? null : Math.round(v / 5) * 5);
  return JSON.stringify(
    sections.map((s) => ({
      f: s.front,
      d: s.doors,
      o: s.opening,
      w: r5(s.width),
      in: !!s.drawersInside,
      top: !!s.drawersOnTop,
      dr: s.drawerMode === 'equal' ? s.drawers.length : s.drawers.map((d) => r5(d.height)),
      sh: s.shelfMode === 'manual' ? s.shelves.map((x) => r5(x.z)) : s.shelves.length,
      rod: !!s.rod,
      st: s.style ?? null,
      ds: s.doorSplit ?? null,
      rows: s.rows?.length ?? 0,
      z: s.zones ? s.zones.length : 0,
      fac: Object.keys(s.facades ?? {}).length,
      ni: s.niches?.length ?? 0,
    })),
  );
}

/**
 * Готовая конфигурация шкафа и изменён ли он после её выбора. Шкаф, где пресет не выбирали (новый из каталога), —
 * тот пресет, с которым совпадает по устройству (f — его размеры). null — своя конструкция.
 */
export function presetState(type: string, c: CabinetSpec, f?: Pick<FurnitureItem, 'width' | 'height'>): { preset: CabinetPreset; modified: boolean } | null {
  if (!c.preset) {
    if (!f) return null;
    const sig = presetSignature(c.sections);
    const preset = presetsFor(type).find((p) => presetSignature(p.sections({ width: f.width, height: f.height, ...p.size })) === sig);
    return preset ? { preset, modified: false } : null;
  }
  const preset = presetsFor(type).find((p) => p.id === c.preset!.id);
  if (!preset) return null;
  return { preset, modified: presetSignature(c.sections) !== c.preset.sig };
}

/** Есть ли в шкафу то, что пользователь настроил сам и что готовая конфигурация заменит: зоны, свои фасады, правки после пресета. */
export function hasCustomConstruction(type: string, c: CabinetSpec): boolean {
  if (c.sections.some((s) => s.zones || Object.keys(s.facades ?? {}).length)) return true;
  const st = presetState(type, c);
  return !!st?.modified;
}

/**
 * Модуль под посудомойку: пересобрать под новые настройки (п. 40–41). id секции машины, её ниши и секции хранения сохраняются —
 * машина остаётся в нише. Ширина: без хранения — по нише машины; хранение появилось — машина + 150; иначе — как была (или заданная).
 */
export function dwRebuild(f: Pick<FurnitureItem, 'width' | 'depth' | 'height'>, c: CabinetSpec, d0: DishwasherModuleSpec, width?: number): { width: number; cabinet: CabinetSpec } {
  const d = normalizeDw(d0);
  const old = dwLayout(f, c);
  const hadStorage = !!old?.store;
  const w = width ?? (d.storage === 'none' ? dwNicheWidth(d) : hadStorage ? f.width : dwNicheWidth(d) + 150);
  const fresh = dwSections(d, { height: f.height });
  const sections = fresh.map((s) => {
    const n = s.niches?.find((x) => x.kind === 'dishwasher');
    if (n && old) {
      const on = old.dw.niches?.find((x) => x.kind === 'dishwasher');
      return { ...s, id: old.dw.id, niches: [{ ...n, id: on?.id ?? n.id }] };
    }
    return old?.store ? { ...s, id: old.store.id } : s;
  });
  const p = dwPresetOf(d);
  const preset = p && Math.round(p.width) === Math.round(w) ? { id: p.id, sig: presetSignature(sections) } : undefined;
  const { preset: _old, ...rest } = c;
  void _old;
  return { width: w, cabinet: { ...rest, ...dwPatch(d, c), layout: undefined, sections, ...(preset ? { preset } : {}) } };
}

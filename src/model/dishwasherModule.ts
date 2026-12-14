// Модуль под посудомоечную машину (ТЗ 29.11.2026, п. 39–42): мебельный модуль base.dishwasher — не прибор. Пять готовых
// конфигураций, хранение рядом с узкой машиной, три механизма фасада (на двери машины, отдельная дверца хранения, общий фасад).
// Машина — обычная встроенная техника в нише модуля (cabinetNiches / nicheFit / syncHosted / nicheTaken): своей системы
// встраивания нет. Номинальные 450 / 600 — ширина ниши по умолчанию, не монтажный размер конкретной модели: совместимость
// проверяется по данным машины в нише. Только данные — без React, Konva, three.
import { frameOf, newDrawer, newShelf, panelT, section, sectionSpans, seqNiche, type CabinetSpec, type PanelKey, type PanelSpec, type SectionSpec } from './cabinet';
import type { FurnitureItem } from './types';

export const DW_TYPE = 'base.dishwasher';

/** Где хранение рядом с машиной (none — модуль только под машину). */
export type DwStorage = 'none' | 'left' | 'right';
/**
 * Фасад: appliance — фасад на откидной двери машины (без хранения); separate — фасад на двери машины + своя дверца хранения;
 * common-flap — один общий фасад во всю ширину на двери машины (откидной); common-door — общая распашная дверь, за ней машина и хранение.
 */
export type DwFront = 'appliance' | 'separate' | 'common-flap' | 'common-door';

export interface DishwasherModuleSpec {
  /** Номинальная ширина машины — ширина ниши по умолчанию. */
  applianceWidth: 450 | 600;
  storage: DwStorage;
  /** Хранение: полки за дверцей или выдвижная секция (карго). */
  storageKind: 'shelves' | 'cargo';
  /** Полок в хранении (нет — 2). */
  shelves?: number;
  front: DwFront;
  /** Общая распашная дверь: сторона петель (нет — со стороны хранения) и наибольший угол открывания петель, ° (нет — 110). */
  hinge?: 'left' | 'right';
  hingeAngle?: number;
  /** Монтажный запас к ширине ниши сверх номинала, мм (нет — 0). */
  clearance?: number;
}

export interface DwPreset {
  id: 'dw600' | 'dw450' | 'dw450-left' | 'dw450-right' | 'dw450-common';
  name: string;
  /** Ширина модуля, мм. */
  width: number;
  spec: DishwasherModuleSpec;
}

/** Пять готовых конфигураций (п. 39). Общий фасад — откидной на двери машины (решение пользователя), распашной — выбором в модуле. */
export const DW_PRESETS: DwPreset[] = [
  { id: 'dw600', name: 'Посудомойка 600', width: 600, spec: { applianceWidth: 600, storage: 'none', storageKind: 'shelves', front: 'appliance' } },
  { id: 'dw450', name: 'Посудомойка 450', width: 450, spec: { applianceWidth: 450, storage: 'none', storageKind: 'shelves', front: 'appliance' } },
  { id: 'dw450-left', name: '450 + хранение слева', width: 600, spec: { applianceWidth: 450, storage: 'left', storageKind: 'shelves', front: 'separate' } },
  { id: 'dw450-right', name: '450 + хранение справа', width: 600, spec: { applianceWidth: 450, storage: 'right', storageKind: 'shelves', front: 'separate' } },
  { id: 'dw450-common', name: '450 + хранение за общим фасадом', width: 600, spec: { applianceWidth: 450, storage: 'right', storageKind: 'shelves', front: 'common-flap' } },
];

export const DW_FRONT_NAMES: Record<DwFront, string> = {
  appliance: 'Фасад на двери машины',
  separate: 'Фасад на двери машины + своя дверца хранения',
  'common-flap': 'Общий фасад на двери машины (откидной)',
  'common-door': 'Общая распашная дверь',
};

export const isDishwasherModule = (f: Pick<FurnitureItem, 'type'>) => f.type === DW_TYPE;
export const isCommonFront = (d: Pick<DishwasherModuleSpec, 'front'>) => d.front === 'common-flap' || d.front === 'common-door';
/** Сторона петель общей распашной двери: заданная или со стороны хранения. */
export const dwHinge = (d: DishwasherModuleSpec): 'left' | 'right' => d.hinge ?? (d.storage === 'left' ? 'left' : 'right');
export const dwHingeAngle = (d: DishwasherModuleSpec) => d.hingeAngle ?? 110;
export const dwNicheWidth = (d: DishwasherModuleSpec) => d.applianceWidth + (d.clearance ?? 0);

/** Привести настройки к допустимым: без хранения — фасад только на двери машины; с хранением — не «appliance». */
export function normalizeDw(d: DishwasherModuleSpec): DishwasherModuleSpec {
  if (d.storage === 'none') return { ...d, front: 'appliance' };
  if (d.front === 'appliance') return { ...d, front: 'separate' };
  return d;
}

/** Секции модуля: ниша машины (ширина закреплена, если рядом хранение) и хранение (остаток). */
export function dwSections(d: DishwasherModuleSpec, f: Pick<FurnitureItem, 'height'>): SectionSpec[] {
  const common = isCommonFront(d);
  const dw = section({
    width: d.storage === 'none' ? null : dwNicheWidth(d),
    ...(d.storage === 'none' ? {} : { widthLock: true }),
    front: 'flap',
    opening: 'down',
    niches: [seqNiche('dishwasher', 0, f.height)],
  });
  if (d.storage === 'none') return [dw];
  // дверца хранения — петли у наружной кромки (не у машины)
  const opening = d.storage;
  const n = d.shelves ?? 2;
  const store =
    d.storageKind === 'cargo'
      ? common
        ? section({ front: 'doors', doors: 1, opening, drawers: [newDrawer(0)], drawerMode: 'equal', drawersInside: true })
        : section({ front: 'drawers', drawers: [newDrawer(0)], drawerMode: 'equal' })
      : section({ front: 'doors', doors: 1, opening, shelves: Array.from({ length: n }, () => newShelf(0)), shelfMode: 'equal' });
  return d.storage === 'left' ? [store, dw] : [dw, store];
}

/** Детали корпуса: со стороны машины боковины нет (машина стоит вплотную к соседу); без хранения — только фасад. */
export function dwPanels(d: DishwasherModuleSpec, prev?: Partial<Record<PanelKey, PanelSpec>>): Partial<Record<PanelKey, PanelSpec>> {
  const off = (k: PanelKey, yes: boolean) => (yes ? { ...prev?.[k], off: true } : { ...prev?.[k], off: false });
  const none = d.storage === 'none';
  return {
    ...prev,
    left: off('left', none || d.storage === 'right'),
    right: off('right', none || d.storage === 'left'),
    top: off('top', none),
    bottom: off('bottom', none),
  };
}

/** Что меняет в корпусе конфигурация (кроме секций). */
export function dwPatch(d: DishwasherModuleSpec, prev?: CabinetSpec): Partial<CabinetSpec> {
  const n = normalizeDw(d);
  return { dishwasher: n, panels: dwPanels(n, prev?.panels), backKind: n.storage === 'none' ? 'none' : 'groove', topKind: 'rails' };
}

/** Готовая конфигурация, с которой совпадают настройки (null — своя). */
export function dwPresetOf(d: DishwasherModuleSpec): DwPreset | null {
  return DW_PRESETS.find((p) => p.spec.applianceWidth === d.applianceWidth && p.spec.storage === d.storage && p.spec.front === d.front && p.spec.storageKind === d.storageKind) ?? null;
}

export interface DwLayout {
  /** Секция машины и секция хранения. */
  dw: SectionSpec;
  store?: SectionSpec;
  /** Ниша машины (внутренняя ширина секции) и хранение, локальные оси модуля. */
  niche: { x0: number; x1: number };
  storeSpan?: { x0: number; x1: number };
  /** Полоса машины по ширине — от открытой кромки модуля до перегородки: здесь нет дна, верха, задней стенки и опор. */
  zone: [number, number];
}

/** Раскладка модуля по ширине. null — не модуль под посудомойку. */
export function dwLayout(f: Pick<FurnitureItem, 'width' | 'depth' | 'height'>, c: CabinetSpec): DwLayout | null {
  if (!c.dishwasher) return null;
  const i = c.sections.findIndex((s) => s.niches?.some((n) => n.kind === 'dishwasher'));
  if (i < 0) return null;
  const fr = frameOf(f, c);
  const spans = sectionSpans(c, fr);
  const dw = c.sections[i];
  const j = c.sections.findIndex((_, k) => k !== i);
  const niche = spans[i];
  const left = i === 0;
  const right = i === c.sections.length - 1;
  const zone: [number, number] = [left ? -fr.W / 2 : niche.x0, right ? fr.W / 2 : niche.x1];
  return { dw, ...(j >= 0 ? { store: c.sections[j], storeSpan: spans[j] } : {}), niche, zone };
}

export interface DwMetrics {
  moduleWidth: number;
  nicheWidth: number;
  /** Полезная ширина хранения внутри (за вычетом направляющих у карго), мм; нет хранения — 0. */
  storageWidth: number;
  /** Номинальная разница ширин модуля и машины. */
  storageNominal: number;
  partition: number;
  sidePanels: number;
  /** Высота и глубина ниши, мм (от пола до низа столешницы; до стены, если нет задней стенки). */
  nicheHeight: number;
  nicheDepth: number;
  plinthHeight: number;
  plinthSetback: number;
}

/** Направляющие выдвижной секции съедают ширину: по 13 мм с каждой стороны. */
export const CARGO_RUNNERS = 26;

/** Размеры модуля по его реальной конструкции (п. 41): ширина хранения = модуль − ниша − перегородка − боковины − зазоры. */
export function dwMetrics(f: Pick<FurnitureItem, 'width' | 'depth' | 'height'> & { wallGap?: number }, c: CabinetSpec): DwMetrics | null {
  const L = dwLayout(f, c);
  if (!L || !c.dishwasher) return null;
  const fr = frameOf(f, c);
  const partition = L.storeSpan ? c.body : 0;
  const sidePanels = panelT(c, 'left') + panelT(c, 'right');
  // ниша — заданная ширина секции машины (раскладка секций рисует не меньше 50 мм хранения, здесь — как есть)
  const nicheWidth = L.storeSpan ? (L.dw.width ?? L.niche.x1 - L.niche.x0) : L.niche.x1 - L.niche.x0;
  const extra = c.dishwasher.storageKind === 'cargo' ? CARGO_RUNNERS : 0;
  const storageWidth = L.storeSpan ? Math.max(0, f.width - nicheWidth - partition - sidePanels - extra) : 0;
  return {
    moduleWidth: f.width,
    nicheWidth,
    storageWidth,
    storageNominal: L.storeSpan ? f.width - c.dishwasher.applianceWidth : 0,
    partition,
    sidePanels,
    nicheHeight: fr.H,
    nicheDepth: fr.yFront - fr.yBack + Math.max(0, f.wallGap ?? 0),
    plinthHeight: c.base.kind === 'none' ? 0 : c.base.height,
    plinthSetback: c.base.setback,
  };
}

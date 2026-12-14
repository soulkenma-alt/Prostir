import type { Id, LayerId, LayerState, Opening, OpeningKind, Project, ProjectSettings, Variant } from './types';
import { emptyFinishes } from './finish';

export const FORMAT_VERSION = 7;

let counter = 0;

export function uid(): Id {
  counter = (counter + 1) % 1679616;
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + counter.toString(36);
}

export const DEFAULT_SETTINGS: ProjectSettings = {
  planCutHeight: 1000,
  unit: 'mm',
  gridStep: 100,
  snapGrid: true,
  snapAngle: true,
  snapObjects: true,
  drawMode: 'inner',
  defaultThickness: { bearing: 200, partition: 100, virtual: 0 },
  defaultHeight: 2700,
  showOuterDimensions: false,
  wallMoveFree: false,
  wallMoveDetach: false,
  passageComfort: 800,
  passageMin: 600,
  roomSort: 'manual',
  lock90: true,
  furnitureLimits: true,
  engHeights: { socket: 300, switch: 900, kitchenSocket: 1100 },
  routeCeilingGap: 150,
  routeFloorLevel: 50,
  routeReserve: 10,
  dimMode: 'selected',
  showFurnitureOpening: true,
  userHeights: [],
  headMargin: 10,
  kitchenProfile: 'ukraine',
  kitchenSchemaVersion: 1,
};

export const LAYER_IDS: LayerId[] = ['underlay', 'walls', 'rooms', 'finish', 'furniture', 'electric', 'plumbing', 'heating', 'radiators', 'dimensions'];

export const LAYER_NAMES: Record<LayerId, string> = {
  underlay: 'Подложка',
  walls: 'Стены, двери, окна',
  rooms: 'Комнаты',
  finish: 'Отделка',
  furniture: 'Мебель',
  electric: 'Электрика',
  plumbing: 'Сантехника',
  heating: 'Тёплый пол',
  radiators: 'Отопление',
  dimensions: 'Размеры',
};

export function defaultLayers(): Record<LayerId, LayerState> {
  return {
    underlay: { visible: true, locked: false },
    walls: { visible: true, locked: false },
    rooms: { visible: true, locked: false },
    finish: { visible: true, locked: false },
    furniture: { visible: true, locked: false },
    electric: { visible: true, locked: false },
    plumbing: { visible: true, locked: false },
    heating: { visible: true, locked: false },
    radiators: { visible: true, locked: false },
    dimensions: { visible: true, locked: false },
  };
}

export function createVariant(name = 'Вариант 1'): Variant {
  return { id: uid(), name, nodes: {}, walls: {}, roomLabels: {}, openings: {}, furniture: {}, boxes: {}, countertops: {}, points: {}, routes: {}, groups: {}, groupOrder: [], roomOrder: [], finishes: emptyFinishes() };
}

/** Ширины для быстрого выбора. */
export const DOOR_WIDTHS = [600, 700, 800, 900];

/** Проём по умолчанию (без стены и положения). */
export function defaultOpening(kind: OpeningKind, entrance = false): Omit<Opening, 'id' | 'wallId' | 'offset'> {
  const base = { hinge: 'start' as const, swing: 'max' as const, entrance: false, sections: 2, balconyDoor: null };
  if (kind === 'door') return { ...base, kind, entrance, width: entrance ? 900 : 800, height: entrance ? 2050 : 2000, sill: 0 };
  if (kind === 'window') return { ...base, kind, width: 1200, height: 1400, sill: 850 };
  if (kind === 'hole') return { ...base, kind, width: 600, height: 600, sill: 1000, profile: { shape: 'rectangle' } };
  return { ...base, kind, width: 900, height: 2100, sill: 0 };
}

/** Ниша по умолчанию: 600 × 800 на высоте 900, глубина 100 (сторона уточняется при установке). */
export function defaultNiche(): Omit<Opening, 'id' | 'wallId' | 'offset'> {
  return { ...defaultOpening('hole'), width: 600, height: 800, sill: 900, cut: { kind: 'recess', side: 'max', depth: 100 } };
}

export function createProject(name = 'Моя квартира'): Project {
  const variant = createVariant();
  return {
    formatVersion: FORMAT_VERSION,
    id: uid(),
    name,
    settings: { ...DEFAULT_SETTINGS, defaultThickness: { ...DEFAULT_SETTINGS.defaultThickness } },
    layers: defaultLayers(),
    userLayers: [],
    underlay: null,
    variants: [variant],
    activeVariantId: variant.id,
    materials: {},
  };
}

export function getActiveVariant(p: Project): Variant {
  return p.variants.find((v) => v.id === p.activeVariantId) ?? p.variants[0];
}

export function replaceActiveVariant(p: Project, v: Variant): Project {
  return { ...p, variants: p.variants.map((x) => (x.id === v.id ? v : x)) };
}

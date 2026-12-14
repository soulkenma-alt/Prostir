// Настройки сметы мебели и столешниц (14.12.2026): листы ДСП / ХДФ, фасады, кромка, два комплекта фурнитуры
// (цена — один раз на вид), плиты столешниц и фартука по материалу. Хранятся в настройках проекта (не в истории отмен).
// Пустая цена — «не задана» (≠ 0), в сумму не входит. Без React.
import type { ProjectSettings } from './types';

export type HwType = 'hinge' | 'slide' | 'handle' | 'leg' | 'lift';
export const HW_NAMES: Record<HwType, string> = {
  hinge: 'Петли',
  slide: 'Направляющие (пара)',
  handle: 'Ручки',
  leg: 'Ножки',
  lift: 'Подъёмники откидных',
};
export const HW_ORDER: HwType[] = ['hinge', 'slide', 'handle', 'leg', 'lift'];

export interface HwKit {
  id: string;
  name: string;
  prices: Partial<Record<HwType, number>>;
}

/** Лист плиты: размер, толщина, цена за лист или за м². */
export interface SheetSpec {
  length: number;
  width: number;
  thickness: number;
  price?: number;
  per: 'sheet' | 'm2';
}

export interface SlabSize {
  length: number;
  width: number;
  /** Цена плиты этого размера (режим «за плиту»). */
  price?: number;
}

/** Плиты столешницы / фартука в магазине. */
export interface SlabSpec {
  sizes: SlabSize[];
  thickness: number;
  /** Как считать: целыми плитами или за погонный метр (магазин режет в размер). */
  mode: 'slab' | 'm';
  /** Цена за погонный метр (режим «m»). */
  perMetre?: number;
  /** Швы: только в углу (и не ближе 100 мм к вырезам) или где угодно. */
  seams: 'corner' | 'anywhere';
}

export interface EstimateSettings {
  kits: HwKit[];
  /** Комплект по умолчанию (у шкафа без своего). */
  defaultKit: string;
  body: SheetSpec;
  back: SheetSpec;
  /** Фасады, ₴ за м². */
  facadePrice?: number;
  /** Кромка, ₴ за м. */
  edgePrice?: number;
  /** Плиты столешниц по материалу (id из model/materials.ts; '' — без материала). */
  slabs: Record<string, SlabSpec>;
  /** Фартук плитами (стеновые панели, камень). */
  apron: SlabSpec;
}

export const DEFAULT_KITS: HwKit[] = [
  { id: 'eco', name: 'Эконом', prices: {} },
  { id: 'blum', name: 'Blum', prices: {} },
];

export const DEFAULT_SLAB: SlabSpec = {
  sizes: [
    { length: 3050, width: 600 },
    { length: 4100, width: 600 },
    { length: 4200, width: 600 },
  ],
  thickness: 38,
  mode: 'slab',
  seams: 'corner',
};

export const DEFAULT_APRON: SlabSpec = {
  sizes: [
    { length: 3050, width: 600 },
    { length: 4100, width: 600 },
  ],
  thickness: 6,
  mode: 'slab',
  seams: 'anywhere',
};

export const DEFAULT_ESTIMATE: EstimateSettings = {
  kits: DEFAULT_KITS,
  defaultKit: 'eco',
  body: { length: 2800, width: 2070, thickness: 16, per: 'sheet' },
  back: { length: 2800, width: 2070, thickness: 3, per: 'sheet' },
  slabs: {},
  apron: DEFAULT_APRON,
};

/** Настройки сметы с умолчаниями. */
export function estimateSettings(s: Pick<ProjectSettings, 'estimate'>): EstimateSettings {
  const e = s.estimate;
  if (!e) return DEFAULT_ESTIMATE;
  return {
    ...DEFAULT_ESTIMATE,
    ...e,
    kits: e.kits?.length ? e.kits : DEFAULT_KITS,
    body: { ...DEFAULT_ESTIMATE.body, ...e.body },
    back: { ...DEFAULT_ESTIMATE.back, ...e.back },
    slabs: e.slabs ?? {},
    apron: { ...DEFAULT_APRON, ...e.apron },
  };
}

/** Плиты столешницы материала (нет своих — по умолчанию). */
export function slabFor(es: EstimateSettings, material: string | undefined): SlabSpec {
  return es.slabs[material ?? ''] ?? DEFAULT_SLAB;
}

/** Комплект фурнитуры шкафа. */
export function kitOf(es: EstimateSettings, id: string | undefined): HwKit {
  return es.kits.find((k) => k.id === id) ?? es.kits.find((k) => k.id === es.defaultKit) ?? es.kits[0];
}

/** Петель на дверь по высоте: до 900 — 2, до 1600 — 3, до 2000 — 4, выше — 5. */
export function hingesFor(height: number): number {
  return height <= 900 ? 2 : height <= 1600 ? 3 : height <= 2000 ? 4 : 5;
}

/** Ножек по ширине шкафа: до 600 — 4, до 1000 — 6, шире — 8. */
export function legsFor(width: number): number {
  return width <= 600 ? 4 : width <= 1000 ? 6 : 8;
}

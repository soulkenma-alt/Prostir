// Типовые размеры для Украины (21.12.2026, решение пользователя): новые двери, окна, проёмы, отверстия, ниши ставятся
// этими размерами, у каждого поставленного размер меняется как обычно. Быстрый выбор ширины — типовые для этого объекта.
import type { DoorType, Opening, OpeningKind } from './types';
import type { RoomTypeId } from './roomTypes';

export interface StdSize {
  width: number;
  height: number;
  sill: number;
}

/** Дверь по механизму; входная — своя. */
export function doorSize(type: DoorType | undefined, entrance = false): StdSize {
  if (entrance) return { width: 860, height: 2050, sill: 0 };
  if (type === 'balcony') return { width: 700, height: 2100, sill: 0 };
  if (type === 'balconyDouble') return { width: 1400, height: 2100, sill: 0 };
  if (type === 'double') return { width: 1200, height: 2000, sill: 0 };
  return { width: 800, height: 2000, sill: 0 };
}

/** Размер нового проёма по виду. */
export function openingSize(kind: OpeningKind, entrance = false): StdSize {
  if (kind === 'door') return doorSize(undefined, entrance);
  if (kind === 'window') return { width: 1300, height: 1400, sill: 850 };
  if (kind === 'hole') return { width: 600, height: 600, sill: 1000 };
  return { width: 900, height: 2100, sill: 0 };
}

/** Ниша: 600 × 600 на высоте 900, глубина 150. */
export const NICHE_SIZE = { width: 600, height: 600, sill: 900, depth: 150 };

/** Типовые ширины для быстрого выбора (одна строка кнопок). */
export function quickWidths(o: Pick<Opening, 'kind' | 'doorType' | 'entrance'> & { cut?: Opening['cut'] }): number[] {
  if (o.kind === 'door') {
    if (o.entrance) return [800, 860, 900, 960];
    if (o.doorType === 'double') return [1000, 1200, 1400, 1600];
    if (o.doorType === 'balconyDouble') return [1200, 1300, 1400, 1500];
    if (o.doorType === 'balcony') return [600, 700, 800, 900];
    return [600, 700, 800, 900];
  }
  if (o.kind === 'window') return [600, 900, 1300, 1450, 2050];
  if (o.kind === 'passage') return [700, 800, 900, 1200];
  return [400, 600, 800, 1000];
}

/**
 * Межкомнатная дверь по комнатам с обеих сторон: в ванную / туалет — 600, в кухню — 700, на балкон — балконная 700 × 2100,
 * иначе 800. null — менять нечего (входная или не распашная).
 */
export function doorForRooms(o: Pick<Opening, 'kind' | 'doorType' | 'entrance'>, types: RoomTypeId[]): Partial<Opening> | null {
  if (o.kind !== 'door' || o.entrance) return null;
  const t = o.doorType ?? 'single';
  if (t !== 'single' && t !== 'balcony') return null;
  if (types.includes('balcony')) return { doorType: 'balcony', ...size(doorSize('balcony')) };
  const base = { doorType: t === 'balcony' ? undefined : o.doorType };
  if (types.includes('bathroom') || types.includes('toilet')) return { ...base, ...size(doorSize('single')), width: 600 };
  if (types.includes('kitchen')) return { ...base, ...size(doorSize('single')), width: 700 };
  return { ...base, ...size(doorSize('single')) };
}

const size = (s: StdSize) => ({ width: s.width, height: s.height });

/** Типовые ширины некухонной корпусной мебели и техники по типу каталога (у параметрической — «Типовой размер» семейства). */
export const FURNITURE_WIDTHS: Record<string, number[]> = {
  wardrobe: [800, 1000, 1200, 1500, 1800, 2000],
  wardrobeSliding: [1200, 1500, 1800, 2000, 2400],
  chest: [600, 800, 1000, 1200],
  nightstand: [400, 450, 500, 600],
  tvStand: [1200, 1400, 1600, 1800],
  bookcase: [600, 800, 900, 1200],
  shoeCabinet: [600, 800, 1000, 1200],
  vanity: [500, 600, 700, 800, 1000],
};

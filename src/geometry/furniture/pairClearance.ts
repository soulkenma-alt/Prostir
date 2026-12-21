// Свои минимумы расстояний для пар предметов (13.12.2026, согласовано): диван — журнальный столик, кровать — ТВ-тумба / комод,
// кровать сбоку — проход к ней, стол — стена за стулом. Меньше минимума — критично, до «удобно» — жёлтое замечание; прочее — общий проход.
import { catalogEntry } from '../../model/catalog';
import { cabinetOf } from '../../model/cabinet';
import { paramOf } from '../families/core';
import type { FurnitureItem } from '../../model/types';

export interface PairRule {
  min: number;
  comfort: number;
  /** Что за расстояние (в текст замечания). */
  what: string;
}

const fam = (f: FurnitureItem) => paramOf(f)?.family ?? '';
const sym = (f: FurnitureItem) => catalogEntry(f.type)?.symbol ?? '';

export const isSeat = (f: FurnitureItem) => fam(f) === 'sofa' || fam(f) === 'armchair' || /^(sofa|cornerSofa|armchair)/.test(f.type) || sym(f) === 'sofa' || sym(f) === 'armchair';
export const isCoffeeTable = (f: FurnitureItem) =>
  f.type === 'coffeeTable' || f.type === 'table.side' || f.type.startsWith('coffee') || sym(f) === 'coffeeTable' || (fam(f) === 'table' && /coffee|side|nest/i.test(paramOf(f)?.config ?? ''));
export const isBed = (f: FurnitureItem) => fam(f) === 'bed' || fam(f) === 'bunk' || /^(bed|kidsBed)/.test(f.type) || sym(f) === 'bed';
/** Напротив кровати: ТВ-тумба, комод, туалетный столик. */
export const isLowStorage = (f: FurnitureItem) => /^(tvStand|chest|dresser|tv\.)/.test(f.type) || sym(f) === 'tvStand' || sym(f) === 'chest';
export const isDiningTable = (f: FurnitureItem) => {
  if (isCoffeeTable(f) || sym(f) === 'desk') return false;
  return (fam(f) === 'table' && !/desk|coffee|side|sill|wallFold/i.test(paramOf(f)?.config ?? '')) || ['table', 'tableRound'].includes(sym(f));
};
export const isChair = (f: FurnitureItem) => fam(f) === 'chair' || sym(f) === 'chair' || f.type.startsWith('chair') || f.type === 'kids.chair' || f.type === 'pouf';

export const SEAT_TABLE: PairRule = { min: 300, comfort: 400, what: 'до журнального столика' };
export const BED_STORAGE: PairRule = { min: 500, comfort: 700, what: 'между кроватью и тумбой / комодом' };
export const BED_SIDE: PairRule = { min: 500, comfort: 700, what: 'проход у кровати' };
export const TABLE_CHAIR: PairRule = { min: 600, comfort: 800, what: 'за стулом у стола' };

/** Правило для расстояния от фасада a до предмета b (b нет — стена): null — общий проход. */
export function pairRule(a: FurnitureItem, b: FurnitureItem | undefined): PairRule | null {
  if (!b) return null;
  if ((isSeat(a) && isCoffeeTable(b)) || (isCoffeeTable(a) && isSeat(b))) return SEAT_TABLE;
  if ((isBed(a) && isLowStorage(b)) || (isLowStorage(a) && isBed(b))) return BED_STORAGE;
  return null;
}

/** Замечание по правилу пары: null — удобно или вплотную (< 50, приставлен). */
export function pairNote(d: number, r: PairRule): { level: 'critical' | 'note'; soft?: boolean; text: string } | null {
  if (d < 50 || d >= r.comfort - 0.5) return null;
  if (d < r.min - 0.5) return { level: 'critical', text: `${r.what} ${Math.round(d)} мм (меньше ${Math.round(r.min / 10)} см)` };
  return { level: 'note', soft: true, text: `узковато ${r.what}: ${Math.round(d)} мм (удобно от ${Math.round(r.comfort / 10)} см)` };
}

// ── Унитаз и биде (13.12.2026): от оси до стены / предмета сбоку — не меньше 200 (удобно от 400), свободно перед ним — 600.
export const isToilet = (f: FurnitureItem) => fam(f) === 'toilet' && paramOf(f)?.config !== 'urinal' && !paramOf(f)?.v?.urinal;
export const TOILET_AXIS: PairRule = { min: 200, comfort: 400, what: 'от оси унитаза до препятствия сбоку' };
export const TOILET_FRONT: PairRule = { min: 600, comfort: 600, what: 'свободно перед унитазом' };

// ── Гардеробная (13.12.2026): проход между сторонами — 600 минимум, 800 удобно, 900 если есть ящики (только ⚠).
const WARDROBE_TYPES = /^(wardrobe|hallWardrobe|kids\.wardrobe)/;
export const isWalkIn = (f: FurnitureItem) => f.type === 'wardrobe.walkIn';
const hasDrawers = (f: FurnitureItem) => (cabinetOf(f)?.sections ?? []).some((s) => s.front === 'drawers' || (s.drawers?.length ?? 0) > 0 || (s.zones ?? []).some((z) => z.kind === 'drawer'));
/** Правило прохода гардеробной: сторона системы напротив другой стороны или шкафа; null — не гардеробная пара. */
export function aisleRule(a: FurnitureItem, b: FurnitureItem | undefined): PairRule | null {
  if (!b || !isWalkIn(a) || !WARDROBE_TYPES.test(b.type)) return null;
  const drawers = hasDrawers(a) || hasDrawers(b);
  return { min: 600, comfort: drawers ? 900 : 800, what: drawers ? 'проход в гардеробной (с ящиками)' : 'проход в гардеробной' };
}

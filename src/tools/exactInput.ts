import { UNIT_FACTOR } from '../model/units';
import type { LengthUnit } from '../model/types';

export interface ExactInput {
  /** Значения в мм. */
  values: number[];
  /** Угол в градусах (против часовой стрелки от направления «вправо»), если указан. */
  angle: number | null;
}

/**
 * Разбор точного ввода: «3450», «3,45» (в текущих единицах), «3000x4000», «3000 4000», «3450<30».
 */
export function parseExactInput(text: string, unit: LengthUnit): ExactInput | null {
  const [lengthPart, anglePart] = text.split('<');
  const parts = lengthPart
    .trim()
    .split(/[xх×*\s]+/i)
    .filter((s) => s !== '');
  if (parts.length === 0) return null;
  const values: number[] = [];
  for (const p of parts) {
    const n = Number(p.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) return null;
    values.push(n * UNIT_FACTOR[unit]);
  }
  let angle: number | null = null;
  if (anglePart !== undefined && anglePart.trim() !== '') {
    angle = Number(anglePart.trim().replace(',', '.'));
    if (!Number.isFinite(angle)) return null;
  }
  return { values, angle };
}

/** Символы, которые набираются в поле точного ввода. */
export function isExactInputChar(key: string): boolean {
  return /^[0-9.,<xх* -]$/i.test(key);
}

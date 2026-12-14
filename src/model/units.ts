import type { LengthUnit } from './types';

export const UNIT_FACTOR: Record<LengthUnit, number> = { mm: 1, cm: 10, m: 1000 };
export const UNIT_LABEL: Record<LengthUnit, string> = { mm: 'мм', cm: 'см', m: 'м' };
const UNIT_DECIMALS: Record<LengthUnit, number> = { mm: 0, cm: 1, m: 3 };

/** Число в выбранных единицах, без подписи единиц. Десятичный разделитель — запятая. */
export function formatLength(mm: number, unit: LengthUnit): string {
  const value = mm / UNIT_FACTOR[unit];
  const fixed = value.toFixed(UNIT_DECIMALS[unit]);
  const trimmed = fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
  return trimmed.replace('.', ',');
}

export function formatLengthWithUnit(mm: number, unit: LengthUnit): string {
  return `${formatLength(mm, unit)}\u00a0${UNIT_LABEL[unit]}`; // неразрывный: «17320 / мм» не рвётся
}

/** Площадь из мм² в «12,35 м²». */
export function formatArea(mm2: number): string {
  return `${(mm2 / 1e6).toFixed(2).replace('.', ',')}\u00a0м²`; // неразрывный: «10,80 / м²» не рвётся
}

/** Разбор числа, введённого пользователем в выбранных единицах. Возвращает мм или null. */
export function parseLength(text: string, unit: LengthUnit): number | null {
  const s = text.trim().replace(',', '.').replace(/\s+/g, '');
  if (s === '' || !/^-?\d*\.?\d+$|^-?\d+\.$/.test(s)) return null;
  const v = Number(s);
  if (!Number.isFinite(v)) return null;
  return v * UNIT_FACTOR[unit];
}

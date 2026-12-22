// Варианты раскроя столешницы по плитам (14.12.2026, по скриншотам пользователя: Г-образная у короба — 2–3 варианта, а не 4 полосы).
import { describe, expect, it } from 'vitest';
import { slabChoices } from './countertopSlabs';
import { makeCountertop } from './countertop';
import { DEFAULT_SLAB } from '../../model/estimateSettings';

// плиты как у пользователя: 2040×640 и 3050×640
const SPEC = { ...DEFAULT_SLAB, sizes: [{ length: 2040, width: 640 }, { length: 3050, width: 640 }] };

// Г-образная: верхнее плечо у короба 1170×320 (мойка), левое плечо 1499 (варочная)
const ct = makeCountertop('c', [
  { x: 1170, y: 0 },
  { x: 2070, y: 0 },
  { x: 2070, y: 640 },
  { x: 630, y: 640 },
  { x: 630, y: 1819 },
  { x: 0, y: 1819 },
  { x: 0, y: 320 },
  { x: 1170, y: 320 },
]);

describe('варианты раскроя столешницы', () => {
  it('2–3 варианта; лучший — 2 куска, без узких полос', () => {
    const { list, chosen } = slabChoices(ct, SPEC);
    expect(list.length).toBeGreaterThanOrEqual(2);
    expect(list.length).toBeLessThanOrEqual(3);
    expect(chosen.parts).toHaveLength(2);
    expect(chosen.parts.every((p) => p.width >= 150)).toBe(true);
    expect(chosen.plan.seams).toBe(1);
    // разные варианты — разные куски
    expect(new Set(list.map((v) => v.key)).size).toBe(list.length);
    // три способа с рисунков: левое плечо целиком + верх; верх целиком + левое; три куска
    const shapes = list.map((v) => v.parts.map((p) => Math.round(p.length)).sort((a, b) => a - b).join('+'));
    expect(shapes).toEqual(expect.arrayContaining(['1440+1499', '1179+2070']));
  });
  it('выбранный вариант и свой шов сохраняются', () => {
    const { list } = slabChoices(ct, SPEC);
    const other = list[1];
    const { chosen } = slabChoices({ ...ct, slabPlan: { key: other.key } }, SPEC);
    expect(chosen.key).toBe(other.key);
  });
  it('прямая 5000: шов можно передвинуть (не ближе 100 мм к краю, куски не длиннее плиты)', () => {
    const line = makeCountertop('l', [
      { x: 0, y: 0 },
      { x: 5000, y: 0 },
      { x: 5000, y: 600 },
      { x: 0, y: 600 },
    ]);
    const a = slabChoices(line, DEFAULT_SLAB).chosen;
    expect(a.parts[0].seams).toHaveLength(1);
    const b = slabChoices({ ...line, slabPlan: { key: a.key, seams: { '0': [2500] } } }, DEFAULT_SLAB).chosen;
    expect(b.parts[0].seams).toEqual([2500]);
    const bad = slabChoices({ ...line, slabPlan: { key: a.key, seams: { '0': [500] } } }, DEFAULT_SLAB).chosen;
    expect(bad.parts[0].seams).not.toEqual([500]);
  });
});

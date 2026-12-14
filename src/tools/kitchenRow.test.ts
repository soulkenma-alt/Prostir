// B6: ряд кухни — какие предметы считаются модулями ряда, а какие препятствиями (чужая мебель того же яруса).
import { describe, expect, it } from 'vitest';
import type { FurnitureItem } from '../model/types';
import { inRow, type RunFrame } from './kitchenTool';

const fr: RunFrame = { corner: { x: 0, y: 0 }, u: { x: 1, y: 0 }, out: { x: 0, y: 1 }, length: 3000 };
const item = (p: Partial<FurnitureItem>): FurnitureItem =>
  ({ id: 'x', type: 'kitchenLower', name: 'Модуль', x: 300, y: 280, rotation: 0, width: 600, depth: 560, height: 850, elevation: 0, tier: 'lower', clearance: 0, ...p }) as FurnitureItem;

describe('B6: модули ряда и препятствия', () => {
  it('модуль у стены, фасадом от неё — в ряду', () => {
    expect(inRow(item({}), fr, 'lower')).toBe(true);
    // пенал другой глубины, тоже вплотную к стене — в ряду
    expect(inRow(item({ type: 'kitchenTall', depth: 600, y: 300, tier: undefined }), fr, 'lower')).toBe(true);
  });
  it('тот же ярус, но не у стены (стол, тумба на пути) — не модуль ряда, значит препятствие', () => {
    expect(inRow(item({ type: 'dresser', y: 900, tier: undefined }), fr, 'lower')).toBe(false);
  });
  it('тот же ярус вдоль другой стены и другой ярус — не модули ряда', () => {
    expect(inRow(item({ rotation: 90 }), fr, 'lower')).toBe(false);
    expect(inRow(item({ tier: 'upper', elevation: 1400 }), fr, 'lower')).toBe(false);
  });
});

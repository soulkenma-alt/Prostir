import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { createVariant } from '../../model/factory';
import { addFurniture, furnitureFromCatalog } from '../../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import type { FurnitureItem, Variant } from '../../model/types';
import { checkPlan } from '../furniture/clearance';
import { frontConflicts } from './frontConflicts';
import { computeWallGeometry } from '../walls/joints';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const room = (): Variant => addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, bearing);
const put = (type: string, x: number, y: number, rot = 0, extra: Partial<FurnitureItem> = {}) => ({ ...furnitureFromCatalog(catalogEntry(type)!, { x, y }, rot), ...extra });

describe('сценарий З: фасады, которые нельзя открыть одновременно', () => {
  it('посудомойка у угла и ящики на соседней стене — предупреждение (не критично)', () => {
    const dish = put('dishwasher', 900, 300); // вдоль верхней стены, фасадом вниз
    const drawers = put('kitchen-drawers', 300, 900, 270); // вдоль левой стены, фасадом вправо, прямо у угла
    const w = frontConflicts(addFurniture(room(), [dish, drawers]));
    const both = w.find((x) => x.key.startsWith('both-'));
    expect(both?.message).toContain('Нельзя открыть одновременно');
    expect(both?.message).toContain('дверь посудомойки');
    expect(both?.level).toBe('note');
    expect(both?.soft).toBeUndefined();
  });

  it('если посудомойку отодвинуть от угла — конфликта нет; впритык — рекомендация', () => {
    const drawers = put('kitchen-drawers', 300, 900, 270);
    const far = put('dishwasher', 1900, 300);
    expect(frontConflicts(addFurniture(room(), [far, drawers]))).toEqual([]);
    // дверь посудомойки кончается на 600 + 720 = 1320; ящики начинаются у x = 600 — отодвигаем ящики вниз так, чтобы зазор был 30 мм
    const below = put('kitchen-drawers', 300, 1320 + 30 + 300, 270);
    const w = frontConflicts(addFurniture(room(), [put('dishwasher', 900, 300), below]));
    expect(w.length).toBe(1);
    expect(w[0].soft).toBe(true);
    expect(w[0].message).toContain('впритык');
  });

  it('соседние шкафы одного ряда друг другу не мешают', () => {
    const a = put('kitchen-cabinet', 900, 300);
    const b = put('kitchen-cabinet', 1500, 300);
    const c = put('kitchen-drawers', 2100, 300);
    expect(frontConflicts(addFurniture(room(), [a, b, c]))).toEqual([]);
  });

  it('ящик, упёршийся в стену почти сразу, — критично; задевающий в конце хода — замечание', () => {
    // шкаф с ящиками фасадом к правой стене: до стены 150 мм — ящик не выдвинуть и наполовину
    const close = put('kitchen-drawers', 3550, 1500, 270);
    const rule = { comfort: 700, min: 700 };
    const ws = (v: Variant) => checkPlan(v, computeWallGeometry(v), rule).filter((x) => x.key.startsWith('zone-'));
    const w1 = ws(addFurniture(room(), [close]));
    // фасадом в стену (поворот 270 — фасад к +x): до стены 4000 − 3550 − 300 = 150 мм
    expect(w1.length).toBeGreaterThan(0);
    expect(w1.every((x) => x.level === 'critical')).toBe(true);
    expect(w1[0].message).toContain('меньше чем наполовину');
    // до стены 400 мм — ящик выходит больше чем наполовину, но не до конца
    const mid = put('kitchen-drawers', 3300, 1500, 270);
    const w2 = ws(addFurniture(room(), [mid]));
    expect(w2.length).toBeGreaterThan(0);
    expect(w2.every((x) => x.level === 'note')).toBe(true);
  });
});

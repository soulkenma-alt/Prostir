import { describe, expect, it } from 'vitest';
import { makePoint } from '../model/eng';
import { createVariant } from '../model/factory';
import { addFurniture } from '../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import type { FurnitureItem, Variant } from '../model/types';
import { clipFrom, pasteInto } from './clipboard';

const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 };
const room = (): Variant => addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2000 }).map((point) => ({ point })), true, partition);
const chair: FurnitureItem = { id: 'c', type: 'chair', name: 'Стул', x: 1000, y: 1000, rotation: 0, width: 450, depth: 500, height: 900, elevation: 0, clearance: 0 };

describe('копировать / вставить', () => {
  it('мебель: новая копия со сдвигом, оригинал на месте', () => {
    const v = addFurniture(room(), [chair]);
    const c = clipFrom(v, { kind: 'furniture', ids: ['c'] })!;
    expect(c.center).toEqual({ x: 1000, y: 1000 });
    const r = pasteInto(v, c, { x: 300, y: 0 });
    const items = Object.values(r.variant.furniture);
    expect(items).toHaveLength(2);
    expect(r.sel.kind).toBe('furniture');
    const copy = items.find((f) => f.id !== 'c')!;
    expect(copy).toMatchObject({ x: 1300, y: 1000, name: 'Стул' });
  });

  it('в другой вариант (без стен) — вставляется; настенная розетка у стены снова на стене', () => {
    const v = room();
    const p = makePoint('socketDouble', { x: 1500, y: 0 }, 0, null, 300, false);
    const withPoint: Variant = { ...v, points: { [p.id]: p } };
    const c = clipFrom(withPoint, { kind: 'points', ids: [p.id] })!;
    const empty = createVariant();
    expect(Object.keys(pasteInto(empty, c, { x: 0, y: 0 }).variant.points)).toHaveLength(1);
    const back = Object.values(pasteInto(v, c, { x: 400, y: 30 }).variant.points)[0];
    expect(back.host).not.toBeNull();
  });

  it('ничего подходящего не выбрано — нечего копировать', () => {
    expect(clipFrom(room(), { kind: 'none' })).toBeNull();
  });
});

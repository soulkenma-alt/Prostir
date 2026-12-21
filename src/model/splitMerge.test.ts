import { describe, expect, it } from 'vitest';
import { furnitureCrossedByWalls } from '../geometry/crossing';
import { getDerived } from '../geometry/derived';
import { roomAt } from '../geometry/walls/rooms';
import { createVariant } from './factory';
import { addPolyline, deleteWalls, rectangleCorners, setRoomName, type WallProps } from './ops';
import { ensureRoomLabels, relabelAfterEdit } from './roomOps';
import type { FurnitureItem, Point, Variant } from './types';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'center', height: 2700 };
const P = (x: number, y: number) => ({ point: { x, y } });

// то же, что делает commitVariant с метками
const commit = (before: Variant, after: Variant) => ensureRoomLabels(relabelAfterEdit(before, after));
const nameAt = (v: Variant, p: Point) => {
  const rooms = getDerived(v).rooms;
  const r = roomAt(rooms, p);
  return Object.values(v.roomLabels).find((l) => roomAt(rooms, l.anchor)?.key === r?.key)?.name;
};

const hall = () => {
  let v = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 6000, y: 3000 }).map((point) => ({ point })), true, bearing);
  // название стоит в левой части — она станет меньшей
  v = setRoomName(v, null, { x: 1000, y: 1500 }, 'Вітальня');
  return ensureRoomLabels(v);
};

describe('разделение и объединение комнат', () => {
  it('перегородка: название и номер у большей части, меньшая — «Кімната»', () => {
    const v0 = hall();
    const order0 = v0.roomOrder;
    const v1 = commit(v0, addPolyline(v0, [P(2000, 0), P(2000, 3000)], false, partition));
    expect(getDerived(v1).rooms).toHaveLength(2);
    expect(nameAt(v1, { x: 4000, y: 1500 })).toBe('Вітальня');
    expect(nameAt(v1, { x: 1000, y: 1500 })).toBe('Кімната');
    // прежняя метка — первая в порядке (номер сохраняется)
    expect(v1.roomOrder?.[0]).toBe(order0?.[0]);
  });

  it('объединение: остаётся название большей комнаты', () => {
    let v = hall();
    v = commit(v, addPolyline(v, [P(2000, 0), P(2000, 3000)], false, partition));
    const small = Object.values(v.roomLabels).find((l) => l.name === 'Кімната')!;
    v = { ...v, roomLabels: { ...v.roomLabels, [small.id]: { ...small, name: 'Комора' } } };
    const wall = Object.values(v.walls).find((w) => v.nodes[w.startNodeId].x === 2000 && v.nodes[w.endNodeId].x === 2000)!;
    const merged = commit(v, deleteWalls(v, [wall.id]));
    expect(getDerived(merged).rooms).toHaveLength(1);
    expect(Object.values(merged.roomLabels).map((l) => l.name)).toEqual(['Вітальня']);
  });

  it('мебель остаётся на месте и оказывается в части, где её центр', () => {
    const v0 = hall();
    const sofa = { id: 's', name: 'Диван', x: 4500, y: 1500, rotation: 0, width: 2000, depth: 900 } as FurnitureItem;
    const v1 = commit(v0, addPolyline({ ...v0, furniture: { s: sofa } }, [P(2000, 0), P(2000, 3000)], false, partition));
    expect(v1.furniture.s.x).toBe(4500);
    expect(nameAt(v1, sofa)).toBe('Вітальня');
  });

  it('перегородка через предмет — предупреждение', () => {
    const sofa = { id: 's', name: 'Диван', x: 2000, y: 1500, rotation: 0, width: 2000, depth: 900 } as FurnitureItem;
    const v0 = { ...hall(), furniture: { s: sofa } };
    const v1 = addPolyline(v0, [P(2000, 0), P(2000, 3000)], false, partition);
    expect(furnitureCrossedByWalls(v0, v1).map((f) => f.name)).toEqual(['Диван']);
    // в стороне от предмета — тихо
    const v2 = addPolyline(v0, [P(4000, 0), P(4000, 3000)], false, partition);
    expect(furnitureCrossedByWalls(v0, v2)).toEqual([]);
  });
});

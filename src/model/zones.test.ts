import { describe, expect, it } from 'vitest';
import { getDerived } from '../geometry/derived';
import { createVariant } from './factory';
import { addPolyline, deleteWalls, rectangleCorners, setRoomName, type WallProps } from './ops';
import { ensureRoomLabels, ensureZoneLabels, relabelAfterEdit, updateZoneLabel } from './roomOps';
import type { Variant } from './types';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const zoneB: WallProps = { thickness: 0, kind: 'virtual', alignment: 'center', height: 2700, zone: true };
const roomB: WallProps = { ...zoneB, zone: undefined };
const P = (x: number, y: number) => ({ point: { x, y } });
const commit = (before: Variant, after: Variant) => ensureZoneLabels(ensureRoomLabels(relabelAfterEdit(before, after)));

const kitchen = () => {
  let v = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 6000, y: 4000 }).map((point) => ({ point })), true, bearing);
  v = setRoomName(v, null, { x: 3000, y: 2000 }, 'Кухня-вітальня');
  return ensureZoneLabels(ensureRoomLabels(v));
};

describe('зоны внутри комнаты', () => {
  it('граница зоны не делит комнату: одна комната, две зоны, сумма площадей зон = площадь комнаты', () => {
    const v0 = kitchen();
    const v = commit(v0, addPolyline(v0, [P(2500, 0), P(2500, 4000)], false, zoneB));
    const rooms = getDerived(v).rooms;
    expect(rooms).toHaveLength(1);
    expect(rooms[0].name).toBe('Кухня-вітальня');
    expect(rooms[0].zones).toHaveLength(2);
    expect(rooms[0].zones.reduce((s, z) => s + z.area, 0)).toBeCloseTo(rooms[0].area, 3);
    expect(rooms[0].zones.map((z) => Math.round(z.area / 1e4) / 100).sort()).toEqual([10, 14]);
    expect(Object.values(v.zoneLabels ?? {}).map((l) => l.name)).toEqual(['Зона', 'Зона']);
  });

  it('обычная граница делит на две комнаты, без зон', () => {
    const v0 = kitchen();
    const v = commit(v0, addPolyline(v0, [P(2500, 0), P(2500, 4000)], false, roomB));
    const rooms = getDerived(v).rooms;
    expect(rooms).toHaveLength(2);
    expect(rooms.every((r) => r.zones.length === 0)).toBe(true);
  });

  it('название зоны сохраняется при переносе границы; границу удалили — метки зон убраны', () => {
    const v0 = kitchen();
    let v = commit(v0, addPolyline(v0, [P(2500, 0), P(2500, 4000)], false, zoneB));
    const left = getDerived(v).rooms[0].zones.find((z) => z.labelPoint.x < 2500)!;
    v = updateZoneLabel(v, left.labelId!, { name: 'Кухонна зона' });
    // граница левее — зона меньше, название то же
    const zw = Object.values(v.walls).find((w) => w.zone)!;
    const moved = { ...v, nodes: { ...v.nodes, [zw.startNodeId]: { ...v.nodes[zw.startNodeId], x: 2000 }, [zw.endNodeId]: { ...v.nodes[zw.endNodeId], x: 2000 } } };
    v = commit(v, moved);
    const z = getDerived(v).rooms[0].zones.find((z) => z.labelPoint.x < 2000)!;
    expect(z.name).toBe('Кухонна зона');
    expect(Math.round(z.area / 1e4) / 100).toBe(8);
    v = commit(v, deleteWalls(v, [zw.id]));
    expect(getDerived(v).rooms[0].zones).toHaveLength(0);
    expect(Object.keys(v.zoneLabels ?? {})).toHaveLength(0);
  });
});

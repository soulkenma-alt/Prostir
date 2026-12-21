// Комната с закреплёнными длинами и свободными косыми углами (замечание 20.12.2026): длина закреплена — место и поворот стены нет.
import { describe, expect, it } from 'vitest';
import { lockedCorners } from '../geometry/walls/corners';
import { solveMoves } from '../geometry/walls/constraints';
import { getDerived } from '../geometry/derived';
import { dist } from '../geometry/vec';
import { createProject, getActiveVariant } from './factory';
import { addPolyline, setWallLengthChecked, type WallProps } from './ops';
import type { Variant } from './types';
import { roomAngleAt, setCornerAngle, setLengthLock, setRoomAngleAt } from './wallConstraints';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 };
// А Б В Г Д Е Ж — как на плане пользователя
const P = [
  { x: 182, y: 0 },
  { x: 3432, y: 0 },
  { x: 3432, y: 4533 },
  { x: 0, y: 4533 },
  { x: 0, y: 1563 },
  { x: -525, y: 1563 },
  { x: -953, y: 1135 },
];
function plan() {
  let v = addPolyline(getActiveVariant(createProject('t')), P.map((point) => ({ point })), true, props);
  const node = (i: number) => Object.values(v.nodes).find((n) => dist(n, P[i]) < 1)!.id;
  const ids = P.map((_, i) => node(i));
  const wall = (i: number) => Object.values(v.walls).find((w) => [w.startNodeId, w.endNodeId].includes(ids[i]) && [w.startNodeId, w.endNodeId].includes(ids[(i + 1) % 7]))!.id;
  const ws = P.map((_, i) => wall(i));
  for (const i of [0, 3, 4, 5, 6]) v = setLengthLock(v, ws[i], true);
  return { v, ids, ws };
}
const len = (v: Variant, id: string) => dist(v.nodes[v.walls[id].startNodeId], v.nodes[v.walls[id].endNodeId]);
const keeps = (a: Variant, b: Variant, ws: string[]) => {
  for (const i of [0, 3, 4, 5, 6]) expect(len(b, ws[i])).toBeCloseTo(len(a, ws[i]), 0);
  expect(getDerived(b).rooms).toHaveLength(1);
};

describe('закреплённые длины при свободных углах', () => {
  for (const L of [4670, 4400])
    for (const anchor of ['start', 'end', 'center'] as const)
      it(`длина свободной стены ${L}, ${anchor}`, () => {
        const { v, ws, ids } = plan();
        const r = setWallLengthChecked(v, ws[1], L, anchor, lockedCorners(v, true));
        expect(r.error).toBeUndefined();
        expect(len(r.variant, ws[1])).toBeCloseTo(L, 0);
        keeps(v, r.variant, ws);
        // прямые углы остались прямыми
        for (const i of [1, 2, 3]) expect(roomAngleAt(r.variant, ws[i], ids[i])!.deg).toBeCloseTo(90, 1);
      });
  it('угол комнаты у косой стены', () => {
    const { v, ws, ids } = plan();
    const r = setRoomAngleAt(v, ws[6], ids[0], 125, lockedCorners(v, true));
    expect(r.error).toBeUndefined();
    expect(roomAngleAt(r.variant, ws[6], ids[0])!.deg).toBeCloseTo(125, 1);
    keeps(v, r.variant, ws);
  });
  it('угол в узле', () => {
    const { v, ws, ids } = plan();
    const r = setCornerAngle(v, ids[6], 95, lockedCorners(v, true));
    expect(r.error).toBeUndefined();
    expect(roomAngleAt(r.variant, ws[6], ids[6])!.deg).toBeCloseTo(95, 1);
    keeps(v, r.variant, ws);
  });
  it('закреплённый вручную угол по-прежнему держит', () => {
    const { v, ws, ids } = plan();
    const w = { ...v, nodes: Object.fromEntries(Object.entries(v.nodes).map(([id, n]) => [id, ids.includes(id) ? { ...n, lock: 'on' as const } : n])) };
    expect(setWallLengthChecked(w, ws[1], 4670, 'start', lockedCorners(w, true)).error).toBeTruthy();
  });
  it('перетаскивание угла Б вверх', () => {
    const { v, ids } = plan();
    const r = solveMoves(v, { [ids[1]]: { x: 3432, y: -60 } }, { locked: lockedCorners(v, true) });
    expect(r.error).toBeUndefined();
  });
});

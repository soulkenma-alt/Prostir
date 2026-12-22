import { describe, expect, it } from 'vitest';
import { createVariant } from '../../model/factory';
import { addPolyline, moveNodes, rectangleCorners, setRunLengthChecked, setWallLength, type WallProps } from '../../model/ops';
import type { Point, Variant } from '../../model/types';
import { solveMoves } from './constraints';
import { getDerived } from '../derived';
import { straightRuns } from './runs';
import { constrainedMoves, corners, lockedCorners, squareCorner, wallShiftMoves } from './corners';

const props: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };

function poly(pts: Point[]): Variant {
  return addPolyline(createVariant(), pts.map((point) => ({ point })), true, props);
}
const rect = (w: number, h: number) => poly(rectangleCorners({ x: 0, y: 0 }, { x: w, y: h }));
const nodeAt = (v: Variant, x: number, y: number) => Object.values(v.nodes).find((n) => Math.abs(n.x - x) < 1e-6 && Math.abs(n.y - y) < 1e-6)!;
const allRight = (v: Variant) => [...corners(v, true).values()].every((c) => c.right);

describe('фиксация углов 90°', () => {
  it('в прямоугольнике закреплены все углы', () => {
    const v = rect(4000, 3000);
    expect(lockedCorners(v, true).size).toBe(4);
    expect(lockedCorners(v, false).size).toBe(0);
  });

  it('перетаскивание угла прямоугольника оставляет его прямоугольником', () => {
    let v = rect(4000, 3000);
    const ne = nodeAt(v, 4000, 0);
    const moves = constrainedMoves(v, { [ne.id]: { x: 4500, y: -400 } }, lockedCorners(v, true));
    v = moveNodes(v, moves);
    expect(allRight(v)).toBe(true);
    expect(nodeAt(v, 4500, -400)).toBeTruthy();
    expect(nodeAt(v, 0, -400)).toBeTruthy();
    expect(nodeAt(v, 4500, 3000)).toBeTruthy();
  });

  it('без фиксации угол перекашивается свободно', () => {
    let v = rect(4000, 3000);
    const ne = nodeAt(v, 4000, 0);
    v = moveNodes(v, constrainedMoves(v, { [ne.id]: { x: 4500, y: -400 } }, new Set()));
    expect(allRight(v)).toBe(false);
  });

  it('новая длина стены не ломает прямые углы', () => {
    let v = rect(4000, 3000);
    const top = Object.values(v.walls).find((w) => v.nodes[w.startNodeId].y === 0 && v.nodes[w.endNodeId].y === 0)!;
    const anchor = v.nodes[top.startNodeId].x === 0 ? 'start' : 'end';
    v = setWallLength(v, top.id, 5000, anchor, lockedCorners(v, true));
    expect(allRight(v)).toBe(true);
    expect(nodeAt(v, 5000, 3000)).toBeTruthy();
  });

  it('перенос стены: закреплённые концы скользят по соседним стенам', () => {
    // трапеция: правая стена наклонная, нижний правый угол не прямой
    let v = poly([
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 5000, y: 3000 },
      { x: 0, y: 3000 },
    ]);
    const top = Object.values(v.walls).find((w) => v.nodes[w.startNodeId].y === 0 && v.nodes[w.endNodeId].y === 0)!;
    const locked = lockedCorners(v, true);
    v = moveNodes(v, wallShiftMoves(v, top.id, { x: 0, y: 600 }, locked));
    // левый верхний угол (прямой) остался прямым — конец сполз по левой стене
    expect(nodeAt(v, 0, 600)).toBeTruthy();
    // правый верхний (не прямой) — конец просто сдвинут
    expect(nodeAt(v, 4000, 600)).toBeTruthy();
  });

  it('«закрепить 90°» выпрямляет кривой угол', () => {
    let v = poly([
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4300, y: 3000 },
      { x: 0, y: 3000 },
    ]);
    const n = nodeAt(v, 4000, 0);
    v = moveNodes(v, squareCorner(v, n.id)!);
    expect(corners(v, true).get(n.id)!.right).toBe(true);
  });
});

describe('перетаскивание угла не крутит комнату', () => {
  const dirs = (v: Variant) => Object.values(v.walls).map((w) => Math.atan2(v.nodes[w.endNodeId].y - v.nodes[w.startNodeId].y, v.nodes[w.endNodeId].x - v.nodes[w.startNodeId].x));

  it('стена из двух частей на одной прямой сдвигается целиком', () => {
    const v = poly([{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 3000 }, { x: 0, y: 3000 }]);
    const ne = nodeAt(v, 6000, 0);
    const r = solveMoves(v, { [ne.id]: { x: 6000, y: 200 } }, { locked: lockedCorners(v, true) });
    expect(r.error).toBeUndefined();
    const nv = moveNodes(v, r.moves);
    dirs(nv).forEach((a, i) => expect(a).toBeCloseTo(dirs(v)[i], 6));
    expect(nodeAt(nv, 3000, 200)).toBeTruthy();
    expect(nodeAt(nv, 0, 200)).toBeTruthy();
  });

  it('стена с 🔒 длиной переносится, а не поворачивается', () => {
    let v = rect(4000, 3000);
    const right = Object.values(v.walls).find((w) => v.nodes[w.startNodeId].x === 4000 && v.nodes[w.endNodeId].x === 4000)!;
    v = { ...v, walls: { ...v.walls, [right.id]: { ...right, lockLength: true } } };
    const ne = nodeAt(v, 4000, 0);
    const r = solveMoves(v, { [ne.id]: { x: 4000, y: -300 } }, { locked: lockedCorners(v, true) });
    expect(r.error).toBeUndefined();
    const nv = moveNodes(v, r.moves);
    dirs(nv).forEach((a, i) => expect(a).toBeCloseTo(dirs(v)[i], 6));
    expect(nodeAt(nv, 4000, 2700)).toBeTruthy();
  });
});

describe('сторона по прямой из нескольких стен', () => {
  it('одна длина по чистовому контуру; ввод длины двигает конец стороны', () => {
    const v = poly([{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 3000 }, { x: 0, y: 3000 }]);
    const top = Object.values(v.walls).find((w) => v.nodes[w.startNodeId].y === 0 && v.nodes[w.endNodeId].y === 0)!;
    const [run] = straightRuns(v, getDerived(v), top.id);
    expect(run.walls).toHaveLength(2);
    const room = getDerived(v).rooms[0];
    const xs = room.contour.map((p) => p.x);
    expect(run.length).toBeCloseTo(Math.max(...xs) - Math.min(...xs), 6);
    const r = setRunLengthChecked(v, run, run.length + 200, 'a', lockedCorners(v, true));
    expect(r.error).toBeUndefined();
    const [run2] = straightRuns(r.variant, getDerived(r.variant), top.id);
    expect(run2.length).toBeCloseTo(run.length + 200, 6);
  });
});

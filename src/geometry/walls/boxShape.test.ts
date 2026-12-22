import { describe, expect, it } from 'vitest';
import type { DuctBox } from '../../model/types';
import { boxArea, boxPolygon } from './boxes';
import { boxAsPoly, boxInsertVertex, boxMoveVertex, boxRemoveVertex, boxSetEdgeLength } from './boxShape';

const L: DuctBox = {
  id: 'b',
  name: 'Короб',
  shape: 'poly',
  x: 0,
  y: 0,
  rotation: 0,
  width: 0,
  depth: 0,
  height: null,
  points: [
    { x: 0, y: 0 },
    { x: 600, y: 0 },
    { x: 600, y: 200 },
    { x: 300, y: 200 },
    { x: 300, y: 500 },
    { x: 0, y: 500 },
  ],
};

describe('короб сложной формы', () => {
  it('вершина двигается, прямые углы сохраняются, форма остаётся Г-образной', () => {
    const r = boxMoveVertex(L, 3, { x: 350, y: 250 }, true);
    if ('error' in r) throw new Error(r.error);
    expect(r.points.length).toBe(6);
    expect(boxArea(r)).toBeCloseTo(600 * 250 + 350 * 250);
  });

  it('длина стороны вводом', () => {
    const r = boxSetEdgeLength(L, 0, 800, true);
    if ('error' in r) throw new Error(r.error);
    const p = r.points;
    expect(Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y)).toBeCloseTo(800);
  });

  it('точки добавляются и удаляются, скос — свободная вершина', () => {
    const a = boxInsertVertex(L, 0, { x: 300, y: 0 });
    expect(a.points.length).toBe(7);
    const b = boxRemoveVertex(a, 1)!;
    expect(b.points.length).toBe(6);
    // треугольник
    const t = boxRemoveVertex(boxRemoveVertex(boxRemoveVertex(L, 2)!, 2)!, 2)!;
    expect(t.points.length).toBe(3);
    expect(boxRemoveVertex(t, 0)).toBeNull();
  });

  it('прямоугольный превращается в многоугольник с теми же углами', () => {
    const rect: DuctBox = { ...L, shape: 'rect', x: 100, y: 100, width: 400, depth: 300, points: [] };
    const p = boxAsPoly(rect);
    expect(p.shape).toBe('poly');
    expect(boxArea(p)).toBeCloseTo(120000);
    expect(boxPolygon(p).length).toBe(4);
  });
});

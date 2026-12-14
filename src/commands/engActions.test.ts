import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../model/factory';
import { addRoute } from '../model/eng';
import type { EngRoute } from '../model/types';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { deleteRouteSegment, reverseRoute, setRouteVertex } from './engActions';

const v = () => getActiveVariant(useEditor.getState().project);
const route = (p: Partial<EngRoute> = {}): EngRoute => ({
  id: 'r1',
  system: 'power',
  points: [
    { x: 0, y: 0 },
    { x: 1000, y: 0 },
    { x: 1000, y: 1000 },
    { x: 0, y: 1000 },
  ],
  attach: [null, null, null, null],
  level: 'ceiling',
  ...p,
} as EngRoute);

describe('правка трассы', () => {
  beforeEach(() => loadProject(createProject()));

  it('развернуть — вершины в обратном порядке', () => {
    commitVariant('t', addRoute(v(), route()));
    reverseRoute('r1');
    expect(v().routes.r1.points[0]).toEqual({ x: 0, y: 1000 });
    expect(v().routes.r1.points[3]).toEqual({ x: 0, y: 0 });
  });

  it('координаты вершины', () => {
    commitVariant('t', addRoute(v(), route()));
    setRouteVertex('r1', 1, { x: 1200, y: 50 });
    expect(v().routes.r1.points[1]).toEqual({ x: 1200, y: 50 });
  });

  it('удалить участок: открытая делится на две, кольцо размыкается', () => {
    commitVariant('t', addRoute(v(), route()));
    deleteRouteSegment('r1', 1);
    const rs = Object.values(v().routes);
    expect(rs.map((r) => r.points.length).sort()).toEqual([2, 2]);

    loadProject(createProject());
    commitVariant('t', addRoute(v(), route({ closed: true })));
    deleteRouteSegment('r1', 3);
    const r = v().routes.r1;
    expect(r.closed).toBeFalsy();
    expect(r.points).toHaveLength(4);
    expect(r.points[0]).toEqual({ x: 0, y: 0 });
  });
});

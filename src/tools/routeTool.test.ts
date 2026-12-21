import { describe, expect, it } from 'vitest';
import { routeLength } from '../geometry/eng/eng';
import { normalizeProject } from '../io/projectFile';
import { createProject, DEFAULT_SETTINGS, getActiveVariant } from '../model/factory';
import type { EngRoute } from '../model/types';
import { loadProject, useEditor } from '../store/editor';
import { RouteTool } from './routeTool';
import type { ToolPointer } from './types';

const at = (x: number, y: number): ToolPointer => ({ world: { x, y }, screen: { x, y }, pointerType: 'mouse', button: 0, shift: false, ctrl: false, alt: false });

function click(t: RouteTool, x: number, y: number) {
  const e = at(x, y);
  t.pointerMove(e);
  t.pointerDown(e);
  t.pointerUp(e);
}

function routes() {
  return Object.values(getActiveVariant(useEditor.getState().project).routes);
}

describe('инструмент «Трасса»', () => {
  it('точки соединяются под любым углом, без сетки и ступенек', () => {
    loadProject(createProject());
    const t = new RouteTool();
    t.activate();
    click(t, 0, 0);
    click(t, 1234, 567);
    click(t, 2001, 1999);
    t.finish();
    const r = routes()[0];
    expect(r.closed).toBeFalsy();
    expect(r.points).toEqual([
      { x: 0, y: 0 },
      { x: 1234, y: 567 },
      { x: 2001, y: 1999 },
    ]);
  });

  it('щелчок рядом с первой точкой замыкает контур без дубля вершины', () => {
    loadProject(createProject());
    const t = new RouteTool();
    t.activate();
    click(t, 0, 0);
    click(t, 3000, 0);
    click(t, 1500, 2000);
    // промах на несколько пикселей — всё равно замыкает
    const tol = 10 / useEditor.getState().view.scale;
    t.pointerMove(at(tol, -tol / 2));
    expect(useEditor.getState().overlay.closeTarget).toEqual({ x: 0, y: 0 });
    click(t, tol, -tol / 2);
    const r = routes()[0];
    expect(r.closed).toBe(true);
    expect(r.zone).toBeFalsy();
    expect(r.points).toHaveLength(3);
    // длина — с замыкающим отрезком
    expect(routeLength(getActiveVariant(useEditor.getState().project), r, DEFAULT_SETTINGS).plan).toBeCloseTo(3000 + 2 * 2500);
  });

  it('у двух точек щелчок в начало не замыкает (нужно минимум 3)', () => {
    loadProject(createProject());
    const t = new RouteTool();
    t.activate();
    click(t, 0, 0);
    click(t, 3000, 0);
    click(t, 0, 0);
    expect(routes()).toHaveLength(0);
    t.finish();
    expect(routes()[0].points).toHaveLength(2);
  });

  it('старые замкнутые трассы открываются как зоны тёплого пола', () => {
    const zone: EngRoute = { id: 'z', system: 'climate', points: [], attach: [], level: 'floor', closed: true };
    const p = normalizeProject({ formatVersion: 5, variants: [{ id: 'v', nodes: {}, walls: {}, routes: { z: zone } }] });
    expect(p.variants[0].routes.z.zone).toBe(true);
  });
});

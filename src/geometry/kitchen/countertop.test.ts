import { describe, expect, it } from 'vitest';
import { createVariant, defaultOpening } from '../../model/factory';
import { addOpening } from '../../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import type { Countertop } from '../../model/types';
import { normalizeProject } from '../../io/projectFile';
import { ctAngle, ctEdge, ctInsertVertex, ctMoveEdge, ctMoveVertex, ctRemoveVertex, ctSetEdgeLength, cutoutPolygon, makeCountertop, orthoUnion } from './countertop';
import { doorDrawing } from '../walls/doors';
import { computeWallGeometry } from '../walls/joints';
import { openingGeom } from '../walls/openings';

/** Г-образная: вдоль верхней стены 3000×600 и вдоль левой 600×2000. */
function lShape(): Countertop {
  return makeCountertop('c', [
    { x: 0, y: 0 },
    { x: 3000, y: 0 },
    { x: 3000, y: 600 },
    { x: 600, y: 600 },
    { x: 600, y: 2000 },
    { x: 0, y: 2000 },
  ]);
}

const ok = (r: { points?: unknown; error?: string }) => {
  if ('error' in r && r.error) throw new Error(r.error);
  return (r as { points: Countertop['points'] }).points;
};

describe('столешница', () => {
  it('удлинение стороны двигает соседнюю сторону, углы 90° сохраняются', () => {
    const c = lShape();
    const pts = ok(ctSetEdgeLength(c, 0, 3400, true));
    const n = { ...c, points: pts };
    expect(ctEdge(n, 0).length).toBeCloseTo(3400);
    expect(ctEdge(n, 2).length).toBeCloseTo(2800);
    for (let i = 0; i < 6; i++) expect(Math.abs(ctAngle(n, i) - 180)).toBeCloseTo(90);
  });

  it('закреплённая сторона не смещается: длину меняет другой конец', () => {
    const c = { ...lShape(), edgeLocks: [{}, { pos: true }, {}, {}, {}, {}] };
    // сторона 2 (x = 3000) закреплена — длина стороны 1 меняется у начала, т.е. двигается сторона 6 (x = 0)
    const pts = ok(ctSetEdgeLength(c, 0, 3400, true));
    expect(pts[1].x).toBeCloseTo(3000);
    expect(pts[0].x).toBeCloseTo(-400);
  });

  it('закреплённую на месте сторону нельзя тянуть, закреплённую длину нельзя менять', () => {
    const c = { ...lShape(), edgeLocks: [{ len: true }, { pos: true }, {}, {}, {}, {}] };
    expect('error' in ctMoveEdge(c, 1, 200, true)).toBe(true);
    expect('error' in ctMoveEdge(c, 5, -200, true)).toBe(true); // меняет длину стороны 1
    expect('error' in ctMoveEdge(c, 4, 300, true)).toBe(false);
  });

  it('вершина: прямоугольник остаётся прямоугольником', () => {
    const c = makeCountertop('r', rectangleCorners({ x: 0, y: 0 }, { x: 2000, y: 600 }));
    const pts = ok(ctMoveVertex(c, 2, { x: 2400, y: 650 }, true));
    const n = { ...c, points: pts };
    for (let i = 0; i < 4; i++) expect(Math.abs(ctAngle(n, i) - 180)).toBeCloseTo(90);
  });

  it('вырез привязан к стороне и едет с ней', () => {
    const c0 = makeCountertop('r', [
      { x: 0, y: 0 },
      { x: 2000, y: 0 },
      { x: 2000, y: 600 },
      { x: 0, y: 600 },
    ]);
    const c = { ...c0, cutouts: [{ id: 'k', kind: 'sink' as const, shape: 'rect' as const, edge: 2, along: 1000, inset: 50, width: 780, depth: 480 }] };
    const poly = cutoutPolygon(c, c.cutouts[0]);
    const ys = poly.map((p) => p.y);
    expect(Math.max(...ys)).toBeCloseTo(550);
    expect(Math.min(...ys)).toBeCloseTo(70);
    const moved = { ...c, points: ok(ctMoveEdge(c, 2, 100, true)) };
    expect(Math.max(...cutoutPolygon(moved, c.cutouts[0]).map((p) => p.y))).toBeCloseTo(650);
  });

  it('точку можно добавить и удалить', () => {
    const c = lShape();
    const a = ctInsertVertex(c, 0, { x: 1000, y: 0 });
    expect(a.points.length).toBe(7);
    expect(a.edgeLocks.length).toBe(7);
    const b = ctRemoveVertex(a, 1)!;
    expect(b.points.length).toBe(6);
  });

  it('объединение модулей — один Г-образный контур', () => {
    const loops = orthoUnion([
      rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 620 }),
      rectangleCorners({ x: 0, y: 0 }, { x: 620, y: 2000 }),
    ]);
    expect(loops.length).toBe(1);
    expect(loops[0].length).toBe(6);
  });

  it('старый файл без столешниц открывается', () => {
    const p = normalizeProject({ formatVersion: 3, variants: [{ id: 'v', nodes: {}, walls: {} }] });
    expect(p.variants[0].countertops).toEqual({});
  });
});

describe('типы дверей', () => {
  const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
  const v0 = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, bearing);
  const top = Object.values(v0.walls).find((w) => v0.nodes[w.startNodeId].y === 0 && v0.nodes[w.endNodeId].y === 0)!;
  const make = (doorType: NonNullable<ReturnType<typeof defaultOpening>['doorType']>) => {
    const r = addOpening(v0, { ...defaultOpening('door'), wallId: top.id, offset: 2000, doorType, width: 1200 });
    const og = openingGeom(computeWallGeometry(r.variant), r.variant.openings[r.id])!;
    return doorDrawing(og, og.parts[0]);
  };
  it('двустворчатая — две дуги, маятниковая — зоны с двух сторон, пенал — без зоны', () => {
    expect(make('double').arcs.length).toBe(2);
    expect(make('pendulum').zones.length).toBe(2);
    expect(make('pocket').zones.length).toBe(0);
    expect(make('sliding').zones.length).toBe(1);
    expect(make('folding').strokes[0].pts.length).toBe(3);
  });
});

// Расстояния розетки и проёма — до видимых углов комнаты (22.12.2026): стена разделена на части, прибор держится за стену соседа.
import { describe, expect, it } from 'vitest';
import { setPointCornerDistance } from '../../commands/engActions';
import { addPoints, makePoint, pointPos } from '../../model/eng';
import { createProject, defaultOpening, getActiveVariant } from '../../model/factory';
import { addOpening } from '../../model/items';
import { addPolyline, rectangleCorners, splitWallAt } from '../../model/ops';
import type { Variant } from '../../model/types';
import { placeOpening } from '../../tools/openingPlace';
import { commitVariant, loadProject, useEditor } from '../../store/editor';
import { getDerived } from '../derived';
import { beyond, buildElevation, elevationTargetFor, roomSequence } from '../elevation';
import { pointTieDims } from '../eng/eng';
import { openingDimSide, openingEdges, openingGeom } from './openings';
import { openingSpan, wallPartAt } from './roomSpan';
import { roomSurfaces } from './surfaces';

const now = () => getActiveVariant(useEditor.getState().project);
const rect = (v: Variant, a: [number, number], b: [number, number], thickness: number) =>
  addPolyline(
    v,
    rectangleCorners({ x: a[0], y: a[1] }, { x: b[0], y: b[1] }).map((point) => ({ point })),
    true,
    { thickness, kind: 'partition', alignment: 'right', height: 2700 },
  );

/** Слева комната 0…4000 × 0…3000, справа, через общую стену 100 мм, — комната 4100…7000 × 500…4500: стены разной длины. */
function setup(split = false): Variant {
  loadProject(createProject());
  let v = rect(rect(now(), [0, 0], [4000, 3000], 100), [4100, 500], [7000, 4500], 100);
  if (split) {
    const w = Object.values(v.walls).find((x) => [x.startNodeId, x.endNodeId].every((n) => Math.abs(v.nodes[n].x - 4000) < 1))!;
    v = splitWallAt(v, w.id, { x: 4000, y: 1200 }).variant;
  }
  commitVariant('t', v);
  return now();
}
/** Стена, чья опорная линия на x и которая проходит через y. */
const wallOn = (v: Variant, x: number, y: number) =>
  Object.values(v.walls).find((w) => {
    const [a, b] = [v.nodes[w.startNodeId], v.nodes[w.endNodeId]];
    return Math.abs(a.x - x) < 1 && Math.abs(b.x - x) < 1 && Math.min(a.y, b.y) < y && Math.max(a.y, b.y) > y;
  })!;
const socket = (v: Variant, wallId: string, x: number, y: number) => {
  const a = v.nodes[v.walls[wallId].startNodeId];
  const base = { ...makePoint('socket', { x, y }, 0, null, 341, false), id: 'P' };
  const side = (['min', 'max'] as const).find((s) => Math.abs(pointPos(v, { ...base, host: { wallId, side: s, offset: 1 } }).x - x) < 1)!;
  return { ...base, host: { wallId, side, offset: Math.abs(y - a.y) } };
};
/** Расстояния до верхнего и нижнего угла (от центра). */
const ends = (v: Variant) => {
  const td = pointTieDims(v, v.points.P)!;
  return td.a.y < td.b.y ? [td.toStart, td.toEnd] : [td.toEnd, td.toStart];
};

describe('от угла комнаты', () => {
  it('розетка в правой комнате на стене левой — углы правой комнаты', () => {
    const v0 = setup();
    // стена левой комнаты, но грань 4100 смотрит в правую комнату (углы на 500 и 4500)
    const v = addPoints(v0, [socket(v0, wallOn(v0, 4000, 1500).id, 4100, 1500)]);
    const [top, low] = ends(v);
    expect(top).toBeCloseTo(1000, 3);
    expect(low).toBeCloseTo(3000, 3);
  });

  it('развёртка открывает ту комнату, куда смотрит розетка, и показывает её', () => {
    const v0 = setup();
    const v = addPoints(v0, [socket(v0, wallOn(v0, 4000, 1500).id, 4100, 1500)]);
    const t = elevationTargetFor(v, { kind: 'points', ids: ['P'] }, null)!;
    expect(t.roomPoint.x).toBeGreaterThan(4100);
    const ev = buildElevation(v, t)!;
    const it = ev.items.find((x) => x.id === 'P')!;
    expect(it).toBeDefined();
    expect([it.x0 + 41, ev.walls[it.wall].length - it.x0 - 41].map(Math.round).sort()).toEqual([1000, 3000]);
  });

  it('стены развёртки идут слева направо, даже если первая — в 2 мм; за краем показанной части — остаток до угла', () => {
    loadProject(createProject());
    // контур с крошечной стенкой: обход начинается с любой стены
    const pts = [
      [2, 0],
      [4000, 0],
      [4000, 3000],
      [0, 3000],
      [0, 2],
      [2, 2],
    ].map(([x, y]) => ({ point: { x, y } }));
    for (let k = 0; k < pts.length; k++) {
      let v = addPolyline(now(), [...pts.slice(k), ...pts.slice(0, k)], true, { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 });
      const w = wallOn(v, 4000, 1500);
      v = splitWallAt(v, w.id, { x: 4000, y: 1000 }).variant;
      const room = getDerived(v).rooms[0];
      const seq = roomSequence(v, room).filter((x) => x.length > 100);
      seq.forEach((x, i) => {
        const n = seq[(i + 1) % seq.length];
        expect(Math.hypot(x.a.x + x.u.x * x.length - n.a.x, x.a.y + x.u.y * x.length - n.a.y)).toBeLessThan(5);
      });
      // правая стена изнутри: сверху (слева для зрителя) 1000, дальше 2000
      const part = seq.find((x) => Math.abs(x.length - 2000) < 5)!;
      expect(beyond({ sequence: roomSequence(v, room) }, part)).toEqual({ left: expect.closeTo(1000, 0), right: 0 });
    }
  });

  it('стороны комнаты: каждая часть разделённой стены — своя', () => {
    const v = setup(true);
    const room = getDerived(v).rooms.find((r) => r.labelPoint.x < 4000)!;
    const right = roomSurfaces(v, room).walls.filter((w) => Math.abs(w.a.x - 4000) < 1 && Math.abs(w.b.x - 4000) < 1);
    expect(right.map((w) => [w.wallId, Math.round(w.length)]).sort()).toEqual(
      [
        [wallOn(v, 4000, 600).id, 1200],
        [wallOn(v, 4000, 2000).id, 1800],
      ].sort(),
    );
  });

  it('стена разделена на части — считается вся сторона; число переносит на другую часть', () => {
    const v0 = setup(true);
    const upper = wallOn(v0, 4000, 600).id;
    const lower = wallOn(v0, 4000, 2000).id;
    expect(upper).not.toBe(lower);
    commitVariant('t', addPoints(v0, [socket(v0, lower, 4000, 2000)]));
    expect(ends(now()).map(Math.round)).toEqual([2000, 1000]);
    const td = pointTieDims(now(), now().points.P)!;
    setPointCornerDistance('P', td.a.y < td.b.y ? 'start' : 'end', 300);
    const p = now().points.P;
    expect(p.host!.wallId).toBe(upper);
    expect(pointPos(now(), p).y).toBeCloseTo(300 + 41, 3);
    expect(pointPos(now(), p).x).toBeCloseTo(4000, 3);
  });

  it('дверь: расстояния до углов комнаты, а встаёт целиком на своей части', () => {
    const v0 = setup(true);
    const lower = wallOn(v0, 4000, 2000).id;
    const off = socket(v0, lower, 4000, 2000).host;
    const r = addOpening(v0, { ...defaultOpening('door'), width: 800, wallId: lower, offset: off.offset, dimSide: off.side });
    const d = getDerived(r.variant);
    const og = openingGeom(d.geom, r.variant.openings[r.id])!;
    const side = openingDimSide(og.opening, d.roomSides.get(lower));
    const e = openingEdges(og, side, openingSpan(d, og, side));
    expect([e.fromStart, e.fromEnd].map(Math.round).sort()).toEqual([1600, 600].sort());
    // край шагом сетки от угла комнаты, но не на соседнюю часть
    const p = placeOpening(v0, { x: 4000, y: 1250 }, { ...defaultOpening('door'), width: 800, dimSide: off.side } as never, { tol: 10, grid: true, step: 100, wallId: lower })!;
    expect(p.f1 - p.f0).toBeCloseTo(3000, 3);
    expect(p.s0).toBeGreaterThanOrEqual(p.w0 - 0.01);
    expect(p.s1).toBeLessThanOrEqual(p.w1 + 0.01);
    expect(p.w1 - p.w0).toBeCloseTo(1800, 3);
    // часть стены под отрезком: своя, соседняя, стык — никакая
    const L = d.geom.walls.get(lower)!.length;
    expect(wallPartAt(v0, lower, 100, 900)?.wallId).toBe(lower);
    const upperFirst = v0.nodes[v0.walls[lower].startNodeId].y < 1300;
    expect(wallPartAt(v0, lower, ...((upperFirst ? [-900, -100] : [L + 100, L + 900]) as [number, number]))?.wallId).toBe(wallOn(v0, 4000, 600).id);
    expect(wallPartAt(v0, lower, ...((upperFirst ? [-100, 700] : [L - 700, L + 100]) as [number, number]))).toBeNull();
  });
});

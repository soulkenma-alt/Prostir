// Место разделения стены (22.12.2026): сдвиг меняет только длины частей; линии соседних стен; проёмы и розетки стоят.
import { describe, expect, it } from 'vitest';
import { addPoints, makePoint, pointPos } from '../../model/eng';
import { createVariant, defaultOpening } from '../../model/factory';
import { addOpening } from '../../model/items';
import { addPolyline, openingCenter, rectangleCorners, setWallLengthChecked, slideJoint, splitWallAt, updateWalls } from '../../model/ops';
import type { Variant } from '../../model/types';
import { getDerived } from '../derived';
import { jointAt, snapAlong, wallStops } from './wallJoint';

const props = { thickness: 100, kind: 'partition' as const, alignment: 'right' as const, height: 2700 };
const rect = (v: Variant, a: [number, number], b: [number, number]) =>
  addPolyline(
    v,
    rectangleCorners({ x: a[0], y: a[1] }, { x: b[0], y: b[1] }).map((point) => ({ point })),
    true,
    props,
  );
/** Комната 4000×3000, правая стена разделена на y = 1000; справа за ней — соседняя комната с углом на y = 1300. */
function setup() {
  let v = rect(rect(createVariant(), [0, 0], [4000, 3000]), [4100, 1300], [7000, 3000]);
  const right = Object.values(v.walls).find((w) => [w.startNodeId, w.endNodeId].every((n) => Math.abs(v.nodes[n].x - 4000) < 1))!;
  const r = splitWallAt(v, right.id, { x: 4000, y: 1000 });
  v = r.variant;
  const j = jointAt(v, r.nodeId!)!;
  // верхняя часть толще, все углы комнат закреплены
  v = updateWalls(v, [j.walls[0].id], { thickness: 300 });
  const locked = new Set(Object.keys(v.nodes).filter((n) => n !== j.nodeId));
  for (const n of locked) v = { ...v, nodes: { ...v.nodes, [n]: { ...v.nodes[n], lock: 'on' } } };
  return { v, node: r.nodeId!, top: j.walls[0].id, low: j.walls[1].id, locked };
}
const area = (v: Variant) =>
  getDerived(v)
    .rooms.map((r) => Math.round(r.area))
    .sort();

describe('место разделения стены', () => {
  it('находится только на прямой из двух частей', () => {
    const { v, node } = setup();
    expect(jointAt(v, node)).toMatchObject({ s: 1000, length: 3000 });
    for (const n of Object.keys(v.nodes)) if (n !== node) expect(jointAt(v, n)).toBeNull();
  });

  it('длина части — с любой «точкой на месте»: углы закреплены, а место разделения едет', () => {
    const { v, node, top, low, locked } = setup();
    for (const anchor of ['start', 'end', 'center'] as const) {
      const a = setWallLengthChecked(v, top, 1300, anchor, locked);
      expect(a.error).toBeUndefined();
      expect(a.variant.nodes[node].y).toBeCloseTo(1300, 6);
      expect(area(a.variant)).toEqual(area(v));
      expect(setWallLengthChecked(v, low, 1500, anchor, locked).variant.nodes[node].y).toBeCloseTo(1500, 6);
    }
    expect(setWallLengthChecked(v, top, 3200, 'start', locked).error).toMatch(/обе части вместе 3000/);
  });

  it('линии соседних стен: точно на угол, а не шагом сетки', () => {
    const { v, node } = setup();
    const j = jointAt(v, node)!;
    const stops = wallStops(
      v,
      j.a,
      j.b,
      j.walls.map((w) => w.id),
    );
    expect(stops.map((x) => Math.round(x.s))).toEqual(expect.arrayContaining([1200, 1300]));
    expect(snapAlong(1307, j.length, stops, 20, 10)).toMatchObject({ s: 1300, stop: { s: 1300 } });
    expect(snapAlong(1644, j.length, stops, 20, 10).s).toBe(1640);
  });

  it('проём и розетка остаются на месте и переходят на другую часть; внутрь проёма — нельзя', () => {
    const s = setup();
    // своя стена, а не наложенная стена соседней комнаты
    const y0 = s.v.nodes[s.v.walls[s.low].startNodeId].y;
    const side = getDerived(s.v).roomSides.get(s.low)!.max ? ('max' as const) : ('min' as const);
    let v = addOpening(s.v, { ...defaultOpening('door'), width: 800, wallId: s.low, offset: Math.abs(1800 - y0) }).variant;
    v = addPoints(v, [{ ...makePoint('socket', { x: 0, y: 0 }, 0, { wallId: s.low, side, offset: Math.abs(2600 - y0) }, 300, false), id: 'P' }]);
    const door = Object.values(v.openings)[0];
    const c0 = openingCenter(v, door)!;
    const p0 = pointPos(v, v.points.P);
    expect(slideJoint(v, s.node, 1700).error).toMatch(/проём/);
    for (const y of [1200, 2400, 2800]) {
      const r = slideJoint(v, s.node, y);
      expect(r.error).toBeUndefined();
      const o = r.variant.openings[door.id];
      expect(o.wallId).toBe(y > 1800 ? s.top : s.low);
      expect(openingCenter(r.variant, o)!.y).toBeCloseTo(c0.y, 6);
      expect(pointPos(r.variant, r.variant.points.P)).toMatchObject({ x: p0.x, rotation: p0.rotation });
      expect(pointPos(r.variant, r.variant.points.P).y).toBeCloseTo(p0.y, 6);
    }
  });

  it('закреплённая длина части не меняется', () => {
    const { v, node, low } = setup();
    const x = { ...v, walls: { ...v.walls, [low]: { ...v.walls[low], lockLength: true } } };
    expect(slideJoint(x, node, 1300).error).toMatch(/закреплена/);
  });
});

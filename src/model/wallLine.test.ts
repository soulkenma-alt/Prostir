import { describe, expect, it } from 'vitest';
import { lockedCorners } from '../geometry/walls/corners';
import { getDerived } from '../geometry/derived';
import { dist } from '../geometry/vec';
import { createProject, getActiveVariant } from './factory';
import { addPolyline } from './ops';
import type { Id, Point, Variant } from './types';
import { makeRelation, setLengthLock } from './wallConstraints';
import { alignToLine, defaultLineMove, lineGap } from './wallLine';

// комната пользователя (20.12.2026): стена 2970 — продолжение стены кухни 1605, сторона «1010» не измерена
const K = [
  [-223, -1700],
  [3027, -1700],
  [3027, 2970],
  [0, 2970],
  [0, 0],
  [-525, 0],
  [-1038, -317],
].map(([x, y]) => ({ x, y }));
const R = [
  [398, 248],
  [544, 382],
  [544, 726],
  [281, 726],
  [180, 620],
].map(([x, y]) => ({ x: (x - 916) / 0.145, y: (y - 216) / 0.145 }));

function build() {
  let v = addPolyline(
    getActiveVariant(createProject('t')),
    K.map((point) => ({ point })),
    true,
    { thickness: 460, kind: 'bearing', alignment: 'right', height: 2700 },
  );
  v = addPolyline(
    v,
    R.map((point) => ({ point })),
    true,
    { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 },
  );
  const node = (p: Point) => Object.values(v.nodes).find((n) => dist(n, p) < 2)!.id;
  const wall = (P: Point[], i: number): Id => {
    const ends = [node(P[i]), node(P[(i + 1) % P.length])];
    return Object.values(v.walls).find((w) => ends.includes(w.startNodeId) && ends.includes(w.endNodeId))!.id;
  };
  const k = K.map((_, i) => wall(K, i));
  const r = R.map((_, i) => wall(R, i));
  for (const i of [0, 1, 2, 4]) v = setLengthLock(v, r[i], true);
  return { v, k, r };
}
const length = (v: Variant, id: Id) => dist(v.nodes[v.walls[id].startNodeId], v.nodes[v.walls[id].endNodeId]);
const dx = (v: Variant, id: Id) => Math.abs(v.nodes[v.walls[id].startNodeId].x - v.nodes[v.walls[id].endNodeId].x);
const dy = (v: Variant, id: Id) => Math.abs(v.nodes[v.walls[id].startNodeId].y - v.nodes[v.walls[id].endNodeId].y);

describe('стена — продолжение другой', () => {
  it('параллельно при закреплённых длинах остальных стен: длины те же, ровные стены ровные', () => {
    const { v, k, r } = build();
    const e = makeRelation(v, k[5], r[0], 'parallel', 'start', lockedCorners(v, true));
    expect(e.error).toBeUndefined();
    for (const i of [0, 1, 2, 4]) expect(length(e.variant, r[i])).toBeCloseTo(length(v, r[i]), 1);
    expect(dx(e.variant, r[1])).toBeLessThan(0.1);
    expect(dy(e.variant, r[2])).toBeLessThan(0.1);
  });

  it('вплотную: на одной линии, комната встаёт в нишу у кухни, кухня на месте', () => {
    const { v, k, r } = build();
    const p = makeRelation(v, k[5], r[0], 'parallel', 'start', lockedCorners(v, true)).variant;
    expect(defaultLineMove(p, k[6], r[4])).toBe('room');
    const e = alignToLine(p, k[6], r[4], { face: 'outer', move: 'room', join: true }, lockedCorners(p, true));
    expect(e.error).toBeUndefined();
    expect(lineGap(e.variant, k[6], r[4], 'outer')!).toBeLessThan(0.1);
    expect(getDerived(e.variant).rooms).toHaveLength(2);
    for (const i of [0, 1, 2, 4]) expect(length(e.variant, r[i])).toBeCloseTo(length(v, r[i]), 1);
    for (const id of k) expect(dist(e.variant.nodes[e.variant.walls[id].startNodeId], v.nodes[v.walls[id].startNodeId])).toBeLessThan(0.01);
    // неизмеренная сторона нашлась сама — около метра
    expect(Math.abs(length(e.variant, r[3]) - 1005)).toBeLessThan(15);
  });

  it('внутрь толстой стены комната не встаёт', () => {
    const { v, k, r } = build();
    const e = alignToLine(v, k[6], r[4], { face: 'inner', move: 'room', join: true }, lockedCorners(v, true));
    expect(e.error).toContain('Вплотную не встаёт');
    expect(e.variant).toBe(v);
  });

  it('только стена: встаёт на линию, комната остаётся', () => {
    const base = getActiveVariant(createProject('t'));
    const rect = (x: number, y: number, w: number, h: number) =>
      [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ].map((point) => ({ point }));
    const props = { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 } as const;
    let v = addPolyline(base, rect(0, 0, 3000, 3000), true, props);
    const old = new Set(Object.keys(v.walls));
    v = addPolyline(v, rect(5000, 200, 3000, 2800), true, props);
    const top = (ids: Id[], y: number) => ids.find((id) => Math.abs(v.nodes[v.walls[id].startNodeId].y - y) < 1 && Math.abs(v.nodes[v.walls[id].endNodeId].y - y) < 1)!;
    const a = top([...old], 0);
    const b = top(
      Object.keys(v.walls).filter((id) => !old.has(id)),
      200,
    );
    const e = alignToLine(v, a, b, { face: 'inner', move: 'wall' }, lockedCorners(v, true));
    expect(e.error).toBeUndefined();
    expect(lineGap(e.variant, a, b, 'inner')!).toBeLessThan(0.1);
    expect(getDerived(e.variant).rooms.map((x) => Math.round(x.area / 1e4))).toEqual([900, 900]);
  });
});

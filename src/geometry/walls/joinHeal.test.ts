import { describe, expect, it } from 'vitest';
import { createVariant } from '../../model/factory';
import { addPolyline, HEAL_EPS, rectangleCorners, type WallProps } from '../../model/ops';
import type { Variant } from '../../model/types';
import { getDerived } from '../derived';
import { snapPoint } from '../snap';

const bearingIn: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'center', height: 2700 };
const ref = (x: number, y: number) => ({ point: { x, y } });
const rect = (v: Variant, x1: number, y1: number, x2: number, y2: number) =>
  addPolyline(v, rectangleCorners({ x: x1, y: y1 }, { x: x2, y: y2 }).map((point) => ({ point })), true, bearingIn);
const areas = (v: Variant) => getDerived(v).rooms.map((r) => Math.round(r.area / 1e4) / 100).sort((a, b) => a - b);
const opt = { grid: true, gridStep: 100, angle: true, objects: true, tolerance: 50 };

// Комната 4050 × 3000 — правая стена не на сетке; стены рисуются по внутренней грани, толщина 200 наружу.
const room = () => rect(createVariant(), 0, 0, 4050, 3000);
const outerFaceX = () => {
  const v = room();
  const xs = [...getDerived(v).geom.walls.values()].flatMap((g) => g.polygon.map((p) => p.x));
  return Math.max(...xs);
};

describe('стыки: конец стены попадает на стену', () => {
  it('угловая привязка упирается в стену не на сетке (а не обрывается по сетке рядом)', () => {
    const v = room();
    const r = snapPoint({ x: 4030, y: 1000 }, v, { ...opt, anchor: { x: 0, y: 1000 } });
    expect(r.kind).toBe('wall');
    expect(r.wallId).toBeTruthy();
    expect(r.point.x).toBeCloseTo(4050, 6);
    expect(r.point.y).toBeCloseTo(1000, 6);
  });

  it('луч изнутри комнаты, курсор у наружной грани — конец на опорной линии (стена не проходит насквозь)', () => {
    const v = room();
    const face = outerFaceX();
    const r = snapPoint({ x: face - 30, y: 2000 }, v, { ...opt, anchor: { x: 2000, y: 2000 } });
    expect(r.wallId).toBeTruthy();
    expect(r.point.x).toBeCloseTo(4050, 6);
  });

  it('луч снаружи (соседняя комната) — конец на наружной грани', () => {
    const v = room();
    const face = outerFaceX();
    const r = snapPoint({ x: 4080, y: 1000 }, v, { ...opt, anchor: { x: 6000, y: 1000 } });
    expect(r.point.x).toBeCloseTo(face, 6);
  });

  it('клик в толщину стены у внутренней грани — на опорную линию стены', () => {
    const v = room();
    const r = snapPoint({ x: 4110, y: 1234 }, v, { ...opt, tolerance: 20 });
    expect(r.kind).toBe('wall');
    expect(r.wallId).toBeTruthy();
    expect(r.point.x).toBeCloseTo(4050, 6);
  });

  it('клик в толщину у наружной грани — на наружную грань (там начинается соседняя комната)', () => {
    const v = room();
    const face = outerFaceX();
    const r = snapPoint({ x: face - 20, y: 1234 }, v, { ...opt, tolerance: 10 });
    expect(r.kind).toBe('wall');
    expect(r.wallId).toBeUndefined();
    expect(r.point.x).toBeCloseTo(face, 6);
  });

  it('перегородка, доведённая до стены привязкой, делит комнату на две', () => {
    let v = room();
    const a = snapPoint({ x: 2000, y: 20 }, v, { ...opt, angle: false });
    const b = snapPoint({ x: 2000, y: 2970 }, v, { ...opt, anchor: a.point });
    v = addPolyline(v, [{ point: a.point }, { point: b.point }], false, partition);
    expect(areas(v)).toHaveLength(2);
  });
});

describe('замыкание контура и микрозазоры', () => {
  it('конец стены в 3 мм от стены соединяется с ней (зазор залечен)', () => {
    let v = room();
    v = addPolyline(v, [ref(2000, 0), ref(2000, 3000 - (HEAL_EPS - 2))], false, partition);
    expect(areas(v)).toHaveLength(2);
  });

  it('ломаная, вернувшаяся в 3 мм от начала, замыкается в комнату', () => {
    const v = addPolyline(createVariant(), [ref(0, 0), ref(3000, 0), ref(3000, 3000), ref(0, 3000), ref(2, 3)], false, bearingIn);
    expect(areas(v)).toEqual([9]);
    // без лишнего узла в углу
    expect(Object.keys(v.nodes)).toHaveLength(4);
  });

  it('далёкие концы не склеиваются', () => {
    const v = addPolyline(createVariant(), [ref(0, 0), ref(3000, 0), ref(3000, 3000), ref(0, 3000), ref(0, 40)], false, bearingIn);
    expect(areas(v)).toEqual([]);
  });
});

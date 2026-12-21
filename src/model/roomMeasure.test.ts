import { describe, expect, it } from 'vitest';
import { getDerived } from '../geometry/derived';
import { allDiagonals, anchorsChained, cornerAngles, MEASURE_TOL, solveMeasures, suggestDiagonals, type Measure } from '../geometry/walls/measureSolve';
import { dist } from '../geometry/vec';
import { createProject, getActiveVariant } from './factory';
import { addPolyline, rectangleCorners, type WallProps } from './ops';
import { ensureRoomLabels } from './roomOps';
import { reshapeRoom, roomCorners, sharedSides } from './roomMeasure';
import type { Point, Variant } from './types';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const P = (x: number, y: number): Point => ({ x, y });
const rect = [P(0, 0), P(4000, 0), P(4000, 3000), P(0, 3000)];
const L = [P(0, 0), P(5000, 0), P(5000, 2000), P(3000, 2000), P(3000, 4000), P(0, 4000)];
const real = [P(0, 0), P(4030, 0), P(3990, 3050), P(-25, 2980)];
const measured = (poly: Point[], diag: [number, number][]): Measure[] =>
  [...poly.map((_, i): [number, number] => [i, (i + 1) % poly.length]), ...diag].map(([i, j]) => ({ i, j, mm: dist(poly[i], poly[j]) }));
const room = (v: Variant, i = 0) => getDerived(v).rooms[i];
const draw = (v: Variant, pts: Point[], w = bearing) => ensureRoomLabels(addPolyline(v, pts.map((point) => ({ point })), true, w));

describe('форма по сторонам и диагоналям', () => {
  it('диагоналей нужно N − 3, в Г-образной — только внутри комнаты', () => {
    expect(suggestDiagonals(rect).need).toHaveLength(1);
    expect(suggestDiagonals(rect).check).toHaveLength(1);
    expect(suggestDiagonals(L).need).toHaveLength(3);
    const all = allDiagonals(L).map(([i, j]) => `${i}${j}`);
    expect(all).not.toContain('24');
    expect(all).toContain('03');
  });
  it('4 стороны и диагональ дают точную форму, вторая сходится сама', () => {
    const r = solveMeasures(rect, measured(real, [[0, 2]]), [0]);
    expect(r.missing).toBe(0);
    expect(r.gap).toBe(0);
    expect(dist(r.points[1], r.points[3])).toBeCloseTo(dist(real[1], real[3]), 0);
    expect(r.points[0]).toEqual({ x: expect.closeTo(0, 2), y: expect.closeTo(0, 2) });
    expect(r.points[1].y).toBeCloseTo(0, 2);
  });
  it('Г-образная комната — по трём диагоналям', () => {
    const t = L.map((p, i) => P(p.x + [0, 20, -10, 15, 5, -20][i], p.y + [0, 0, 25, -10, 30, 12][i]));
    const r = solveMeasures(L, measured(t, suggestDiagonals(L).need), [0]);
    expect(r.missing).toBe(0);
    t.forEach((p, i) => expect(dist(p, r.points[i])).toBeLessThan(0.5));
  });
  it('одних сторон мало — не хватает одного размера', () => {
    expect(solveMeasures(rect, measured(real, []), [0]).missing).toBe(1);
  });
  it('без закреплённых стен форма та же', () => {
    const r = solveMeasures(rect, measured(real, [[0, 2]]), []);
    expect(r.missing).toBe(0);
    expect(dist(r.points[1], r.points[3])).toBeCloseTo(dist(real[1], real[3]), 0);
  });
  it('расхождение в пределах допуска распределяется, больше — называется вероятный размер', () => {
    const ms = measured(real, [[0, 2], [1, 3]]);
    const small = solveMeasures(rect, ms.map((m, k) => (k === 5 ? { ...m, mm: m.mm + 3 } : m)), [0]);
    expect(small.gap).toBeGreaterThan(0);
    expect(small.gap).toBeLessThanOrEqual(MEASURE_TOL);
    const big = solveMeasures(rect, ms.map((m, k) => (k === 5 ? { ...m, mm: m.mm + 60 } : m)), [0]);
    expect(big.gap).toBeGreaterThan(MEASURE_TOL);
    const s = big.suspects.find((x) => x.index === 5)!;
    expect(s.expected).toBeCloseTo(ms[5].mm, 0);
  });
  it('закрепить можно только стены подряд; две закреплённые держат угол между ними', () => {
    expect(anchorsChained(4, [0, 1])).toBe(true);
    expect(anchorsChained(4, [3, 0])).toBe(true);
    expect(anchorsChained(4, [0, 2])).toBe(false);
    const r = solveMeasures(rect, [{ i: 0, j: 1, mm: 4100 }, { i: 1, j: 2, mm: 3100 }, { i: 2, j: 3, mm: 4080 }, { i: 3, j: 0, mm: 3090 }], [0, 1]);
    expect(r.missing).toBe(0);
    expect(dist(r.points[1], rect[1])).toBeLessThan(0.01);
    expect(cornerAngles(r.points)[1]).toBeCloseTo(90, 2);
    expect(r.points[0].x).toBeCloseTo(-100, 1);
  });
});

describe('обмер на плане', () => {
  const v0 = () => draw(getActiveVariant(createProject()), rectangleCorners(P(0, 0), P(4000, 3000)));
  it('комната получает измеренные размеры, углы закрепляются', () => {
    const v = v0();
    const c = roomCorners(room(v));
    const ms: Measure[] = [[0, 1, 4030], [1, 2, 3050], [2, 3, 4010], [3, 0, 2990], [0, 2, 5070]].map(([i, j, mm]) => ({ i, j, mm: Math.abs(dist(c[i], c[j]) - mm) < 500 ? mm : dist(c[i], c[j]) }));
    const s = solveMeasures(c, ms, [0]);
    const r = reshapeRoom(v, room(v), s.points);
    expect(r.error).toBeUndefined();
    const c2 = roomCorners(room(r.variant));
    expect(c2).toHaveLength(4);
    for (const p of s.points) expect(Math.min(...c2.map((q) => dist(p, q)))).toBeLessThan(0.5);
    expect(Object.values(r.variant.nodes).every((x) => x.lock === 'on')).toBe(true);
  });
  it('стены по оси: размеры сходятся по чистовым граням', () => {
    const v = draw(getActiveVariant(createProject()), rectangleCorners(P(0, 0), P(4000, 3000)), { ...bearing, alignment: 'center' });
    const c = roomCorners(room(v));
    const t = c.map((p, i) => (i === 2 ? P(p.x + 40, p.y - 25) : p));
    const r = reshapeRoom(v, room(v), t);
    expect(r.error).toBeUndefined();
    const c2 = roomCorners(room(r.variant));
    for (const p of t) expect(Math.min(...c2.map((q) => dist(p, q)))).toBeLessThan(0.5);
  });
  it('общая стена соседей едет парой: обе комнаты остаются, стена не расходится', () => {
    let v = v0();
    v = draw(v, rectangleCorners(P(4200, 0), P(7000, 3000)), bearing);
    expect(getDerived(v).rooms).toHaveLength(2);
    const a = getDerived(v).rooms.find((r) => r.labelPoint.x < 4000)!;
    const b = getDerived(v).rooms.find((r) => r.labelPoint.x > 4000)!;
    const c = roomCorners(a);
    expect(sharedSides(v, a, c).filter(Boolean)).toHaveLength(1);
    const t = c.map((p) => (p.x > 3000 ? P(p.x + (p.y > 1000 ? 60 : 20), p.y) : p));
    const r = reshapeRoom(v, a, t);
    expect(r.error).toBeUndefined();
    const b2 = getDerived(r.variant).rooms.find((x) => x.labelPoint.x > 4200)!;
    expect(b2.area).toBeLessThan(b.area - 50 * 1000);
    expect(getDerived(r.variant).rooms).toHaveLength(2);
  });
});

describe('обмер: почему не сходится (комната с 10 углами, 20.12.2026)', () => {
  const plan = [P(0, 980), P(1875, 980), P(1875, 0), P(5265, 0), P(5265, 2700), P(2270, 2700), P(2270, 2060), P(1710, 2060), P(1710, 2700), P(0, 2700)];
  const real10 = plan.map((p, i) => (i === 4 ? P(p.x - 38, 2710) : i === 5 ? P(2275, 2705) : i === 0 ? P(-10, 985) : p));
  // КЗ и АИ не измерить
  const blocked = new Set(['7-9', '0-8']);
  const ms = (round = 0.001) =>
    measured(real10, allDiagonals(plan).filter(([i, j]) => !blocked.has(`${i}-${j}`))).map((m) => ({ ...m, mm: Math.round(m.mm / round) * round }));
  it('две стены «на месте» с неверным углом между ними — называем угол, а не размеры', () => {
    const r = solveMeasures(plan, ms(), [2, 3]);
    expect(r.gap).toBeGreaterThan(MEASURE_TOL);
    expect(r.anchorClash?.corner).toBe(3);
    expect(r.anchorClash?.plan).toBeCloseTo(90, 1);
    expect(r.anchorClash?.measured).toBeCloseTo(89.2, 1);
    expect(r.anchorClash?.gap).toBeLessThan(0.5);
    expect(solveMeasures(plan, ms(), [2]).gap).toBeLessThan(0.5);
  });
  it('верный угол между закреплёнными — на него не грешим', () => {
    const a = ms();
    const k = a.findIndex((m) => m.i === 1 && m.j === 2);
    const r = solveMeasures(real10, a.map((m, i) => (i === k ? { ...m, mm: m.mm + 70 } : m)), [2, 3]);
    expect(r.anchorClash).toBeUndefined();
    expect(r.together).toBeUndefined();
    expect(r.suspects[0].index).toBe(k);
  });
  it('две ошибки — обе названы вместе с верными значениями', () => {
    const a = ms();
    const [k1, k2] = [a.findIndex((m) => m.i === 1 && m.j === 3), a.findIndex((m) => m.i === 4 && m.j === 6)];
    const r = solveMeasures(plan, a.map((m, i) => (i === k1 ? { ...m, mm: m.mm + 80 } : i === k2 ? { ...m, mm: m.mm - 60 } : m)), [2]);
    expect(r.together).toBe(true);
    expect(r.suspects.map((s) => s.index).sort((x, y) => x - y)).toEqual([k1, k2].sort((x, y) => x - y));
    for (const s of r.suspects) expect(Math.abs(s.expected - a[s.index].mm)).toBeLessThan(2);
  });
  it('округление до сантиметра — каждый размер отличается не больше чем на допуск', () => {
    const r = solveMeasures(plan, ms(10), [2]);
    expect(Math.max(...r.residuals.map(Math.abs))).toBeLessThanOrEqual(MEASURE_TOL);
  });
  it('диагонали, которые не измерить, заменяются — формы хватает', () => {
    const s = suggestDiagonals(plan, blocked);
    expect([...s.need, ...s.check].some(([i, j]) => blocked.has(`${i}-${j}`))).toBe(false);
    expect(solveMeasures(plan, measured(real10, s.need), [2]).missing).toBe(0);
  });
});

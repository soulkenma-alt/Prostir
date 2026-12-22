// Обмер: углы вписываются вручную (22.12.2026).
import { describe, expect, it } from 'vitest';
import { cornerAngles, solveMeasures, type Measure } from './measureSolve';
import { dist } from '../vec';

// санузел пользователя: пять углов
const poly = [
  { x: 1570, y: 0 },
  { x: 2735, y: 720 },
  { x: 2735, y: 3085 },
  { x: 915, y: 3085 },
  { x: 55, y: 2555 },
];
const sides: Measure[] = poly.map((p, i) => ({ i, j: (i + 1) % 5, mm: Math.round(dist(p, poly[(i + 1) % 5])) }));

describe('обмер по углам', () => {
  it('угол вместо диагонали: стороны — как введены, угол — как введён', () => {
    const want = cornerAngles(poly)[0] + 2;
    const r = solveMeasures(poly, sides, [1], [{ i: 0, deg: want }]);
    expect(cornerAngles(r.points)[0]).toBeCloseTo(want, 1);
    expect(r.gap).toBeLessThan(1);
    expect(r.missing).toBe(1);
    // стена «на месте» не сдвинулась
    expect(r.points[1].x).toBeCloseTo(poly[1].x, 0);
  });
  it('пять сторон и два угла задают форму целиком', () => {
    const r = solveMeasures(
      poly,
      sides,
      [1],
      [
        { i: 0, deg: 90 },
        { i: 4, deg: 90 },
      ],
    );
    const a = cornerAngles(r.points);
    expect(r.missing).toBe(0);
    expect(a[0]).toBeCloseTo(90, 1);
    expect(a[4]).toBeCloseTo(90, 1);
    expect(a.reduce((x, y) => x + y, 0)).toBeCloseTo(540, 3);
  });
  it('без сторон: неизмеренные стороны остаются прежней длины', () => {
    const r = solveMeasures(poly, [], [1], [{ i: 0, deg: 90 }]);
    expect(cornerAngles(r.points)[0]).toBeCloseTo(90, 1);
    r.points.forEach((p, i) => expect(Math.abs(dist(p, r.points[(i + 1) % 5]) - sides[i].mm)).toBeLessThan(15));
  });
  it('размеры уже определяют форму — угол их не перебивает', () => {
    const diag: Measure[] = [
      [1, 3],
      [0, 3],
    ].map(([i, j]) => ({ i, j, mm: Math.round(dist(poly[i], poly[j])) }));
    const r = solveMeasures(poly, [...sides, ...diag], [1], [{ i: 0, deg: 95 }]);
    expect(r.gap).toBeLessThan(5);
    expect(Math.abs(cornerAngles(r.points)[0] - 95)).toBeGreaterThan(3);
  });
  it('угол между двумя стенами «на месте» не меняется', () => {
    const r = solveMeasures(poly, sides, [1, 2], [{ i: 2, deg: 95 }]);
    expect(cornerAngles(r.points)[2]).toBeCloseTo(90, 1);
  });
});

// ТЗ60 п. 71: быстрый путь площади пересечения (выпуклые — отсечением) совпадает с общим алгоритмом polygon-clipping.
import polygonClipping, { type Polygon } from 'polygon-clipping';
import { describe, expect, it } from 'vitest';
import { clipConvex, isConvex, overlapArea } from '../kitchen/kitchenPlan';
import { signedArea } from '../polygon';
import type { Point } from '../../model/types';

const ring = (p: Point[]) => [...p.map((q) => [q.x, q.y] as [number, number]), [p[0].x, p[0].y] as [number, number]];
const exact = (a: Point[], b: Point[]) =>
  polygonClipping.intersection([ring(a)] as Polygon, [ring(b)] as Polygon).reduce((s, pg) => s + pg.reduce((q, r) => q + Math.abs(signedArea(r.slice(0, -1).map(([x, y]) => ({ x, y })))), 0), 0);

/** Случайный выпуклый: точки на эллипсе по возрастанию угла (иногда по часовой). */
function convex(seed: number): Point[] {
  let r = seed;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const cx = rnd() * 800, cy = rnd() * 800, rx = 100 + rnd() * 600, ry = 100 + rnd() * 600;
  const n = 3 + Math.floor(rnd() * 20);
  const angs = Array.from({ length: n }, () => rnd() * Math.PI * 2).sort((a, b) => a - b);
  const pts = angs.map((t) => ({ x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) }));
  return rnd() > 0.5 ? pts : pts.reverse();
}

describe('площадь пересечения контуров', () => {
  it('выпуклые: отсечение = polygon-clipping (200 случайных пар, обе ориентации)', () => {
    for (let k = 1; k <= 200; k++) {
      const a = convex(k * 7 + 1);
      const b = convex(k * 13 + 5);
      expect(isConvex(a) && isConvex(b)).toBe(true);
      const want = exact(a, b);
      expect(Math.abs(signedArea(clipConvex(a, b)))).toBeCloseTo(want, 0);
      expect(overlapArea(a, b)).toBeCloseTo(want, 0);
    }
  });

  it('невыпуклый (Г) и далёкие контуры', () => {
    const L = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 400 },
      { x: 400, y: 400 },
      { x: 400, y: 1000 },
      { x: 0, y: 1000 },
    ];
    const sq = [
      { x: 300, y: 300 },
      { x: 700, y: 300 },
      { x: 700, y: 700 },
      { x: 300, y: 700 },
    ];
    expect(isConvex(L)).toBe(false);
    expect(overlapArea(L, sq)).toBeCloseTo(exact(L, sq), 0);
    expect(overlapArea(sq, sq.map((q) => ({ x: q.x + 5000, y: q.y })))).toBe(0);
  });
});

// Стык досок с плиткой у порога (14.12.2026, рисунки пользователя): по центру / по двум швам / по одному шву.
import { describe, expect, it } from 'vitest';
import { doorJoin, doorSeams, type Threshold } from './floorSeams';
import { layoutPolys, type LayoutSpec } from './floorLayout';
import type { Point } from '../../model/types';

// порог — вертикаль x = 3050, проём y 1000…1800; комната с досками — справа (x > 3050)
const th: Threshold = { openingId: 'o', a: { x: 3050, y: 1000 }, b: { x: 3050, y: 1800 }, n: { x: 1, y: 0 }, inside: 'room' };
// плитка 600×600 в коридоре: швы по y = 1100 + k·600 → в проёме σ = 100 и 700 (центр плитки — σ 400, y 1400)
const tiles: LayoutSpec = { L: 600, W: 600, joint: 0, pattern: 'straight', angle: 0, origin: { x: 0, y: 1100 }, offset: 'rest' };
const boards = (angle: number): LayoutSpec => ({ L: 1200, W: 200, joint: 0, pattern: 'straight', angle, origin: { x: 3333, y: 77 }, offset: 'rest' });
const room: Point[][][] = [
  [
    [
      { x: 3050, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 3000 },
      { x: 3050, y: 3000 },
    ],
  ],
];

/** Элементы, касающиеся порога (x = 3050): их края по y. */
function rowAtThreshold(spec: LayoutSpec): [number, number][] {
  return layoutPolys(room, spec)
    .elements.filter((e) => Math.min(...e.poly.map((p) => p.x)) < 3050 + 0.5 && Math.max(...e.poly.map((p) => p.x)) > 3100)
    .map((e) => [Math.min(...e.poly.map((p) => p.y)), Math.max(...e.poly.map((p) => p.y))] as [number, number])
    .map(([a, b]) => [Math.round(a), Math.round(b)] as [number, number])
    .sort((p, q) => p[0] - q[0]);
}
const apply = (spec: LayoutSpec, r: ReturnType<typeof doorJoin>): LayoutSpec => {
  if ('error' in r) throw new Error(r.error);
  return { ...spec, origin: r.origin, angle: r.angle, ...(r.row ? { row0: r.row } : {}) };
};

describe('стык у порога', () => {
  it('швы плитки в проёме', () => {
    expect(doorSeams(tiles, th)).toEqual([100, 700]);
  });
  it('по двум швам: доска в ряду у порога подрезана по обоим швам плитки (y 1100…1700), дальше — целые', () => {
    const s = apply(boards(90), doorJoin(boards(90), tiles, th, 'both', [-1000, 3000]));
    const row = rowAtThreshold(s);
    expect(row).toContainEqual([1100, 1700]);
    expect(row).toContainEqual([1700, 2900]);
    expect(row).toContainEqual([0, 1100]);
  });
  it('по центру: середина доски — на середине плитки (y 1400)', () => {
    const s = apply(boards(90), doorJoin(boards(90), tiles, th, 'center', [-1000, 3000]));
    expect(rowAtThreshold(s)).toContainEqual([800, 2000]);
  });
  it('по одному шву: стык досок на выбранном шве (σ 700 → y 1700)', () => {
    const s = apply(boards(90), doorJoin(boards(90), tiles, th, 'one', [-1000, 3000], 700));
    const row = rowAtThreshold(s);
    expect(row).toContainEqual([500, 1700]);
    expect(row).toContainEqual([1700, 2900]);
  });
  it('доски поперёк порога: по центру — ряд по середине плитки; по шву — граница рядов на шве; «по двум» — нельзя', () => {
    const c = apply(boards(0), doorJoin(boards(0), tiles, th, 'center', [-1000, 3000]));
    expect(rowAtThreshold(c)).toContainEqual([1300, 1500]);
    const o = apply(boards(0), doorJoin(boards(0), tiles, th, 'one', [-1000, 3000], 100));
    expect(rowAtThreshold(o).some(([a]) => a === 1100)).toBe(true);
    expect('error' in doorJoin(boards(0), tiles, th, 'both', [-1000, 3000])).toBe(true);
  });
  it('со смещением ½: следующий ряд сдвинут на ½ доски от стыков ряда у порога', () => {
    const b = { ...boards(90), pattern: 'offset' as const, offset: 0.5 };
    const s = apply(b, doorJoin(b, tiles, th, 'both', [-1000, 3000]));
    const els = layoutPolys(room, s).elements;
    const rowYs = (x0: number, x1: number) =>
      els
        .filter((e) => Math.min(...e.poly.map((p) => p.x)) >= x0 - 0.5 && Math.max(...e.poly.map((p) => p.x)) <= x1 + 0.5)
        .map((e) => Math.round(Math.min(...e.poly.map((p) => p.y))))
        .sort((p, q) => p - q);
    // ряд у порога: стыки 1100, 1700, 2900 (большая часть ряда — за 1700); следующий ряд (x 3250…3450): от 1700 на ½ доски → 1100, 2300
    expect(rowYs(3050, 3250)).toEqual(expect.arrayContaining([1100, 1700]));
    expect(rowYs(3250, 3450)).toEqual(expect.arrayContaining([1100, 2300]));
  });
});

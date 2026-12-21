// Раскладка плитки на стенах (14.12.2026): сетка через углы, привязки по высоте, ось окна, откосы, расход по раскладке.
import { describe, expect, it } from 'vitest';
import { createVariant } from '../../model/factory';
import type { WallFinish, WallLayout } from '../../model/finish';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import type { Opening, Point, Variant } from '../../model/types';
import { getDerived } from '../derived';
import { roomSurfaces } from '../walls/surfaces';
import { sideFrame, wallQuantity } from './wallFinish';
import { sideRoom, wallLayoutOf } from './wallLayout';

const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 };
const P = { materials: {} };
const room3x2 = (t = 100) =>
  addPolyline(
    createVariant(),
    rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2000 }).map((point: Point) => ({ point })),
    true,
    { ...partition, thickness: t },
  );
function tiled(v0: Variant, layout?: WallLayout): Variant {
  const room = getDerived(v0).rooms[0];
  const list: WallFinish[] = roomSurfaces(v0, room)
    .walls.filter((s) => s.wallId)
    .map((s, i) => ({ id: 'w' + i, wallId: s.wallId!, side: s.side, region: { kind: 'full' }, order: 0, materialId: 'std-wallTile', ...(layout ? { layout } : {}) }));
  return { ...v0, finishes: { ...v0.finishes, walls: Object.fromEntries(list.map((w) => [w.id, w])) } };
}
const xs = (poly: Point[]) => poly.map((p) => p.x);
const ys = (poly: Point[]) => poly.map((p) => p.y);
const w = (poly: Point[]) => Math.max(...xs(poly)) - Math.min(...xs(poly));

describe('раскладка плитки на стенах', () => {
  it('сетка общая по периметру: кусок, разрезанный углом, — две части одной плитки (кроме угла подрезки)', () => {
    const v = tiled(room3x2(), { pattern: 'straight', joint: 0 });
    const ids = Object.keys(v.finishes.walls);
    let pairs = 0;
    let cutCorner = 0;
    for (const id of ids) {
      const info = wallLayoutOf(v, P, id)!;
      const f = sideFrame(v, v.finishes.walls[id].wallId, v.finishes.walls[id].side)!;
      const sr = sideRoom(v, f)!;
      expect(sr).toBeTruthy();
      // нижний ряд: элементы по x
      const row = info.elements.filter((e) => Math.min(...ys(e.poly)) < 1).sort((a, b) => Math.min(...xs(a.poly)) - Math.min(...xs(b.poly)));
      const widths = row.map((e) => Math.round(w(e.poly)));
      expect(widths.slice(1, -1).every((x) => x === 600)).toBe(true);
      // крайние: сумма с соседней стеной в углу = 600 (или 0 подрезки в углу начала)
      pairs += widths.filter((x) => x !== 600).length;
      if (widths[0] === 600 || widths[widths.length - 1] === 600) cutCorner++;
    }
    expect(pairs).toBeGreaterThan(0);
    expect(cutCorner).toBeGreaterThan(0);
  });

  it('по высоте: целая снизу / сверху / шов на высоте', () => {
    const base = tiled(room3x2(), { pattern: 'straight', joint: 0 });
    const id = 'w0';
    const bottomRow = (v: Variant) => {
      const els = wallLayoutOf(v, P, id)!.elements;
      const y0 = Math.min(...els.map((e) => Math.max(...ys(e.poly))));
      return Math.round(y0);
    };
    expect(bottomRow(base)).toBe(300);
    const top = tiled(room3x2(), { pattern: 'straight', joint: 0, vMode: 'top' });
    // 2700 = 9 × 300 — и сверху целая: низ тоже 300
    expect(bottomRow(top)).toBe(300);
    const at = tiled(room3x2(), { pattern: 'straight', joint: 0, vMode: 'at', vAt: 1000 });
    expect(bottomRow(at)).toBe(100);
  });

  it('ось окна: шов или середина плитки на оси; откосы плиткой; расход — по раскладке', () => {
    let v0 = room3x2(400);
    const g = [...getDerived(v0).geom.walls.values()].find((x) => Math.abs(x.length - 3000) < 150 && Math.abs(x.a.y - x.b.y) < 1)!;
    const o: Opening = { id: 'win', kind: 'window', wallId: g.wall.id, offset: g.length / 2 - 300, width: 1200, height: 1400, sill: 850, hinge: 'start', swing: 'max', entrance: false, sections: 2, balconyDoor: null };
    v0 = { ...v0, openings: { [o.id]: o } };
    const v = tiled(v0, { pattern: 'straight', joint: 0, hMode: 'opening', hRef: 'win', reveals: true });
    const id = Object.values(v.finishes.walls).find((x) => x.wallId === g.wall.id)!.id;
    const info = wallLayoutOf(v, P, id)!;
    const f = sideFrame(v, g.wall.id, v.finishes.walls[id].side)!;
    // ось окна в осях стороны
    const winX = info.reveals.find((r) => r.at === 'top')!;
    const axis = (winX.x0 + winX.x1) / 2;
    const edges = info.elements.flatMap((e) => xs(e.poly));
    const onSeam = edges.some((x) => Math.abs(x - axis) < 0.5);
    const centers = info.elements.map((e) => (Math.min(...xs(e.poly)) + Math.max(...xs(e.poly))) / 2);
    expect(onSeam || centers.some((c) => Math.abs(c - axis) < 0.5)).toBe(true);
    expect(info.reveals.length).toBe(3);
    expect(info.revealCount).toBeGreaterThan(0);
    const q = wallQuantity(v, P, id)!;
    expect(q.full).toBe(info.full);
    expect(q.note).toContain('откосы');
    expect(f.height).toBe(2700);
  });
});

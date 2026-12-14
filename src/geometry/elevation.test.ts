// Развёртка стены (ТЗ п. 61): направление взгляда, порядок стен, что попадает на стену и куда.
import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../model/catalog';
import { addPoints, makePoint } from '../model/eng';
import { createProject, defaultOpening, getActiveVariant } from '../model/factory';
import { addFurniture, addOpening, furnitureFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners } from '../model/ops';
import type { Variant } from '../model/types';
import type { ElevationTarget } from '../store/editor';
import { getDerived } from './derived';
import { buildElevation, elevationTargetFor, roomSequence } from './elevation';

const bearing = { thickness: 200, kind: 'bearing' as const, alignment: 'right' as const, height: 2700 };
const base = (): Variant => addPolyline(getActiveVariant(createProject()), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, bearing);
const room = (v: Variant) => getDerived(v).rooms[0];
/** Внутренние грани комнаты. */
const box = (v: Variant) => {
  const c = room(v).contour;
  return { x0: Math.min(...c.map((p) => p.x)), x1: Math.max(...c.map((p) => p.x)), y0: Math.min(...c.map((p) => p.y)), y1: Math.max(...c.map((p) => p.y)) };
};
/** Стена, у которой внутренняя грань — верхняя сторона комнаты (y = y0). */
const topWall = (v: Variant) => {
  const b = box(v);
  return roomSequence(v, room(v)).find((w) => Math.abs(w.a.y - b.y0) < 1 && Math.abs(w.surface.b.y - b.y0) < 1)!;
};
const target = (v: Variant, wallId: string | null, all = false): ElevationTarget => ({ roomLabel: room(v).labelId, roomPoint: room(v).labelPoint, wallId, side: topWall(v).surface.side, all });

describe('развёртка стены', () => {
  it('четыре стороны; у каждой «вправо» для зрителя внутри; обход — без разрывов', () => {
    const v = base();
    const seq = roomSequence(v, room(v));
    expect(seq).toHaveLength(4);
    const b = box(v);
    const top = topWall(v);
    // смотрим на верхнюю стену (вверх по экрану) — вправо это +x, слева её левый конец x0
    expect(top.u.x).toBeCloseTo(1, 6);
    expect(top.a.x).toBeCloseTo(b.x0, 3);
    expect(top.n.y).toBeCloseTo(1, 6);
    // нижняя стена — вправо это −x
    const bottom = seq.find((w) => Math.abs(w.a.y - b.y1) < 1)!;
    expect(bottom.u.x).toBeCloseTo(-1, 6);
    // следующий участок начинается там, где кончился предыдущий (по часовой стрелке для зрителя — направо)
    for (let i = 0; i < seq.length; i++) {
      const w = seq[i];
      const end = { x: w.a.x + w.u.x * w.length, y: w.a.y + w.u.y * w.length };
      const next = seq[(i + 1) % seq.length];
      expect(Math.hypot(end.x - next.a.x, end.y - next.a.y)).toBeLessThan(1);
    }
  });

  it('все стены — подряд от выбранной; ширина = периметр', () => {
    const v = base();
    const t = target(v, topWall(v).surface.wallId, true);
    const e = buildElevation(v, t)!;
    expect(e.walls).toHaveLength(4);
    expect(e.walls[0].surface.wallId).toBe(topWall(v).surface.wallId);
    const b = box(v);
    expect(e.width).toBeCloseTo(2 * (b.x1 - b.x0 + b.y1 - b.y0), 0);
    expect(e.walls[1].x0).toBeCloseTo(e.walls[0].length, 3);
  });

  it('окно, шкаф и розетка на своих местах; дальняя мебель не попадает', () => {
    let v = base();
    const b = box(v);
    const top = topWall(v);
    v = addOpening(v, { ...defaultOpening('window'), wallId: top.surface.wallId!, offset: 2000, width: 1200 }).variant;
    const cab = furnitureFromCatalog(catalogEntry('kitchen-cabinet')!, { x: 0, y: 0 }, 0);
    const near = { ...cab, x: b.x0 + 400 + cab.width / 2, y: b.y0 + cab.depth / 2 };
    const far = { ...cab, id: 'far', x: 2000, y: b.y1 - cab.depth / 2 };
    v = addFurniture(v, [near, far]);
    v = addPoints(v, [makePoint('socket', { x: b.x0 + 3000, y: b.y0 }, 0, null, 1100, false)]);
    const e = buildElevation(v, target(v, top.surface.wallId))!;
    const win = e.items.find((i) => i.kind === 'opening')!;
    expect(win.z0).toBe(Object.values(v.openings)[0].sill);
    expect((win.x0 + win.x1) / 2).toBeCloseTo(2000 - (b.x0 - Math.min(...Object.values(v.nodes).map((n) => n.x))), 0);
    const f = e.items.filter((i) => i.kind === 'furniture');
    expect(f).toHaveLength(1);
    expect(f[0].x0).toBeCloseTo(400, 3);
    expect(f[0].x1).toBeCloseTo(400 + cab.width, 3);
    expect(f[0].z1 - f[0].z0).toBe(cab.height);
    expect(f[0].fronts?.length).toBeGreaterThan(0);
    const socket = e.items.find((i) => i.kind === 'point')!;
    expect((socket.x0 + socket.x1) / 2).toBeCloseTo(3000, 3);
    expect((socket.z0 + socket.z1) / 2).toBe(1100);
  });

  it('цель по выбранной стене / по шкафу (спинкой к стене)', () => {
    let v = base();
    const top = topWall(v);
    const t = elevationTargetFor(v, { kind: 'walls', ids: [top.surface.wallId!] }, null)!;
    expect(t.wallId).toBe(top.surface.wallId);
    expect(t.side).toBe(top.surface.side);
    const b = box(v);
    const cab = furnitureFromCatalog(catalogEntry('kitchen-cabinet')!, { x: 0, y: 0 }, 0);
    v = addFurniture(v, [{ ...cab, x: 1500, y: b.y0 + cab.depth / 2 }]);
    const t2 = elevationTargetFor(v, { kind: 'furniture', ids: [cab.id] }, null)!;
    expect(t2.wallId).toBe(top.surface.wallId);
  });
});

// Полотно пола мышью (11.12.2026): сдвиг начальной точки, прилипание к углу, поворот вокруг центра комнаты, единое полотно.
import { beforeEach, describe, expect, it } from 'vitest';
import { floorForRooms } from '../commands/floorActions';
import { getDerived } from '../geometry/derived';
import { floorLayoutOf } from '../geometry/finish/floorLayout';
import { createProject, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { layoutGrip, moveLayout, turnLayout } from './layoutDrag';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const rooms = () => getDerived(v()).rooms.filter((r) => r.labelId);

describe('полотно пола мышью', () => {
  beforeEach(() => {
    loadProject(createProject());
    commitVariant(
      'A',
      addPolyline(
        v(),
        rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
        true,
        bearing,
      ),
    );
    commitVariant(
      'B',
      addPolyline(
        v(),
        rectangleCorners({ x: 0, y: -3200 }, { x: 4000, y: -200 }).map((point) => ({ point })),
        true,
        bearing,
      ),
    );
    floorForRooms(
      rooms().map((r) => ({ labelId: r.labelId! })),
      'std-laminate',
      true,
    );
  });

  it('тянем пол второй комнаты — двигается общее полотно (главное покрытие)', () => {
    const [a, b] = rooms();
    const g = layoutGrip(v(), useEditor.getState().project, b)!;
    expect(g).not.toBeNull();
    const master = Object.values(v().finishes.floors).find((f) => f.target.kind === 'room' && f.target.labelId === a.labelId)!;
    const own = Object.values(v().finishes.floors).find((f) => f.target.kind === 'room' && f.target.labelId === b.labelId)!;
    expect(g.finishId).toBe(own.layout?.canvasId ?? own.id);
    const next = moveLayout(v(), g, { x: 137, y: 51 }, 0);
    const L = next.finishes.floors[g.finishId].layout!;
    expect(L.origin).toEqual({ x: g.origin.x + 137, y: g.origin.y + 51 });
    // у второй комнаты сетка та же — из главного
    const p = useEditor.getState().project;
    expect(floorLayoutOf(next, p, own.id)!.spec.origin).toEqual(floorLayoutOf(next, p, master.id)!.spec.origin);
  });

  it('начальная точка прилипает к углу комнаты', () => {
    const r = rooms()[0];
    const g = layoutGrip(v(), useEditor.getState().project, r)!;
    const corner = r.contour[0];
    const delta = { x: corner.x - g.origin.x + 4, y: corner.y - g.origin.y - 3 };
    expect(moveLayout(v(), g, delta, 10).finishes.floors[g.finishId].layout!.origin).toEqual(corner);
    expect(moveLayout(v(), g, delta, 0).finishes.floors[g.finishId].layout!.origin).not.toEqual(corner);
  });

  it('ручка ⟳: Shift — шаг 15°, угол по модулю 180, начало поворачивается вокруг центра', () => {
    const r = rooms()[0];
    const g = layoutGrip(v(), useEditor.getState().project, r)!;
    const c = g.center;
    const from = { x: c.x + 1000, y: c.y };
    const to = { x: c.x + 1000 * Math.cos(0.6), y: c.y + 1000 * Math.sin(0.6) }; // ≈ 34,4°
    const t = turnLayout(v(), g, from, to, true);
    expect(t.angle).toBe((g.angle + 30) % 180);
    const o = t.variant.finishes.floors[g.finishId].layout!.origin!;
    expect(Math.hypot(o.x - c.x, o.y - c.y)).toBeCloseTo(Math.hypot(g.origin.x - c.x, g.origin.y - c.y), 0);
    // без Shift возле стены (0°) — прилипает к её направлению
    const near = { x: c.x + 1000 * Math.cos(0.03), y: c.y + 1000 * Math.sin(0.03) }; // ≈ 1,7°
    expect(turnLayout(v(), g, from, near, false).angle).toBe(g.angle % 180);
  });
});

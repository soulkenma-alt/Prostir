// Одна отделка на несколько комнат (11.12.2026): пол (слои по материалу, единое полотно), стены, потолок — одной записью.
import { beforeEach, describe, expect, it } from 'vitest';
import { getDerived } from '../geometry/derived';
import { createProject, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { commitVariant, loadProject, undo, useEditor } from '../store/editor';
import { addFloorWithMaterial, floorForRooms } from './floorActions';
import { ceilingForRooms, wallsForRooms } from './wallCeilingActions';
import { defaultOpening } from '../model/factory';
import { addOpening } from '../model/items';
import { doorwayStrips } from '../geometry/finish/doorwayFloor';
import { floorPieces } from '../geometry/finish/floorFinish';
import { gridLayouts } from '../geometry/finish/floorLayout';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const rooms = () => getDerived(v()).rooms.filter((r) => r.labelId);
const floors = () => Object.values(v().finishes.floors);

describe('отделка нескольких комнат', () => {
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
  });

  it('пол: один материал на все отмеченные, единое полотно, одна отмена', () => {
    const before = useEditor.getState().past.length;
    expect(
      floorForRooms(
        rooms().map((r) => ({ labelId: r.labelId! })),
        'std-laminate',
        true,
      ),
    ).toBe(2);
    expect(useEditor.getState().past.length).toBe(before + 1);
    const f = floors();
    expect(f.map((x) => x.materialId)).toEqual(['std-laminate', 'std-laminate']);
    // общая сетка раскладки — от первой комнаты
    expect(f.every((x) => x.layout?.canvasId === f[0].id)).toBe(true);
    // ламинат — стяжка, подложка, покрытие
    expect(f[0].layers.map((l) => l.kind)).toEqual(['screed', 'underlay', 'finish']);
    undo();
    expect(floors()).toHaveLength(0);
  });

  it('единое полотно плитки через дверь: шва и подрезок у порога нет, и при перепаде 2 мм (ванная)', () => {
    const wall = Object.values(v().walls).find((w) => v().nodes[w.startNodeId].y === 0 && v().nodes[w.endNodeId].y === 0)!;
    commitVariant('дверь', addOpening(v(), { ...defaultOpening('door'), wallId: wall.id, offset: 2000 }).variant);
    floorForRooms(
      rooms().map((r) => ({ labelId: r.labelId! })),
      'std-floorTile',
      true,
    );
    const [f0, f1] = floors();
    // начало сетки не на грани стены (иначе там настоящий шов)
    const origin = { x: 137, y: 251 };
    const moved = (f: typeof f0) => ({ ...f, layout: { ...f.layout!, origin } });
    commitVariant('выше', { ...v(), finishes: { ...v().finishes, floors: { [f0.id]: moved(f0), [f1.id]: { ...moved(f1), base: (f1.base ?? 0) + 2 } } } });
    const lv = floorPieces(v()).map((pc) => pc.level);
    expect(Math.abs(lv[0] - lv[1])).toBeCloseTo(2, 3);
    const st = doorwayStrips(v());
    expect(st).toHaveLength(1);
    const g = gridLayouts(v(), useEditor.getState().project);
    expect(g).toHaveLength(1);
    expect(g[0].ids.sort()).toEqual([f0.id, f1.id].sort());
    // на гранях стен в проёме (линии y = 0 и y = −200) нет края ни одного элемента в пределах двери
    const P = st[0].polygon;
    const x0 = Math.min(...P.map((q) => q.x)) + 1;
    const x1 = Math.max(...P.map((q) => q.x)) - 1;
    for (const yy of [Math.min(...P.map((q) => q.y)), Math.max(...P.map((q) => q.y))]) {
      const onFace = g[0].elements.some((e) =>
        e.poly.some((a, i) => {
          const b = e.poly[(i + 1) % e.poly.length];
          return Math.abs(a.y - yy) < 0.5 && Math.abs(b.y - yy) < 0.5 && Math.max(a.x, b.x) > x0 + 50 && Math.min(a.x, b.x) < x1 - 50;
        }),
      );
      expect(onFace).toBe(false);
    }
  });

  it('пол без полотна у материала без раскладки; у комнаты с покрытием — слои под новое покрытие или только материал', () => {
    const [a, b] = rooms();
    addFloorWithMaterial({ kind: 'room', labelId: a.labelId! }, 'std-floorTile', 'bathroom');
    const tile = floors()[0];
    // плитка в ванной — с гидроизоляцией и клеем
    expect(tile.layers.map((l) => l.kind)).toEqual(['screed', 'waterproof', 'adhesive', 'finish']);
    // «Только покрытие» — слои как были
    floorForRooms([{ labelId: a.labelId! }, { labelId: b.labelId! }], 'std-carpet', true, false);
    let after = floors();
    expect(after).toHaveLength(2);
    expect(after.find((x) => x.id === tile.id)!.layers.map((l) => l.kind)).toEqual(['screed', 'waterproof', 'adhesive', 'finish']);
    undo();
    // по умолчанию — слои под ковролин: клей не нужен, гидроизоляция остаётся
    floorForRooms([{ labelId: a.labelId! }, { labelId: b.labelId! }], 'std-carpet', true);
    after = floors();
    expect(after.find((x) => x.id === tile.id)!.layers.map((l) => l.kind)).toEqual(['screed', 'waterproof', 'finish']);
    expect(after.every((x) => x.materialId === 'std-carpet' && !x.layout?.canvasId)).toBe(true);
  });

  it('стены и потолок отмеченных комнат — одним действием, с цветом', () => {
    const before = useEditor.getState().past.length;
    expect(wallsForRooms(rooms(), 'std-paint', '#ff8800')).toBe(8);
    expect(
      ceilingForRooms(
        rooms().map((r) => r.labelId!),
        'std-stretch',
      ),
    ).toBe(2);
    expect(useEditor.getState().past.length).toBe(before + 2);
    expect(Object.values(v().finishes.walls).every((w) => w.materialId === 'std-paint' && w.color === '#ff8800')).toBe(true);
    expect(Object.values(v().finishes.ceilings).map((c) => c.materialId)).toEqual(['std-stretch', 'std-stretch']);
  });
});

// Отделка стен и потолка (п. 53–54): площади сторон за вычетом проёмов, перекрытие областей по порядку, расход (обои, плитка, краска),
// потолок с коробом по периметру, декор; команды «все стены комнаты», «обе стороны».
import { describe, expect, it } from 'vitest';
import { createVariant } from '../../model/factory';
import type { WallFinish } from '../../model/finish';
import { getMaterial, STD_MATERIALS } from '../../model/finishCatalog';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import type { Opening, Point, Variant } from '../../model/types';
import { getDerived } from '../derived';
import { roomSurfaces } from '../walls/surfaces';
import { quantityFor, sideFrame, wallPieces } from './wallFinish';

const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 };
const poly = (v: Variant, pts: Point[]) =>
  addPolyline(
    v,
    pts.map((point) => ({ point })),
    true,
    partition,
  );
const rect = (x0: number, y0: number, x1: number, y1: number) => rectangleCorners({ x: x0, y: y0 }, { x: x1, y: y1 });
const P = { materials: {} };
const mat = (id: string) => getMaterial(P, id)!;

/** Две комнаты 3×2 м, общая стена с дверью 800×2000. */
function twoRooms(): Variant {
  let v = poly(createVariant(), rect(0, 0, 3000, 2000));
  v = poly(v, rect(3100, 0, 6000, 2000));
  const g = [...getDerived(v).geom.walls.values()].find((x) => Math.abs(x.a.x - 3000) < 1 && Math.abs(x.b.x - 3000) < 1)!;
  const o: Opening = {
    id: 'door1',
    kind: 'door',
    wallId: g.wall.id,
    offset: g.length / 2,
    width: 800,
    height: 2000,
    sill: 0,
    hinge: 'start',
    swing: 'max',
    entrance: false,
    sections: 1,
    balconyDoor: null,
  };
  return { ...v, openings: { ...v.openings, [o.id]: o } };
}
const withWalls = (v: Variant, list: WallFinish[]): Variant => ({ ...v, finishes: { ...v.finishes, walls: Object.fromEntries(list.map((w) => [w.id, w])) } });

describe('отделка стен: площади', () => {
  it('все стены комнаты 3×2 м, высота 2700: площадь = периметр × высота − дверь 800×2000', () => {
    const v0 = twoRooms();
    const room = getDerived(v0).rooms.find((r) => Math.min(...r.contour.map((p) => p.x)) < 10)!;
    const list: WallFinish[] = roomSurfaces(v0, room)
      .walls.filter((s) => s.wallId)
      .map((s, i) => ({ id: 'w' + i, wallId: s.wallId!, side: s.side, region: { kind: 'column', from: s.from, to: s.to }, order: 0, materialId: 'std-paint' }));
    const v = withWalls(v0, list);
    const total = [...wallPieces(v).values()].reduce((s, p) => s + p.area, 0);
    expect(total / 1e6).toBeCloseTo((10000 * 2700 - 800 * 2000) / 1e6, 2);
  });

  it('полоса (фартук) поверх всей стороны вырезается из неё; сумма = сторона', () => {
    const v0 = poly(createVariant(), rect(0, 0, 3000, 2000));
    const room = getDerived(v0).rooms[0];
    const s = roomSurfaces(v0, room).walls.find((x) => x.wallId && Math.abs(x.length - 3000) < 1)!;
    const f = sideFrame(v0, s.wallId!, s.side)!;
    const v = withWalls(v0, [
      { id: 'base', wallId: s.wallId!, side: s.side, region: { kind: 'full' }, order: 0, materialId: 'std-paint' },
      { id: 'apron', wallId: s.wallId!, side: s.side, region: { kind: 'band', from: 850, to: 1450 }, order: 1, materialId: 'std-wallTile', apron: true },
    ]);
    const pcs = wallPieces(v);
    const side = (f.to - f.from) * f.height;
    expect(pcs.get('apron')!.area).toBeCloseTo((f.to - f.from) * 600, -2);
    expect(pcs.get('base')!.area + pcs.get('apron')!.area).toBeCloseTo(side, -2);
    // плитка 300×600 без шва на полосе 3000×600: 10 целых, без подрезок, запас 10% → 11 шт. (со швом 2 мм — подрезки)
    const q = quantityFor({ ...mat('std-wallTile'), joint: 0 }, pcs.get('apron')!.polys, pcs.get('apron')!.area);
    expect(q.full).toBe(10);
    expect(q.cuts).toBe(0);
    expect(q.qty).toBeCloseTo(11 * 0.18, 2);
  });

  it('обои 1,06 × 10,05: стена 3000 × 2700 — 3 полосы по 2,75 м, 3 из рулона → 2 рулона с запасом', () => {
    const poly3: Point[][][] = [[rect(0, 0, 3000, 2700)]];
    const q = quantityFor(mat('std-wallpaper'), poly3, 3000 * 2700);
    expect(q.unit).toBe('roll');
    expect(q.qty).toBe(2);
    const paint = quantityFor(mat('std-paint'), poly3, 3000 * 2700);
    expect(paint.qty).toBeCloseTo(8.1 * 1.05, 2);
    expect(STD_MATERIALS.some((m) => m.id === 'std-cornice')).toBe(true);
  });
});

describe('отделка стен и потолка: команды', () => {
  it('все стены комнаты, обе стороны, короб потолка по периметру, карниз', async () => {
    const { loadProject, commitVariant, useEditor } = await import('../../store/editor');
    const { createProject, getActiveVariant } = await import('../../model/factory');
    const { applyToRoomWalls, applyToWall, addFrameZone, addCeilingDecor, setCeiling, roomWallFinishes } = await import('../../commands/wallCeilingActions');
    const { ceilingInfo, ceilingLines, ceilingOfRoom } = await import('./ceiling');
    loadProject(createProject());
    const V = () => getActiveVariant(useEditor.getState().project);
    commitVariant('комната', poly(V(), rect(0, 0, 3000, 2000)));
    const room = getDerived(V()).rooms[0];
    expect(applyToRoomWalls(room, 'std-paint')).toBe(4);
    expect(roomWallFinishes(room).length).toBe(4);
    // повторное назначение заменяет основную отделку, а не добавляет
    applyToRoomWalls(room, 'std-wallpaper');
    expect(Object.values(V().finishes.walls).length).toBe(4);
    expect(Object.values(V().finishes.walls).every((w) => w.materialId === 'std-wallpaper')).toBe(true);
    const w0 = Object.values(V().finishes.walls)[0];
    applyToWall(w0.wallId, ['min', 'max'], 'std-paint');
    expect(Object.values(V().finishes.walls).filter((w) => w.wallId === w0.wallId).length).toBe(2);

    setCeiling(room.labelId!, { materialId: 'std-ceilingPaint' });
    addFrameZone(getDerived(V()).rooms[0], 300, 100);
    addCeilingDecor(room.labelId!, { kind: 'cornice', along: 'perimeter', materialId: 'std-cornice' });
    const c = ceilingOfRoom(V(), room.labelId)!;
    const info = ceilingInfo(V(), c)!;
    expect(info.roomArea).toBeCloseTo(6e6, -2);
    expect(info.main.area).toBeCloseTo(2400 * 1400, -2);
    expect(info.zones[0].area).toBeCloseTo(6e6 - 2400 * 1400, -2);
    expect(info.zones[0].edge).toBeCloseTo(2 * (2400 + 1400), 0);
    expect(info.zones[0].sideArea).toBeCloseTo(7600 * 100, -2);
    expect(info.perimeter).toBeCloseTo(10000, 0);
    const lines = ceilingLines(V(), useEditor.getState().project, c);
    const cornice = lines.find((l) => l.materialId === 'std-cornice')!;
    expect(cornice.q.qty).toBe(6); // 10 м × 1,1 / 2 м
  });
});

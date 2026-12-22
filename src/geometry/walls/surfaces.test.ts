import { describe, expect, it } from 'vitest';
import { createProject, createVariant, FORMAT_VERSION } from '../../model/factory';
import { floorBuild } from '../../model/finish';
import { FLOOR_TEMPLATES, getMaterial, STD_MATERIALS } from '../../model/finishCatalog';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import { normalizeProject } from '../../io/projectFile';
import type { Variant } from '../../model/types';
import { getDerived } from '../derived';
import { roomSurfaces, wallSideRooms } from './surfaces';

const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 };
const poly = (v: Variant, pts: { x: number; y: number }[]) => addPolyline(v, pts.map((point) => ({ point })), true, partition);

describe('отделка: поверхности помещения', () => {
  it('прямоугольник: 4 участка стен по обходу, периметр, площадь пола', () => {
    const v = poly(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2000 }));
    const s = roomSurfaces(v, getDerived(v).rooms[0]);
    expect(s.walls).toHaveLength(4);
    expect(s.walls.every((w) => w.wallId)).toBe(true);
    expect(Math.round(s.wallPerimeter)).toBe(10000);
    expect(Math.round(s.floor.area / 1e4) / 100).toBe(6);
    expect(s.walls.map((w) => Math.round(w.length)).sort()).toEqual([2000, 2000, 3000, 3000]);
  });

  it('скос (наклонная стена): участок по наклонной грани своей длины', () => {
    const v = poly(createVariant(), [
      { x: 0, y: 0 },
      { x: 3000, y: 0 },
      { x: 3000, y: 1000 },
      { x: 2000, y: 2000 },
      { x: 0, y: 2000 },
    ]);
    const s = roomSurfaces(v, getDerived(v).rooms[0]);
    expect(s.walls).toHaveLength(5);
    expect(s.walls.some((w) => Math.abs(w.length - Math.SQRT2 * 1000) < 2)).toBe(true);
  });

  it('общая стена двух комнат: разные стороны видны из разных комнат', () => {
    let v = poly(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2000 }));
    v = poly(v, rectangleCorners({ x: 3100, y: 0 }, { x: 6000, y: 2000 }));
    const sides = wallSideRooms(v);
    for (const rooms of sides.values()) expect(rooms).toHaveLength(1);
    expect(getDerived(v).rooms).toHaveLength(2);
  });
});

describe('отделка: материалы и формат', () => {
  it('шаблоны слоёв: 61 / 64 / 66 мм, отметка от основания', () => {
    expect(floorBuild({ layers: FLOOR_TEMPLATES.laminate.make() }).thickness).toBe(61);
    expect(floorBuild({ layers: FLOOR_TEMPLATES.tile.make() }).thickness).toBe(64);
    expect(floorBuild({ layers: FLOOR_TEMPLATES.bathTile.make(), base: -20 }).level).toBe(46);
  });

  it('цены стандартных материалов пустые (не 0); правка в проекте перекрывает стандартный', () => {
    expect(STD_MATERIALS.every((m) => m.price === undefined)).toBe(true);
    const p = createProject();
    expect(getMaterial(p, 'std-laminate')?.length).toBe(1380);
    const own = { ...p, materials: { 'std-laminate': { ...getMaterial(p, 'std-laminate')!, price: 450 } } };
    expect(getMaterial(own, 'std-laminate')?.price).toBe(450);
  });

  it('старый файл v5 открывается: появляются пустая отделка и материалы', () => {
    const old = { ...createProject(), formatVersion: 5 } as Record<string, unknown>;
    delete old.materials;
    old.variants = (old.variants as Variant[]).map(({ finishes: _f, ...rest }) => rest);
    const p = normalizeProject(JSON.parse(JSON.stringify(old)));
    expect(p.formatVersion).toBe(FORMAT_VERSION);
    expect(p.materials).toEqual({});
    expect(p.variants[0].finishes).toEqual({ floors: {}, walls: {}, ceilings: {} });
  });
});

import { describe, expect, it } from 'vitest';
import { createProject, createVariant } from '../model/factory';
import type { FloorFinish } from '../model/finish';
import { CATEGORY_INFO, FLOOR_TEMPLATES, getMaterial } from '../model/finishCatalog';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import type { HeatZone, Point, Variant } from '../model/types';
import { HEAT_DEFAULTS } from './eng/heating';
import { finishStats, NO_COVER } from './variantStats';

const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 };
const rect = (x0: number, y0: number, x1: number, y1: number) => rectangleCorners({ x: x0, y: y0 }, { x: x1, y: y1 });
const poly = (v: Variant, pts: Point[]) => addPolyline(v, pts.map((point) => ({ point })), true, partition);
const area = (id: string, contour: Point[], materialId?: string): FloorFinish => ({ id, target: { kind: 'area', contour }, materialId, layers: FLOOR_TEMPLATES.laminate.make() });

describe('сравнение вариантов: отделка и тёплый пол', () => {
  it('площади пола по видам покрытия, помещения, тёплый пол; пустой вариант — нули', () => {
    const p = createProject();
    let v = poly(createVariant(), rect(0, 0, 3000, 2000));
    v = poly(v, rect(3100, 0, 6000, 2000));
    const lam = FLOOR_TEMPLATES.laminate.finish;
    const tile = FLOOR_TEMPLATES.tile.finish;
    v = {
      ...v,
      finishes: { ...v.finishes, floors: { a: area('a', rect(0, 0, 3000, 2000), lam), b: area('b', rect(3100, 0, 4100, 2000), tile), c: area('c', rect(4100, 0, 6000, 2000)) } },
    };
    const hz: HeatZone = { id: 'h', at: { x: 1500, y: 1000 }, power: 120, ...HEAT_DEFAULTS };
    v = { ...v, heating: { h: hz } };
    const s = finishStats(p, v);
    expect(s.floorRooms).toBe(2);
    const cat = (id: string) => CATEGORY_INFO[getMaterial(p, id)!.category].name;
    const m2 = Object.fromEntries(s.floorCats.map(([n, a]) => [n, Math.round(a / 1e4) / 100]));
    expect(m2[cat(lam)]).toBe(6);
    expect(m2[cat(tile)]).toBe(2);
    expect(m2[NO_COVER]).toBe(3.8);
    expect(Math.round(s.floorArea / 1e4) / 100).toBe(11.8);
    expect(s.heatZones).toBe(1);
    // 3×2 м минус отступ 100 от стен: 2,8 × 1,8
    expect(Math.round(s.heatArea / 1e4) / 100).toBe(5.04);
    const empty = finishStats(p, { ...v, heating: {}, finishes: { floors: {}, walls: {}, ceilings: {} } });
    expect(empty).toMatchObject({ floorRooms: 0, floorArea: 0, wallSides: 0, ceilings: 0, heatZones: 0, heatArea: 0 });
  });
});

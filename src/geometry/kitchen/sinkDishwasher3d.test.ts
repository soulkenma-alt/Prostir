// Мойка-объект и встраиваемая посудомойка в 3D (замечания 30.11.2026): чаша полая на свою глубину, бортик по форме мойки,
// свой смеситель; посудомойка в нише — бак, корзины, дверь, откидывается вместе с фасадом модуля (кроме общей распашной двери).
import { describe, expect, it } from 'vitest';
import { catalogEntry, CATALOG } from '../../model/catalog';
import { furnitureFromCatalog, addFurniture } from '../../model/items';
import { SINK_SHAPE_SIZE, sinkOutline, type SinkObjectSpec, type SinkShape } from '../../model/kitchenAppliance';
import { withHostedAppliance } from '../../model/kits';
import { DW_PRESETS, dwPatch, dwSections } from '../../model/dishwasherModule';
import { cabinetOf } from '../../model/cabinet';
import { createProject, defaultLayers, getActiveVariant, DEFAULT_SETTINGS } from '../../model/factory';
import { itemSolid } from '../furniture/itemSolids';
import { buildScene } from '../solids';
import type { FurnitureItem } from '../../model/types';

const span = (pts: { x: number; y: number }[]) => ({
  x0: Math.min(...pts.map((q) => q.x)),
  x1: Math.max(...pts.map((q) => q.x)),
  y0: Math.min(...pts.map((q) => q.y)),
  y1: Math.max(...pts.map((q) => q.y)),
});

describe('мойка-объект в 3D', () => {
  const e = catalogEntry('plumbing.sink')!;
  const sink = (shape: SinkShape, extra: Partial<SinkObjectSpec> = {}): FurnitureItem => {
    const [w, d] = SINK_SHAPE_SIZE[shape];
    return { ...furnitureFromCatalog(e, { x: 0, y: 0 }, 0), width: w, depth: d, sinkObj: { preset: shape === 'corner' ? 'corner' : 'single', bowlDepth: 180, shape, ...extra } };
  };

  it('чаша полая: дно ниже бортика на глубину чаши, стенки с отверстием', () => {
    const f = sink('rect');
    const s = itemSolid(f)!;
    const bottom = s.parts.find((p) => p.key === 'bowl0')!;
    const wall = s.parts.find((p) => p.key === 'wall0')!;
    const rim = s.parts.find((p) => p.key === 'rim')!;
    expect(rim.z0 - bottom.z0).toBeCloseTo(180 - 0, -1);
    expect(wall.holes?.length).toBe(1);
    expect(rim.holes?.length).toBe(1);
  });

  it('бортик — по форме мойки: квадратная, круглая, овальная, трапеция, угловая отличаются от прямоугольной', () => {
    const shapes: SinkShape[] = ['rect', 'square', 'round', 'oval', 'trapezoid', 'corner'];
    const rims = shapes.map((sh) => {
      const f = sink(sh);
      const rim = itemSolid(f)!.parts.find((p) => p.key === 'rim')!;
      // бортик совпадает с контуром формы и в габарите предмета
      expect(rim.poly).toEqual(sinkOutline(f.sinkObj!, f.width, f.depth));
      const b = span(rim.poly);
      expect(b.x1 - b.x0).toBeLessThanOrEqual(f.width + 0.5);
      expect(b.y1 - b.y0).toBeLessThanOrEqual(f.depth + 0.5);
      return rim.poly.length;
    });
    // круг и овал — многоугольники из многих точек, трапеция — четыре, угловая — шесть (срезаны передние углы)
    expect(rims[2]).toBeGreaterThan(20);
    expect(rims[3]).toBeGreaterThan(20);
    expect(rims[4]).toBe(4);
    expect(rims[5]).toBe(6);
    // квадратная — квадрат, трапеция спереди уже, чем сзади
    const sq = span(itemSolid(sink('square'))!.parts.find((p) => p.key === 'rim')!.poly);
    expect(sq.x1 - sq.x0).toBeCloseTo(sq.y1 - sq.y0, 0);
    const tr = itemSolid(sink('trapezoid'))!.parts.find((p) => p.key === 'rim')!.poly;
    const front = tr.filter((q) => q.y > 0).map((q) => q.x);
    const back = tr.filter((q) => q.y < 0).map((q) => q.x);
    expect(Math.max(...front) - Math.min(...front)).toBeLessThan(Math.max(...back) - Math.min(...back));
  });

  it('у мойки свой смеситель над бортиком', () => {
    const f = sink('rect');
    const taps = itemSolid(f)!.parts.filter((p) => p.key === 'tap');
    expect(taps.length).toBeGreaterThan(1);
    expect(Math.max(...taps.map((p) => p.z1))).toBeGreaterThan(f.height + 200);
  });
});

describe('встраиваемая посудомойка в модуле — 3D', () => {
  const dwOf = (presetId: string, front?: 'common-door') => {
    const p = DW_PRESETS.find((x) => x.id === presetId)!;
    const e = CATALOG.find((x) => x.type === 'base.dishwasher')!;
    const g0 = { ...furnitureFromCatalog(e, { x: 1000, y: 500 }, 0), id: 'm1', width: p.width };
    const spec = { ...p.spec, ...(front ? { front } : {}) };
    const c0 = cabinetOf(g0)!;
    const g = { ...g0, cabinet: { ...c0, ...dwPatch(spec, c0), sections: dwSections(spec, g0) } };
    const items = withHostedAppliance(g)!;
    expect(items).toHaveLength(2);
    return { mod: items[0], dw: { ...items[1], id: 'pmm' } };
  };
  const doorOf = (open: boolean, presetId: string, front?: 'common-door') => {
    const { mod, dw } = dwOf(presetId, front);
    const v = addFurniture(getActiveVariant(createProject()), [mod, dw]);
    const sc = buildScene(v, DEFAULT_SETTINGS, { layers: defaultLayers(), ...(open ? { open: { doorAngle: 90, drawers: 0, hideFronts: false, ids: new Set([mod.id]) } } : {}) });
    const mine = sc.prisms.filter((p) => p.pick?.kind === 'furniture' && p.pick.id === 'pmm');
    return { dw, mine, door: mine.find((p) => p.pick?.kind === 'furniture' && p.pick.part === 'item:door')! };
  };

  it('не габаритный ящик: бак, две корзины, дверь, панель управления', () => {
    const { mine } = doorOf(false, 'dw600');
    const keys = new Set(mine.map((p) => (p.pick?.kind === 'furniture' ? p.pick.part : '')));
    for (const k of ['item:body', 'item:door', 'item:panel', 'item:rackLow', 'item:rackUp']) expect(keys.has(k), k).toBe(true);
  });

  it('закрыта — дверь в плоскости фасада; «Открыть дверцы» у модуля — дверь откинута вперёд и лежит низко', () => {
    const closed = doorOf(false, 'dw450-right');
    const front = closed.dw.y + closed.dw.depth / 2;
    expect(Math.max(...closed.door.polygon.map((q) => q.y))).toBeCloseTo(front, 0);
    expect(closed.door.z1).toBeGreaterThan(closed.dw.height - 100);
    const open = doorOf(true, 'dw450-right');
    expect(Math.min(...open.door.polygon.map((q) => q.y))).toBeGreaterThanOrEqual(front - 0.5);
    expect(Math.max(...open.door.polygon.map((q) => q.y))).toBeGreaterThan(front + 500);
    expect(open.door.z1).toBeLessThan(200);
  });

  it('общая распашная дверь модуля — машина остаётся закрытой', () => {
    const r = doorOf(true, 'dw450-common', 'common-door');
    const front = r.dw.y + r.dw.depth / 2;
    expect(Math.max(...r.door.polygon.map((q) => q.y))).toBeCloseTo(front, 0);
  });
});

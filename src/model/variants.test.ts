import { describe, expect, it } from 'vitest';
import { catalogEntry } from './catalog';
import { createProject, getActiveVariant } from './factory';
import { addFurniture, furnitureFromCatalog } from './items';
import { addPolyline, addWall, rectangleCorners } from './ops';
import { findRooms } from '../geometry/walls/rooms';
import { computeWallGeometry } from '../geometry/walls/joints';
import type { Project, Variant } from './types';
import { assignNewToLayer, copyLayer, deleteLayer, layerCount, visibleVariant } from './userLayers';
import { newVariant, shareGeometry } from './variants';

const props = { thickness: 100, kind: 'partition' as const, alignment: 'left' as const, height: 2700 };
const addRectRoom = (v: Variant, a: { x: number; y: number }, b: { x: number; y: number }) => addPolyline(v, rectangleCorners(a, b).map((point) => ({ point })), true, props);
const put = (v: Variant, type: string, x: number, y: number) => addFurniture(v, [furnitureFromCatalog(catalogEntry(type)!, { x, y })]);

function withActive(p: Project, v: Variant): Project {
  return { ...p, variants: p.variants.map((x) => (x.id === v.id ? v : x)) };
}

describe('варианты расстановки', () => {
  it('новый вариант: те же стены, пустая мебель; копия — с мебелью', () => {
    let p = createProject();
    let v = addRectRoom(getActiveVariant(p), { x: 0, y: 0 }, { x: 4000, y: 3000 });
    v = put(v, 'sofa', 2000, 1500);
    p = withActive(p, v);
    const empty = newVariant(p, 'Вариант 2');
    const copy = newVariant(p, 'Копия', v);
    expect(empty.walls).toBe(v.walls);
    expect(Object.keys(empty.furniture)).toHaveLength(0);
    expect(Object.keys(copy.furniture)).toHaveLength(1);
  });

  it('пустой вариант: без тёплого пола, инженерии, отделки и сиротских ссылок; исходный не меняется; копия — со всем', () => {
    let p = createProject();
    let v = addRectRoom(getActiveVariant(p), { x: 0, y: 0 }, { x: 4000, y: 3000 });
    v = put(v, 'sofa', 2000, 1500);
    const g = { id: 'g1', name: 'Тёплый пол', breaker: 16, curve: 'C', rcd: true, cable: 2.5 } as unknown as Variant['groups'][string];
    const t = { id: 't1', type: 'thermostat', x: 100, y: 100, height: 900, groupId: 'g1' } as unknown as Variant['points'][string];
    const hz = { id: 'h1', at: { x: 2000, y: 1500 }, kind: 'cable', power: 120, cablePower: 18, matWidth: 500, wallGap: 100, objGap: 50, thermostatId: 't1', groupId: 'g1' } as Variant['heating'] extends infer H ? H extends Record<string, infer Z> ? Z : never : never;
    v = { ...v, groups: { g1: g }, groupOrder: ['g1'], points: { t1: t }, heating: { h1: hz } };
    p = withActive(p, v);
    const before = JSON.stringify(v);
    const empty = newVariant(p, 'Вариант 2');
    const copy = newVariant(p, 'Копия', v);
    expect(JSON.stringify(v)).toBe(before);
    for (const k of ['furniture', 'countertops', 'points', 'routes', 'groups', 'heating'] as const) expect(Object.keys(empty[k] ?? {})).toHaveLength(0);
    expect(empty.groupOrder).toHaveLength(0);
    expect(Object.keys(empty.finishes.floors)).toHaveLength(0);
    // ссылки на группы и точки — только существующие
    const orphans = (x: Variant) =>
      [...Object.values(x.heating ?? {}).flatMap((z) => [z.groupId && !x.groups[z.groupId], z.thermostatId && !x.points[z.thermostatId]]), ...Object.values(x.points).map((q) => q.groupId && !x.groups[q.groupId])].filter(Boolean).length;
    expect(orphans(empty)).toBe(0);
    expect(orphans(copy)).toBe(0);
    expect(Object.keys(copy.heating ?? {})).toEqual(['h1']);
    expect(Object.keys(copy.groups)).toEqual(['g1']);
    expect(empty.walls).toBe(v.walls);
  });

  // 29.11.2026: прежнее правило «все стены общие» заменено — общие только несущие (основа), перегородки свои (variantsBase.test.ts)
  it('правка несущих стен в одном варианте попадает во все, мебель остаётся своя', () => {
    const bearing = (v: Variant, x0: number, x1: number) => addPolyline(v, rectangleCorners({ x: x0, y: 0 }, { x: x1, y: 3000 }).map((point) => ({ point })), true, { ...props, kind: 'bearing' });
    let p = createProject();
    const v = put(bearing(getActiveVariant(p), 0, 4000), 'sofa', 2000, 1500);
    p = withActive(p, v);
    const v2 = newVariant(p, 'Вариант 2');
    p = { ...p, variants: [...p.variants, v2] };
    const edited = bearing(v, 4000, 7000);
    p = shareGeometry(withActive(p, edited));
    const other = p.variants.find((x) => x.id === v2.id)!;
    expect(other.walls).toEqual(edited.walls);
    expect(Object.keys(other.walls).length).toBeGreaterThan(Object.keys(v.walls).length);
    expect(Object.keys(other.furniture)).toHaveLength(0);
  });
});

const border = (v: Variant, x: number) => addWall(v, { point: { x, y: 0 } }, { point: { x, y: 3000 } }, { thickness: 0, kind: 'virtual', alignment: 'center', height: 2700 });
const rooms = (v: Variant) => findRooms(v, computeWallGeometry(v)).length;
const virtuals = (v: Variant) => Object.values(v.walls).filter((w) => w.kind === 'virtual').length;

describe('условные границы — свои в каждом варианте', () => {
  it('граница в одном варианте не появляется в другом; стены общие', () => {
    let p = createProject();
    const v = addRectRoom(getActiveVariant(p), { x: 0, y: 0 }, { x: 4000, y: 3000 });
    p = withActive(p, v);
    const v2 = newVariant(p, 'Вариант 2');
    p = { ...p, variants: [...p.variants, v2] };
    // в первом варианте делим комнату границей
    const a = border(v, 2000);
    p = shareGeometry(withActive(p, a));
    let b = p.variants.find((x) => x.id === v2.id)!;
    expect(rooms(a)).toBe(2);
    expect(virtuals(b)).toBe(0);
    expect(rooms(b)).toBe(1);
    // во втором — своя граница в другом месте
    b = border(b, 1000);
    p = shareGeometry({ ...withActive(p, b), activeVariantId: b.id });
    const a2 = p.variants.find((x) => x.id === a.id)!;
    expect(virtuals(a2)).toBe(1);
    expect(virtuals(b)).toBe(1);
    expect(rooms(a2)).toBe(2);
    expect(rooms(b)).toBe(2);
    const xs = (v: Variant) => Object.values(v.walls).filter((w) => w.kind === 'virtual').map((w) => v.nodes[w.startNodeId].x);
    expect(xs(a2)).toEqual([2000]);
    expect(xs(b)).toEqual([1000]);
  });
});

describe('свои слои', () => {
  it('новые предметы попадают в активный слой; скрытый слой не виден', () => {
    const p0 = createProject();
    const before = getActiveVariant(p0);
    const after = assignNewToLayer(before, put(put(before, 'sofa', 1000, 1000), 'bed160', 3000, 1000), 'L1');
    const items = Object.values(after.furniture);
    expect(items.every((f) => f.layer === 'L1')).toBe(true);
    const p = { ...withActive(p0, after), userLayers: [{ id: 'L1', name: 'Спальня', visible: false, locked: false }] };
    expect(Object.keys(visibleVariant(after, p).furniture)).toHaveLength(0);
    expect(visibleVariant(after, { userLayers: [] })).toBe(after);
  });

  it('копия слоя копирует объекты, удаление слоя убирает их', () => {
    const p0 = createProject();
    const v = assignNewToLayer(getActiveVariant(p0), put(getActiveVariant(p0), 'sofa', 1000, 1000), 'L1');
    const p = { ...withActive(p0, v), userLayers: [{ id: 'L1', name: 'Декор', visible: true, locked: false }] };
    const r = copyLayer(p, 'L1')!;
    const cv = getActiveVariant(r.project);
    expect(Object.keys(cv.furniture)).toHaveLength(2);
    expect(layerCount(cv, r.id)).toBe(1);
    const d = deleteLayer(r.project, 'L1');
    expect(Object.keys(getActiveVariant(d).furniture)).toHaveLength(1);
    expect(d.userLayers.map((l) => l.name)).toEqual(['Декор — копия']);
  });
});

// Этап A (цвета и материалы): одна семантика внешнего вида на плане и в 3D, свой цвет, наследование, область применения.
import { describe, expect, it } from 'vitest';
import { cabinetParts, facadeSuffixes } from '../geometry/furniture/cabinetParts';
import { ctAppearance, CT_DEFAULT } from '../geometry/kitchen/countertop';
import { getDerived } from '../geometry/derived';
import { buildScene } from '../geometry/solids';
import { applyFacadeLook, cabinetTopLook, defaultCabinet, type CabinetSpec } from './cabinet';
import { createVariant, DEFAULT_SETTINGS, defaultLayers } from './factory';
import { FLOOR_TEMPLATES, getMaterial } from './finishCatalog';
import type { FloorFinish } from './finish';
import { materialDef, resolveAppearance } from './materials';
import { addPolyline, rectangleCorners, type WallProps } from './ops';
import type { Countertop, FurnitureItem, Point, Variant } from './types';

const cab = (type: string, width = 800, height = 720): Pick<FurnitureItem, 'type' | 'width' | 'depth' | 'height' | 'tier'> => ({ type, width, depth: 560, height, tier: 'upper' });
const doorLook = (f: ReturnType<typeof cab>, c: CabinetSpec, key: string) => cabinetParts(f, c).find((p) => p.key === key)!;

describe('внешний вид: приоритеты', () => {
  it('материал главнее своего цвета, свой цвет — без рисунка, без своего — унаследованный', () => {
    expect(resolveAppearance('walnut', '#ff0000', '#000000')).toMatchObject({ source: 'material', material: 'walnut', color: materialDef('walnut')!.color });
    expect(resolveAppearance(undefined, '#ff0000', '#000000')).toEqual({ color: '#ff0000', source: 'color', label: 'Свой цвет' });
    const parent = resolveAppearance('oak-light', undefined, '#000000');
    expect(resolveAppearance(undefined, undefined, parent)).toMatchObject({ source: 'inherited', material: 'oak-light' });
  });
  it('неизвестный материал — запасной цвет и пометка, ссылка не теряется', () => {
    const a = resolveAppearance('no-such', undefined, '#123456');
    expect(a.color).toBe('#123456');
    expect(a.missing).toBe('no-such');
    expect(a.material).toBeUndefined();
  });
});

describe('M01/M02: столешница — свой цвет', () => {
  const base: Countertop = { id: 'a', name: 'А', points: rectangleCorners({ x: 0, y: 0 }, { x: 1000, y: 600 }), thickness: 38, elevation: 860, edgeLocks: [], cornerLocks: [], cutouts: [] };
  it('свой цвет хранится и виден одинаково на плане (ctAppearance) и в 3D', () => {
    const a = { ...base, color: '#336699' };
    const b = { ...base, id: 'b' };
    expect(ctAppearance(a).color).toBe('#336699');
    expect(ctAppearance(b).color).toBe(CT_DEFAULT); // вторая не изменилась
    const v: Variant = { ...createVariant(), countertops: { a, b } };
    const s = buildScene(v, DEFAULT_SETTINGS, { layers: defaultLayers() });
    const pa = s.prisms.find((p) => p.pick?.kind === 'countertop' && p.pick.id === 'a')!;
    const pb = s.prisms.find((p) => p.pick?.kind === 'countertop' && p.pick.id === 'b')!;
    expect(pa.color).toBe('#336699');
    expect(pa.material).toBeUndefined();
    expect(pb.color).toBe(CT_DEFAULT);
  });
  it('материал → свой цвет → материал: действует последний выбор, серой заливки нет', () => {
    let c: Countertop = { ...base, material: 'granite-dark' };
    expect(ctAppearance(c)).toMatchObject({ source: 'material', material: 'granite-dark' });
    c = { ...c, color: '#aa0000', material: undefined };
    expect(ctAppearance(c)).toMatchObject({ source: 'color', color: '#aa0000' });
    c = { ...c, material: 'marble-white' };
    expect(ctAppearance(c)).toMatchObject({ source: 'material', material: 'marble-white' });
    // сохранение/открытие — обычный JSON
    expect(ctAppearance(JSON.parse(JSON.stringify(c)))).toEqual(ctAppearance(c));
  });
});

describe('M05/M06: фасады — свой цвет и сброс', () => {
  const f = cab('kitchenUpper', 800);
  it('цвет одного фасада не перекрашивает соседний фасад и корпус; сброс возвращает общий', () => {
    const c0 = { ...defaultCabinet(f), facadeMaterial: 'oak-light' };
    const sid = c0.sections[0].id;
    const keys = facadeSuffixes(f, c0, sid);
    expect(keys).toEqual(expect.arrayContaining(['door:0', 'door:1']));
    const c1 = applyFacadeLook(c0, sid, 'door:0', keys, { color: '#ff0000' }, 'part');
    expect(doorLook(f, c1, `sec:${sid}:door:0`)).toMatchObject({ color: '#ff0000', material: undefined });
    expect(doorLook(f, c1, `sec:${sid}:door:1`)).toMatchObject({ material: 'oak-light' });
    expect(cabinetParts(f, c1).find((p) => p.role === 'side')!.color).toBe(cabinetParts(f, c0).find((p) => p.role === 'side')!.color);
    // общий материал шкафа меняется — свой цвет фасада остаётся
    const c2 = { ...c1, facadeMaterial: 'walnut' };
    expect(doorLook(f, c2, `sec:${sid}:door:0`).color).toBe('#ff0000');
    expect(doorLook(f, c2, `sec:${sid}:door:1`).material).toBe('walnut');
    // сброс — к наследуемому (материалу шкафа), а не к системному цвету
    const c3 = applyFacadeLook(c2, sid, 'door:0', keys, null, 'part');
    expect(doorLook(f, c3, `sec:${sid}:door:0`).material).toBe('walnut');
    expect(c3.sections[0].facades?.['door:0']).toBeUndefined();
  });
  it('область: вся секция — все фасады секции; весь шкаф — общий цвет, свои цвета сняты, вид фасада остаётся', () => {
    const c0 = defaultCabinet(f);
    const sid = c0.sections[0].id;
    const keys = facadeSuffixes(f, c0, sid);
    const withStyle = { ...c0, sections: [{ ...c0.sections[0], facades: { 'door:0': { style: 'glass' as const, color: '#00ff00' } } }] };
    const sec = applyFacadeLook(withStyle, sid, 'door:0', keys, { material: 'sage' }, 'section');
    expect(sec.sections[0].facades).toEqual({ 'door:0': { style: 'glass', material: 'sage' }, 'door:1': { material: 'sage' } });
    const all = applyFacadeLook(withStyle, sid, 'door:0', keys, { color: '#101010' }, 'cabinet');
    expect(all.facadeColor).toBe('#101010');
    expect(all.facadeMaterial).toBeUndefined();
    expect(all.sections[0].facades).toEqual({ 'door:0': { style: 'glass' } });
  });
});

describe('корпус сверху на плане', () => {
  it('по умолчанию — без заливки; свой материал/цвет корпуса или крышки — его цвет', () => {
    const c = defaultCabinet(cab('kitchenUpper'));
    expect(cabinetTopLook(c)).toBeNull();
    expect(cabinetTopLook({ ...c, bodyMaterial: 'walnut' })).toMatchObject({ material: 'walnut' });
    expect(cabinetTopLook({ ...c, bodyColor: '#222222' })).toEqual({ color: '#222222' });
    expect(cabinetTopLook({ ...c, bodyPerPart: true, panels: { top: { color: '#abcdef' } } })).toEqual({ color: '#abcdef' });
  });
});

describe('M03/M04: пол — цвет покрытия в 3D', () => {
  const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 };
  const area = (x0: number, y0: number, x1: number, y1: number): Point[] => rectangleCorners({ x: x0, y: y0 }, { x: x1, y: y1 });
  function setup(): Variant {
    let v = addPolyline(createVariant(), area(0, 0, 3000, 2000).map((point) => ({ point })), true, partition);
    const room = getDerived(v).rooms[0];
    v = { ...v, roomLabels: { L: { id: 'L', name: 'Кімната', anchor: room.labelPoint } } as Variant['roomLabels'] };
    const all: FloorFinish = { id: 'all', target: { kind: 'room', labelId: 'L' }, materialId: FLOOR_TEMPLATES.laminate.finish, layers: FLOOR_TEMPLATES.laminate.make() };
    const rug: FloorFinish = { id: 'rug', target: { kind: 'area', contour: area(0, 0, 1000, 1000) }, materialId: FLOOR_TEMPLATES.tile.finish, layers: FLOOR_TEMPLATES.tile.make() };
    return { ...v, finishes: { ...v.finishes, floors: { all, rug } } };
  }
  const project = { materials: {} };
  it('покрытия — своим цветом по своим контурам, участок не затирается покрытием комнаты, площади сходятся', () => {
    const v = setup();
    const s = buildScene(v, DEFAULT_SETTINGS, { layers: defaultLayers(), materials: project });
    const floors = s.prisms.filter((p) => p.kind === 'floor');
    const lam = getMaterial(project, FLOOR_TEMPLATES.laminate.finish)!.color!;
    const tile = getMaterial(project, FLOOR_TEMPLATES.tile.finish)!.color!;
    const areaOf = (col: string) =>
      floors.filter((p) => p.color === col).reduce((a, p) => a + Math.abs(polyArea(p.polygon)) - (p.holes ?? []).reduce((h, x) => h + Math.abs(polyArea(x)), 0), 0) / 1e6;
    expect(areaOf(tile)).toBeCloseTo(1, 2);
    expect(areaOf(lam)).toBeCloseTo(getDerived(v).rooms[0].area / 1e6 - 1, 2);
    // плитка (64) выше ламината (61) на 3 мм — основной уровень у большей площади
    expect(floors.find((p) => p.color === tile)!.z1).toBeCloseTo(3);
  });
  it('без слоя «Отделка» или без материалов — пол цветом типа комнаты', () => {
    const v = setup();
    const layers = defaultLayers();
    const hidden = { ...layers, finish: { ...layers.finish, visible: false } };
    const s = buildScene(v, DEFAULT_SETTINGS, { layers: hidden, materials: project });
    expect(s.prisms.filter((p) => p.kind === 'floor')).toHaveLength(1);
  });
});

function polyArea(p: Point[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    a += p[i].x * q.y - q.x * p[i].y;
  }
  return a / 2;
}

import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../model/catalog';
import { FORMAT_VERSION, createVariant, defaultOpening } from '../model/factory';
import { addFurniture, addOpening, furnitureFromCatalog, setOpeningEdgeDistance } from '../model/items';
import { addPolyline, addWall, openingCenter, rectangleCorners, settle, translateWalls, type WallProps } from '../model/ops';
import type { Point, Variant } from '../model/types';
import { normalizeProject } from '../io/projectFile';
import { checkPlan } from './furniture/clearance';
import { edgeDistances, footprint } from './furniture/furniture';
import { snapFurniture, wallSnapLines, furnitureSnapLines } from './furniture/furnitureSnap';
import { computeWallGeometry } from './walls/joints';
import { doorSwing, openingEdges, openingGeom } from './walls/openings';

const bearingIn: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'center', height: 2700 };

/** Комната 4000×3000 (внутренний контур 0..4000, 0..3000). */
function room(): Variant {
  const pts = rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 });
  return addPolyline(createVariant(), pts.map((point) => ({ point })), true, bearingIn);
}

/** Стена, проходящая по линии y = const (верхняя или нижняя). */
function wallAtY(v: Variant, y: number) {
  return Object.values(v.walls).find((w) => v.nodes[w.startNodeId].y === y && v.nodes[w.endNodeId].y === y)!;
}

const near = (a: Point | null, b: Point, eps = 1e-6) => !!a && Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps;

function withDoorOnTop(v: Variant, x: number): { v: Variant; id: string } {
  const w = wallAtY(v, 0);
  const a = v.nodes[w.startNodeId];
  const offset = Math.abs(x - a.x);
  const r = addOpening(v, { ...defaultOpening('door'), wallId: w.id, offset });
  return { v: r.variant, id: r.id };
}

describe('проёмы', () => {
  it('остаются на месте, когда стену делит примыкающая перегородка', () => {
    const { v, id } = withDoorOnTop(room(), 3000);
    const before = openingCenter(v, v.openings[id]);
    const v2 = addWall(v, { point: { x: 1500, y: 0 } }, { point: { x: 1500, y: 3000 } }, partition);
    expect(v2.openings[id]).toBeTruthy();
    expect(near(openingCenter(v2, v2.openings[id]), before!)).toBe(true);
  });

  it('едут вместе со стеной при её переносе', () => {
    const { v, id } = withDoorOnTop(room(), 2000);
    const w = wallAtY(v, 0);
    const v2 = settle(translateWalls(v, [w.id], { x: 0, y: -500 }));
    expect(openingCenter(v2, v2.openings[id])!.y).toBeCloseTo(-500, 6);
  });

  it('дуга двери: радиус = ширина, полотно перпендикулярно стене', () => {
    const { v, id } = withDoorOnTop(room(), 2000);
    const g = computeWallGeometry(v);
    const og = openingGeom(g, v.openings[id])!;
    const sw = doorSwing(og, og.parts[0]);
    expect(sw.radius).toBeCloseTo(800, 6);
    expect(Math.hypot(sw.leafEnd.x - sw.hinge.x, sw.leafEnd.y - sw.hinge.y)).toBeCloseTo(800, 6);
  });

  it('окно с балконной дверью делится на две части', () => {
    const v = room();
    const w = wallAtY(v, 0);
    const r = addOpening(v, {
      ...defaultOpening('window'),
      wallId: w.id,
      offset: 2000,
      balconyDoor: { side: 'end', width: 700, height: 2100 },
    });
    const og = openingGeom(computeWallGeometry(r.variant), r.variant.openings[r.id])!;
    expect(og.parts.map((p) => p.kind)).toEqual(['window', 'door']);
    expect(og.s1 - og.s0).toBeCloseTo(2000, 6); // окно 1300 + дверь 700
  });
});

describe('мебель', () => {
  it('расстояния до стен в осях предмета', () => {
    const v = room();
    const bed = { ...furnitureFromCatalog(catalogEntry('bed160')!, { x: 2000, y: 1500 }), width: 1600, depth: 2000 };
    const polys = [...computeWallGeometry(v).walls.values()].map((w) => w.polygon);
    const hits = edgeDistances(bed, polys);
    const by = Object.fromEntries(hits.map((h) => [h.dir, Math.round(h.distance)]));
    // кровать 1600×2000 в центре комнаты 4000×3000
    expect(by).toEqual({ left: 1200, right: 1200, back: 500, front: 500 });
  });

  it('прилипает спиной к стене и поворачивается вдоль неё', () => {
    const v = room();
    const g = computeWallGeometry(v);
    // шкаф у нижней стены (y = 3000), повёрнут почти фасадом вверх и чуть отстоит от стены
    const wardrobe = { ...furnitureFromCatalog(catalogEntry('wardrobe')!, { x: 2000, y: 3000 - 300 - 30 }), rotation: 172 };
    const s = snapFurniture(wardrobe, wallSnapLines(g), 50);
    expect(s.rotation).toBeCloseTo(180, 6);
    expect(s.y).toBeCloseTo(3000 - 300, 6);
  });

  it('залезший в стену предмет выталкивается к грани (упор)', () => {
    const g = computeWallGeometry(room());
    // кровать ногами на 600 мм в нижней стене
    const bed = { ...furnitureFromCatalog(catalogEntry('bed160')!, { x: 2000, y: 3000 - 1000 + 600 }), width: 1600, depth: 2000 };
    expect(snapFurniture(bed, wallSnapLines(g), 50).y).toBeCloseTo(2000, 6);
  });

  it('примагничивается к краю соседнего предмета', () => {
    const v = room();
    const g = computeWallGeometry(v);
    const a = furnitureFromCatalog(catalogEntry('chest')!, { x: 1000, y: 225 });
    const b = furnitureFromCatalog(catalogEntry('chest')!, { x: 1000 + 800 + 20, y: 225 });
    const s = snapFurniture(b, [...wallSnapLines(g), ...furnitureSnapLines([a])], 50);
    expect(s.x).toBeCloseTo(1800, 6);
  });
});

describe('проверки', () => {
  it('шкаф фасадом к стене — дверцы упираются', () => {
    let v = room();
    const w = { ...furnitureFromCatalog(catalogEntry('wardrobe')!, { x: 2000, y: 2700 - 300 }), rotation: 0 };
    v = addFurniture(v, [w]);
    const warnings = checkPlan(v, computeWallGeometry(v), { comfort: 700, min: 700 });
    expect(warnings.some((x) => x.kind === 'zone')).toBe(true);
  });

  it('модули в ряд в углу: соседи и стена сбоку не мешают дверцам', () => {
    const a = { ...furnitureFromCatalog(catalogEntry('chest')!, { x: 400, y: 225 }), width: 800, depth: 450 };
    const b = { ...furnitureFromCatalog(catalogEntry('chest')!, { x: 1200, y: 225 }), width: 800, depth: 450 };
    // первый стоит вплотную к левой стене (x = 0), второй — вплотную к первому
    const v = addFurniture(room(), [{ ...a, x: 400 }, b]);
    expect(checkPlan(v, computeWallGeometry(v), { comfort: 700, min: 700 }).filter((w) => w.kind === 'zone')).toEqual([]);
  });

  it('узкий проход перед кроватью', () => {
    let v = room();
    // кровать ногами к нижней стене, до неё 500 мм
    const bed = { ...furnitureFromCatalog(catalogEntry('bed160')!, { x: 2000, y: 1500 }), width: 1600, depth: 2000 };
    v = addFurniture(v, [bed]);
    const warnings = checkPlan(v, computeWallGeometry(v), { comfort: 700, min: 700 });
    expect(warnings.find((x) => x.kind === 'passage')?.message).toMatch(/500 мм/);
  });

  it('дверь упирается в предмет', () => {
    const r = withDoorOnTop(room(), 2000);
    // дверь открывается в сторону грани max — для верхней стены это внутрь комнаты
    const chair = furnitureFromCatalog(catalogEntry('chair')!, { x: 2000, y: 400 });
    const v = addFurniture(r.v, [chair]);
    const warnings = checkPlan(v, computeWallGeometry(v), { comfort: 700, min: 700 });
    expect(warnings.some((x) => x.kind === 'door')).toBe(true);
  });

  it('пересечение предметов', () => {
    const a = furnitureFromCatalog(catalogEntry('chest')!, { x: 1000, y: 1000 });
    const b = furnitureFromCatalog(catalogEntry('chest')!, { x: 1300, y: 1000 });
    const v = addFurniture(room(), [a, b]);
    expect(checkPlan(v, computeWallGeometry(v), { comfort: 700, min: 700 }).some((x) => x.kind === 'overlap')).toBe(true);
    expect(footprint(a)).toHaveLength(4);
  });
});

describe('миграция формата', () => {
  it('файл версии 1 открывается: появляются проёмы, мебель и слой «Мебель»', () => {
    const raw = {
      formatVersion: 1,
      id: 'p',
      name: 'Старый',
      settings: {},
      layers: { walls: { visible: true, locked: false } },
      underlay: null,
      variants: [{ id: 'v', name: 'Вариант 1', nodes: {}, walls: {}, roomLabels: {} }],
      activeVariantId: 'v',
    };
    const p = normalizeProject(raw);
    expect(p.formatVersion).toBe(FORMAT_VERSION);
    expect(p.variants[0].boxes).toEqual({});
    expect(p.variants[0].openings).toEqual({});
    expect(p.variants[0].furniture).toEqual({});
    expect(p.layers.furniture.visible).toBe(true);
    expect(p.settings.passageComfort).toBe(800);
    expect(p.settings.passageMin).toBe(600);
  });
});

describe('положение проёма вводом', () => {
  it('расстояние от угла задаёт положение, второе пересчитывается', () => {
    const r = withDoorOnTop(room(), 2000);
    let v = r.v;
    const g = () => openingGeom(computeWallGeometry(v), v.openings[r.id])!;
    const e = openingEdges(g(), 'max');
    v = setOpeningEdgeDistance(v, r.id, 'start', 300, e.f0, e.f1);
    const e2 = openingEdges(g(), 'max');
    expect(e2.fromStart).toBeCloseTo(300, 6);
    expect(e2.fromEnd).toBeCloseTo(4000 - 300 - 800, 6);
    // больше, чем помещается, — упирается в угол
    v = setOpeningEdgeDistance(v, r.id, 'end', 5000, e.f0, e.f1);
    expect(openingEdges(g(), 'max').fromStart).toBeCloseTo(0, 6);
  });
});

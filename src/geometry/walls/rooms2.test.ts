import { describe, expect, it } from 'vitest';
import { createVariant } from '../../model/factory';
import { addBox, followBoxes } from '../../model/items';
import { freeSegments } from './boxes';
import { snapRoomDelta } from './roomSnap';
import { snapPoint } from '../snap';
import {
  addPolyline,
  addWall,
  exteriorFaces,
  finishRoomMove,
  prepareRoomMove,
  rectangleCorners,
  roomCorners,
  setWallLength,
  settle,
  slideBoundary,
  type WallProps,
} from '../../model/ops';
import { deleteRoom, ensureRoomLabels, moveRoomInOrder, renameRoomLabel, roomWalls, setRoomWallThickness, updateRoomLabel } from '../../model/roomOps';
import { detectRoomType } from '../../model/roomTypes';
import type { Variant } from '../../model/types';
import { getDerived } from '../derived';

const bearingIn: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const boundary: WallProps = { thickness: 0, kind: 'virtual', alignment: 'center', height: 2700 };

function rect(v: Variant, x1: number, y1: number, x2: number, y2: number): Variant {
  const pts = rectangleCorners({ x: x1, y: y1 }, { x: x2, y: y2 });
  return ensureRoomLabels(addPolyline(v, pts.map((point) => ({ point })), true, bearingIn));
}

const areas = (v: Variant) => getDerived(v).rooms.map((r) => Math.round(r.area / 1e4) / 100);

describe('типы комнат', () => {
  it('распознаются по украинским и русским названиям', () => {
    expect(detectRoomType('Кухня')).toBe('kitchen');
    expect(detectRoomType('Кухня-вітальня')).toBe('kitchenLiving');
    expect(detectRoomType('Кухня-гостиная')).toBe('kitchenLiving');
    expect(detectRoomType('Вітальня')).toBe('living');
    expect(detectRoomType('Передпокій')).toBe('hallway');
    expect(detectRoomType('Коридор')).toBe('corridor');
    expect(detectRoomType('Санвузол')).toBe('bathroom');
    expect(detectRoomType('Гардеробна')).toBe('storage');
    expect(detectRoomType('Що завгодно')).toBeNull();
  });

  it('переименование подхватывает тип', () => {
    const v = rect(createVariant(), 0, 0, 3000, 3000);
    const label = Object.values(v.roomLabels)[0];
    const v2 = renameRoomLabel(v, label.id, 'Спальня');
    expect(getDerived(v2).rooms[0].type).toBe('bedroom');
    expect(getDerived(v2).rooms[0].displayName).toBe('1. Спальня');
  });
});

describe('список комнат', () => {
  it('у каждой комнаты есть метка, номера идут по ручному порядку', () => {
    let v = rect(createVariant(), 0, 0, 3000, 3000);
    v = rect(v, 5000, 0, 8000, 3000);
    const [a, b] = getDerived(v).rooms;
    expect(a.labelId && b.labelId).toBeTruthy();
    v = moveRoomInOrder(v, b.labelId!, 0);
    const rooms = getDerived(v).rooms;
    expect(rooms[0].key).toBe(b.key);
    expect(rooms[0].number).toBe('1');
  });

  it('сортировка по площади', () => {
    let v = rect(createVariant(), 0, 0, 2000, 2000);
    v = rect(v, 5000, 0, 9000, 3000);
    const rooms = getDerived(v, 'area').rooms;
    expect(rooms[0].area).toBeGreaterThan(rooms[1].area);
  });
});

describe('условная граница и «входит в состав»', () => {
  it('граница делит комнату на две, общая площадь не меняется', () => {
    let v = rect(createVariant(), 0, 0, 6000, 3000);
    const before = getDerived(v).totalArea;
    v = ensureRoomLabels(addWall(v, { point: { x: 4000, y: 0 } }, { point: { x: 4000, y: 3000 } }, boundary));
    const d = getDerived(v);
    expect(d.rooms).toHaveLength(2);
    expect(d.totalArea).toBeCloseTo(before, 3);
    expect(areas(v).sort((a, b) => a - b)).toEqual([6, 12]);
  });

  it('часть комнаты показывается как «1а», основная — вместе с частью', () => {
    let v = rect(createVariant(), 0, 0, 6000, 3000);
    v = ensureRoomLabels(addWall(v, { point: { x: 4000, y: 0 } }, { point: { x: 4000, y: 3000 } }, boundary));
    const [main, part] = getDerived(v).rooms.sort((a, b) => b.area - a.area);
    v = updateRoomLabel(v, part.labelId!, { partOf: main.labelId, name: 'Гардеробна' });
    const rooms = getDerived(v).rooms;
    expect(rooms.map((r) => r.number)).toEqual(['1', '1а']);
    expect(rooms[0].totalArea / 1e6).toBeCloseTo(18, 6);
    expect(getDerived(v).totalArea / 1e6).toBeCloseTo(18, 6);
  });
});

describe('короба', () => {
  it('площадь короба вычитается, стена остаётся целой', () => {
    let v = rect(createVariant(), 0, 0, 3440, 3000);
    const wallsBefore = Object.keys(v.walls).length;
    v = addBox(v, { name: 'Короб', shape: 'rect', x: 585, y: 160, rotation: 0, width: 1170, depth: 320, points: [], height: null }).variant;
    const r = getDerived(v).rooms[0];
    expect(Object.keys(v.walls)).toHaveLength(wallsBefore);
    expect(r.area / 1e6).toBeCloseTo(3.44 * 3 - 1.17 * 0.32, 6);
  });
});

describe('поворот и толщина стен комнаты', () => {
  it('поворот на 90° сохраняет площадь и поворачивает мебель', () => {
    let v = rect(createVariant(), 0, 0, 4000, 2000);
    const plan = prepareRoomMove(v, { x: 2000, y: 1000 })!;
    v = finishRoomMove(plan, { delta: { x: 0, y: 0 }, angle: 90 });
    expect(areas(v)).toEqual([8]);
    const xs = Object.values(v.nodes).map((n) => n.x);
    // узлы стоят по внутренней грани: была 4000 по X — стала 2000
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(2000, 6);
  });

  it('новая толщина несущих не меняет внутренние размеры комнаты', () => {
    let v = rect(createVariant(), 0, 0, 4000, 3000);
    const { own } = roomWalls(v, getDerived(v).rooms[0].labelPoint);
    v = setRoomWallThickness(v, own, { bearing: 380 });
    expect(areas(v)).toEqual([12]);
    expect(Object.values(v.walls).every((w) => w.thickness === 380)).toBe(true);
  });

  it('общая стена с соседом определяется', () => {
    let v = rect(createVariant(), 0, 0, 4000, 3000);
    v = rect(v, 4000, 0, 7000, 3000);
    const room = getDerived(v).rooms.find((r) => r.labelPoint.x < 4000)!;
    const { shared } = roomWalls(v, room.labelPoint);
    expect(shared).toHaveLength(1);
  });
});

describe('удаление комнаты', () => {
  it('удаляются свои стены, мебель и название; общая стена остаётся у соседа', () => {
    let v = rect(createVariant(), 0, 0, 4000, 3000);
    v = rect(v, 4000, 0, 7000, 3000);
    const right = getDerived(v).rooms.find((r) => r.labelPoint.x > 4000)!;
    const left = getDerived(v).rooms.find((r) => r.labelPoint.x < 4000)!;
    const r = deleteRoom(v, right.labelPoint)!;
    v = ensureRoomLabels(r.variant);
    const rooms = getDerived(v).rooms;
    expect(rooms).toHaveLength(1);
    expect(rooms[0].area).toBeCloseTo(left.area, 3);
    expect(Object.keys(v.roomLabels)).toHaveLength(1);
  });
});

describe('короб: свободная часть стены и угол', () => {
  const box = { name: 'Короб', shape: 'rect' as const, x: 585, y: 160, rotation: 0, width: 1170, depth: 320, points: [], height: null };

  it('у стены 3440 с коробом 1170 в углу свободная часть — 2270', () => {
    const b = { ...box, id: 'b' };
    const segs = freeSegments({ x: 0, y: 0 }, { x: 3440, y: 0 }, [b]);
    expect(segs).toHaveLength(1);
    expect(segs[0][1].x - segs[0][0].x).toBeCloseTo(2270, 6);
  });

  it('короб в углу едет вместе с углом при изменении длины стены', () => {
    // комната 3440×3000, короб в правом верхнем углу
    let v = rect(createVariant(), 0, 0, 3440, 3000);
    v = addBox(v, { ...box, x: 3440 - 585 }).variant;
    const top = Object.values(v.walls).find((w) => v.nodes[w.startNodeId].y === 0 && v.nodes[w.endNodeId].y === 0)!;
    const longer = setWallLength(v, top.id, 4000, v.nodes[top.startNodeId].x === 0 ? 'start' : 'end');
    const moved = followBoxes(v, longer);
    const b = Object.values(moved.boxes)[0];
    expect(b.x).toBeCloseTo(4000 - 585, 6);
  });
});

describe('угол к углу', () => {
  it('комната у соседа выравнивается по ближайшему углу', () => {
    let v = rect(createVariant(), 0, 0, 4000, 3000);
    v = rect(v, 6000, 0, 9000, 3000);
    const plan = prepareRoomMove(v, { x: 7500, y: 1500 })!;
    const faces = exteriorFaces(plan.variant, new Set(plan.wallIds));
    // прижали к стене соседа, но на 40 мм ниже — углы совпадут
    const s = snapRoomDelta(plan.contour, faces, { x: -1800, y: 40 }, 60, [], roomCorners(plan));
    expect(s.delta.y).toBeCloseTo(0, 6);
    expect(s.corner).toBe(true);
  });

  it('без касания стен — угол к углу по диагонали', () => {
    let v = rect(createVariant(), 0, 0, 4000, 3000);
    v = rect(v, 6000, 5000, 9000, 8000);
    const plan = prepareRoomMove(v, { x: 7500, y: 6500 })!;
    const faces = exteriorFaces(plan.variant, new Set(plan.wallIds));
    // наружный угол (5800, 4800) к наружному углу соседа (4200, 3200) с промахом 30 мм
    const s = snapRoomDelta(plan.contour, faces, { x: -1600 + 30, y: -1600 + 20 }, 60, [], roomCorners(plan));
    expect(s.delta.x).toBeCloseTo(-1600, 6);
    expect(s.delta.y).toBeCloseTo(-1600, 6);
  });

  it('при рисовании точка прилипает к наружному углу стены', () => {
    const v = rect(createVariant(), 0, 0, 4000, 3000);
    const r = snapPoint({ x: 4190, y: -190 }, v, { grid: true, gridStep: 100, angle: false, objects: true, tolerance: 30 });
    expect(r.kind).toBe('corner');
    expect(r.point).toEqual({ x: 4200, y: -200 });
  });
});

describe('перенос условной границы', () => {
  it('концы скользят по стенам, комнаты остаются разделёнными без зазоров', () => {
    let v = rect(createVariant(), 0, 0, 6000, 3000);
    v = ensureRoomLabels(addWall(v, { point: { x: 4000, y: 0 } }, { point: { x: 4000, y: 3000 } }, boundary));
    const b = Object.values(v.walls).find((w) => w.kind === 'virtual')!;
    const r = slideBoundary(v, b.id, { x: 500, y: 0 });
    expect(r.hosted).toHaveLength(2);
    v = settle(r.variant);
    expect(areas(v).sort((x, y) => x - y)).toEqual([4.5, 13.5]);
    // стены по краям снова целые (Т-стыки на старом месте зажили)
    expect(Object.values(v.walls).filter((w) => w.kind !== 'virtual')).toHaveLength(6);
  });
});

import { describe, expect, it } from 'vitest';
import { createVariant } from '../model/factory';
import {
  addPolyline,
  addWall,
  deleteWalls,
  exteriorFaces,
  finishRoomMove,
  moveWalls,
  prepareRoomMove,
  roomMoveCollides,
  rectangleCorners,
  setWallAngle,
  setWallLength,
  wallAngleDeg,
  type WallProps,
} from '../model/ops';
import type { Point, Variant } from '../model/types';
import { getDerived } from './derived';
import { computeWallGeometry } from './walls/joints';
import { interiorPoint, pointInPolygon, signedArea, simplifyPolygon } from './polygon';
import { findRooms } from './walls/rooms';
import { snapRoomDelta } from './walls/roomSnap';
import { segmentIntersection } from './segment';
import { snapPoint } from './snap';

const bearingIn: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const partitionCenter: WallProps = { thickness: 100, kind: 'partition', alignment: 'center', height: 2700 };

const ref = (x: number, y: number) => ({ point: { x, y } });

function rect(v: Variant, x1: number, y1: number, x2: number, y2: number, props = bearingIn): Variant {
  const pts = rectangleCorners({ x: x1, y: y1 }, { x: x2, y: y2 });
  return addPolyline(v, pts.map((p) => ({ point: p })), true, props);
}

const near = (a: Point, b: Point, eps = 1e-6) => Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps;
const containsPoint = (poly: Point[], p: Point) => poly.some((q) => near(q, p));

describe('многоугольники', () => {
  it('площадь и ориентация', () => {
    const sq = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(signedArea(sq)).toBe(100);
    expect(signedArea([...sq].reverse())).toBe(-100);
  });

  it('точка внутри Г-образного контура', () => {
    const L = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(pointInPolygon(interiorPoint(L), L)).toBe(true);
  });

  it('упрощение убирает точки на прямой', () => {
    const poly = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(simplifyPolygon(poly)).toHaveLength(4);
  });

  it('пересечение отрезков', () => {
    const hit = segmentIntersection({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: -5 }, { x: 5, y: 5 });
    expect(hit?.point).toEqual({ x: 5, y: 0 });
    expect(segmentIntersection({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 1 }, { x: 10, y: 1 })).toBeNull();
  });
});

describe('стыки стен', () => {
  it('угол L: внешние грани сходятся в одной точке', () => {
    // стены по внутренней грани, толщина наружу
    let v = createVariant();
    v = addPolyline(v, [ref(0, 0), ref(3000, 0), ref(3000, 2000)], false, bearingIn);
    const g = computeWallGeometry(v);
    const walls = [...g.walls.values()];
    expect(walls).toHaveLength(2);
    const [w1, w2] = walls;
    // Внешний угол — (3200, -200), внутренний — (3000, 0): общие у обеих стен
    expect(containsPoint(w1.polygon, { x: 3200, y: -200 })).toBe(true);
    expect(containsPoint(w2.polygon, { x: 3200, y: -200 })).toBe(true);
    expect(containsPoint(w1.polygon, { x: 3000, y: 0 })).toBe(true);
    expect(containsPoint(w2.polygon, { x: 3000, y: 0 })).toBe(true);
  });

  it('T-стык: перегородка, заканчивающаяся на стене, делит её узлом', () => {
    let v = createVariant();
    v = addWall(v, ref(0, 0), ref(4000, 0), partitionCenter);
    v = addWall(v, ref(2000, 0), ref(2000, 3000), partitionCenter);
    expect(Object.keys(v.walls)).toHaveLength(3);
    const g = computeWallGeometry(v);
    const hub = g.nodeEdges.get(Object.values(v.nodes).find((n) => n.x === 2000 && n.y === 0)!.id)!;
    expect(hub).toHaveLength(3);
    // грань ножки упирается в грань основной стены (y = 50)
    const stem = [...g.walls.values()].find((w) => w.a.x === 2000 && w.b.x === 2000)!;
    const ys = stem.polygon.map((p) => p.y).sort((a, b) => a - b);
    expect(ys[0]).toBeCloseTo(50);
    expect(g.hubs).toHaveLength(1);
  });

  it('пересечение двух стен создаёт общий узел', () => {
    let v = createVariant();
    v = addWall(v, ref(0, 0), ref(4000, 0), partitionCenter);
    v = addWall(v, ref(2000, -2000), ref(2000, 2000), partitionCenter);
    expect(Object.keys(v.walls)).toHaveLength(4);
    expect(Object.keys(v.nodes)).toHaveLength(5);
  });

  it('удаление ножки T сливает стену обратно в одну', () => {
    let v = createVariant();
    v = addWall(v, ref(0, 0), ref(4000, 0), partitionCenter);
    v = addWall(v, ref(2000, 0), ref(2000, 3000), partitionCenter);
    const stem = Object.values(v.walls).find((w) => v.nodes[w.endNodeId].y === 3000 || v.nodes[w.startNodeId].y === 3000)!;
    v = deleteWalls(v, [stem.id]);
    expect(Object.keys(v.walls)).toHaveLength(1);
    expect(Object.keys(v.nodes)).toHaveLength(2);
  });

  it('наложение стены на существующую не создаёт дубликатов', () => {
    let v = createVariant();
    v = addWall(v, ref(0, 0), ref(1000, 0), partitionCenter);
    v = addWall(v, ref(500, 0), ref(1500, 0), partitionCenter);
    expect(Object.keys(v.walls)).toHaveLength(3);
  });
});

describe('поиск комнат и площади', () => {
  it('прямоугольник 4×3 м по внутренней грани — 12 м²', () => {
    const v = rect(createVariant(), 0, 0, 4000, 3000);
    const d = getDerived(v);
    expect(d.rooms).toHaveLength(1);
    expect(d.rooms[0].area / 1e6).toBeCloseTo(12, 6);
    expect(d.totalArea / 1e6).toBeCloseTo(12, 6);
  });

  it('направление рисования прямоугольника не влияет на площадь', () => {
    const v = rect(createVariant(), 4000, 3000, 0, 0);
    expect(getDerived(v).rooms[0].area / 1e6).toBeCloseTo(12, 6);
  });

  it('стены по оси: площадь считается по внутренним граням', () => {
    // оси 4000×3000, толщина 200 → чистовая 3800×2800
    const v = rect(createVariant(), 0, 0, 4000, 3000, { ...bearingIn, alignment: 'center' });
    expect(getDerived(v).rooms[0].area / 1e6).toBeCloseTo(3.8 * 2.8, 6);
  });

  it('перегородка делит комнату на две, общая площадь = сумма', () => {
    let v = rect(createVariant(), 0, 0, 6000, 3000);
    v = addWall(v, ref(3000, 0), ref(3000, 3000), partitionCenter);
    const d = getDerived(v);
    expect(d.rooms).toHaveLength(2);
    const areas = d.rooms.map((r) => r.area / 1e6).sort();
    expect(areas[0]).toBeCloseTo(2.95 * 3, 6);
    expect(areas[1]).toBeCloseTo(2.95 * 3, 6);
    expect(d.totalArea / 1e6).toBeCloseTo(5.9 * 3, 6);
  });

  it('стена-обрубок внутри комнаты вычитает свою площадь', () => {
    let v = rect(createVariant(), 0, 0, 4000, 3000);
    v = addWall(v, ref(2000, 0), ref(2000, 1000), partitionCenter);
    const d = getDerived(v);
    expect(d.rooms).toHaveLength(1);
    // 12 м² − 0,1 × 1,0 м
    expect(d.rooms[0].area / 1e6).toBeCloseTo(12 - 0.1, 6);
  });

  it('отдельная колонна внутри комнаты вычитается как остров', () => {
    let v = rect(createVariant(), 0, 0, 4000, 3000);
    v = addWall(v, ref(1000, 1500), ref(2000, 1500), partitionCenter);
    const d = getDerived(v);
    expect(d.rooms).toHaveLength(1);
    expect(d.rooms[0].holes).toHaveLength(1);
    expect(d.rooms[0].area / 1e6).toBeCloseTo(12 - 0.1, 6);
  });

  it('незамкнутая ломаная — комнат нет', () => {
    const v = addPolyline(createVariant(), [ref(0, 0), ref(3000, 0), ref(3000, 3000)], false, bearingIn);
    expect(findRooms(v, computeWallGeometry(v))).toHaveLength(0);
  });

  it('Г-образная комната', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 2000 },
      { x: 2000, y: 2000 },
      { x: 2000, y: 4000 },
      { x: 0, y: 4000 },
    ];
    const v = addPolyline(createVariant(), pts.map((p) => ({ point: p })), true, bearingIn);
    expect(getDerived(v).rooms[0].area / 1e6).toBeCloseTo(12, 6);
  });
});

describe('правка отдельной стены', () => {
  const nodeAt = (v: Variant, x: number, y: number) => Object.values(v.nodes).find((n) => Math.abs(n.x - x) < 1e-6 && Math.abs(n.y - y) < 1e-6);
  const wallBetween = (v: Variant, a: Point, b: Point) =>
    Object.values(v.walls).find((w) => {
      const s = v.nodes[w.startNodeId];
      const e = v.nodes[w.endNodeId];
      return (near(s, a) && near(e, b)) || (near(s, b) && near(e, a));
    })!;

  it('длина от конца B: точка B на месте, A сдвигается', () => {
    let v = addWall(createVariant(), ref(0, 0), ref(3000, 0), partitionCenter);
    const w = Object.values(v.walls)[0];
    v = setWallLength(v, w.id, 2000, 'end');
    expect(nodeAt(v, 1000, 0)).toBeTruthy();
    expect(nodeAt(v, 3000, 0)).toBeTruthy();
  });

  it('длина от центра: оба конца сдвигаются поровну', () => {
    let v = addWall(createVariant(), ref(0, 0), ref(3000, 0), partitionCenter);
    v = setWallLength(v, Object.keys(v.walls)[0], 2000, 'center');
    expect(nodeAt(v, 500, 0)).toBeTruthy();
    expect(nodeAt(v, 2500, 0)).toBeTruthy();
  });

  it('угол вокруг точки A', () => {
    let v = addWall(createVariant(), ref(0, 0), ref(3000, 0), partitionCenter);
    const id = Object.keys(v.walls)[0];
    expect(wallAngleDeg(v, id)).toBeCloseTo(0);
    v = setWallAngle(v, id, 90, 'start');
    // 90° — вверх, т.е. в сторону −Y на экране
    expect(nodeAt(v, 0, -3000)).toBeTruthy();
    expect(wallAngleDeg(v, id)).toBeCloseTo(90);
  });

  it('отсоединённая стена двигается, соседние остаются на месте', () => {
    let v = rect(createVariant(), 0, 0, 4000, 3000);
    const right = wallBetween(v, { x: 4000, y: 0 }, { x: 4000, y: 3000 });
    v = moveWalls(v, [right.id], { x: 1000, y: 0 }, true);
    // верхняя и нижняя стены не удлинились
    expect(wallBetween(v, { x: 0, y: 0 }, { x: 4000, y: 0 })).toBeTruthy();
    expect(wallBetween(v, { x: 5000, y: 0 }, { x: 5000, y: 3000 })).toBeTruthy();
    expect(getDerived(v).rooms).toHaveLength(0);
  });

  it('без отсоединения соседние стены тянутся за стеной', () => {
    let v = rect(createVariant(), 0, 0, 4000, 3000);
    const right = wallBetween(v, { x: 4000, y: 0 }, { x: 4000, y: 3000 });
    v = moveWalls(v, [right.id], { x: 1000, y: 0 }, false);
    expect(getDerived(v).rooms[0].area / 1e6).toBeCloseTo(15, 6);
  });

  it('отсоединение ножки T сливает основную стену обратно', () => {
    let v = addWall(createVariant(), ref(0, 0), ref(4000, 0), partitionCenter);
    v = addWall(v, ref(2000, 0), ref(2000, 3000), partitionCenter);
    const stem = wallBetween(v, { x: 2000, y: 0 }, { x: 2000, y: 3000 });
    v = moveWalls(v, [stem.id], { x: 500, y: 500 }, true);
    expect(wallBetween(v, { x: 0, y: 0 }, { x: 4000, y: 0 })).toBeTruthy();
    expect(wallBetween(v, { x: 2500, y: 500 }, { x: 2500, y: 3500 })).toBeTruthy();
  });
});

describe('перенос комнаты целиком', () => {
  const areas = (v: Variant) =>
    getDerived(v)
      .rooms.map((r) => Math.round(r.area / 1e4) / 100)
      .sort((a, b) => a - b);

  it('комната с общей стеной отрывается: у обеих комнат остаются стены и площади', () => {
    // A 4×3 м, B 3×3 м нарисована от угла A — стена между ними общая
    let v = rect(createVariant(), 0, 0, 4000, 3000);
    v = rect(v, 4000, 0, 7000, 3000);
    expect(areas(v)).toEqual([8.4, 12]); // B: (3000−200)×3000
    const plan = prepareRoomMove(v, { x: 5500, y: 1500 })!;
    v = finishRoomMove(plan, { x: 3000, y: 0 });
    const rooms = getDerived(v).rooms;
    expect(rooms).toHaveLength(2);
    expect(areas(v)).toEqual([8.4, 12]);
  });

  it('примагничивание: внутренняя грань комнаты ложится на наружную грань соседа', () => {
    let v = rect(createVariant(), 0, 0, 4000, 3000);
    v = rect(v, 6000, 0, 9000, 3000);
    const plan = prepareRoomMove(v, { x: 7500, y: 1500 })!;
    const faces = exteriorFaces(plan.variant, new Set(plan.wallIds));
    // тянем B влево почти вплотную: внутренняя грань B (x=6000) должна встать на x=4200
    const snap = snapRoomDelta(plan.contour, faces, { x: -1790, y: 0 }, 50);
    expect(snap.faces).toHaveLength(1);
    expect(snap.delta.x).toBeCloseTo(-1800, 6);
    // вдоль стены двигается свободно, прилегание сохраняется
    const slide = snapRoomDelta(plan.contour, faces, { x: -1790, y: 1000 }, 50);
    expect(slide.delta.x).toBeCloseTo(-1800, 6);
    expect(slide.delta.y).toBeCloseTo(1000, 6);
    v = finishRoomMove(plan, snap.delta);
    expect(areas(v)).toEqual([9, 12]);
  });

  it('упор: протащенная внутрь соседа комната останавливается у его стены', () => {
    let v = rect(createVariant(), 0, 0, 4000, 3000);
    v = rect(v, 6000, 0, 9000, 3000);
    const plan = prepareRoomMove(v, { x: 7500, y: 1500 })!;
    const faces = exteriorFaces(plan.variant, new Set(plan.wallIds));
    const snap = snapRoomDelta(plan.contour, faces, { x: -2600, y: 0 }, 50);
    expect(snap.delta.x).toBeCloseTo(-1800, 6);
    expect(roomMoveCollides(plan, snap.delta)).toBe(false);
    expect(roomMoveCollides(plan, { x: -3000, y: 0 })).toBe(true);
  });

  it('примкнувшая стена принимает толщину соседней — стены совпадают', () => {
    let v = rect(createVariant(), 0, 0, 4000, 3000);
    v = rect(v, 6000, 0, 9000, 3000, { ...bearingIn, thickness: 100, kind: 'partition' });
    const plan = prepareRoomMove(v, { x: 7500, y: 1500 })!;
    v = finishRoomMove(plan, { x: -1800, y: 0 });
    const left = Object.values(v.walls).find((w) => {
      const a = v.nodes[w.startNodeId];
      const b = v.nodes[w.endNodeId];
      return Math.abs(a.x - 4200) < 1e-6 && Math.abs(b.x - 4200) < 1e-6;
    })!;
    expect(left.thickness).toBe(200);
    expect(areas(v)).toEqual([9, 12]);
  });
});

describe('привязки', () => {
  const opt = { grid: true, gridStep: 100, angle: true, objects: true, tolerance: 50 };

  it('к сетке', () => {
    const r = snapPoint({ x: 1234, y: 5678 }, createVariant(), { ...opt, objects: false, angle: false });
    expect(r.point).toEqual({ x: 1200, y: 5700 });
  });

  it('к узлу важнее сетки', () => {
    const v = addWall(createVariant(), ref(1010, 0), ref(2000, 0), partitionCenter);
    const r = snapPoint({ x: 1030, y: 20 }, v, opt);
    expect(r.kind).toBe('node');
    expect(r.point).toEqual({ x: 1010, y: 0 });
  });

  it('к углу 45° от предыдущей точки', () => {
    const r = snapPoint({ x: 1000, y: 1040 }, createVariant(), { ...opt, objects: false, anchor: { x: 0, y: 0 } });
    expect(r.kind).toBe('angle');
    expect(r.point.x).toBeCloseTo(r.point.y, 6);
  });
});

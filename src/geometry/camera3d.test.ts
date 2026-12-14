import { describe, expect, it } from 'vitest';
import { azimuthOf, ISO_ELEVATION, ISO_POLAR, isoDir, relativeDir, roomFrame, roomSideLook, SIDE_DIRS, wallLook, wallSide, wallView } from './camera3d';
import { pointInPolygon } from './polygon';

const deg = (r: number) => (r * 180) / Math.PI;

describe('изометрия: наклон постоянный при любом повороте', () => {
  it('наклон 35,26° (полярный 54,74°), классическое направление — диагональ куба', () => {
    expect(deg(ISO_ELEVATION)).toBeCloseTo(35.264, 2);
    expect(deg(ISO_POLAR)).toBeCloseTo(54.736, 2);
    const d = isoDir(-Math.PI / 4);
    expect(Math.abs(d[0])).toBeCloseTo(Math.abs(d[1]), 6);
    expect(Math.abs(d[2])).toBeCloseTo(Math.abs(d[1]), 6);
  });
  it('полный оборот: на каждом азимуте тот же наклон, азимут читается обратно', () => {
    for (let a = -180; a < 180; a += 15) {
      const d = isoDir((a * Math.PI) / 180);
      expect(deg(Math.asin(d[1]))).toBeCloseTo(35.264, 3);
      expect(deg(azimuthOf(d))).toBeCloseTo(a, 6);
    }
  });
});

describe('ракурсы относительно предмета и стены', () => {
  it('«спереди» у повёрнутого на 90° шкафа — со стороны его фасада, «слева» — с его левого бока', () => {
    const f = relativeDir(SIDE_DIRS.front, 90);
    expect(f[0]).toBeCloseTo(-1);
    expect(f[2]).toBeCloseTo(0);
    const l = relativeDir(SIDE_DIRS.left, 90);
    expect(l[0]).toBeCloseTo(0);
    expect(l[2]).toBeCloseTo(-1);
    // без поворота — глобальные оси
    expect(relativeDir(SIDE_DIRS.back, 0)).toEqual([0, 0, -1]);
  });
  it('на стену: центр — середина, взгляд по нормали с той стороны, где камера', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 4000, y: 0 };
    const below = wallView(a, b, wallSide(a, b, { x: 2000, y: 1500 }));
    expect(below.center).toEqual({ x: 2000, y: 0 });
    expect(below.width).toBe(4000);
    expect(below.dir[2]).toBeCloseTo(1); // камера со стороны y > 0 (мир z > 0)
    const above = wallView(a, b, wallSide(a, b, { x: 2000, y: -1500 }));
    expect(above.dir[2]).toBeCloseTo(-1);
  });
});

describe('«Выбранная комната»: оси комнаты и виды изнутри', () => {
  const rect = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }];
  it('прямоугольник по осям плана: «спереди» — на дальнюю (верхнюю) стену, камера у ближней, внутри', () => {
    const f = roomFrame(rect);
    expect(f.angle).toBeCloseTo(0);
    const front = roomSideLook(f, 'front');
    expect(front.target.x).toBeCloseTo(2000);
    expect(front.target.y).toBeCloseTo(0);
    expect(front.look.y).toBeCloseTo(-1);
    expect(front.depth).toBe(3000);
    expect(front.width).toBe(4000);
    const left = roomSideLook(f, 'left');
    expect(left.target.x).toBeCloseTo(0);
    expect(left.target.y).toBeCloseTo(1500);
    expect(left.look.x).toBeCloseTo(-1);
    expect(roomSideLook(f, 'right').look.x).toBeCloseTo(1);
    expect(roomSideLook(f, 'back').target.y).toBeCloseTo(3000);
  });
  it('комната, повёрнутая на 30°: оси — по её стенам, а не по квартире', () => {
    const a = (30 * Math.PI) / 180;
    const rot = rect.map((q) => ({ x: q.x * Math.cos(a) - q.y * Math.sin(a), y: q.x * Math.sin(a) + q.y * Math.cos(a) }));
    const f = roomFrame(rot);
    expect((f.angle * 180) / Math.PI).toBeCloseTo(30, 4);
    expect(f.uMax - f.uMin).toBeCloseTo(4000);
    expect(f.wMax - f.wMin).toBeCloseTo(3000);
  });
  it('на выбранную стену — изнутри комнаты, камера у противоположной стороны', () => {
    const inside = (q: { x: number; y: number }) => pointInPolygon(q, rect);
    const l = wallLook({ x: 4000, y: 0 }, { x: 4000, y: 3000 }, rect, { x: 9000, y: 0 }, inside);
    expect(l.look.x).toBeCloseTo(1); // смотрим на правую стену изнутри, хотя камера снаружи справа
    expect(l.depth).toBe(4000);
  });
});

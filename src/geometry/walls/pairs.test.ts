import { describe, expect, it } from 'vitest';
import { createVariant } from '../../model/factory';
import {
  addPolyline,
  deleteWallPairs,
  rectangleCorners,
  setRoomName,
  setWallStep,
  splitWallAt,
  updateWalls,
  type WallProps,
} from '../../model/ops';
import type { Id, Variant } from '../../model/types';
import { getDerived } from '../derived';
import { visibleFaceSegments } from './faceVisibility';
import { computeWallGeometry } from './joints';
import { partnersOf, wallPairs } from './pairs';
import { dist } from '../vec';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'right', height: 2500 };
const rect = (v: Variant, x1: number, y1: number, x2: number, y2: number, p: WallProps = bearing) =>
  addPolyline(v, rectangleCorners({ x: x1, y: y1 }, { x: x2, y: y2 }).map((point) => ({ point })), true, p);
const areas = (v: Variant) => getDerived(v).rooms.map((r) => Math.round(r.area / 1e4) / 100).sort((a, b) => a - b);
const wallAt = (v: Variant, x: number, y: number): Id => {
  const w = Object.values(v.walls).find((w) => {
    const a = v.nodes[w.startNodeId];
    const b = v.nodes[w.endNodeId];
    return Math.abs(dist(a, { x, y }) + dist({ x, y }, b) - dist(a, b)) < 0.5;
  });
  if (!w) throw new Error(`нет стены в ${x},${y}`);
  return w.id;
};

// Комната A 4000×3000; комната B нарисована от наружной грани A (x = 4200) — у B своя стена, наложенная на стену A.
const twoRooms = (bTop = 0, bKind: WallProps = bearing) => rect(rect(createVariant(), 0, 0, 4000, 3000), 4200, bTop, 7000, 3000, bKind);

describe('связанные пары стен', () => {
  it('наложенные стены соседних комнат находятся как пара, соседние по прямой — нет', () => {
    const v = twoRooms();
    const pairs = wallPairs(v);
    expect(pairs).toHaveLength(1);
    const a = wallAt(v, 4000, 1500);
    const b = wallAt(v, 4200, 1500);
    expect(partnersOf(v, a)).toEqual([b]);
    expect(pairs[0].onA[1] - pairs[0].onA[0]).toBeCloseTo(3000, 6);
  });

  it('пара у стен разного типа и толщины (несущая и перегородка)', () => {
    const v = twoRooms(0, { ...partition, thickness: 100 });
    // перегородка B (4100…4200) лежит внутри несущей A (4000…4200)
    expect(wallPairs(v)).toHaveLength(1);
  });

  it('частичное наложение: участок — общая часть', () => {
    const v = twoRooms(1000);
    const p = wallPairs(v)[0];
    expect(p.onA[1] - p.onA[0]).toBeCloseTo(2000, 6);
    expect(p.onB[1] - p.onB[0]).toBeCloseTo(2000, 6);
  });

  it('видна большая толщина: грань B внутри стены A не рисуется', () => {
    const v = twoRooms(0, { ...partition, thickness: 100 });
    const g = computeWallGeometry(v);
    const faces = visibleFaceSegments(g);
    const b = wallAt(v, 4200, 1500);
    // у B внутренняя (в комнату A) грань на x = 4100 — внутри A, не видна
    const seg = [...faces.get(b)!.min, ...faces.get(b)!.max];
    expect(seg.every(([p, q]) => Math.abs(p.x - 4100) > 1 || Math.abs(q.x - 4100) > 1)).toBe(true);
  });

  it('«Удалить общую стену»: пара удалена, комнаты объединены, название у большей', () => {
    let v = twoRooms();
    v = setRoomName(v, null, { x: 2000, y: 1500 }, 'Кухня');
    v = setRoomName(v, null, { x: 5600, y: 1500 }, 'Вітальня');
    v = deleteWallPairs(v, [wallAt(v, 4000, 1500)]);
    expect(wallPairs(v)).toHaveLength(0);
    // 12 + 8,4 + полоса 0,2 × 3
    expect(areas(v)).toEqual([21]);
    const names = Object.values(v.roomLabels).map((l) => l.name);
    expect(names).toEqual(['Кухня']);
  });

  it('частичное наложение: удаляется только общий участок, остаток стены A на месте', () => {
    let v = twoRooms(1000);
    v = deleteWallPairs(v, [wallAt(v, 4200, 2000)]);
    // 12 + 2,8 × 2 + полоса 0,2 × 2
    expect(areas(v)).toEqual([18]);
    expect(() => wallAt(v, 4000, 500)).not.toThrow();
  });

  it('стена без пары удаляется целиком, как раньше', () => {
    let v = rect(createVariant(), 0, 0, 4000, 3000);
    v = deleteWallPairs(v, [wallAt(v, 4000, 1500)]);
    expect(Object.keys(v.walls)).toHaveLength(3);
  });
});

describe('ступенька толщины вдоль стены', () => {
  // стена 100, потом 200: верхняя стена разделена в x = 2000, правый участок толще
  const stepped = () => {
    let v = rect(createVariant(), 0, 0, 4000, 3000, partition);
    v = splitWallAt(v, wallAt(v, 1000, 0), { x: 2000, y: 0 }).variant;
    return updateWalls(v, [wallAt(v, 3000, 0)], { thickness: 200 });
  };
  const capAt2000 = (v: Variant) => {
    const faces = visibleFaceSegments(computeWallGeometry(v));
    return [...faces.values()].flatMap((f) => f.caps).filter(([p, q]) => Math.abs(p.x - 2000) < 0.01 && Math.abs(q.x - 2000) < 0.01);
  };

  it('по умолчанию наружу: площадь комнаты прежняя, торец ступеньки виден точно (100 мм)', () => {
    const v = stepped();
    expect(areas(v)).toEqual([12]);
    const caps = capAt2000(v);
    expect(caps).toHaveLength(1);
    expect(dist(caps[0][0], caps[0][1])).toBeCloseTo(100, 6);
    expect(Math.min(caps[0][0].y, caps[0][1].y)).toBeCloseTo(-200, 6);
  });

  it('внутрь: наружные грани заподлицо, лишние 100 мм уходят в комнату', () => {
    let v = stepped();
    const id = wallAt(v, 3000, 0);
    v = setWallStep(v, id, true);
    const g = computeWallGeometry(v).walls.get(id)!;
    const ys = g.polygon.map((p) => p.y);
    expect(Math.min(...ys)).toBeCloseTo(-100, 6);
    expect(Math.max(...ys)).toBeCloseTo(100, 6);
    // 12 − 2 × 0,1
    expect(areas(v)).toEqual([11.8]);
    const caps = capAt2000(v);
    expect(caps).toHaveLength(1);
    expect(Math.max(caps[0][0].y, caps[0][1].y)).toBeCloseTo(100, 6);
    // новая толщина — ступенька внутрь держится
    v = updateWalls(v, [id], { thickness: 300 });
    const ys2 = computeWallGeometry(v).walls.get(id)!.polygon.map((p) => p.y);
    expect(Math.min(...ys2)).toBeCloseTo(-100, 6);
    expect(Math.max(...ys2)).toBeCloseTo(200, 6);
    // обратно наружу
    v = setWallStep(v, id, false);
    expect(v.walls[id].offset).toBeUndefined();
    expect(areas(v)).toEqual([12]);
  });
});

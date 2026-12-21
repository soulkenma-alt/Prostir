// Поворот мебели при стенах не под 90°: поворот группы, прилипание к направлению стены, «параллельно стене»,
// привязка к косой стене при переносе, клин-зазор в непрямом углу.
import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../model/catalog';
import { createVariant } from '../../model/factory';
import { furnitureFromCatalog, rotateFurnitureAround } from '../../model/items';
import { addPolyline } from '../../model/ops';
import type { FurnitureItem, Point, Variant } from '../../model/types';
import { getDerived } from '../derived';
import { furnitureWallGaps, groupBounds, parallelDelta, snapRotation, wallDirections } from './furnitureRotate';
import { snapFurniture, wallSnapLines } from './furnitureSnap';

const props = { thickness: 100, kind: 'partition' as const, alignment: 'left' as const, height: 2700 };
const item = (type: string, p: Partial<FurnitureItem>): FurnitureItem => ({ ...furnitureFromCatalog(CATALOG.find((c) => c.type === type)!, { x: 0, y: 0 }, 0), id: `i-${type}-${Math.random()}`, ...p });
const T5 = Math.tan((5 * Math.PI) / 180);

describe('поворот группы', () => {
  it('вокруг общего центра: расстояние между предметами и их взаимный угол сохраняются', () => {
    const a = item('wardrobe', { x: 0, y: 0, rotation: 0 });
    const b = item('wardrobe', { x: 1000, y: 0, rotation: 0 });
    const v: Variant = { ...createVariant(), furniture: { [a.id]: a, [b.id]: b } };
    const c = groupBounds([a, b])!.center;
    const r = rotateFurnitureAround(v, [a.id, b.id], 30, c);
    const A = r.furniture[a.id];
    const B = r.furniture[b.id];
    expect(Math.hypot(B.x - A.x, B.y - A.y)).toBeCloseTo(1000, 5);
    expect(A.rotation).toBeCloseTo(30, 6);
    expect(B.rotation).toBeCloseTo(30, 6);
    expect(Math.atan2(B.y - A.y, B.x - A.x) * (180 / Math.PI)).toBeCloseTo(30, 5);
    expect((A.x + B.x) / 2).toBeCloseTo(c.x, 5);
  });
});

describe('направления стен', () => {
  it('стена под 30°: угол прилипает в пределах 3° (с точностью до 90°); «параллельно» — наименьший поворот', () => {
    const v = addPolyline(createVariant(), [{ point: { x: 0, y: 0 } }, { point: { x: 4000, y: 4000 * Math.tan(Math.PI / 6) } }], false, props);
    const dirs = wallDirections(getDerived(v).geom);
    expect(dirs.some((d) => Math.abs(d - 30) < 1e-6)).toBe(true);
    expect(snapRotation(28, dirs, 3)).toBeCloseTo(30, 6);
    expect(snapRotation(118.5, dirs, 3)).toBeCloseTo(120, 6); // боком к стене — тоже вдоль неё
    expect(snapRotation(20, dirs, 3)).toBeNull();
    expect(parallelDelta(0, { x: 0, y: 0 }, { x: 4000, y: 4000 * Math.tan(Math.PI / 6) })).toBeCloseTo(30, 6);
    expect(parallelDelta(90, { x: 0, y: 0 }, { x: 4000, y: 4000 * Math.tan(Math.PI / 6) })).toBeCloseTo(30, 6); // 90 → 120, а не к 30
  });
});

describe('привязка к косой стене при переносе', () => {
  const wallV = () => addPolyline(createVariant(), [{ point: { x: 0, y: 0 } }, { point: { x: 4000, y: 4000 * Math.tan(Math.PI / 6) } }], false, props);
  const faceTowards = (v: Variant, n: Point) => wallSnapLines(getDerived(v).geom).find((l) => l.wall && l.out.x * n.x + l.out.y * n.y > 0.5)!;

  it('спинкой: стена под 30° к предмету — разворачивается к ней спинкой (раньше ловилось только до 25°)', () => {
    const v = wallV();
    const out = { x: -0.5, y: Math.sqrt(3) / 2 };
    const face = faceTowards(v, out);
    const f = item('wardrobe', { rotation: 0 });
    const mid = { x: (face.a.x + face.b.x) / 2, y: (face.a.y + face.b.y) / 2 };
    const at = { x: mid.x + face.out.x * (f.depth / 2 + 5), y: mid.y + face.out.y * (f.depth / 2 + 5) };
    const r = snapFurniture({ ...f, ...at }, wallSnapLines(getDerived(v).geom), 30);
    expect(r.rotation).toBeCloseTo(30, 4);
  });

  it('боком: предмет стоит торцом к косой стене — поворачивается вдоль неё, тем же боком', () => {
    const v = wallV();
    const out = { x: -0.5, y: Math.sqrt(3) / 2 };
    const face = faceTowards(v, out);
    // повёрнут на 90° (бок — к стене), стена отклонена на 30° от его оси
    const f = item('wardrobe', { rotation: 90, width: 1000 });
    const mid = { x: (face.a.x + face.b.x) / 2, y: (face.a.y + face.b.y) / 2 };
    const at = { x: mid.x + face.out.x * (f.width / 2 + 5), y: mid.y + face.out.y * (f.width / 2 + 5) };
    const r = snapFurniture({ ...f, ...at }, wallSnapLines(getDerived(v).geom), 30);
    expect(r.rotation).toBeCloseTo(120, 4);
  });
});

describe('клин-зазор в непрямом углу', () => {
  // комната 4000×3000, правая стена отклонена на 5° (угол 95° у верхнего правого угла)
  const room = () =>
    addPolyline(
      createVariant(),
      [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000 + 3000 * T5, y: 3000 }, { x: 0, y: 3000 }].map((point) => ({ point })),
      true,
      props,
    );

  it('шкаф спинкой к стене, боком к косой — зазор справа от ~0 до глубина·tg5°', () => {
    const v = room();
    const g = getDerived(v).geom;
    const north = wallSnapLines(g).filter((l) => l.wall && l.out.y > 0.99).sort((a, b) => a.a.y - b.a.y)[0];
    const f = item('wardrobe', { rotation: 0 });
    const y = north.a.y + f.depth / 2;
    // правый задний угол — вплотную к правой стене
    const east = wallSnapLines(g).filter((l) => l.wall && l.out.x < -0.9).sort((a, b) => b.a.x - a.a.x)[0]; // внутренняя грань правой стены (не наружная левой)
    const xAt = (yy: number) => east.a.x + ((east.b.x - east.a.x) * (yy - east.a.y)) / (east.b.y - east.a.y);
    const x = xAt(y - f.depth / 2) - f.width / 2;
    const gaps = furnitureWallGaps(g, { ...f, x, y });
    const right = gaps.find((q) => q.side === 'right')!;
    expect(right).toBeDefined();
    expect(right.min).toBeLessThan(1);
    expect(right.max).toBeCloseTo(f.depth * T5, 0);
    expect(right.angle).toBeCloseTo(5, 1);
    expect(gaps.find((q) => q.side === 'back')).toBeUndefined(); // спинка прилегает параллельно — не клин
  });

  it('далеко от косой стены (> 300 мм) — зазор не показывается', () => {
    const v = room();
    const f = item('wardrobe', { rotation: 0, x: 1500, y: 300 });
    expect(furnitureWallGaps(getDerived(v).geom, f).filter((q) => q.side === 'right')).toHaveLength(0);
  });
});

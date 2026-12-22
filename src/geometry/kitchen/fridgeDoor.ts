// Открывание двери холодильника в обрамлении: до какого угла дверь (с ручкой) поворачивается, не задевая боковины
// обрамления, стены, короба и соседнюю мебель. Сравнение с нужным углом двери и с углом, при котором выдвигаются ящики.
// Без React и Konva.
import { isPassive } from '../families';
import { boxObstacles, boxOnFloor } from '../walls/boxes';
import { getDerived } from '../derived';
import { convexOverlap, toWorld } from '../furniture/furniture';
import { furniturePieces } from '../furniture/furnitureShape';
import { cabinetOf, frameOf } from '../../model/cabinet';
import { doorPolys, fridgeAngles, fridgeHinge } from '../../model/fridgeFit';
import { isSolidWall } from '../../model/wallKind';
import type { FurnitureItem, Point, Variant } from '../../model/types';

export interface DoorCheck {
  /** Наибольший свободный угол, ° (180 — ничто не мешает). */
  max: number;
  need: { door: number; drawers: number };
  /** Что мешает (на первом недоступном угле). */
  blocker?: string;
  status: 'ok' | 'drawers' | 'door';
  hinge: 'left' | 'right';
}

interface Obstacle {
  poly: Point[];
  name: string;
}

/** Препятствия для двери холодильника: боковины своего обрамления, стены, короба, мебель по высоте двери. */
function obstaclesFor(v: Variant, fridge: FurnitureItem, surround: FurnitureItem | null): Obstacle[] {
  const g = getDerived(v).geom;
  const z0 = fridge.elevation;
  const z1 = fridge.elevation + fridge.height;
  const out: Obstacle[] = [
    ...[...g.walls.values()].filter((w) => isSolidWall(w.wall)).map((w) => ({ poly: w.polygon, name: 'стена' })),
    ...boxObstacles(Object.values(v.boxes ?? {}).filter(boxOnFloor)).map((poly) => ({ poly, name: 'короб' })),
  ];
  for (const o of Object.values(v.furniture)) {
    if (isPassive(o) || o.id === fridge.id || o.id === surround?.id || o.host?.cabinetId === surround?.id) continue;
    if (Math.min(z1, o.elevation + o.height) - Math.max(z0, o.elevation) <= 1) continue;
    for (const poly of furniturePieces(o)) out.push({ poly, name: `«${o.name}»` });
  }
  if (surround) {
    // своё обрамление — только боковины (передняя часть ниши открыта)
    const c = cabinetOf(surround);
    if (c) {
      const fr = frameOf(surround, c);
      const side = (xa: number, xb: number) => [{ x: xa, y: -surround.depth / 2 }, { x: xb, y: -surround.depth / 2 }, { x: xb, y: surround.depth / 2 }, { x: xa, y: surround.depth / 2 }].map((q) => toWorld(surround, q));
      if (fr.x0 > -surround.width / 2 + 0.5) out.push({ poly: side(-surround.width / 2, fr.x0), name: 'боковина обрамления' });
      if (fr.x1 < surround.width / 2 - 0.5) out.push({ poly: side(fr.x1, surround.width / 2), name: 'боковина обрамления' });
    }
  }
  return out;
}

type Box = [number, number, number, number];
const bboxOf = (p: Point[]): Box => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of p) {
    if (q.x < x0) x0 = q.x;
    if (q.y < y0) y0 = q.y;
    if (q.x > x1) x1 = q.x;
    if (q.y > y1) y1 = q.y;
  }
  return [x0, y0, x1, y1];
};
const boxesMeet = (a: Box, b: Box) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/**
 * Проверить открывание двери холодильника (в обрамлении или нет). upTo — дальше этого угла не проверять (хватит знать,
 * что открывается на нужный; max тогда не больше upTo).
 */
export function fridgeDoorCheck(v: Variant, fridge: FurnitureItem, surround: FurnitureItem | null, upTo = 180): DoorCheck {
  const hinge = fridgeHinge(surround?.fridgeFit, fridge);
  const need = fridgeAngles(fridge);
  // в расчёт — только то, до чего дверь с ручкой вообще достаёт (круг вокруг петли)
  const pivot = toWorld(fridge, { x: ((hinge === 'right' ? 1 : -1) * fridge.width) / 2, y: fridge.depth / 2 });
  const reach = Math.hypot(fridge.width, 120) + 20;
  const zone: Box = [pivot.x - reach, pivot.y - reach, pivot.x + reach, pivot.y + reach];
  const obst = obstaclesFor(v, fridge, surround)
    .map((o) => ({ ...o, box: bboxOf(o.poly) }))
    .filter((o) => boxesMeet(o.box, zone));
  let max = upTo;
  let blocker: string | undefined;
  for (let deg = 2; deg <= upTo; deg += 2) {
    const { door, handle } = doorPolys(fridge.width, fridge.depth, hinge, deg);
    const polys = [door, handle].map((p) => p.map((q) => toWorld(fridge, q))).map((p) => ({ p, box: bboxOf(p) }));
    const hit = obst.find((o) => polys.some(({ p, box }) => boxesMeet(box, o.box) && convexOverlap(p, o.poly, 1)));
    if (hit) {
      max = deg - 2;
      blocker = hit.name;
      break;
    }
  }
  const status = max >= need.drawers ? 'ok' : max >= need.door ? 'drawers' : 'door';
  return { max, need, blocker, status, hinge };
}

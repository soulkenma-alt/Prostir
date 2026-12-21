// Реальный контур предмета на плане: у Г-образного углового — два прямоугольника плеч (не сплошной габарит),
// у нестандартного корпуса — его многоугольник, у остальных — прямоугольник. Части выпуклые — для теоремы
// о разделяющей оси (пересечения, препятствия) и выбора мышью. Кэш по ссылке предмета (предметы неизменяемые).
import { cabinetOf, cornerDepths } from '../../model/cabinet';
import { catalogEntry } from '../../model/catalog';
import type { FurnitureItem, Point } from '../../model/types';
import { shapeOutline } from './cabinetParts';
import { footprint, toWorld } from './furniture';
import { pointInPolygon } from '../polygon';
import { paramGeom } from '../families';

const SPECIAL_TYPES = new Set(['kitchen-end-trapezoid', 'kitchen-end-radius', 'kitchen-upper-diagonal', 'kitchen-upper-radius', 'kitchen-tall-corner', 'base.corner.diagonal', 'base.corner.diagonal.sink', 'wall.end.chamfer', 'tall.end.chamfer', 'tall.end.radius', 'hall.cornerShoe']);
const cache = new WeakMap<FurnitureItem, Point[][]>();

/** Может ли предмет быть не прямоугольным (без построения конструкции по умолчанию для всех подряд). */
const maybeShaped = (f: FurnitureItem) => !!(f.cabinet?.corner || f.cabinet?.shape) || (!f.cabinet && (catalogEntry(f.type)?.symbol === 'kitchenCorner' || SPECIAL_TYPES.has(f.type)));

/** Выпуклые части контура предмета в координатах плана. */
export function furniturePieces(f: FurnitureItem): Point[][] {
  const hit = cache.get(f);
  if (hit) return hit;
  let out: Point[][] = [footprint(f)];
  // параметрическая мебель: контур из той же формы, что 3D (круг, овал, Г, дуга, разложенное — не габарит)
  const pg = !f.cabinet ? paramGeom(f) : null;
  const c = !pg && maybeShaped(f) ? cabinetOf(f) : null;
  if (pg && pg.outline.length) {
    out = pg.outline.map((poly) => poly.map((q) => toWorld(f, q)));
  } else if (c?.corner) {
    const { back, side } = cornerDepths(f, c);
    const xL = -f.width / 2;
    const xR = f.width / 2;
    const yB = -f.depth / 2;
    const yF = f.depth / 2;
    const m = c.corner.side === 'right' ? -1 : 1;
    const r = (x0: number, x1: number, y0: number, y1: number) =>
      [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: y1 },
        { x: x0, y: y1 },
      ].map((q) => toWorld(f, { x: m * q.x, y: q.y }));
    out = [r(xL, xR, yB, yB + back), r(xL, xL + side, yB + back, yF)];
  } else if (c?.shape) {
    out = [shapeOutline(f, c).poly.map((q) => toWorld(f, q))];
  }
  cache.set(f, out);
  return out;
}

/** Точка внутри реального контура предмета. */
export const inFurniture = (f: FurnitureItem, p: Point) => furniturePieces(f).some((poly) => pointInPolygon(p, poly));

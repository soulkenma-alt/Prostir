import { convexOverlap } from '../geometry/furniture/furniture';
import { bounds, pointInPolygon } from '../geometry/polygon';
import { dist } from '../geometry/vec';
import type { Point } from '../model/types';

/**
 * Куда поставить подпись комнаты (прямоугольник w×h, мм), чтобы она не налезала на мебель и короба:
 * сначала «центр» комнаты, иначе ближайшая к нему свободная точка внутри контура.
 */
export function placeLabel(contour: Point[], holes: Point[][], preferred: Point, w: number, h: number, obstacles: Point[][]): Point {
  const rectAt = (c: Point): Point[] => [
    { x: c.x - w / 2, y: c.y - h / 2 },
    { x: c.x + w / 2, y: c.y - h / 2 },
    { x: c.x + w / 2, y: c.y + h / 2 },
    { x: c.x - w / 2, y: c.y + h / 2 },
  ];
  const free = (c: Point) => {
    const r = rectAt(c);
    if (!r.every((p) => pointInPolygon(p, contour))) return false;
    if (holes.some((hole) => r.some((p) => pointInPolygon(p, hole)))) return false;
    return !obstacles.some((o) => convexOverlap(r, o, 0));
  };
  if (free(preferred)) return preferred;
  const b = bounds(contour);
  const steps = 12;
  let best: Point | null = null;
  let bestD = Infinity;
  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j <= steps; j++) {
      const c = { x: b.minX + ((b.maxX - b.minX) * i) / steps, y: b.minY + ((b.maxY - b.minY) * j) / steps };
      const d = dist(c, preferred);
      if (d < bestD && free(c)) {
        best = c;
        bestD = d;
      }
    }
  }
  return best ?? preferred;
}

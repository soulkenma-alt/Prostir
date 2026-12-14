import { dist } from '../geometry/vec';
import type { Point, Underlay } from './types';

/**
 * Калибровка: точки p1, p2 (в текущих мировых координатах) должны оказаться
 * на расстоянии realMm. Масштабируем подложку вокруг p1.
 */
export function calibrateUnderlay(u: Underlay, p1: Point, p2: Point, realMm: number): Underlay {
  const current = dist(p1, p2);
  if (current < 1e-6 || !(realMm > 0)) return u;
  const k = realMm / current;
  return {
    ...u,
    scale: u.scale * k,
    x: p1.x + (u.x - p1.x) * k,
    y: p1.y + (u.y - p1.y) * k,
  };
}

export function moveUnderlay(u: Underlay, dx: number, dy: number): Underlay {
  return { ...u, x: u.x + dx, y: u.y + dy };
}

export function underlayContains(u: Underlay, p: Point): boolean {
  return p.x >= u.x && p.y >= u.y && p.x <= u.x + u.widthPx * u.scale && p.y <= u.y + u.heightPx * u.scale;
}

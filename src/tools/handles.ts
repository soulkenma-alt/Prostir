import type { Point } from '../model/types';

/** Ручка поворота выбранной комнаты: над названием, на фиксированном расстоянии в пикселях. */
export function rotateHandlePoint(center: Point, scale: number): Point {
  return { x: center.x, y: center.y - 46 / scale };
}

/** Радиус захвата ручки, px. */
export const ROTATE_HANDLE_RADIUS_PX = 13;

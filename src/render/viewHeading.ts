// Куда смотрит камера 3D (в осях плана) — чтобы «вверх» на клавиатуре было «от себя» на экране (22.12.2026).
import type { Point } from '../model/types';

let source: (() => Point | null) | null = null;
export function setHeadingSource(f: (() => Point | null) | null): void {
  source = f;
}
/** Единичный вектор «от себя» на плане; 3D не открыт — null. */
export const viewHeading = (): Point | null => source?.() ?? null;

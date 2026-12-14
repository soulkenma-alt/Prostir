import type { SnapResult } from '../geometry/snap';
import type { Point } from '../model/types';

export interface AlignResult {
  point: Point;
  /** Линии выравнивания (ярко, как направляющие в Instagram). */
  guides: { from: Point; to: Point }[];
  /** Углы, с которыми совпали. */
  targets: Point[];
}

/**
 * Магнитное выравнивание по горизонтали/вертикали с другими углами.
 * Без таймера: поймав линию, точка держится на ней, пока курсор не отойдёт дальше release
 * (сильнее обычной привязки), — так удобно остановиться ровно напротив угла.
 */
export class AlignSnapper {
  private lockX: { value: number; target: Point } | null = null;
  private lockY: { value: number; target: Point } | null = null;

  reset(): void {
    this.lockX = null;
    this.lockY = null;
  }

  /**
   * raw — где курсор; base — точка после обычной привязки (сетка и т.п.).
   * axes — по каким осям можно выравнивать (при привязке к углу 0° свободна только одна ось).
   */
  apply(raw: Point, base: Point, targets: Point[], tol: number, release: number, axes = { x: true, y: true }): AlignResult {
    const pick = (axis: 'x' | 'y') => {
      let best: Point | null = null;
      let bestD = tol;
      for (const t of targets) {
        const d = Math.abs(raw[axis] - t[axis]);
        if (d < bestD) {
          bestD = d;
          best = t;
        }
      }
      return best;
    };
    if (!axes.x) this.lockX = null;
    else if (this.lockX && Math.abs(raw.x - this.lockX.value) > release) this.lockX = null;
    if (axes.x && !this.lockX) {
      const t = pick('x');
      if (t) this.lockX = { value: t.x, target: t };
    }
    if (!axes.y) this.lockY = null;
    else if (this.lockY && Math.abs(raw.y - this.lockY.value) > release) this.lockY = null;
    if (axes.y && !this.lockY) {
      const t = pick('y');
      if (t) this.lockY = { value: t.y, target: t };
    }
    const point = { x: this.lockX?.value ?? base.x, y: this.lockY?.value ?? base.y };
    const guides: { from: Point; to: Point }[] = [];
    const hit: Point[] = [];
    if (this.lockX) {
      guides.push({ from: this.lockX.target, to: point });
      hit.push(this.lockX.target);
    }
    if (this.lockY) {
      guides.push({ from: this.lockY.target, to: point });
      hit.push(this.lockY.target);
    }
    return { point, guides, targets: hit };
  }
}

/** Выравнивание имеет смысл, только если точка не «прилипла» к узлу, углу или стене. */
export function alignable(s: SnapResult): boolean {
  return s.kind === 'grid' || s.kind === 'none' || s.kind === 'angle';
}

/** Свободные оси при привязке к углу: горизонтальный луч — выравниваем по X, вертикальный — по Y. */
export function freeAxes(s: SnapResult, anchor: Point | null): { x: boolean; y: boolean } {
  if (s.kind !== 'angle' || !anchor) return { x: true, y: true };
  const dx = Math.abs(s.point.x - anchor.x);
  const dy = Math.abs(s.point.y - anchor.y);
  if (dy < 1e-6) return { x: true, y: false };
  if (dx < 1e-6) return { x: false, y: true };
  return { x: false, y: false };
}

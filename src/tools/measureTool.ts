import { footprint } from '../geometry/furniture/furniture';
import { snapPoint, type SnapResult } from '../geometry/snap';
import { dist } from '../geometry/vec';
import { formatLengthWithUnit } from '../model/units';
import type { Point } from '../model/types';
import { useEditor } from '../store/editor';
import { setOverlay, setStatus, snapOptions, tolerance, variant } from './helpers';
import type { Tool, ToolPointer } from './types';

/** Рулетка: два клика — расстояние. Цепляется к узлам, стенам и углам мебели. */
export class MeasureTool implements Tool {
  id = 'measure' as const;
  private a: Point | null = null;
  private b: Point | null = null;
  private done = false;
  private cursor: SnapResult | null = null;
  private pressed = false;

  activate(): void {
    this.reset();
  }

  deactivate(): void {
    this.reset();
    setOverlay({});
  }

  private reset(): void {
    this.a = null;
    this.b = null;
    this.done = false;
    this.update();
  }

  private snap(e: ToolPointer): SnapResult {
    const v = variant();
    const tol = tolerance(e, 10);
    // углы мебели — самые точные точки для замера
    for (const f of Object.values(v.furniture)) {
      for (const p of footprint(f)) if (dist(p, e.world) <= tol) return { point: p, kind: 'node' };
    }
    return snapPoint(e.world, v, { ...snapOptions(e), grid: false, anchor: this.done ? null : this.a });
  }

  pointerDown(e: ToolPointer): void {
    if (e.button === 0) this.pressed = true;
  }

  pointerMove(e: ToolPointer): void {
    this.cursor = this.snap(e);
    if (this.a && !this.done) this.b = this.cursor.point;
    this.update();
  }

  pointerUp(e: ToolPointer): void {
    if (!this.pressed) return;
    this.pressed = false;
    const p = this.snap(e).point;
    if (!this.a || this.done) {
      this.a = p;
      this.b = null;
      this.done = false;
    } else {
      this.b = p;
      this.done = true;
    }
    this.update();
  }

  abortGesture(): void {
    this.pressed = false;
  }

  cancel(): boolean {
    if (this.a) {
      this.reset();
      return true;
    }
    return false;
  }

  private update(): void {
    const unit = useEditor.getState().project.settings.unit;
    const { a, b } = this;
    setOverlay({
      snap: this.cursor,
      markers: [a, b].filter((p): p is Point => !!p),
      dims: a && b ? [{ from: a, to: b, text: formatLengthWithUnit(dist(a, b), unit) }] : undefined,
    });
    setStatus({
      hint: !a ? 'Рулетка: кликните первую точку.' : this.done ? 'Кликните, чтобы начать новый замер. Esc — сбросить.' : 'Кликните вторую точку.',
      acceptsLength: false,
    });
  }
}

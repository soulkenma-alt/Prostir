import { addHeatZone } from '../commands/heatActions';
import { heatRoom } from '../geometry/eng/heating';
import { interiorPoint } from '../geometry/polygon';
import { snapPoint } from '../geometry/snap';
import { angleOf, dist, midpoint, sub } from '../geometry/vec';
import { formatLength } from '../model/units';
import type { Point } from '../model/types';
import { flash, useEditor, type OverlayLabel } from '../store/editor';
import { setOverlay, setStatus, snapOptions, tolerance, variant } from './helpers';
import type { Tool, ToolPointer } from './types';

/** Насколько близко к первой точке нужно щёлкнуть, чтобы замкнуть контур, px. */
const CLOSE_PX = 16;

/**
 * Тёплый пол. «Вся комната» — клик в комнате: зона на всю свободную площадь (минус отступы и мебель).
 * «Свой контур» — обвести кликами, замкнуть щелчком у первой точки или Enter.
 */
export class HeatTool implements Tool {
  id = 'heat' as const;
  private points: Point[] = [];
  private cursor: Point | null = null;
  private atStart = false;
  private pressed = false;
  onPlaced?: () => void;

  activate(): void {
    this.points = [];
    this.update();
  }

  deactivate(): void {
    this.points = [];
    this.cursor = null;
    setOverlay({});
  }

  private mode() {
    return useEditor.getState().heatTemplate.mode;
  }

  pointerDown(e: ToolPointer): void {
    if (e.button === 0) this.pressed = true;
  }

  private track(e: ToolPointer): void {
    const first = this.points[0];
    this.atStart = !!first && this.points.length >= 3 && dist(e.world, first) <= tolerance(e, CLOSE_PX);
    this.cursor = this.atStart ? first : snapPoint(e.world, variant(), snapOptions(e, { anchor: this.points[this.points.length - 1] ?? null })).point;
  }

  pointerMove(e: ToolPointer): void {
    this.track(e);
    this.update();
  }

  pointerUp(e: ToolPointer): void {
    if (!this.pressed) return;
    this.pressed = false;
    this.track(e);
    if (this.mode() === 'room') {
      if (addHeatZone(e.world)) this.onPlaced?.();
      return;
    }
    if (this.atStart) {
      this.finish();
      return;
    }
    const last = this.points[this.points.length - 1];
    if (this.cursor && (!last || dist(last, this.cursor) >= 1)) this.points.push(this.cursor);
    this.update();
  }

  doubleClick(): void {
    if (this.mode() === 'contour' && this.points.length >= 3) this.finish();
  }

  finish(): void {
    if (this.points.length < 3) {
      flash('Нужно минимум 3 точки контура');
      return;
    }
    // комната — по точке внутри контура
    const at = interiorPoint(this.points);
    if (!heatRoom(variant(), { at })) {
      flash('Контур тёплого пола — внутри комнаты');
      return;
    }
    const pts = this.points;
    this.points = [];
    if (addHeatZone(at, pts)) this.onPlaced?.();
    else this.update();
  }

  abortGesture(): void {
    this.pressed = false;
  }

  cancel(): boolean {
    if (this.points.length) {
      this.points = [];
      this.update();
      return true;
    }
    return false;
  }

  keyDown(e: KeyboardEvent): boolean {
    if (this.mode() !== 'contour') return false;
    if (e.key === 'Enter' && this.points.length >= 3) {
      this.finish();
      return true;
    }
    if (e.key === 'Backspace' && this.points.length) {
      this.points.pop();
      this.update();
      return true;
    }
    return false;
  }

  private update(): void {
    const unit = useEditor.getState().project.settings.unit;
    if (this.mode() === 'room') {
      setOverlay({});
      setStatus({ hint: 'Тёплый пол: кликните в комнате — зона на всю свободную площадь (без мебели, с отступами).', acceptsLength: false });
      return;
    }
    const pts = this.cursor && this.points.length ? [...this.points, this.cursor] : this.points;
    const labels: OverlayLabel[] = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      if (dist(pts[i], pts[i + 1]) < 1) continue;
      labels.push({ at: midpoint(pts[i], pts[i + 1]), text: formatLength(dist(pts[i], pts[i + 1]), unit), angle: angleOf(sub(pts[i + 1], pts[i])) });
    }
    setOverlay({
      path: pts.length >= 2 ? pts : undefined,
      closeTarget: this.points.length >= 3 && this.atStart ? this.points[0] : undefined,
      markers: this.points,
      snap: this.cursor && !this.atStart ? { point: this.cursor, kind: 'grid' } : null,
      labels,
    });
    setStatus({
      hint: this.atStart
        ? 'Щелчок — замкнуть контур тёплого пола.'
        : this.points.length
          ? 'Следующая точка контура. Замкнуть — щелчок у первой точки или Enter; Backspace — шаг назад.'
          : 'Тёплый пол — свой контур: обведите кликами (внутри комнаты).',
      acceptsLength: false,
      canFinish: this.points.length >= 3,
    });
  }
}

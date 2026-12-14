import { snapPoint, quantizeDirection, ontoNearFace, type SnapResult } from '../geometry/snap';
import { add, angleOf, dist, fromAngle, len, midpoint, normalize, scale, sub } from '../geometry/vec';
import { addPolyline, type PointRef } from '../model/ops';
import { formatLength } from '../model/units';
import type { Point } from '../model/types';
import { commitVariant, flash, useEditor, type OverlayLabel } from '../store/editor';
import { parseExactInput } from './exactInput';
import {
  alignmentForPath,
  newWallProps,
  previewPolyline,
  setOverlay,
  setStatus,
  snapOptions,
  tolerance,
  variant,
  wallsEditable,
} from './helpers';
import type { Tool, ToolPointer } from './types';
import { AlignSnapper, alignable, freeAxes, type AlignResult } from './align';

/** Стены кликами: ломаная, завершение — двойной клик, Enter, Esc или клик в первую точку. */
export class WallTool implements Tool {
  id = 'wall' as const;
  private points: PointRef[] = [];
  private cursor: SnapResult | null = null;
  private flipped = false;
  private pressed = false;
  private align = new AlignSnapper();
  private aligned: AlignResult | null = null;

  activate(): void {
    this.reset();
  }

  deactivate(): void {
    this.reset();
    setOverlay({});
  }

  private reset(): void {
    this.closing = false;
    this.points = [];
    this.flipped = false;
    this.pressed = false;
    this.update();
  }

  /** Курсор у первой точки — замкнуть контур (точка подсвечена). */
  private closing = false;

  private track(e: ToolPointer): void {
    const last = this.points[this.points.length - 1];
    const v = variant();
    const first = this.points[0];
    this.aligned = null;
    this.closing = this.points.length >= 3 && dist(e.world, first.point) <= tolerance(e, 16);
    if (this.closing) {
      this.cursor = { point: first.point, kind: 'node', nodeId: first.nodeId };
      this.update();
      return;
    }
    this.cursor = snapPoint(e.world, v, snapOptions(e, { anchor: last?.point ?? null }));
    // магнитное выравнивание с углами (в т.ч. уже нарисованными точками этой ломаной)
    if (useEditor.getState().project.settings.snapObjects && alignable(this.cursor)) {
      const targets = [...Object.values(v.nodes), ...this.points.slice(0, -1).map((p) => p.point)];
      const r = this.align.apply(e.world, this.cursor.point, targets, tolerance(e, 10), tolerance(e, 32), freeAxes(this.cursor, last?.point ?? null));
      if (r.guides.length) {
        this.cursor = { ...this.cursor, point: r.point };
        this.aligned = r;
      }
    }
    this.update();
  }

  pointerDown(e: ToolPointer): void {
    if (e.button !== 0) return;
    if (!wallsEditable()) {
      flash('Слой «Стены» скрыт или заблокирован');
      return;
    }
    this.pressed = true;
    this.track(e);
  }

  pointerMove(e: ToolPointer): void {
    this.track(e);
  }

  pointerUp(e: ToolPointer): void {
    if (!this.pressed) return;
    this.pressed = false;
    this.track(e);
    if (this.cursor) this.place({ point: this.cursor.point, nodeId: this.cursor.nodeId }, tolerance(e, 4));
  }

  abortGesture(): void {
    this.pressed = false;
  }

  private place(ref: PointRef, near = 1): void {
    const last = this.points[this.points.length - 1];
    // второй щелчок двойного щелчка рядом с прошлой точкой — не отдельная стена
    if (last && dist(last.point, ref.point) < Math.max(1, near)) return;
    const first = this.points[0];
    if (this.points.length >= 3 && dist(first.point, ref.point) < 1) {
      this.complete(true);
      return;
    }
    this.points.push(ref);
    this.align.reset();
    this.update();
  }

  doubleClick(): void {
    this.finish();
  }

  finish(): void {
    this.complete(false);
  }

  private complete(closed: boolean): void {
    if (this.points.length >= 2) {
      // концы у грани другой стены (подход под углом) — точно на грань: стык по грани, та стена не режется
      const n = this.points.length;
      if (!closed) {
        for (const [i, j] of [[0, 1], [n - 1, n - 2]]) {
          const p = this.points[i];
          if (p.nodeId) continue;
          const q = ontoNearFace(variant(), p.point, this.points[j].point);
          if (q !== p.point) this.points[i] = { point: q };
        }
      }
      const pts = this.points.map((p) => p.point);
      const props = newWallProps(alignmentForPath(pts, this.flipped));
      commitVariant(closed ? 'Контур стен' : 'Стены', addPolyline(variant(), this.points, closed, props));
    }
    this.points = [];
    this.flipped = false;
    this.update();
  }

  cancel(): boolean {
    if (this.points.length >= 2) {
      this.complete(false);
      return true;
    }
    if (this.points.length === 1) {
      this.points = [];
      this.update();
      return true;
    }
    return false;
  }

  keyDown(e: KeyboardEvent): boolean {
    if (e.key === 'Enter' && this.points.length >= 2) {
      this.finish();
      return true;
    }
    if (e.key === 'Backspace' && this.points.length > 0) {
      this.points.pop();
      this.update();
      return true;
    }
    if (e.code === 'KeyF' && this.points.length > 0) {
      this.flipped = !this.flipped;
      this.update();
      return true;
    }
    return false;
  }

  applyLength(text: string): boolean {
    const last = this.points[this.points.length - 1];
    if (!last) return false;
    const st = useEditor.getState().project.settings;
    const parsed = parseExactInput(text, st.unit);
    if (!parsed) return false;
    let dir: Point;
    if (parsed.angle !== null) {
      // экранная ось Y смотрит вниз, поэтому «против часовой» — минус
      dir = fromAngle((-parsed.angle * Math.PI) / 180);
    } else {
      const raw = this.cursor ? sub(this.cursor.point, last.point) : { x: 1, y: 0 };
      const d = len(raw) < 1e-6 ? { x: 1, y: 0 } : raw;
      dir = st.snapAngle ? quantizeDirection(d) : normalize(d);
    }
    this.place({ point: add(last.point, scale(dir, parsed.values[0])) });
    return true;
  }

  private update(): void {
    const unit = useEditor.getState().project.settings.unit;
    const pts = this.points.map((p) => p.point);
    const withCursor = this.cursor && pts.length > 0 ? [...pts, this.cursor.point] : pts;
    const labels: OverlayLabel[] = [];
    for (let i = 0; i + 1 < withCursor.length; i++) {
      const a = withCursor[i];
      const b = withCursor[i + 1];
      if (dist(a, b) < 1) continue;
      labels.push({ at: midpoint(a, b), text: formatLength(dist(a, b), unit), angle: angleOf(sub(b, a)) });
    }
    const props = newWallProps(alignmentForPath(withCursor, this.flipped));
    setOverlay({
      previewVariant: withCursor.length >= 2 ? previewPolyline(withCursor, false, props) : undefined,
      snap: this.cursor,
      guides: this.cursor?.guide ? [this.cursor.guide] : undefined,
      alignGuides: this.aligned?.guides,
      alignTargets: this.aligned?.targets,
      markers: pts,
      labels,
      closeTarget: pts.length >= 3 ? (this.closing ? pts[0] : undefined) : undefined,
    });
    setStatus({
      hint:
        pts.length === 0
          ? 'Кликните начальную точку стены. Рисуйте по внутренней грани — толщина уйдёт наружу.'
          : 'Следующая точка — клик или введите длину и Enter. F — сторона толщины, Backspace — шаг назад, двойной клик / Esc — завершить.',
      acceptsLength: pts.length > 0,
      lengthPrompt: 'Длина стены',
      lengthInitial:
        this.cursor && pts.length > 0 ? formatLength(dist(pts[pts.length - 1], this.cursor.point), unit) : undefined,
      canFinish: pts.length >= 2,
    });
  }
}

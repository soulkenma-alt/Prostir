import { snapPoint, type SnapResult } from '../geometry/snap';
import { dist } from '../geometry/vec';
import { flipAlignment, addPolyline, rectangleCorners, type PointRef } from '../model/ops';
import { formatLength } from '../model/units';
import type { Point } from '../model/types';
import { commitVariant, flash, useEditor } from '../store/editor';
import { parseExactInput } from './exactInput';
import { newWallProps, previewPolyline, setOverlay, setStatus, snapOptions, tolerance, variant, wallsEditable } from './helpers';
import type { Tool, ToolPointer } from './types';
import { AlignSnapper, alignable, type AlignResult } from './align';

type Phase = 'idle' | 'firstDown' | 'waiting' | 'secondDown';

const MIN_SIDE = 50;

/** Комната прямоугольником: растянуть (или два клика), либо первый клик + ввод «Ш x Д». */
export class RectTool implements Tool {
  id = 'rect' as const;
  private phase: Phase = 'idle';
  private p1: SnapResult | null = null;
  private p2: SnapResult | null = null;
  private hover: SnapResult | null = null;
  private downScreen: Point = { x: 0, y: 0 };
  private flipped = false;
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
    this.phase = 'idle';
    this.p1 = null;
    this.p2 = null;
    this.update();
  }

  pointerDown(e: ToolPointer): void {
    if (e.button !== 0) return;
    if (!wallsEditable()) {
      flash('Слой «Стены» скрыт или заблокирован');
      return;
    }
    this.downScreen = e.screen;
    if (this.phase === 'idle') {
      this.p1 = snapPoint(e.world, variant(), snapOptions(e));
      this.p2 = this.p1;
      this.phase = 'firstDown';
    } else if (this.phase === 'waiting') {
      this.phase = 'secondDown';
    }
    this.update();
  }

  pointerMove(e: ToolPointer): void {
    let snap = snapPoint(e.world, variant(), snapOptions(e));
    this.aligned = null;
    if (this.p1 && useEditor.getState().project.settings.snapObjects && alignable(snap)) {
      const r = this.align.apply(e.world, snap.point, Object.values(variant().nodes), tolerance(e, 10), tolerance(e, 32));
      if (r.guides.length) {
        snap = { ...snap, point: r.point };
        this.aligned = r;
      }
    }
    if (this.p1) this.p2 = snap;
    else this.hover = snap;
    this.update();
  }

  pointerUp(e: ToolPointer): void {
    if (this.phase === 'firstDown') {
      const dragged = dist(e.screen, this.downScreen) > 8;
      if (dragged) this.complete();
      else this.phase = 'waiting';
    } else if (this.phase === 'secondDown') {
      this.complete();
    }
    this.update();
  }

  abortGesture(): void {
    if (this.phase === 'firstDown') this.reset();
    else if (this.phase === 'secondDown') this.phase = 'waiting';
  }

  cancel(): boolean {
    if (this.phase !== 'idle') {
      this.reset();
      return true;
    }
    return false;
  }

  keyDown(e: KeyboardEvent): boolean {
    if (e.code === 'KeyF' && this.p1) {
      this.flipped = !this.flipped;
      this.update();
      return true;
    }
    return false;
  }

  applyLength(text: string): boolean {
    if (!this.p1) return false;
    const parsed = parseExactInput(text, useEditor.getState().project.settings.unit);
    if (!parsed) return false;
    const a = this.p1.point;
    const c = this.p2?.point ?? a;
    const sx = c.x < a.x ? -1 : 1;
    const sy = c.y < a.y ? -1 : 1;
    const w = parsed.values[0];
    const h = parsed.values[1] ?? (Math.abs(c.y - a.y) > MIN_SIDE ? Math.abs(c.y - a.y) : w);
    this.p2 = { point: { x: a.x + sx * w, y: a.y + sy * h }, kind: 'none' };
    this.complete();
    return true;
  }

  /** Комната нарисована — по умолчанию сразу «Выбор». */
  onPlaced: () => void = () => {};

  private complete(): void {
    const a = this.p1;
    const b = this.p2;
    let placed = false;
    if (a && b && Math.abs(a.point.x - b.point.x) >= MIN_SIDE && Math.abs(a.point.y - b.point.y) >= MIN_SIDE) {
      const refs = this.cornerRefs(a, b);
      commitVariant('Комната прямоугольником', addPolyline(variant(), refs, true, newWallProps(this.alignment())));
      placed = true;
    }
    this.reset();
    if (placed) this.onPlaced();
  }

  private alignment() {
    const mode = useEditor.getState().project.settings.drawMode;
    if (mode === 'center') return 'center' as const;
    // углы идут в положительном обходе → комната слева → толщина вправо
    return this.flipped ? flipAlignment('right') : ('right' as const);
  }

  private cornerRefs(a: SnapResult, b: SnapResult): PointRef[] {
    return rectangleCorners(a.point, b.point).map((p) => {
      if (p === a.point) return { point: p, nodeId: a.nodeId };
      if (p === b.point) return { point: p, nodeId: b.nodeId };
      return { point: p };
    });
  }

  private update(): void {
    const unit = useEditor.getState().project.settings.unit;
    const a = this.p1?.point;
    const b = this.p2?.point;
    if (a && b && (a.x !== b.x || a.y !== b.y)) {
      const corners = rectangleCorners(a, b);
      const w = Math.abs(b.x - a.x);
      const h = Math.abs(b.y - a.y);
      setOverlay({
        previewVariant: previewPolyline(corners, true, newWallProps(this.alignment())),
        snap: this.p2,
        alignGuides: this.aligned?.guides,
        alignTargets: this.aligned?.targets,
        labels: [
          { at: { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) }, text: formatLength(w, unit) },
          { at: { x: Math.max(a.x, b.x), y: (a.y + b.y) / 2 }, text: formatLength(h, unit), angle: Math.PI / 2 },
        ],
      });
    } else {
      setOverlay({ snap: this.p1 ?? this.hover });
    }
    setStatus({
      hint: this.p1
        ? 'Растяните до противоположного угла или введите размеры «ширина x длина» и Enter. F — сторона толщины.'
        : 'Нажмите в первом углу комнаты и растяните (или кликните второй угол).',
      acceptsLength: !!this.p1,
      lengthPrompt: 'Ширина x Длина',
      lengthInitial:
        a && b ? `${formatLength(Math.abs(b.x - a.x), unit)} x ${formatLength(Math.abs(b.y - a.y), unit)}` : undefined,
    });
  }
}

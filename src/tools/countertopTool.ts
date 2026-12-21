import { footprint } from '../geometry/furniture/furniture';
import { boxPolygon } from '../geometry/walls/boxes';
import { makeCountertop } from '../geometry/kitchen/countertop';
import { signedArea } from '../geometry/polygon';
import { quantizeDirection, snapPoint, type SnapResult } from '../geometry/snap';
import { add, angleOf, dist, len, midpoint, normalize, scale, sub } from '../geometry/vec';
import { addCountertop } from '../model/countertops';
import { uid } from '../model/factory';
import { formatLength } from '../model/units';
import type { Point, Variant } from '../model/types';
import { commitVariant, flash, setSelection, useEditor, type OverlayLabel } from '../store/editor';
import { parseExactInput } from './exactInput';
import { setOverlay, setStatus, snapOptions, tolerance, variant } from './helpers';
import type { Tool, ToolPointer } from './types';

/** Углы мебели, коробов и других столешниц — к ним тоже прилипает точка контура. */
export function objectCorners(v: Variant, skipCountertop?: string): Point[] {
  const pts: Point[] = [];
  for (const f of Object.values(v.furniture)) pts.push(...footprint(f));
  for (const b of Object.values(v.boxes)) pts.push(...boxPolygon(b));
  for (const c of Object.values(v.countertops ?? {})) if (c.id !== skipCountertop) pts.push(...c.points);
  return pts;
}

/** Точка с привязкой: стены/сетка/углы 90° + углы шкафов, коробов, столешниц. */
export function snapCtPoint(e: ToolPointer, v: Variant, anchor: Point | null, skip?: string): SnapResult {
  const s = snapPoint(e.world, v, snapOptions(e, { anchor }));
  if (!useEditor.getState().project.settings.snapObjects) return s;
  if (s.kind === 'node' || s.kind === 'corner') return s;
  const tol = tolerance(e, 10);
  let best: Point | null = null;
  let bd = tol;
  for (const p of objectCorners(v, skip)) {
    const d = dist(p, e.world);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best ? { point: best, kind: 'corner' } : s;
}

/**
 * Столешница: контур кликами (прямая, Г, П, любая форма). Длину участка можно ввести числом —
 * направление по курсору с шагом 45°/90°. Замкнуть — клик в первую точку, Enter или двойной клик.
 */
export class CountertopTool implements Tool {
  id = 'countertop' as const;
  private points: Point[] = [];
  private cursor: SnapResult | null = null;
  private pressed = false;
  onPlaced: () => void = () => {};

  activate(): void {
    this.points = [];
    this.cursor = null;
    this.update();
  }

  deactivate(): void {
    this.points = [];
    setOverlay({});
  }

  pointerDown(e: ToolPointer): void {
    if (e.button !== 0) return;
    this.pressed = true;
  }

  pointerMove(e: ToolPointer): void {
    this.cursor = snapCtPoint(e, variant(), this.points[this.points.length - 1] ?? null);
    this.update();
  }

  pointerUp(e: ToolPointer): void {
    if (!this.pressed) return;
    this.pressed = false;
    this.cursor = snapCtPoint(e, variant(), this.points[this.points.length - 1] ?? null);
    this.place(this.cursor.point);
  }

  private place(p: Point): void {
    const last = this.points[this.points.length - 1];
    if (last && dist(last, p) < 1) return;
    if (this.points.length >= 3 && dist(this.points[0], p) < 1) {
      this.finish();
      return;
    }
    this.points.push(p);
    this.update();
  }

  doubleClick(): void {
    this.finish();
  }

  finish(): void {
    if (this.points.length < 3) {
      flash('Нужно минимум 3 точки');
      return;
    }
    const layer = useEditor.getState().project.layers.furniture;
    if (layer.locked || !layer.visible) {
      flash('Слой «Мебель» скрыт или заблокирован');
      return;
    }
    // обход по часовой на экране — как у остальных контуров
    const pts = signedArea(this.points) < 0 ? [...this.points].reverse() : this.points;
    const c = makeCountertop(uid(), pts);
    commitVariant('Столешница', addCountertop(variant(), c));
    setSelection({ kind: 'countertop', id: c.id });
    this.points = [];
    this.update();
    this.onPlaced();
  }

  applyLength(text: string): boolean {
    const last = this.points[this.points.length - 1];
    if (!last) return false;
    const st = useEditor.getState().project.settings;
    const parsed = parseExactInput(text, st.unit);
    if (!parsed) return false;
    const raw = this.cursor ? sub(this.cursor.point, last) : { x: 1, y: 0 };
    const d = len(raw) < 1e-6 ? { x: 1, y: 0 } : raw;
    const dir = st.snapAngle ? quantizeDirection(d) : normalize(d);
    this.place(add(last, scale(dir, parsed.values[0])));
    return true;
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
    const pts = this.cursor && this.points.length ? [...this.points, this.cursor.point] : this.points;
    const labels: OverlayLabel[] = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      if (dist(pts[i], pts[i + 1]) < 1) continue;
      labels.push({ at: midpoint(pts[i], pts[i + 1]), text: formatLength(dist(pts[i], pts[i + 1]), unit), angle: angleOf(sub(pts[i + 1], pts[i])) });
    }
    setOverlay({
      outline: pts.length >= 2 ? pts : undefined,
      markers: this.points,
      snap: this.cursor,
      guides: this.cursor?.guide ? [this.cursor.guide] : undefined,
      labels,
    });
    setStatus({
      hint: this.points.length
        ? 'Следующая точка столешницы (или введите длину участка). Замкнуть — клик в первую точку, Enter или двойной клик. Backspace — шаг назад.'
        : 'Столешница: обведите контур кликами — прилипает к стенам, шкафам и коробам. Или «По нижним модулям» в панели.',
      acceptsLength: this.points.length > 0,
      lengthPrompt: 'Длина участка',
      canFinish: this.points.length >= 3,
    });
  }
}

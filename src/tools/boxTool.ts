import { boxSnapLines } from '../geometry/boxes';
import { getDerived } from '../geometry/derived';
import { snapFurniture, wallSnapLines } from '../geometry/furnitureSnap';
import { snapPoint, type SnapResult } from '../geometry/snap';
import { angleOf, dist, midpoint, sub } from '../geometry/vec';
import { addBox, normDeg } from '../model/items';
import { formatLength } from '../model/units';
import type { DuctBox, Id, Point, Variant } from '../model/types';
import { commitVariant, flash, setSelection, useEditor, type OverlayLabel } from '../store/editor';
import { setOverlay, setStatus, snapOptions, tolerance, variant, wallsEditable } from './helpers';
import type { Tool, ToolPointer } from './types';

/** Привязка прямоугольного короба: в угол, к стене, к другим коробам. */
export function snapBox(v: Variant, b: DuctBox, exclude: Set<Id>, tol: number): DuctBox {
  const lines = [...wallSnapLines(getDerived(v).geom), ...boxSnapLines(Object.values(v.boxes).filter((x) => !exclude.has(x.id)))];
  const s = snapFurniture(b, lines, tol);
  return { ...b, x: s.x, y: s.y, rotation: s.rotation };
}

/**
 * Короб / шахта / стояк. Прямоугольный — призрак у курсора, прилипает в угол/к стене, клик — поставить.
 * Произвольный — контур кликами (как стены), замкнуть кликом в первую точку, Enter или двойным кликом.
 */
export class BoxTool implements Tool {
  id = 'box' as const;
  private ghost: DuctBox | null = null;
  private points: Point[] = [];
  private cursor: SnapResult | null = null;
  private rotation = 0;
  private pressed = false;
  /** Переход к «Выбору» после установки (задаётся в tools/index). */
  onPlaced: () => void = () => {};

  activate(): void {
    this.reset();
  }

  deactivate(): void {
    this.reset();
    setOverlay({});
  }

  private reset(): void {
    this.ghost = null;
    this.points = [];
    this.cursor = null;
    this.update();
  }

  private template() {
    return useEditor.getState().boxTemplate;
  }

  private track(e: ToolPointer): void {
    const t = this.template();
    if (t.shape === 'rect') {
      const raw: DuctBox = {
        id: 'ghost',
        name: 'Короб',
        shape: 'rect',
        x: e.world.x,
        y: e.world.y,
        rotation: this.rotation,
        width: t.width,
        depth: t.depth,
        points: [],
        height: t.height,
      };
      this.ghost = useEditor.getState().project.settings.snapObjects ? snapBox(variant(), raw, new Set(), tolerance(e, 14)) : raw;
    } else {
      const last = this.points[this.points.length - 1];
      this.cursor = snapPoint(e.world, variant(), snapOptions(e, { anchor: last ?? null }));
    }
    this.update();
  }

  pointerDown(e: ToolPointer): void {
    if (e.button !== 0) return;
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
    if (!wallsEditable()) {
      flash('Слой «Стены» скрыт или заблокирован');
      return;
    }
    if (this.template().shape === 'rect') {
      if (!this.ghost) return;
      const { id: _ghost, ...b } = this.ghost;
      void _ghost;
      this.commit(b);
      return;
    }
    if (!this.cursor) return;
    const p = this.cursor.point;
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
    if (this.template().shape !== 'poly') return;
    if (this.points.length < 3) {
      flash('Нужно минимум 3 точки');
      return;
    }
    const t = this.template();
    this.commit({ name: 'Короб', shape: 'poly', x: 0, y: 0, rotation: 0, width: 0, depth: 0, points: this.points, height: t.height });
    this.points = [];
    this.update();
  }

  private commit(b: Omit<DuctBox, 'id'>): void {
    const r = addBox(variant(), b);
    commitVariant('Короб', r.variant);
    setSelection({ kind: 'box', ids: [r.id] });
    // один короб — и сразу к «Выбору», чтобы его можно было двигать и править; серией — остаёмся
    if (!this.template().series) this.onPlaced();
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
    if (e.code === 'KeyR' && this.template().shape === 'rect') {
      this.rotation = normDeg(this.rotation + (e.shiftKey ? -90 : 90));
      if (this.ghost) this.ghost = { ...this.ghost, rotation: this.rotation };
      this.update();
      return true;
    }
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
    const t = this.template();
    const unit = useEditor.getState().project.settings.unit;
    if (t.shape === 'rect') {
      setOverlay(this.ghost ? { previewBoxes: [this.ghost] } : {});
      setStatus({
        hint: `Короб ${Math.round(t.width)}×${Math.round(t.depth)}: кликните, где поставить — он прилипнет в угол или к стене. R — повернуть. Размер — в панели.`,
        acceptsLength: false,
      });
      return;
    }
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
        ? 'Следующая точка контура. Замкнуть — клик в первую точку, Enter или двойной клик. Backspace — шаг назад.'
        : 'Произвольный короб: обведите контур кликами (привязка к стенам и углам).',
      acceptsLength: false,
      canFinish: this.points.length >= 3,
    });
  }
}

import { boxRoleName, boxSnapLines } from '../geometry/walls/boxes';
import { alignEdges, beamFit, contourAxis, outsideWalls, planCorners, squareContour } from '../geometry/walls/contourSnap';
import { centroid } from '../geometry/polygon';
import { getDerived, type NamedRoom } from '../geometry/derived';
import { roomSlab } from '../geometry/walls/levels';
import { roomAt } from '../geometry/walls/rooms';
import { snapFurniture, wallSnapLines } from '../geometry/furniture/furnitureSnap';
import type { SnapResult } from '../geometry/snap';
import { angleOf, dist, midpoint, sub } from '../geometry/vec';
import { addBox, normDeg } from '../model/items';
import { formatLength } from '../model/units';
import type { DuctBox, Id, Point, Variant } from '../model/types';
import { commitVariant, flash, setSelection, useEditor, type OverlayLabel } from '../store/editor';
import { AlignSnapper, type AlignResult } from './align';
import { snapContourPoint } from './contourSnap';
import { setOverlay, setStatus, tolerance, variant, wallsEditable } from './helpers';
import type { Tool, ToolPointer } from './types';

/** Привязка прямоугольного короба: в угол, к стене, к другим коробам. */
export function snapBox(v: Variant, b: DuctBox, exclude: Set<Id>, tol: number): DuctBox {
  const lines = [...wallSnapLines(getDerived(v).geom), ...boxSnapLines(Object.values(v.boxes).filter((x) => !exclude.has(x.id)))];
  const s = snapFurniture(b, lines, tol);
  return alignEdges(v, { ...b, x: s.x, y: s.y, rotation: s.rotation }, exclude, tol, lines);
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
  private align = new AlignSnapper();
  private aligned: AlignResult | null = null;
  private tol = 50;
  private free = false;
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
    this.aligned = null;
    this.align.reset();
    this.update();
  }

  private template() {
    return useEditor.getState().boxTemplate;
  }

  /** Прямая балка: начало и конец; по контуру — как произвольный короб. */
  private get twoPoint(): boolean {
    const t = this.template();
    return t.role === 'beam' && t.shape === 'rect';
  }

  private track(e: ToolPointer): void {
    const t = this.template();
    if (!this.twoPoint && t.shape === 'rect') {
      const raw: DuctBox = {
        id: 'ghost',
        name: boxRoleName(t),
        ...(t.role ? { role: t.role } : {}),
        ...(t.round ? { round: true } : {}),
        shape: 'rect',
        x: e.world.x,
        y: e.world.y,
        rotation: this.rotation,
        width: t.width,
        depth: t.round ? t.width : t.depth,
        points: [],
        height: t.height,
      };
      this.ghost = useEditor.getState().project.settings.snapObjects ? snapBox(variant(), raw, new Set(), tolerance(e, 14)) : raw;
    } else {
      const r = snapContourPoint(e, variant(), this.points, this.align);
      // у начала контура — сама первая точка: щелчок замыкает
      const first = this.points.length >= 3 && dist(this.points[0], e.world) <= tolerance(e, 14) ? this.points[0] : null;
      this.cursor = first ? { point: first, kind: 'corner' } : r.snap;
      this.aligned = first ? null : r.aligned;
      this.tol = tolerance(e, 14);
      this.free = e.alt;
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
    if (this.twoPoint) {
      if (!this.cursor) return;
      if (!this.points.length) {
        this.points = [this.cursor.point];
        this.update();
        return;
      }
      const b = this.beam();
      if (!b) return;
      this.points = [];
      const { id: _ghost, ...rest } = b;
      void _ghost;
      this.commit(rest);
      this.update();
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
    const v = variant();
    const room = roomAt(getDerived(v).rooms, centroid(this.points)) as NamedRoom | null;
    // почти ровные стороны — ровно; балка не заходит в стены
    const squared = squareContour(this.points, planCorners(v), contourAxis(room?.contour ?? this.points));
    const points = t.role === 'beam' ? outsideWalls(v, squared) : squared;
    const at = t.role === 'beam' ? { height: null, elevation: Math.max(0, this.slabAt(centroid(points)) - t.depth) } : { height: t.height };
    this.commit({ name: boxRoleName(t), ...(t.role ? { role: t.role } : {}), shape: 'poly', x: 0, y: 0, rotation: 0, width: 0, depth: 0, points, ...at });
    this.points = [];
    this.update();
  }

  /** Балка от первой точки до курсора: низ — от перекрытия комнаты минус высота сечения. */
  private beam(): DuctBox | null {
    const t = this.template();
    if (!this.points.length || !this.cursor) return null;
    const g = beamFit(variant(), this.points[0], this.cursor.point, t.width, this.tol, this.free);
    if (!g) return null;
    const top = this.slabAt(g);
    return { id: 'ghost', name: 'Балка', role: 'beam', shape: 'rect', points: [], height: null, elevation: Math.max(0, top - t.depth), ...g };
  }

  /** Высота перекрытия над точкой. */
  private slabAt(p: Point): number {
    const v = variant();
    const room = roomAt(getDerived(v).rooms, p) as NamedRoom | null;
    return (room && roomSlab(v, room)) || useEditor.getState().project.settings.defaultHeight;
  }

  private commit(b: Omit<DuctBox, 'id'>): void {
    const r = addBox(variant(), b);
    commitVariant(b.name, r.variant);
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
    if (e.code === 'KeyR' && !this.twoPoint && this.template().shape === 'rect') {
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
    const guide = { alignGuides: this.aligned?.guides, alignTargets: this.aligned?.targets };
    if (this.twoPoint) {
      const b = this.beam();
      setOverlay({
        ...(b ? { previewBoxes: [b], labels: [{ at: b, text: formatLength(b.width, unit), angle: angleOf(sub(this.cursor!.point, this.points[0])) }] } : {}),
        ...guide,
        markers: this.points,
        snap: this.cursor,
        guides: this.cursor?.guide ? [this.cursor.guide] : undefined,
      });
      setStatus({
        hint: this.points.length ? 'Балка: кликните, где она заканчивается. Alt — под своим углом. правая кнопка мыши / Esc — начать заново.' : 'Балка: кликните, где она начинается. Край сам встанет по грани или углу стены, колонны.',
        acceptsLength: false,
      });
      return;
    }
    if (t.shape === 'rect') {
      setOverlay(this.ghost ? { previewBoxes: [this.ghost] } : {});
      setStatus({
        hint: `${boxRoleName(t)} ${t.round ? `⌀${Math.round(t.width)}` : `${Math.round(t.width)}×${Math.round(t.depth)}`}: кликните, где поставить — он прилипнет в угол или к стене. R — повернуть. Размер — в панели.`,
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
      ...guide,
      outline: pts.length >= 2 ? pts : undefined,
      markers: this.points,
      snap: this.cursor,
      guides: this.cursor?.guide ? [this.cursor.guide] : undefined,
      labels,
    });
    setStatus({
      hint: this.points.length
        ? 'Следующая точка контура. Замкнуть — клик в первую точку, Enter или двойной клик. Backspace — шаг назад.'
        : t.role === 'beam'
          ? 'Балка по контуру: обведите её кликами по углам стен и колонн.'
          : 'Произвольный контур: обведите контур кликами (привязка к стенам и углам).',
      acceptsLength: false,
      canFinish: this.points.length >= 3,
    });
  }
}

import { addFloorFinish, defaultFloorTemplate } from '../commands/floorActions';
import { addLevelZone } from '../commands/levelActions';
import { addCeilingZone } from '../commands/wallCeilingActions';
import { areaRoom } from '../geometry/finish/floorFinish';
import { contourAxis, planCorners, squareContour } from '../geometry/walls/contourSnap';
import type { SnapResult } from '../geometry/snap';
import { angleOf, dist, midpoint, sub } from '../geometry/vec';
import { formatLength } from '../model/units';
import type { Point } from '../model/types';
import { flash, setSelection, useEditor, type OverlayLabel } from '../store/editor';
import { AlignSnapper, type AlignResult } from './align';
import { snapContourPoint } from './contourSnap';
import { setOverlay, setStatus, tolerance, variant } from './helpers';
import type { Tool, ToolPointer } from './types';

const CLOSE_PX = 16;

/**
 * Участок пола: своё покрытие на части комнаты (ковролин у кровати, плитка у входа).
 * Обвести кликами внутри комнаты, замкнуть щелчком у первой точки, двойным кликом или Enter.
 * Участок обрезается по комнате и вырезается из покрытия зоны / комнаты.
 */
export class FloorAreaTool implements Tool {
  /** 'ceilingArea' — зона потолка (п. 54): тот же контур, но в потолок комнаты. */
  /** 'floorLevel' / 'ceilingLevel' — перепад пола / потолка в «Проектировании»: без покрытия, только уровень. */
  constructor(readonly id: 'floorArea' | 'ceilingArea' | 'floorLevel' | 'ceilingLevel' = 'floorArea') {}
  private get ceiling(): boolean {
    return this.id === 'ceilingArea' || this.id === 'ceilingLevel';
  }
  private get level(): boolean {
    return this.id === 'floorLevel' || this.id === 'ceilingLevel';
  }
  private points: Point[] = [];
  private cursor: Point | null = null;
  private atStart = false;
  private align = new AlignSnapper();
  private aligned: AlignResult | null = null;
  private kind: SnapResult['kind'] = 'grid';
  private pressed = false;
  onPlaced?: () => void;

  activate(): void {
    this.points = [];
    this.aligned = null;
    this.align.reset();
    this.update();
  }

  deactivate(): void {
    this.points = [];
    this.cursor = null;
    setOverlay({});
  }

  pointerDown(e: ToolPointer): void {
    if (e.button === 0) this.pressed = true;
  }

  private track(e: ToolPointer): void {
    const first = this.points[0];
    this.atStart = !!first && this.points.length >= 3 && dist(e.world, first) <= tolerance(e, CLOSE_PX);
    const r = this.atStart ? null : snapContourPoint(e, variant(), this.points, this.align);
    this.cursor = r ? r.snap.point : first;
    this.kind = r?.snap.kind ?? 'grid';
    this.aligned = r?.aligned ?? null;
  }

  pointerMove(e: ToolPointer): void {
    this.track(e);
    this.update();
  }

  pointerUp(e: ToolPointer): void {
    if (!this.pressed) return;
    this.pressed = false;
    this.track(e);
    if (this.atStart) {
      this.finish();
      return;
    }
    const last = this.points[this.points.length - 1];
    if (this.cursor && (!last || dist(last, this.cursor) >= 1)) this.points.push(this.cursor);
    this.update();
  }

  doubleClick(): void {
    if (this.points.length >= 3) this.finish();
  }

  finish(): void {
    if (this.points.length < 3) {
      flash('Нужно минимум 3 точки контура');
      return;
    }
    const v = variant();
    const room = areaRoom(v, this.points);
    if (!room) {
      flash(this.level ? 'Перепад — внутри комнаты' : this.ceiling ? 'Зона потолка — внутри комнаты' : 'Участок пола — внутри комнаты');
      return;
    }
    // почти ровные стороны — ровно по осям комнаты
    const contour = squareContour(this.points, planCorners(v), contourAxis(room.contour));
    this.points = [];
    if (this.level) {
      const id = addLevelZone(this.ceiling ? 'ceiling' : 'floor', contour);
      setSelection({ kind: 'room', point: room.labelPoint });
      useEditor.setState({ finishFocus: id });
      this.onPlaced?.();
      return;
    }
    if (this.ceiling) {
      if (!room.labelId || !addCeilingZone(room.labelId, contour)) return this.update();
      setSelection({ kind: 'room', point: room.labelPoint });
      this.onPlaced?.();
      return;
    }
    const id = addFloorFinish({ kind: 'area', contour }, defaultFloorTemplate(room.type));
    if (!id) return this.update();
    setSelection({ kind: 'room', point: room.labelPoint });
    useEditor.setState({ floorFocus: id });
    this.onPlaced?.();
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
      snap: this.cursor && !this.atStart ? { point: this.cursor, kind: this.kind } : null,
      alignGuides: this.aligned?.guides,
      alignTargets: this.aligned?.targets,
      labels,
    });
    setStatus({
      hint: this.atStart
        ? `Щелчок — замкнуть ${this.level ? 'перепад' : this.ceiling ? 'зону потолка' : 'участок пола'}.`
        : this.points.length
          ? 'Следующая точка. Замкнуть — щелчок у первой точки, двойной клик или Enter; Backspace — шаг назад.'
          : this.level
            ? `Перепад ${this.ceiling ? 'потолка: обведите кликами часть, которая ниже' : 'пола: обведите кликами подиум, ступеньку или приямок'} — высоту зададите в свойствах.`
            : this.ceiling
              ? 'Зона потолка: обведите кликами часть комнаты — свой материал, цвет или уровень.'
              : 'Участок пола: обведите кликами часть комнаты со своим покрытием.',
      acceptsLength: false,
      canFinish: this.points.length >= 3,
      step: {
        text: !this.points.length ? 'Укажите первую точку' : this.points.length < 3 ? 'Обведите участок — следующая точка' : 'Замкните контур — щелчок у первой точки или «Завершить»',
        points: this.points.length,
      },
    });
  }
}

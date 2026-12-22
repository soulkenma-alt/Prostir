import { snapPoint } from '../geometry/snap';
import { add, angleOf, dist, len, midpoint, normalize, scale, sub } from '../geometry/vec';
import { systemLayer } from '../model/engCatalog';
import { addRoute, pointPos, pointSystem } from '../model/eng';
import { uid } from '../model/factory';
import { formatLength } from '../model/units';
import type { EngRoute, EngSystem, Id, Point, Variant } from '../model/types';
import { commitVariant, flash, setSelection, useEditor, type OverlayLabel } from '../store/editor';
import { parseExactInput } from './exactInput';
import { setOverlay, setStatus, snapOptions, tolerance, variant } from './helpers';
import type { Tool, ToolPointer } from './types';

/** Ближайшая инженерная точка под курсором (трасса к ней привязывается). */
export function pointAt(v: Variant, p: Point, tol: number): Id | null {
  let best: Id | null = null;
  let bd = tol;
  for (const q of Object.values(v.points)) {
    const pp = pointPos(v, q);
    const d = dist(pp, p);
    if (d < bd) {
      bd = d;
      best = q.id;
    }
  }
  return best;
}

/**
 * Привязка вершины трассы: к инженерной точке (с привязкой), иначе к стенам и узлам.
 * Ни сетки, ни углов 90°/45° — трасса идёт под любым углом, как ломаная в графическом редакторе.
 */
export function snapRouteVertex(e: ToolPointer, v: Variant, anchor: Point | null): { point: Point; attach: Id | null } {
  const id = pointAt(v, e.world, tolerance(e, 12));
  if (id) {
    const pp = pointPos(v, v.points[id]);
    return { point: { x: pp.x, y: pp.y }, attach: id };
  }
  return { point: snapPoint(e.world, v, snapOptions(e, { anchor, grid: false, angle: false })).point, attach: null };
}

/** Насколько близко к первой точке нужно щёлкнуть, чтобы замкнуть контур, px. */
const CLOSE_PX = 16;

/**
 * Трасса кабеля/трубы кликами: каждая точка соединяется с предыдущей прямым отрезком под любым углом.
 * Клик по точке (розетке, выводу) — трасса к ней привязана (спуск/подъём считается сам).
 * Клик рядом с первой точкой (она подсвечивается) — контур замыкается и рисование заканчивается.
 * Enter / двойной клик — закончить открытую трассу; ПКМ / Esc — отменить. Длину участка можно ввести числом.
 */
export class RouteTool implements Tool {
  id = 'route' as const;
  private points: Point[] = [];
  private attach: (Id | null)[] = [];
  private cursor: { point: Point; attach: Id | null } | null = null;
  /** Курсор у первой точки — следующий клик замкнёт контур. */
  private atStart = false;
  private pressed = false;

  activate(): void {
    this.reset();
  }

  deactivate(): void {
    this.points = [];
    this.attach = [];
    this.cursor = null;
    this.atStart = false;
    setOverlay({});
  }

  private reset(): void {
    this.points = [];
    this.attach = [];
    this.atStart = false;
    this.update();
  }

  pointerDown(e: ToolPointer): void {
    if (e.button === 0) this.pressed = true;
  }

  private track(e: ToolPointer): void {
    const first = this.points[0];
    this.atStart = !!first && this.points.length >= 3 && dist(e.world, first) <= tolerance(e, CLOSE_PX);
    this.cursor = this.atStart ? { point: first, attach: this.attach[0] } : snapRouteVertex(e, variant(), this.points[this.points.length - 1] ?? null);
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
      this.finish(true);
      return;
    }
    const first = this.points[0];
    if (first && this.points.length < 3 && dist(e.world, first) <= tolerance(e, CLOSE_PX) && this.points.length > 1) {
      flash('Чтобы замкнуть контур, нужно минимум 3 точки');
      return;
    }
    this.place(this.cursor!.point, this.cursor!.attach);
  }

  private place(p: Point, attach: Id | null): void {
    const last = this.points[this.points.length - 1];
    if (last && dist(last, p) < 1) return;
    this.points.push(p);
    this.attach.push(attach);
    this.update();
  }

  doubleClick(): void {
    // контур уже замкнули первым щелчком — ничего не делаем
    if (this.points.length) this.finish(false);
  }

  finish(closed = false): void {
    const t = useEditor.getState().routeTemplate;
    const zone = t.closed;
    const isClosed = zone || closed;
    const need = isClosed ? 3 : 2;
    if (this.points.length < need) {
      flash(isClosed ? 'Нужно минимум 3 точки контура' : 'Нужно минимум 2 точки');
      return;
    }
    const v = variant();
    // система и группа — из шаблона или из первой привязанной точки
    const firstAttached = this.attach.map((a) => (a ? v.points[a] : undefined)).find(Boolean);
    const system: EngSystem = zone ? 'climate' : t.system !== 'auto' ? t.system : firstAttached ? pointSystem(firstAttached) : 'power';
    const groupId = t.groupId ?? this.attach.map((a) => (a ? v.points[a]?.groupId : undefined)).find(Boolean);
    const layer = useEditor.getState().project.layers[systemLayer(system)];
    if (layer.locked || !layer.visible) {
      flash('Слой скрыт или заблокирован');
      return;
    }
    const r: EngRoute = {
      id: uid(),
      system,
      points: this.points,
      attach: this.attach,
      level: zone ? 'floor' : t.level,
      ...(t.level === 'custom' && !zone ? { levelHeight: t.levelHeight } : {}),
      ...(groupId ? { groupId } : {}),
      ...(t.shape === 'curve' ? { shape: 'curve' as const } : {}),
      ...(isClosed ? { closed: true } : {}),
      ...(zone ? { zone: true, label: 'Тёплый пол' } : {}),
    };
    commitVariant(zone ? 'Зона тёплого пола' : isClosed ? 'Замкнутая трасса' : 'Трасса', addRoute(v, r));
    setSelection({ kind: 'route', id: r.id });
    this.reset();
  }

  applyLength(text: string): boolean {
    const last = this.points[this.points.length - 1];
    if (!last) return false;
    const st = useEditor.getState().project.settings;
    const parsed = parseExactInput(text, st.unit);
    if (!parsed) return false;
    // направление — прямо на курсор, без округления угла
    const raw = this.cursor ? sub(this.cursor.point, last) : { x: 1, y: 0 };
    const dir = len(raw) < 1e-6 ? { x: 1, y: 0 } : normalize(raw);
    this.place(add(last, scale(dir, parsed.values[0])), null);
    return true;
  }

  abortGesture(): void {
    this.pressed = false;
  }

  cancel(): boolean {
    if (this.points.length) {
      this.reset();
      return true;
    }
    return false;
  }

  keyDown(e: KeyboardEvent): boolean {
    if (e.key === 'Enter' && this.points.length >= 2) {
      this.finish(false);
      return true;
    }
    if (e.key === 'Backspace' && this.points.length) {
      this.points.pop();
      this.attach.pop();
      this.update();
      return true;
    }
    return false;
  }

  private update(): void {
    const t = useEditor.getState().routeTemplate;
    const unit = useEditor.getState().project.settings.unit;
    const pts = this.cursor && this.points.length ? [...this.points, this.cursor.point] : this.points;
    const labels: OverlayLabel[] = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      if (dist(pts[i], pts[i + 1]) < 1) continue;
      labels.push({ at: midpoint(pts[i], pts[i + 1]), text: formatLength(dist(pts[i], pts[i + 1]), unit), angle: angleOf(sub(pts[i + 1], pts[i])) });
    }
    setOverlay({
      // открытая ломаная: к первой точке линия идёт только когда курсор на ней
      path: pts.length >= 2 ? pts : undefined,
      closeTarget: this.points.length >= 3 ? (this.atStart ? this.points[0] : undefined) : undefined,
      markers: this.points,
      snap: this.cursor && !this.atStart ? { point: this.cursor.point, kind: this.cursor.attach ? 'node' : 'grid' } : null,
      labels,
    });
    setStatus({
      hint: this.atStart
        ? 'Щелчок — замкнуть контур и закончить.'
        : t.closed
          ? 'Зона тёплого пола: обведите контур кликами. Замкнуть — щелчок у первой точки.'
          : this.points.length
            ? 'Следующая точка (под любым углом; клик по розетке/выводу — привязать). Enter или двойной клик — закончить, щелчок у первой точки — замкнуть, Backspace — шаг назад, правая кнопка мыши — отменить.'
            : 'Трасса: первый клик — начало (щиток, стояк или точка). Уровень прокладки — в панели.',
      acceptsLength: this.points.length > 0,
      lengthPrompt: 'Длина участка',
      canFinish: this.points.length >= (t.closed ? 3 : 2),
    });
  }
}

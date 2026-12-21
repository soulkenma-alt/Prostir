// Полотно пола мышью (11.12.2026): в «Отделке» у выбранной комнаты с раскладкой пол тащится как мебель (сдвиг начальной точки сетки),
// ручка ⟳ поворачивает направление рядов вокруг центра комнаты (1°, Shift — 15°, прилипает к направлениям стен ±3°).
// Единое полотно — правится главное покрытие, ряды во всех его комнатах едут вместе.
import { getDerived, type NamedRoom } from '../geometry/derived';
import { floorLayoutOf, layoutMaster } from '../geometry/finish/floorLayout';
import { snapRotation, wallDirections } from '../geometry/furniture/furnitureRotate';
import { dist } from '../geometry/vec';
import type { FloorFinish } from '../model/finish';
import type { Id, Point, Project, Variant } from '../model/types';

/** Ручка поворота полотна: от центра комнаты по направлению рядов, на постоянном расстоянии в пикселях. */
export const LAYOUT_HANDLE_PX = 64;
export const LAYOUT_HANDLE_RADIUS_PX = 13;

export interface LayoutGrip {
  /** Главное покрытие полотна (его origin и angle). */
  finishId: Id;
  origin: Point;
  angle: number;
  center: Point;
  room: NamedRoom;
}

/** Покрытие всей комнаты с раскладкой → что тащить. Нет раскладки — null. */
export function layoutGrip(v: Variant, p: Pick<Project, 'materials'>, room: NamedRoom | null | undefined): LayoutGrip | null {
  if (!room?.labelId) return null;
  const f = Object.values(v.finishes.floors).find((x) => x.target.kind === 'room' && x.target.labelId === room.labelId);
  if (!f?.layout) return null;
  const info = floorLayoutOf(v, p, f.id);
  if (!info) return null;
  const master = layoutMaster(v, f);
  return { finishId: master.id, origin: info.spec.origin, angle: info.spec.angle, center: room.labelPoint, room };
}

export function layoutHandlePoint(g: Pick<LayoutGrip, 'center' | 'angle'>, scale: number): Point {
  const a = (g.angle * Math.PI) / 180;
  const r = LAYOUT_HANDLE_PX / scale;
  return { x: g.center.x + Math.cos(a) * r, y: g.center.y + Math.sin(a) * r };
}

export const norm180 = (a: number) => ((a % 180) + 180) % 180;

/** Вариант с новой начальной точкой и углом полотна (у главного покрытия). */
export function withLayoutPose(v: Variant, finishId: Id, origin: Point, angle: number): Variant {
  const f = v.finishes.floors[finishId];
  if (!f?.layout) return v;
  const next: FloorFinish = { ...f, layout: { ...f.layout, doorRow: undefined, origin: { x: Math.round(origin.x * 10) / 10, y: Math.round(origin.y * 10) / 10 }, angle: Math.round(norm180(angle) * 10) / 10 } };
  return { ...v, finishes: { ...v.finishes, floors: { ...v.finishes.floors, [finishId]: next } } };
}

/** Сдвиг полотна на delta; начальная точка прилипает к углам комнаты (tol, мм). */
export function moveLayout(v: Variant, g: LayoutGrip, delta: Point, tol: number): Variant {
  let o = { x: g.origin.x + delta.x, y: g.origin.y + delta.y };
  if (tol > 0) {
    let best = tol;
    for (const c of g.room.contour) {
      const d = dist(c, o);
      if (d < best) {
        best = d;
        o = c;
      }
    }
  }
  return withLayoutPose(v, g.finishId, o, g.angle);
}

/** Поворот полотна вокруг центра комнаты: угол курсора от начала жеста; Shift — шаг 15°, иначе 1° с прилипанием к стенам. */
export function turnLayout(v: Variant, g: LayoutGrip, from: Point, to: Point, shift: boolean): { variant: Variant; angle: number } {
  const c = g.center;
  const a0 = Math.atan2(from.y - c.y, from.x - c.x);
  const a1 = Math.atan2(to.y - c.y, to.x - c.x);
  const raw = g.angle + ((a1 - a0) * 180) / Math.PI;
  let angle: number;
  if (shift) angle = Math.round(raw / 15) * 15;
  else {
    const snapped = snapRotation(raw, wallDirections(getDerived(v).geom), 3);
    angle = snapped ?? Math.round(raw);
  }
  const d = ((angle - g.angle) * Math.PI) / 180;
  const cs = Math.cos(d);
  const sn = Math.sin(d);
  const ox = g.origin.x - c.x;
  const oy = g.origin.y - c.y;
  const origin = { x: c.x + ox * cs - oy * sn, y: c.y + ox * sn + oy * cs };
  return { variant: withLayoutPose(v, g.finishId, origin, angle), angle: norm180(angle) };
}

// Предмет остаётся в своей комнате (14.12.2026): пока курсор в комнате, предмет ездит, липнет и упирается только в ней
// и не проваливается сквозь стену к соседям. В другую комнату — если курсор ушёл в неё глубже 300 мм, прошёл через
// дверной проём или с Alt (свободно). Без React и Konva.
import { getDerived } from '../geometry/derived';
import { allOpenings, wallPoint } from '../geometry/walls/openings';
import { pointInPolygon } from '../geometry/polygon';
import { projectOnSegment } from '../geometry/segment';
import type { Point, Variant } from '../model/types';
import { hasBalconyDoor } from '../model/windowLayout';

export const ROOM_SWITCH_DEPTH = 300;

/** Контур комнаты под точкой (чистовой). */
export function roomContourAt(v: Variant, p: Point): Point[] | null {
  for (const r of getDerived(v).rooms) if (pointInPolygon(p, r.contour) && !r.holes.some((h) => pointInPolygon(p, h))) return r.contour;
  return null;
}

/** Расстояние от точки внутри контура до его края. */
export function depthInside(p: Point, contour: Point[]): number {
  let d = Infinity;
  for (let i = 0; i < contour.length; i++) d = Math.min(d, projectOnSegment(p, contour[i], contour[(i + 1) % contour.length]).dist);
  return d;
}

/** Дверные проёмы и проходы: прямоугольник через толщину стены и по 300 мм с каждой стороны. */
export function doorwayZones(v: Variant): Point[][] {
  const out: Point[][] = [];
  for (const og of allOpenings(v, getDerived(v).geom)) {
    const k = og.opening.kind;
    if (k !== 'door' && k !== 'passage' && !hasBalconyDoor(og.opening)) continue;
    const t0 = og.oMin - ROOM_SWITCH_DEPTH;
    const t1 = og.oMax + ROOM_SWITCH_DEPTH;
    out.push([wallPoint(og, og.s0, t0), wallPoint(og, og.s1, t0), wallPoint(og, og.s1, t1), wallPoint(og, og.s0, t1)]);
  }
  return out;
}

const keyOf = (c: Point[] | null) => (c ? c.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(';') : '');

/** Удержание в комнате на время одного переноса (инструмент хранит его между движениями курсора). */
export class RoomLock {
  private room: Point[] | null = null;
  private viaDoor = false;

  reset(): void {
    this.room = null;
    this.viaDoor = false;
  }

  /** Начало переноса: комната предмета (по его центру). */
  start(v: Variant, at: Point): void {
    this.room = roomContourAt(v, at);
    this.viaDoor = false;
  }

  /** Комната, в которой держим предмет при курсоре cursor (null — не держим: вне комнат или Alt). */
  update(v: Variant, cursor: Point, free: boolean): Point[] | null {
    const here = roomContourAt(v, cursor);
    if (free) {
      this.room = here;
      return null;
    }
    if (doorwayZones(v).some((z) => pointInPolygon(cursor, z))) this.viaDoor = true;
    if (!here) return this.room;
    if (!this.room || keyOf(here) === keyOf(this.room)) {
      this.room = here;
      if (!doorwayZones(v).some((z) => pointInPolygon(cursor, z))) this.viaDoor = false;
      return this.room;
    }
    // курсор в другой комнате: через дверь или глубже 300 мм — переходим
    if (this.viaDoor || depthInside(cursor, here) >= ROOM_SWITCH_DEPTH) {
      this.room = here;
      this.viaDoor = false;
    }
    return this.room;
  }
}

/** Центр предмета вне комнаты — на ближайшую точку контура и внутрь на половину меньшего размера. */
export function clampIntoRoom(c: Point, room: Point[], inset: number): Point {
  if (pointInPolygon(c, room)) return c;
  let best: { q: Point; a: Point; b: Point; d: number } | null = null;
  for (let i = 0; i < room.length; i++) {
    const a = room[i];
    const b = room[(i + 1) % room.length];
    const pr = projectOnSegment(c, a, b);
    if (!best || pr.dist < best.d) best = { q: pr.point, a, b, d: pr.dist };
  }
  if (!best) return c;
  const dx = best.b.x - best.a.x;
  const dy = best.b.y - best.a.y;
  const l = Math.hypot(dx, dy) || 1;
  let n = { x: -dy / l, y: dx / l };
  const probe = { x: best.q.x + n.x * 5, y: best.q.y + n.y * 5 };
  if (!pointInPolygon(probe, room)) n = { x: -n.x, y: -n.y };
  return { x: best.q.x + n.x * inset, y: best.q.y + n.y * inset };
}

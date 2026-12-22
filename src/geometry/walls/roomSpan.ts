// Видимая сторона комнаты у места на стене (22.12.2026): от угла до угла, как подписана длина на плане. Стена под прибором может быть
// короче (разделена на части) или вовсе стеной соседней комнаты (общая стена — две наложенные): её концы — не углы этой комнаты.
import type { Id, Point, Variant } from '../../model/types';
import { getDerived, type Derived } from '../derived';
import { simplifyPolygon } from '../polygon';
import { cross, dot, sub } from '../vec';
import { faceRange, wallPoint, type OpeningGeom } from './openings';
import { roomAt } from './rooms';

/** Грани расходятся до 3 мм — одна прямая (как у подписей длин). */
const LINE = 3;
/** Насколько грань комнаты может быть дальше грани своей стены (соседняя стена пары толще), мм. */
const REACH = 700;

/**
 * Участок стороны комнаты, на котором лежит at: расстояния до его углов вдоль dir (s0 ≤ 0 ≤ s1). out — куда смотрит грань.
 * Условная граница углом не считается: стена за ней продолжается. null — с этой стороны комнаты нет.
 */
export function roomSpan(d: Pick<Derived, 'rooms'>, at: Point, dir: Point, out: Point): { s0: number; s1: number } | null {
  let room = null;
  for (let k = 5; k <= REACH && !room; k += 20) room = roomAt(d.rooms, { x: at.x + out.x * k, y: at.y + out.y * k });
  if (!room) return null;
  type Edge = { lo: number; hi: number; t: number };
  const edges = (r: { contour: Point[]; holes: Point[][] }): Edge[] =>
    [r.contour, ...r.holes].flatMap((ring) => {
      const c = simplifyPolygon(ring, LINE);
      return c.flatMap((p, i) => {
        const q = c[(i + 1) % c.length];
        const L = Math.hypot(q.x - p.x, q.y - p.y);
        if (L < 1 || Math.abs(cross(sub(q, p), dir)) / L > 0.01) return [];
        const [a, b] = [dot(sub(p, at), dir), dot(sub(q, at), dir)];
        return [{ lo: Math.min(a, b), hi: Math.max(a, b), t: dot(sub(p, at), out) }];
      });
    });
  const own = edges(room)
    .filter((e) => e.lo <= 1 && e.hi >= -1 && e.t > -20 && e.t < REACH)
    .sort((a, b) => Math.abs(a.t) - Math.abs(b.t))[0];
  if (!own) return null;
  let { lo, hi } = own;
  // за условной границей стена идёт дальше — в соседней комнате та же грань с того же места
  const rest = d.rooms.filter((r) => r !== room).flatMap(edges);
  for (let i = 0; i < rest.length; i++) {
    const next = rest.find((e) => Math.abs(e.t - own.t) <= LINE && ((Math.abs(e.lo - hi) < 2 && e.hi > hi + 1) || (Math.abs(e.hi - lo) < 2 && e.lo < lo - 1)));
    if (!next) break;
    lo = Math.min(lo, next.lo);
    hi = Math.max(hi, next.hi);
  }
  return { s0: Math.min(0, lo), s1: Math.max(0, hi) };
}

/** Углы для размеров проёма (вдоль опорной линии его стены) — видимые углы комнаты; комнаты нет — концы грани. */
export function openingSpan(d: Pick<Derived, 'rooms'>, og: Pick<OpeningGeom, 'wall' | 'dir' | 'n' | 's0' | 's1' | 'oMin' | 'oMax'>, side: 'min' | 'max'): [number, number] {
  const s = (og.s0 + og.s1) / 2;
  const span = roomSpan(d, wallPoint(og, s, side === 'max' ? og.oMax : og.oMin), og.dir, side === 'max' ? og.n : { x: -og.n.x, y: -og.n.y });
  return span ? [s + span.s0, s + span.s1] : faceRange(og, side);
}

/** Часть стены (или наложенная стена) того же направления, на которой помещается отрезок lo…hi стены wallId; shift — её начало. */
export function wallPartAt(v: Variant, wallId: Id, lo: number, hi: number): { wallId: Id; shift: number } | null {
  const g = getDerived(v).geom.walls;
  const own = g.get(wallId);
  if (!own) return null;
  const u = { x: (own.b.x - own.a.x) / own.length, y: (own.b.y - own.a.y) / own.length };
  if (lo >= -0.5 && hi <= own.length + 0.5) return { wallId, shift: 0 };
  for (const w of g.values()) {
    if (w.wall.id === wallId || w.wall.kind === 'virtual' || w.length < 1) continue;
    const shift = dot(sub(w.a, own.a), u);
    if (dot(sub(w.b, w.a), u) / w.length < 0.9999 || Math.abs(cross(u, sub(w.a, own.a))) > LINE) continue;
    if (lo >= shift - 0.5 && hi <= shift + w.length + 0.5) return { wallId: w.wall.id, shift };
  }
  return null;
}

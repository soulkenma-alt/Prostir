// Люк на коробе, колонне, зашитом стояке (23.12.2026): встаёт на сторону короба, как настенная точка на стену, и едет за ним.
import type { EngPoint, Id, Point, Variant } from '../../model/types';
import { signedArea } from '../polygon';
import { add, dot, normalize, scale, sub } from '../vec';
import { boxPolygon } from '../walls/boxes';
import { roomAt } from '../walls/rooms';
import { getDerived } from '../derived';

export interface BoxSpot {
  onBox: NonNullable<EngPoint['onBox']>;
  pos: Point;
  rotation: number;
  d: number;
}

/** Сторона короба: начало, направление, длина, нормаль наружу. */
function sideOf(poly: Point[], edge: number) {
  const a = poly[edge % poly.length];
  const b = poly[(edge + 1) % poly.length];
  const dir = normalize(sub(b, a));
  const s = signedArea(poly) > 0 ? 1 : -1;
  return { a, dir, len: Math.hypot(b.x - a.x, b.y - a.y), out: { x: dir.y * s, y: -dir.x * s } };
}
const turnOf = (out: Point) => Math.round((((Math.atan2(-out.x, out.y) * 180) / Math.PI + 360) % 360) * 1e6) / 1e6;

/** Ближайшая сторона короба, выходящая в комнату, куда влезает люк шириной w. */
export function nearBoxSide(v: Variant, p: Point, w: number, maxDist: number): BoxSpot | null {
  let best: BoxSpot | null = null;
  for (const b of Object.values(v.boxes ?? {})) {
    if (b.round || b.role === 'beam') continue;
    const poly = boxPolygon(b);
    poly.forEach((_, edge) => {
      const s = sideOf(poly, edge);
      if (s.len < w) return;
      const t = Math.max(w / 2, Math.min(s.len - w / 2, dot(sub(p, s.a), s.dir)));
      const pos = add(s.a, scale(s.dir, t));
      const d = Math.hypot(p.x - pos.x, p.y - pos.y);
      if (d > maxDist || (best && d >= best.d) || !roomAt(getDerived(v).rooms, add(pos, scale(s.out, 30)))) return;
      best = { onBox: { id: b.id, edge, at: Math.round(t) }, pos, rotation: turnOf(s.out), d };
    });
  }
  return best;
}

/** Правка плана: люки — на своих сторонах коробов; короб удалили — люк остаётся на месте сам по себе. */
export function syncOnBox(v: Variant): Variant {
  let points: Record<Id, EngPoint> = v.points;
  for (const p of Object.values(v.points ?? {})) {
    if (!p.onBox) continue;
    const b = v.boxes?.[p.onBox.id];
    let next: EngPoint;
    if (!b) next = { ...p, onBox: undefined };
    else {
      const poly = boxPolygon(b);
      const s = sideOf(poly, Math.min(p.onBox.edge, poly.length - 1));
      const pos = add(s.a, scale(s.dir, Math.min(p.onBox.at, s.len)));
      next = { ...p, x: pos.x, y: pos.y, rotation: turnOf(s.out) };
    }
    if (next.onBox !== p.onBox || Math.abs(next.x - p.x) > 0.01 || Math.abs(next.y - p.y) > 0.01 || next.rotation !== p.rotation) points = { ...points, [p.id]: next };
  }
  return points === v.points ? v : { ...v, points };
}

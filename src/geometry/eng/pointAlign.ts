// Выравнивание точек (22.12.2026): настенные — по розеткам, проёмам и мебели у этой стены, светильники — по другим светильникам,
// мебели, проёмам и центру комнаты; расстояния свободной точки до стен.
import { pointPos } from '../../model/eng';
import { pointBox } from '../../model/pointSize';
import { formatLength } from '../../model/units';
import type { Id, LengthUnit, Point, Variant, WallHost } from '../../model/types';
import { getDerived } from '../derived';
import { isPassive } from '../families';
import { add, dot, normalize, scale, sub } from '../vec';
import { openingSnapLines, type OpeningSnapLine } from '../walls/openingSnap';
import { openingGeom, wallPoint } from '../walls/openings';
import { roomAt } from '../walls/rooms';

const lookOf = (rotation: number): Point => ({ x: -Math.sin((rotation * Math.PI) / 180), y: Math.cos((rotation * Math.PI) / 180) });
/** Комната, в которую смотрит настенная точка (или где стоит свободная). */
function roomOf(v: Variant, p: { x: number; y: number; rotation: number }, onWall: boolean) {
  const out = lookOf(p.rotation);
  return roomAt(getDerived(v).rooms, onWall ? { x: p.x + out.x * 30, y: p.y + out.y * 30 } : p);
}

/** Линии выравнивания вдоль стены: проёмы, мебель и короба у стены, точки этой комнаты (и на стене напротив, и светильники). */
export function pointSnapLines(v: Variant, host: WallHost, except: Set<Id>): OpeningSnapLine[] {
  const gw = getDerived(v).geom.walls.get(host.wallId);
  if (!gw) return [];
  const u = normalize(sub(gw.b, gw.a));
  const S = (p: Point) => dot(sub(p, gw.a), u);
  const out = openingSnapLines(v, host.wallId);
  const me = pointPos(v, { host, x: 0, y: 0, rotation: 0 } as never);
  const room = roomOf(v, me, true);
  for (const p of Object.values(v.points ?? {})) {
    if (except.has(p.id)) continue;
    const pp = pointPos(v, p);
    if (room && roomOf(v, pp, !!p.host) !== room) continue;
    const along = Math.abs(dot(lookOf(pp.rotation), u)) < 0.02;
    // точка на соседней (поперечной) стене стоит в углу — по ней ровнять нечего
    if (p.host && !along) continue;
    const ref = { x: pp.x, y: pp.y };
    const s = S(ref);
    out.push({ s, kind: 'center', ref });
    const half = p.host ? pointBox(p).w / 2 : 0;
    if (half) out.push({ s: s - half, kind: 'edge', ref }, { s: s + half, kind: 'edge', ref });
  }
  return out;
}

/** Направляющая поперёк стены через место привязки — до того, с чем совпало. */
export function snapGuide(v: Variant, host: WallHost, line: OpeningSnapLine, at: number): { from: Point; to: Point } | null {
  const gw = getDerived(v).geom.walls.get(host.wallId);
  if (!gw) return null;
  const u = normalize(sub(gw.b, gw.a));
  const n = { x: -u.y, y: u.x };
  const ts = [...gw.polygon, line.ref].map((q) => dot(sub(q, gw.a), n));
  const P = (t: number) => add(add(gw.a, scale(u, at)), scale(n, t));
  return { from: P(Math.min(...ts) - 150), to: P(Math.max(...ts) + 150) };
}

const boxCenter = (c: Point[]): Point => {
  const xs = c.map((p) => p.x);
  const ys = c.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
};
/** Центр комнаты, где стоит точка. */
export function roomCenter(v: Variant, p: Point): Point | null {
  const r = roomAt(getDerived(v).rooms, p);
  return r ? boxCenter(r.contour) : null;
}

/** С чем ровнять свободную точку: точки, мебель и проёмы этой комнаты, её центр. */
export function freeTargets(v: Variant, at: Point, except: Set<Id>): Point[] {
  const d = getDerived(v);
  const room = roomAt(d.rooms, at);
  const out: Point[] = [];
  for (const p of Object.values(v.points ?? {})) {
    if (except.has(p.id)) continue;
    const pp = pointPos(v, p);
    if (!room || roomOf(v, pp, !!p.host) === room) out.push({ x: pp.x, y: pp.y });
  }
  if (!room) return out;
  // центр комнаты — первым: при равном расстоянии важнее он
  out.unshift(boxCenter(room.contour));
  for (const f of Object.values(v.furniture)) if (!isPassive(f) && roomAt(d.rooms, f) === room) out.push({ x: f.x, y: f.y });
  for (const o of Object.values(v.openings)) {
    const og = openingGeom(d.geom, o);
    if (!og) continue;
    const s = (og.s0 + og.s1) / 2;
    const near = [og.oMin - 30, og.oMax + 30].some((t) => roomAt(d.rooms, wallPoint(og, s, t)) === room);
    if (near) out.push(wallPoint(og, s, (og.oMin + og.oMax) / 2));
  }
  return out;
}

export type FreeSide = 'left' | 'right' | 'top' | 'bottom';
/** Расстояния от свободной точки до стен комнаты по горизонтали и вертикали чертежа. */
export function wallDistances(v: Variant, at: Point): Record<FreeSide, { d: number; to: Point }> | null {
  const room = roomAt(getDerived(v).rooms, at);
  if (!room) return null;
  const ray = (axis: 'x' | 'y', sign: 1 | -1) => {
    const o = axis === 'x' ? 'y' : 'x';
    let best = Infinity;
    for (const ring of [room.contour, ...room.holes])
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length];
        if (a[o] > at[o] === b[o] > at[o]) return;
        const k = a[axis] + ((at[o] - a[o]) / (b[o] - a[o])) * (b[axis] - a[axis]);
        const d = (k - at[axis]) * sign;
        if (d >= 0 && d < best) best = d;
      });
    return best < Infinity ? { d: best, to: { ...at, [axis]: at[axis] + best * sign } as Point } : null;
  };
  const [left, right, top, bottom] = [ray('x', -1), ray('x', 1), ray('y', -1), ray('y', 1)];
  return left && right && top && bottom ? { left, right, top, bottom } : null;
}

/** Размерные линии светильника до четырёх стен комнаты. */
export function freeDims(v: Variant, at: Point, unit: LengthUnit): { from: Point; to: Point; text: string }[] {
  const wd = wallDistances(v, at);
  return wd
    ? Object.values(wd)
        .filter((q) => q.d > 1)
        .map((q) => ({ from: at, to: q.to, text: formatLength(q.d, unit) }))
    : [];
}

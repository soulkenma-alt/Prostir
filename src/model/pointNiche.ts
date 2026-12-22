// Прибор в нише (22.12.2026): радиатор, розетка, щит целиком внутри ниши стоят на её дне, а не на грани стены,
// и расстояния считаются от краёв ниши. Отдельно ничего не хранится — видно по месту: сдвинули нишу или прибор — пересчитается.
import { wallOffsets } from '../geometry/walls/joints';
import { isNiche, openingOutline } from '../geometry/walls/openingProfile';
import { pointInPolygon } from '../geometry/polygon';
import { add, dot, normalize, perp, scale, sub } from '../geometry/vec';
import { hostOnWall, pointPos } from './eng';
import { pointBox, type SizedPoint } from './pointSize';
import type { EngPoint, Id, Opening, Point, Variant, WallHost } from './types';

interface NicheFace {
  o: Opening;
  /** Середина ниши на грани стены, вдоль стены и в комнату. */
  c: Point;
  u: Point;
  out: Point;
  depth: number;
  z0: number;
  z1: number;
}

const cache = new WeakMap<Variant, NicheFace[]>();
function nichesOf(v: Variant): NicheFace[] {
  const old = cache.get(v);
  if (old) return old;
  const list: NicheFace[] = [];
  for (const o of Object.values(v.openings ?? {})) {
    const w = isNiche(o) ? v.walls[o.wallId] : undefined;
    const a = w && v.nodes[w.startNodeId];
    const b = w && v.nodes[w.endNodeId];
    if (!w || !a || !b || o.cut?.kind !== 'recess') continue;
    const u = normalize(sub(b, a));
    const n = perp(u);
    const [oMin, oMax] = wallOffsets(w);
    const max = o.cut.side === 'max';
    list.push({ o, c: add(add(a, scale(u, o.offset)), scale(n, max ? oMax : oMin)), u, out: max ? n : scale(n, -1), depth: o.cut.depth, z0: o.sill, z1: o.sill + o.height });
  }
  cache.set(v, list);
  return list;
}

export interface NicheSeat {
  openingId: Id;
  name: 'ниша';
  /** От середины прибора до краёв ниши вдоль стены (s0 ≤ 0 ≤ s1 — прибор внутри), в направлении стены прибора. */
  s0: number;
  s1: number;
  z0: number;
  z1: number;
  /** Насколько дно ниши глубже грани, на которой держится прибор. */
  deep: number;
  /** Помещается ли прибор в нишу целиком. */
  fits: boolean;
}
type Placed = SizedPoint & Pick<EngPoint, 'host'>;

const dirs = (v: Variant, host: WallHost) => {
  const pp = pointPos(v, { host, x: 0, y: 0, rotation: 0 } as EngPoint);
  const r = (pp.rotation * Math.PI) / 180;
  const w = v.walls[host.wallId];
  return { pp, out: { x: -Math.sin(r), y: Math.cos(r) }, u: normalize(sub(v.nodes[w.endNodeId], v.nodes[w.startNodeId])) };
};

/** Ниши, в чьих боковых границах середина прибора (того же направления грани). */
function around(v: Variant, p: Placed): (NicheSeat & { n: NicheFace; s: number })[] {
  if (!p.host || p.host.reveal || !v.walls[p.host.wallId]) return [];
  const all = nichesOf(v);
  if (!all.length) return [];
  const { pp, out, u } = dirs(v, p.host);
  const box = pointBox(p);
  return all.flatMap((n) => {
    if (dot(n.out, out) < 0.9999) return [];
    const d = sub(pp, n.c);
    const off = dot(d, out);
    // та же грань (или грань наложенной стены соседа рядом с ней)
    if (Math.abs(off) > 60) return [];
    const s = dot(d, u);
    if (Math.abs(s) > n.o.width / 2) return [];
    return [{ n, s, openingId: n.o.id, name: 'ниша' as const, s0: -n.o.width / 2 - s, s1: n.o.width / 2 - s, z0: n.z0, z1: n.z1, deep: n.depth + off, fits: box.w <= n.o.width + 1 && box.hi - box.lo <= n.z1 - n.z0 + 1 }];
  });
}

/** Ниша за прибором: его середина между её боками, на любой высоте. */
export const nicheBehind = (v: Variant, p: Placed): NicheSeat | null => around(v, p)[0] ?? null;

/** Ниша, в которой прибор стоит целиком; null — стоит на стене. */
export function nicheOf(v: Variant, p: Placed & Pick<EngPoint, 'height'>): NicheSeat | null {
  const box = pointBox(p);
  for (const x of around(v, p)) {
    if (x.s0 > -box.w / 2 + 1 || x.s1 < box.w / 2 - 1 || p.height + box.lo < x.z0 - 1 || p.height + box.hi > x.z1 + 1) continue;
    if (x.n.o.profile && x.n.o.profile.shape !== 'rectangle') {
      // арка, круг, свой контур — углы прибора внутри контура
      const poly = openingOutline(x.n.o);
      const k = dot(x.n.u, dirs(v, p.host!).u);
      const corners = [-1, 1].flatMap((q) => [box.lo, box.hi].map((z) => ({ x: x.n.o.width / 2 + (x.s + (q * Math.max(0, box.w - 2)) / 2) * k, y: p.height + z + (z === box.lo ? 1 : -1) })));
      if (!corners.every((c) => pointInPolygon(c, poly))) continue;
    }
    return x;
  }
  return null;
}

/** Ниша, которую прибор задевает, но стоит не в ней: встанет — или не помещается (`fits`). */
export function nicheNear(v: Variant, p: Placed & Pick<EngPoint, 'height'>): NicheSeat | null {
  if (nicheOf(v, p)) return null;
  const box = pointBox(p);
  return around(v, p).find((x) => Math.min(p.height + box.hi, x.z1) - Math.max(p.height + box.lo, x.z0) >= Math.min(box.hi - box.lo, x.z1 - x.z0) / 2 - 0.5) ?? null;
}

/** Поставить прибор в нишу, которую он задевает: сдвинуть вдоль стены и по высоте, только чтобы поместился. null — некуда или не помещается. */
export function seatInNiche(v: Variant, p: EngPoint): EngPoint | null {
  const x = nicheNear(v, p);
  if (!x?.fits || !p.host) return null;
  const box = pointBox(p);
  const d = Math.max(0, x.s0 + box.w / 2) - Math.max(0, box.w / 2 - x.s1);
  const height = Math.min(x.z1 - box.hi, Math.max(x.z0 - box.lo, p.height));
  const next = { ...p, height, host: d ? hostOnWall(v, { ...p.host, offset: p.host.offset + d }) : p.host };
  return nicheOf(v, next) ? next : null;
}

/** Открыли проект: крупные приборы, которые раньше стояли поверх ниши, — внутрь. */
export function devicesIntoNiches(v: Variant): Variant {
  let points = v.points;
  for (const p of Object.values(v.points ?? {})) {
    const box = pointBox(p);
    const q = box.w >= 200 ? seatInNiche(v, p) : null;
    if (q) points = { ...points, [p.id]: q };
  }
  return points === v.points ? v : { ...v, points };
}

/** Настоящее место прибора: в нише — на её дне, иначе — на грани стены (`pointPos`). */
export function pointPlace(v: Variant, p: EngPoint): { x: number; y: number; rotation: number } {
  const pos = pointPos(v, p);
  const x = p.host ? nicheOf(v, p) : null;
  if (!x) return pos;
  const r = (pos.rotation * Math.PI) / 180;
  return { x: pos.x + Math.sin(r) * x.deep, y: pos.y - Math.cos(r) * x.deep, rotation: pos.rotation };
}

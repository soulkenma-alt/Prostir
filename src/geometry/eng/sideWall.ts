// Боковая стена у радиатора и полотенцесушителя (23.12.2026): докуда дойдёт труба, если вести её не назад в стену, а вбок.
// Боковая стена — первая преграда на этом расстоянии от стены прибора: бок его ниши, соседняя стена комнаты или короб.
import { pointPos } from '../../model/eng';
import { pointBox } from '../../model/pointSize';
import { nicheOf, pointPlace } from '../../model/pointNiche';
import type { EngPoint, Point, Variant } from '../../model/types';
import { getDerived } from '../derived';
import { cross, dot, sub } from '../vec';
import { boxOverlapsZ, boxPolygon } from '../walls/boxes';
import { roomAt } from '../walls/rooms';
import { exitOf, pipeGap } from './devicePorts';

/** Мельче этой ниши трубу в её бок не завести, мм; труба не ближе этого к краю ниши. */
const MIN_NICHE = 40;
const LIP = 20;
/** Где шли бы трубы без ниши. */
const ownGap = (p: EngPoint) => pipeGap({ ...p, sideAt: undefined });
/** Прибор в нише: вбок — трубы внутри ниши, открыто к стояку — перед стеной, а не сквозь бок ниши. */
function nicheGap(v: Variant, p: EngPoint): number | undefined {
  const n = nicheOf(v, p);
  if (!n || n.deep < MIN_NICHE) return undefined;
  const own = ownGap(p);
  const gap = exitOf(p) === 'side' ? Math.min(own, n.deep - LIP) : Math.max(own, n.deep + LIP);
  return gap === own ? undefined : Math.round(gap * 10) / 10;
}

/** Расстояния от середины прибора до боковых стен, мм (лево и право — лицом к стене); null — прибор не на стене комнаты. */
export function sideWalls(v: Variant, p: EngPoint): { left: number; right: number } | null {
  const wall = p.host && v.walls[p.host.wallId];
  if (!wall) return null;
  const a = (pointPos(v, p).rotation * Math.PI) / 180;
  const u = { x: Math.cos(a), y: Math.sin(a) };
  const gap = ownGap(p);
  const n = nicheOf(v, p);
  if (n && n.deep >= MIN_NICHE) {
    const same = dot(u, sub(v.nodes[wall.endNodeId], v.nodes[wall.startNodeId])) > 0;
    return same ? { left: -n.s0, right: n.s1 } : { left: n.s1, right: -n.s0 };
  }
  const at = pointPlace(v, p);
  const o = { x: at.x - Math.sin(a) * gap, y: at.y + Math.cos(a) * gap };
  const room = roomAt(getDerived(v).rooms, o);
  if (!room) return null;
  // короб, колонна, мимо которых идут трубы, — тоже стена
  const [z0, z1] = [p.height + pointBox(p).lo - 80, p.height + pointBox(p).hi];
  const boxes = Object.values(v.boxes ?? {}).filter((b) => boxOverlapsZ(b, z0, z1));
  const rings: Point[][] = [room.contour, ...room.holes, ...boxes.map(boxPolygon)];
  let [left, right] = [Infinity, Infinity];
  for (const ring of rings)
    ring.forEach((c, i) => {
      const e = sub(ring[(i + 1) % ring.length], c);
      const k = cross(u, e);
      if (Math.abs(k) < 1e-6) return;
      const d = sub(c, o);
      const s = cross(d, u) / k;
      if (s < 0 || s > 1) return;
      const t = cross(d, e) / k;
      if (t > 0) right = Math.min(right, t);
      else left = Math.min(left, -t);
    });
  return Number.isFinite(left) && Number.isFinite(right) ? { left, right } : null;
}

/** Правка плана: у приборов с трубами в боковую стену — расстояние до неё. */
export function syncSideExit(v: Variant): Variant {
  let points = v.points;
  for (const p of Object.values(v.points ?? {})) {
    const exit = exitOf(p);
    const gap = exit === 'side' || exit === 'open' ? nicheGap(v, p) : undefined;
    if (exit !== 'side' && gap === undefined) {
      if (p.sideAt) points = { ...points, [p.id]: { ...p, sideAt: undefined } };
      continue;
    }
    const s = sideWalls(v, p);
    const next = s ? { left: Math.round(s.left * 10) / 10, right: Math.round(s.right * 10) / 10, ...(gap === undefined ? {} : { gap }) } : undefined;
    if (next?.left !== p.sideAt?.left || next?.right !== p.sideAt?.right || next?.gap !== p.sideAt?.gap) points = { ...points, [p.id]: { ...p, sideAt: next } };
  }
  return points === v.points ? v : { ...v, points };
}

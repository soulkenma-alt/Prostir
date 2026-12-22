// Место разделения стены (22.12.2026): узел, где на одной прямой сходятся ровно две части (своя толщина у каждой). Его сдвиг меняет
// только длины частей — контур комнаты, углы и закрепления вокруг не трогаются. Без React и Konva.
import type { Id, Point, Variant, Wall } from '../../model/types';
import { getDerived } from '../derived';
import { cross, dist, dot, normalize, sub } from '../vec';

/** Короче часть стены не бывает, мм. */
export const JOINT_MIN = 10;

export interface WallJoint {
  nodeId: Id;
  /** Части: от дальнего конца a до узла и от узла до дальнего конца b. */
  walls: [Wall, Wall];
  a: Point;
  b: Point;
  u: Point;
  length: number;
  /** Где узел сейчас — от a. */
  s: number;
}

export function jointAt(v: Variant, nodeId: Id): WallJoint | null {
  const n = v.nodes[nodeId];
  const ws = Object.values(v.walls).filter((w) => w.startNodeId === nodeId || w.endNodeId === nodeId);
  if (!n || ws.length !== 2 || ws.some((w) => w.kind === 'virtual')) return null;
  const far = (w: Wall) => v.nodes[w.startNodeId === nodeId ? w.endNodeId : w.startNodeId];
  // порядок частей постоянный: a — левее / выше
  const [one, two] = ws;
  const swap = Math.abs(far(one).x - far(two).x) > 1 ? far(one).x > far(two).x : far(one).y > far(two).y;
  const walls: [Wall, Wall] = swap ? [two, one] : [one, two];
  const a = far(walls[0]);
  const b = far(walls[1]);
  const da = sub(n, a);
  const db = sub(b, n);
  const ua = normalize(da);
  const ub = normalize(db);
  if (dot(ua, ub) <= 0 || Math.abs(cross(ua, ub)) > 2e-3) return null;
  const u = normalize(sub(b, a));
  return { nodeId, walls, a, b, u, length: dist(a, b), s: dot(da, u) };
}

export interface JointStop {
  /** Положение вдоль стены от a. */
  s: number;
  /** Угол другой стены на этой линии. */
  ref: Point;
}

/** Дальше от прямой углы не в счёт, мм. */
const REACH = 1500;

/** Линии, по которым можно выровнять место на стене a–b: углы и грани соседних стен (сами стены own — нет). */
export function wallStops(v: Variant, a: Point, b: Point, own: Id[]): JointStop[] {
  const u = normalize(sub(b, a));
  const L = dist(a, b);
  const skip = new Set(own);
  const out: JointStop[] = [];
  for (const g of getDerived(v).geom.walls.values()) {
    if (skip.has(g.wall.id) || g.wall.kind === 'virtual') continue;
    for (const p of [g.a, g.b, ...g.polygon]) {
      const d = sub(p, a);
      const s = dot(d, u);
      const off = Math.abs(cross(u, d));
      if (s < JOINT_MIN || s > L - JOINT_MIN || off > REACH) continue;
      const same = out.find((x) => Math.abs(x.s - s) < 0.5);
      if (!same) out.push({ s, ref: p });
      else if (off < Math.abs(cross(u, sub(same.ref, a)))) same.ref = p;
    }
  }
  return out.sort((x, y) => x.s - y.s);
}

/** Место под курсором: линия соседней стены в пределах tol, иначе — шагом step от ближнего конца. */
export function snapAlong(s: number, length: number, stops: JointStop[], tol: number, step: number): { s: number; stop?: JointStop } {
  let best: JointStop | undefined;
  for (const x of stops) if (Math.abs(x.s - s) < tol && (!best || Math.abs(x.s - s) < Math.abs(best.s - s))) best = x;
  if (best) return { s: best.s, stop: best };
  const k = Math.max(step, 0.001);
  const r = s <= length / 2 ? Math.round(s / k) * k : length - Math.round((length - s) / k) * k;
  return { s: Math.min(length, Math.max(0, r)) };
}

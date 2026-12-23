// Путь трубы между двумя выводами (23.12.2026): вдоль стен комнат, углом или напрямик. Без React и Konva.
import { wallHostAt } from '../../model/eng';
import type { Point, Variant } from '../../model/types';
import { getDerived } from '../derived';
import { insetPolygon } from '../finish/ceiling';
import { dist, dot, sub } from '../vec';
import { openingGeom, wallPoint, type OpeningGeom } from '../walls/openings';

/** corner — углом с меньшим числом стен; flip — углом в другую сторону; walls — вдоль стен; direct — по прямой. */
export type PipePath = 'walls' | 'corner' | 'flip' | 'direct';
/** Стена между комнатами, через которую труба проходит насквозь, — не толще, мм. */
const THROUGH = 700;
/** Насколько невыгодно: пройти сквозь стену, идти посреди комнаты (вдоль условной границы), пересечь проём на высоте. */
const [WALL_COST, OPEN_FACTOR, DOOR_COST] = [400, 3, 50000];

interface Gate {
  og: OpeningGeom;
  z0: number;
  z1: number;
}
const gates = (v: Variant): Gate[] =>
  Object.values(v.openings).flatMap((o) => {
    const og = o.cut?.kind === 'recess' || o.kind === 'hole' ? null : openingGeom(getDerived(v).geom, o);
    const low = o.kind === 'window' && !o.balconyDoor ? o.sill : 0;
    return og ? [{ og, z0: low, z1: o.sill + o.height }] : [];
  });

/** Отрезок проходит через проём (или вплотную перед ним). */
function crosses(g: Gate, a: Point, b: Point): boolean {
  const o = wallPoint(g.og, g.og.s0, 0);
  const at = (p: Point) => [dot(sub(p, o), g.og.dir), dot(sub(p, o), g.og.n)];
  const [p, q] = [at(a), at(b)];
  const box = [
    [1, g.og.s1 - g.og.s0 - 1],
    [g.og.oMin - 150, g.og.oMax + 150],
  ];
  let [t0, t1] = [0, 1];
  for (const k of [0, 1]) {
    const d = q[k] - p[k];
    if (Math.abs(d) < 1e-6) {
      if (p[k] <= box[k][0] || p[k] >= box[k][1]) return false;
      continue;
    }
    const [u, w] = [(box[k][0] - p[k]) / d, (box[k][1] - p[k]) / d];
    t0 = Math.max(t0, Math.min(u, w));
    t1 = Math.min(t1, Math.max(u, w));
  }
  return t1 - t0 > 1e-6;
}

/** Труба на высоте z перегораживает дверь, проход или окно. */
export function crossesOpening(v: Variant, path: Point[], z: number): boolean {
  const list = gates(v).filter((g) => z > g.z0 + 1 && z < g.z1);
  return path.some((p, i) => i > 0 && list.some((g) => crosses(g, path[i - 1], p)));
}

/** Убрать лишние вершины: совпавшие и стоящие на прямой. */
function tidy(path: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of path) {
    if (out.length && dist(out[out.length - 1], p) < 1) continue;
    const [a, b] = [out[out.length - 2], out[out.length - 1]];
    if (a && b) {
      const [d, e] = [sub(b, a), sub(p, b)];
      if (Math.abs(d.x * e.y - d.y * e.x) < 0.001 * dist(a, b) * dist(b, p) && dot(d, e) > 0) out.pop();
    }
    out.push(p);
  }
  return out;
}

/**
 * Вдоль стен: по контурам комнат с отступом inset, в соседнюю комнату — сквозь стену поперёк. z — высота трубы (обходит проёмы),
 * null — в полу или под потолком. Промежуточные вершины; null — комнат нет или пути нет.
 */
export function alongWalls(v: Variant, a: Point, b: Point, inset: number, z: number | null = null): Point[] | null {
  const rings = getDerived(v).rooms.map((r) => ({ c: r.contour, p: insetPolygon(r.contour, inset) ?? r.contour }));
  if (!rings.length) return null;
  const nodes: Point[] = [a, b];
  const links: Map<number, number>[] = [new Map(), new Map()];
  const link = (i: number, j: number, cost: number) => {
    if (i === j || cost >= (links[i].get(j) ?? Infinity)) return;
    links[i].set(j, cost);
    links[j].set(i, cost);
  };
  const add = (p: Point) => {
    nodes.push(p);
    links.push(new Map());
    return nodes.length - 1;
  };
  // стороны контуров: вершины по порядку
  const edges = rings.map(({ c, p }) => {
    const ids = p.map(add);
    return p.map((q, i) => {
      const j = (i + 1) % p.length;
      const [c0, c1] = [c[i], c[(i + 1) % c.length]];
      const solid = !!wallHostAt(v, { x: (c0.x + c1.x) / 2, y: (c0.y + c1.y) / 2 }, 30);
      return { a: q, b: p[j], solid, on: [ids[i], ids[j]] };
    });
  });
  type Edge = (typeof edges)[number][number];
  const foot = (p: Point, e: Edge) => {
    const d = sub(e.b, e.a);
    const l = dot(d, d);
    const t = l ? dot(sub(p, e.a), d) / l : 0;
    const k = Math.max(0, Math.min(1, t));
    const at = { x: e.a.x + d.x * k, y: e.a.y + d.y * k };
    return { at, d: dist(at, p), square: t > -1e-6 && t < 1 + 1e-6 };
  };
  const put = (p: Point, e: Edge) => {
    const id = add(p);
    e.on.push(id);
    return id;
  };
  // выводы — к ближайшей стороне
  const spots: { id: number; ring: number }[] = [];
  for (const k of [0, 1]) {
    let best: { e: Edge; ring: number; at: Point; d: number } | null = null;
    edges.forEach((list, ring) => {
      for (const e of list) {
        const f = foot(nodes[k], e);
        if (!best || f.d < best.d) best = { e, ring, at: f.at, d: f.d };
      }
    });
    const f = best as { e: Edge; ring: number; at: Point; d: number } | null;
    if (!f) return null;
    const id = put(f.at, f.e);
    link(k, id, f.d);
    spots.push({ id, ring: f.ring });
  }
  // сквозь стену: из углов и от выводов — поперёк в соседнюю комнату
  const from = [...edges.flatMap((list, ring) => list.map((e) => ({ id: e.on[0], ring }))), ...spots];
  for (const s of from)
    edges.forEach((list, ring) => {
      if (ring === s.ring) return;
      for (const e of list) {
        const f = foot(nodes[s.id], e);
        if (f.square && f.d <= THROUGH) link(s.id, put(f.at, e), f.d + WALL_COST);
      }
    });
  for (const e of edges.flat()) {
    const on = [...new Set(e.on)].sort((i, j) => dist(nodes[i], e.a) - dist(nodes[j], e.a));
    for (let i = 0; i + 1 < on.length; i++) link(on[i], on[i + 1], dist(nodes[on[i]], nodes[on[i + 1]]) * (e.solid ? 1 : OPEN_FACTOR));
  }
  const shut = z === null ? [] : gates(v).filter((g) => z > g.z0 + 1 && z < g.z1);
  const cost = (i: number, j: number, c: number) => c + (shut.some((g) => crosses(g, nodes[i], nodes[j])) ? DOOR_COST : 0);
  // кратчайший путь
  const best = nodes.map(() => Infinity);
  const prev = nodes.map(() => -1);
  const done = nodes.map(() => false);
  best[0] = 0;
  for (;;) {
    let i = -1;
    for (let k = 0; k < nodes.length; k++) if (!done[k] && best[k] < Infinity && (i < 0 || best[k] < best[i])) i = k;
    if (i < 0) return null;
    if (i === 1) break;
    done[i] = true;
    for (const [j, c] of links[i]) {
      if (done[j]) continue;
      // чуть дороже каждый поворот — из равных путей берётся прямее
      const w = best[i] + cost(i, j, c) + 1;
      if (w < best[j]) [best[j], prev[j]] = [w, i];
    }
  }
  const path: Point[] = [];
  for (let i = 1; i >= 0; i = prev[i]) path.unshift(nodes[i]);
  return tidy(path).slice(1, -1);
}

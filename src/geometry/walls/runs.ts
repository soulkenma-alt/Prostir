// Сторона комнаты по прямой из нескольких стен (например, перегородка и колонна, грани которых на одной прямой):
// на плане у неё одна длина (DimensionsView, simplifyPolygon 3 мм), в панели — поле «Вся сторона по прямой».
import type { Id, Point, Variant } from '../../model/types';
import type { Derived } from '../derived';
import { cross, dist, dot, normalize, sub } from '../vec';

export interface StraightRun {
  /** Номер и название комнаты. */
  room: string;
  /** Стены стороны. */
  walls: Id[];
  /** Концы стороны (по чистовому контуру комнаты), length = |a b|. */
  a: Point;
  b: Point;
  length: number;
  /** Узлы у концов a и b: при смене длины сдвигается узел у подвижного конца. */
  nodes: [Id, Id];
}

/** Грани расходятся не больше чем на столько — одна прямая (как подписи длин). */
export const RUN_EPS = 3;

/** Стороны комнат по прямой, в которые входит стена (вместе с другими стенами). */
export function straightRuns(v: Variant, derived: Derived, wallId: Id): StraightRun[] {
  const out: StraightRun[] = [];
  for (const r of derived.rooms) {
    const m = r.sides.length;
    const at = (i: number) => r.sides[((i % m) + m) % m];
    const face = (i: number): [Point, Point] | null => {
      const s = at(i);
      const g = derived.geom.walls.get(s.wallId);
      return g ? (s.side === 'max' ? g.maxFace : g.minFace) : null;
    };
    const k = r.sides.findIndex((s) => s.wallId === wallId);
    if (k < 0) continue;
    const f0 = face(k);
    if (!f0 || dist(f0[0], f0[1]) < RUN_EPS) continue;
    const p0 = f0[0];
    const u = normalize(sub(f0[1], f0[0]));
    const onLine = (p: Point) => Math.abs(cross(sub(p, p0), u)) <= RUN_EPS;
    const on = (i: number) => {
      const f = face(i);
      return !!f && f.every(onLine) && (dist(f[0], f[1]) < RUN_EPS || dot(normalize(sub(f[1], f[0])), u) > 0.99);
    };
    let lo = k;
    let hi = k;
    while (hi - lo < m - 1 && on(hi + 1)) hi++;
    while (hi - lo < m - 1 && on(lo - 1)) lo--;
    const walls: Id[] = [];
    for (let i = lo; i <= hi; i++) {
      const f = face(i)!;
      if (dist(f[0], f[1]) >= RUN_EPS && !walls.includes(at(i).wallId)) walls.push(at(i).wallId);
    }
    if (walls.length < 2) continue;
    // концы — по чистовому контуру: подряд идущие вершины контура на этой прямой, вокруг грани стены
    const c = r.contour;
    const n = c.length;
    const mid = { x: (f0[0].x + f0[1].x) / 2, y: (f0[0].y + f0[1].y) / 2 };
    const tm = dot(sub(mid, p0), u);
    let start = -1;
    for (let i = 0; i < n && start < 0; i++) {
      const p = c[i];
      const q = c[(i + 1) % n];
      if (onLine(p) && onLine(q)) {
        const t1 = dot(sub(p, p0), u);
        const t2 = dot(sub(q, p0), u);
        if (Math.min(t1, t2) - 1e-6 <= tm && tm <= Math.max(t1, t2) + 1e-6) start = i;
      }
    }
    if (start < 0) continue;
    let i0 = start;
    let i1 = (start + 1) % n;
    for (let s = 0; s < n && onLine(c[(i0 - 1 + n) % n]); s++) i0 = (i0 - 1 + n) % n;
    for (let s = 0; s < n && onLine(c[(i1 + 1) % n]); s++) i1 = (i1 + 1) % n;
    let a = c[i0];
    let b = c[i1];
    if (dot(sub(b, a), u) < 0) [a, b] = [b, a];
    // узлы у концов: из стен крайних сторон и соседних с ними — ближайший к концу
    const near = (p: Point, sides: number[]) => {
      let best: Id = '';
      let bd = Infinity;
      for (const i of sides) {
        const w = v.walls[at(i).wallId];
        if (!w) continue;
        for (const id of [w.startNodeId, w.endNodeId]) {
          const d = dist(v.nodes[id], p);
          if (d < bd) {
            bd = d;
            best = id;
          }
        }
      }
      return best;
    };
    const ends = [lo - 1, lo, hi, hi + 1];
    out.push({
      room: r.name.startsWith(`${r.number}.`) ? r.name : `${r.number}. ${r.name}`,
      walls,
      a,
      b,
      length: dist(a, b),
      nodes: [near(a, ends), near(b, ends)],
    });
  }
  return out;
}

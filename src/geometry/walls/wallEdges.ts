// Рёбра стены с проёмами в 3D (22.12.2026): тело стены собрано из кусков, а рёбра — только у настоящих углов и краёв.
// Раньше каждый кусок рисовал свои рёбра — над нишей и у окна оставались лишние швы на ровной стене. Без React и three.
import type { Point } from '../../model/types';
import { dot, sub } from '../vec';

export interface EdgeCut {
  s0: number;
  s1: number;
  bottom: number;
  top: number;
  /** Контур не прямоугольный (круг, арка) — его рисует линия, рёбер по габариту нет. */
  shaped?: boolean;
  /** Ниша: вынутая часть толщины (смещения по нормали). */
  recess?: [number, number];
}
export interface EdgePoint extends Point {
  z: number;
}
interface Piece {
  polygon: Point[];
  s0: number;
  s1: number;
  z0: number;
  z1: number;
}

/** Закрытые торцы куска: стороны контура (отрезками), низ и верх. */
export interface HiddenFaces {
  sides: [Point, Point][];
  bottom: boolean;
  top: boolean;
  /** Все боковые стороны (пол на одном уровне во всей квартире). */
  allSides?: boolean;
}

/** Разрезать куски по всем краям вырезов: тогда торец куска либо целиком закрыт соседом, либо целиком открыт. */
export function cellsOf<T extends { s0: number; s1: number; z0: number; z1: number }>(pieces: T[], cuts: EdgeCut[]): T[] {
  const split = (list: T[], lo: 's0' | 'z0', hi: 's1' | 'z1', at: number[]) =>
    at.reduce(
      (ps, x) =>
        ps.flatMap((p) =>
          x > p[lo] + 0.5 && x < p[hi] - 0.5
            ? [
                { ...p, [hi]: x },
                { ...p, [lo]: x },
              ]
            : [p],
        ),
      list,
    );
  return split(
    split(
      pieces,
      's0',
      's1',
      cuts.flatMap((c) => [c.s0, c.s1]),
    ),
    'z0',
    'z1',
    cuts.flatMap((c) => [c.bottom, c.top]),
  );
}

/** Отрезки рёбер (парами точек) и закрытые торцы для каждого куска стены. Куски — из `cellsOf`. a, dir — ось стены, offsets — смещения граней, h — высота. */
export function wallEdges(pieces: Piece[], cuts: EdgeCut[], wall: Point[], a: Point, dir: Point, offsets: [number, number], h: number): { edges: EdgePoint[]; hidden: HiddenFaces }[] {
  const nrm = { x: -dir.y, y: dir.x };
  const S = (p: Point) => dot(sub(p, a), dir);
  const T = (p: Point) => dot(sub(p, a), nrm);
  const mid = (offsets[0] + offsets[1]) / 2;
  const faceOf = (p: Point): 0 | 1 => (T(p) > mid ? 1 : 0);
  const ext = ([0, 1] as const).map((f) => {
    const ss = wall.filter((p) => faceOf(p) === f).map(S);
    return ss.length ? [Math.min(...ss), Math.max(...ss)] : [Infinity, -Infinity];
  });
  const reaches = (c: EdgeCut, f: 0 | 1) => !c.recess || (f === 1 ? c.recess[1] > offsets[1] - 0.5 : c.recess[0] < offsets[0] + 0.5);
  /** Есть ли материал у грани f в точке (s, z). */
  const filled = (s: number, z: number, f: 0 | 1) =>
    z > 0 && z < h && s > ext[f][0] && s < ext[f][1] && !cuts.some((c) => !c.shaped && reaches(c, f) && s > c.s0 && s < c.s1 && z > c.bottom && z < c.top);
  /** Промежутки [lo, hi] между краями вырезов. */
  const spans = (lo: number, hi: number, at: number[]) => {
    const xs = [lo, ...at.filter((x) => x > lo + 0.5 && x < hi - 0.5).sort((x, y) => x - y), hi];
    return xs.slice(1).map((x, i) => [xs[i], x] as const);
  };
  const zs = cuts.flatMap((c) => [c.bottom, c.top]);
  const ss = cuts.flatMap((c) => [c.s0, c.s1]);
  const seen = new Set<string>();

  return pieces.map((pc) => {
    const out: EdgePoint[] = [];
    const put = (p: EdgePoint, q: EdgePoint) => {
      if (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 0.5) return;
      const k = [p, q]
        .map((x) => `${Math.round(x.x)},${Math.round(x.y)},${Math.round(x.z)}`)
        .sort()
        .join('|');
      if (seen.has(k)) return;
      seen.add(k);
      out.push(p, q);
    };
    const Q = pc.polygon;
    /** Край куска у выреза (а не конец стены): −1 — начало, 1 — конец, 0 — нет. */
    const border = (p: Point) => (Math.abs(S(p) - pc.s0) < 0.5 ? -1 : Math.abs(S(p) - pc.s1) < 0.5 ? 1 : 0);
    Q.forEach((p, i) => {
      const q = Q[(i + 1) % Q.length];
      const o = Q[(i + Q.length - 1) % Q.length];
      const f = faceOf(p);
      // вертикальное ребро в вершине
      const side = border(p);
      const [d1, d2] = [sub(p, o), sub(q, p)];
      const turn = Math.abs(Math.atan2(d1.x * d2.y - d1.y * d2.x, dot(d1, d2)));
      if (side) {
        for (const [lo, hi] of spans(pc.z0, pc.z1, zs)) if (!filled(S(p) + side, (lo + hi) / 2, f)) put({ ...p, z: lo }, { ...p, z: hi });
      } else if (turn > Math.PI / 9) put({ ...p, z: pc.z0 }, { ...p, z: pc.z1 });
      // горизонтальные рёбра по стороне p–q: снизу и сверху куска
      const at = (k: number, z: number): EdgePoint => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, z });
      const cross = side !== 0 && border(q) === side;
      for (const [z, dz] of [
        [pc.z0, -1],
        [pc.z1, 1],
      ] as const) {
        if (cross) {
          // поперёк стены: угол проёма — занята одна или три четверти вокруг точки (или две наискось)
          const real = ([0, 1] as const).map((face) => {
            const [A, B, C, D] = [filled(S(p) - 1, z - 1, face), filled(S(p) + 1, z - 1, face), filled(S(p) - 1, z + 1, face), filled(S(p) + 1, z + 1, face)];
            const n = Number(A) + Number(B) + Number(C) + Number(D);
            return n === 1 || n === 3 || (n === 2 && A === D);
          });
          if (real[0] && real[1]) put(at(0, z), at(1, z));
          else if (real[0] || real[1]) {
            // только на глубину ниши
            const face = real[1] ? 1 : 0;
            const c = cuts.find((x) => x.recess && reaches(x, face) && (Math.abs(x.s0 - S(p)) < 1 || Math.abs(x.s1 - S(p)) < 1));
            const deep = c?.recess?.[face === 1 ? 0 : 1];
            if (deep === undefined) continue;
            const [t0, t1] = [T(p), T(q)];
            const k = Math.max(0, Math.min(1, (deep - t0) / (t1 - t0 || 1)));
            if (f === face) put(at(0, z), at(k, z));
            else put(at(k, z), at(1, z));
          }
          continue;
        }
        const [sp, sq] = [S(p), S(q)];
        const len = sq - sp;
        // конец стены (скос стыка) — одним отрезком
        if (Math.abs(len) < 1 || faceOf(q) !== f) {
          if (!filled((sp + sq) / 2 + (pc.s1 > 1e8 ? -1 : 1), z + dz, f)) put(at(0, z), at(1, z));
          continue;
        }
        for (const [lo, hi] of spans(Math.min(sp, sq), Math.max(sp, sq), ss)) if (!filled((lo + hi) / 2, z + dz, f)) put(at((lo - sp) / len, z), at((hi - sp) / len, z));
      }
    });
    // закрыт целиком — рядом материал на всю толщину; у ниши, круга и арки он только частично — там торцы остаются.
    // Скос на конце стены не мешает: сосед в той же клетке срезан так же
    const solid = (s: number, z: number) => z > 0 && z < h && ext.some(([lo, hi]) => s > lo && s < hi) && !cuts.some((c) => s > c.s0 && s < c.s1 && z > c.bottom && z < c.top);
    const zm = (pc.z0 + pc.z1) / 2;
    const sm = (Math.max(pc.s0, Math.min(...Q.map(S))) + Math.min(pc.s1, Math.max(...Q.map(S)))) / 2;
    const sides = Q.flatMap((p, i): [Point, Point][] => {
      const q = Q[(i + 1) % Q.length];
      const side = border(p);
      return side && border(q) === side && solid(S(p) + side, zm) ? [[p, q]] : [];
    });
    return { edges: out, hidden: { sides, bottom: solid(sm, pc.z0 - 1), top: solid(sm, pc.z1 + 1) } };
  });
}

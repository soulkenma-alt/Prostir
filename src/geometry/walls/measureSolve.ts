// Обмер помещения (20.12.2026): форма многоугольника по длинам сторон и диагоналей. Чистая математика, без модели плана.
// Углы комнаты — точки; измеренные расстояния подбираются наименьшими квадратами, закреплённые стены стоят на месте.
import type { Point } from '../../model/types';
import { pointInPolygon } from '../polygon';
import { cross, dist, dot, normalize, sub } from '../vec';

/** Измеренное расстояние между углами i и j (сторона или диагональ), мм. */
export interface Measure {
  i: number;
  j: number;
  mm: number;
}

/** Угол комнаты, введённый вручную, градусы (22.12.2026). */
export interface AngleMeasure {
  i: number;
  deg: number;
}

/** Введённый угол считается соблюдённым: угломер точнее не измеряет, градусы. */
export const ANGLE_TOL = 0.5;

/** До этого расхождения размеры считаются сошедшимися: разница распределяется, мм (решение 20.12.2026). */
export const MEASURE_TOL = 5;

const LETTERS = 'АБВГДЕЖЗИКЛМНПРСТУФ';
export const cornerName = (i: number) => (i < LETTERS.length ? LETTERS[i] : `${LETTERS[i % LETTERS.length]}${Math.floor(i / LETTERS.length) + 1}`);
export const measureName = (m: Pick<Measure, 'i' | 'j'>) => `${cornerName(m.i)}${cornerName(m.j)}`;
export const measureKey = (i: number, j: number) => `${Math.min(i, j)}-${Math.max(i, j)}`;

const hit = (a: Point, b: Point, c: Point, d: Point) => {
  const s = (p: Point, q: Point, r: Point) => {
    const k = cross(sub(q, p), sub(r, p));
    return Math.abs(k) < 1 ? 0 : Math.sign(k);
  };
  return s(a, b, c) * s(a, b, d) <= 0 && s(c, d, a) * s(c, d, b) <= 0;
};

/** Можно ли протянуть рулетку между углами: отрезок целиком внутри комнаты и не задевает другие углы. */
export function canMeasure(poly: Point[], i: number, j: number): boolean {
  const n = poly.length;
  if (i === j || (i + 1) % n === j || (j + 1) % n === i) return false;
  for (let k = 0; k < n; k++) {
    const l = (k + 1) % n;
    if (k === i || k === j || l === i || l === j) continue;
    if (hit(poly[i], poly[j], poly[k], poly[l])) return false;
  }
  return pointInPolygon({ x: (poly[i].x + poly[j].x) / 2, y: (poly[i].y + poly[j].y) / 2 }, poly);
}

/** Все диагонали, которые можно измерить. */
export function allDiagonals(poly: Point[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < poly.length; i++) for (let j = i + 2; j < poly.length; j++) if (canMeasure(poly, i, j)) out.push([i, j]);
  return out;
}

const minAngle = (a: Point, b: Point, c: Point) => {
  const at = (p: Point, q: Point, r: Point) => Math.acos(Math.min(1, Math.max(-1, dot(normalize(sub(q, p)), normalize(sub(r, p))))));
  return Math.min(at(a, b, c), at(b, c, a), at(c, a, b));
};

/** Диагонали, которых достаточно для точной формы (N − 3: комната делится на треугольники), и ещё одна-две для проверки. */
export function suggestDiagonals(poly: Point[], blocked: ReadonlySet<string> = new Set()): { need: [number, number][]; check: [number, number][] } {
  const all = allDiagonals(poly).filter(([i, j]) => !blocked.has(measureKey(i, j)));
  const ok = new Set(all.map(([i, j]) => measureKey(i, j)));
  const left = poly.map((_, i) => i);
  const need: [number, number][] = [];
  while (left.length > 3) {
    let best = -1;
    let bestA = -1;
    for (let k = 0; k < left.length; k++) {
      const p = left[(k - 1 + left.length) % left.length];
      const q = left[(k + 1) % left.length];
      if (!ok.has(measureKey(p, q))) continue;
      // отрезаем самый «толстый» треугольник — у него погрешность рулетки меньше всего влияет на углы
      const a = minAngle(poly[p], poly[left[k]], poly[q]);
      if (a > bestA) [best, bestA] = [k, a];
    }
    if (best < 0) break;
    const p = left[(best - 1 + left.length) % left.length];
    const q = left[(best + 1) % left.length];
    need.push([Math.min(p, q), Math.max(p, q)]);
    left.splice(best, 1);
  }
  // на треугольники не делится (часть диагоналей не измерить) — добираем любые, которые добавляют определённости
  const rowOf = ([i, j]: [number, number]) => distRow({ i, j, mm: 0 });
  const sides = poly.map((_, i): [number, number] => [i, (i + 1) % poly.length]);
  const full = poly.length * 2 - 3;
  let have = rank([...sides, ...need].map(rowOf), poly);
  const byLength = [...all].sort((a, b) => dist(poly[a[0]], poly[a[1]]) - dist(poly[b[0]], poly[b[1]]));
  for (const d of byLength) {
    if (have >= full) break;
    if (need.some((x) => measureKey(...x) === measureKey(...d))) continue;
    const r = rank([...sides, ...need, d].map(rowOf), poly);
    if (r > have) {
      need.push(d);
      have = r;
    }
  }
  const used = new Set(need.map(([i, j]) => measureKey(i, j)));
  const check = all
    .filter(([i, j]) => !used.has(measureKey(i, j)))
    .sort((a, b) => dist(poly[b[0]], poly[b[1]]) - dist(poly[a[0]], poly[a[1]]))
    .slice(0, poly.length > 4 ? 2 : 1);
  return { need, check };
}

/** Закреплённые стороны — одна или несколько подряд (стыкуются в углах). */
export function anchorsChained(n: number, anchors: number[]): boolean {
  const s = new Set(anchors);
  if (s.size <= 1) return true;
  if (s.size >= n) return false;
  return [...s].filter((i) => !s.has((i + n - 1) % n)).length === 1;
}

export interface MeasureResult {
  /** Новые места углов. */
  points: Point[];
  /** Сколько размеров не хватает, чтобы форма была однозначной (недостающее взято с плана). */
  missing: number;
  /** Отклонение результата от введённого, мм (в порядке measures). */
  residuals: number[];
  /** Насколько размеры не сходятся между собой, мм. */
  gap: number;
  /** Вероятные ошибки: номер размера и сколько должно быть по остальным. */
  suspects: { index: number; expected: number }[];
  /** Ошибка сразу во всех suspects (исправить один — мало); нет — в одном из них. */
  together?: boolean;
  /** Стены «на месте» держат на плане не тот угол: с одной стеной на месте размеры сходятся заметно лучше. */
  anchorClash?: { corner: number; plan: number; measured: number; gap: number };
}

type Row = (p: Point[]) => number;

/** Жёсткие условия: закреплённые стены стоят на своих линиях, угол между ними (у одной стены — первый) — на месте. */
function anchorRows(poly: Point[], anchors: number[]): Row[] {
  const n = poly.length;
  const set = new Set(anchors);
  if (!set.size) return [];
  const rows: Row[] = [];
  const line = (i: number, k: number) => {
    const u = normalize(sub(poly[(i + 1) % n], poly[i]));
    rows.push((p) => cross(u, sub(p[k], poly[k])));
  };
  for (const i of set) {
    line(i, i);
    line(i, (i + 1) % n);
  }
  if (set.size === 1) {
    const [i] = set;
    const u = normalize(sub(poly[(i + 1) % n], poly[i]));
    rows.push((p) => dot(u, sub(p[i], poly[i])));
  }
  return rows;
}

/**
 * Мягкие условия: введённые углы и — когда они есть — неизмеренные стороны прежней длины. Рулетка точнее угломера, поэтому углы
 * уступают измеренным сторонам и диагоналям, а неизмеренные стороны — углам.
 */
function softRows(poly: Point[], ms: Measure[], angles: AngleMeasure[]): { f: Row; w: number }[] {
  if (!angles.length) return [];
  const n = poly.length;
  const known = new Set(ms.map((m) => measureKey(m.i, m.j)));
  const sides = poly.flatMap((_, i) => {
    const j = (i + 1) % n;
    return known.has(measureKey(i, j)) ? [] : [{ f: distRow({ i, j, mm: dist(poly[i], poly[j]) }), w: 0.002 }];
  });
  return [...angles.map((a) => ({ f: angleRow(poly, a), w: 0.02 })), ...sides];
}

/** Отклонение угла в миллиметрах на конце короткой из двух стен — чтобы угол и длины сравнивались в одних единицах. */
function angleRow(poly: Point[], a: AngleMeasure): Row {
  const n = poly.length;
  const arm = Math.min(dist(poly[a.i], poly[(a.i + 1) % n]), dist(poly[a.i], poly[(a.i + n - 1) % n]));
  return (p) => {
    const d = cornerAngles(p)[a.i] - a.deg;
    return ((((d + 540) % 360) - 180) * Math.PI * arm) / 180;
  };
}

const distRow =
  (m: Measure): Row =>
  (p) =>
    dist(p[m.i], p[m.j]) - m.mm;

function jacobian(rows: { f: Row; w: number }[], p: Point[]): { r: number[]; J: number[][] } {
  const n = p.length * 2;
  const r = rows.map((x) => x.w * x.f(p));
  const J = rows.map(() => new Array<number>(n).fill(0));
  const h = 1e-3;
  for (let c = 0; c < n; c++) {
    const q = p.map((a) => ({ ...a }));
    const k = c >> 1;
    if (c % 2) q[k].y += h;
    else q[k].x += h;
    rows.forEach((x, i) => (J[i][c] = (x.w * x.f(q) - r[i]) / h));
  }
  return { r, J };
}

function fit(start: Point[], rows: { f: Row; w: number }[]): Point[] {
  let p = start;
  const n = p.length * 2;
  let lambda = 1e-3;
  for (let it = 0; it < 80; it++) {
    const { r, J } = jacobian(rows, p);
    const c0 = r.reduce((s, x) => s + x * x, 0);
    const A = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    const g = new Array<number>(n).fill(0);
    J.forEach((Ji, i) => {
      for (let a = 0; a < n; a++) {
        if (!Ji[a]) continue;
        g[a] -= Ji[a] * r[i];
        for (let b = 0; b < n; b++) A[a][b] += Ji[a] * Ji[b];
      }
    });
    let gain = 0;
    for (let t = 0; t < 10; t++) {
      const d = gauss(
        A.map((row, a) => row.map((x, b) => (a === b ? x * (1 + lambda) + 1e-9 : x))),
        g.slice(),
      );
      if (!d) break;
      const q = p.map((a, k) => ({ x: a.x + d[2 * k], y: a.y + d[2 * k + 1] }));
      const c1 = rows.reduce((s, x) => s + (x.w * x.f(q)) ** 2, 0);
      if (c1 < c0) {
        p = q;
        gain = c0 - c1;
        lambda = Math.max(lambda / 5, 1e-10);
        break;
      }
      lambda *= 8;
    }
    if (gain < 1e-12) break;
  }
  return p;
}

function gauss(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (Math.abs(A[piv][c]) < 1e-14) return null;
    [A[c], A[piv]] = [A[piv], A[c]];
    [b[c], b[piv]] = [b[piv], b[c]];
    for (let r = c + 1; r < n; r++) {
      const k = A[r][c] / A[c][c];
      if (!k) continue;
      for (let j = c; j < n; j++) A[r][j] -= k * A[c][j];
      b[r] -= k * b[c];
    }
  }
  for (let r = n - 1; r >= 0; r--) {
    for (let j = r + 1; j < n; j++) b[r] -= A[r][j] * b[j];
    b[r] /= A[r][r];
  }
  return b;
}

/** Ранг условий: сколько независимых степеней свободы они задают. */
function rank(rows: Row[], p: Point[]): number {
  const { J } = jacobian(
    rows.map((f) => ({ f, w: 1 })),
    p,
  );
  let r = 0;
  for (let c = 0; c < p.length * 2 && r < J.length; c++) {
    let piv = r;
    for (let i = r + 1; i < J.length; i++) if (Math.abs(J[i][c]) > Math.abs(J[piv][c])) piv = i;
    if (Math.abs(J[piv][c]) < 1e-4) continue;
    [J[r], J[piv]] = [J[piv], J[r]];
    for (let i = r + 1; i < J.length; i++) {
      const k = J[i][c] / J[r][c];
      for (let j = c; j < J[i].length; j++) J[i][j] -= k * J[r][j];
    }
    r++;
  }
  return r;
}

/** Углы по размерам: сначала с мягким «как на плане» (выбор из зеркальных решений, недостающее), затем точно по размерам. */
function place(poly: Point[], ms: Measure[], hard: Row[], soft: { f: Row; w: number }[] = []): Point[] {
  const n = poly.length;
  const main = [...hard.map((f) => ({ f, w: 1e3 })), ...ms.map((m) => ({ f: distRow(m), w: 1 })), ...soft];
  const keep = (w: number, from: Point[]) =>
    from.flatMap((a, k) => [
      { f: (p: Point[]) => p[k].x - a.x, w },
      { f: (p: Point[]) => p[k].y - a.y, w },
    ]);
  const dirs = poly.map((a, k) => {
    const u = normalize(sub(poly[(k + 1) % n], a));
    return { f: (p: Point[]) => 1000 * cross(u, normalize(sub(p[(k + 1) % n], p[k]))), w: 0.02 };
  });
  const first = fit(poly, [...main, ...dirs, ...keep(1e-3, poly)]);
  return fit(first, [...main, ...keep(1e-6, first)]);
}

/** Форма комнаты по измеренным сторонам и диагоналям. anchors — номера сторон, которые стоят на месте (подряд); angles — введённые углы. */
export function solveMeasures(poly: Point[], ms: Measure[], anchors: number[], angles: AngleMeasure[] = []): MeasureResult {
  const hard = anchorRows(poly, anchors);
  const soft = softRows(poly, ms, angles);
  const points = place(poly, ms, hard, soft);
  const residuals = ms.map((m) => distRow(m)(points));
  const dof = poly.length * 2 - (hard.length ? 0 : 3);
  const all = [...hard, ...ms.map(distRow), ...angles.map((a) => angleRow(poly, a))];
  const have = rank(all, points);
  const missing = Math.max(0, dof - have);
  const worst = Math.max(0, ...residuals.map(Math.abs));
  if (worst < 0.05) return { points, missing, residuals, gap: 0, suspects: [] };
  const check = (index: number, skip: number[] = []) => {
    const rest = ms.filter((_, k) => k !== index && !skip.includes(k));
    const q = place(poly, rest, hard, soft);
    return { q, left: Math.max(0, ...rest.map((x) => Math.abs(distRow(x)(q)))) };
  };
  const expectedAt = (index: number, q: Point[]) => dist(q[ms[index].i], q[ms[index].j]);
  // какой один размер, если его исправить, сводит остальные: он и есть вероятная ошибка (по линейной оценке — самые заметные)
  const tries = blame(points, ms, hard)
    .slice(0, 6)
    .map(({ index }) => {
      const { q, left } = check(index);
      const expected = expectedAt(index, q);
      return { index, expected, left, off: Math.abs(expected - ms[index].mm) };
    })
    .sort((x, y) => x.off - y.off);
  const fixes = tries.filter((t) => t.left <= MEASURE_TOL / 2);
  let suspects = fixes.slice(0, 3);
  let gap = fixes.length ? fixes[0].off : worst;
  let together = false;
  if (!fixes.length) {
    // одного мало: снимаем самые заметные по очереди, пока остальные не сойдутся
    const out: number[] = [];
    let q = points;
    let left = worst;
    while (left > MEASURE_TOL / 2 && out.length < 4) {
      const rest = ms.flatMap((_, k) => (out.includes(k) ? [] : [k]));
      const next = blame(
        q,
        rest.map((k) => ms[k]),
        hard,
      )[0];
      if (!next) break;
      out.push(rest[next.index]);
      ({ q, left } = check(-1, out));
    }
    suspects = out.map((index) => ({ index, expected: expectedAt(index, q), left, off: Math.abs(expectedAt(index, q) - ms[index].mm) })).sort((x, y) => y.off - x.off);
    gap = Math.max(worst, ...suspects.map((t) => t.off));
    together = suspects.length > 1;
  }
  const res: MeasureResult = { points, missing, residuals, gap, suspects: gap > MEASURE_TOL ? suspects.map(({ index, expected }) => ({ index, expected })) : [] };
  if (together && gap > MEASURE_TOL) res.together = true;
  // угол между стенами «на месте» взят с плана, его никто не мерил: проверяем, не в нём ли дело
  if (gap > MEASURE_TOL && anchors.length > 1) {
    const free = solveMeasures(poly, ms, [anchors[0]], angles);
    if (free.gap < gap / 2) {
      const n = poly.length;
      const [was, now] = [cornerAngles(poly), cornerAngles(free.points)];
      const held = anchors.filter((i) => anchors.includes((i + n - 1) % n));
      const corner = held.reduce((m, i) => (m < 0 || Math.abs(now[i] - was[i]) > Math.abs(now[m] - was[m]) ? i : m), -1);
      if (corner >= 0) res.anchorClash = { corner, plan: was[corner], measured: now[corner], gap: free.gap };
    }
  }
  return res;
}

/** Размеры по вероятности ошибки: насколько сумма квадратов невязок упадёт без размера (линейная оценка). Без которых форма не определена — не входят. */
function blame(points: Point[], ms: Measure[], hard: Row[]): { index: number; drop: number }[] {
  const { r, J } = jacobian([...hard.map((f) => ({ f, w: 1e3 })), ...ms.map((m) => ({ f: distRow(m), w: 1 }))], points);
  const n = points.length * 2;
  const A = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => J.reduce((s, row) => s + row[a] * row[b], a === b ? 1e-7 : 0)));
  return ms
    .map((_, index) => {
      const row = J[hard.length + index];
      const x = gauss(
        A.map((l) => l.slice()),
        row.slice(),
      );
      const free = 1 - (x ? x.reduce((s, v, k) => s + v * row[k], 0) : 1);
      return { index, drop: free < 1e-3 ? -1 : r[hard.length + index] ** 2 / free };
    })
    .filter((t) => t.drop > 1e-6)
    .sort((x, y) => y.drop - x.drop);
}

/** Внутренние углы многоугольника, градусы. */
export function cornerAngles(poly: Point[]): number[] {
  const n = poly.length;
  const area2 = poly.reduce((s, p, i) => s + cross(p, poly[(i + 1) % n]), 0);
  return poly.map((p, i) => {
    const a = sub(poly[(i + 1) % n], p);
    const b = sub(poly[(i - 1 + n) % n], p);
    const t = ((Math.atan2(cross(a, b), dot(a, b)) * 180) / Math.PI) * Math.sign(area2 || 1);
    return t < 0 ? t + 360 : t;
  });
}

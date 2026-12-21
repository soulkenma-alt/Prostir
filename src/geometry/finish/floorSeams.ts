// Швы раскладки между помещениями (14.12.2026). Без React и Konva.
// 1) Одинаковое покрытие в соседних комнатах (через проём) — сетка продолжается сама: общее начало и направление
//    (`autoGrid`; своя начальная точка или `ownGrid` — своя сетка).
// 2) Разные покрытия — «шов к шву» у проёма: начало одного сдвигается так, что его швы проходят через швы другого
//    (`alignedOrigin`); изначально подгоняется то, у кого неразрывное полотно меньше (`smallerSide`).
// 3) «Шов сюда» — шов по линии плана (порог, край проёма, грань стены) с отступом (`seamToLine`, `seamLines`).
import { getDerived } from '../derived';
import { doorSteps, floorPieces } from './floorFinish';
import { allOpenings, wallPoint } from '../walls/openings';
import { doorwayStrips } from './doorwayFloor';
import { projectOnSegment } from '../segment';
import type { FloorFinish } from '../../model/finish';
import type { Id, Point, Variant } from '../../model/types';

const polyArea = (r: Point[]) => Math.abs(r.reduce((s, p, i) => s + p.x * r[(i + 1) % r.length].y - r[(i + 1) % r.length].x * p.y, 0)) / 2;

/** Шаги сетки в осях раскладки: u — вдоль рядов, v — поперёк. */
export function gridPeriods(spec: { L: number; W: number; joint: number; pattern: string }): { pu: number; pv: number } {
  const pu = spec.pattern === 'herringbone' ? 2 * (spec.W + spec.joint) : spec.L + spec.joint;
  const pv = spec.pattern === 'herringbone' || spec.pattern === 'modular' ? spec.L + spec.joint : spec.W + spec.joint;
  return { pu, pv };
}

const axesOf = (angle: number, pattern: string) => {
  const a = (((pattern === 'diagonal' ? angle + 45 : angle) * Math.PI) / 180) as number;
  return { u: { x: Math.cos(a), y: Math.sin(a) }, v: { x: -Math.sin(a), y: Math.cos(a) } };
};
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;

const neighCache = new WeakMap<Variant, Map<Id, Set<Id>>>();
/** Покрытия, соседние через двери и проходы (по перепадам у проёмов — там, где по обе стороны есть пол). */
export function floorNeighbours(v: Variant): Map<Id, Set<Id>> {
  let m = neighCache.get(v);
  if (m) return m;
  m = new Map();
  for (const s of doorSteps(v)) {
    const a = s.a.finishId;
    const b = s.b.finishId;
    if (!a || !b || a === b) continue;
    if (!m.has(a)) m.set(a, new Set());
    if (!m.has(b)) m.set(b, new Set());
    m.get(a)!.add(b);
    m.get(b)!.add(a);
  }
  neighCache.set(v, m);
  return m;
}

/** Покрытия, у которых сетка общая сама: тот же материал, то же направление и рисунок, без единого полотна; связаны проёмами. */
export function autoGroup(v: Variant, id: Id): FloorFinish[] {
  const f = v.finishes.floors[id];
  if (!f?.layout || f.layout.canvasId || f.layout.ownGrid || !f.materialId) return f ? [f] : [];
  const same = (x: FloorFinish | undefined): x is FloorFinish =>
    !!x?.layout && !x.layout.canvasId && !x.layout.ownGrid && x.materialId === f.materialId && x.layout.angle === f.layout!.angle && x.layout.pattern === f.layout!.pattern;
  const nb = floorNeighbours(v);
  const seen = new Set<Id>([id]);
  const queue = [id];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const n of nb.get(cur) ?? []) {
      if (seen.has(n) || !same(v.finishes.floors[n])) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return [...seen].map((x) => v.finishes.floors[x]).filter(same);
}

/** Сетка, продолжающаяся из соседних комнат: начало ведущего (с заданным началом; нет — общий угол всех). null — своя. */
export function autoGrid(v: Variant, f: FloorFinish, cornerOf: (polys: Point[][][]) => Point): { origin: Point } | null {
  if (f.layout?.origin) return null;
  const g = autoGroup(v, f.id);
  if (g.length < 2) return null;
  const lead = [...g].sort((a, b) => (a.id < b.id ? -1 : 1)).find((x) => x.layout?.origin);
  if (lead) return { origin: lead.layout!.origin! };
  const ids = new Set(g.map((x) => x.id));
  const polys = floorPieces(v)
    .filter((p) => ids.has(p.finishId))
    .flatMap((p) => p.polys);
  return polys.length ? { origin: cornerOf(polys) } : null;
}

/** Площадь неразрывного покрытия: само покрытие, его единое полотно и соседи с общей сеткой, м². */
export function continuousArea(v: Variant, id: Id): number {
  const f = v.finishes.floors[id];
  if (!f) return 0;
  const ids = new Set<Id>([id]);
  const cid = f.layout?.canvasId;
  if (cid) for (const x of Object.values(v.finishes.floors)) if (x.id === cid || x.layout?.canvasId === cid) ids.add(x.id);
  for (const x of autoGroup(v, id)) ids.add(x.id);
  let s = 0;
  for (const p of floorPieces(v)) if (ids.has(p.finishId)) for (const poly of p.polys) s += polyArea(poly[0]) - poly.slice(1).reduce((h, r) => h + polyArea(r), 0);
  return s / 1e6;
}

/** Кого подгонять изначально: покрытие с меньшим неразрывным полотном. */
export function smallerSide(v: Variant, a: Id, b: Id): Id {
  return continuousArea(v, a) <= continuousArea(v, b) ? a : b;
}

interface GridSpec {
  L: number;
  W: number;
  joint: number;
  pattern: string;
  angle: number;
  origin: Point;
}

/**
 * Начало сетки `adj`, при котором у точки `at` (проём) её швы продолжают швы `other`: по каждой оси — шов `other`, ближайший к `at`.
 * Направления разные (не кратны 90°) — null.
 */
export function alignedOrigin(adj: GridSpec, other: GridSpec, at: Point): Point | null {
  const A = axesOf(adj.angle, adj.pattern);
  const B = axesOf(other.angle, other.pattern);
  const par = Math.abs(dot(A.u, B.u));
  if (Math.abs(par - 1) > 1e-6 && par > 1e-6) return null;
  const P = gridPeriods(other);
  // шов other у точки: по оси u и по оси v (в осях other)
  const rel = { x: at.x - other.origin.x, y: at.y - other.origin.y };
  const su = Math.round(dot(rel, B.u) / P.pu) * P.pu;
  const sv = Math.round(dot(rel, B.v) / P.pv) * P.pv;
  // точка пересечения этих швов — начало adj (у adj в начале есть швы по обеим осям)
  return { x: other.origin.x + B.u.x * su + B.v.x * sv, y: other.origin.y + B.u.y * su + B.v.y * sv };
}

/** Начало, при котором шов идёт по линии a–b (с отступом `offset` мм поперёк неё); ось — та, что ближе к линии по направлению. */
export function seamToLine(spec: GridSpec, a: Point, b: Point, offset = 0): Point {
  const ax = axesOf(spec.angle, spec.pattern);
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  // линия вдоль u → двигаем по v (швы поперёк рядов — линии вдоль u), иначе — по u
  const across = Math.abs(dot(d, ax.u)) >= Math.abs(dot(d, ax.v)) ? ax.v : ax.u;
  const rel = { x: a.x - spec.origin.x, y: a.y - spec.origin.y };
  const k = dot(rel, across) + offset;
  return { x: spec.origin.x + across.x * k, y: spec.origin.y + across.y * k };
}

export interface SeamLine {
  a: Point;
  b: Point;
  kind: 'threshold' | 'jamb' | 'face';
}

/** Линии, по которым можно пустить шов: пороги проёмов (по оси стены), края проёмов, грани стен. */
export function seamLines(v: Variant): SeamLine[] {
  const { geom } = getDerived(v);
  const out: SeamLine[] = [];
  for (const og of allOpenings(v, geom)) {
    if (og.opening.kind === 'hole') continue;
    const mid = (og.oMin + og.oMax) / 2;
    out.push({ a: wallPoint(og, og.s0, mid), b: wallPoint(og, og.s1, mid), kind: 'threshold' });
    out.push({ a: wallPoint(og, og.s0, og.oMin), b: wallPoint(og, og.s0, og.oMax), kind: 'jamb' });
    out.push({ a: wallPoint(og, og.s1, og.oMin), b: wallPoint(og, og.s1, og.oMax), kind: 'jamb' });
  }
  for (const g of geom.walls.values()) {
    if (g.wall.kind === 'virtual') continue;
    out.push({ a: g.minFace[0], b: g.minFace[1], kind: 'face' });
    out.push({ a: g.maxFace[0], b: g.maxFace[1], kind: 'face' });
  }
  return out;
}

/** Ближайшая к точке линия для шва (пороги и края проёмов — в приоритете при равном расстоянии). */
export function seamLineAt(v: Variant, p: Point, tol: number): SeamLine | null {
  let best: { l: SeamLine; d: number } | null = null;
  const rank = { threshold: 0, jamb: 1, face: 2 } as const;
  for (const l of seamLines(v)) {
    const d = projectOnSegment(p, l.a, l.b).dist + rank[l.kind] * 0.01;
    if (d <= tol && (!best || d < best.d)) best = { l, d };
  }
  return best?.l ?? null;
}

// ── Стык у порога (14.12.2026, по рисункам пользователя): доски комнаты к плитке коридора у двери. Порог — линия под полотном
// (`doorwayStrips`: общий край кусков двух комнат). Три способа: «по центру» — доска по центру плитки; «по двум швам» — первый ряд
// досок у порога подрезан по обоим швам центральной плитки (дальше раскладка как обычно); «по одному шву» — стык досок на выбранном шве.

export type DoorJoinMode = 'center' | 'both' | 'one';

export interface Threshold {
  openingId: Id;
  /** Порог: от a к b вдоль стены (длина — ширина проёма). */
  a: Point;
  b: Point;
  /** Единичная нормаль к порогу в сторону комнаты покрытия `inside`. */
  n: Point;
  inside: Id;
}

/** Порог между двумя покрытиями: общий край их кусков в проёме. Нормаль — в сторону покрытия fa. */
export function thresholdBetween(v: Variant, fa: Id, fb: Id): Threshold | null {
  const strips = doorwayStrips(v);
  for (const sa of strips) {
    if (sa.piece?.finishId !== fa) continue;
    const sb = strips.find((x) => x.openingId === sa.openingId && x.piece?.finishId === fb);
    if (!sb) continue;
    const common = sa.polygon.filter((p) => sb.polygon.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.5));
    if (common.length !== 2) continue;
    const [a, b] = common;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1) continue;
    const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    let n = { x: -d.y, y: d.x };
    const c = sa.polygon.reduce((s, p) => ({ x: s.x + p.x / sa.polygon.length, y: s.y + p.y / sa.polygon.length }), { x: 0, y: 0 });
    if (dot({ x: c.x - a.x, y: c.y - a.y }, n) < 0) n = { x: -n.x, y: -n.y };
    return { openingId: sa.openingId, a, b, n, inside: fa };
  }
  return null;
}

const ROW_PATTERNS = new Set(['straight', 'offset', 'checker']);

/** Швы сетки `other` поперёк порога: σ (мм вдоль порога от a) = c0 + k·P. Ни одна ось не вдоль порога — null. */
export function seamsAcross(other: GridSpec, a: Point, d: Point): { c0: number; P: number } | null {
  if (!ROW_PATTERNS.has(other.pattern)) return null;
  const B = axesOf(other.angle, other.pattern);
  const P = gridPeriods(other);
  const along = Math.abs(Math.abs(dot(B.u, d)) - 1) < 1e-3 ? { e: B.u, per: P.pu } : Math.abs(Math.abs(dot(B.v, d)) - 1) < 1e-3 ? { e: B.v, per: P.pv } : null;
  if (!along) return null;
  // элемент начинается в начале сетки, шов (середина зазора) — на joint/2 раньше
  const s0 = dot({ x: other.origin.x - a.x, y: other.origin.y - a.y }, d) - (other.joint / 2) * Math.sign(dot(along.e, d));
  const c0 = ((s0 % along.per) + along.per) % along.per;
  return { c0, P: along.per };
}

/** Швы соседа в пределах проёма (σ от a); нет ни одного — два шва центрального элемента. */
export function doorSeams(other: GridSpec, th: Threshold): number[] {
  const len = Math.hypot(th.b.x - th.a.x, th.b.y - th.a.y);
  const d = { x: (th.b.x - th.a.x) / len, y: (th.b.y - th.a.y) / len };
  const s = seamsAcross(other, th.a, d);
  if (!s) return [];
  const out: number[] = [];
  for (let x = s.c0 - s.P * Math.ceil(s.c0 / s.P); x <= len + 1e-6; x += s.P) if (x >= -1e-6) out.push(Math.round(x * 10) / 10);
  if (out.length) return out;
  const k = Math.floor((len / 2 - s.c0) / s.P);
  return [s.c0 + k * s.P, s.c0 + (k + 1) * s.P];
}

export interface DoorJoinResult {
  origin: Point;
  angle: number;
  /** Ряд у порога со своими стыками (точки на пороге — середины швов); нет — ряд как обычно. */
  row?: { a: Point; b: Point; joints: Point[] };
}

/**
 * Стык раскладки `adj` (доски) с раскладкой `other` (плитка) у порога th (нормаль — в сторону adj).
 * extent — участок adj вдоль порога (σ от a), куда хватит стыков ряда. seam — выбранный шов (σ) для «по одному шву».
 */
export function doorJoin(adj: GridSpec, other: GridSpec, th: Threshold, mode: DoorJoinMode, extent: [number, number], seam?: number): DoorJoinResult | { error: string } {
  if (!ROW_PATTERNS.has(adj.pattern)) return { error: 'Стык у порога — для прямой раскладки и со смещением (не ёлочка, диагональ, модульная)' };
  const len = Math.hypot(th.b.x - th.a.x, th.b.y - th.a.y);
  const d = { x: (th.b.x - th.a.x) / len, y: (th.b.y - th.a.y) / len };
  const s = seamsAcross(other, th.a, d);
  if (!s) return { error: 'Швы соседнего покрытия идут не вдоль и не поперёк порога' };
  const at = (σ: number): Point => ({ x: th.a.x + d.x * σ, y: th.a.y + d.y * σ });
  // центральный элемент соседа: его швы σL, σR и середина
  const kc = Math.floor((len / 2 - s.c0) / s.P);
  const σL = s.c0 + kc * s.P;
  const σR = σL + s.P;
  const σt = (σL + σR) / 2;
  const jg = adj.joint;
  const A = axesOf(adj.angle, adj.pattern);
  const parallel = Math.abs(Math.abs(dot(A.u, d)) - 1) < 1e-3;
  const across = Math.abs(Math.abs(dot(A.v, d)) - 1) < 1e-3;
  if (!parallel && !across) return { error: 'Доски идут не вдоль и не поперёк порога — поверните раскладку на 0° / 90°' };
  if (parallel) {
    // ряды вдоль порога: ряд у порога — над порогом в сторону комнаты (ось v — в комнату, иначе разворот на 180°)
    const angle = dot(A.v, th.n) > 0 ? adj.angle : (adj.angle + 180) % 360;
    const len1 = adj.L + jg;
    const joints: number[] = [];
    const [e0, e1] = [extent[0] - len1, extent[1] + len1];
    const run = (from: number, step: number, to: number) => {
      for (let x = from; step > 0 ? x <= to : x >= to; x += step) joints.push(x);
    };
    if (mode === 'center') {
      const j0 = σt - adj.L / 2 - jg / 2;
      run(j0, len1, e1);
      run(j0 - len1, -len1, e0);
    } else if (mode === 'one') {
      const j0 = seam ?? σL;
      run(j0, len1, e1);
      run(j0 - len1, -len1, e0);
    } else {
      // по двум швам: доски между швами центральной плитки — подрезаны по ним, дальше в обе стороны — целые
      run(σR, len1, e1);
      run(σL, -len1, e0);
      for (let x = σL + len1; x < σR - 1; x += len1) joints.push(x);
    }
    joints.sort((p, q) => p - q);
    const j0 = mode === 'both' ? σL : joints.find((x) => x >= 0) ?? joints[0];
    return { origin: at(j0 + jg / 2), angle, row: { a: th.a, b: th.b, joints: joints.map(at) } };
  }
  if (mode === 'both') return { error: 'Доски поперёк порога: «по двум швам» — только когда доски идут вдоль порога. Есть «по центру» и «по шву»' };
  // ряды поперёк порога: граница рядов — по шву / ряд по центру плитки; доски начинаются у порога (ось u — в комнату)
  const angle = dot(A.u, th.n) > 0 ? adj.angle : (adj.angle + 180) % 360;
  const B = axesOf(angle, adj.pattern);
  const σB = mode === 'center' ? σt - adj.W / 2 - jg / 2 : (seam ?? σL);
  const σo = dot(B.v, d) > 0 ? σB + jg / 2 : σB - jg / 2;
  return { origin: at(σo), angle };
}

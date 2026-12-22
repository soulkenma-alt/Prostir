// Закрепления стен: угол в узле (любой), параллельно, перпендикулярно, длина.
// Правка задаёт новые места некоторых узлов; остальные узлы подстраиваются так, чтобы закрепления держались.
// Если подстроить нельзя — правка отклоняется с сообщением, какое закрепление мешает.
import type { Id, Point, Variant, Wall } from '../../model/types';
import { constrainedMoves, corners, junctionPairs, nodeWalls } from './corners';
import { cross, dist, dot, len, normalize, sub, perp } from '../vec';
import { isSolidWall } from '../../model/wallKind';

export interface SolveResult {
  /** Новые места узлов (заданные и подстроенные). */
  moves: Record<Id, Point>;
  /** Почему правка невозможна (закрепление нарушено). */
  error?: string;
  /** Стены с 🔒 длиной сдвинулись или повернулись (длины прежние) — иначе правка не проходила. */
  loosened?: boolean;
}

/** Что мешает правке: закреплённые углы (узлы), длины и связи стен — подсветка на плане и «Открепить». */
export interface Blockers {
  nodes: Id[];
  lengths: Id[];
  relations: Id[];
}

/** Последняя отклонённая правка решателя: сообщение и что мешало (по сообщению проверяем, что это та же правка). */
let lastBlock: { error: string; blockers: Blockers } | null = null;

/** Что мешало правке с этим сообщением (если его выдал решатель). */
export function blockersFor(error: string): Blockers | null {
  return lastBlock && error.includes(lastBlock.error) ? lastBlock.blockers : null;
}

export interface SolveOptions {
  /** Закреплённые углы (lockedCorners). */
  locked: Set<Id>;
  /** Узлы, которые стоят на месте (опорная точка правки). */
  fixed?: Set<Id>;
  /** Узлы, угол в которых меняется намеренно (поворот стены вокруг своего конца) — их закрепление не держим. */
  release?: Set<Id>;
  /** Стены, длину которых меняют намеренно. */
  releaseLength?: Set<Id>;
}

/** Допуск: мм для длин, для углов — мм на 1 м (≈ 0,017°). */
const TOL = 0.3;
/** Угловые невязки переводятся в «мм на 1 м». */
const ARM = 1000;
const W = 1e4;
/** Вес «стена сохраняет направление» (мягко, сильнее, чем «узел остаётся на месте»). */
const DIR_W = 50;

interface Constraint {
  nodes: Id[];
  /** Закреплённый угол в узле (их много — в сообщение идут, только если нарушены). */
  angle?: boolean;
  /** Чем это закрепление снимается: угол в узле, длина стены, связь стены. */
  lockNode?: Id;
  lengthWall?: Id;
  relWall?: Id;
  residual: (p: (id: Id) => Point) => number;
  message: string;
}

function signedAngle(a: Point, b: Point): number {
  return Math.atan2(cross(a, b), dot(a, b));
}

function wrap(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

const fmt = (x: number) => String(Math.round(x * 10) / 10).replace('.', ',');

/** Все закрепления варианта (по исходному положению). */
export function wallConstraints(v: Variant, opt: SolveOptions): Constraint[] {
  const out: Constraint[] = [];
  const at = (id: Id) => v.nodes[id];
  // узлы примыканий (3+ стен): держатся прямые углы и прямые продолжения (закреплён вручную — все углы)
  for (const id of opt.locked) {
    if (opt.release?.has(id) || !at(id)) continue;
    const ws = nodeWalls(v, id);
    if (ws.length < 3) continue;
    const pairs: [Wall, Wall][] = [];
    if (at(id).lock === 'on') for (let i = 0; i + 1 < ws.length; i++) pairs.push([ws[i], ws[i + 1]]);
    else pairs.push(...junctionPairs(v, id, ws));
    for (const [w1, w2] of pairs) {
      const e1 = w1.startNodeId === id ? w1.endNodeId : w1.startNodeId;
      const e2 = w2.startNodeId === id ? w2.endNodeId : w2.startNodeId;
      const t0 = signedAngle(sub(at(e1), at(id)), sub(at(e2), at(id)));
      out.push({
        nodes: [id, e1, e2],
        residual: (p) => ARM * wrap(signedAngle(sub(p(e1), p(id)), sub(p(e2), p(id))) - t0),
        message: Math.abs(Math.abs(t0) - Math.PI) < 1e-3 ? 'стена прямая (∟ 90° — фиксация углов)' : `угол ${fmt((Math.abs(t0) * 180) / Math.PI)}° закреплён`,
        angle: true,
        lockNode: id,
      });
    }
  }
  for (const c of corners(v, false).values()) {
    if (!opt.locked.has(c.nodeId) || opt.release?.has(c.nodeId)) continue;
    if (c.tee) {
      // угол примыкания: угол между стеной и стеной-хозяином держится, конец остаётся на её грани
      const x = c.nodeId;
      const far = c.ends[0];
      const h = c.walls[1];
      const [ha, hb] = [h.startNodeId, h.endNodeId];
      const t0 = signedAngle(sub(at(x), at(far)), sub(at(hb), at(ha)));
      out.push({
        nodes: [x, far, ha, hb],
        residual: (p) => ARM * wrap(signedAngle(sub(p(x), p(far)), sub(p(hb), p(ha))) - t0),
        message: c.right ? 'угол примыкания 90° закреплён' : `угол примыкания ${fmt(c.angleDeg)}° закреплён`,
        angle: true,
        lockNode: x,
      });
      const o0 = dot(sub(at(x), at(ha)), perp(normalize(sub(at(hb), at(ha)))));
      out.push({
        nodes: [x, ha, hb],
        residual: (p) => dot(sub(p(x), p(ha)), perp(normalize(sub(p(hb), p(ha))))) - o0,
        message: 'конец стены стоит на грани другой стены',
        lockNode: x,
      });
      continue;
    }
    const [e1, e2] = c.ends;
    const x = c.nodeId;
    const t0 = signedAngle(sub(at(e1), at(x)), sub(at(e2), at(x)));
    out.push({
      nodes: [x, e1, e2],
      residual: (p) => ARM * wrap(signedAngle(sub(p(e1), p(x)), sub(p(e2), p(x))) - t0),
      message: c.angleDeg > 179.9 ? 'стена прямая (∟ 90° — фиксация углов)' : `угол ${fmt(c.angleDeg)}° закреплён`,
      angle: true,
      lockNode: x,
    });
  }
  for (const w of Object.values(v.walls)) {
    if (!isSolidWall(w)) continue;
    const a = w.startNodeId;
    const b = w.endNodeId;
    if (!at(a) || !at(b)) continue;
    if (w.lockLength && !opt.releaseLength?.has(w.id)) {
      const l0 = dist(at(a), at(b));
      out.push({ nodes: [a, b], residual: (p) => dist(p(a), p(b)) - l0, message: `длина стены ${fmt(l0)} мм закреплена`, lengthWall: w.id });
    }
    const t = w.rel ? v.walls[w.rel.to] : undefined;
    if (w.rel && t && t.id !== w.id && at(t.startNodeId) && at(t.endNodeId)) {
      const [c, d] = [t.startNodeId, t.endNodeId];
      const f = w.rel.kind === 'parallel' ? cross : dot;
      const res = (p: (id: Id) => Point) => {
        const u1 = normalize(sub(p(b), p(a)));
        const u2 = normalize(sub(p(d), p(c)));
        return len(u1) && len(u2) ? ARM * f(u1, u2) : 0;
      };
      // закрепление, которое уже не выполняется (стену правили без решателя), не держим
      if (Math.abs(res(at)) <= TOL) {
        out.push({ nodes: [a, b, c, d], residual: res, message: w.rel.kind === 'parallel' ? 'стены закреплены параллельно' : 'стены закреплены перпендикулярно', relWall: w.id });
      }
    }
  }
  return out;
}

/**
 * Новые места узлов с учётом закреплений. moves — узлы, которые правка ставит точно (они не подстраиваются).
 * Сначала — быстрая подстройка прямых углов (constrainedMoves); если что-то нарушено — решатель
 * (наименьшие квадраты: закрепления — с большим весом, сдвиг остальных узлов — как можно меньше).
 */
export function solveMoves(v: Variant, moves: Record<Id, Point>, opt: SolveOptions): SolveResult {
  const pins = pinnedNodes(v, moves, opt);
  const strict = solveWith(v, moves, opt, pins);
  if (!strict.error) return strict;
  // закреплена длина, а не место: стены с 🔒 длиной сдвигаются и поворачиваются целиком — в незакреплённых углах (20.12.2026).
  // Закреплённые вручную углы по-прежнему стоят
  const byHand = manualPins(v, pins);
  if (byHand.size === pins.size) return strict;
  const block = lastBlock;
  const loose = solveWith(v, moves, opt, byHand);
  if (!loose.error && keepsOrder(v, loose.moves)) return { moves: loose.moves, loosened: true };
  lastBlock = block;
  return strict;
}

const manualPins = (v: Variant, pins: Set<Id>) => new Set([...pins].filter((id) => v.nodes[id]?.lock === 'on'));

/** Стены не вывернулись: ни одна не развернулась больше чем на 60° и не схлопнулась. */
function keepsOrder(v: Variant, moves: Record<Id, Point>): boolean {
  const p = (id: Id) => moves[id] ?? v.nodes[id];
  return Object.values(v.walls).every((w) => {
    const [a, b] = [w.startNodeId, w.endNodeId];
    if (!v.nodes[a] || !v.nodes[b] || (!moves[a] && !moves[b])) return true;
    const d = sub(p(b), p(a));
    return len(d) > 20 && dot(normalize(d), normalize(sub(v.nodes[b], v.nodes[a]))) > 0.5;
  });
}

/**
 * Угол в узле x между стенами к узлам e1 и e2 — поворотом и сдвигом целиком стен с 🔒 длиной (когда обычный поворот не проходит).
 * turn — на сколько радиан повернуть направление x→e2 относительно x→e1. Одна из стен угла по возможности стоит на месте.
 */
export function solveCorner(v: Variant, x: Id, e1: Id, e2: Id, turn: number, locked: Set<Id>): SolveResult {
  const at = (id: Id) => v.nodes[id];
  const t = signedAngle(sub(at(e1), at(x)), sub(at(e2), at(x))) + turn;
  const extra: Constraint = { nodes: [x, e1, e2], residual: (p) => ARM * wrap(signedAngle(sub(p(e1), p(x)), sub(p(e2), p(x))) - t), message: 'угол не получается', angle: true };
  const opt = { locked, release: new Set([x]) };
  const pins = manualPins(v, pinnedNodes(v, {}, opt));
  let first: SolveResult | null = null;
  for (const fixed of [[x, e1], [x, e2], [x], []]) {
    const r = solveWith(v, {}, { ...opt, fixed: new Set(fixed) }, pins, [extra]);
    if (!r.error && keepsOrder(v, r.moves)) return { moves: r.moves, loosened: true };
    if (r.error) first ??= r;
  }
  return first ?? { moves: {}, error: 'Нельзя: такой угол здесь не получается' };
}

/**
 * Стена wallId — по направлению dir: закреплённые длины и углы держатся, свободные стены подстраиваются (20.12.2026).
 * Углы у её концов сперва тоже держатся, не выходит — отпускаются (кроме закреплённых вручную).
 */
export function solveParallel(v: Variant, wallId: Id, dir: Point, locked: Set<Id>): SolveResult {
  const w = v.walls[wallId];
  const [a, b] = [w.startNodeId, w.endNodeId];
  const extra: Constraint = { nodes: [a, b], residual: (p) => ARM * cross(normalize(sub(p(b), p(a))), dir), message: 'направление не получается', angle: true };
  const free = new Set([a, b].filter((id) => v.nodes[id]?.lock !== 'on'));
  // стены, не соединённые с поворачиваемой, стоят: связь «параллельно» не должна сдвигать чужую комнату
  const own = new Set<Id>([a, b]);
  for (let grew = true; grew;) {
    grew = false;
    for (const x of Object.values(v.walls))
      if (own.has(x.startNodeId) !== own.has(x.endNodeId)) {
        own.add(x.startNodeId).add(x.endNodeId);
        grew = true;
      }
  }
  const still = Object.keys(v.nodes).filter((id) => !own.has(id));
  // ровные стены (по осям плана) остаются ровными, если это возможно
  const straight: Constraint[] = [];
  for (const x of Object.values(v.walls)) {
    const [p0, p1] = [v.nodes[x.startNodeId], v.nodes[x.endNodeId]];
    if (x.id === wallId || !isSolidWall(x) || !p0 || !p1) continue;
    const u = normalize(sub(p1, p0));
    if (!len(u) || Math.min(Math.abs(u.x), Math.abs(u.y)) > 2e-3) continue;
    straight.push({ nodes: [x.startNodeId, x.endNodeId], residual: (p) => ARM * cross(normalize(sub(p(x.endNodeId), p(x.startNodeId))), u), message: '', angle: true });
  }
  let first: SolveResult | null = null;
  for (const [release, keep] of [
    [undefined, straight],
    [free, straight],
    [undefined, []],
    [free, []],
  ] as [Set<Id> | undefined, Constraint[]][]) {
    const opt = { locked, release };
    const pins = manualPins(v, pinnedNodes(v, {}, opt));
    for (const fixed of [[a], [b], []]) {
      const r = solveWith(v, {}, { ...opt, fixed: new Set([...still, ...fixed]) }, pins, [extra, ...keep]);
      if (!r.error && keepsOrder(v, r.moves)) return { moves: r.moves, loosened: true };
      if (r.error && !keep.length) first ??= r;
    }
  }
  return first ?? { moves: {}, error: 'Нельзя: такое направление здесь не получается' };
}

function solveWith(v: Variant, moves: Record<Id, Point>, opt: SolveOptions, pins: Set<Id>, extra: Constraint[] = []): SolveResult {
  const lockedForGuess = opt.release ? new Set([...opt.locked].filter((id) => !opt.release!.has(id))) : opt.locked;
  const fixed = new Set<Id>([...(opt.fixed ?? []), ...pins]);
  const guess = constrainedMoves(v, moves, lockedForGuess, fixed);
  const cons = [...wallConstraints(v, opt), ...extra];
  if (cons.length === 0) return { moves: guess };

  const hard = new Set<Id>([...Object.keys(moves), ...fixed]);
  const pos = new Map<Id, Point>();
  for (const [id, p] of Object.entries(guess)) pos.set(id, p);
  const p = (id: Id) => pos.get(id) ?? v.nodes[id];
  const prior = (id: Id) => guess[id] ?? v.nodes[id];
  const violated = () => cons.filter((c) => Math.abs(c.residual(p)) > TOL);
  // мягко: стены сохраняют направление — комната растягивается и сдвигается, а не поворачивается целиком
  const keepDir: Constraint[] = [];
  for (const w of Object.values(v.walls)) {
    if (!isSolidWall(w) || !v.nodes[w.startNodeId] || !v.nodes[w.endNodeId]) continue;
    const a = w.startNodeId;
    const b = w.endNodeId;
    const u0 = normalize(sub(v.nodes[b], v.nodes[a]));
    if (!len(u0)) continue;
    keepDir.push({ nodes: [a, b], residual: (q) => DIR_W * ARM * cross(normalize(sub(q(b), q(a))), u0), message: '' });
  }

  let bad = violated();
  const vars = new Set<Id>();
  for (let round = 0; bad.length && round < 8; round++) {
    let grew = false;
    for (const c of bad)
      for (const n of c.nodes)
        if (!hard.has(n) && !vars.has(n)) {
          vars.add(n);
          grew = true;
        }
    if (!grew) break;
    // закрепления, которых касаются подвижные узлы, и соседние узлы этих закреплений
    for (let k = 0; k < 2; k++) {
      for (const c of cons) if (c.nodes.some((n) => vars.has(n))) for (const n of c.nodes) if (!hard.has(n)) vars.add(n);
    }
    leastSquares(
      [...vars],
      cons.filter((c) => c.nodes.some((n) => vars.has(n))),
      pos,
      p,
      prior,
      keepDir.filter((c) => c.nodes.some((n) => vars.has(n))),
    );
    bad = violated();
  }

  const out: Record<Id, Point> = { ...guess };
  for (const [id, q] of pos) out[id] = q;
  if (bad.length) {
    // сначала самые нарушенные; одинаковые сообщения — один раз
    // плюс закреплённые длины и параллельность в той же правке: решатель мог сохранить их ценой угла
    const involved = cons.filter((c) => !c.angle && c.nodes.some((n) => vars.has(n) || hard.has(n)) && c.nodes.some((n) => vars.has(n)));
    // закреплённая стена стоит на месте и мешает — называем её
    const badNodes = new Set(bad.flatMap((c) => c.nodes));
    for (const c of cons) if (!c.angle && !involved.includes(c) && c.nodes.every((n) => fixed.has(n)) && c.nodes.some((n) => badNodes.has(n))) involved.push(c);
    const sorted = [...bad].sort((a, b) => Math.abs(b.residual(p)) - Math.abs(a.residual(p)));
    const msgs = [...new Set([...involved, ...sorted].map((c) => c.message))];
    const error = `Нельзя: ${msgs.slice(0, 3).join('; ')}`;
    // что мешает: нарушенные и задетые закрепления; закреплённые вручную углы, стоящие на месте у нарушенного
    const all = [...sorted, ...involved];
    const nodes = new Set(all.flatMap((c) => (c.lockNode ? [c.lockNode] : [])));
    for (const id of badNodes) if (v.nodes[id]?.lock === 'on' && fixed.has(id)) nodes.add(id);
    const uniq = (xs: (Id | undefined)[]) => [...new Set(xs.filter((x): x is Id => !!x))];
    lastBlock = { error, blockers: { nodes: [...nodes], lengths: uniq(all.map((c) => c.lengthWall)), relations: uniq(all.map((c) => c.relWall)) } };
    return { moves: out, error };
  }
  return { moves: out };
}

/**
 * Закреплённое стоит на месте: углы с ручным закреплением (lock 'on') и стены с 🔒 длиной,
 * кроме тех, которых касается сама правка (узлы moves и release).
 */
export function pinnedNodes(v: Variant, moves: Record<Id, Point>, opt: SolveOptions): Set<Id> {
  const touched = new Set<Id>([...Object.keys(moves), ...(opt.release ?? [])]);
  const out = new Set<Id>();
  for (const n of Object.values(v.nodes)) if (n.lock === 'on' && !touched.has(n.id)) out.add(n.id);
  for (const w of Object.values(v.walls)) {
    if (!w.lockLength || opt.releaseLength?.has(w.id) || !isSolidWall(w)) continue;
    if (touched.has(w.startNodeId) || touched.has(w.endNodeId)) continue;
    out.add(w.startNodeId);
    out.add(w.endNodeId);
  }
  return out;
}

/** Гаусс — Ньютон с затуханием (Левенберг — Марквардт), якобиан численно. */
function leastSquares(ids: Id[], cons: Constraint[], pos: Map<Id, Point>, p: (id: Id) => Point, prior: (id: Id) => Point, soft: Constraint[] = []): void {
  const n = ids.length * 2;
  if (n === 0) return;
  const get = (): number[] => ids.flatMap((id) => [p(id).x, p(id).y]);
  const put = (x: number[]) => ids.forEach((id, i) => pos.set(id, { x: x[2 * i], y: x[2 * i + 1] }));
  const resid = (): number[] => [...cons.map((c) => W * c.residual(p)), ...soft.map((c) => c.residual(p)), ...ids.flatMap((id) => [p(id).x - prior(id).x, p(id).y - prior(id).y])];
  const cost = (r: number[]) => r.reduce((s, x) => s + x * x, 0);

  let x = get();
  put(x);
  let r = resid();
  let c0 = cost(r);
  let lambda = 1e-3;
  for (let it = 0; it < 60; it++) {
    // численный якобиан
    const J: number[][] = r.map(() => new Array(n).fill(0));
    const h = 1e-4;
    for (let j = 0; j < n; j++) {
      const xj = x.slice();
      xj[j] += h;
      put(xj);
      const rj = resid();
      for (let i = 0; i < r.length; i++) J[i][j] = (rj[i] - r[i]) / h;
    }
    put(x);
    // (JᵀJ + λ diag) δ = −Jᵀr
    const A: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
    const g = new Array(n).fill(0);
    for (let i = 0; i < r.length; i++) {
      const Ji = J[i];
      for (let a = 0; a < n; a++) {
        if (Ji[a] === 0) continue;
        g[a] -= Ji[a] * r[i];
        for (let b = 0; b < n; b++) A[a][b] += Ji[a] * Ji[b];
      }
    }
    let improved = false;
    for (let tries = 0; tries < 8; tries++) {
      const M = A.map((row, a) => row.map((val, b) => (a === b ? val * (1 + lambda) + 1e-9 : val)));
      const d = solveLinear(M, g.slice());
      if (!d) break;
      const xn = x.map((xi, i) => xi + d[i]);
      put(xn);
      const rn = resid();
      const cn = cost(rn);
      if (cn < c0) {
        x = xn;
        r = rn;
        const gain = c0 - cn;
        c0 = cn;
        lambda = Math.max(lambda / 4, 1e-9);
        improved = gain > 1e-12;
        break;
      }
      lambda *= 8;
      put(x);
    }
    if (!improved) break;
  }
  put(x);
}

/** Решение линейной системы методом Гаусса с выбором ведущего элемента. */
function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (Math.abs(A[piv][c]) < 1e-14) return null;
    [A[c], A[piv]] = [A[piv], A[c]];
    [b[c], b[piv]] = [b[piv], b[c]];
    for (let r = c + 1; r < n; r++) {
      const k = A[r][c] / A[c][c];
      if (k === 0) continue;
      for (let j = c; j < n; j++) A[r][j] -= k * A[c][j];
      b[r] -= k * b[c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let j = r + 1; j < n; j++) s -= A[r][j] * x[j];
    x[r] = s / A[r][r];
  }
  return x;
}

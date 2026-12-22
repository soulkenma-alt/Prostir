import type { Id, Point, Variant, Wall } from '../../model/types';
import { wallOffsets } from './joints';
import { cross, dist, dot, normalize, perp, sub } from '../vec';
import { isSolidWall } from '../../model/wallKind';

/**
 * Связанная пара: две параллельные стены, тела которых наложены (или касаются) на общем участке.
 * Так получается общая стена двух соседних комнат: у каждой комнаты своя стена (свои тип, толщина, высота).
 */
export interface WallPair {
  a: Id;
  b: Id;
  /** Участок наложения на опорной линии стены a: расстояния от её начала, мм. */
  onA: [number, number];
  /** То же на стене b. */
  onB: [number, number];
}

/** Тела ближе этого считаются касающимися, мм. */
export const PAIR_TOUCH = 1;
/** Короче этого участок наложения не считается, мм. */
const PAIR_MIN_LENGTH = 1;

interface Line {
  w: Wall;
  a: Point;
  b: Point;
  u: Point;
  length: number;
}

/**
 * Сдвинутые стены: тела налезают друг на друга, но ни одна грань не совпадает (ошибка рисования, а не общая стена).
 * Это не пара — двигаются порознь; в диагностике — «Совместить»: сдвиг стены b на shift (вдоль нормали n).
 */
export interface ShiftedWalls {
  a: Id;
  b: Id;
  /** Насколько налезают, мм. */
  overlap: number;
  /** Сдвиг стены b, после которого тела совпадут (или грань к грани), мм — по нормали n. */
  shift: number;
  n: Point;
  /** Середина общего участка (где показать). */
  at: Point;
}

interface Found {
  pairs: WallPair[];
  shifted: ShiftedWalls[];
}

const cache = new WeakMap<Record<Id, Wall>, WeakMap<object, Found>>();

/** Все связанные пары варианта (условные границы и демонтаж не участвуют). */
export function wallPairs(v: Variant): WallPair[] {
  return found(v).pairs;
}

/** Стены, налезающие друг на друга со сдвигом (не пары). */
export function shiftedWalls(v: Variant): ShiftedWalls[] {
  return found(v).shifted;
}

function found(v: Variant): Found {
  let byNodes = cache.get(v.walls);
  if (!byNodes) cache.set(v.walls, (byNodes = new WeakMap()));
  const hit = byNodes.get(v.nodes);
  if (hit) return hit;

  const lines: Line[] = [];
  for (const w of Object.values(v.walls)) {
    if (!isSolidWall(w)) continue;
    const a = v.nodes[w.startNodeId];
    const b = v.nodes[w.endNodeId];
    if (!a || !b) continue;
    const length = dist(a, b);
    if (length < PAIR_MIN_LENGTH) continue;
    lines.push({ w, a, b, u: normalize(sub(b, a)), length });
  }

  const out: Found = { pairs: [], shifted: [] };
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const p = pairOf(lines[i], lines[j]);
      if (!p) continue;
      if ('shift' in p) out.shifted.push(p);
      else out.pairs.push(p);
    }
  }
  byNodes.set(v.nodes, out);
  return out;
}

function pairOf(l1: Line, l2: Line): WallPair | ShiftedWalls | null {
  if (Math.abs(cross(l1.u, l2.u)) > 1e-3) return null;
  const n = perp(l1.u);
  // поперёк: интервалы тел стен по общей нормали
  const [m1, x1] = wallOffsets(l1.w);
  const base1 = dot(l1.a, n);
  const lo1 = base1 + m1;
  const hi1 = base1 + x1;
  const s = dot(perp(l2.u), n) > 0 ? 1 : -1;
  const [m2, x2] = wallOffsets(l2.w);
  const base2 = dot(l2.a, n);
  const lo2 = base2 + Math.min(s * m2, s * x2);
  const hi2 = base2 + Math.max(s * m2, s * x2);
  if (Math.min(hi1, hi2) - Math.max(lo1, lo2) < -PAIR_TOUCH) return null;
  // вдоль: участок, где опорные отрезки перекрываются
  const t2a = dot(sub(l2.a, l1.a), l1.u);
  const t2b = dot(sub(l2.b, l1.a), l1.u);
  const s0 = Math.max(0, Math.min(t2a, t2b));
  const s1 = Math.min(l1.length, Math.max(t2a, t2b));
  if (s1 - s0 < PAIR_MIN_LENGTH) return null;
  // те же точки в системе стены 2
  const along2 = (t: number) => (t - t2a) * (dot(l1.u, l2.u) > 0 ? 1 : -1);
  const q0 = along2(s0);
  const q1 = along2(s1);
  // налезают частично: ни одна грань не совпадает, ни одно тело не внутри другого
  const overlap = Math.min(hi1, hi2) - Math.max(lo1, lo2);
  const partial = (lo1 < lo2 - PAIR_TOUCH && hi1 < hi2 - PAIR_TOUCH) || (lo2 < lo1 - PAIR_TOUCH && hi2 < hi1 - PAIR_TOUCH);
  if (overlap > PAIR_TOUCH && partial) {
    // ближайшее совмещение стены 2: грань к той же грани (тела совпадут / одно внутри другого) или спиной к спине
    const cands = [lo1 - lo2, hi1 - hi2, hi1 - lo2, lo1 - hi2];
    const shift = cands.reduce((m, d) => (Math.abs(d) < Math.abs(m) ? d : m));
    const t = (s0 + s1) / 2;
    return { a: l1.w.id, b: l2.w.id, overlap, shift, n, at: { x: l1.a.x + l1.u.x * t, y: l1.a.y + l1.u.y * t } };
  }
  return { a: l1.w.id, b: l2.w.id, onA: [s0, s1], onB: [Math.min(q0, q1), Math.max(q0, q1)] };
}

/** Стены, связанные с данной (наложены на неё). */
export function partnersOf(v: Variant, wallId: Id): Id[] {
  const out: Id[] = [];
  for (const p of wallPairs(v)) {
    if (p.a === wallId) out.push(p.b);
    else if (p.b === wallId) out.push(p.a);
  }
  return out;
}

/** Выбранные стены вместе с их парами (без повторов). */
export function withPartners(v: Variant, ids: Id[]): Id[] {
  const set = new Set(ids);
  for (const id of ids) for (const p of partnersOf(v, id)) set.add(p);
  return [...set];
}

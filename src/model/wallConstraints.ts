// Закрепления стен в панели: длина, параллельно / перпендикулярно, углы (направление, угол комнаты, угол между стенами),
// параллельная стена на заданном расстоянии.
import { blockersFor, pinnedNodes, solveCorner, solveMoves, solveParallel } from '../geometry/walls/constraints';
import { corners } from '../geometry/walls/corners';
import { teeFaceLines } from '../geometry/walls/tees';
import { getDerived } from '../geometry/derived';
import { partnersOf } from '../geometry/walls/pairs';
import { computeWallGeometry } from '../geometry/walls/joints';
import { segmentIntersection } from '../geometry/segment';
import { add, cross, dist, dot, len, normalize, perp, scale, sub } from '../geometry/vec';
import {
  addPolyline,
  moveNodes,
  setWallAngleChecked,
  settle,
  turnInRoom,
  wallAngleDeg,
  type EditResult,
  type WallAnchor,
  type WallProps,
} from './ops';
import type { Id, Point, Variant, Wall } from './types';
import type { WallSide } from '../geometry/walls/rooms';
import { isSolidWall } from './wallKind';

const deg = (rad: number) => (rad * 180) / Math.PI;
const other = (w: Wall, id: Id) => (w.startNodeId === id ? w.endNodeId : w.startNodeId);

export function setLengthLock(v: Variant, wallId: Id, on: boolean): Variant {
  const w = v.walls[wallId];
  if (!w) return v;
  const { lockLength: _l, ...rest } = w;
  return { ...v, walls: { ...v.walls, [wallId]: on ? { ...rest, lockLength: true } : rest } };
}

export function clearRelation(v: Variant, wallId: Id): Variant {
  const w = v.walls[wallId];
  if (!w?.rel) return v;
  const { rel: _r, ...rest } = w;
  return { ...v, walls: { ...v.walls, [wallId]: rest } };
}

/** Угол между двумя стенами, 0…90° (как между прямыми). */
export function angleBetween(v: Variant, a: Id, b: Id): number | null {
  const wa = v.walls[a];
  const wb = v.walls[b];
  if (!wa || !wb) return null;
  const u1 = normalize(sub(v.nodes[wa.endNodeId], v.nodes[wa.startNodeId]));
  const u2 = normalize(sub(v.nodes[wb.endNodeId], v.nodes[wb.startNodeId]));
  if (!len(u1) || !len(u2)) return null;
  return deg(Math.acos(Math.min(1, Math.abs(dot(u1, u2)))));
}

/**
 * Сделать стену b параллельной (перпендикулярной) стене a и закрепить. Стена b поворачивается вокруг опорной точки
 * (как при вводе угла) на ближайшее подходящее направление; соседние стены подстраиваются по закреплениям.
 */
export function makeRelation(v: Variant, a: Id, b: Id, kind: 'parallel' | 'perp', anchor: WallAnchor, locked: Set<Id>): EditResult {
  const wa = v.walls[a];
  const wb = v.walls[b];
  if (!wa || !wb || a === b) return { variant: v };
  const base = wallAngleDeg(v, a) + (kind === 'perp' ? 90 : 0);
  const cur = wallAngleDeg(v, b);
  // ближайшее к текущему направление из base + k·180°
  const k = Math.round((cur - base) / 180);
  const target = base + 180 * k;
  let r: EditResult = Math.abs(target - cur) < 1e-9 ? { variant: v } : setWallAngleChecked(v, b, target, anchor, locked);
  if (r.error) {
    // закреплены длины остальных стен — комната подстраивается вся (20.12.2026)
    const rad = (-target * Math.PI) / 180;
    const s = solveParallel(v, b, { x: Math.cos(rad), y: Math.sin(rad) }, locked);
    const next = s.error ? null : settle(moveNodes(v, s.moves));
    if (!next || getDerived(next).rooms.length !== getDerived(v).rooms.length) return r;
    r = { variant: next };
  }
  const nb = r.variant.walls[b];
  if (!nb) return { variant: v, error: 'Стена изменилась при повороте — закрепите ещё раз' };
  return { variant: { ...r.variant, walls: { ...r.variant.walls, [b]: { ...nb, rel: { kind, to: a } } } } };
}

/**
 * Внутренний угол комнаты у конца стены (по опорному контуру), с названием комнаты и стороной стены, к которой она прилегает.
 * side — угол именно в комнате с этой стороны (стена между двумя комнатами: после правки порядок комнат может смениться).
 */
export function roomAngleAt(v: Variant, wallId: Id, nodeId: Id, side?: WallSide): { deg: number; room: string; side: WallSide } | null {
  // без стороны — всегда сначала одна и та же (min), чтобы панель не перескакивала на соседнюю комнату после правки
  if (!side) return roomAngleAt(v, wallId, nodeId, 'min') ?? roomAngleAt(v, wallId, nodeId, 'max');
  const w = v.walls[wallId];
  if (!w) return null;
  const far = other(w, nodeId);
  const n = v.nodes[nodeId];
  let best: { deg: number; room: string; side: WallSide } | null = null;
  for (const r of getDerived(v).rooms) {
    const rs = r.sides.find((s) => s.wallId === wallId && (!side || s.side === side));
    if (!rs) continue;
    const P = r.refPolygon;
    const m = P.length;
    const area = P.reduce((s, p, i) => s + cross(p, P[(i + 1) % m]), 0);
    for (let i = 0; i < m; i++) {
      if (dist(P[i], n) > 1e-6) continue;
      const prev = P[(i - 1 + m) % m];
      const next = P[(i + 1) % m];
      const f = v.nodes[far];
      if (dist(prev, f) > 1e-6 && dist(next, f) > 1e-6) continue;
      // конец на грани другой стены (стык по грани): в контуре за ним — точка перемычки на опорной линии той стены;
      // угол примыкания — между этой стеной и той стеной
      const isNode = (p: Point) => Object.values(v.nodes).some((q) => dist(q, p) < 1e-6);
      let e1 = sub(P[i], prev);
      let e2 = sub(next, P[i]);
      if (dist(prev, f) <= 1e-6 && !isNode(next)) e2 = sub(P[(i + 2) % m], next);
      else if (dist(next, f) <= 1e-6 && !isNode(prev)) e1 = sub(prev, P[(i - 2 + m) % m]);
      const turn = Math.atan2(cross(e1, e2), dot(e1, e2));
      const inner = deg(Math.PI - Math.sign(area) * turn);
      if (!best) best = { deg: inner, room: r.name, side: rs.side };
    }
  }
  return best;
}

/**
 * Задать внутренний угол комнаты у конца стены: стена поворачивается вокруг этого конца,
 * вторая стена угла стоит. Углы у концов поворачиваемой стены меняются намеренно.
 */
export function setRoomAngleAt(v: Variant, wallId: Id, nodeId: Id, target: number, locked: Set<Id>): EditResult {
  const w = v.walls[wallId];
  const cur = roomAngleAt(v, wallId, nodeId);
  if (!w || !cur || !(target > 0 && target < 360)) return { variant: v };
  if (Math.abs(target - cur.deg) < 1e-6) return { variant: v };
  // закреплённые углы и стены (🔒 длина) остаются на месте: поворачивается стена угла, при которой они не сдвигаются
  const pins = pinnedNodes(v, {}, { locked: new Set() });
  // присоединённая стена (конец на грани) с 🔒 длиной может сдвинуться при повороте — концы скользят, длина держится
  const tees = teeFaceLines(v);
  const own = (tw: Wall, id: Id) => (tees.has(tw.startNodeId) || tees.has(tw.endNodeId)) && (id === tw.startNodeId || id === tw.endNodeId);
  const keepsPins = (tw: Wall) => (r: EditResult) =>
    [...pins].every((id) => own(tw, id) || (r.variant.nodes[id] && dist(r.variant.nodes[id], v.nodes[id]) < 0.5));
  const turnable = [w, ...cornerWalls(v, nodeId).filter((x) => x.id !== wallId)].sort((a, b) => Number(!!a.lockLength) - Number(!!b.lockLength));
  let first: EditResult | null = null;
  for (const tw of turnable) {
    const r = roomAngleTurning(v, tw.id, nodeId, target, locked, wallId, cur.side, keepsPins(tw));
    if (!r.error && keepsPins(tw)(r)) return r;
    if (!first || (first.error && !r.error)) first = r.error ? r : { variant: v, error: 'Нельзя: сдвинулись бы закреплённые стены или углы — открепите их или задайте угол у другой стены' };
  }
  // повороты задевают закреплённое — сдвигаем сам угол (дальние концы обеих стен стоят)
  if (first?.error && cornerWalls(v, nodeId).length === 2) {
    const geom = cur.deg <= 180 ? target : 360 - target;
    if ((cur.deg <= 180) === (target <= 180)) {
      const m = moveCornerToAngle(v, nodeId, geom, locked);
      if (!m.error && keepsPins(w)(m)) return m;
    }
  }
  if (first?.error) {
    const r = cornerByLengths(v, nodeId, target - cur.deg, locked, (x) => {
      const got = roomAngleAt(x, wallId, nodeId, cur.side);
      return !!got && Math.abs(got.deg - target) <= 0.05;
    });
    if (r) return r;
  }
  return first ?? { variant: v };
}

/** Последняя попытка: стены с 🔒 длиной поворачиваются и сдвигаются целиком (длины прежние, закреплённые вручную углы стоят). */
function cornerByLengths(v: Variant, nodeId: Id, delta: number, locked: Set<Id>, ok: (v: Variant) => boolean): EditResult | null {
  const ws = cornerWalls(v, nodeId);
  if (ws.length !== 2) return null;
  const rooms0 = getDerived(v).rooms.length;
  for (const sgn of [1, -1]) {
    const r = solveCorner(v, nodeId, other(ws[0], nodeId), other(ws[1], nodeId), (sgn * delta * Math.PI) / 180, locked);
    if (r.error) continue;
    const next = settle(moveNodes(v, r.moves));
    if (getDerived(next).rooms.length === rooms0 && ok(next)) return { variant: next };
  }
  return null;
}

/**
 * Угол в узле — сдвигом самого узла: одна стена сохраняет свою линию (узел скользит по ней), вторая поворачивается
 * вокруг своего дальнего конца. Дальние концы стоят, длины обеих стен меняются — соседние стены (и их замки) не задеваются.
 * Из двух вариантов — с меньшим сдвигом угла; закрепления проверяет решатель, число комнат не меняется.
 */
export function moveCornerToAngle(v: Variant, nodeId: Id, target: number, locked: Set<Id>): EditResult {
  const ws = cornerWalls(v, nodeId);
  if (ws.length !== 2 || !(target > 0 && target < 180)) return { variant: v };
  const x0 = v.nodes[nodeId];
  const rooms0 = getDerived(v).rooms.length;
  let best: { r: EditResult; d: number } | null = null;
  let firstError: string | undefined;
  for (const k of [0, 1]) {
    const pa = v.nodes[other(ws[k], nodeId)];
    const pb = v.nodes[other(ws[1 - k], nodeId)];
    const u = normalize(sub(x0, pa));
    const at = (t: number): Point => add(pa, scale(u, t));
    const ang = (t: number) => {
      const x = at(t);
      return deg(Math.acos(Math.max(-1, Math.min(1, dot(normalize(sub(pa, x)), normalize(sub(pb, x)))))));
    };
    // угол монотонен вдоль луча: ищем делением пополам
    const L = dist(pa, x0);
    let lo = 1;
    let hi = L * 4 + 5000;
    const f = (t: number) => ang(t) - target;
    if (f(lo) * f(hi) > 0) continue;
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      if (f(lo) * f(mid) <= 0) hi = mid;
      else lo = mid;
    }
    const x = at((lo + hi) / 2);
    const solved = solveMoves(v, { [nodeId]: x }, { locked, release: new Set([nodeId]), fixed: new Set([other(ws[0], nodeId), other(ws[1], nodeId)]) });
    if (solved.error) {
      firstError ??= solved.error;
      continue;
    }
    const next = settle(moveNodes(v, solved.moves));
    if (getDerived(next).rooms.length !== rooms0) continue;
    const d = dist(x, x0);
    if (!best || d < best.d) best = { r: { variant: next }, d };
  }
  if (best) return best.r;
  return { variant: v, error: firstError ?? 'Нельзя: угол не получается сдвигом угла' };
}

/** Угол комнаты (измеряется у стены measureId) — поворотом стены wallId вокруг узла. */
function roomAngleTurning(v: Variant, wallId: Id, nodeId: Id, target: number, locked: Set<Id>, measureId: Id, measureSide: WallSide, ok: (r: EditResult) => boolean): EditResult {
  const w = v.walls[wallId];
  const cur = roomAngleAt(v, measureId, nodeId, measureSide);
  if (!w || !cur) return { variant: v };
  const delta = target - cur.deg;
  const anchor: WallAnchor = w.startNodeId === nodeId ? 'start' : 'end';
  const a0 = wallAngleDeg(v, wallId);
  let best: EditResult | null = null;
  let bestErr = Infinity;
  let firstError: EditResult | null = null;
  for (const sgn of [1, -1]) {
    const r = setWallAngleChecked(v, wallId, a0 + sgn * delta, anchor, locked);
    if (r.error || !ok(r)) {
      if (!firstError && r.error) firstError = r;
      continue;
    }
    const got = roomAngleAt(r.variant, measureId, nodeId, measureSide);
    const err = got ? Math.abs(got.deg - target) : Infinity;
    if (err < bestErr) {
      bestErr = err;
      best = r;
    }
  }
  // цепочка дала угол, не задев соседей (число комнат то же) — готово
  const rooms0 = getDerived(v).rooms.length;
  const chainOk = best && bestErr <= 0.05 ? best : null;
  if (chainOk && getDerived(chainOk.variant).rooms.length === rooms0) return chainOk;
  // цепочка не дала угол или задела соседнюю комнату — подгоняем длины незакреплённых стен этой комнаты
  for (const sgn of [1, -1]) {
    const rad = (-(a0 + sgn * delta) * Math.PI) / 180;
    const r = turnInRoom(v, wallId, { x: Math.cos(rad), y: Math.sin(rad) }, nodeId, locked);
    if (r.error || !ok(r)) {
      if (!firstError && r.error) firstError = r;
      continue;
    }
    const got = roomAngleAt(r.variant, measureId, nodeId, measureSide);
    if (got && Math.abs(got.deg - target) <= 0.05) return r;
  }
  if (chainOk) return chainOk;
  // угол не получился (например, вышел в другую сторону) — не применяем молча
  if (partnersOf(v, wallId).length) return { variant: v, error: 'Нельзя: стена общая с соседней комнатой не по всей длине и в этом направлении упирается в стену соседа — сначала измените угол у соседней комнаты' };
  return firstError ?? { variant: v, error: 'Нельзя: такой угол здесь не получается' };
}

/** Две стены узла (для угла в узле): по порядку id, как в панели — «стена 1», «стена 2». */
export function cornerWalls(v: Variant, nodeId: Id): Wall[] {
  return Object.values(v.walls)
    .filter((w) => isSolidWall(w) && (w.startNodeId === nodeId || w.endNodeId === nodeId))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** Какая стена поворачивается при вводе угла в узле: 0 — стена 1, 1 — стена 2, 'both' — обе поровну. */
export type CornerTurn = 0 | 1 | 'both';

/** Направление стены (как в поле «Направление стены») для единичного вектора из узла вдоль неё. */
function wallDegFrom(w: Wall, nodeId: Id, u: Point): number {
  const d = w.startNodeId === nodeId ? u : scale(u, -1);
  return ((((-Math.atan2(d.y, d.x) * 180) / Math.PI) % 360) + 360) % 360;
}
const rot = (u: Point, rad: number): Point => ({ x: u.x * Math.cos(rad) - u.y * Math.sin(rad), y: u.x * Math.sin(rad) + u.y * Math.cos(rad) });

/**
 * Угол между стенами в узле (0…180°). Поворачивается выбранная стена (или обе на половину разницы) вокруг узла;
 * длины незакреплённых стен меняются (конец скользит по следующей стене), см. setWallAngleChecked.
 */
export function setCornerAngle(v: Variant, nodeId: Id, target: number, locked: Set<Id>, turn: CornerTurn = 0): EditResult {
  // угол примыкания: поворачивается присоединённая стена вокруг места примыкания
  const tc = corners(v, false).get(nodeId);
  if (tc?.tee) {
    if (!(target > 0 && target < 180)) return { variant: v };
    const [u1, u2] = tc.dirs;
    const sgn = Math.sign(cross(u2, u1)) || 1;
    const nu = rot(u2, (sgn * target * Math.PI) / 180);
    const w = tc.walls[0];
    return setWallAngleChecked(v, w.id, wallDegFrom(w, nodeId, nu), w.startNodeId === nodeId ? 'start' : 'end', locked);
  }
  const ws = cornerWalls(v, nodeId);
  if (ws.length !== 2 || !(target > 0 && target < 180)) return { variant: v };
  const n = v.nodes[nodeId];
  const u = ws.map((w) => normalize(sub(v.nodes[other(w, nodeId)], n)));
  const cur = Math.acos(Math.max(-1, Math.min(1, dot(u[0], u[1]))));
  // знак: от стены 1 к стене 2
  const side = Math.sign(cross(u[0], u[1])) || 1;
  const delta = ((target * Math.PI) / 180 - cur) * side;
  const anchorAt = (w: Wall): WallAnchor => (w.startNodeId === nodeId ? 'start' : 'end');
  const steps: [Wall, Point][] =
    turn === 'both'
      ? [
          [ws[0], rot(u[0], -delta / 2)],
          [ws[1], rot(u[1], delta / 2)],
        ]
      : turn === 0
        ? [[ws[0], rot(u[0], -delta)]]
        : [[ws[1], rot(u[1], delta)]];
  let r: EditResult = { variant: v };
  for (const [w, d] of steps) {
    if (!r.variant.walls[w.id]) return { variant: v, error: 'Стена изменилась — задайте угол ещё раз' };
    r = setWallAngleChecked(r.variant, w.id, wallDegFrom(w, nodeId, d), anchorAt(w), locked);
    if (r.error) {
      // повороты задевают закреплённое — сдвигаем сам угол (дальние концы стоят)
      const m = moveCornerToAngle(v, nodeId, target, locked);
      if (m.error) {
        const e = ws.map((x) => other(x, nodeId));
        const s = cornerByLengths(v, nodeId, target - deg(cur), locked, (y) => {
          const [p, q] = e.map((id) => normalize(sub(y.nodes[id], y.nodes[nodeId])));
          return Math.abs(deg(Math.acos(Math.max(-1, Math.min(1, dot(p, q))))) - target) <= 0.05;
        });
        if (s) return s;
      }
      // нельзя и так — сообщение решателя о сдвиге угла (то, что мешает, подсвечивается)
      return m.error ? { variant: v, error: blockersFor(m.error) ? m.error : r.error } : m;
    }
  }
  return r;
}

/**
 * Параллельная стена на расстоянии: от грани стены, обращённой в комнату, на distance мм (в свету)
 * через всю комнату — от стены до стены. Новая стена — по своей грани со стороны исходной.
 */
export function addParallelWall(v: Variant, wallId: Id, distance: number, props: WallProps, roomSide?: 'min' | 'max'): EditResult {
  const w = v.walls[wallId];
  if (!w || !(distance > 0)) return { variant: v };
  const derived = getDerived(v);
  const room = derived.rooms.find((r) => r.sides.some((s) => s.wallId === wallId && (!roomSide || s.side === roomSide)));
  if (!room) return { variant: v, error: 'У стены нет комнаты — параллельную стену ставим внутри комнаты' };
  const side = room.sides.find((s) => s.wallId === wallId)!.side;
  const gw = computeWallGeometry(v).walls.get(wallId);
  if (!gw) return { variant: v };
  const a = v.nodes[w.startNodeId];
  const b = v.nodes[w.endNodeId];
  const u = normalize(sub(b, a));
  const nIn = side === 'max' ? perp(u) : scale(perp(u), -1);
  const face = side === 'max' ? gw.maxFace : gw.minFace;
  // линия новой грани
  const p = add(face[0], scale(nIn, distance));
  // пересечения прямой с опорным контуром комнаты — от стены до стены
  const P = room.refPolygon;
  const far = 1e7;
  const s0 = add(p, scale(u, -far));
  const s1 = add(p, scale(u, far));
  const hits: number[] = [];
  for (let i = 0; i < P.length; i++) {
    const h = segmentIntersection(s0, s1, P[i], P[(i + 1) % P.length]);
    if (h) hits.push(dot(sub(h.point, p), u));
  }
  const mid = dot(sub({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, p), u);
  const before = hits.filter((t) => t <= mid).sort((x, y) => y - x)[0];
  const after = hits.filter((t) => t >= mid).sort((x, y) => x - y)[0];
  if (before === undefined || after === undefined) return { variant: v, error: 'Стена на таком расстоянии выходит за комнату' };
  // опорная линия — грань новой стены со стороны исходной; толщина уходит дальше в комнату
  const q0 = add(p, scale(u, before));
  const q1 = add(p, scale(u, after));
  const dir = normalize(sub(q1, q0));
  const alignment = dot(perp(dir), nIn) > 0 ? 'left' : 'right';
  return { variant: addPolyline(v, [{ point: q0 }, { point: q1 }], false, { ...props, alignment }) };
}

/**
 * «Разделить комнату» (ТЗ v2 §3): перегородка поперёк стены `wallId` через точку на её грани — от этой грани до противоположной
 * стороны комнаты. `offset` — расстояние вдоль грани от её начала (иначе — проекция `at`). Сторона комнаты — где `at`.
 * Ось перегородки проходит через точку (alignment 'center'); комнаты делятся при записи (relabelAfterEdit).
 */
export function splitRoomAcross(v: Variant, wallId: Id, at: Point, props: WallProps, offset?: number): EditResult & { from?: Point; to?: Point; along?: number; length?: number } {
  const w = v.walls[wallId];
  if (!w) return { variant: v };
  const a = v.nodes[w.startNodeId];
  const b = v.nodes[w.endNodeId];
  const u = normalize(sub(b, a));
  // сторона — где курсор; если там комнаты нет (курсор на теле наружной стены) — другая
  const near: 'min' | 'max' = dot(sub(at, a), perp(u)) > 0 ? 'max' : 'min';
  const rooms = getDerived(v).rooms;
  const roomOn = (side: 'min' | 'max') => rooms.find((r) => r.sides.some((s) => s.wallId === wallId && s.side === side));
  const roomSide: 'min' | 'max' = roomOn(near) ? near : near === 'max' ? 'min' : 'max';
  const room = roomOn(roomSide);
  if (!room) return { variant: v, error: 'У стены нет комнаты' };
  const gw = computeWallGeometry(v).walls.get(wallId);
  if (!gw) return { variant: v };
  const nIn = roomSide === 'max' ? perp(u) : scale(perp(u), -1);
  const face = roomSide === 'max' ? gw.maxFace : gw.minFace;
  const flen = dot(sub(face[1], face[0]), u);
  const along = offset ?? dot(sub(at, face[0]), u);
  const half = props.thickness / 2;
  if (along < half || along > flen - half) return { variant: v, error: 'Перегородка выходит за стену комнаты', along, length: flen };
  const p = add(face[0], scale(u, along));
  const P = room.refPolygon;
  const s0 = add(p, scale(nIn, -1000));
  const s1 = add(p, scale(nIn, 1e7));
  const hits: number[] = [];
  for (let i = 0; i < P.length; i++) {
    const h = segmentIntersection(s0, s1, P[i], P[(i + 1) % P.length]);
    if (h) hits.push(dot(sub(h.point, p), nIn));
  }
  const start = hits.filter((t) => t <= 1).sort((x, y) => y - x)[0];
  const end = hits.filter((t) => t > 1).sort((x, y) => x - y)[0];
  if (start === undefined || end === undefined) return { variant: v, error: 'Не найдена противоположная сторона комнаты', along, length: flen };
  const q0 = add(p, scale(nIn, start));
  const q1 = add(p, scale(nIn, end));
  return { variant: addPolyline(v, [{ point: q0 }, { point: q1 }], false, { ...props, alignment: 'center' }), from: q0, to: q1, along, length: flen };
}

/** Где на плане стоят значки закреплений стены (на четверти длины, со стороны толщины). */
export function wallMarkPoint(v: Variant, w: Wall, off: number): Point {
  const a = v.nodes[w.startNodeId];
  const b = v.nodes[w.endNodeId];
  // на четверти длины: посередине стоит подпись длины
  const m = { x: a.x + (b.x - a.x) * 0.25, y: a.y + (b.y - a.y) * 0.25 };
  const n = perp(normalize(sub(b, a)));
  // со стороны толщины (снаружи комнаты): у 'right' толщина в минус нормали
  return add(m, scale(n, w.alignment === 'right' ? -off : off));
}

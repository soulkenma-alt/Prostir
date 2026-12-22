// Чистые операции над вариантом планировки: принимают Variant, возвращают новый Variant.
import { openingTotalWidth } from './items';
import { JOINT_MIN, jointAt } from '../geometry/walls/wallJoint';
import { findRooms, roomAt, wallRoomSides, type WallSide } from '../geometry/walls/rooms';
import type { Diagnostic } from '../geometry/walls/diagnostics';
import { computeWallGeometry, wallOffsets } from '../geometry/walls/joints';
import { centroid, interiorPoint, pointInPolygon } from '../geometry/polygon';
import { pinnedNodes, solveMoves } from '../geometry/walls/constraints';
import { wallShiftMoves } from '../geometry/walls/corners';
import { lineIntersection, projectOnSegment, segmentIntersection } from '../geometry/segment';
import { add, cross, dist, dot, len, normalize, perp, scale, sub } from '../geometry/vec';
import { partnersOf, wallPairs } from '../geometry/walls/pairs';
import { faceTees, teeFaceLines } from '../geometry/walls/tees';
import { uid } from './factory';
import { rehostPoints } from './eng';
import type { Id, Opening, Point, RoomLabel, Variant, Wall, WallAlignment, WallKind, WallNode } from './types';
import { isSolidWall } from './wallKind';

/** Точки ближе этого расстояния считаются совпадающими, мм. */
export const MERGE_EPS = 1;
/** Новые концы стен ближе этого к узлу или стене — соединяются с ними (микрозазор не остаётся), мм. */
export const HEAL_EPS = 5;

export interface WallProps {
  thickness: number;
  kind: WallKind;
  alignment: WallAlignment;
  height: number;
  /** Граница зоны (у 'virtual'). */
  zone?: boolean;
}

export interface PointRef {
  point: Point;
  nodeId?: Id;
}

interface Draft {
  nodes: Record<Id, WallNode>;
  walls: Record<Id, Wall>;
  roomLabels: Record<Id, RoomLabel>;
}

const draft = (v: Variant): Draft => ({ nodes: { ...v.nodes }, walls: { ...v.walls }, roomLabels: { ...v.roomLabels } });
const commit = (v: Variant, d: Draft): Variant => {
  const next: Variant = { ...v, nodes: d.nodes, walls: d.walls, roomLabels: d.roomLabels };
  return { ...next, openings: rehostOpenings(v, next), points: rehostPoints(v, next) };
};

/** Центр проёма в мировых координатах (по опорной линии стены). */
export function openingCenter(v: Variant, o: Opening): Point | null {
  const w = v.walls[o.wallId];
  if (!w) return null;
  const a = v.nodes[w.startNodeId];
  const b = v.nodes[w.endNodeId];
  if (!a || !b) return null;
  return add(a, scale(normalize(sub(b, a)), o.offset));
}

/**
 * После правки стен проёмы должны остаться на своих местах:
 * если стену разделили, слили или переподключили — проём переезжает
 * на стену, проходящую через его прежнее положение.
 */
export function rehostOpenings(before: Variant, after: Variant): Record<Id, Opening> {
  const list = Object.values(before.openings ?? {});
  if (list.length === 0) return after.openings ?? {};
  const out: Record<Id, Opening> = {};
  for (const o of Object.values(after.openings ?? {})) {
    const wb = before.walls[o.wallId];
    const wa = after.walls[o.wallId];
    // стена та же и те же узлы — проём едет вместе со стеной
    if (wb && wa && wa.startNodeId === wb.startNodeId && wa.endNodeId === wb.endNodeId) {
      out[o.id] = o;
      continue;
    }
    const p = wb ? openingCenter(before, o) : null;
    if (!p || !wb) continue;
    const dirB = normalize(sub(before.nodes[wb.endNodeId], before.nodes[wb.startNodeId]));
    let best: { wallId: Id; offset: number; d: number } | null = null;
    for (const w of Object.values(after.walls)) {
      const a = after.nodes[w.startNodeId];
      const b = after.nodes[w.endNodeId];
      if (!a || !b) continue;
      const dir = normalize(sub(b, a));
      if (Math.abs(cross(dir, dirB)) > 0.01) continue;
      const pr = projectOnSegment(p, a, b);
      const tol = Math.max(w.thickness, 1);
      if (pr.dist > tol) continue;
      // при равенстве предпочитаем ту же стену
      const d = pr.dist - (w.id === o.wallId ? 0.5 : 0);
      if (!best || d < best.d) best = { wallId: w.id, offset: pr.t * dist(a, b), d };
    }
    if (best) out[o.id] = { ...o, wallId: best.wallId, offset: best.offset };
  }
  return out;
}

function addNode(d: Draft, p: Point): Id {
  const id = uid();
  d.nodes[id] = { id, x: p.x, y: p.y };
  return id;
}

function nodeAt(d: Draft, p: Point, eps: number): Id | null {
  let best: Id | null = null;
  let bestD = eps;
  for (const n of Object.values(d.nodes)) {
    const dd = dist(n, p);
    if (dd <= bestD) {
      bestD = dd;
      best = n.id;
    }
  }
  return best;
}

function wallsOf(d: Draft, nodeId: Id): Wall[] {
  return Object.values(d.walls).filter((w) => w.startNodeId === nodeId || w.endNodeId === nodeId);
}

function wallBetween(d: Draft, a: Id, b: Id): Wall | null {
  for (const w of Object.values(d.walls)) {
    if ((w.startNodeId === a && w.endNodeId === b) || (w.startNodeId === b && w.endNodeId === a)) return w;
  }
  return null;
}

const otherEnd = (w: Wall, nodeId: Id): Id => (w.startNodeId === nodeId ? w.endNodeId : w.startNodeId);

/** Делит стену узлом nodeId: первая часть сохраняет id стены. */
function splitWallAtNode(d: Draft, wallId: Id, nodeId: Id): void {
  const w = d.walls[wallId];
  const newId = uid();
  d.walls[wallId] = { ...w, endNodeId: nodeId };
  d.walls[newId] = { ...w, id: newId, startNodeId: nodeId, endNodeId: w.endNodeId };
}

function splitWallAtPoint(d: Draft, wallId: Id, p: Point): Id {
  const w = d.walls[wallId];
  const a = d.nodes[w.startNodeId];
  const b = d.nodes[w.endNodeId];
  const pr = projectOnSegment(p, a, b);
  if (dist(pr.point, a) <= MERGE_EPS) return a.id;
  if (dist(pr.point, b) <= MERGE_EPS) return b.id;
  const nid = addNode(d, pr.point);
  splitWallAtNode(d, wallId, nid);
  return nid;
}

/** Узел для точки: существующий, на стене (с разделением) или новый. Зазор до HEAL_EPS «залечивается». */
function resolve(d: Draft, ref: PointRef): Id {
  if (ref.nodeId && d.nodes[ref.nodeId]) return ref.nodeId;
  const near = nodeAt(d, ref.point, HEAL_EPS);
  if (near) return near;
  let best: { wallId: Id; d: number } | null = null;
  for (const w of Object.values(d.walls)) {
    const a = d.nodes[w.startNodeId];
    const b = d.nodes[w.endNodeId];
    const pd = projectOnSegment(ref.point, a, b).dist;
    if (pd <= HEAL_EPS && (!best || pd < best.d)) best = { wallId: w.id, d: pd };
  }
  if (best) return splitWallAtPoint(d, best.wallId, ref.point);
  return addNode(d, ref.point);
}

/** Переносит все стены с узла from на узел to, удаляет from. */
function mergeNode(d: Draft, from: Id, to: Id): void {
  for (const w of Object.values(d.walls)) {
    if (w.startNodeId === from || w.endNodeId === from) {
      d.walls[w.id] = {
        ...w,
        startNodeId: w.startNodeId === from ? to : w.startNodeId,
        endNodeId: w.endNodeId === from ? to : w.endNodeId,
      };
    }
  }
  delete d.nodes[from];
}

/** Удаляет вырожденные стены и дубликаты (оставляет более раннюю). */
function cleanup(d: Draft): void {
  const seen = new Set<string>();
  for (const w of Object.values(d.walls)) {
    const a = d.nodes[w.startNodeId];
    const b = d.nodes[w.endNodeId];
    if (!a || !b || w.startNodeId === w.endNodeId || dist(a, b) < MERGE_EPS) {
      delete d.walls[w.id];
      continue;
    }
    const key = w.startNodeId < w.endNodeId ? `${w.startNodeId}|${w.endNodeId}` : `${w.endNodeId}|${w.startNodeId}`;
    if (seen.has(key)) delete d.walls[w.id];
    else seen.add(key);
  }
  const used = new Set<Id>();
  for (const w of Object.values(d.walls)) {
    used.add(w.startNodeId);
    used.add(w.endNodeId);
  }
  for (const id of Object.keys(d.nodes)) if (!used.has(id)) delete d.nodes[id];
}

/**
 * Приводит граф стен к планарному виду: сливает близкие узлы,
 * делит стены узлами, лежащими на них, и в точках пересечения.
 */
function planarize(d: Draft): void {
  for (let guard = 0; guard < 5000; guard++) {
    if (!planarizeStep(d)) break;
  }
  cleanup(d);
}

function planarizeStep(d: Draft): boolean {
  const nodes = Object.values(d.nodes);
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      if (dist(nodes[i], nodes[j]) <= MERGE_EPS) {
        mergeNode(d, nodes[j].id, nodes[i].id);
        cleanup(d);
        return true;
      }
    }
  }

  const walls = Object.values(d.walls);
  for (const w of walls) {
    const a = d.nodes[w.startNodeId];
    const b = d.nodes[w.endNodeId];
    for (const n of Object.values(d.nodes)) {
      if (n.id === a.id || n.id === b.id) continue;
      if (dist(n, a) <= MERGE_EPS || dist(n, b) <= MERGE_EPS) continue;
      if (projectOnSegment(n, a, b).dist <= MERGE_EPS) {
        splitWallAtNode(d, w.id, n.id);
        cleanup(d);
        return true;
      }
    }
  }

  for (let i = 0; i < walls.length; i++) {
    const w1 = walls[i];
    const a = d.nodes[w1.startNodeId];
    const b = d.nodes[w1.endNodeId];
    for (let j = i + 1; j < walls.length; j++) {
      const w2 = walls[j];
      if (
        w2.startNodeId === w1.startNodeId ||
        w2.startNodeId === w1.endNodeId ||
        w2.endNodeId === w1.startNodeId ||
        w2.endNodeId === w1.endNodeId
      )
        continue;
      const c = d.nodes[w2.startNodeId];
      const e = d.nodes[w2.endNodeId];
      const hit = segmentIntersection(a, b, c, e);
      if (!hit) continue;
      const p = hit.point;
      if (Math.min(dist(p, a), dist(p, b), dist(p, c), dist(p, e)) <= MERGE_EPS) continue;
      const nid = addNode(d, p);
      splitWallAtNode(d, w1.id, nid);
      splitWallAtNode(d, w2.id, nid);
      return true;
    }
  }
  return false;
}

/** Смещения граней стены в системе направления dirRef (единичный вектор). */
function offsetsAlong(d: Draft, w: Wall, dirRef: Point): [number, number] {
  const a = d.nodes[w.startNodeId];
  const b = d.nodes[w.endNodeId];
  const s = dot(normalize(sub(b, a)), dirRef) > 0 ? 1 : -1;
  const [mn, mx] = wallOffsets(w);
  return s > 0 ? [mn, mx] : [-mx, -mn];
}

/** Если в узле сходятся две одинаковые стены на одной прямой — сливает их в одну. */
function mergeCollinear(d: Draft, nodeId: Id): void {
  const ws = wallsOf(d, nodeId);
  if (ws.length !== 2) return;
  const [w1, w2] = ws;
  if (w1.kind !== w2.kind || w1.thickness !== w2.thickness || w1.height !== w2.height) return;
  if (!!w1.demolish !== !!w2.demolish || !!w1.demoCap !== !!w2.demoCap || !!w1.zone !== !!w2.zone) return;
  const o1 = otherEnd(w1, nodeId);
  const o2 = otherEnd(w2, nodeId);
  if (o1 === o2 || wallBetween(d, o1, o2)) return;
  const n = d.nodes[nodeId];
  const p1 = d.nodes[o1];
  const p2 = d.nodes[o2];
  const u1 = normalize(sub(n, p1));
  const u2 = normalize(sub(p2, n));
  if (Math.abs(cross(u1, u2)) > 1e-6 || dot(u1, u2) < 0) return;
  const f1 = offsetsAlong(d, w1, u1);
  const f2 = offsetsAlong(d, w2, u1);
  if (Math.abs(f1[0] - f2[0]) > 0.01 || Math.abs(f1[1] - f2[1]) > 0.01) return;
  d.walls[w1.id] = {
    ...w1,
    startNodeId: w1.startNodeId === nodeId ? o2 : w1.startNodeId,
    endNodeId: w1.endNodeId === nodeId ? o2 : w1.endNodeId,
  };
  delete d.walls[w2.id];
  delete d.nodes[nodeId];
}

// ───────────── Публичные операции ─────────────

/** Добавляет ломаную стен (каждая точка — узел). closed — замкнуть последнюю с первой. */
export function addPolyline(v: Variant, refs: PointRef[], closed: boolean, props: WallProps): Variant {
  if (refs.length < 2) return v;
  // последняя точка почти в первой — контур замкнут (без микрозазора в углу)
  if (!closed && refs.length >= 4 && dist(refs[0].point, refs[refs.length - 1].point) <= HEAL_EPS) {
    refs = refs.slice(0, -1);
    closed = true;
  }
  const d = draft(v);
  const ids = refs.map((r) => resolve(d, r));
  const pairs: [Id, Id][] = [];
  for (let i = 0; i + 1 < ids.length; i++) pairs.push([ids[i], ids[i + 1]]);
  if (closed && ids.length >= 3) pairs.push([ids[ids.length - 1], ids[0]]);
  for (const [a, b] of pairs) {
    if (a === b || wallBetween(d, a, b)) continue;
    const id = uid();
    d.walls[id] = { id, startNodeId: a, endNodeId: b, ...props };
  }
  planarize(d);
  return commit(v, d);
}

export function addWall(v: Variant, a: PointRef, b: PointRef, props: WallProps): Variant {
  return addPolyline(v, [a, b], false, props);
}

/** Прямоугольник по двум противоположным углам. Обход выбирается так, чтобы комната была слева. */
export function rectangleCorners(p1: Point, p2: Point): Point[] {
  const pts = [p1, { x: p2.x, y: p1.y }, p2, { x: p1.x, y: p2.y }];
  const area = (pts[1].x - pts[0].x) * (pts[2].y - pts[1].y);
  return area >= 0 ? pts : [pts[0], pts[3], pts[2], pts[1]];
}

export function deleteWalls(v: Variant, ids: Id[]): Variant {
  const d = draft(v);
  const touched = new Set<Id>();
  for (const id of ids) {
    const w = d.walls[id];
    if (!w) continue;
    touched.add(w.startNodeId);
    touched.add(w.endNodeId);
    delete d.walls[id];
  }
  for (const n of touched) {
    if (!d.nodes[n]) continue;
    if (wallsOf(d, n).length === 0) delete d.nodes[n];
    else mergeCollinear(d, n);
  }
  return commit(v, d);
}

/**
 * Удаление стен с учётом связанных пар («Удалить общую стену»). У пары удаляется только участок наложения
 * в обеих стенах (стены режутся по его краям), а разрыв между оставшимися концами закрывается короткой
 * стеной по линии реза — две комнаты становятся одной. Название остаётся у большей комнаты.
 * Стены без пары удаляются целиком, как в deleteWalls.
 */
export function deleteWallPairs(v: Variant, ids: Id[], mode: 'delete' | 'demolish' = 'delete'): Variant {
  const demolish = mode === 'demolish';
  const selected = new Set(ids);
  const pairs = wallPairs(v).filter((p) => selected.has(p.a) || selected.has(p.b));
  if (pairs.length === 0) return demolish ? markDemolish(v, ids) : deleteWalls(v, ids);
  const paired = new Set(pairs.flatMap((p) => [p.a, p.b]));
  const roomsBefore = findRooms(v, computeWallGeometry(v));

  interface Cut {
    wall: Wall;
    p0: Point;
    p1: Point;
    /** Направление стены (по возрастанию расстояния от её начала). */
    u: Point;
  }
  const cutOf = (wallId: Id, on: [number, number]): Cut => {
    const w = v.walls[wallId];
    const a = v.nodes[w.startNodeId];
    const u = normalize(sub(v.nodes[w.endNodeId], a));
    return { wall: w, p0: add(a, scale(u, on[0])), p1: add(a, scale(u, on[1])), u };
  };
  const jobs = pairs.map((p) => ({ A: cutOf(p.a, p.onA), B: cutOf(p.b, p.onB) }));

  const d = draft(v);
  // стены без пары — целиком
  for (const id of ids) if (!paired.has(id)) {
    if (demolish) d.walls[id] = { ...d.walls[id], demolish: true };
    else delete d.walls[id];
  }

  // участок стены, лежащий на отрезке p0–p1 (после разрезов), удаляется
  const onSegment = (c: Cut) => {
    for (const w of Object.values(d.walls)) {
      const a = d.nodes[w.startNodeId];
      const b = d.nodes[w.endNodeId];
      if (!a || !b) continue;
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (Math.abs(cross(normalize(sub(b, a)), c.u)) > 1e-3) continue;
      if (projectOnSegment(m, c.p0, c.p1).dist <= 0.5 && projectOnSegment(a, c.p0, c.p1).dist <= 0.5 && projectOnSegment(b, c.p0, c.p1).dist <= 0.5) {
        // демонтаж: участок остаётся на плане (штрих с крестами), но комнаты больше не делит
        if (demolish) d.walls[w.id] = { ...w, demolish: true };
        else delete d.walls[w.id];
      }
    }
  };
  // разрезать стену, на опорной линии которой лежит точка (id стены после прежних разрезов мог смениться)
  const cutAt = (c: Cut, p: Point): void => {
    for (const w of Object.values(d.walls)) {
      const a = d.nodes[w.startNodeId];
      const b = d.nodes[w.endNodeId];
      if (!a || !b || Math.abs(cross(normalize(sub(b, a)), c.u)) > 1e-3) continue;
      if (projectOnSegment(p, a, b).dist <= 0.5) {
        splitWallAtPoint(d, w.id, p);
        return;
      }
    }
  };
  for (const { A, B } of jobs) for (const c of [A, B]) {
    cutAt(c, c.p0);
    cutAt(c, c.p1);
  }
  for (const { A, B } of jobs) {
    onSegment(A);
    onSegment(B);
  }

  // мосты по линиям реза: от конца стены A до конца стены B
  const bridges: Id[] = [];
  for (const { A, B } of jobs) {
    for (const k of [0, 1] as const) {
      const pa = k === 0 ? A.p0 : A.p1;
      const pb = k === 0 ? (dot(A.u, B.u) > 0 ? B.p0 : B.p1) : dot(A.u, B.u) > 0 ? B.p1 : B.p0;
      const na = nodeAt(d, pa, 0.5);
      const nb = nodeAt(d, pb, 0.5);
      if (!na || !nb || na === nb || wallBetween(d, na, nb)) continue;
      const built = (n: Id) => wallsOf(d, n).filter((w) => !w.demolish);
      if (built(na).length === 0 || built(nb).length === 0) continue;
      const dir = normalize(sub(d.nodes[nb], d.nodes[na]));
      // стена комнаты на той же прямой (угол) — мост её продолжает, с теми же свойствами
      const along = [...built(na), ...built(nb)].find((w) => {
        const wd = normalize(sub(d.nodes[w.endNodeId], d.nodes[w.startNodeId]));
        return Math.abs(cross(wd, dir)) < 1e-3;
      });
      const id = uid();
      if (along) {
        const wd = normalize(sub(d.nodes[along.endNodeId], d.nodes[along.startNodeId]));
        const [s, e] = dot(wd, dir) > 0 ? [na, nb] : [nb, na];
        d.walls[id] = { ...along, id, startNodeId: s, endNodeId: e, ...(demolish ? { demoCap: true } : {}) };
      } else {
        // торец посреди оставшейся пары: толщина уходит в сторону оставшейся части (скрыта в её теле)
        const rest = k === 0 ? scale(A.u, -1) : A.u;
        const thickness = Math.min(A.wall.thickness, B.wall.thickness);
        d.walls[id] = {
          id,
          startNodeId: na,
          endNodeId: nb,
          kind: A.wall.kind,
          height: A.wall.height,
          thickness,
          alignment: dot(perp(dir), rest) > 0 ? 'left' : 'right',
          ...(demolish ? { demoCap: true } : {}),
        };
      }
      bridges.push(id);
    }
  }
  for (const id of demolish ? [] : bridges) {
    const w = d.walls[id];
    if (!w) continue;
    for (const n of [w.startNodeId, w.endNodeId]) if (d.nodes[n]) mergeCollinear(d, n);
  }
  cleanup(d);

  // две комнаты стали одной — название большей
  const next = commit(v, d);
  const roomsAfter = findRooms(next, computeWallGeometry(next));
  const labels = { ...next.roomLabels };
  const areaBefore = (p: Point) => roomAt(roomsBefore, p)?.area ?? 0;
  for (const room of roomsAfter) {
    const inside = Object.values(labels).filter((l) => roomAt(roomsAfter, l.anchor)?.key === room.key);
    if (inside.length < 2) continue;
    inside.sort((x, y) => areaBefore(y.anchor) - areaBefore(x.anchor));
    for (const l of inside.slice(1)) {
      // часть комнаты («входит в состав») остаётся своей меткой
      if (l.partOf) continue;
      delete labels[l.id];
    }
  }
  return { ...next, roomLabels: labels, roomOrder: (next.roomOrder ?? []).filter((id) => labels[id]) };
}

/** Пометить стены «под демонтаж» целиком. */
function markDemolish(v: Variant, ids: Id[]): Variant {
  const walls = { ...v.walls };
  for (const id of ids) if (walls[id] && walls[id].kind !== 'virtual') walls[id] = { ...walls[id], demolish: true };
  return { ...v, walls };
}

/**
 * Демонтаж: стена остаётся на плане штрихом с крестами, комнаты по обе стороны объединяются.
 * У связанной пары сносится только участок наложения — обе стены режутся по его краям.
 */
export function demolishWalls(v: Variant, ids: Id[]): Variant {
  return deleteWallPairs(v, ids.filter((id) => v.walls[id] && v.walls[id].kind !== 'virtual' && !v.walls[id].demolish), 'demolish');
}

/** Снять демонтаж: стены снова настоящие, торцы, добавленные при демонтаже, убираются. */
export function restoreWalls(v: Variant, ids: Id[]): Variant {
  const d = draft(v);
  const nodes = new Set<Id>();
  for (const id of ids) {
    const w = d.walls[id];
    if (!w?.demolish) continue;
    const { demolish: _d, ...rest } = w;
    d.walls[id] = rest;
    nodes.add(w.startNodeId).add(w.endNodeId);
  }
  for (const w of Object.values(d.walls)) if (w.demoCap && (nodes.has(w.startNodeId) || nodes.has(w.endNodeId))) delete d.walls[w.id];
  cleanup(d);
  for (const n of nodes) if (d.nodes[n]) mergeCollinear(d, n);
  return commit(v, d);
}

/** «Исправить» в диагностике: соединить свободный конец с узлом/стеной или удалить лишнюю стену-дубль. */
export function fixDiagnostic(v: Variant, d: Diagnostic): Variant {
  if (d.removeWallId) return v.walls[d.removeWallId] ? deleteWalls(v, [d.removeWallId]) : v;
  if (!d.nodeId || !d.target || !v.nodes[d.nodeId]) return v;
  return settle(moveNodes(v, { [d.nodeId]: d.target }));
}

export function deleteNode(v: Variant, nodeId: Id): Variant {
  const ids = Object.values(v.walls)
    .filter((w) => w.startNodeId === nodeId || w.endNodeId === nodeId)
    .map((w) => w.id);
  const next = deleteWalls(v, ids);
  if (!next.nodes[nodeId]) return next;
  const d = draft(next);
  delete d.nodes[nodeId];
  return commit(next, d);
}

/** Перемещение узлов без пересчёта связей — для живого предпросмотра. */
export function moveNodes(v: Variant, moves: Record<Id, Point>): Variant {
  const nodes = { ...v.nodes };
  for (const [id, p] of Object.entries(moves)) {
    if (nodes[id]) nodes[id] = { ...nodes[id], x: p.x, y: p.y };
  }
  return { ...v, nodes };
}

/** После перетаскивания: слить совпавшие узлы, разделить пересечения. */
export function settle(v: Variant): Variant {
  const d = draft(v);
  planarize(d);
  return commit(v, d);
}

export function splitWallAt(v: Variant, wallId: Id, p: Point): { variant: Variant; nodeId: Id | null } {
  if (!v.walls[wallId]) return { variant: v, nodeId: null };
  const d = draft(v);
  const nodeId = splitWallAtPoint(d, wallId, p);
  return { variant: commit(v, d), nodeId };
}

/** Какая точка стены остаётся на месте при изменении длины или угла. */
export type WallAnchor = 'start' | 'end' | 'center';

/** Новое положение концов стены при заданных длине и направлении. */
/** Результат правки с закреплениями: новый вариант или причина, почему нельзя (тогда variant — прежний). */
export interface EditResult {
  variant: Variant;
  error?: string;
}

/** «Совместить» сдвинутые стены: стена переносится поперёк (соседние стены подстраиваются, закрепления держатся). */
export function alignShiftedChecked(v: Variant, d: Diagnostic, locked: Set<Id>): EditResult {
  const id = d.shiftWallId;
  if (!id || !d.delta || !v.walls[id]) return { variant: v };
  const solved = solveMoves(v, wallShiftMoves(v, id, d.delta, locked), { locked });
  if (solved.error) return { variant: v, error: solved.error };
  return { variant: settle(moveNodes(v, solved.moves)) };
}

function placeWall(v: Variant, w: Wall, dir: Point, length: number, anchor: WallAnchor, locked?: Set<Id>, release?: Set<Id>, releaseLength = false): EditResult {
  const a = v.nodes[w.startNodeId];
  const b = v.nodes[w.endNodeId];
  let pa: Point;
  let pb: Point;
  if (anchor === 'start') {
    pa = a;
    pb = add(a, scale(dir, length));
  } else if (anchor === 'end') {
    pb = b;
    pa = sub(b, scale(dir, length));
  } else {
    const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    pa = sub(c, scale(dir, length / 2));
    pb = add(c, scale(dir, length / 2));
  }
  const moves: Record<Id, Point> = {};
  const fixed = new Set<Id>();
  if (anchor !== 'start') moves[w.startNodeId] = pa;
  else fixed.add(w.startNodeId);
  if (anchor !== 'end') moves[w.endNodeId] = pb;
  else fixed.add(w.endNodeId);
  // закреплённые углы, длины, параллельность держатся: соседние стены подстраиваются
  if (!locked) return { variant: settle(moveNodes(v, moves)) };
  const r = solveMoves(v, moves, { locked, fixed, release, releaseLength: releaseLength ? new Set([w.id]) : undefined });
  if (r.error) return { variant: v, error: r.error };
  return { variant: settle(moveNodes(v, r.moves)) };
}

/** Новая длина стены; anchor — какая точка остаётся на месте. */
export function setWallLength(v: Variant, wallId: Id, length: number, anchor: WallAnchor = 'start', locked?: Set<Id>): Variant {
  return setWallLengthChecked(v, wallId, length, anchor, locked).variant;
}

export function setWallLengthChecked(v: Variant, wallId: Id, length: number, anchor: WallAnchor = 'start', locked?: Set<Id>): EditResult {
  const w = v.walls[wallId];
  if (!w || !(length > MERGE_EPS)) return { variant: v };
  const dir = normalize(sub(v.nodes[w.endNodeId], v.nodes[w.startNodeId]));
  if (len(dir) === 0) return { variant: v };
  if (w.lockLength && Math.abs(length - dist(v.nodes[w.startNodeId], v.nodes[w.endNodeId])) > 0.01) {
    return { variant: v, error: 'Нельзя: длина этой стены закреплена (🔒 в панели)' };
  }
  // часть разделённой стены: сдвигается место разделения, вся стена и углы комнаты стоят (22.12.2026)
  const js = jointAt(v, w.startNodeId);
  const je = jointAt(v, w.endNodeId);
  const j = js && je ? (anchor === 'start' ? je : anchor === 'end' ? js : null) : (js ?? je);
  if (j) {
    if (length > j.length - JOINT_MIN) return { variant: v, error: `Нельзя: обе части вместе ${Math.round(j.length)} мм, эта должна быть короче. Всю стену меняет поле «Длина внутренняя — вся стена»` };
    return slideJoint(v, j.nodeId, j.walls[0].id === w.id ? length : j.length - length);
  }
  // конец на грани другой стены скользит по ней (стоит другой конец, даже если «точка на месте» — этот)
  const faces = teeFaceLines(v);
  const teeAt = faces.has(w.endNodeId) ? 'start' : faces.has(w.startNodeId) ? 'end' : null;
  if (teeAt && !(faces.has(w.endNodeId) && faces.has(w.startNodeId))) {
    const slid = slideOnFace(v, w, length, teeAt, locked);
    if (slid) return slid;
  }
  return placeWall(v, w, dir, length, anchor, locked);
}

/**
 * Сдвинуть место разделения стены на расстояние s от её начала (`jointAt().a`): меняются только длины частей;
 * проёмы и точки остаются на своих местах — кто оказался за местом разделения, переходит на другую часть.
 */
export function slideJoint(v: Variant, nodeId: Id, s0: number): EditResult {
  const j = jointAt(v, nodeId);
  if (!j) return { variant: v, error: 'Нельзя: здесь не место разделения прямой стены' };
  const s = Math.min(j.length - JOINT_MIN, Math.max(JOINT_MIN, s0));
  if (Math.abs(s - j.s) < 1e-6) return { variant: v };
  if (j.walls.some((w) => w.lockLength)) return { variant: v, error: 'Нельзя: длина одной из частей стены закреплена (🔒 в панели)' };
  const at = add(j.a, scale(j.u, s));
  const ids = new Set(j.walls.map((w) => w.id));
  const along = (p: Point) => dot(sub(p, j.a), j.u);
  const next = moveNodes(v, { [nodeId]: at });
  /** Место на стене (от a) → часть и смещение от её начала. */
  const hostAt = (k: number): { w: Wall; offset: number } => {
    const w = j.walls[k <= s ? 0 : 1];
    const from = next.nodes[w.startNodeId];
    return { w, offset: Math.abs(k - along(from)) };
  };
  const openings = { ...next.openings };
  for (const o of Object.values(v.openings)) {
    const c = ids.has(o.wallId) ? openingCenter(v, o) : null;
    if (!c) continue;
    const k = along(c);
    const half = openingTotalWidth(o) / 2;
    if (s > k - half + 0.5 && s < k + half - 0.5) return { variant: v, error: 'Нельзя: здесь проём — место разделения не может быть внутри него' };
    const h = hostAt(k);
    const turned = dirSign(v, o.wallId, j.u) !== dirSign(next, h.w.id, j.u);
    // створки окна заданы по направлению стены — на часть, нарисованную в обратную сторону, само не переносим
    if (turned && o.glazing) return { variant: v, error: 'Нельзя: окно оказалось бы на другой части стены — сначала передвиньте окно' };
    openings[o.id] = { ...o, wallId: h.w.id, offset: h.offset, ...(turned ? turnedOpening(o) : {}) };
  }
  const points = { ...next.points };
  for (const p of Object.values(v.points ?? {})) {
    if (!p.host || !ids.has(p.host.wallId) || p.host.reveal) continue;
    const w = v.walls[p.host.wallId];
    const k = along(v.nodes[w.startNodeId]) + dirSign(v, w.id, j.u) * p.host.offset;
    const h = hostAt(k);
    const same = dirSign(v, w.id, j.u) === dirSign(next, h.w.id, j.u);
    points[p.id] = { ...p, host: { ...p.host, wallId: h.w.id, offset: h.offset, side: same ? p.host.side : p.host.side === 'max' ? 'min' : 'max' } };
  }
  return { variant: { ...next, openings, points } };
}

const dirSign = (v: Variant, wallId: Id, u: Point): 1 | -1 => {
  const w = v.walls[wallId];
  return dot(sub(v.nodes[w.endNodeId], v.nodes[w.startNodeId]), u) >= 0 ? 1 : -1;
};

/** Проём перешёл на часть, нарисованную в обратную сторону: петли, стороны и ниша — те же на плане. */
function turnedOpening(o: Opening): Partial<Opening> {
  const side = (x: 'min' | 'max') => (x === 'max' ? 'min' : 'max');
  const end = (x: 'start' | 'end') => (x === 'start' ? 'end' : 'start');
  return {
    hinge: end(o.hinge),
    swing: side(o.swing),
    ...(o.dimSide ? { dimSide: side(o.dimSide) } : {}),
    ...(o.cut?.kind === 'recess' ? { cut: { ...o.cut, side: side(o.cut.side) } } : {}),
    ...(o.second ? { second: { ...o.second, hinge: end(o.second.hinge) } } : {}),
    ...(o.trim?.revealSide ? { trim: { ...o.trim, revealSide: side(o.trim.revealSide) } } : {}),
    ...(o.balconyDoor ? { balconyDoor: { ...o.balconyDoor, side: end(o.balconyDoor.side) } } : {}),
  };
}

/**
 * Длина стены, конец которой стоит на грани другой стены (стык по грани): конец скользит по этой грани,
 * опорный конец на месте — стена укорачивается / удлиняется и чуть поворачивается. null — конец не на грани.
 */
function slideOnFace(v: Variant, w: Wall, length: number, anchor: 'start' | 'end', locked?: Set<Id>): EditResult | null {
  const fixedId = anchor === 'start' ? w.startNodeId : w.endNodeId;
  const movingId = anchor === 'start' ? w.endNodeId : w.startNodeId;
  const face = teeFaceLines(v).get(movingId);
  if (!face) return null;
  const C = v.nodes[fixedId];
  const cur = v.nodes[movingId];
  const u = normalize(face.u);
  const d = sub(face.p, C);
  const b = dot(u, d);
  const disc = b * b - (dot(d, d) - length * length);
  if (disc < 0) return { variant: v, error: 'Нельзя: стена такой длины не достаёт до грани, на которой стоит её конец' };
  const cands = [-b - Math.sqrt(disc), -b + Math.sqrt(disc)].map((t) => add(face.p, scale(u, t)));
  const p = dist(cands[0], cur) <= dist(cands[1], cur) ? cands[0] : cands[1];
  if (!locked) return { variant: settle(moveNodes(v, { [movingId]: p })) };
  const r = solveMoves(v, { [movingId]: p }, { locked, fixed: new Set([fixedId]), release: new Set([fixedId]) });
  if (r.error) return { variant: v, error: r.error };
  return { variant: settle(moveNodes(v, r.moves)) };
}

/**
 * Угол стены A→B в градусах, как видит пользователь: 0° — вправо, 90° — вверх
 * (экранная ось Y направлена вниз).
 */
export function wallAngleDeg(v: Variant, wallId: Id): number {
  const w = v.walls[wallId];
  const d = sub(v.nodes[w.endNodeId], v.nodes[w.startNodeId]);
  const deg = (-Math.atan2(d.y, d.x) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

/** Повернуть стену до заданного угла вокруг опорной точки. */
export function setWallAngle(v: Variant, wallId: Id, angleDeg: number, anchor: WallAnchor = 'start', locked?: Set<Id>): Variant {
  return setWallAngleChecked(v, wallId, angleDeg, anchor, locked).variant;
}

/**
 * Поворот стены вокруг опорной точки. Длина незакреплённой стены меняется: её конец скользит по линии следующей стены
 * (та стоит, меняется и её длина), остальная квартира на месте. Закреплённая длина (🔒) — конец идёт по дуге, следующая стена
 * переезжает параллельно, её конец скользит по следующей за ней (и так дальше по цепочке).
 */
export function setWallAngleChecked(v: Variant, wallId: Id, angleDeg: number, anchor: WallAnchor = 'start', locked?: Set<Id>): EditResult {
  const w = v.walls[wallId];
  if (!w || !Number.isFinite(angleDeg)) return { variant: v };
  const rad = (-angleDeg * Math.PI) / 180;
  const dir = { x: Math.cos(rad), y: Math.sin(rad) };
  if (Math.abs(dir.x) < 1e-12) dir.x = 0;
  if (Math.abs(dir.y) < 1e-12) dir.y = 0;
  return turnAttached(v, w, dir, anchor, locked) ?? turnWall(v, w, dir, anchor, locked);
}

/**
 * Поворот стены, стоящей концом на грани другой стены (присоединённой): концы скользят по своим линиям —
 * конец на грани по этой грани, конец-примыкание к прямой стене (Т) по этой прямой. Длина 🔒 держится:
 * тогда скользят оба конца. null — стена не присоединённая (обычный поворот).
 */
function turnAttached(v: Variant, w: Wall, dir: Point, anchor: WallAnchor, locked?: Set<Id>): EditResult | null {
  const faces = teeFaceLines(v);
  if (!faces.has(w.startNodeId) && !faces.has(w.endNodeId)) return null;
  const lineOf = (id: Id): { p: Point; u: Point } | null => {
    const f = faces.get(id);
    if (f) return { p: v.nodes[id], u: normalize(f.u) };
    const others = solidAt(v, id, new Set([w.id]));
    if (others.length !== 2) return null;
    const d0 = normalize(sub(v.nodes[farOf(others[0], id)], v.nodes[id]));
    const d1 = normalize(sub(v.nodes[farOf(others[1], id)], v.nodes[id]));
    return Math.abs(cross(d0, d1)) < 2e-3 && dot(d0, d1) < 0 ? { p: v.nodes[id], u: d0 } : null;
  };
  const S = w.startNodeId;
  const E = w.endNodeId;
  const lS = lineOf(S);
  const lE = lineOf(E);
  const s0 = v.nodes[S];
  const e0 = v.nodes[E];
  const L = dist(s0, e0);
  const keepStart = anchor !== 'end';
  const moves: Record<Id, Point> = {};
  if (!w.lockLength) {
    // опорный конец на месте, другой — пересечение новой прямой стены с его линией
    const [P, Q, lQ] = keepStart ? [s0, E, lE] : [e0, S, lS];
    if (!lQ) return null;
    const hit = lineIntersection(P, dir, lQ.p, lQ.u);
    if (!hit) return { variant: v, error: 'Нельзя: стена станет параллельна стене, на которой стоит её конец' };
    if (dot(sub(hit, P), keepStart ? dir : scale(dir, -1)) < MERGE_EPS) return { variant: v, error: 'Нельзя: при таком угле стена не достаёт до стены, к которой примыкает' };
    moves[Q] = hit;
  } else {
    // 🔒 длина: E − S = L·dir; опорный конец на месте, если другой при этом на своей линии; иначе скользят оба
    const P = keepStart ? s0 : e0;
    const lQ = keepStart ? lE : lS;
    const Q = keepStart ? E : S;
    const q = add(P, scale(dir, keepStart ? L : -L));
    if (lQ && Math.abs(cross(sub(q, lQ.p), lQ.u)) < 0.5) moves[Q] = q;
    else {
      if (!lS || !lE) return { variant: v, error: 'Нельзя: длина стены закреплена, а её конец стоит на другой стене — откройте длину или поверните другую стену' };
      // s0 + a·uS + L·dir = e0 + b·uE → a·uS − b·uE = e0 − s0 − L·dir
      const rhs = sub(sub(e0, s0), scale(dir, L));
      const det = lS.u.x * -lE.u.y - -lE.u.x * lS.u.y;
      if (Math.abs(det) < 1e-9) return { variant: v, error: 'Нельзя: стены, на которых стоят концы, параллельны' };
      const a = (rhs.x * -lE.u.y - -lE.u.x * rhs.y) / det;
      const sNew = add(s0, scale(lS.u, a));
      moves[S] = sNew;
      moves[E] = add(sNew, scale(dir, L));
    }
  }
  const fixedEnd = Object.keys(moves).length === 1 ? (keepStart ? S : E) : undefined;
  let out = moves;
  if (locked) {
    const r = solveMoves(v, moves, { locked, fixed: fixedEnd ? new Set([fixedEnd]) : undefined, release: new Set([S, E].filter((id) => v.nodes[id]?.lock !== 'on')) });
    if (r.error) return { variant: v, error: r.error };
    out = r.moves;
  }
  const next = settle(moveNodes(v, out));
  if (findRooms(next, computeWallGeometry(next)).length !== findRooms(v, computeWallGeometry(v)).length) {
    return { variant: v, error: 'Нельзя: при таком угле стена задевает другие стены' };
  }
  return { variant: next };
}

const TURN_DEPTH = 8;

/** Стены узла (настоящие), кроме перечисленных. */
const solidAt = (v: Variant, nodeId: Id, skip: Set<Id>) =>
  Object.values(v.walls).filter((x) => isSolidWall(x) && !skip.has(x.id) && (x.startNodeId === nodeId || x.endNodeId === nodeId));
const farOf = (w: Wall, nodeId: Id) => (w.startNodeId === nodeId ? w.endNodeId : w.startNodeId);

/** Прямая из узла from по направлению e: стена и её продолжения на той же прямой (узлы примыканий по пути). */
function lineFrom(v: Variant, from: Id, first: Wall, e: Point): { walls: Wall[]; nodes: Id[] } {
  const walls = [first];
  const nodes = [farOf(first, from)];
  const used = new Set([first.id]);
  for (let k = 0; k < 50; k++) {
    const n = nodes[nodes.length - 1];
    const next = solidAt(v, n, used).find((x) => {
      const u = normalize(sub(v.nodes[farOf(x, n)], v.nodes[n]));
      return Math.abs(cross(u, e)) < 1e-6 && dot(u, e) > 0;
    });
    if (!next) break;
    walls.push(next);
    used.add(next.id);
    nodes.push(farOf(next, n));
  }
  return { walls, nodes };
}

interface TurnPlan {
  moves: Record<Id, Point>;
  fixed: Set<Id>;
  release: Set<Id>;
  error?: string;
}

/**
 * Разместить прямую: её узлы (по порядку от origin) встают на прямую origin + t·e; промежуточные — на прежнем расстоянии
 * от начала, дальний — по правилу «длина свободна → скользит по следующей стене; закреплена → дуга, следующая стена переезжает».
 */
function placeLine(v: Variant, plan: TurnPlan, startNode: Id, origin: Point, first: Wall, e: Point, base: Point, depth: number, stopAt: Set<Id>): void {
  if (depth > TURN_DEPTH) {
    plan.error = 'Нельзя: слишком длинная цепочка стен с закреплёнными длинами';
    return;
  }
  const { walls, nodes } = lineFrom(v, startNode, first, normalize(sub(v.nodes[farOf(first, startNode)], v.nodes[startNode])));
  const locked = walls.some((x) => x.lockLength);
  for (const n of nodes.slice(0, -1)) plan.moves[n] = add(origin, scale(e, dist(base, v.nodes[n])));
  const far = nodes[nodes.length - 1];
  if (stopAt.has(far)) {
    plan.error = 'Нельзя: стены замыкаются по кругу — задайте угол у другой стены';
    return;
  }
  const L = dist(base, v.nodes[far]);
  const skip = new Set(walls.map((x) => x.id));
  const others = solidAt(v, far, skip);
  // свободный конец — по дуге; конец на грани другой стены (стык по грани) — скользит по этой грани
  if (others.length === 0) {
    const tee = locked ? undefined : faceTees(v).find((t) => t.nodeId === far);
    const hw = tee && v.walls[tee.wallId];
    if (hw) {
      const x = lineIntersection(origin, e, v.nodes[far], sub(v.nodes[hw.endNodeId], v.nodes[hw.startNodeId]));
      if (x && dot(sub(x, origin), e) > 1) {
        plan.moves[far] = x;
        return;
      }
    }
    plan.moves[far] = add(origin, scale(e, L));
    return;
  }
  // следующая прямая: одна стена или две на одной прямой (конец упирается в стену)
  let nextLine: { p: Point; u: Point; wall?: Wall } | null = null;
  const dirs = others.map((c) => normalize(sub(v.nodes[farOf(c, far)], v.nodes[far])));
  if (others.length === 1) {
    nextLine = { p: v.nodes[far], u: dirs[0], wall: others[0] };
  } else {
    // в узле несколько стен: конец скользит по прямой, в которую упирается (две стены на одной прямой),
    // иначе — по самой поперечной к поворачиваемой стене; остальные стены узла тянутся за ним
    for (let i = 0; i < dirs.length && !nextLine; i++)
      for (let j = i + 1; j < dirs.length; j++)
        if (Math.abs(cross(dirs[i], dirs[j])) < 1e-6 && dot(dirs[i], dirs[j]) < 0) {
          nextLine = { p: v.nodes[far], u: dirs[i] };
          break;
        }
    if (!nextLine) {
      let k = 0;
      for (let i = 1; i < dirs.length; i++) if (Math.abs(cross(dirs[i], e)) > Math.abs(cross(dirs[k], e))) k = i;
      if (Math.abs(cross(dirs[k], e)) > 0.05) nextLine = { p: v.nodes[far], u: dirs[k], wall: others[k] };
    }
  }
  if (!nextLine) {
    plan.error = 'Нельзя: в конце стены сходятся несколько стен — задайте угол у другой стены';
    return;
  }
  // угол в дальнем узле меняется намеренно (если не закреплён вручную)
  if (v.nodes[far].lock !== 'on') plan.release.add(far);
  if (!locked) {
    const hit = lineIntersection(origin, e, nextLine.p, nextLine.u);
    const t = hit ? dot(sub(hit, origin), e) : -1;
    if (!hit || t < 1) {
      plan.error = 'Нельзя: стена при таком угле не доходит до соседней';
      return;
    }
    if (nextLine.wall) {
      // соседняя не должна вывернуться через свой дальний конец
      const g = v.nodes[farOf(nextLine.wall, far)];
      if (dot(sub(g, hit), nextLine.u) < 1) {
        plan.error = 'Нельзя: соседняя стена стала бы нулевой длины';
        return;
      }
      plan.fixed.add(farOf(nextLine.wall, far));
    }
    plan.moves[far] = hit;
    return;
  }
  // длина закреплена: конец по дуге, следующая стена переезжает параллельно
  const p = add(origin, scale(e, L));
  plan.moves[far] = p;
  if (!nextLine.wall) {
    plan.error = 'Нельзя: длина стены закреплена, а её конец упирается в стену';
    return;
  }
  stopAt.add(far);
  placeLine(v, plan, far, p, nextLine.wall, nextLine.u, v.nodes[far], depth + 1, stopAt);
}

function turnWall(v: Variant, w: Wall, dir: Point, anchor: WallAnchor, locked?: Set<Id>): EditResult {
  const a = v.nodes[w.startNodeId];
  const b = v.nodes[w.endNodeId];
  const plan: TurnPlan = { moves: {}, fixed: new Set(), release: new Set() };
  const stop = new Set<Id>();
  if (anchor === 'center') {
    const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    // обе половины: от центра к каждому концу
    for (const [node, sign] of [[w.endNodeId, 1], [w.startNodeId, -1]] as const) {
      const from = node === w.endNodeId ? w.startNodeId : w.endNodeId;
      stop.add(from);
      placeLine(v, plan, from, c, w, scale(dir, sign), c, 0, new Set([from]));
      if (plan.error) return { variant: v, error: plan.error };
    }
  } else {
    const pivot = anchor === 'start' ? w.startNodeId : w.endNodeId;
    const P = v.nodes[pivot];
    const e = anchor === 'start' ? dir : scale(dir, -1);
    plan.fixed.add(pivot);
    if (v.nodes[pivot].lock !== 'on') plan.release.add(pivot);
    stop.add(pivot);
    placeLine(v, plan, pivot, P, w, e, P, 0, stop);
    if (plan.error) {
      const fit = turnInRoom(v, w.id, dir, pivot, locked);
      return fit.error ? { variant: v, error: plan.error } : fit;
    }
  }
  // общая стена двух комнат: стена соседа поворачивается вместе (как при переносе), её концы скользят по своим соседним
  const u0 = normalize(sub(b, a));
  const theta = Math.atan2(cross(u0, dir), dot(u0, dir));
  const P = anchor === 'start' ? a : anchor === 'end' ? b : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const R = (p: Point): Point => {
    const d = sub(p, P);
    return { x: P.x + d.x * Math.cos(theta) - d.y * Math.sin(theta), y: P.y + d.x * Math.sin(theta) + d.y * Math.cos(theta) };
  };
  for (const pid of partnersOf(v, w.id)) {
    const pw = v.walls[pid];
    if (!pw || Math.abs(theta) < 1e-12) continue;
    // поворачиваем вместе, только если стены общие по всей длине (с точностью до толщины в углах)
    const Lw = dist(a, b);
    const tol = Math.max(w.thickness, pw.thickness) * 1.5 + 1;
    const along = (p: Point) => dot(sub(p, a), u0);
    const t0 = along(v.nodes[pw.startNodeId]);
    const t1 = along(v.nodes[pw.endNodeId]);
    if (Math.min(t0, t1) < -tol || Math.max(t0, t1) > Lw + tol || Math.min(t0, t1) > tol || Math.max(t0, t1) < Lw - tol) {
      continue;
    }
    const s = pw.startNodeId;
    const e = pw.endNodeId;
    const pu = normalize(sub(v.nodes[e], v.nodes[s]));
    const ue = { x: pu.x * Math.cos(theta) - pu.y * Math.sin(theta), y: pu.x * Math.sin(theta) + pu.y * Math.cos(theta) };
    for (const [from, sign] of [[s, 1], [e, -1]] as const) {
      // узел, который правка уже ставит (общий с поворачиваемой стеной), не трогаем
      const to = from === s ? e : s;
      if (to in plan.moves) continue;
      placeLine(v, plan, from, R(v.nodes[from]), pw, scale(ue, sign), v.nodes[from], 0, new Set([from, ...(anchor !== 'center' ? [anchor === 'start' ? w.startNodeId : w.endNodeId] : [])]));
      if (plan.error) return { variant: v, error: `${plan.error} (стена соседней комнаты)` };
    }
  }
  if (!locked) return { variant: settle(moveNodes(v, plan.moves)) };
  for (const id of Object.keys(plan.moves)) plan.fixed.delete(id);
  const r = solveMoves(v, plan.moves, { locked, fixed: plan.fixed, release: plan.release });
  if (r.error) {
    if (anchor !== 'center') {
      const fit = turnInRoom(v, w.id, dir, anchor === 'start' ? w.startNodeId : w.endNodeId, locked);
      if (!fit.error) return fit;
    }
    return { variant: v, error: r.error };
  }
  return { variant: settle(moveNodes(v, r.moves)) };
}

/** Самая короткая стена, которая может получиться при подгонке длин. */
const FIT_MIN = 50;

/**
 * Поворот стены с подгонкой длин по контуру комнаты: стена (и её продолжения на той же прямой) поворачивается вокруг
 * опорного узла, остальные стены комнаты сохраняют направления, закреплённые длины (🔒) — свои длины, а длины
 * незакреплённых стен подбираются так, чтобы контур замкнулся, с наименьшими изменениями. Пробуются все комнаты стены.
 */
export function turnInRoom(v: Variant, wallId: Id, dir: Point, pivot: Id, locked?: Set<Id>, roomFilter?: (refPolygon: Point[]) => boolean): EditResult {
  const w = v.walls[wallId];
  if (!w) return { variant: v };
  const rooms = findRooms(v, computeWallGeometry(v));
  let firstError: string | undefined;
  for (const room of rooms) {
    if (!room.sides.some((s) => s.wallId === wallId)) continue;
    if (roomFilter && !roomFilter(room.refPolygon)) continue;
    const res = fitRoomContour(v, room.refPolygon, room.sides.map((s) => s.wallId), w, dir, pivot, locked, rooms.length);
    if (!res.error) return res;
    firstError ??= res.error;
  }
  return { variant: v, error: firstError ?? 'Нельзя: у стены нет комнаты' };
}

function fitRoomContour(v: Variant, poly: Point[], sideIds: Id[], w: Wall, dir: Point, pivot: Id, locked: Set<Id> | undefined, roomCount: number): EditResult {
  const m = poly.length;
  const sideWalls = [...new Set(sideIds)].map((id) => v.walls[id]).filter(Boolean);
  // узлы контура и стены между ними
  const cand = poly.map((p) => Object.keys(v.nodes).filter((id) => dist(v.nodes[id], p) < 1e-6));
  const ids: Id[] = [];
  const edges: Wall[] = [];
  for (let i = 0; i < m; i++) {
    let found: [Id, Wall] | null = null;
    for (const a of ids[i] ? [ids[i]] : cand[i]) {
      for (const b of cand[(i + 1) % m]) {
        const sw = sideWalls.find((x) => (x.startNodeId === a && x.endNodeId === b) || (x.startNodeId === b && x.endNodeId === a));
        if (sw) found = [a, sw];
        if (found) break;
      }
      if (found) break;
    }
    if (!found) return { variant: v, error: 'Нельзя: контур комнаты не разобрать' };
    ids[i] = found[0];
    edges[i] = found[1];
    const nb = found[1].startNodeId === found[0] ? found[1].endNodeId : found[1].startNodeId;
    if (i + 1 < m) ids[i + 1] = nb;
  }
  const k = ids.indexOf(pivot);
  if (k < 0) return { variant: v, error: 'Нельзя: угол не в этой комнате' };
  const L0 = edges.map((_, i) => dist(v.nodes[ids[i]], v.nodes[ids[(i + 1) % m]]));
  const u = edges.map((_, i) => normalize(sub(v.nodes[ids[(i + 1) % m]], v.nodes[ids[i]])));
  // поворачиваемая стена и её продолжения от опорного узла
  const fwd = edges[k].id === w.id;
  const back = edges[(k - 1 + m) % m].id === w.id;
  if (!fwd && !back) return { variant: v, error: 'Нельзя: стена не у этого угла' };
  const u0 = normalize(sub(v.nodes[w.endNodeId], v.nodes[w.startNodeId]));
  const theta = Math.atan2(cross(u0, dir), dot(u0, dir));
  const rot = (p: Point): Point => ({ x: p.x * Math.cos(theta) - p.y * Math.sin(theta), y: p.x * Math.sin(theta) + p.y * Math.cos(theta) });
  const group: number[] = [];
  let i = fwd ? k : (k - 1 + m) % m;
  group.push(i);
  for (let s = 1; s < m - 2; s++) {
    const j = fwd ? (i + 1) % m : (i - 1 + m) % m;
    if (Math.abs(cross(u[i], u[j])) > 1e-6 || dot(u[i], u[j]) < 0) break;
    group.push(j);
    i = j;
  }
  const groupFar = fwd ? ids[(group[group.length - 1] + 1) % m] : ids[group[group.length - 1]];
  const un = u.map((x, j) => (group.includes(j) ? rot(x) : x));
  // висящая стена обходится туда и обратно — её длину не трогаем (иначе две разные длины одной стены)
  const twice = new Set(edges.filter((e, j) => edges.indexOf(e) !== j).map((e) => e.id));
  const free = edges.map((e) => !e.lockLength && !twice.has(e.id));
  // опоры стоят на месте: опорный узел и закреплённое (угол вручную, концы стен с 🔒 длиной), кроме поворачиваемых стен
  const groupNodes = new Set(group.flatMap((j) => [ids[j], ids[(j + 1) % m]]));
  const pins = pinnedNodes(v, {}, { locked: new Set() });
  const isAnchor = ids.map((id, i) => i === k || (pins.has(id) && !groupNodes.has(id)));
  // по участкам между опорами (по ходу от опорного узла): сумма L·u = расстояние между опорами;
  // меняются незакреплённые длины участка, изменения наименьшие (по наименьшей норме)
  const L = [...L0];
  const order = Array.from({ length: m }, (_, s) => (k + s) % m);
  let s0 = 0;
  for (let s = 1; s <= m; s++) {
    const end = order[s % m];
    if (s < m && !isAnchor[end]) continue;
    const seg = order.slice(s0, s);
    const from = ids[order[s0]];
    s0 = s;
    const target = sub(v.nodes[ids[end]], v.nodes[from]);
    const res = { x: -target.x, y: -target.y };
    for (const j of seg) {
      res.x += L0[j] * un[j].x;
      res.y += L0[j] * un[j].y;
    }
    if (len(res) < 1e-6) continue;
    const fr = seg.filter((j) => free[j]);
    let a = 0, b = 0, c = 0;
    for (const j of fr) {
      a += un[j].x * un[j].x;
      b += un[j].x * un[j].y;
      c += un[j].y * un[j].y;
    }
    const det = a * c - b * b;
    if (det > 1e-9) {
      const lx = (-res.x * c + res.y * b) / det;
      const ly = (res.x * b - res.y * a) / det;
      for (const j of fr) L[j] = L0[j] + un[j].x * lx + un[j].y * ly;
    } else if (fr.length && Math.abs(cross(un[fr[0]], res)) < 0.5) {
      // все незакреплённые на одной прямой — невязка вдоль неё делится поровну
      const t = dot(res, un[fr[0]]);
      for (const j of fr) L[j] = L0[j] - (t * dot(un[j], un[fr[0]])) / fr.length;
    } else {
      return { variant: v, error: 'Нельзя: закреплённые стены и углы стоят на месте, а незакреплённых стен между ними не хватает, чтобы подстроиться' };
    }
  }
  for (let j = 0; j < m; j++) if (L[j] < FIT_MIN) return { variant: v, error: 'Нельзя: одна из стен комнаты стала бы слишком короткой' };
  const moves: Record<Id, Point> = {};
  const pos: Point[] = [];
  pos[k] = v.nodes[pivot];
  for (let s = 0; s < m - 1; s++) {
    const j = (k + s) % m;
    pos[(j + 1) % m] = add(pos[j], scale(un[j], L[j]));
    moves[ids[(j + 1) % m]] = pos[(j + 1) % m];
  }
  // стены соседей, наложенные на стены комнаты, едут вместе (концы — от ближнего конца, сдвиг поперёк сохраняется)
  for (let j = 0; j < m; j++) {
    const A = v.nodes[ids[j]];
    const A2 = pos[j];
    const nrm = perp(u[j]);
    const nrm2 = perp(un[j]);
    for (const pid of partnersOf(v, edges[j].id)) {
      const pw = v.walls[pid];
      if (!pw) continue;
      for (const n of [pw.startNodeId, pw.endNodeId]) {
        if (n in moves || n === pivot) continue;
        const d = sub(v.nodes[n], A);
        const s = dot(d, u[j]);
        const o = dot(d, nrm);
        const s2 = s <= L0[j] / 2 ? s : L[j] - (L0[j] - s);
        moves[n] = add(add(A2, scale(un[j], s2)), scale(nrm2, o));
      }
    }
  }
  let out: Record<Id, Point> = moves;
  if (locked) {
    // угол, закреплённый вручную, держится и тут
    const release = new Set([pivot, groupFar].filter((id) => v.nodes[id]?.lock !== 'on'));
    const r = solveMoves(v, moves, { locked, fixed: new Set([pivot]), release });
    if (r.error) return { variant: v, error: r.error };
    out = r.moves;
  }
  const next = settle(moveNodes(v, out));
  if (findRooms(next, computeWallGeometry(next)).length !== roomCount) {
    return { variant: v, error: 'Нельзя: при подгонке длин комната задевает соседние стены' };
  }
  return { variant: next };
}

/** Перенос узлов с закреплениями (угол, длина, параллельность). */
export function moveNodesChecked(v: Variant, moves: Record<Id, Point>, locked: Set<Id>, fixed?: Set<Id>): EditResult {
  const r = solveMoves(v, moves, { locked, fixed });
  if (r.error) return { variant: v, error: r.error };
  return { variant: settle(moveNodes(v, r.moves)) };
}

/**
 * Отсоединяет стены от соседних: общие с невыбранными стенами узлы
 * дублируются, и выбранные стены переходят на копии.
 */
export function detachWalls(v: Variant, wallIds: Id[]): Variant {
  const selected = new Set(wallIds);
  const d = draft(v);
  const copies = new Map<Id, Id>();
  for (const id of wallIds) {
    const w = d.walls[id];
    if (!w) continue;
    const ends: Id[] = [w.startNodeId, w.endNodeId];
    const mapped = ends.map((nid) => {
      const shared = Object.values(d.walls).some(
        (o) => !selected.has(o.id) && (o.startNodeId === nid || o.endNodeId === nid),
      );
      if (!shared) return nid;
      if (!copies.has(nid)) copies.set(nid, addNode(d, d.nodes[nid]));
      return copies.get(nid)!;
    });
    d.walls[id] = { ...w, startNodeId: mapped[0], endNodeId: mapped[1] };
  }
  // у оставшихся соседей стык мог стать прямым продолжением — сливаем обратно в одну стену
  for (const nid of copies.keys()) mergeCollinear(d, nid);
  return commit(v, d);
}

/** Сдвиг стен на вектор (без пересчёта связей — для предпросмотра). */
export function translateWalls(v: Variant, wallIds: Id[], delta: Point): Variant {
  const moves: Record<Id, Point> = {};
  for (const id of wallIds) {
    const w = v.walls[id];
    if (!w) continue;
    for (const nid of [w.startNodeId, w.endNodeId]) moves[nid] = add(v.nodes[nid], delta);
  }
  return moveNodes(v, moves);
}

/** Единичная нормаль стены (perp направления A→B). */
export function wallNormal(v: Variant, wallId: Id): Point {
  const w = v.walls[wallId];
  const d = normalize(sub(v.nodes[w.endNodeId], v.nodes[w.startNodeId]));
  return { x: -d.y, y: d.x };
}

/** Перенос стен на вектор с фиксацией; detach — оторвать от соседних стен. */
export function moveWalls(v: Variant, wallIds: Id[], delta: Point, detach: boolean): Variant {
  const base = detach ? detachWalls(v, wallIds) : v;
  return settle(translateWalls(base, wallIds, delta));
}

export function updateWalls(v: Variant, ids: Id[], patch: Partial<WallProps>): Variant {
  const walls = { ...v.walls };
  for (const id of ids) if (walls[id]) walls[id] = { ...walls[id], ...patch };
  let next: Variant = { ...v, walls };
  // ступенька «внутрь» держит наружную грань заподлицо с соседним участком и при новой толщине
  if (patch.thickness !== undefined || patch.alignment !== undefined) {
    for (const id of ids) if (next.walls[id]?.offset) next = setWallStep(next, id, true);
  }
  return next;
}

/**
 * Соседний участок той же стены (на одной прямой, в общем узле) — для ступеньки толщины.
 * Возвращает смещения его граней в системе направления этой стены.
 */
export function stepNeighbor(v: Variant, wallId: Id): { wall: Wall; faces: [number, number] } | null {
  const w = v.walls[wallId];
  if (!w || w.kind === 'virtual' || w.alignment === 'center') return null;
  const d = draft(v);
  const u = normalize(sub(d.nodes[w.endNodeId], d.nodes[w.startNodeId]));
  for (const n of [w.startNodeId, w.endNodeId]) {
    for (const o of wallsOf(d, n)) {
      if (o.id === w.id || o.kind === 'virtual') continue;
      const ou = normalize(sub(d.nodes[o.endNodeId], d.nodes[o.startNodeId]));
      if (Math.abs(cross(ou, u)) > 1e-3) continue;
      const faces = offsetsAlong(d, { ...o, offset: o.offset }, u);
      return { wall: o, faces };
    }
  }
  return null;
}

/**
 * Ступенька толщины на участке стены: наружу (по умолчанию — грань комнаты на опорной линии, лишнее снаружи)
 * или внутрь (наружная грань заподлицо с соседним участком, лишнее уходит в комнату).
 */
export function setWallStep(v: Variant, wallId: Id, inward: boolean): Variant {
  const w = v.walls[wallId];
  if (!w) return v;
  let offset = 0;
  if (inward) {
    const nb = stepNeighbor(v, wallId);
    if (!nb) return v;
    // у 'right' наружная грань — min (толщина в минус), у 'left' — max
    offset = w.alignment === 'right' ? nb.faces[0] + w.thickness : nb.faces[1] - w.thickness;
  }
  if (Math.abs(offset) < 0.01) offset = 0;
  if ((w.offset ?? 0) === offset) return v;
  const { offset: _old, ...rest } = w;
  return { ...v, walls: { ...v.walls, [wallId]: offset ? { ...rest, offset } : rest } };
}

export function flipAlignment(a: WallAlignment): WallAlignment {
  return a === 'left' ? 'right' : a === 'right' ? 'left' : 'center';
}

export function flipWalls(v: Variant, ids: Id[]): Variant {
  const walls = { ...v.walls };
  for (const id of ids) {
    const w = walls[id];
    // грани зеркально отражаются относительно опорной линии — сдвиг тоже
    if (w) walls[id] = { ...w, alignment: flipAlignment(w.alignment), ...(w.offset ? { offset: -w.offset } : {}) };
  }
  return { ...v, walls };
}

export function setRoomName(v: Variant, labelId: Id | null, anchor: Point, name: string): Variant {
  const roomLabels = { ...v.roomLabels };
  if (labelId && roomLabels[labelId]) roomLabels[labelId] = { ...roomLabels[labelId], name, anchor };
  else {
    const id = uid();
    roomLabels[id] = { id, name, anchor };
  }
  return { ...v, roomLabels };
}

/**
 * Подтягивает якоря названий к центрам их комнат,
 * чтобы название не «потерялось» при следующих правках стен.
 */
export function recenterLabels(v: Variant): Variant {
  const labels = Object.values(v.roomLabels);
  if (labels.length === 0) return v;
  const rooms = findRooms(v, computeWallGeometry(v));
  const claimed = new Set<string>();
  let changed = false;
  const roomLabels = { ...v.roomLabels };
  for (const l of labels) {
    const r = roomAt(rooms, l.anchor);
    if (!r || claimed.has(r.key)) continue;
    claimed.add(r.key);
    if (dist(r.labelPoint, l.anchor) > 1) {
      roomLabels[l.id] = { ...l, anchor: r.labelPoint };
      changed = true;
    }
  }
  return changed ? { ...v, roomLabels } : v;
}

// ───────────── Перенос комнаты целиком ─────────────

export interface RoomMovePlan {
  /** Вариант, в котором комната уже отделена от соседей (ещё не сдвинута). */
  variant: Variant;
  /** Стены, которые едут вместе с комнатой. */
  wallIds: Id[];
  /** Чистовой контур комнаты в исходном положении. */
  contour: Point[];
  /** Названия комнат, которые едут вместе с ней. */
  labelIds: Id[];
  /** Контуры остальных комнат — на них переносимая комната налезать не должна. */
  obstacles: Point[][];
  /** Центр поворота. */
  center: Point;
  /** Мебель и короба внутри комнаты — едут вместе с ней. */
  furnitureIds: Id[];
  boxIds: Id[];
  /** Столешницы, свободные точки (светильники, трапы) и трассы внутри комнаты. */
  countertopIds: Id[];
  pointIds: Id[];
  routeIds: Id[];
}

/**
 * Готовит перенос комнаты: её стены отделяются от соседних.
 * Общая с соседней комнатой стена остаётся у соседа, а комната получает
 * свою копию на том же месте — поэтому при отъезде у обеих комнат есть стены.
 */
export function prepareRoomMove(v: Variant, at: Point): RoomMovePlan | null {
  const rooms = findRooms(v, computeWallGeometry(v));
  const room = roomAt(rooms, at);
  if (!room) return null;
  const allSides = wallRoomSides(rooms);

  const ownSides = new Map<Id, Set<WallSide>>();
  for (const s of room.sides) {
    if (!ownSides.has(s.wallId)) ownSides.set(s.wallId, new Set());
    ownSides.get(s.wallId)!.add(s.side);
  }

  const shared: { wallId: Id; side: WallSide }[] = [];
  const moving = new Set<Id>();
  for (const [id, sides] of ownSides) {
    if (sides.size === 1) {
      const side = [...sides][0];
      const other = allSides.get(id)?.[side === 'max' ? 'min' : 'max'];
      if (other) {
        shared.push({ wallId: id, side });
        continue;
      }
    }
    moving.add(id);
  }
  // стены внутри комнаты (обрубки, колонны) едут вместе с ней
  for (const w of Object.values(v.walls)) {
    if (ownSides.has(w.id)) continue;
    const a = v.nodes[w.startNodeId];
    const b = v.nodes[w.endNodeId];
    if (pointInPolygon({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, room.contour)) moving.add(w.id);
  }

  const d = draft(v);
  // Для каждого узла общей стены — новое положение угла комнаты на её грани.
  const offsetLine = (s: { wallId: Id; side: WallSide }) => {
    const w = v.walls[s.wallId];
    const a = v.nodes[w.startNodeId];
    const dir = normalize(sub(v.nodes[w.endNodeId], a));
    const [oMin, oMax] = wallOffsets(w);
    const off = s.side === 'max' ? oMax : oMin;
    return { p: add(a, scale({ x: -dir.y, y: dir.x }, off)), dir, shift: scale({ x: -dir.y, y: dir.x }, off) };
  };
  const replaced = new Map<Id, Id>();
  const sharedNodes = new Set<Id>();
  for (const s of shared) {
    const w = v.walls[s.wallId];
    sharedNodes.add(w.startNodeId).add(w.endNodeId);
  }
  for (const nid of sharedNodes) {
    const node = v.nodes[nid];
    const lines = shared.filter((s) => v.walls[s.wallId].startNodeId === nid || v.walls[s.wallId].endNodeId === nid).map(offsetLine);
    const others = [...moving]
      .map((id) => v.walls[id])
      .filter((w) => w.startNodeId === nid || w.endNodeId === nid);
    let p: Point | null = null;
    if (lines.length >= 2) p = lineIntersection(lines[0].p, lines[0].dir, lines[1].p, lines[1].dir);
    else if (others.length > 0) {
      const w = others[0];
      const a = v.nodes[w.startNodeId];
      p = lineIntersection(lines[0].p, lines[0].dir, a, sub(v.nodes[w.endNodeId], a));
    }
    if (!p || dist(p, node) > 10 * Math.max(...lines.map((l) => len(l.shift)), 1)) p = add(node, lines[0].shift);
    replaced.set(nid, addNode(d, p));
  }
  for (const id of moving) {
    const w = d.walls[id];
    d.walls[id] = {
      ...w,
      startNodeId: replaced.get(w.startNodeId) ?? w.startNodeId,
      endNodeId: replaced.get(w.endNodeId) ?? w.endNodeId,
    };
  }
  // своя копия общей стены: грань со стороны комнаты — опорная, толщина уходит к соседу
  for (const s of shared) {
    const w = v.walls[s.wallId];
    const id = uid();
    d.walls[id] = {
      ...w,
      id,
      startNodeId: replaced.get(w.startNodeId)!,
      endNodeId: replaced.get(w.endNodeId)!,
      alignment: s.side === 'max' ? 'right' : 'left',
    };
    moving.add(id);
  }
  for (const nid of sharedNodes) if (d.nodes[nid]) mergeCollinear(d, nid);

  const ids = [...moving];
  const detached = detachWalls(commit(v, d), ids);
  const labelIds = Object.values(v.roomLabels)
    .filter((l) => pointInPolygon(l.anchor, room.contour))
    .map((l) => l.id);
  const movingSet = new Set(ids);
  const rest: Variant = {
    ...detached,
    walls: Object.fromEntries(Object.values(detached.walls).filter((w) => !movingSet.has(w.id)).map((w) => [w.id, w])),
  };
  const obstacles = findRooms(rest, computeWallGeometry(rest)).map((r) => r.contour);
  const inside = (p: Point) => pointInPolygon(p, room.contour);
  const furnitureIds = Object.values(v.furniture).filter((f) => inside(f)).map((f) => f.id);
  const boxIds = Object.values(v.boxes)
    .filter((b) => inside(b.shape === 'rect' ? b : centroid(b.points)))
    .map((b) => b.id);
  const countertopIds = Object.values(v.countertops ?? {})
    .filter((c) => inside(centroid(c.points)))
    .map((c) => c.id);
  const pointIds = Object.values(v.points ?? {})
    .filter((q) => !q.host && inside(q))
    .map((q) => q.id);
  const routeIds = Object.values(v.routes ?? {})
    .filter((r) => r.points.every((q) => inside(q)))
    .map((r) => r.id);
  return {
    countertopIds,
    pointIds,
    routeIds,
    variant: detached,
    wallIds: ids,
    contour: room.contour,
    labelIds,
    obstacles,
    center: room.labelPoint,
    furnitureIds,
    boxIds,
  };
}

/** Сдвиг и поворот комнаты: сначала поворот вокруг центра на angle (° по часовой на экране), затем сдвиг. */
export interface RoomTransform {
  delta: Point;
  angle: number;
}

const asXf = (t: Point | RoomTransform): RoomTransform => ('delta' in t ? t : { delta: t, angle: 0 });

function xfPoint(plan: RoomMovePlan, t: RoomTransform, p: Point): Point {
  const r = (t.angle * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const dx = p.x - plan.center.x;
  const dy = p.y - plan.center.y;
  return { x: plan.center.x + dx * c - dy * s + t.delta.x, y: plan.center.y + dx * s + dy * c + t.delta.y };
}

/** Комната в новом положении вместе со стенами, проёмами, мебелью, коробами и названием (для предпросмотра). */
export function applyRoomMove(plan: RoomMovePlan, tr: Point | RoomTransform): Variant {
  const t = asXf(tr);
  const base = plan.variant;
  const moves: Record<Id, Point> = {};
  for (const id of plan.wallIds) {
    const w = base.walls[id];
    if (!w) continue;
    for (const nid of [w.startNodeId, w.endNodeId]) moves[nid] = xfPoint(plan, t, base.nodes[nid]);
  }
  const v = moveNodes(base, moves);
  const roomLabels = { ...v.roomLabels };
  for (const id of plan.labelIds) {
    const l = roomLabels[id];
    if (l) roomLabels[id] = { ...l, anchor: xfPoint(plan, t, l.anchor) };
  }
  // метки зон внутри комнаты едут вместе с ней
  let zoneLabels = v.zoneLabels;
  for (const l of Object.values(v.zoneLabels ?? {})) {
    if (!pointInPolygon(l.anchor, plan.contour)) continue;
    zoneLabels = { ...zoneLabels, [l.id]: { ...l, anchor: xfPoint(plan, t, l.anchor) } };
  }
  // перепады пола и потолка — тоже
  let levelZones = v.levelZones;
  for (const z of Object.values(v.levelZones ?? {}))
    if (pointInPolygon(interiorPoint(z.contour), plan.contour)) levelZones = { ...levelZones, [z.id]: { ...z, contour: z.contour.map((q) => xfPoint(plan, t, q)) } };
  const furniture = { ...v.furniture };
  for (const id of plan.furnitureIds) {
    const f = furniture[id];
    if (!f) continue;
    const p = xfPoint(plan, t, f);
    furniture[id] = { ...f, x: p.x, y: p.y, rotation: (((f.rotation + t.angle) % 360) + 360) % 360 };
  }
  const boxes = { ...v.boxes };
  for (const id of plan.boxIds) {
    const b = boxes[id];
    if (!b) continue;
    const p = xfPoint(plan, t, b);
    boxes[id] = {
      ...b,
      x: p.x,
      y: p.y,
      rotation: (((b.rotation + t.angle) % 360) + 360) % 360,
      points: b.points.map((q) => xfPoint(plan, t, q)),
    };
  }
  const countertops = { ...v.countertops };
  for (const id of plan.countertopIds ?? []) {
    const c = countertops[id];
    if (c) countertops[id] = { ...c, points: c.points.map((q) => xfPoint(plan, t, q)) };
  }
  const points = { ...v.points };
  for (const id of plan.pointIds ?? []) {
    const q = points[id];
    if (!q) continue;
    const pp = xfPoint(plan, t, q);
    points[id] = { ...q, x: pp.x, y: pp.y, rotation: (((q.rotation + t.angle) % 360) + 360) % 360 };
  }
  const routes = { ...v.routes };
  for (const id of plan.routeIds ?? []) {
    const r = routes[id];
    if (r) routes[id] = { ...r, points: r.points.map((q) => xfPoint(plan, t, q)) };
  }
  return { ...v, roomLabels, ...(zoneLabels ? { zoneLabels } : {}), ...(levelZones ? { levelZones } : {}), furniture, boxes, countertops, points, routes };
}

/**
 * Комната в новом положении налезает на другие стены или комнаты?
 * (Тогда стены пересеклись бы и порезали комнаты — такой перенос не применяем.)
 */
export function roomMoveCollides(plan: RoomMovePlan, tr: Point | RoomTransform): boolean {
  const t = asXf(tr);
  const v = applyRoomMove(plan, t);
  const moving = new Set(plan.wallIds);
  const movingNodes = new Set<Id>();
  for (const id of plan.wallIds) {
    const w = v.walls[id];
    if (w) movingNodes.add(w.startNodeId).add(w.endNodeId);
  }
  const all = Object.values(v.walls);
  const mw = all.filter((w) => moving.has(w.id));
  const sw = all.filter((w) => !moving.has(w.id));
  for (const a of mw) {
    const p1 = v.nodes[a.startNodeId];
    const p2 = v.nodes[a.endNodeId];
    for (const b of sw) {
      // касание (общая точка на конце одной из стен — стык, примыкание) не мешает; мешает только пересечение насквозь
      const q1 = v.nodes[b.startNodeId];
      const q2 = v.nodes[b.endNodeId];
      const h = segmentIntersection(p1, p2, q1, q2);
      if (!h) continue;
      const ea = 1 / Math.max(dist(p1, p2), 1);
      const eb = 1 / Math.max(dist(q1, q2), 1);
      if (h.t > ea && h.t < 1 - ea && h.u > eb && h.u < 1 - eb) return true;
    }
  }
  const contour = plan.contour.map((p) => xfPoint(plan, t, p));
  for (const n of Object.values(v.nodes)) {
    if (!movingNodes.has(n.id) && pointInPolygon(n, contour)) return true;
  }
  for (const nid of movingNodes) {
    if (plan.obstacles.some((poly) => pointInPolygon(v.nodes[nid], poly))) return true;
  }
  return false;
}

/** Грань стены, к которой может прилегать соседняя комната. */
export interface ContactFace {
  wallId: Id;
  a: Point;
  b: Point;
  /** Наружу от тела стены. */
  out: Point;
  thickness: number;
}

/** Наружные грани неподвижных стен (не обращённые в комнату). */
export function exteriorFaces(v: Variant, exclude: Set<Id>): ContactFace[] {
  const g = computeWallGeometry(v);
  const sides = wallRoomSides(findRooms(v, g));
  const out: ContactFace[] = [];
  for (const gw of g.walls.values()) {
    if (exclude.has(gw.wall.id) || !isSolidWall(gw.wall)) continue;
    const s = sides.get(gw.wall.id);
    const n = normalize({ x: -(gw.b.y - gw.a.y), y: gw.b.x - gw.a.x });
    if (!s?.max) out.push({ wallId: gw.wall.id, a: gw.maxFace[0], b: gw.maxFace[1], out: n, thickness: gw.wall.thickness });
    if (!s?.min) out.push({ wallId: gw.wall.id, a: gw.minFace[0], b: gw.minFace[1], out: scale(n, -1), thickness: gw.wall.thickness });
  }
  return out;
}

/**
 * Завершение переноса: стены комнаты, легшие гранью на наружную грань соседней стены,
 * получают её толщину — две стены совпадают и выглядят как одна общая.
 */
export function finishRoomMove(plan: RoomMovePlan, tr: Point | RoomTransform): Variant {
  let v = applyRoomMove(plan, tr);
  const moving = new Set(plan.wallIds);
  const faces = exteriorFaces(v, moving);
  const g = computeWallGeometry(v);
  const patch: Record<Id, number> = {};
  for (const id of plan.wallIds) {
    const gw = g.walls.get(id);
    if (!gw || gw.wall.alignment === 'center') continue;
    // опорная грань стены комнаты — грань со стороны комнаты (рисуем по внутренней грани)
    const ref: [Point, Point] = gw.wall.alignment === 'right' ? gw.maxFace : gw.minFace;
    for (const f of faces) {
      const dir = normalize(sub(f.b, f.a));
      const along = normalize(sub(ref[1], ref[0]));
      if (Math.abs(cross(dir, along)) > 1e-3) continue;
      if (Math.abs(dot(sub(ref[0], f.a), f.out)) > 0.5 || Math.abs(dot(sub(ref[1], f.a), f.out)) > 0.5) continue;
      // тело стены комнаты должно лежать внутри соседней стены, а не снаружи
      const body = gw.polygon.reduce((s, p) => s + dot(sub(p, f.a), f.out), 0) / gw.polygon.length;
      if (body >= 0) continue;
      const fl = dist(f.a, f.b);
      const t0 = dot(sub(ref[0], f.a), dir);
      const t1 = dot(sub(ref[1], f.a), dir);
      if (Math.min(t0, t1) < -1 || Math.max(t0, t1) > fl + 1) continue;
      patch[id] = f.thickness;
      break;
    }
  }
  if (Object.keys(patch).length) {
    const walls = { ...v.walls };
    for (const [id, t] of Object.entries(patch)) walls[id] = { ...walls[id], thickness: t };
    v = { ...v, walls };
  }
  return settle(v);
}

/** Углы для привязки «угол к углу»: у переносимой комнаты (внутренние и наружные) и у неподвижных стен. */
/**
 * Прилипание после поворота: если грань повёрнутой комнаты почти совпала с наружной гранью стены соседа
 * (угол до tolDeg, зазор или нахлёст до tolDist), угол и положение поправляются так, чтобы грани совпали.
 * После finishRoomMove стены становятся связанной парой. Нет подходящей грани — null.
 */
export function stickRoomRotation(plan: RoomMovePlan, t: RoomTransform, tolDist = 150, tolDeg = 3): { transform: RoomTransform; face: ContactFace } | null {
  const faces = exteriorFaces(plan.variant, new Set(plan.wallIds));
  const poly = plan.contour;
  const cosTol = Math.cos((tolDeg * Math.PI) / 180);
  const edgesAt = (tr: RoomTransform) =>
    poly.map((p, i) => {
      const a = xfPoint(plan, tr, p);
      const b = xfPoint(plan, tr, poly[(i + 1) % poly.length]);
      return { a, b, inward: normalize({ x: -(b.y - a.y), y: b.x - a.x }) };
    });
  // знак обхода контура: внутренняя нормаль должна смотреть внутрь
  const area = poly.reduce((acc, p, i) => acc + cross(p, poly[(i + 1) % poly.length]), 0);
  const sgn = area >= 0 ? 1 : -1;
  let best: { score: number; i: number; face: ContactFace } | null = null;
  edgesAt(t).forEach((e, i) => {
    if (dist(e.a, e.b) < 100) return;
    const inward = scale(e.inward, sgn);
    for (const fc of faces) {
      const c = dot(inward, fc.out);
      if (c < cosTol) continue;
      const m = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
      const gap = dot(sub(m, fc.a), fc.out);
      if (Math.abs(gap) > tolDist) continue;
      // грани должны перекрываться вдоль
      const dir = normalize(sub(fc.b, fc.a));
      const fl = dist(fc.a, fc.b);
      const t0 = dot(sub(e.a, fc.a), dir);
      const t1 = dot(sub(e.b, fc.a), dir);
      if (Math.min(Math.max(t0, t1), fl) - Math.max(Math.min(t0, t1), 0) <= 10) continue;
      const score = Math.abs(gap) + 1000 * (1 - c);
      if (!best || score < best.score) best = { score, i, face: fc };
    }
  });
  if (!best) return null;
  const { i, face } = best as { score: number; i: number; face: ContactFace };
  // поправка угла: грань комнаты параллельна грани соседа (пробуем оба направления)
  const turn = (deg: number): RoomTransform => ({ delta: t.delta, angle: t.angle + deg });
  const e0 = edgesAt(t)[i];
  const d = (Math.acos(Math.min(1, dot(scale(e0.inward, sgn), face.out))) * 180) / Math.PI;
  const options = [turn(d), turn(-d)].map((tr) => ({ tr, c: dot(scale(edgesAt(tr)[i].inward, sgn), face.out) }));
  const tr = options[0].c >= options[1].c ? options[0].tr : options[1].tr;
  const e1 = edgesAt(tr)[i];
  const gap = dot(sub(e1.a, face.a), face.out);
  return { transform: { angle: tr.angle, delta: add(tr.delta, scale(face.out, -gap)) }, face };
}

export function roomCorners(plan: RoomMovePlan): { moving: Point[]; fixed: Point[] } {
  const g = computeWallGeometry(plan.variant);
  const moving = new Set(plan.wallIds);
  const out = { moving: [...plan.contour], fixed: [] as Point[] };
  for (const gw of g.walls.values()) {
    if (!isSolidWall(gw.wall)) continue;
    (moving.has(gw.wall.id) ? out.moving : out.fixed).push(...gw.polygon);
  }
  return out;
}

/** Замок угла: 'on' — закрепить 90° (кривой угол сначала выпрямляется), 'off' — открепить. */
export function setCornerLock(v: Variant, nodeId: Id, lock: 'on' | 'off', square?: Record<Id, Point> | null): Variant {
  const n = v.nodes[nodeId];
  if (!n) return v;
  const moved = square ? settle(moveNodes(v, square)) : v;
  const m = moved.nodes[nodeId];
  if (!m) return moved;
  return { ...moved, nodes: { ...moved.nodes, [nodeId]: { ...m, lock } } };
}

/**
 * Перенос условной границы: её концы, упирающиеся в стены, скользят по этим стенам
 * (остаются точно на их поверхности), свободные концы сдвигаются на delta.
 * Возвращает вариант для предпросмотра (граница уже отсоединена) и точки, где концы легли на стены.
 */
export function slideBoundary(v: Variant, wallId: Id, delta: Point): { variant: Variant; hosted: Point[] } {
  const w = v.walls[wallId];
  if (!w) return { variant: v, hosted: [] };
  const a = v.nodes[w.startNodeId];
  const b = v.nodes[w.endNodeId];
  const dir = sub(b, a);
  const pa = add(a, delta);
  // стена, в которую упирается конец: из стен узла — самая поперечная к границе
  const hostLine = (nodeId: Id): { p: Point; d: Point } | null => {
    const n = v.nodes[nodeId];
    let best: { p: Point; d: Point; score: number } | null = null;
    for (const o of Object.values(v.walls)) {
      if (o.id === wallId || o.kind === 'virtual' || (o.startNodeId !== nodeId && o.endNodeId !== nodeId)) continue;
      const d = normalize(sub(v.nodes[o.endNodeId], v.nodes[o.startNodeId]));
      const score = Math.abs(cross(d, normalize(dir)));
      if (!best || score > best.score) best = { p: n, d, score };
    }
    return best && best.score > 0.2 ? { p: best.p, d: best.d } : null;
  };
  const detached = detachWalls(v, [wallId]);
  const dw = detached.walls[wallId];
  const moves: Record<Id, Point> = {};
  const hosted: Point[] = [];
  for (const [orig, now] of [
    [w.startNodeId, dw.startNodeId],
    [w.endNodeId, dw.endNodeId],
  ] as const) {
    const n = v.nodes[orig];
    const host = hostLine(orig);
    const hit = host ? lineIntersection(pa, dir, host.p, host.d) : null;
    if (hit) hosted.push(hit);
    moves[now] = hit ?? add(n, delta);
  }
  return { variant: moveNodes(detached, moves), hosted };
}

/** Привести граф стен варианта к планарному виду (после слияния стен и границ из разных вариантов). */
export function replanarize(v: Variant): Variant {
  const d = draft(v);
  planarize(d);
  return commit(v, d);
}

/**
 * Длина стороны по прямой из нескольких стен (StraightRun): узел у подвижного конца сдвигается вдоль стороны
 * (keep: 'a' | 'b' — конец на месте, 'center' — поровну с обеих сторон); закрепления держатся (solveMoves).
 */
export function setRunLengthChecked(v: Variant, run: { a: Point; b: Point; length: number; nodes: [Id, Id] }, length: number, keep: 'a' | 'b' | 'center', locked: Set<Id>): EditResult {
  if (!(length > MERGE_EPS)) return { variant: v };
  const delta = length - run.length;
  if (Math.abs(delta) < 1e-6) return { variant: v };
  const u = normalize(sub(run.b, run.a));
  const [na, nb] = run.nodes;
  if (!v.nodes[na] || !v.nodes[nb] || na === nb) return { variant: v, error: 'Нельзя: концы стороны не найдены' };
  const moves: Record<Id, Point> = {};
  const fixed = new Set<Id>();
  if (keep === 'a') moves[nb] = add(v.nodes[nb], scale(u, delta));
  else if (keep === 'b') moves[na] = add(v.nodes[na], scale(u, -delta));
  else {
    moves[nb] = add(v.nodes[nb], scale(u, delta / 2));
    moves[na] = add(v.nodes[na], scale(u, -delta / 2));
  }
  if (keep === 'a') fixed.add(na);
  if (keep === 'b') fixed.add(nb);
  const r = solveMoves(v, moves, { locked, fixed });
  if (r.error) return { variant: v, error: r.error };
  return { variant: settle(moveNodes(v, r.moves)) };
}

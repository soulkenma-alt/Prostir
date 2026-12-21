// «В одну линию»: вторая стена становится продолжением первой (20.12.2026). Двигается вся комната второй стены
// (её размеры не меняются) или только сама стена (соседние подстраиваются).
import pc from 'polygon-clipping';
import { solveMoves, solveParallel } from '../geometry/walls/constraints';
import { wallShiftMoves } from '../geometry/walls/corners';
import { getDerived } from '../geometry/derived';
import { computeWallGeometry } from '../geometry/walls/joints';
import { partnersOf } from '../geometry/walls/pairs';
import { cross, dist, dot, normalize, perp, scale, sub } from '../geometry/vec';
import { applyRoomMove, exteriorFaces, finishRoomMove, moveNodes, prepareRoomMove, roomMoveCollides, settle, type EditResult, type RoomMovePlan, type RoomTransform } from './ops';
import type { Id, Point, Variant } from './types';
import { isSolidWall } from './wallKind';

export interface LineOptions {
  /** По каким граням ровнять: наружным или обращённым в комнату. */
  face: 'outer' | 'inner';
  /** Что двигается. */
  move: 'room' | 'wall';
  /** Ещё и придвинуть вдоль линии вплотную к первой стене (только с комнатой). */
  join?: boolean;
}

/** Комната, которой принадлежит стена (при двух — меньшая). */
function roomOfWall(v: Variant, id: Id) {
  return getDerived(v)
    .rooms.filter((r) => r.sides.some((s) => s.wallId === id))
    .sort((a, b) => a.area - b.area)[0];
}

/** Что двигать по умолчанию: отдельно стоящую комнату — целиком, иначе — только стену. */
export function defaultLineMove(v: Variant, a: Id, b: Id): 'room' | 'wall' {
  const room = roomOfWall(v, b);
  if (!room || room.sides.some((s) => s.wallId === a)) return 'wall';
  const ids = new Set(room.sides.map((s) => s.wallId));
  const shared = getDerived(v).rooms.some((r) => r !== room && r.sides.some((s) => ids.has(s.wallId)));
  return shared || [...ids].some((id) => partnersOf(v, id).length) ? 'wall' : 'room';
}

/** Грань стены b (наружная / в комнату) и грань стены a, смотрящая в ту же сторону. */
function facesOf(v: Variant, a: Id, b: Id, face: LineOptions['face'], inward: Point): { fa: [Point, Point]; fb: [Point, Point] } | null {
  const g = computeWallGeometry(v);
  const ga = g.walls.get(a);
  const gb = g.walls.get(b);
  if (!ga || !gb) return null;
  const out = face === 'inner' ? inward : scale(inward, -1);
  const pick = (w: typeof ga) => (dot(normalize(perp(sub(w.b, w.a))), out) > 0 ? w.maxFace : w.minFace);
  return { fa: pick(ga), fb: pick(gb) };
}

/** Направление от стены внутрь комнаты. */
function inwardOf(v: Variant, b: Id): Point {
  const w = v.walls[b];
  const n = normalize(perp(sub(v.nodes[w.endNodeId], v.nodes[w.startNodeId])));
  const side = roomOfWall(v, b)?.sides.find((s) => s.wallId === b)?.side;
  return side === 'min' ? scale(n, -1) : n;
}

const angleOf = (v: Variant, id: Id) => {
  const w = v.walls[id];
  const d = sub(v.nodes[w.endNodeId], v.nodes[w.startNodeId]);
  return (Math.atan2(d.y, d.x) * 180) / Math.PI;
};

/** На сколько повернуть стену b, чтобы она стала параллельна a (−90…90°). */
export function turnToParallel(v: Variant, a: Id, b: Id): number {
  const d = angleOf(v, a) - angleOf(v, b);
  return d - 180 * Math.round(d / 180);
}

export function alignToLine(v: Variant, a: Id, b: Id, opt: LineOptions, locked: Set<Id>): EditResult {
  const wa = v.walls[a];
  const wb = v.walls[b];
  if (!wa || !wb || a === b || !isSolidWall(wa) || !isSolidWall(wb)) return { variant: v };
  const dir = normalize(sub(v.nodes[wa.endNodeId], v.nodes[wa.startNodeId]));
  let base = v;
  let angle = 0;
  const turn = turnToParallel(v, a, b);
  if (Math.abs(turn) > 1e-6) {
    // небольшой поворот — самой стены (остальные углы комнаты почти не меняются), большой — всей комнаты
    const r = opt.move === 'wall' || Math.abs(turn) <= 3 ? parallelTo(v, a, b, locked) : null;
    if (r && !r.error) base = r.variant;
    else if (opt.move === 'wall') return { variant: v, error: r!.error };
    else angle = turn;
  }
  if (!base.walls[b] || !base.walls[a]) return { variant: v, error: 'Стена изменилась при повороте — повторите' };

  if (opt.move === 'wall') {
    const f = facesOf(base, a, b, opt.face, inwardOf(base, b));
    if (!f) return { variant: v };
    const n = perp(dir);
    const delta = scale(n, dot(sub(f.fa[0], f.fb[0]), n));
    if (dist(delta, { x: 0, y: 0 }) < 0.01) return { variant: base };
    const ends = new Set([...locked, base.walls[b].startNodeId, base.walls[b].endNodeId]);
    const s = solveMoves(base, wallShiftMoves(base, b, delta, ends), { locked });
    if (s.error) return { variant: v, error: s.error };
    const next = settle(moveNodes(base, s.moves));
    return getDerived(next).rooms.length === getDerived(v).rooms.length ? { variant: next } : { variant: v, error: 'Нельзя: стена заденет другие стены — двигайте всю комнату' };
  }

  const room = roomOfWall(base, b);
  if (!room) return { variant: v, error: 'Вторая стена не принадлежит комнате — выберите «Только стена»' };
  if (room.sides.some((s) => s.wallId === a)) return { variant: v, error: 'Обе стены в одной комнате — выберите «Только стена»' };
  const plan = prepareRoomMove(base, room.labelPoint);
  if (!plan || !plan.wallIds.includes(b)) return { variant: v, error: 'Стена общая с соседней комнатой — выберите «Только стена»' };
  const inward = inwardOf(base, b);
  const r = (angle * Math.PI) / 180;
  const inw = { x: inward.x * Math.cos(r) - inward.y * Math.sin(r), y: inward.x * Math.sin(r) + inward.y * Math.cos(r) };
  const f = facesOf(applyRoomMove(plan, { delta: { x: 0, y: 0 }, angle }), a, b, opt.face, inw);
  if (!f) return { variant: v };
  const n = perp(dir);
  const across = scale(n, dot(sub(f.fa[0], f.fb[0]), n));
  let t: RoomTransform = { delta: across, angle };
  if (opt.join) {
    const j = joinAlong(plan, t, dir, b, f);
    if (!j) return { variant: v, error: 'Вплотную не встаёт: мешают другие стены. Смените грани (снаружи / изнутри) или поставьте «В линию» и придвиньте комнату сами' };
    t = j;
  } else if (blocked(plan, t)) {
    return { variant: v, error: 'На этой линии комната заденет другие стены — попробуйте «Вплотную»' };
  }
  return { variant: finishRoomMove(plan, t) };
}

/** Стена b параллельна a: сначала обычный поворот решателем с сохранением закреплённых длин и углов. */
export function parallelTo(v: Variant, a: Id, b: Id, locked: Set<Id>): EditResult {
  const w = v.walls[a];
  const s = solveParallel(v, b, normalize(sub(v.nodes[w.endNodeId], v.nodes[w.startNodeId])), locked);
  if (s.error) return { variant: v, error: s.error };
  const next = settle(moveNodes(v, s.moves));
  if (getDerived(next).rooms.length !== getDerived(v).rooms.length) return { variant: v, error: 'Нельзя: при таком угле стена задевает другие стены' };
  return { variant: next };
}

/** Комната налезает на чужие стены или комнаты — в том числе заходит внутрь толстой стены. */
function blocked(plan: RoomMovePlan, t: RoomTransform): boolean {
  if (roomMoveCollides(plan, t)) return true;
  const moving = new Set(plan.wallIds);
  const moved = applyRoomMove(plan, t);
  const own = getDerived(moved).rooms.find((r) => r.sides.length > 0 && r.sides.every((s) => moving.has(s.wallId)));
  if (!own) return true;
  const ring = (p: Point[]): [number, number][] => p.map((q) => [q.x, q.y]);
  return [...computeWallGeometry(moved).walls.values()].some((g) => {
    if (moving.has(g.wall.id) || !isSolidWall(g.wall) || g.polygon.length < 3) return false;
    const x = pc.intersection([ring(own.contour)], [ring(g.polygon)]);
    const area = x.reduce((sum, poly) => sum + Math.abs(poly[0].reduce((a, p, i, r) => a + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0)) / 2, 0);
    return area > 5000;
  });
}

/** Сдвиг вдоль линии: стена комнаты рядом с b ложится на наружную грань соседа; параллельной нет — торец к торцу. */
function joinAlong(plan: RoomMovePlan, t: RoomTransform, dir: Point, b: Id, f: { fa: [Point, Point]; fb: [Point, Point] }): RoomTransform | null {
  const at = (s: number): RoomTransform => ({ angle: t.angle, delta: { x: t.delta.x + dir.x * s, y: t.delta.y + dir.y * s } });
  const moved = applyRoomMove(plan, t);
  const faces = exteriorFaces(plan.variant, new Set(plan.wallIds));
  const wb = moved.walls[b];
  const near = plan.wallIds.filter((id) => {
    const w = moved.walls[id];
    return id !== b && w && [w.startNodeId, w.endNodeId].some((n) => n === wb.startNodeId || n === wb.endNodeId);
  });
  const g = computeWallGeometry(moved);
  const shifts: number[] = [];
  for (const id of near) {
    const gw = g.walls.get(id);
    if (!gw) continue;
    const inward = inwardOf(moved, id);
    const ref = dot(normalize(perp(sub(gw.b, gw.a))), inward) > 0 ? gw.maxFace : gw.minFace;
    for (const fc of faces) {
      const k = dot(dir, fc.out);
      if (dot(inward, fc.out) < 0.9999 || Math.abs(k) < 0.2) continue;
      const s = -dot(sub(ref[0], fc.a), fc.out) / k;
      const u = normalize(sub(fc.b, fc.a));
      const p = [0, 1].map((i) => dot(sub(ref[i], fc.a), u) + s * dot(dir, u));
      if (Math.min(Math.max(p[0], p[1]), dist(fc.a, fc.b)) - Math.max(Math.min(p[0], p[1]), 0) <= 50) continue;
      shifts.push(s);
    }
  }
  shifts.sort((x, y) => Math.abs(x) - Math.abs(y));
  const pa = f.fa.map((p) => dot(p, dir));
  const pb = f.fb.map((p) => dot(p, dir));
  // торец к торцу — с той стороны, где комната стоит, потом с другой
  const ends = [Math.max(...pa) - Math.min(...pb), Math.min(...pa) - Math.max(...pb)].sort((x, y) => Math.abs(x) - Math.abs(y));
  for (const s of [...shifts, ...ends]) if (!blocked(plan, at(s))) return at(s);
  return null;
}

/** Насколько стена b не на линии a: поперёк, мм (по выбранным граням); null — не параллельны. */
export function lineGap(v: Variant, a: Id, b: Id, face: LineOptions['face']): number | null {
  const f = facesOf(v, a, b, face, inwardOf(v, b));
  if (!f) return null;
  const dir = normalize(sub(f.fa[1], f.fa[0]));
  if (Math.abs(cross(dir, normalize(sub(f.fb[1], f.fb[0])))) > 1e-3) return null;
  return Math.abs(cross(dir, sub(f.fb[0], f.fa[0])));
}

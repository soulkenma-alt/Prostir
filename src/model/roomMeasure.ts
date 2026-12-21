// Обмер помещения (20.12.2026): новые места углов чистового контура → стены плана. Стены стоят своей гранью на новых
// сторонах (толщина и сдвиг от грани прежние), общие с соседями стены едут парой; углы комнаты закрепляются такими, какие получились.
import { getDerived, type NamedRoom } from '../geometry/derived';
import { partnersOf } from '../geometry/walls/pairs';
import { simplifyPolygon } from '../geometry/polygon';
import { roomAt } from '../geometry/walls/rooms';
import { add, cross, dist, dot, normalize, perp, scale, sub } from '../geometry/vec';
import { moveNodes, settle, type EditResult } from './ops';
import type { Id, Point, Variant } from './types';

/** Углы комнаты, как их меряют: почти прямые продолжения (грани расходятся до 3 мм) — одна сторона. Первый угол (А) — левый верхний. */
export function roomCorners(room: Pick<NamedRoom, 'contour'>): Point[] {
  const p = simplifyPolygon(room.contour, 3);
  const k = p.reduce((b, q, i) => (q.x + q.y < p[b].x + p[b].y - 1 ? i : b), 0);
  return [...p.slice(k), ...p.slice(0, k)];
}

interface Line {
  a: Point;
  u: Point;
  n: Point;
  len: number;
}
const lineOf = (a: Point, b: Point): Line => {
  const u = normalize(sub(b, a));
  return { a, u, n: perp(u), len: dist(a, b) };
};
const offset = (l: Line, p: Point) => dot(sub(p, l.a), l.n);
const shifted = (l: Line, o: number): Line => ({ ...l, a: add(l.a, scale(l.n, o)) });
const meet = (p: Line, q: Line): Point | null => {
  const k = cross(p.u, q.u);
  return Math.abs(k) < 0.05 ? null : add(p.a, scale(p.u, cross(sub(q.a, p.a), q.u) / k));
};

/** Какой стороне контура принадлежит каждая стена комнаты. */
export function wallsOfSides(v: Variant, room: NamedRoom, corners: Point[]): Id[][] {
  const geom = getDerived(v).geom;
  const out: Id[][] = corners.map(() => []);
  const lines = corners.map((a, i) => lineOf(a, corners[(i + 1) % corners.length]));
  for (const s of room.sides) {
    const g = geom.walls.get(s.wallId);
    if (!g) continue;
    const f = s.side === 'max' ? g.maxFace : g.minFace;
    const u = normalize(sub(f[1], f[0]));
    let best = -1;
    let bd = 8; // грани разных стен одной стороны расходятся до 3 мм
    lines.forEach((l, i) => {
      if (Math.abs(cross(u, l.u)) > 0.05) return;
      const d = Math.max(Math.abs(offset(l, f[0])), Math.abs(offset(l, f[1])));
      const t = f.map((p) => dot(sub(p, l.a), l.u));
      if (Math.min(Math.max(...t), l.len) - Math.max(Math.min(...t), 0) < 0.5) return;
      if (d < bd) [best, bd] = [i, d];
    });
    if (best >= 0 && !out[best].includes(s.wallId)) out[best].push(s.wallId);
  }
  return out;
}

/** Стороны, чья стена общая с соседней комнатой (пара стен или одна стена на двоих). */
export function sharedSides(v: Variant, room: NamedRoom, corners: Point[]): boolean[] {
  const sides = getDerived(v).roomSides;
  return wallsOfSides(v, room, corners).map((ids) => ids.some((id) => partnersOf(v, id).length > 0 || (sides.get(id)?.min && sides.get(id)?.max)));
}

/** Комната принимает форму с углами target (в том же порядке, что roomCorners). */
export function reshapeRoom(v: Variant, room: NamedRoom, target: Point[]): EditResult {
  const from = roomCorners(room);
  const n = from.length;
  if (target.length !== n) return { variant: v, error: 'Комната изменилась — откройте обмер ещё раз' };
  const old = from.map((a, i) => lineOf(a, from[(i + 1) % n]));
  const neu = target.map((a, i) => lineOf(a, target[(i + 1) % n]));
  const moved = old.map((l, i) => dist(from[i], target[i]) > 0.01 || dist(from[(i + 1) % n], target[(i + 1) % n]) > 0.01 || Math.abs(cross(l.u, neu[i].u)) > 1e-9);
  const bySide = wallsOfSides(v, room, from);
  if (bySide.some((ids) => !ids.length)) return { variant: v, error: 'Нельзя: не у каждой стороны комнаты нашлась стена' };

  // узлы и стороны, стенам которых (или их парам у соседей) они принадлежат
  const sidesOf = new Map<Id, Set<number>>();
  bySide.forEach((ids, i) => {
    for (const id of new Set(ids.flatMap((x) => [x, ...partnersOf(v, x)]))) {
      const w = v.walls[id];
      if (!w) continue;
      for (const k of [w.startNodeId, w.endNodeId]) sidesOf.set(k, (sidesOf.get(k) ?? new Set()).add(i));
    }
  });

  // узлы своих стен комнаты; узел только у стены соседа сдвигается вместе с парой поперёк, размеры соседа вдоль стены прежние
  const own = new Set(bySide.flat().flatMap((id) => (v.walls[id] ? [v.walls[id].startNodeId, v.walls[id].endNodeId] : [])));
  const moves: Record<Id, Point> = {};
  const cornerNodes = new Set<Id>();
  for (const [id, set] of sidesOf) {
    const p = v.nodes[id];
    if (!p) continue;
    const list = [...set];
    const i = list[0];
    let j = list.find((k) => Math.abs(cross(old[k].u, old[i].u)) > 0.05);
    if (j === undefined && own.has(id)) {
      // конец стены у угла, не соединённый узлом (примыкание к грани): второй линией — соседняя сторона
      const end = dist(p, from[i]) <= dist(p, from[(i + 1) % n]) ? i : (i + 1) % n;
      const side = end === i ? (i - 1 + n) % n : (i + 1) % n;
      const sin = Math.abs(cross(old[side].u, old[i].u));
      if (sin > 0.05 && dist(p, from[end]) <= (Math.abs(offset(old[i], p)) + Math.abs(offset(old[side], p))) / sin + 1 && Math.abs(offset(old[side], p)) <= 1000) j = side;
    }
    if (j !== undefined) {
      const at = (Math.abs(i - j) === 1 ? Math.max(i, j) : 0) % n;
      if (dist(p, from[at]) < 1500) cornerNodes.add(id);
      if (!moved[i] && !moved[j]) continue;
      const q = meet(shifted(neu[i], offset(old[i], p)), shifted(neu[j], offset(old[j], p)));
      if (q) moves[id] = q;
      continue;
    }
    if (!moved[i]) continue;
    // примыкание чужой стены в середине или дальний конец длинной стены — ближайшая точка новой линии
    const l = shifted(neu[i], offset(old[i], p));
    moves[id] = add(l.a, scale(l.u, dot(sub(p, l.a), l.u)));
  }

  const roomsBefore = getDerived(v).rooms.length;
  let next = settle(moveNodes(v, moves));
  const c = target.reduce((s, p) => ({ x: s.x + p.x / n, y: s.y + p.y / n }), { x: 0, y: 0 });
  const d = getDerived(next);
  const same = d.rooms.find((r) => r.labelId && r.labelId === room.labelId) ?? (roomAt(d.rooms, room.labelPoint) as NamedRoom | null) ?? (roomAt(d.rooms, c) as NamedRoom | null);
  if (!same || d.rooms.length !== roomsBefore) return { variant: v, error: 'Нельзя: при такой форме комната задевает соседние стены' };
  // углы на местах: проверяем, что чистовой контур прошёл через каждую новую вершину
  const off = Math.max(...target.map((p) => Math.min(...same.contour.map((q) => dist(p, q)))));
  if (off > 1.5) return { variant: v, error: `Нельзя: стены не дают точную форму (расходится на ${Math.round(off)} мм) — мешают примыкающие стены` };

  // угол держит получившуюся величину (решение: 90° в обмеренной комнате не навязываем)
  const nodes = { ...next.nodes };
  for (const id of cornerNodes) if (own.has(id) && nodes[id]) nodes[id] = { ...nodes[id], lock: 'on' };
  next = { ...next, nodes };
  return { variant: next };
}

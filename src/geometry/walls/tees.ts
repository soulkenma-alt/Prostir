// Т-стык по грани: конец стены стоит на грани другой стены (не на её опорной линии). В данных стены не режутся —
// та стена остаётся целой; для поиска комнат конец связывается с её опорной линией невидимой перемычкой.
import type { Id, Point, Variant, Wall, WallNode } from '../../model/types';
import { isSolidWall } from '../../model/wallKind';
import { wallOffsets } from './joints';
import { lineIntersection, projectOnSegment } from '../segment';
import { add, cross, dist, dot, normalize, perp, scale, sub } from '../vec';

export interface FaceTee {
  /** Конец стены, стоящий на грани. */
  nodeId: Id;
  /** Стена, на грани которой он стоит. */
  wallId: Id;
  /** Стена, которой принадлежит конец. */
  endWallId: Id;
  /** Какая грань: min / max (как в wallOffsets). */
  side: 'min' | 'max';
  /** Расстояние вдоль стены от её начала, мм. */
  s: number;
  /** Точка на опорной линии, куда идёт перемычка (по ходу стены). */
  at: Point;
}

/** Допуск «конец на грани», мм. */
const ON_FACE = 2;
const LINK = 'tee~';

/** Концы стен, стоящие на гранях других стен (под углом к ним, не вдоль). */
export function faceTees(v: Variant): FaceTee[] {
  const solid = Object.values(v.walls).filter((w) => isSolidWall(w) && v.nodes[w.startNodeId] && v.nodes[w.endNodeId]);
  const at = new Map<Id, Wall[]>();
  for (const w of Object.values(v.walls)) {
    for (const n of [w.startNodeId, w.endNodeId]) {
      const list = at.get(n);
      if (list) list.push(w);
      else at.set(n, [w]);
    }
  }
  const out: FaceTee[] = [];
  for (const [n, ws] of at) {
    if (ws.length !== 1 || !isSolidWall(ws[0]) || !v.nodes[n]) continue;
    const ew = ws[0];
    const p = v.nodes[n];
    const far = v.nodes[ew.startNodeId === n ? ew.endNodeId : ew.startNodeId];
    if (!far || dist(p, far) < 1) continue;
    const dir = normalize(sub(p, far));
    for (const h of solid) {
      if (h.id === ew.id) continue;
      const a = v.nodes[h.startNodeId];
      const b = v.nodes[h.endNodeId];
      const L = dist(a, b);
      if (L < 1) continue;
      const u = normalize(sub(b, a));
      const s = dot(sub(p, a), u);
      if (s < -0.5 || s > L + 0.5) continue;
      if (Math.abs(cross(dir, u)) < 0.2) continue; // вдоль грани — это соседняя комната, не стык
      const o = dot(sub(p, a), perp(u));
      const [oMin, oMax] = wallOffsets(h);
      let side: 'min' | 'max' | null = null;
      if (Math.abs(oMin) > ON_FACE && Math.abs(o - oMin) <= ON_FACE) side = 'min';
      else if (Math.abs(oMax) > ON_FACE && Math.abs(o - oMax) <= ON_FACE) side = 'max';
      if (!side) continue;
      const x = lineIntersection(p, dir, a, sub(b, a));
      const onRef = x && projectOnSegment(x, a, b).dist < 0.5 ? x : add(a, scale(u, Math.min(L, Math.max(0, s))));
      out.push({ nodeId: n, wallId: h.id, endWallId: ew.id, side, s, at: onRef });
      break;
    }
  }
  return out;
}

/**
 * Вариант для поиска комнат: стены со стыками по грани разрезаны (части — «id~k»), концы связаны с опорной линией
 * перемычками «tee~<узел>» нулевой толщины. null — стыков по грани нет.
 */
export function withTeeLinks(v: Variant): Variant | null {
  const tees = faceTees(v);
  if (!tees.length) return null;
  const nodes: Record<Id, WallNode> = { ...v.nodes };
  const walls: Record<Id, Wall> = { ...v.walls };
  tees.forEach((t, k) => {
    // стена могла уже разрезаться другим стыком — берём часть, на которой точка
    const host = Object.values(walls).find(
      (w) => (w.id === t.wallId || w.id.startsWith(`${t.wallId}~`)) && projectOnSegment(t.at, nodes[w.startNodeId], nodes[w.endNodeId]).dist < 0.5,
    );
    if (!host) return;
    const A = nodes[host.startNodeId];
    const B = nodes[host.endNodeId];
    let pid: Id;
    if (dist(A, t.at) < 1) pid = host.startNodeId;
    else if (dist(B, t.at) < 1) pid = host.endNodeId;
    else {
      pid = `${LINK}${t.nodeId}`;
      nodes[pid] = { id: pid, x: t.at.x, y: t.at.y };
      walls[host.id] = { ...host, endNodeId: pid };
      const part = `${t.wallId}~${k}`;
      walls[part] = { ...host, id: part, startNodeId: pid };
    }
    const lid = `${LINK}${t.nodeId}`;
    walls[lid] = { id: lid, startNodeId: t.nodeId, endNodeId: pid, thickness: 0, kind: 'virtual', alignment: 'center', height: host.height };
  });
  return { ...v, nodes, walls };
}

/** Стена данных по id из варианта с перемычками: часть «id~k» → id, перемычка → null. */
export function teeOrigin(id: Id): Id | null {
  if (id.startsWith(LINK)) return null;
  const k = id.indexOf('~');
  return k < 0 ? id : id.slice(0, k);
}

/**
 * Стена, к грани которой примыкает конец, сдвинулась или стала другой толщины — конец едет за гранью
 * (то же место вдоль стены, та же грань).
 */
export function followTees(before: Variant, after: Variant): Variant {
  let nodes: Record<Id, WallNode> | null = null;
  for (const t of faceTees(before)) {
    const h0 = before.walls[t.wallId];
    const h = after.walls[t.wallId];
    const n0 = before.nodes[t.nodeId];
    const n = after.nodes[t.nodeId];
    if (!h || !n || !h0 || h === h0 && after.nodes[h.startNodeId] === before.nodes[h.startNodeId] && after.nodes[h.endNodeId] === before.nodes[h.endNodeId]) continue;
    if (n.x !== n0.x || n.y !== n0.y) continue; // конец уже двигали в этой правке
    const a = after.nodes[h.startNodeId];
    const b = after.nodes[h.endNodeId];
    if (!a || !b) continue;
    const L = dist(a, b);
    if (L < 1) continue;
    const u = normalize(sub(b, a));
    const [oMin, oMax] = wallOffsets(h);
    const p = add(add(a, scale(u, Math.min(L, Math.max(0, t.s)))), scale(perp(u), t.side === 'min' ? oMin : oMax));
    if (dist(p, n) < 1e-6) continue;
    nodes ??= { ...after.nodes };
    nodes[t.nodeId] = { ...n, x: p.x, y: p.y };
  }
  return nodes ? { ...after, nodes } : after;
}

/**
 * Грани, на которых стоят концы стен (для подрезки конца вдоль грани): узел → линия грани.
 * Работает и для варианта с перемычками (там узел связан перемычкой с опорной линией).
 */
export function teeFaceLines(v: Variant): Map<Id, { p: Point; u: Point }> {
  const out = new Map<Id, { p: Point; u: Point }>();
  const faceLine = (h: Wall, near: Point) => {
    const a = v.nodes[h.startNodeId];
    const b = v.nodes[h.endNodeId];
    const u = normalize(sub(b, a));
    const n = perp(u);
    const o = dot(sub(near, a), n);
    const [oMin, oMax] = wallOffsets(h);
    const off = Math.abs(o - oMin) < Math.abs(o - oMax) ? oMin : oMax;
    return { p: add(a, scale(n, off)), u };
  };
  const links = Object.values(v.walls).filter((w) => w.id.startsWith(LINK));
  if (links.length) {
    for (const l of links) {
      const host = Object.values(v.walls).find((w) => w.id !== l.id && isSolidWall(w) && (w.startNodeId === l.endNodeId || w.endNodeId === l.endNodeId));
      if (host) out.set(l.startNodeId, faceLine(host, v.nodes[l.startNodeId]));
    }
    return out;
  }
  for (const t of faceTees(v)) {
    const h = v.walls[t.wallId];
    if (h) out.set(t.nodeId, faceLine(h, v.nodes[t.nodeId]));
  }
  return out;
}

export const isTeeLink = (id: Id) => id.startsWith(LINK);

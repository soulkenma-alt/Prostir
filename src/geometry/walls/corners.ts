// Углы комнат и их фиксация на 90°: какие углы закреплены и как двигать узлы, не ломая прямые углы.
import type { Id, Point, Variant, Wall } from '../../model/types';
import { lineIntersection } from '../segment';
import { add, dist, dot, len, normalize, scale, sub , cross , perp } from '../vec';
import { faceTees, teeFaceLines } from './tees';
import { isSolidWall } from '../../model/wallKind';

export interface Corner {
  nodeId: Id;
  /** Две стены угла и их дальние концы. */
  walls: [Wall, Wall];
  ends: [Id, Id];
  angleDeg: number;
  right: boolean;
  locked: boolean;
  /** Направления стен из узла (единичные). */
  dirs: [Point, Point];
  /** Угол примыкания: конец стены на грани другой стены (walls[1] — та стена, ends[1] — её конец по направлению dirs[1]). */
  tee?: boolean;
}

const RIGHT_EPS = 1e-3; // |cos| — около 0,06°

/** Стены узла (условные границы не считаются — они не держат угол). */
function realWalls(v: Variant, nodeId: Id): Wall[] {
  return Object.values(v.walls).filter((w) => isSolidWall(w) && (w.startNodeId === nodeId || w.endNodeId === nodeId));
}

const other = (w: Wall, id: Id) => (w.startNodeId === id ? w.endNodeId : w.startNodeId);

/** Углы — узлы ровно с двумя стенами. Закреплён: вручную 'on' (любой угол) или прямой угол при включённой общей фиксации. */
export function corners(v: Variant, lock90: boolean): Map<Id, Corner> {
  const out = new Map<Id, Corner>();
  for (const n of Object.values(v.nodes)) {
    const ws = realWalls(v, n.id);
    if (ws.length !== 2) continue;
    const ends: [Id, Id] = [other(ws[0], n.id), other(ws[1], n.id)];
    const a = v.nodes[ends[0]];
    const b = v.nodes[ends[1]];
    if (!a || !b) continue;
    const u1 = normalize(sub(a, n));
    const u2 = normalize(sub(b, n));
    const c = dot(u1, u2);
    const right = Math.abs(c) < RIGHT_EPS;
    const locked = n.lock === 'on' || (n.lock !== 'off' && lock90 && right);
    out.set(n.id, { nodeId: n.id, walls: [ws[0], ws[1]], ends, angleDeg: (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI, right, locked, dirs: [u1, u2] });
  }
  // угол примыкания (конец на грани другой стены) — тоже угол: закрепляется, держит 90° при фиксации
  for (const t of faceTees(v)) {
    const n = v.nodes[t.nodeId];
    const w = v.walls[t.endWallId];
    const h = v.walls[t.wallId];
    if (!n || !w || !h || out.has(n.id)) continue;
    const far = other(w, n.id);
    const u1 = normalize(sub(v.nodes[far], n));
    const hu = normalize(sub(v.nodes[h.endNodeId], v.nodes[h.startNodeId]));
    // сторона стены-хозяина — к её концу (постоянно, чтобы угол больше 90° не превращался в меньший)
    const toEnd = true;
    const u2 = hu;
    const c = dot(u1, u2);
    const right = Math.abs(c) < RIGHT_EPS;
    const locked = n.lock === 'on' || (n.lock !== 'off' && lock90 && right);
    out.set(n.id, {
      nodeId: n.id,
      walls: [w, h],
      ends: [far, toEnd ? h.endNodeId : h.startNodeId],
      angleDeg: (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI,
      right,
      locked,
      dirs: [u1, u2],
      tee: true,
    });
  }
  return out;
}

/**
 * Узлы, где держатся углы. Углы (2 стены) — по закреплению. При общей фиксации 90° ещё и прямые продолжения стены
 * (180°: стена, разделённая узлом или примыканием, остаётся прямой) и узлы примыканий (3+ стен) с прямыми углами.
 */
export function lockedCorners(v: Variant, lock90: boolean): Set<Id> {
  const s = new Set<Id>();
  for (const c of corners(v, lock90).values()) if (c.locked) s.add(c.nodeId);
  if (!lock90) {
    for (const n of Object.values(v.nodes)) if (n.lock === 'on' && realWalls(v, n.id).length >= 3) s.add(n.id);
    return s;
  }
  for (const n of Object.values(v.nodes)) {
    if (s.has(n.id) || n.lock === 'off') continue;
    const ws = realWalls(v, n.id);
    if (ws.length < 2) continue;
    if (n.lock === 'on' || junctionPairs(v, n.id, ws).length) s.add(n.id);
  }
  return s;
}

/** Пары стен узла под прямым углом или на одной прямой (их взаимный угол держится при фиксации 90°). */
export function junctionPairs(v: Variant, nodeId: Id, ws: Wall[] = realWalls(v, nodeId)): [Wall, Wall][] {
  const n = v.nodes[nodeId];
  const out: [Wall, Wall][] = [];
  const dirs = ws.map((w) => normalize(sub(v.nodes[other(w, nodeId)], n)));
  for (let i = 0; i < ws.length; i++) {
    for (let j = i + 1; j < ws.length; j++) {
      const c = dot(dirs[i], dirs[j]);
      if (Math.abs(c) < RIGHT_EPS || c < -1 + 1e-6) out.push([ws[i], ws[j]]);
    }
  }
  return out;
}

/** Стены узла без условных границ. */
export function nodeWalls(v: Variant, nodeId: Id): Wall[] {
  return realWalls(v, nodeId);
}

/**
 * Перемещение узлов с сохранением закреплённых углов (первое приближение; точно — `solveMoves` в constraints.ts).
 * Сосед X сдвигаемого узла N, если угол в X закреплён, скользит по линии своей второй стены
 * так, чтобы стена N–X сохранила направление — угол в X прежний. Так прямоугольник
 * при перетаскивании угла остаётся прямоугольником.
 * Перетаскиваемый закреплённый угол без подвижных соседей удерживается на дуге (для 90° — окружность Фалеса).
 */
/** «На одной прямой» для подстройки соседей: |sin| угла (≈0,1°). */
const STRAIGHT = 2e-3;

export function constrainedMoves(
  v: Variant,
  moves: Record<Id, Point>,
  locked: Set<Id>,
  fixed: Set<Id> = new Set(),
): Record<Id, Point> {
  const result: Record<Id, Point> = { ...moves };
  const queue = Object.keys(moves);
  const adjusted = new Set<Id>();
  let faces: Map<Id, { p: Point; u: Point }> | null = null;
  for (let guard = 0; queue.length && guard < 200; guard++) {
    const nId = queue.shift()!;
    const nNew = result[nId];
    for (const w of realWalls(v, nId)) {
      const xId = other(w, nId);
      if (result[xId] || fixed.has(xId)) continue;
      // 🔒 длина: стена переносится целиком (направление и длина те же)
      if (w.lockLength) {
        const x = v.nodes[xId];
        const xNew = add(x, sub(nNew, v.nodes[nId]));
        if (dist(xNew, x) < 1e-6) continue;
        result[xId] = xNew;
        adjusted.add(xId);
        queue.push(xId);
        continue;
      }
      // свободный конец стены у закреплённого угла едет вместе с узлом (угол держится, стена не поворачивается);
      // стоит на грани другой стены — скользит по этой грани
      if (locked.has(nId) && realWalls(v, xId).length === 1) {
        const x = v.nodes[xId];
        const shift = sub(nNew, v.nodes[nId]);
        faces ??= teeFaceLines(v);
        const face = faces.get(xId);
        const hit = face ? lineIntersection(nNew, sub(x, v.nodes[nId]), face.p, face.u) : null;
        const xNew = hit ?? add(x, shift);
        if (dist(xNew, x) < 1e-6) continue;
        result[xId] = xNew;
        adjusted.add(xId);
        continue;
      }
      // X подстраивается, если угол в X закреплён или закреплён угол самого N (иначе стена N–X повернулась бы)
      if (!locked.has(xId) && !locked.has(nId)) continue;
      const xw = realWalls(v, xId);
      // стена N–X продолжается прямо через X (прямая стена с примыканиями): вся прямая сдвигается поперёк вместе с N,
      // X остаётся на своей примыкающей стене (она удлиняется / укорачивается)
      {
        const x = v.nodes[xId];
        const ux = normalize(sub(x, v.nodes[nId]));
        const farPos = (ww: Wall) => v.nodes[other(ww, xId)];
        const cont = len(ux) ? xw.find((ww) => ww.id !== w.id && Math.abs(cross(normalize(sub(farPos(ww), x)), ux)) < STRAIGHT && dot(sub(farPos(ww), x), ux) > 0) : undefined;
        if (cont) {
          const branches = xw.filter((ww) => ww.id !== w.id && ww.id !== cont.id);
          const nrm = perp(ux);
          const off = dot(sub(nNew, v.nodes[nId]), nrm);
          if (Math.abs(off) < 1e-6) continue;
          const shifted = add(x, scale(nrm, off));
          let xNew = shifted;
          // одно примыкание — X остаётся на нём; несколько — прямая просто сдвигается
          if (branches.length === 1) {
            const bId = other(branches[0], xId);
            const yb = result[bId] ?? v.nodes[bId];
            xNew = lineIntersection(shifted, ux, yb, sub(x, v.nodes[bId])) ?? shifted;
          }
          if (dist(xNew, x) < 1e-6) continue;
          result[xId] = xNew;
          adjusted.add(xId);
          queue.push(xId);
          continue;
        }
      }
      // X — на второй стене (2 стены) или на прямой из двух стен (Т-стык, N–X — примыкание): X скользит по ней
      const rest = xw.filter((ww) => ww.id !== w.id);
      const x = v.nodes[xId];
      if (rest.length === 2) {
        const d0 = normalize(sub(v.nodes[other(rest[0], xId)], x));
        const d1 = normalize(sub(v.nodes[other(rest[1], xId)], x));
        if (!(Math.abs(cross(d0, d1)) < STRAIGHT && dot(d0, d1) < 0)) continue;
      } else if (rest.length !== 1) continue;
      const yId = other(rest[0], xId);
      const y0 = v.nodes[yId];
      const y = result[yId] ?? (rest.length === 2 && result[other(rest[1], xId)] ? add(y0, sub(result[other(rest[1], xId)], v.nodes[other(rest[1], xId)])) : y0);
      // линия второй стены X–Y сохраняет направление и проходит через Y; стена N–X — своё направление
      const dir = normalize(sub(x, y0));
      if (len(dir) === 0) continue;
      const nx = sub(x, v.nodes[nId]);
      // две стены на одной прямой (прямая стена через узел): точку пересечения не найти — узел X не трогаем
      // (раньше он проецировался прямо в перетаскиваемый узел и стена схлопывалась)
      if (len(nx) > 1e-9 && Math.abs(cross(normalize(nx), dir)) < STRAIGHT) continue;
      const hit = len(nx) > 1e-9 ? lineIntersection(nNew, nx, y, dir) : null;
      const xNew = hit ?? add(y, scale(dir, dot(sub(nNew, y), dir)));
      if (dist(xNew, x) < 1e-6) continue;
      result[xId] = xNew;
      adjusted.add(xId);
      queue.push(xId);
    }
  }
  // один перетаскиваемый закреплённый угол, соседи не подстроились — держим угол на дуге (90° — окружность Фалеса);
  // при правке с опорной точкой (длина, угол) узел ставится точно — дуга не нужна
  const ids = Object.keys(moves);
  if (ids.length === 1 && fixed.size === 0 && locked.has(ids[0]) && adjusted.size === 0) {
    const ws = realWalls(v, ids[0]);
    if (ws.length === 2) {
      const a = v.nodes[other(ws[0], ids[0])];
      const b = v.nodes[other(ws[1], ids[0])];
      const p0 = v.nodes[ids[0]];
      const theta = Math.acos(Math.max(-1, Math.min(1, dot(normalize(sub(a, p0)), normalize(sub(b, p0))))));
      const ab = dist(a, b);
      if (ab > 1e-6 && theta > 1e-3 && theta < Math.PI - 1e-3) {
        // центр дуги — на серединном перпендикуляре к AB, с той стороны, где угол
        const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const nrm = normalize({ x: -(b.y - a.y), y: b.x - a.x });
        const side = Math.sign(dot(sub(p0, m), nrm)) || 1;
        const c = add(m, scale(nrm, (side * ab) / (2 * Math.tan(theta))));
        const r = ab / (2 * Math.sin(theta));
        const p = result[ids[0]];
        const d = sub(p, c);
        if (len(d) > 1e-6) result[ids[0]] = add(c, scale(normalize(d), r));
      }
    }
  }
  return result;
}

/**
 * Перенос стены параллельно себе на delta: концы с закреплённым углом скользят по своим
 * вторым стенам (угол не меняется), свободные концы сдвигаются на delta.
 */
export function wallShiftMoves(v: Variant, wallId: Id, delta: Point, locked: Set<Id>): Record<Id, Point> {
  const w = v.walls[wallId];
  const a = v.nodes[w.startNodeId];
  const b = v.nodes[w.endNodeId];
  const dir = sub(b, a);
  const pa = add(a, delta);
  const out: Record<Id, Point> = {};
  for (const id of [w.startNodeId, w.endNodeId]) {
    const n = v.nodes[id];
    let p = add(n, delta);
    if (locked.has(id)) {
      const ws = realWalls(v, id).filter((x) => x.id !== wallId);
      if (ws.length === 1) {
        const y = v.nodes[other(ws[0], id)];
        const hit = lineIntersection(pa, dir, y, sub(n, y));
        if (hit) p = hit;
      }
    }
    out[id] = p;
  }
  return out;
}

/** Поворот стены угла так, чтобы угол стал ровно 90° (крутится более короткая стена вокруг угла). */
export function squareCorner(v: Variant, nodeId: Id): Record<Id, Point> | null {
  const ws = realWalls(v, nodeId);
  if (ws.length !== 2) return null;
  const n = v.nodes[nodeId];
  const [e1, e2] = [other(ws[0], nodeId), other(ws[1], nodeId)];
  const p1 = v.nodes[e1];
  const p2 = v.nodes[e2];
  const l1 = dist(n, p1);
  const l2 = dist(n, p2);
  // крутим короткую стену: её конец ставим перпендикулярно длинной, сохраняя длину и сторону
  const [keep, turn, turnLen] = l1 >= l2 ? [p1, e2, l2] : [p2, e1, l1];
  const u = normalize(sub(keep, n));
  const t = v.nodes[turn];
  const side = Math.sign(u.x * (t.y - n.y) - u.y * (t.x - n.x)) || 1;
  const perpDir = { x: -u.y * side, y: u.x * side };
  return { [turn]: add(n, scale(perpDir, turnLen)) };
}

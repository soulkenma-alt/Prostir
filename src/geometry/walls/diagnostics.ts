// Диагностика геометрии стен (в списке ⚠): микрозазоры, разрывы, дубли, висящие концы.
// У каждой — место на плане и, если можно, «Исправить».
import { isSolidWall } from '../../model/wallKind';
import { faceTees } from './tees';
import { shiftedWalls } from './pairs';
import type { Id, Point, Variant, Wall } from '../../model/types';
import { wallOffsets } from './joints';
import { projectOnSegment, segmentIntersection } from '../segment';
import { add, cross, dist, dot, normalize, perp, scale, sub } from '../vec';

export type DiagKind = 'gap' | 'break' | 'duplicate' | 'dangling' | 'tiny' | 'shifted';

export interface Diagnostic {
  key: string;
  kind: DiagKind;
  message: string;
  /** Где показать. */
  at: Point;
  wallIds: Id[];
  /** Исправление: свободный конец nodeId → в точку target (узел или стена); дубль — удалить removeWallId. */
  nodeId?: Id;
  target?: Point;
  removeWallId?: Id;
  /** Сдвинутые стены: стену shiftWallId сдвинуть на delta (тела совпадут). */
  shiftWallId?: Id;
  delta?: Point;
  /** Подпись кнопки «Исправить». */
  fix?: string;
}

/** До скольки мм — микрозазор (на глаз не видно), до скольки — разрыв. */
export const GAP_MAX = 20;
export const BREAK_MAX = 300;
/** Стена короче — крошечная (обрывок). */
export const TINY_MAX = 5;
/** Насколько далеко ищем стену по ходу висящего конца. */
const REACH = 2000;

const fmt = (x: number) => String(Math.round(x));

export function diagnose(v: Variant): Diagnostic[] {
  const walls = Object.values(v.walls).filter((w) => isSolidWall(w) && v.nodes[w.startNodeId] && v.nodes[w.endNodeId]);
  const degree = new Map<Id, number>();
  for (const w of walls) for (const n of [w.startNodeId, w.endNodeId]) degree.set(n, (degree.get(n) ?? 0) + 1);
  const P = (id: Id) => v.nodes[id];
  const out: Diagnostic[] = [];
  // зазор между двумя свободными концами показываем один раз
  const linked = new Set<string>();
  // конец на грани другой стены — соединён (стык по грани)
  const onFace = new Set(faceTees(v).map((t) => t.nodeId));

  // крошечные стены (обрывки от правок): на глаз не видны, мешают углам и привязкам
  const tiny = new Set<Id>();
  for (const w of walls) {
    const L = dist(P(w.startNodeId), P(w.endNodeId));
    if (L >= TINY_MAX) continue;
    tiny.add(w.id);
    out.push({
      key: `diag-tiny-${w.id}`,
      kind: 'tiny',
      message: `Крошечная стена: ${L < 1 ? 'меньше 1' : fmt(L)} мм`,
      at: P(w.startNodeId),
      wallIds: [w.id],
      removeWallId: w.id,
      fix: 'Удалить',
    });
  }

  // свободные концы: рядом другой узел или стена — зазор / разрыв, иначе висящий конец
  for (const w of walls) {
    if (tiny.has(w.id)) continue;
    for (const atStart of [true, false]) {
      const n = atStart ? w.startNodeId : w.endNodeId;
      if (degree.get(n) !== 1 || onFace.has(n)) continue;
      const far = atStart ? w.endNodeId : w.startNodeId;
      const p = P(n);
      let best: { d: number; q: Point; wallId?: Id; nodeId?: Id } | null = null;
      for (const [id, deg] of degree) {
        if (id === n || id === far || !deg) continue;
        const d = dist(p, P(id));
        if (!best || d < best.d - 1) best = { d, q: P(id), nodeId: id };
      }
      for (const o of walls) {
        if (o.id === w.id || o.startNodeId === n || o.endNodeId === n) continue;
        const pr = projectOnSegment(p, P(o.startNodeId), P(o.endNodeId));
        // в узел (если почти там же) — лучше, чем в середину стены
        if (!best || pr.dist < best.d - 1) best = { d: pr.dist, q: pr.point, wallId: o.id };
      }
      if (best && best.d <= BREAK_MAX) {
        if (linked.has(`${n}|${best.nodeId}`)) continue;
        if (best.nodeId) linked.add(`${best.nodeId}|${n}`);
        const gap = best.d <= GAP_MAX;
        out.push({
          key: `diag-${gap ? 'gap' : 'break'}-${n}`,
          kind: gap ? 'gap' : 'break',
          message: gap
            ? `Микрозазор ${fmt(best.d)} мм: стена не соединена с соседней — комната может не замкнуться`
            : `Разрыв ${fmt(best.d)} мм между стенами`,
          at: p,
          wallIds: best.wallId ? [w.id, best.wallId] : [w.id],
          nodeId: n,
          target: best.q,
          fix: 'Соединить',
        });
        continue;
      }
      // висящий конец: по ходу стены — ближайшая стена
      const u = normalize(sub(p, P(far)));
      const ray = add(p, scale(u, REACH));
      let hit: { t: number; q: Point } | null = null;
      for (const o of walls) {
        if (o.id === w.id) continue;
        const h = segmentIntersection(p, ray, P(o.startNodeId), P(o.endNodeId));
        if (h && h.t > 1e-6 && (!hit || h.t < hit.t)) hit = { t: h.t, q: h.point };
      }
      out.push({
        key: `diag-dangling-${n}`,
        kind: 'dangling',
        message: hit ? `Висящий конец стены: до стены ${fmt(dist(p, hit.q))} мм` : 'Висящий конец стены (ни с чем не соединён)',
        at: p,
        wallIds: [w.id],
        ...(hit ? { nodeId: n, target: hit.q, fix: 'Довести до стены' } : {}),
      });
    }
  }

  // дубли: опорные линии на одной прямой, участки и тела наложены
  const seg = (w: Wall) => ({ a: P(w.startNodeId), b: P(w.endNodeId) });
  for (let i = 0; i < walls.length; i++) {
    const w1 = walls[i];
    const s1 = seg(w1);
    const L1 = dist(s1.a, s1.b);
    if (L1 < 1) continue;
    const u = normalize(sub(s1.b, s1.a));
    const nrm = perp(u);
    for (let j = i + 1; j < walls.length; j++) {
      const w2 = walls[j];
      const s2 = seg(w2);
      const L2 = dist(s2.a, s2.b);
      if (L2 < 1) continue;
      const u2 = normalize(sub(s2.b, s2.a));
      if (Math.abs(cross(u, u2)) > 1e-3) continue;
      if (Math.abs(dot(sub(s2.a, s1.a), nrm)) > 1 || Math.abs(dot(sub(s2.b, s1.a), nrm)) > 1) continue;
      const t0 = Math.min(dot(sub(s2.a, s1.a), u), dot(sub(s2.b, s1.a), u));
      const t1 = Math.max(dot(sub(s2.a, s1.a), u), dot(sub(s2.b, s1.a), u));
      const overlap = Math.min(L1, t1) - Math.max(0, t0);
      if (overlap <= 1) continue;
      // тела по одну сторону опорной линии
      const [a0, a1] = wallOffsets(w1);
      const same = dot(u, u2) > 0;
      const [b0, b1] = same ? wallOffsets(w2) : [-wallOffsets(w2)[1], -wallOffsets(w2)[0]];
      if (Math.min(a1, b1) - Math.max(a0, b0) <= 1) continue;
      const [short, long] = L1 <= L2 ? [w1, w2] : [w2, w1];
      const contained = overlap >= Math.min(L1, L2) - 1;
      const mid = add(s1.a, scale(u, (Math.max(0, t0) + Math.min(L1, t1)) / 2));
      out.push({
        key: `diag-dup-${short.id}-${long.id}`,
        kind: 'duplicate',
        message: `Стена нарисована дважды: участок ${fmt(overlap)} мм`,
        at: mid,
        wallIds: [short.id, long.id],
        ...(contained ? { removeWallId: short.id, fix: 'Удалить лишнюю' } : {}),
      });
    }
  }
  // стены налезают друг на друга со сдвигом (общая стена нарисована неточно): двигаются порознь, «Совместить»
  for (const s of shiftedWalls(v)) {
    const la = dist(P(v.walls[s.a].startNodeId), P(v.walls[s.a].endNodeId));
    const lb = dist(P(v.walls[s.b].startNodeId), P(v.walls[s.b].endNodeId));
    // двигаем незакреплённую (без 🔒 длины и закреплённых вручную углов), при равенстве — более короткую
    const pinned = (id: Id) => {
      const w = v.walls[id];
      return (w.lockLength ? 1 : 0) + (P(w.startNodeId).lock === 'on' ? 1 : 0) + (P(w.endNodeId).lock === 'on' ? 1 : 0);
    };
    const pa = pinned(s.a);
    const pb = pinned(s.b);
    const [id, k] = pb < pa || (pb === pa && lb <= la) ? [s.b, 1] : [s.a, -1];
    out.push({
      key: `diag-shift-${s.a}-${s.b}`,
      kind: 'shifted',
      message: `Стены соседних комнат сдвинуты на ${fmt(Math.abs(s.shift))} мм (налезают на ${fmt(s.overlap)} мм) — не общая стена`,
      at: s.at,
      wallIds: [s.a, s.b],
      shiftWallId: id,
      delta: scale(s.n, k * s.shift),
      fix: 'Совместить',
    });
  }
  return out;
}

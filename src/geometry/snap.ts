import type { Id, Point, Variant } from '../model/types';
import { getDerived } from './derived';
import { pointInPolygon } from './polygon';
import { lineIntersection, projectOnSegment } from './segment';
import { add, angleOf, cross, dist, dot, fromAngle, len, midpoint, normalize, scale, sub } from './vec';
import { isSolidWall } from '../model/wallKind';

/** corner — наружный угол стены (вершина её контура). */
export type SnapKind = 'node' | 'corner' | 'midpoint' | 'wall' | 'angle' | 'grid' | 'none';

export interface SnapResult {
  point: Point;
  kind: SnapKind;
  nodeId?: Id;
  wallId?: Id;
  /** Направляющая для отрисовки (луч привязки к углу). */
  guide?: { from: Point; to: Point };
}

export interface SnapOptions {
  grid: boolean;
  gridStep: number;
  angle: boolean;
  objects: boolean;
  /** Допуск захвата, мм (обычно пиксели / масштаб). */
  tolerance: number;
  /** Точка, от которой идёт текущий отрезок (для привязки к углам). */
  anchor?: Point | null;
  excludeNodes?: Set<Id>;
  excludeWalls?: Set<Id>;
}

const ANGLE_STEP = Math.PI / 4;
const ANGLE_TOLERANCE = (8 * Math.PI) / 180;

export function snapToGrid(p: Point, step: number): Point {
  return { x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step };
}

/** Направление, округлённое до ближайших 45°. */
export function quantizeDirection(d: Point): Point {
  const a = Math.round(angleOf(d) / ANGLE_STEP) * ANGLE_STEP;
  const r = fromAngle(a);
  // убираем погрешность cos/sin для осевых направлений
  return { x: Math.abs(r.x) < 1e-12 ? 0 : r.x, y: Math.abs(r.y) < 1e-12 ? 0 : r.y };
}

/** Линия стены под курсором: опорная (wallId — конец соединится со стеной) или противоположная грань. */
interface WallLine {
  wallId?: Id;
  a: Point;
  b: Point;
  on: Point;
}

/**
 * Стена «под курсором»: опорная линия в пределах допуска или курсор внутри толщины стены.
 * Внутри толщины выбирается ближняя линия: опорная — новая стена соединится (Т-стык);
 * другая грань — от неё начинается соседняя комната (общая стена — две совпавшие стены).
 * `measure` — своя оценка линии (меньше — лучше; null — линия не подходит) и точка на ней.
 */
function wallUnder(
  raw: Point,
  v: Variant,
  opt: SnapOptions,
  measure: (l: WallLine) => { d: number; on: Point } | null = (l) => ({ d: dist(raw, l.on), on: l.on }),
): WallLine | null {
  let best: WallLine | null = null;
  let bestD = Infinity;
  const take = (l: WallLine): void => {
    const m = measure(l);
    if (m && m.d < bestD) {
      bestD = m.d;
      best = { ...l, on: m.on };
    }
  };
  const geom = getDerived(v).geom.walls;
  for (const w of Object.values(v.walls)) {
    if (opt.excludeWalls?.has(w.id)) continue;
    const a = v.nodes[w.startNodeId];
    const b = v.nodes[w.endNodeId];
    if (!a || !b) continue;
    const pr = projectOnSegment(raw, a, b);
    const gw = geom.get(w.id);
    const inside = w.kind !== 'virtual' && !!gw && pointInPolygon(raw, gw.polygon);
    if (!inside) {
      if (pr.dist <= opt.tolerance) take({ wallId: w.id, a, b, on: pr.point });
      continue;
    }
    const lines: WallLine[] = [{ wallId: w.id, a, b, on: pr.point }];
    for (const [fa, fb] of [gw!.minFace, gw!.maxFace]) {
      // грань, совпадающая с опорной линией, уже есть
      if (projectOnSegment(fa, a, b).dist < 0.5 && projectOnSegment(fb, a, b).dist < 0.5) continue;
      lines.push({ a: fa, b: fb, on: projectOnSegment(raw, fa, fb).point });
    }
    for (const l of lines) take(l);
  }
  return best;
}

export function snapPoint(raw: Point, v: Variant, opt: SnapOptions): SnapResult {
  const tol = opt.tolerance;

  if (opt.objects) {
    let bestNode: Id | null = null;
    let bestD = tol;
    for (const n of Object.values(v.nodes)) {
      if (opt.excludeNodes?.has(n.id)) continue;
      const d = dist(raw, n);
      if (d <= bestD) {
        bestD = d;
        bestNode = n.id;
      }
    }
    if (bestNode) {
      const n = v.nodes[bestNode];
      return { point: { x: n.x, y: n.y }, kind: 'node', nodeId: bestNode };
    }
    // наружные углы стен (вершины контура) — чтобы ставить угол к углу
    let corner: Point | null = null;
    bestD = tol;
    for (const gw of getDerived(v).geom.walls.values()) {
      if (gw.wall.kind === 'virtual' || opt.excludeWalls?.has(gw.wall.id)) continue;
      for (const p of gw.polygon) {
        const d = dist(raw, p);
        if (d <= bestD) {
          bestD = d;
          corner = p;
        }
      }
    }
    if (corner) return { point: { x: corner.x, y: corner.y }, kind: 'corner' };
    let bestMid: { p: Point; wallId: Id } | null = null;
    bestD = tol;
    for (const w of Object.values(v.walls)) {
      if (opt.excludeWalls?.has(w.id)) continue;
      const a = v.nodes[w.startNodeId];
      const b = v.nodes[w.endNodeId];
      if (!a || !b) continue;
      const m = midpoint(a, b);
      const d = dist(raw, m);
      if (d <= bestD) {
        bestD = d;
        bestMid = { p: m, wallId: w.id };
      }
    }
    if (bestMid) return { point: bestMid.p, kind: 'midpoint', wallId: bestMid.wallId };
  }

  if (opt.angle && opt.anchor) {
    const d = sub(raw, opt.anchor);
    const l = len(d);
    if (l > 1e-6) {
      const a = angleOf(d);
      const qa = Math.round(a / ANGLE_STEP) * ANGLE_STEP;
      if (Math.abs(a - qa) <= ANGLE_TOLERANCE) {
        const dir = quantizeDirection(d);
        let length = l * Math.cos(a - qa);
        if (opt.grid) length = Math.max(opt.gridStep, Math.round(length / opt.gridStep) * opt.gridStep);
        const point = add(opt.anchor, scale(dir, length));
        // луч упирается в стену рядом с курсором: точка — на её опорной линии (не по сетке рядом — иначе зазор и стены не соединены)
        // из линий стены берётся первая, которую встречает луч (изнутри комнаты — опорная, конец не проходит сквозь стену)
        const anchor = opt.anchor;
        const reach = Math.max(4 * tol, dist(point, raw) + tol);
        const alongRay = (l: WallLine): { d: number; on: Point } | null => {
          const x = lineIntersection(anchor, dir, l.a, sub(l.b, l.a));
          if (!x) return null;
          const t = dot(sub(x, anchor), dir);
          if (t <= 1 || projectOnSegment(x, l.a, l.b).dist >= 0.5 || dist(x, raw) > reach) return null;
          return { d: t, on: x };
        };
        const hit = opt.objects ? (wallUnder(raw, v, opt, alongRay) ?? wallUnder(point, v, opt, alongRay)) : null;
        if (hit) return { point: hit.on, kind: 'wall', ...(hit.wallId ? { wallId: hit.wallId } : {}), guide: { from: anchor, to: hit.on } };
        return {
          point,
          kind: 'angle',
          guide: { from: opt.anchor, to: add(opt.anchor, scale(dir, length + 4 * tol)) },
        };
      }
    }
  }

  if (opt.objects) {
    const best = wallUnder(raw, v, opt);
    // На стене удобно попадать в сетку вдоль неё — оставляем точную проекцию на опорную линию.
    if (best) return { point: best.on, kind: 'wall', ...(best.wallId ? { wallId: best.wallId } : {}) };
  }

  if (opt.grid) return { point: snapToGrid(raw, opt.gridStep), kind: 'grid' };
  return { point: raw, kind: 'none' };
}

/**
 * Конец новой стены у грани другой стены (до 5 мм — магнитное выравнивание могло сдвинуть), а сама новая стена подходит
 * под углом — конец ставится точно на эту грань (стык по грани: та стена не режется, комната замыкается).
 * На опорной линии или вдоль грани (соседняя комната) — без изменений. from — соседняя точка новой стены.
 */
export function ontoNearFace(v: Variant, end: Point, from: Point): Point {
  const d = sub(end, from);
  if (len(d) < 1) return end;
  const dir = normalize(d);
  let best: Point | null = null;
  let bestD = 5;
  for (const gw of getDerived(v).geom.walls.values()) {
    const w = gw.wall;
    if (!isSolidWall(w)) continue;
    const a = v.nodes[w.startNodeId];
    const b = v.nodes[w.endNodeId];
    if (!a || !b) continue;
    // уже на опорной линии чужой стены — обычный стык
    if (projectOnSegment(end, a, b).dist < 0.5 && dist(end, a) > 0.5 && dist(end, b) > 0.5) return end;
    const u = normalize(sub(b, a));
    if (Math.abs(cross(dir, u)) < 0.2) continue;
    for (const [fa, fb] of [gw.minFace, gw.maxFace]) {
      if (projectOnSegment(fa, a, b).dist < 0.5 && projectOnSegment(fb, a, b).dist < 0.5) continue; // грань = опорная линия
      const pr = projectOnSegment(end, fa, fb);
      if (pr.dist > bestD) continue;
      const x = lineIntersection(from, dir, fa, sub(fb, fa));
      if (!x || projectOnSegment(x, fa, fb).dist > 0.5) continue;
      bestD = pr.dist;
      best = x;
    }
  }
  return best ?? end;
}

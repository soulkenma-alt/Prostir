import type { Id, Point } from '../../model/types';
import type { WallGeometry } from './joints';
import { bounds, pointInPolygon } from '../polygon';
import { segmentIntersection } from '../segment';
import { add, cross, dist, dot, lerp, normalize, perp, scale, sub } from '../vec';
import { isSolidWall } from '../../model/wallKind';

export interface VisibleFaces {
  min: [Point, Point][];
  max: [Point, Point][];
  /** Видимые части торцов: свободный конец, ступенька толщины в стыке двух участков. */
  caps: [Point, Point][];
}

type Box = ReturnType<typeof bounds>;

const cache = new WeakMap<WallGeometry, Map<Id, VisibleFaces>>();

/**
 * Видимые части граней и торцов стен. Если стены двух комнат легли одна на другую
 * (общая стена), часть грани оказывается внутри соседней стены — её не рисуем,
 * и совпавшие стены выглядят как одна (по большей толщине). Торец в стыке виден только там,
 * где за ним нет соседней стены, — так рисуется ступенька, когда толщина меняется вдоль стены.
 * Границы видимых частей точные: по пересечениям с контурами соседних стен.
 */
export function visibleFaceSegments(g: WallGeometry): Map<Id, VisibleFaces> {
  const hit = cache.get(g);
  if (hit) return hit;

  const polys: { id: Id | null; poly: Point[]; box: Box }[] = [];
  for (const gw of g.walls.values()) if (isSolidWall(gw.wall)) polys.push({ id: gw.wall.id, poly: gw.polygon, box: bounds(gw.polygon) });
  for (const h of g.hubs) polys.push({ id: null, poly: h.polygon, box: bounds(h.polygon) });

  const parts = (a: Point, b: Point, out: Point, self: Id): [Point, Point][] => {
    const L = dist(a, b);
    if (L < 1e-6) return [];
    const box = bounds([a, b]);
    const near = polys.filter(
      (q) => q.id !== self && q.box.minX <= box.maxX + 1 && q.box.maxX >= box.minX - 1 && q.box.minY <= box.maxY + 1 && q.box.maxY >= box.minY - 1,
    );
    if (near.length === 0) return [[a, b]];
    const u = scale(sub(b, a), 1 / L);
    // точки, где видимость может смениться: пересечения с контурами и их вершины на отрезке
    const ts = [0, 1];
    for (const q of near) {
      for (let i = 0; i < q.poly.length; i++) {
        const p = q.poly[i];
        const hitSeg = segmentIntersection(a, b, p, q.poly[(i + 1) % q.poly.length]);
        if (hitSeg) ts.push(hitSeg.t);
        const t = dot(sub(p, a), u);
        if (t > 0 && t < L && Math.abs(cross(u, sub(p, a))) < 0.01) ts.push(t / L);
      }
    }
    ts.sort((x, y) => x - y);
    const result: [Point, Point][] = [];
    for (let i = 0; i + 1 < ts.length; i++) {
      const t0 = Math.max(0, Math.min(1, ts[i]));
      const t1 = Math.max(0, Math.min(1, ts[i + 1]));
      if ((t1 - t0) * L < 0.01) continue;
      // точка чуть снаружи от грани: если она внутри другой стены — эта часть грани скрыта
      const probe = add(lerp(a, b, (t0 + t1) / 2), scale(out, 0.5));
      if (near.some((q) => pointInPolygon(probe, q.poly))) continue;
      const p0 = lerp(a, b, t0);
      const p1 = lerp(a, b, t1);
      const last = result[result.length - 1];
      if (last && dist(last[1], p0) < 1e-6) last[1] = p1;
      else result.push([p0, p1]);
    }
    return result;
  };

  const map = new Map<Id, VisibleFaces>();
  for (const gw of g.walls.values()) {
    const u = normalize(sub(gw.b, gw.a));
    const nrm = normalize(perp(u));
    const [s0, s1] = [gw.minFace[0], gw.maxFace[0]];
    const [e0, e1] = [gw.minFace[1], gw.maxFace[1]];
    // наружу от торца: нормаль к торцу, направленная от тела стены
    const outOf = (p: Point, q: Point, inside: Point): Point => {
      const n = normalize(perp(sub(q, p)));
      return dot(n, sub(inside, p)) > 0 ? scale(n, -1) : n;
    };
    const mid = lerp(lerp(s0, s1, 0.5), lerp(e0, e1, 0.5), 0.5);
    map.set(gw.wall.id, {
      min: parts(gw.minFace[0], gw.minFace[1], scale(nrm, -1), gw.wall.id),
      max: parts(gw.maxFace[0], gw.maxFace[1], nrm, gw.wall.id),
      caps: [...parts(s0, s1, outOf(s0, s1, mid), gw.wall.id), ...parts(e0, e1, outOf(e0, e1, mid), gw.wall.id)],
    });
  }
  cache.set(g, map);
  return map;
}

/** Части отрезка вне тел стен (точно, по пересечениям с гранями) — пунктир границы идёт от грани до грани. */
export function outsideWalls(g: WallGeometry, a: Point, b: Point): [Point, Point][] {
  const polys = [...g.walls.values()].filter((w) => isSolidWall(w.wall)).map((w) => w.polygon);
  const ts = [0, 1];
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const hit = segmentIntersection(a, b, poly[i], poly[(i + 1) % poly.length]);
      if (hit) ts.push(Math.min(1, Math.max(0, hit.t)));
    }
  }
  ts.sort((x, y) => x - y);
  const out: [Point, Point][] = [];
  for (let i = 0; i + 1 < ts.length; i++) {
    if (ts[i + 1] - ts[i] < 1e-9) continue;
    const m = lerp(a, b, (ts[i] + ts[i + 1]) / 2);
    if (polys.some((poly) => pointInPolygon(m, poly))) continue;
    const p0 = lerp(a, b, ts[i]);
    const p1 = lerp(a, b, ts[i + 1]);
    const last = out[out.length - 1];
    if (last && dist(last[1], p0) < 1e-6) last[1] = p1;
    else out.push([p0, p1]);
  }
  return out;
}

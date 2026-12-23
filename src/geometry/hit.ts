import { nearestEdge } from './kitchen/countertop';
import type { Id, Point, Variant } from '../model/types';
import { boxPolygon } from './walls/boxes';
import { inFurniture } from './furniture/furnitureShape';
import { doorDrawing } from './walls/doors';
import { allOpenings, wallPoint } from './walls/openings';
import { holeDepthRange } from './walls/wallCuts';
import { midpoint } from './vec';
import type { WallGeometry } from './walls/joints';
import { pointInPolygon } from './polygon';
import { projectOnSegment } from './segment';
import { dist } from './vec';

export function hitNode(v: Variant, p: Point, tol: number, only?: Set<Id>): Id | null {
  let best: Id | null = null;
  let bestD = tol;
  for (const n of Object.values(v.nodes)) {
    if (only && !only.has(n.id)) continue;
    const d = dist(p, n);
    if (d <= bestD) {
      bestD = d;
      best = n.id;
    }
  }
  return best;
}

export function hitWall(g: WallGeometry, p: Point, tol: number): Id | null {
  let best: Id | null = null;
  let bestD = Infinity;
  for (const gw of g.walls.values()) {
    if (pointInPolygon(p, gw.polygon)) return gw.wall.id;
    const d = projectOnSegment(p, gw.a, gw.b).dist - gw.wall.thickness / 2;
    if (d <= tol && d < bestD) {
      bestD = d;
      best = gw.wall.id;
    }
  }
  return best;
}

/** Проём под точкой: вырез в стене или сектор открывания двери. */
export function hitOpening(v: Variant, g: WallGeometry, p: Point, tol: number): Id | null {
  const all = allOpenings(v, g);
  // ниша — первой, но только на своей глубине у грани: под окном она занимает лишь край стены, остальное — окно (22.12.2026)
  for (const og of all) {
    if (og.opening.cut?.kind !== 'recess') continue;
    const [t0, t1] = holeDepthRange(og);
    const m = Math.min(tol, 60);
    const q = [wallPoint(og, og.s0, t0 - m), wallPoint(og, og.s1, t0 - m), wallPoint(og, og.s1, t1 + m), wallPoint(og, og.s0, t1 + m)];
    if (pointInPolygon(p, q)) return og.opening.id;
  }
  for (const og of all) {
    if (pointInPolygon(p, og.cut)) return og.opening.id;
    const c = midpoint(og.cut[0], og.cut[2]);
    if (dist(p, c) < tol) return og.opening.id;
    for (const part of og.parts) {
      if (part.kind === 'door' && doorDrawing(og, part).zones.some((z) => pointInPolygon(p, z))) return og.opening.id;
    }
  }
  return null;
}

/** Короб под точкой. */
/** Короб под точкой: внутри контура или у его границы (tol). */
export function hitBox(v: Variant, p: Point, tol = 0): Id | null {
  for (const b of Object.values(v.boxes ?? {})) if (pointInPolygon(p, boxPolygon(b))) return b.id;
  if (tol > 0) for (const b of Object.values(v.boxes ?? {})) if (nearestEdge({ points: boxPolygon(b) }, p).d <= tol) return b.id;
  return null;
}

/** Верхний предмет мебели под точкой (верхние шкафы — поверх нижних). */
export function hitFurniture(v: Variant, p: Point): Id | null {
  const items = Object.values(v.furniture).sort((a, b) => b.elevation - a.elevation);
  for (const f of items) if (inFurniture(f, p)) return f.id;
  return null;
}

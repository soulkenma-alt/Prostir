import { getDerived } from '../geometry/derived';
import { hitWall } from '../geometry/hit';
import { faceRange, openingDimSide } from '../geometry/walls/openings';
import { dot, normalize, sub } from '../geometry/vec';
import { openingTotalWidth } from '../model/items';
import { formatLength } from '../model/units';
import type { Id, LengthUnit, Opening, Point, Variant } from '../model/types';
import type { OverlayLabel } from '../store/editor';
import { isSolidWall } from '../model/wallKind';

export type OpeningShape = Pick<Opening, 'kind' | 'width' | 'balconyDoor' | 'swing'>;

export interface OpeningPlacement {
  wallId: Id;
  offset: number;
  /** Грань, по которой считаются привязки. */
  f0: number;
  f1: number;
  s0: number;
  s1: number;
}

/**
 * Положение проёма под курсором: стена под курсором (или заданная),
 * край проёма — с шагом сетки от угла, либо ровно по центру участка стены.
 */
export function placeOpening(
  v: Variant,
  world: Point,
  shape: OpeningShape,
  opts: { tol: number; grid: boolean; step: number; wallId?: Id },
): OpeningPlacement | null {
  const d = getDerived(v);
  const wallId = opts.wallId ?? hitWall(d.geom, world, opts.tol);
  if (!wallId) return null;
  const gw = d.geom.walls.get(wallId);
  // в условной границе проёмов нет
  if (!gw || !isSolidWall(gw.wall)) return null;
  const dir = normalize(sub(gw.b, gw.a));
  const total = openingTotalWidth(shape);
  const side = openingDimSide(shape, d.roomSides.get(wallId));
  const [f0, f1] = faceRange({ wall: gw, dir }, side);
  const s = dot(sub(world, gw.a), dir);
  let s0 = s - total / 2;
  const centered = (f0 + f1) / 2 - total / 2;
  if (Math.abs(s0 - centered) <= opts.tol) s0 = centered;
  else if (opts.grid) s0 = f0 + Math.round((s0 - f0) / opts.step) * opts.step;
  if (f1 - f0 >= total) s0 = Math.min(Math.max(s0, f0), f1 - total);
  else s0 = centered;
  return { wallId, offset: s0 + total / 2, f0, f1, s0, s1: s0 + total };
}

/** Подписи «до угла — ширина — до угла» для предпросмотра. */
export function placementLabels(v: Variant, p: OpeningPlacement, unit: LengthUnit): OverlayLabel[] {
  const gw = getDerived(v).geom.walls.get(p.wallId);
  if (!gw) return [];
  const dir = normalize(sub(gw.b, gw.a));
  const at = (s: number): Point => ({ x: gw.a.x + dir.x * s, y: gw.a.y + dir.y * s });
  const angle = Math.atan2(dir.y, dir.x);
  const out: OverlayLabel[] = [];
  if (p.s0 - p.f0 > 1) out.push({ at: at((p.f0 + p.s0) / 2), text: formatLength(p.s0 - p.f0, unit), angle });
  out.push({ at: at((p.s0 + p.s1) / 2), text: formatLength(p.s1 - p.s0, unit), angle });
  if (p.f1 - p.s1 > 1) out.push({ at: at((p.s1 + p.f1) / 2), text: formatLength(p.f1 - p.s1, unit), angle });
  return out;
}

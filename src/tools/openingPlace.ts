import { openingSpan } from '../geometry/walls/roomSpan';
import { wallOffsets } from '../geometry/walls/joints';
import { getDerived } from '../geometry/derived';
import { hitWall } from '../geometry/hit';
import { openingSnapLines, snapToLines } from '../geometry/walls/openingSnap';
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
  /** Где проём может стоять: своя стена (её часть). */
  w0: number;
  w1: number;
  s0: number;
  s1: number;
  /** Прилип к другому проёму, мебели, радиатору: линия поперёк стены и точка источника. */
  guide?: { from: Point; to: Point; ref: Point };
}

/**
 * Положение проёма под курсором: стена под курсором (или заданная),
 * край проёма — с шагом сетки от угла, либо ровно по центру участка стены.
 */
export function placeOpening(
  v: Variant,
  world: Point,
  shape: OpeningShape,
  opts: { tol: number; grid: boolean; step: number; wallId?: Id; /** Привязка к соседним проёмам и мебели; except — сам переносимый. */ snap?: boolean; except?: Id },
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
  // проём не выходит за свою стену (часть стены), а расстояния — до видимых углов комнаты
  const [w0, w1] = faceRange({ wall: gw, dir }, side);
  const [oMin, oMax] = wallOffsets(gw.wall);
  const at0 = Math.min(Math.max(dot(sub(world, gw.a), dir), w0 + 1), w1 - 1);
  const [f0, f1] = openingSpan(d, { wall: gw, dir, n: { x: -dir.y, y: dir.x }, s0: at0, s1: at0, oMin, oMax }, side);
  const s = dot(sub(world, gw.a), dir);
  let s0 = s - total / 2;
  const centered = (f0 + f1) / 2 - total / 2;
  const near = opts.snap ? snapToLines(s0, total, openingSnapLines(v, wallId, opts.except), opts.tol) : null;
  if (near) s0 = near.s0;
  else if (Math.abs(s0 - centered) <= opts.tol) s0 = centered;
  else if (opts.grid) s0 = f0 + Math.round((s0 - f0) / opts.step) * opts.step;
  const [c0, c1] = [Math.max(w0, f0), Math.min(w1, f1)];
  if (c1 - c0 >= total) s0 = Math.min(Math.max(s0, c0), c1 - total);
  else s0 = (c0 + c1) / 2 - total / 2;
  let guide: OpeningPlacement['guide'];
  if (near && Math.abs(near.s0 - s0) < 0.5) {
    const n = { x: -dir.y, y: dir.x };
    const at = (t: number): Point => ({ x: gw.a.x + dir.x * near.at + n.x * t, y: gw.a.y + dir.y * near.at + n.y * t });
    const ts = [...gw.polygon, near.line.ref].map((q) => dot(sub(q, gw.a), n));
    guide = { from: at(Math.min(...ts) - 150), to: at(Math.max(...ts) + 150), ref: near.line.ref };
  }
  return { wallId, offset: s0 + total / 2, f0, f1, w0: c0, w1: c1, s0, s1: s0 + total, ...(guide ? { guide } : {}) };
}

/** Розовая направляющая привязки — для оверлея. */
export const placementGuide = (p: OpeningPlacement) => (p.guide ? { alignGuides: [{ from: p.guide.from, to: p.guide.to }], alignTargets: [p.guide.ref] } : {});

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

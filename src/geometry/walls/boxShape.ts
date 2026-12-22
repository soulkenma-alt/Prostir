// Правка формы короба: тот же механизм, что у столешницы (вершины, стороны, углы 90° держатся).
import type { Countertop, DuctBox, Point } from '../../model/types';
import { boxPolygon } from './boxes';
import { ctInsertVertex, ctMoveEdge, ctMoveVertex, ctRemoveVertex, ctSetEdgeLength, type CtEdit } from '../kitchen/countertop';
import { signedArea } from '../polygon';

/** Контур короба как «столешница» без закреплённых сторон — для общих функций правки. */
function asShape(b: DuctBox): Countertop {
  const points = boxPolygon(b);
  return { id: b.id, name: b.name, points, thickness: 0, elevation: 0, edgeLocks: points.map(() => ({})), cornerLocks: points.map(() => null), cutouts: [] };
}

/** Короб в виде многоугольника (прямоугольный превращается в произвольный с теми же углами). */
export function boxAsPoly(b: DuctBox): DuctBox {
  if (b.shape === 'poly') return b;
  const pts = boxPolygon(b);
  return { ...b, shape: 'poly', points: signedArea(pts) < 0 ? [...pts].reverse() : pts };
}

const result = (b: DuctBox, r: CtEdit): DuctBox | { error: string } => ('error' in r ? r : { ...boxAsPoly(b), points: r.points });

export const boxMoveVertex = (b: DuctBox, i: number, p: Point, lock90: boolean) => result(b, ctMoveVertex(asShape(boxAsPoly(b)), i, p, lock90));
export const boxMoveEdge = (b: DuctBox, k: number, offset: number, lock90: boolean) => result(b, ctMoveEdge(asShape(boxAsPoly(b)), k, offset, lock90));
export const boxSetEdgeLength = (b: DuctBox, k: number, length: number, lock90: boolean) =>
  result(b, ctSetEdgeLength(asShape(boxAsPoly(b)), k, length, lock90));

export function boxInsertVertex(b: DuctBox, k: number, p: Point): DuctBox {
  const pb = boxAsPoly(b);
  return { ...pb, points: ctInsertVertex(asShape(pb), k, p).points };
}

export function boxRemoveVertex(b: DuctBox, i: number): DuctBox | null {
  const pb = boxAsPoly(b);
  const r = ctRemoveVertex(asShape(pb), i);
  return r ? { ...pb, points: r.points } : null;
}

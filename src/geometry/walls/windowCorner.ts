// Угловое остекление и витраж на всю стену (21.12.2026).
import type { Id, Opening, Point, Variant } from '../../model/types';
import { glazingOf } from '../../model/windowLayout';
import type { WallGeometry } from './joints';
import { faceRange, openingGeom, wallPoint, type CornerJoin, type OpeningGeom } from './openings';
import { lineIntersection } from '../segment';
import { cross, dot, sub } from '../vec';

/** Окно доходит до угла: край блока у конца грани со стороны комнаты (допуск 20 мм). */
const TOUCH = 20;
/** Стойка в углу, мм. */
export const CORNER_POST = 70;

/** Плоскость стекла: середина рамы в толще стены (тонкая стена — середина стены). */
export const glassT = (og: OpeningGeom): number => (og.block ? (og.block[0] + og.block[1]) / 2 : (og.oMin + og.oMax) / 2);

/**
 * Окна двух стен, сходящихся в узле, оба дошли до угла — стекло без простенка: стёкла продолжаются до пересечения,
 * угол стены вырезается на высоте окна, в углу — стойка. Считается в getDerived после сторон комнат.
 */
export function windowCorners(v: Variant, g: WallGeometry): Map<Id, { start?: CornerJoin; end?: CornerJoin }> {
  const out = new Map<Id, { start?: CornerJoin; end?: CornerJoin }>();
  const byNode = new Map<Id, { og: OpeningGeom; atStart: boolean }[]>();
  for (const o of Object.values(v.openings)) {
    if (o.kind !== 'window') continue;
    const og = openingGeom(g, o);
    if (!og) continue;
    const [f0, f1] = faceRange(og, og.inside);
    const w = og.wall.wall;
    for (const atStart of [true, false]) {
      if (atStart ? og.s0 - f0 > TOUCH : f1 - og.s1 > TOUCH) continue;
      const node = atStart ? w.startNodeId : w.endNodeId;
      const list = byNode.get(node) ?? [];
      list.push({ og, atStart });
      byNode.set(node, list);
    }
  }
  for (const list of byNode.values()) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const A = list[i];
        const B = list[j];
        if (A.og.wall.wall.id === B.og.wall.wall.id || Math.abs(cross(A.og.dir, B.og.dir)) < 0.3) continue;
        const pa = wallPoint(A.og, 0, glassT(A.og));
        const pb = wallPoint(B.og, 0, glassT(B.og));
        const P = lineIntersection(pa, A.og.dir, pb, B.og.dir);
        if (!P) continue;
        const join = (X: typeof A, other: typeof A): CornerJoin | null => {
          const s = dot(sub(P, X.og.wall.a), X.og.dir);
          const edge = X.atStart ? X.og.s0 : X.og.s1;
          const ext = X.atStart ? edge - s : s - edge;
          // стёкла сходятся снаружи угла комнаты (обычный выпуклый угол), не дальше толщины стены
          if (ext < -1 || ext > 1500) return null;
          const poly = X.og.wall.polygon;
          const ends = (X.atStart ? [poly[0], poly[3]] : [poly[1], poly[2]]).map((p) => dot(sub(p, X.og.wall.a), X.og.dir));
          const cutS = X.atStart ? Math.min(edge, ...ends) - 1 : Math.max(edge, ...ends) + 1;
          return { glassS: s, cutS, post: P, other: other.og.opening.id, lead: X.og.opening.id < other.og.opening.id };
        };
        const ja = join(A, B);
        const jb = join(B, A);
        if (!ja || !jb) continue;
        const put = (X: typeof A, jn: CornerJoin) => out.set(X.og.opening.id, { ...out.get(X.og.opening.id), [X.atStart ? 'start' : 'end']: jn });
        put(A, ja);
        put(B, jb);
      }
  }
  return out;
}

/** Витраж на всю стену: ширина и положение — по грани стены со стороны комнаты (в записи варианта, следует за стеной). */
export function fitFullWall(v: Variant, g: WallGeometry): Variant {
  let next: Record<Id, Opening> | null = null;
  for (const o of Object.values(v.openings)) {
    if (o.kind !== 'window' || !glazingOf(o).fullWall) continue;
    const og = openingGeom(g, o);
    if (!og) continue;
    const [f0, f1] = faceRange(og, og.inside);
    const width = Math.round(f1 - f0);
    const offset = (f0 + f1) / 2;
    if (width < 300 || (Math.abs(width - o.width) < 0.5 && Math.abs(offset - o.offset) < 0.5)) continue;
    next ??= { ...v.openings };
    next[o.id] = { ...o, width, offset };
  }
  return next ? { ...v, openings: next } : v;
}

export type { CornerJoin };
export const postSquare = (og: OpeningGeom, j: CornerJoin): Point[] => {
  const h = CORNER_POST / 2;
  const u = og.dir;
  const n = og.n;
  return [
    [-h, -h],
    [h, -h],
    [h, h],
    [-h, h],
  ].map(([a, b]) => ({ x: j.post.x + u.x * a + n.x * b, y: j.post.y + u.y * a + n.y * b }));
};

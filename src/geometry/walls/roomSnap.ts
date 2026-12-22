import type { ContactFace } from '../../model/ops';
import type { Point } from '../../model/types';
import { simplifyPolygon } from '../polygon';
import { add, dot, normalize, perp, scale, sub, dist } from '../vec';

export interface RoomSnap {
  delta: Point;
  /** Грани, к которым комната примагнитилась (для подсветки). */
  faces: ContactFace[];
  /** Совмещён угол с углом. */
  corner?: boolean;
}

interface Candidate {
  corr: Point;
  abs: number;
  face: ContactFace;
}

/**
 * Примагничивание переносимой комнаты: её внутренняя грань ложится на наружную грань
 * соседней стены. Поперёк стены положение фиксируется, вдоль — свободно,
 * поэтому комнату можно вести по стене. Дополнительно: второй стык (в углу)
 * и выравнивание концов вдоль стены.
 */
export function snapRoomDelta(
  contour: Point[],
  faces: ContactFace[],
  delta: Point,
  tol: number,
  /** Грани, к которым комната уже прижата: сквозь них не проскочить, только отвести назад или вдоль. */
  sticky: ContactFace[] = [],
  /** Углы переносимой комнаты (внутренние и наружные) и углы неподвижных стен — для привязки «угол к углу». */
  corners: { moving: Point[]; fixed: Point[] } = { moving: [], fixed: [] },
): RoomSnap {
  const poly = simplifyPolygon(contour);
  const edges = poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length];
    return { a, b, inward: normalize(perp(sub(b, a))) };
  });

  // глубина комнаты в направлении v — сколько можно «вдавить» её в стену, прежде чем она проскочит насквозь
  const depth = (v: Point) => {
    const ts = poly.map((p) => dot(p, v));
    return Math.max(...ts) - Math.min(...ts);
  };

  const find = (d: Point, skipNormal?: Point): Candidate | null => {
    let best: Candidate | null = null;
    for (const e of edges) {
      const a = add(e.a, d);
      const b = add(e.b, d);
      for (const f of faces) {
        // грань комнаты смотрит внутрь комнаты, наружная грань стены — в ту же сторону
        if (dot(e.inward, f.out) < 0.999) continue;
        if (skipNormal && Math.abs(dot(f.out, skipNormal)) > 0.01) continue;
        const s = dot(sub(a, f.a), f.out);
        // s > 0 — зазор, s < 0 — комната вдавлена в стену: упор, выталкиваем обратно
        if (s > tol || (s < -0.5 * depth(f.out) && !sticky.includes(f))) continue;
        const dir = normalize(sub(f.b, f.a));
        const fl = dist(f.a, f.b);
        const t0 = dot(sub(a, f.a), dir);
        const t1 = dot(sub(b, f.a), dir);
        if (Math.min(Math.max(t0, t1), fl) - Math.max(Math.min(t0, t1), 0) <= 0) continue;
        if (!best || Math.abs(s) < best.abs) best = { corr: scale(f.out, -s), abs: Math.abs(s), face: f };
      }
    }
    return best;
  };

  const first = find(delta);
  if (!first) {
    // Не прижата ни к одной стене: углы близко — совмещаем угол с углом.
    let best: Point | null = null;
    let bestD = tol;
    for (const m of corners.moving) {
      const q = add(m, delta);
      for (const f of corners.fixed) {
        const dd = dist(q, f);
        if (dd < bestD) {
          bestD = dd;
          best = sub(f, q);
        }
      }
    }
    return { delta: best ? add(delta, best) : delta, faces: [], corner: !!best };
  }
  let d = add(delta, first.corr);

  const second = find(d, first.face.out);
  if (second) return { delta: add(d, second.corr), faces: [first.face, second.face] };

  // Вдоль стены: совместить угол с углом — ближайшее из совпадений наружных или внутренних углов.
  const f = first.face;
  const dir = normalize(sub(f.b, f.a));
  const band = 4 * f.thickness + 1;
  const near = (p: Point) => Math.abs(dot(sub(p, f.a), f.out)) < band;
  const targets: number[] = [];
  for (const g of faces) for (const p of [g.a, g.b]) if (near(p)) targets.push(dot(sub(p, f.a), dir));
  for (const p of corners.fixed) if (near(p)) targets.push(dot(sub(p, f.a), dir));
  let bestShift = 0;
  let bestAbs = tol;
  for (const p of [...poly, ...corners.moving]) {
    const q = add(p, d);
    if (!near(q)) continue; // только углы у стыка
    const t = dot(sub(q, f.a), dir);
    for (const target of targets) {
      const shift = target - t;
      if (Math.abs(shift) < bestAbs) {
        bestAbs = Math.abs(shift);
        bestShift = shift;
      }
    }
  }
  d = add(d, scale(dir, bestShift));
  return { delta: d, faces: [f], corner: bestShift !== 0 };
}

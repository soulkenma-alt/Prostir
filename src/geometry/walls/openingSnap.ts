// Привязки проёма при переносе вдоль стены (22.12.2026): ниша — по центру и краям окна над ней, проём — по соседним проёмам,
// мебели, коробам и радиаторам у этой стены. Координаты — вдоль опорной линии стены.
import type { Id, Point, Variant } from '../../model/types';
import { isPassive } from '../families';
import { pointPos } from '../../model/eng';
import { pointType } from '../../model/engCatalog';
import { getDerived } from '../derived';
import { furniturePieces } from '../furniture/furnitureShape';
import { dot, normalize, perp, sub } from '../vec';
import { boxPolygon } from './boxes';
import { allOpenings } from './openings';

export interface OpeningSnapLine {
  s: number;
  kind: 'edge' | 'center';
  /** Точка источника — от неё направляющая. */
  ref: Point;
}

/** Дальше от стены предмет не в счёт, мм. */
const REACH = 250;

export function openingSnapLines(v: Variant, wallId: Id, except?: Id): OpeningSnapLine[] {
  const d = getDerived(v);
  const gw = d.geom.walls.get(wallId);
  if (!gw) return [];
  const u = normalize(sub(gw.b, gw.a));
  const n = perp(u);
  const S = (p: Point) => dot(sub(p, gw.a), u);
  const T = (p: Point) => dot(sub(p, gw.a), n);
  const ts = gw.polygon.map(T);
  const [t0, t1] = [Math.min(...ts), Math.max(...ts)];
  const out: OpeningSnapLine[] = [];
  const add = (poly: Point[], reach: number) => {
    if (!poly.length) return;
    const tt = poly.map(T);
    if (Math.min(...tt) > t1 + reach || Math.max(...tt) < t0 - reach) return;
    let lo = poly[0];
    let hi = poly[0];
    for (const p of poly) {
      if (S(p) < S(lo)) lo = p;
      if (S(p) > S(hi)) hi = p;
    }
    if (S(hi) < 0 || S(lo) > gw.length) return;
    const mid = { x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2 };
    out.push({ s: S(lo), kind: 'edge', ref: lo }, { s: S(hi), kind: 'edge', ref: hi }, { s: S(mid), kind: 'center', ref: mid });
  };
  for (const og of allOpenings(v, d.geom)) {
    if (og.opening.id === except || Math.abs(dot(og.dir, n)) > 0.02) continue;
    add(og.cut, 0);
    // у окна с балконной дверью — и каждая часть отдельно (радиатор встаёт под оконную)
    if (og.parts.length > 1)
      for (const p of og.parts)
        add(
          [p.s0, p.s1].map((s) => ({ x: og.wall.a.x + og.dir.x * s + og.n.x * ((og.oMin + og.oMax) / 2), y: og.wall.a.y + og.dir.y * s + og.n.y * ((og.oMin + og.oMax) / 2) })),
          0,
        );
  }
  for (const f of Object.values(v.furniture)) {
    // предмет вдоль стены; ковры и шторы не в счёт
    if (isPassive(f) || Math.abs(Math.sin(2 * ((f.rotation * Math.PI) / 180 - Math.atan2(u.y, u.x)))) > 0.04) continue;
    add(furniturePieces(f).flat(), REACH);
  }
  for (const b of Object.values(v.boxes)) add(boxPolygon(b), REACH);
  for (const p of Object.values(v.points ?? {})) {
    const t = pointType(p.type);
    if (t?.system !== 'heat' || !t.size) continue;
    const c = pointPos(v, p);
    const w = (p.size ?? t.size).width / 2;
    add(
      [-w, w].map((k) => ({ x: c.x + u.x * k, y: c.y + u.y * k })),
      REACH,
    );
  }
  return out;
}

/** Сдвинуть блок шириной total (начало s0) к ближайшей линии. Центр к центру — важнее: ниша чуть шире окна иначе ловила бы его край. */
export function snapToLines(s0: number, total: number, lines: OpeningSnapLine[], tol: number): { s0: number; line: OpeningSnapLine; at: number } | null {
  for (const kind of ['center', 'edge'] as const) {
    let best: { s0: number; line: OpeningSnapLine; at: number } | null = null;
    let bd = tol;
    for (const line of lines) {
      if (line.kind !== kind) continue;
      for (const k of kind === 'center' ? [total / 2] : [0, total]) {
        const d = Math.abs(line.s - k - s0);
        if (d < bd) [bd, best] = [d, { s0: line.s - k, line, at: line.s }];
      }
    }
    if (best) return best;
  }
  return null;
}

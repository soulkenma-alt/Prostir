import type { DuctBox, Point } from '../../model/types';
import { footprint } from '../furniture/furniture';
import type { SnapLine } from '../furniture/furnitureSnap';
import { signedArea } from '../polygon';
import { normalize, perp, scale, sub } from '../vec';

/** Короб стоит на полу (тогда его площадь вычитается из комнаты и он мешает напольной мебели). */
export const boxOnFloor = (b: Pick<DuctBox, 'elevation'>) => (b.elevation ?? 0) < 1;

/** Пересекается ли короб по высоте с диапазоном [z0, z1] (высота «до потолка» — до 10 м). */
export function boxOverlapsZ(b: Pick<DuctBox, 'elevation' | 'height'>, z0: number, z1: number): boolean {
  const b0 = b.elevation ?? 0;
  const b1 = b.height === null ? 1e4 : b0 + b.height;
  return Math.min(b1, z1) - Math.max(b0, z0) > 1;
}

/** Контур короба в мировых координатах. */
export function boxPolygon(b: DuctBox): Point[] {
  if (b.shape === 'rect' && b.round)
    return Array.from({ length: ROUND_N }, (_, i) => {
      const a = (i / ROUND_N) * Math.PI * 2;
      return { x: b.x + (b.width / 2) * Math.cos(a), y: b.y + (b.width / 2) * Math.sin(a) };
    });
  return b.shape === 'rect' ? footprint(b) : b.points;
}

/** Круглая колонна — многоугольник из стольких сторон. */
const ROUND_N = 32;

export const BOX_ROLE_NAMES = { box: 'Короб', column: 'Колонна', beam: 'Балка' } as const;
/** Заготовка инструмента «Короб» по виду (типовые, 21.12.2026): короб 300×300, колонна 400×400, балка шириной 200, ниже потолка на 300. */
export const boxTemplateFor = (role?: DuctBox['role']) =>
  role === 'beam'
    ? { role, shape: 'rect' as const, width: 200, depth: 300, height: null }
    : role === 'column'
      ? { role, shape: 'rect' as const, width: 400, depth: 400, height: null, round: false }
      : { shape: 'rect' as const, width: 300, depth: 300, height: null };

export const boxRoleName = (b: Pick<DuctBox, 'role'>): string => BOX_ROLE_NAMES[b.role ?? 'box'];

export function boxArea(b: DuctBox): number {
  return Math.abs(signedArea(boxPolygon(b)));
}

/** Грани коробов как линии привязки: мебель прилипает к коробу, как к стене. */
export function boxSnapLines(boxes: DuctBox[]): SnapLine[] {
  const out: SnapLine[] = [];
  for (const b of boxes) {
    // к круглой колонне мебель прижимается по касательной, а не к граням многоугольника
    const poly = b.round ? footprint(b) : boxPolygon(b);
    // наружная нормаль зависит от направления обхода контура
    const sign = signedArea(poly) > 0 ? -1 : 1;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const c = poly[(i + 1) % poly.length];
      out.push({ a, b: c, out: scale(normalize(perp(sub(c, a))), sign), wall: true });
    }
  }
  return out;
}

/** Препятствия для проверок и расстояний: прямоугольник целиком, у произвольного — его рёбра. */
export function boxObstacles(boxes: DuctBox[]): Point[][] {
  const out: Point[][] = [];
  for (const b of boxes) {
    const poly = boxPolygon(b);
    if (b.shape === 'rect') out.push(poly);
    else
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const c = poly[(i + 1) % poly.length];
        out.push([a, c, c, a]);
      }
  }
  return out;
}

/**
 * Свободные участки отрезка a→b: без частей, к которым вплотную прилегает короб.
 * (Стена 3440 с коробом 1170 в углу → один свободный участок 2270.)
 */
export function freeSegments(a: Point, b: Point, boxes: DuctBox[]): [Point, Point][] {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L < 1e-6 || boxes.length === 0) return [[a, b]];
  const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  const covered: [number, number][] = [];
  for (const box of boxes) {
    const poly = boxPolygon(box);
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      // ребро короба лежит на той же прямой, что и отрезок
      const offP = (p.x - a.x) * -u.y + (p.y - a.y) * u.x;
      const offQ = (q.x - a.x) * -u.y + (q.y - a.y) * u.x;
      if (Math.abs(offP) > 2 || Math.abs(offQ) > 2) continue;
      const t0 = (p.x - a.x) * u.x + (p.y - a.y) * u.y;
      const t1 = (q.x - a.x) * u.x + (q.y - a.y) * u.y;
      const lo = Math.max(0, Math.min(t0, t1));
      const hi = Math.min(L, Math.max(t0, t1));
      if (hi - lo > 1) covered.push([lo, hi]);
    }
  }
  if (covered.length === 0) return [[a, b]];
  covered.sort((x, y) => x[0] - y[0]);
  const out: [Point, Point][] = [];
  const at = (t: number): Point => ({ x: a.x + u.x * t, y: a.y + u.y * t });
  let cur = 0;
  for (const [lo, hi] of covered) {
    if (lo - cur > 1) out.push([at(cur), at(lo)]);
    cur = Math.max(cur, hi);
  }
  if (L - cur > 1) out.push([at(cur), at(L)]);
  return out;
}

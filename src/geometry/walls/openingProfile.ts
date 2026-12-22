// Форма отверстия в плоскости стены (ТЗ 29.11.2026, п. 21): один контур для 3D, развёртки, плана (сечение) и расчётов.
// Оси контура: x — вдоль стены от левого края блока (по направлению стены a → b), y — высота от чистого пола.
import polygonClipping, { type Polygon as PcPolygon } from 'polygon-clipping';
import type { Opening, Point, Variant } from '../../model/types';
import { isSolidWall } from '../../model/wallKind';
import { getDerived } from '../derived';
import { openingGeom } from './openings';

/** Отверстие или ниша (не дверь, не окно, не проход). */
export const isHole = (o: Pick<Opening, 'kind'>): boolean => o.kind === 'hole';
/** Ниша — несквозное отверстие. */
export const isNiche = (o: Pick<Opening, 'kind' | 'cut'>): boolean => o.kind === 'hole' && o.cut?.kind === 'recess';

/** Наименьший остаток стены за нишей, мм: глубже — ниша стала бы сквозной. */
export const NICHE_MIN_BACK = 10;

export type ProfileShape = NonNullable<Opening['profile']>['shape'];
export const PROFILE_NAMES: Record<ProfileShape, string> = { rectangle: 'Прямоугольное', circle: 'Круглое', arch: 'Арочное', polygon: 'Произвольное' };

const rect = (w: number, z0: number, z1: number): Point[] => [
  { x: 0, y: z0 },
  { x: w, y: z0 },
  { x: w, y: z1 },
  { x: 0, y: z1 },
];

/** Верх арки: полуэллипс шириной w и высотой rise над z (против часовой: справа налево). */
function archTop(w: number, z: number, rise: number, n = 24): Point[] {
  const out: Point[] = [];
  for (let k = 0; k <= n; k++) {
    const a = (Math.PI * k) / n;
    out.push({ x: w / 2 + (w / 2) * Math.cos(a), y: z + rise * Math.sin(a) });
  }
  return out;
}

/**
 * Контур проёма в осях стены (против часовой стрелки, без повторной первой точки). Двери и окна — прямоугольник блока;
 * проход — с аркой или скруглением, как в его панели; отверстие — по своей форме.
 */
export function openingOutline(o: Opening): Point[] {
  const w = o.width;
  const z0 = o.kind === 'window' || o.kind === 'hole' ? o.sill : 0;
  const z1 = z0 + o.height;
  if (o.kind === 'passage') {
    if (o.shape === 'arch') {
      const spring = Math.min(Math.max(o.springHeight ?? z1 - w / 2, 0), z1);
      return [{ x: 0, y: 0 }, { x: w, y: 0 }, ...archTop(w, spring, z1 - spring)];
    }
    if (o.shape === 'rounded') {
      const r = Math.max(0, Math.min(o.cornerRadius ?? 150, w / 2, o.height));
      const pts: Point[] = [{ x: 0, y: 0 }, { x: w, y: 0 }];
      const n = 8;
      for (let k = 0; k <= n; k++) {
        const a = ((Math.PI / 2) * k) / n;
        pts.push({ x: w - r + r * Math.cos(a), y: z1 - r + r * Math.sin(a) });
      }
      for (let k = 0; k <= n; k++) {
        const a = Math.PI / 2 + ((Math.PI / 2) * k) / n;
        pts.push({ x: r + r * Math.cos(a), y: z1 - r + r * Math.sin(a) });
      }
      return dedupe(pts);
    }
    return rect(w, 0, z1);
  }
  if (o.kind !== 'hole') return rect(w, z0, z1);
  const p = o.profile ?? { shape: 'rectangle' };
  if (p.shape === 'circle') {
    const n = 48;
    return Array.from({ length: n }, (_, k) => {
      const a = (2 * Math.PI * k) / n - Math.PI / 2;
      return { x: w / 2 + (w / 2) * Math.cos(a), y: z0 + o.height / 2 + (o.height / 2) * Math.sin(a) };
    });
  }
  if (p.shape === 'arch') {
    const rise = Math.max(0, Math.min(p.rise ?? w / 2, o.height));
    return dedupe([{ x: 0, y: z0 }, { x: w, y: z0 }, ...archTop(w, z1 - rise, rise)]);
  }
  if (p.shape === 'polygon' && p.points.length >= 3) {
    const b = bbox(p.points);
    const sx = b.w > 0 ? w / b.w : 1;
    const sy = b.h > 0 ? o.height / b.h : 1;
    const pts = p.points.map((q) => ({ x: (q.x - b.x0) * sx, y: z0 + (q.y - b.y0) * sy }));
    return signedArea(pts) < 0 ? pts.reverse() : pts;
  }
  return rect(w, z0, z1);
}

function dedupe(pts: Point[]): Point[] {
  return pts.filter((p, i) => {
    const q = pts[(i + pts.length - 1) % pts.length];
    return Math.hypot(p.x - q.x, p.y - q.y) > 0.01;
  });
}

export function bbox(pts: Point[]): { x0: number; y0: number; w: number; h: number } {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return { x0, y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
}

export function signedArea(pts: Point[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

/** Горизонтальный срез контура на высоте z: отрезки по x (чётно-нечётное правило). */
export function spansAt(poly: Point[], z: number): [number, number][] {
  const xs: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (a.y <= z !== b.y <= z) xs.push(a.x + ((z - a.y) / (b.y - a.y)) * (b.x - a.x));
  }
  xs.sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 0.5) out.push([xs[i], xs[i + 1]]);
  return out;
}

/** Пересекаются ли отрезки ab и cd (без общих концов). */
function segCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const o = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(a, b, c);
  const d2 = o(a, b, d);
  const d3 = o(c, d, a);
  const d4 = o(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Проверка контура произвольной формы: замкнут (≥ 3 точек), без самопересечений, площадь больше нуля. Пусто — годится. */
export function polygonProblem(pts: { x: number; y: number }[]): string | null {
  if (pts.length < 3) return 'Нужно не меньше трёх точек';
  for (let i = 0; i < pts.length; i++) {
    const q = pts[(i + 1) % pts.length];
    if (Math.hypot(pts[i].x - q.x, pts[i].y - q.y) < 1) return 'Две точки совпадают';
  }
  const n = pts.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segCross(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return 'Контур пересекает сам себя';
    }
  if (Math.abs(signedArea(pts)) < 100) return 'Площадь контура нулевая';
  return null;
}

/** Контур проёма в осях стены со сдвигом на левый край блока (s0) — для сравнения проёмов одной стены. */
export function outlineOnWall(o: Opening, s0: number): Point[] {
  return openingOutline(o).map((p) => ({ x: p.x + s0, y: p.y }));
}

const ring = (pts: Point[]): [number, number][] => {
  const r = pts.map((p) => [p.x, p.y] as [number, number]);
  return [...r, r[0]];
};

export function polyArea(pts: Point[]): number {
  return Math.abs(signedArea(pts));
}

/** Площадь пересечения двух контуров, мм². */
export function overlapArea(a: Point[], b: Point[]): number {
  const mp = polygonClipping.intersection([ring(a)] as PcPolygon, [ring(b)] as PcPolygon);
  let s = 0;
  for (const poly of mp) poly.forEach((r, i) => (s += (i ? -1 : 1) * Math.abs(signedArea(r.slice(0, -1).map(([x, y]) => ({ x, y }))))));
  return s;
}

/** Задевает ли проём горизонтальное сечение плана. */
export function crossesCut(o: Opening, cutZ: number): boolean {
  if (o.kind !== 'hole') return true;
  return spansAt(openingOutline(o), cutZ).length > 0;
}

export interface HoleIssue {
  key: string;
  openingId: string;
  message: string;
  level: 'critical' | 'note';
}

/**
 * Проверки отверстий и ниш: контур, границы стены (по длине — проём не выходит за концы и так, по высоте — до верха стены),
 * пересечения с другими проёмами той же стены, глубина ниши (не насквозь).
 */
export function holeIssues(v: Variant): HoleIssue[] {
  const out: HoleIssue[] = [];
  const { geom } = getDerived(v);
  const byWall = new Map<string, { o: Opening; poly: Point[] }[]>();
  for (const o of Object.values(v.openings)) {
    const og = openingGeom(geom, o);
    if (!og) continue;
    const list = byWall.get(o.wallId) ?? [];
    list.push({ o, poly: outlineOnWall(o, og.s0) });
    byWall.set(o.wallId, list);
    if (o.kind !== 'hole') continue;
    const name = isNiche(o) ? 'Ниша' : 'Отверстие';
    if (o.profile?.shape === 'polygon') {
      const why = polygonProblem(o.profile.points);
      if (why) out.push({ key: `hole-shape-${o.id}`, openingId: o.id, message: `${name}: ${why.toLowerCase()}`, level: 'critical' });
    }
    const wall = og.wall.wall;
    const h = wall.height;
    if (o.sill < 0 || o.sill + o.height > h + 0.5)
      out.push({ key: `hole-height-${o.id}`, openingId: o.id, message: `${name} выходит за высоту стены (${Math.round(h)} мм)`, level: 'critical' });
    if (!isSolidWall(wall)) out.push({ key: `hole-wall-${o.id}`, openingId: o.id, message: `${name} в стене, которой нет (граница или демонтаж)`, level: 'critical' });
    if (o.cut?.kind === 'recess' && o.cut.depth > wall.thickness - NICHE_MIN_BACK)
      out.push({
        key: `hole-depth-${o.id}`,
        openingId: o.id,
        message: `Ниша глубже стены: ${Math.round(o.cut.depth)} мм при толщине ${Math.round(wall.thickness)} мм — стала бы сквозной`,
        level: 'critical',
      });
  }
  for (const list of byWall.values())
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i], list[j]];
        if (a.o.kind !== 'hole' && b.o.kind !== 'hole') continue; // двери и окна между собой — как раньше
        // ниши на разных сторонах стены не мешают друг другу
        if (isNiche(a.o) && isNiche(b.o) && a.o.cut?.kind === 'recess' && b.o.cut?.kind === 'recess' && a.o.cut.side !== b.o.cut.side) continue;
        if (overlapArea(a.poly, b.poly) > 100) {
          const h = a.o.kind === 'hole' ? a.o : b.o;
          out.push({ key: `hole-overlap-${a.o.id}-${b.o.id}`, openingId: h.id, message: `${isNiche(h) ? 'Ниша' : 'Отверстие'} пересекается с другим проёмом этой стены`, level: 'critical' });
        }
      }
  return out;
}

/**
 * Новый контур произвольной формы (точки в осях стены: x вдоль направления стены, y — высота от пола, абсолютные или
 * относительные — неважно): блок подгоняется по габариту, точки хранятся от его левого нижнего угла.
 * dx/dy — сдвиг габарита относительно прежнего левого края и низа (offset и sill пересчитываются).
 */
export function polygonPatch(pts: Point[], origin: { left: number; bottom: number }): Partial<Opening> {
  const b = bbox(pts);
  const points = pts.map((p) => ({ x: Math.round(p.x - b.x0), y: Math.round(p.y - b.y0) }));
  const left = origin.left + b.x0;
  return {
    profile: { shape: 'polygon', points },
    width: Math.round(b.w),
    height: Math.round(b.h),
    offset: left + b.w / 2,
    sill: Math.max(0, Math.round(origin.bottom + b.y0)),
  };
}

/** Точки контура для таблицы: от левого нижнего угла блока, мм (у не-произвольной формы — её контур, у круга — восьмиугольник). */
export function editablePoints(o: Opening): Point[] {
  if (o.profile?.shape === 'polygon' && o.profile.points.length >= 3) return openingOutline(o).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y - o.sill) }));
  if (o.profile?.shape === 'circle') {
    return Array.from({ length: 8 }, (_, k) => {
      const a = (2 * Math.PI * k) / 8 - Math.PI / 2;
      return { x: Math.round(o.width / 2 + (o.width / 2) * Math.cos(a)), y: Math.round(o.height / 2 + (o.height / 2) * Math.sin(a)) };
    });
  }
  return [
    { x: 0, y: 0 },
    { x: o.width, y: 0 },
    { x: o.width, y: o.height },
    { x: 0, y: o.height },
  ];
}

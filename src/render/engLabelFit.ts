// Подписи инженерии на плане без наложений (22.12.2026): имя с высотой, не помещается — только высота, и та не помещается — один значок
// (его имя — при наведении, выборе и в «Обозначениях»). Чем крупнее план, тем больше подписей.
import { convexOverlap } from '../geometry/furniture/furniture';
import { iconHalf, type PlanSpot } from '../geometry/eng/planSpots';
import { pointType } from '../model/engCatalog';
import { bodyFrom, isHosted, pointBody } from '../model/pointLook';
import { keySlots, planStep, socketsOf } from '../model/socketBlock';
import { FONT } from './style';
import type { EngPoint, Id, Point } from '../model/types';

/** Кегль подписей инженерии и шаг строк, пикселей экрана. */
export const LABEL_FS = 10.5;
export const LABEL_LINE = LABEL_FS * 1.15;

let pen: CanvasRenderingContext2D | null | undefined;
/** Ширина строки подписи, пикселей экрана; без холста (тесты) — по числу букв. */
export function textPx(s: string): number {
  if (pen === undefined) {
    pen = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    if (pen) pen.font = `${LABEL_FS}px ${FONT}`;
  }
  return pen ? pen.measureText(s).width : s.length * LABEL_FS * 0.55;
}

export type LabelShow = 'full' | 'short' | 'none';

/** Сколько места от стены занимает сам значок или прибор, мм плана. */
export function iconDeep(p: EngPoint, scale: number): number {
  const body = pointBody(p);
  if (body) return bodyFrom(body, isHosted(p)) + Math.max(body.d, 10 / scale) + 4 / scale;
  const sym = pointType(p.type)?.symbol;
  const many = p.type !== 'socketIP' && (socketsOf(p)?.length ?? 1) > 1;
  // номера клавиш стоят над значком — подпись начинается за ними
  const keys = keySlots(p).length > 1 || socketsOf(p)?.includes('master') ? 8 : 0;
  return ((sym === 'water' || sym === 'output' ? 16 : 22) * (many ? 0.85 : 1) + keys) / scale;
}

/** Половина ряда значков вдоль стены — от неё отсчитывается подпись сбоку. */
export function rowHalf(p: EngPoint, scale: number): number {
  if (pointBody(p)) return Math.max(0, iconHalf(p, scale) - 7 / scale);
  const n = p.type === 'socketIP' ? 1 : (socketsOf(p)?.length ?? 1);
  return ((n - 1) / 2) * planStep(scale);
}

const axes = (spot: PlanSpot) => {
  const a = (spot.pos.rotation * Math.PI) / 180;
  return { u: { x: Math.cos(a), y: Math.sin(a) }, out: { x: -Math.sin(a), y: Math.cos(a) } };
};
const quad = (o: Point, u: Point, w: Point, a0: number, a1: number, b0: number, b1: number): Point[] =>
  [
    [a0, b0],
    [a1, b0],
    [a1, b1],
    [a0, b1],
  ].map(([a, b]) => ({ x: o.x + u.x * a + w.x * b, y: o.y + u.y * a + w.y * b }));

/** Место значка на плане. */
export function iconPoly(p: EngPoint, spot: PlanSpot, scale: number): Point[] {
  const { u, out } = axes(spot);
  const h = iconHalf(p, scale);
  const body = pointBody(p);
  const sym = pointType(p.type)?.symbol;
  // круглые выводы и свободные приборы — вокруг своей точки, остальные — от стены в комнату
  const back = body ? -bodyFrom(body, isHosted(p)) : sym === 'water' || sym === 'output' || !p.host ? 7 / scale : 0;
  return quad(spot.at, u, out, -h, h, -back, iconDeep(p, scale) - 5 / scale);
}

/** Место подписи — там же, где её рисует EngView. */
export function labelPoly(p: EngPoint, spot: PlanSpot, lines: string[], scale: number): Point[] {
  const { out } = axes(spot);
  const px = 1 / scale;
  const wide = (s: string) => textPx(s) * px;
  if (spot.dense) {
    const d = iconDeep(p, scale);
    return quad(spot.at, out, { x: -out.y, y: out.x }, d, d + wide(lines.join(' · ')), (-LABEL_FS / 2) * px, (LABEL_FS / 2) * px);
  }
  const w = Math.max(...lines.map(wide));
  const h = lines.length * LABEL_LINE * px;
  const half = rowHalf(p, scale);
  const X = { x: 1, y: 0 };
  const Y = { x: 0, y: 1 };
  if (Math.abs(out.x) < 0.7) {
    const y = out.y > 0 ? 4 * px : -3 * px - h;
    return quad(spot.at, X, Y, half + 13 * px, half + 13 * px + w, y, y + h);
  }
  const x = out.x > 0 ? 3 * px : -3 * px - w;
  return quad(spot.at, X, Y, x, x + w, half + 11 * px, half + 11 * px + h);
}

export interface LabelFit {
  show: Map<Id, LabelShow>;
  /** Занятые места: значки и показанные подписи (их обходит название комнаты). */
  taken: Point[][];
}

/** Какие подписи показать: first (выбранные, под курсором) — всегда целиком, прочие — если не задевают уже стоящее. */
export function fitLabels(points: EngPoint[], spots: Map<Id, PlanSpot>, scale: number, text: (p: EngPoint, full: boolean) => string[], first: (p: EngPoint) => boolean = () => false): LabelFit {
  const show = new Map<Id, LabelShow>();
  const icons = points.map((p) => ({ id: p.id, poly: iconPoly(p, spots.get(p.id)!, scale) }));
  const labels: Point[][] = [];
  const eps = 0.5 / scale;
  const free = (id: Id, poly: Point[]) => !labels.some((q) => convexOverlap(poly, q, eps)) && !icons.some((q) => q.id !== id && convexOverlap(poly, q.poly, eps));
  const has = (lines: string[]) => lines.some((x) => x);
  const main = points.filter(first);
  for (const p of main) {
    show.set(p.id, 'full');
    const lines = text(p, true);
    if (has(lines)) labels.push(labelPoly(p, spots.get(p.id)!, lines, scale));
  }
  // сначала всем — имена: они важнее высот соседей
  for (const kind of ['full', 'short'] as const)
    for (const p of points) {
      if (show.has(p.id)) continue;
      const lines = text(p, kind === 'full');
      const poly = has(lines) ? labelPoly(p, spots.get(p.id)!, lines, scale) : null;
      if (poly && !free(p.id, poly)) continue;
      show.set(p.id, kind);
      if (poly) labels.push(poly);
    }
  for (const p of points) if (!show.has(p.id)) show.set(p.id, 'none');
  return { show, taken: [...icons.map((i) => i.poly), ...labels] };
}

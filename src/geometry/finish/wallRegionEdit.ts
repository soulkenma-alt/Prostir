// Правка области отделки стены мышью на развёртке (остаток этапа «Отделка» ТЗ60): ручки по краям и углам, перенос целиком,
// новая область — прямоугольник протяжкой. Без React/Konva. Оси: t — вдоль стены от её начала (как в WallRegion), y — от пола;
// на развёртке x идёт слева направо для зрителя — отображение elevMap.
import type { WallRegion } from '../../model/finish';
import type { ElevWall } from '../elevation';
import { dot, sub } from '../vec';
import type { SideFrame } from './wallFinish';

export type RegionHandle = 'move' | 'l' | 'r' | 'b' | 't' | 'lb' | 'rb' | 'lt' | 'rt';
export interface RegionBox {
  t0: number;
  t1: number;
  y0: number;
  y1: number;
}

/** Наименьший размер области при правке, мм. */
export const REGION_MIN = 10;

/** Ось стороны стены (t) ↔ ось развёртки (x): x = c + k·t, k = ±1 (сторона min смотрится в обратную сторону). */
export function elevMap(f: SideFrame, w: ElevWall): { k: 1 | -1; toX: (t: number) => number; toT: (x: number) => number } {
  const k: 1 | -1 = dot(f.axis, w.u) >= 0 ? 1 : -1;
  const c = w.x0 + dot(sub(f.a, w.a), w.u);
  return { k, toX: (t) => c + k * t, toT: (x) => (x - c) / k };
}

/** Прямоугольник области (полоса — во всю длину стороны, участок — во всю высоту); у своего контура нет. */
export function regionBox(r: WallRegion, f: SideFrame): RegionBox | null {
  switch (r.kind) {
    case 'full':
      return { t0: f.from, t1: f.to, y0: 0, y1: f.height };
    case 'band':
      return { t0: f.from, t1: f.to, y0: Math.min(r.from, r.to), y1: Math.max(r.from, r.to) };
    case 'column':
      return { t0: Math.min(r.from, r.to), t1: Math.max(r.from, r.to), y0: 0, y1: f.height };
    case 'rect':
      return { t0: Math.min(r.x0, r.x1), t1: Math.max(r.x0, r.x1), y0: Math.min(r.y0, r.y1), y1: Math.max(r.y0, r.y1) };
    case 'poly':
      return null;
  }
}

/** Какие ручки есть у области: полоса — верх, низ и перенос по высоте; участок — края и перенос вдоль; прямоугольник — все. */
export function regionHandles(r: WallRegion): RegionHandle[] {
  switch (r.kind) {
    case 'band':
      return ['b', 't', 'move'];
    case 'column':
      return ['l', 'r', 'move'];
    case 'rect':
      return ['l', 'r', 'b', 't', 'lb', 'rb', 'lt', 'rt', 'move'];
    default:
      return [];
  }
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/**
 * Сдвиг ручки на (dt вдоль стены, dy по высоте) → новая область того же вида, в пределах стороны (from…to, 0…высота),
 * не меньше REGION_MIN. Перенос сохраняет размер. Ручка, которой у области нет, ничего не меняет.
 */
export function dragRegion(r: WallRegion, f: SideFrame, h: RegionHandle, dt: number, dy: number): WallRegion {
  const b = regionBox(r, f);
  if (!b || !regionHandles(r).includes(h)) return r;
  let { t0, t1, y0, y1 } = b;
  if (h === 'move') {
    const mt = r.kind === 'band' ? 0 : clamp(dt, f.from - t0, f.to - t1);
    const my = r.kind === 'column' ? 0 : clamp(dy, -y0, f.height - y1);
    t0 += mt;
    t1 += mt;
    y0 += my;
    y1 += my;
  } else {
    if (h.includes('l')) t0 = clamp(t0 + dt, f.from, t1 - REGION_MIN);
    if (h.includes('r')) t1 = clamp(t1 + dt, t0 + REGION_MIN, f.to);
    if (h.includes('b')) y0 = clamp(y0 + dy, 0, y1 - REGION_MIN);
    if (h.includes('t')) y1 = clamp(y1 + dy, y0 + REGION_MIN, f.height);
  }
  const R = (x: number) => Math.round(x * 10) / 10;
  if (r.kind === 'band') return { kind: 'band', from: R(y0), to: R(y1) };
  if (r.kind === 'column') return { kind: 'column', from: R(t0), to: R(t1) };
  return { kind: 'rect', x0: R(t0), x1: R(t1), y0: R(y0), y1: R(y1) };
}

/** Новая область протяжкой: два угла в осях стороны → прямоугольник в пределах стороны; мельче 50 мм — null (случайный клик). */
export function regionFromDrag(f: SideFrame, a: { t: number; y: number }, b: { t: number; y: number }): WallRegion | null {
  const t0 = clamp(Math.min(a.t, b.t), f.from, f.to);
  const t1 = clamp(Math.max(a.t, b.t), f.from, f.to);
  const y0 = clamp(Math.min(a.y, b.y), 0, f.height);
  const y1 = clamp(Math.max(a.y, b.y), 0, f.height);
  if (t1 - t0 < 50 || y1 - y0 < 50) return null;
  // во всю длину стороны — полоса, во всю высоту — участок
  const fullT = t0 <= f.from + 1 && t1 >= f.to - 1;
  const fullY = y0 <= 1 && y1 >= f.height - 1;
  if (fullT && fullY) return { kind: 'full' };
  if (fullT) return { kind: 'band', from: y0, to: y1 };
  if (fullY) return { kind: 'column', from: t0, to: t1 };
  return { kind: 'rect', x0: t0, x1: t1, y0, y1 };
}

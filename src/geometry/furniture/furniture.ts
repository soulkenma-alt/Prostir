import type { FurnitureItem, Point } from '../../model/types';
import { add, dot, scale, sub } from '../vec';

type Frame = Pick<FurnitureItem, 'x' | 'y' | 'rotation' | 'width' | 'depth'>;

/** Локальные оси предмета: ux — по ширине, uy — к фасаду. */
export function axes(f: Pick<FurnitureItem, 'rotation'>): { ux: Point; uy: Point } {
  const r = (f.rotation * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const fix = (v: number) => (Math.abs(v) < 1e-12 ? 0 : v);
  return { ux: { x: fix(c), y: fix(s) }, uy: { x: fix(-s), y: fix(c) } };
}

export function toWorld(f: Frame, local: Point): Point {
  const { ux, uy } = axes(f);
  return add({ x: f.x, y: f.y }, add(scale(ux, local.x), scale(uy, local.y)));
}

export function toLocal(f: Frame, p: Point): Point {
  const { ux, uy } = axes(f);
  const d = sub(p, { x: f.x, y: f.y });
  return { x: dot(d, ux), y: dot(d, uy) };
}

/** Углы: спинка-лево, спинка-право, фасад-право, фасад-лево. */
export function footprint(f: Frame): Point[] {
  const w = f.width / 2;
  const d = f.depth / 2;
  return [
    toWorld(f, { x: -w, y: -d }),
    toWorld(f, { x: w, y: -d }),
    toWorld(f, { x: w, y: d }),
    toWorld(f, { x: -w, y: d }),
  ];
}

/** Зона перед фасадом глубиной depth. */
export function frontZone(f: Frame, depth: number): Point[] {
  const w = f.width / 2;
  const d = f.depth / 2;
  return [
    toWorld(f, { x: -w, y: d }),
    toWorld(f, { x: w, y: d }),
    toWorld(f, { x: w, y: d + depth }),
    toWorld(f, { x: -w, y: d + depth }),
  ];
}

/** Пересекаются ли выпуклые многоугольники (глубже eps). Теорема о разделяющей оси. */
export function convexOverlap(a: Point[], b: Point[], eps = 0.5): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const axis = { x: -(q.y - p.y), y: q.x - p.x };
      const l = Math.hypot(axis.x, axis.y);
      if (l < 1e-9) continue;
      axis.x /= l;
      axis.y /= l;
      let aMin = Infinity;
      let aMax = -Infinity;
      for (const v of a) {
        const t = dot(v, axis);
        aMin = Math.min(aMin, t);
        aMax = Math.max(aMax, t);
      }
      let bMin = Infinity;
      let bMax = -Infinity;
      for (const v of b) {
        const t = dot(v, axis);
        bMin = Math.min(bMin, t);
        bMax = Math.max(bMax, t);
      }
      if (Math.min(aMax, bMax) - Math.max(aMin, bMin) <= eps) return false;
    }
  }
  return true;
}

export type Direction = 'left' | 'right' | 'back' | 'front';

export interface RayHit {
  dir: Direction;
  /** Расстояние от края предмета до препятствия, мм. */
  distance: number;
  /** Точка на краю предмета и точка на препятствии (мир). */
  from: Point;
  to: Point;
}

/**
 * Расстояния от краёв предмета до ближайших препятствий в его собственных осях
 * (в полосе шириной с соответствующий край). Препятствия — многоугольники в мировых координатах.
 */
export function edgeDistances(f: Frame, obstacles: Point[][], dirs: Direction[] = ['left', 'right', 'back', 'front'], maxDist = 20000): RayHit[] {
  const w = f.width / 2;
  const d = f.depth / 2;
  const local = obstacles.map((poly) => poly.map((p) => toLocal(f, p)));
  const hits: RayHit[] = [];
  for (const dir of dirs) {
    // приводим к случаю «луч вдоль +u в полосе v ∈ [−h, h]»
    const map = (p: Point): Point =>
      dir === 'right' ? { x: p.x, y: p.y } : dir === 'left' ? { x: -p.x, y: -p.y } : dir === 'front' ? { x: p.y, y: -p.x } : { x: -p.y, y: p.x };
    const edge = dir === 'left' || dir === 'right' ? w : d;
    // полоса чуть уже предмета: соседи, которых он касается боком, не считаются препятствием спереди
    const h = (dir === 'left' || dir === 'right' ? d : w) - 1;
    let best: { u: number; v: number } | null = null;
    for (const poly of local) {
      for (let i = 0; i < poly.length; i++) {
        const p = map(poly[i]);
        const q = map(poly[(i + 1) % poly.length]);
        // обрезаем отрезок полосой |v| ≤ h
        let t0 = 0;
        let t1 = 1;
        const dv = q.y - p.y;
        if (Math.abs(dv) < 1e-12) {
          if (Math.abs(p.y) > h) continue;
        } else {
          const ta = (-h - p.y) / dv;
          const tb = (h - p.y) / dv;
          t0 = Math.max(t0, Math.min(ta, tb));
          t1 = Math.min(t1, Math.max(ta, tb));
          if (t0 > t1) continue;
        }
        const ts = [t0, t1];
        // отрезок пересекает край предмета — препятствие вплотную или внахлёст
        const du = q.x - p.x;
        if (Math.abs(du) > 1e-12) {
          const tc = (edge - p.x) / du;
          if (tc > t0 && tc < t1) ts.push(tc);
        }
        for (const t of ts) {
          const u = p.x + (q.x - p.x) * t;
          const v = p.y + (q.y - p.y) * t;
          if (u < edge - 0.5) continue;
          if (!best || u < best.u) best = { u, v };
        }
      }
    }
    if (!best || best.u - edge > maxDist) continue;
    const back = (p: Point): Point =>
      dir === 'right' ? p : dir === 'left' ? { x: -p.x, y: -p.y } : dir === 'front' ? { x: -p.y, y: p.x } : { x: p.y, y: -p.x };
    const vClamped = Math.max(-h, Math.min(h, best.v));
    hits.push({
      dir,
      distance: Math.max(0, best.u - edge),
      from: toWorld(f, back({ x: edge, y: vClamped })),
      to: toWorld(f, back({ x: best.u, y: vClamped })),
    });
  }
  return hits;
}

/**
 * Минимальный сдвиг, выводящий выпуклый многоугольник a из выпуклого b (теорема о разделяющей оси).
 * null — не пересекаются (глубже eps).
 */
export function separation(a: Point[], b: Point[], eps = 0.5): Point | null {
  let best: { axis: Point; depth: number } | null = null;
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const l = Math.hypot(q.x - p.x, q.y - p.y);
      if (l < 1e-9) continue;
      const axis = { x: -(q.y - p.y) / l, y: (q.x - p.x) / l };
      let aMin = Infinity;
      let aMax = -Infinity;
      let bMin = Infinity;
      let bMax = -Infinity;
      for (const v of a) {
        const t = dot(v, axis);
        aMin = Math.min(aMin, t);
        aMax = Math.max(aMax, t);
      }
      for (const v of b) {
        const t = dot(v, axis);
        bMin = Math.min(bMin, t);
        bMax = Math.max(bMax, t);
      }
      const overlap = Math.min(aMax, bMax) - Math.max(aMin, bMin);
      if (overlap <= eps) return null;
      // выталкиваем в сторону, где a уже больше выступает
      const sign = aMin + aMax < bMin + bMax ? -1 : 1;
      const depth = sign < 0 ? aMax - bMin : bMax - aMin;
      if (!best || depth < best.depth) best = { axis: scale(axis, sign), depth };
    }
  }
  return best ? scale(best.axis, best.depth) : null;
}

/** Вытолкнуть предмет из препятствий (несколько проходов — на случай упора в два сразу). */
export function pushOut<T extends Frame>(f: T, obstacles: Point[][]): T {
  let cur = f;
  for (let iter = 0; iter < 8; iter++) {
    const fp = footprint(cur);
    let moved = false;
    for (const o of obstacles) {
      const d = separation(fp, o, 0.5);
      if (!d) continue;
      cur = { ...cur, x: cur.x + d.x, y: cur.y + d.y };
      moved = true;
      break;
    }
    if (!moved) break;
  }
  return cur;
}

/** Предмет заходит в какое-нибудь препятствие глубже eps (касание — не столкновение). */
export function collides(f: Frame, obstacles: Point[][], eps = 0.5): boolean {
  const fp = footprint(f);
  return obstacles.some((o) => separation(fp, o, eps) !== null);
}

/**
 * Перенос «с упором»: из свободного положения from к to по прямой (поворот — как у to). Упёрлось — предмет стоит вплотную
 * к препятствию и скользит вдоль него остатком пути по осям предмета (больший сдвиг — первым). Так предмет не
 * проскакивает сквозь выступающий угол стены, как при выталкивании из глубокого положения. from занят — null.
 */
export function sweepTo<T extends Frame>(from: Point, to: T, obstacles: Point[][], step = 10): T | null {
  const start: T = { ...to, x: from.x, y: from.y };
  if (collides(start, obstacles)) return null;
  const at = (a: T, d: Point, k: number): T => ({ ...a, x: a.x + d.x * k, y: a.y + d.y * k });
  const advance = (a: T, d: Point): T => {
    const len = Math.hypot(d.x, d.y);
    if (len < 0.5) return a;
    const n = Math.max(1, Math.ceil(len / step));
    let lo = 0;
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      if (!collides(at(a, d, k), obstacles)) {
        lo = k;
        continue;
      }
      // уточнить место упора до долей миллиметра
      let hi = k;
      for (let j = 0; j < 14; j++) {
        const mid = (lo + hi) / 2;
        if (collides(at(a, d, mid), obstacles)) hi = mid;
        else lo = mid;
      }
      return at(a, d, lo);
    }
    return at(a, d, 1);
  };
  const p = advance(start, sub(to, start));
  const rest = sub(to, p);
  if (Math.hypot(rest.x, rest.y) < 0.5) return to;
  const { ux, uy } = axes(to);
  const ru = scale(ux, dot(rest, ux));
  const rv = scale(uy, dot(rest, uy));
  const [a, b] = Math.abs(dot(rest, ux)) >= Math.abs(dot(rest, uy)) ? [ru, rv] : [rv, ru];
  return advance(advance(p, a), b);
}

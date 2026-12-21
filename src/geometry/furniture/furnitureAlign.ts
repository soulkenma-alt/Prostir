import type { FurnitureItem, Point } from '../../model/types';
import { axes } from './furniture';
import { add, dot, scale } from '../vec';

type Frame = Pick<FurnitureItem, 'x' | 'y' | 'rotation' | 'width' | 'depth'>;

/** Ось предмета: u — по ширине (ux), v — по глубине (uy). */
export type ItemAxis = 'u' | 'v';

/**
 * Линия выравнивания вдоль оси предмета: координата value (проекция на ось).
 * edge — край (с ним совпадают края предмета), center — середина (с ней совпадает центр предмета).
 */
export interface AlignLine {
  axis: ItemAxis;
  value: number;
  kind: 'edge' | 'center';
  /** Точка источника (лежит на линии) — от неё рисуется направляющая к предмету. */
  ref?: Point;
  /** Готовая направляющая (центр комнаты, середина между соседями). */
  guide?: [Point, Point];
}

const parallel = (a: Point, b: Point) => Math.abs(Math.abs(dot(a, b)) - 1) < 1e-3;

/** Края и центр прямоугольника, стороны которого параллельны осям предмета. */
export function rectLines(f: Pick<FurnitureItem, 'rotation'>, poly: Point[]): AlignLine[] {
  const { ux, uy } = axes(f);
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const l = Math.hypot(q.x - p.x, q.y - p.y);
    if (l < 1e-6) continue;
    const d = { x: (q.x - p.x) / l, y: (q.y - p.y) / l };
    if (!parallel(d, ux) && !parallel(d, uy)) return [];
  }
  const out: AlignLine[] = [];
  for (const [axis, u] of [
    ['u', ux],
    ['v', uy],
  ] as const) {
    let lo = poly[0];
    let hi = poly[0];
    for (const p of poly) {
      if (dot(p, u) < dot(lo, u)) lo = p;
      if (dot(p, u) > dot(hi, u)) hi = p;
    }
    const a = dot(lo, u);
    const b = dot(hi, u);
    out.push({ axis, value: a, kind: 'edge', ref: lo }, { axis, value: b, kind: 'edge', ref: hi });
    const mid = scale(add(lo, hi), 0.5);
    out.push({ axis, value: (a + b) / 2, kind: 'center', ref: add(mid, scale(u, (a + b) / 2 - dot(mid, u))) });
  }
  return out;
}

interface Lock {
  value: number;
  line: AlignLine;
  rotation: number;
}

export interface FurnitureAlignResult {
  x: number;
  y: number;
  guides: { from: Point; to: Point }[];
  targets: Point[];
}

/**
 * Магнитное выравнивание мебели: край к краю, центр к центру (соседи, предметы напротив),
 * центр комнаты, середина стены, середина между соседями. Как у углов стен — без таймера:
 * поймав линию, предмет держится на ней, пока курсор не уйдёт дальше release.
 */
export class FurnitureAligner {
  private lock: Record<ItemAxis, Lock | null> = { u: null, v: null };

  reset(): void {
    this.lock = { u: null, v: null };
  }

  /**
   * f — предмет после обычной привязки; raw — центр по курсору;
   * free — по каким осям можно выравнивать (не прижатым к стене/соседу).
   */
  apply(f: Frame, raw: Point, lines: AlignLine[], free: Record<ItemAxis, boolean>, tol: number, release: number): FurnitureAlignResult {
    const { ux, uy } = axes(f);
    const unit = { u: ux, v: uy };
    const half = { u: f.width / 2, v: f.depth / 2 };
    let c = { x: f.x, y: f.y };
    const guides: { from: Point; to: Point }[] = [];
    const targets: Point[] = [];
    for (const axis of ['u', 'v'] as const) {
      const u = unit[axis];
      const rawC = dot(raw, u);
      let lk = this.lock[axis];
      if (!free[axis] || (lk && (lk.rotation !== f.rotation || Math.abs(rawC - lk.value) > release))) lk = null;
      if (free[axis] && !lk) {
        let best: { value: number; line: AlignLine; d: number } | null = null;
        for (const l of lines) {
          if (l.axis !== axis) continue;
          const keys = l.kind === 'center' ? [0] : [-half[axis], half[axis]];
          for (const k of keys) {
            const value = l.value - k;
            const d = Math.abs(rawC - value);
            if (d < tol && (!best || d < best.d)) best = { value, line: l, d };
          }
        }
        if (best) lk = { value: best.value, line: best.line, rotation: f.rotation };
      }
      this.lock[axis] = lk;
      if (!lk) continue;
      c = add(c, scale(u, lk.value - dot(c, u)));
    }
    for (const axis of ['u', 'v'] as const) {
      const lk = this.lock[axis];
      if (!lk) continue;
      const u = unit[axis];
      const other = axis === 'u' ? uy : ux;
      if (lk.line.guide) {
        guides.push({ from: lk.line.guide[0], to: lk.line.guide[1] });
        continue;
      }
      const ref = lk.line.ref!;
      // точка предмета на той же линии: центр сдвинутый к совпавшему краю
      const onItem = add(scale(u, lk.line.value), scale(other, dot(c, other)));
      // направляющая от источника через весь предмет и чуть дальше
      const ext = (axis === 'u' ? half.v : half.u) + 150;
      const dir = dot(ref, other) < dot(onItem, other) ? 1 : -1;
      guides.push({ from: ref, to: add(onItem, scale(other, dir * ext)) });
      targets.push(ref);
    }
    return { x: c.x, y: c.y, guides, targets };
  }
}

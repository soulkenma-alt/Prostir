// Правка инженерии инструментом «Выбор»: перенос точек (по стене или свободно), вершин и участков трасс.
import { planSpots } from '../geometry/eng/planSpots';
import { bodyFrom, isHosted, pointBody } from '../model/pointLook';
import { planStep, socketsOf } from '../model/socketBlock';
import { add, dist, dot, sub } from '../geometry/vec';
import { pointLayer, pointPos, routePoints, routeSegmentSamples, updatePoints, updateRoute } from '../model/eng';
import { pointType, systemLayer } from '../model/engCatalog';
import type { EngPoint, EngRoute, Id, LayerId, Point, Variant } from '../model/types';
import { commitVariant, previewVariant, useEditor, type Selection } from '../store/editor';
import { setOverlay, variant } from './helpers';
import { AlignSnapper } from './align';
import { placePoint } from './pointTool';
import { snapRouteVertex } from './routeTool';
import type { ToolPointer } from './types';

export type EngHit = { kind: 'point'; id: Id } | { kind: 'vertex'; id: Id; index: number } | { kind: 'segment'; id: Id; index: number };

type Layers = Record<LayerId, { visible: boolean; locked: boolean }>;

function segDist(p: Point, a: Point, b: Point): number {
  const ab = sub(b, a);
  const L2 = dot(ab, ab);
  const t = L2 > 0 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / L2)) : 0;
  return dist(p, add(a, { x: ab.x * t, y: ab.y * t }));
}

/** Курсор у участка i (у кривой — по её промежуточным точкам). */
function nearSegment(p: Point, pts: Point[], between: Point[] | undefined, i: number, tol: number): boolean {
  const chain = [pts[i], ...(between ?? []), pts[(i + 1) % pts.length]];
  for (let k = 0; k + 1 < chain.length; k++) if (segDist(p, chain[k], chain[k + 1]) <= tol) return true;
  return false;
}

/**
 * Что из инженерии под курсором. stage 'top' — точки и выбранная трасса (поверх всего);
 * 'segments' — участки остальных трасс (после мебели и столешниц, чтобы трасса под потолком не перехватывала клик по шкафу).
 */
export function hitEng(v: Variant, p: Point, tol: number, sel: Selection, layers: Layers, stage: 'top' | 'segments' | 'all' = 'all'): EngHit | null {
  const scale = useEditor.getState().view.scale;
  const r = 9 / scale;
  let best: { id: Id; d: number } | null = null;
  let device: Id | null = null;
  const shown = Object.values(v.points ?? {}).filter((q) => layers[pointLayer(q)].visible);
  const spots = planSpots(v, shown, scale);
  for (const q of shown) {
    // попадание — по значку, где он нарисован (соседние раздвинуты)
    const spot = spots.get(q.id)!;
    const pp = { ...spot.pos, ...spot.at };
    const body = pointBody(q);
    if (body) {
      const c = Math.cos((pp.rotation * Math.PI) / 180);
      const w = Math.sin((pp.rotation * Math.PI) / 180);
      const [dx, dy] = [p.x - pp.x, p.y - pp.y];
      const from = bodyFrom(body, isHosted(q));
      if (Math.abs(dx * c + dy * w) <= Math.max(body.w / 2, 11 / scale) && dy * c - dx * w >= from - 3 / scale && dy * c - dx * w <= from + Math.max(body.d, 10 / scale) + 3 / scale) device = q.id;
      continue;
    }
    // значки гнёзд стоят в ряд вдоль стены — попадание по любому
    const n = q.type === 'socketIP' ? 1 : (socketsOf(q)?.length ?? 1);
    const a = (pp.rotation * Math.PI) / 180;
    const s = (p.x - pp.x) * Math.cos(a) + (p.y - pp.y) * Math.sin(a);
    const over = Math.max(-1, Math.min(1, s / Math.max(1e-6, ((n - 1) / 2) * planStep(scale)))) * ((n - 1) / 2) * planStep(scale);
    const d = Math.hypot(p.x - pp.x - Math.cos(a) * over, p.y - pp.y - Math.sin(a) * over);
    if (d <= Math.max(r * 1.6, tol) && (!best || d < best.d)) best = { id: q.id, d };
  }
  const segOf = (rt: EngRoute): EngHit | null => {
    const pts = routePoints(v, rt);
    const segs = routeSegmentSamples(v, rt);
    const n = rt.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) if (nearSegment(p, pts, segs[i], i, tol)) return { kind: 'segment', id: rt.id, index: i };
    return null;
  };
  const selRoute = sel.kind === 'route' ? v.routes[sel.id] : undefined;
  if (stage !== 'segments') {
    // мелкий значок поверх прибора — важнее прибора под ним
    if (best) return { kind: 'point', id: best.id };
    if (device) return { kind: 'point', id: device };
    if (selRoute) {
      const pts = routePoints(v, selRoute);
      const i = pts.findIndex((q) => dist(q, p) <= tol * 1.3);
      if (i >= 0) return { kind: 'vertex', id: selRoute.id, index: i };
      const seg = segOf(selRoute);
      if (seg) return seg;
    }
    if (stage === 'top') return null;
  }
  for (const rt of Object.values(v.routes ?? {})) {
    if (rt.id === selRoute?.id && stage === 'segments') continue;
    if (!layers[systemLayer(rt.system)].visible) continue;
    const pts = routePoints(v, rt);
    const segs = routeSegmentSamples(v, rt);
    const n = rt.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) if (nearSegment(p, pts, segs[i], i, tol)) return { kind: 'segment', id: rt.id, index: i };
  }
  return null;
}

export function engHitLocked(v: Variant, h: EngHit, layers: Layers): boolean {
  if (h.kind === 'point') return layers[pointLayer(v.points[h.id])].locked;
  return layers[systemLayer(v.routes[h.id].system)].locked;
}

export class EngDrag {
  private base: Variant | null = null;
  private hit: EngHit | null = null;
  private ids: Id[] = [];
  private start: Point = { x: 0, y: 0 };
  private align = new AlignSnapper();

  begin(v: Variant, hit: EngHit, start: Point, ids: Id[]): void {
    this.base = v;
    this.hit = hit;
    this.start = start;
    this.ids = ids;
    this.align.reset();
  }

  move(e: ToolPointer): void {
    const v = this.base!;
    const h = this.hit!;
    const delta = sub(e.world, this.start);
    if (h.kind === 'point') {
      // тянем за точку: курсор + смещение захвата; ровняем по остальным, а не по самим переносимым
      const moving = new Set(this.ids.length > 1 ? this.ids : [h.id]);
      const q = v.points[h.id];
      const place = (p: EngPoint, d: Point, align: AlignSnapper | null) => placePoint(v, p.type, { ...e, world: add(pointPos(v, p), d) }, align, p.height, p, moving);
      const pl = place(q, delta, this.align);
      let next = updatePoints(v, [q.id], { x: pl.pos.x, y: pl.pos.y, rotation: pl.rotation, host: pl.host, height: pl.height, ...(q.type === 'hatch' ? { onBox: pl.onBox } : {}) });
      // остальные выбранные — на столько же (светильники держат взаимное расположение)
      const d = sub(pl.pos, pointPos(v, q));
      for (const id of moving) {
        const p = v.points[id];
        if (!p || id === q.id) continue;
        const at = add(pointPos(v, p), d);
        if (pointType(p.type)?.mount === 'wall') {
          const o = placePoint(v, p.type, { ...e, alt: true, world: at }, null, p.height, p, moving);
          next = updatePoints(next, [id], { x: o.pos.x, y: o.pos.y, rotation: o.rotation, host: o.host, ...(p.type === 'hatch' ? { onBox: o.onBox } : {}) });
        } else next = updatePoints(next, [id], { x: at.x, y: at.y, host: null });
      }
      previewVariant(next);
      setOverlay({ alignGuides: pl.guides, alignTargets: pl.targets });
      return;
    }
    const r = v.routes[h.id];
    const pts = routePoints(v, r);
    if (h.kind === 'vertex') {
      const s = snapRouteVertex(e, v, null);
      const points = pts.map((q, i) => (i === h.index ? s.point : q));
      const attach = r.attach.map((a, i) => (i === h.index ? s.attach : a));
      previewVariant(updateRoute(v, r.id, { points, attach, auto: false }));
      return;
    }
    // участок: сдвигаем обе вершины; у привязанной к точке вершины точка остаётся, а рядом появляется излом
    const st = useEditor.getState().project.settings;
    let d = delta;
    if (st.snapGrid) d = { x: Math.round(d.x / 10) * 10, y: Math.round(d.y / 10) * 10 };
    const n = pts.length;
    const i0 = h.index;
    const i1 = (h.index + 1) % n;
    const points: Point[] = [];
    const attach: (Id | null)[] = [];
    pts.forEach((q, i) => {
      const moved = add(q, d);
      if (i === i0 && r.attach[i]) {
        points.push(q, moved);
        attach.push(r.attach[i], null);
      } else if (i === i1 && r.attach[i]) {
        points.push(moved, q);
        attach.push(null, r.attach[i]);
      } else {
        points.push(i === i0 || i === i1 ? moved : q);
        attach.push(i === i0 || i === i1 ? null : r.attach[i]);
      }
    });
    previewVariant(updateRoute(v, r.id, { points, attach, auto: false }));
  }

  end(label: string): void {
    commitVariant(label, variant());
    this.base = null;
  }
}

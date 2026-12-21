// Правка столешницы инструментом «Выбор»: вершины, стороны, вырезы, перенос целиком.
import { boxSnapLines } from '../geometry/walls/boxes';
import { ctEdge, ctMoveEdge, ctMoveVertex, ctTranslate, cutoutPolygon, nearestEdge, type CtEdit } from '../geometry/kitchen/countertop';
import { getDerived } from '../geometry/derived';
import { furnitureSnapLines, wallSnapLines } from '../geometry/furniture/furnitureSnap';
import { pointInPolygon } from '../geometry/polygon';
import { dist, dot, normalize, scale, sub } from '../geometry/vec';
import { ctRoom, overlap } from '../geometry/kitchen/countertopBuild';
import { footprint } from '../geometry/furniture/furniture';
import { inCounter } from '../model/kitchenAppliance';
import { updateCountertop } from '../model/countertops';
import { formatLength } from '../model/units';
import type { Countertop, Id, Point, Variant } from '../model/types';
import { cancelPreview, commitVariant, flash, previewVariant, setSelection, useEditor, type OverlayLabel, type Selection } from '../store/editor';
import { snapCtPoint } from './countertopTool';
import { setOverlay, tolerance, variant } from './helpers';
import type { ToolPointer } from './types';

export type CtHit =
  | { id: Id; kind: 'vertex' | 'edge'; index: number }
  | { id: Id; kind: 'cutout'; cutoutId: Id }
  | { id: Id; kind: 'body' };

/**
 * Что у столешницы под курсором. Сначала — части выбранной (вершины, вырезы, стороны),
 * потом стороны любых столешниц; тело — только если body (после мебели: шкафы под столешницей выбираются кликом).
 */
export function hitCountertop(v: Variant, p: Point, tol: number, sel: Selection, body: boolean): CtHit | null {
  const list = Object.values(v.countertops ?? {});
  const selected = sel.kind === 'countertop' ? v.countertops?.[sel.id] : undefined;
  if (selected) {
    const vi = selected.points.findIndex((q) => dist(q, p) <= tol * 1.3);
    if (vi >= 0) return { id: selected.id, kind: 'vertex', index: vi };
    const cut = selected.cutouts.find((x) => pointInPolygon(p, cutoutPolygon(selected, x)));
    if (cut) return { id: selected.id, kind: 'cutout', cutoutId: cut.id };
    // выбранную столешницу тащат за середину, даже если под ней шкафы (раньше щелчок забирал шкаф — 13.12.2026); техника в ней — своя
    const onTop = Object.values(v.furniture).some((f) => inCounter(f) && pointInPolygon(p, footprint(f)));
    if (!onTop && pointInPolygon(p, selected.points) && ctEdgeDist(selected, p) > tol) return { id: selected.id, kind: 'body' };
  }
  for (const c of selected ? [selected, ...list.filter((x) => x.id !== selected.id)] : list) {
    const ne = nearestEdge(c, p);
    if (ne.d <= tol) return { id: c.id, kind: 'edge', index: ne.k };
  }
  if (body) {
    for (const c of list) if (pointInPolygon(p, c.points)) return { id: c.id, kind: 'body' };
  }
  return null;
}

const ctEdgeDist = (c: Countertop, p: Point) => nearestEdge(c, p).d;

export function selectCtHit(h: CtHit): void {
  setSelection({
    kind: 'countertop',
    id: h.id,
    part: h.kind === 'vertex' || h.kind === 'edge' ? { kind: h.kind, index: h.index } : h.kind === 'cutout' ? { kind: 'cutout', id: h.cutoutId } : undefined,
  });
}

function edgeLabels(c: Countertop, unit: ReturnType<typeof useEditor.getState>['project']['settings']['unit']): OverlayLabel[] {
  return c.points.map((_, k) => {
    const e = ctEdge(c, k);
    return { at: { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 }, text: formatLength(e.length, unit) };
  });
}

/** Перетаскивание части столешницы. */
export class CountertopDrag {
  private base: Variant | null = null;
  private hit: CtHit | null = null;
  private start: Point = { x: 0, y: 0 };
  private error: string | null = null;

  begin(v: Variant, hit: CtHit, start: Point): void {
    this.base = v;
    this.hit = hit;
    this.start = start;
    this.error = null;
  }

  move(e: ToolPointer): void {
    const v = this.base!;
    const h = this.hit!;
    const c = v.countertops[h.id];
    if (!c) return;
    const st = useEditor.getState().project.settings;
    const delta = sub(e.world, this.start);
    let r: CtEdit;
    let guides: { from: Point; to: Point }[] | undefined;
    if (h.kind === 'vertex') {
      const s = snapCtPoint(e, v, null, c.id);
      r = ctMoveVertex(c, h.index, s.point, st.lock90);
    } else if (h.kind === 'edge') {
      const ed = ctEdge(c, h.index);
      let off = dot(delta, ed.out);
      if (st.snapObjects) {
        // сторона прилипает к параллельным граням стен, коробов, шкафов и краям других столешниц
        const lines = [
          ...wallSnapLines(getDerived(v).geom),
          ...boxSnapLines(Object.values(v.boxes)),
          ...furnitureSnapLines(Object.values(v.furniture)),
        ].map((l) => ({ a: l.a, b: l.b }));
        for (const o of Object.values(v.countertops)) {
          if (o.id === c.id) continue;
          for (let k = 0; k < o.points.length; k++) lines.push({ a: o.points[k], b: o.points[(k + 1) % o.points.length] });
        }
        const tol = tolerance(e, 10);
        let best = tol;
        for (const l of lines) {
          if (Math.abs(Math.abs(dot(normalize(sub(l.b, l.a)), ed.d)) - 1) > 1e-3) continue;
          const val = dot(sub(l.a, ed.a), ed.out);
          if (Math.abs(val - off) < best) {
            best = Math.abs(val - off);
            off = val;
            guides = [{ from: l.a, to: l.b }];
          }
        }
      } else if (st.snapGrid) off = Math.round(off / st.gridStep) * st.gridStep;
      r = ctMoveEdge(c, h.index, off, st.lock90);
    } else if (h.kind === 'cutout') {
      const x = c.cutouts.find((q) => q.id === h.cutoutId);
      if (!x) return;
      const ed = ctEdge(c, x.edge);
      const along = Math.round(x.along + dot(delta, ed.d));
      const inset = Math.max(0, Math.round(x.inset - dot(delta, ed.out)));
      const next = updateCountertop(v, c.id, { cutouts: c.cutouts.map((q) => (q.id === x.id ? { ...q, along, inset } : q)) });
      previewVariant(next);
      this.error = null;
      setOverlay({
        labels: [
          { at: e.world, text: `от начала стороны ${formatLength(along - x.width / 2, st.unit)}, от края ${formatLength(inset, st.unit)}` },
        ],
      });
      return;
    } else {
      let d = delta;
      if (st.snapGrid) d = { x: Math.round(d.x / st.gridStep) * st.gridStep, y: Math.round(d.y / st.gridStep) * st.gridStep };
      r = ctTranslate(c, d);
      // не заходит в стены и короба (как мебель; Alt / «Ограничения» выкл. — свободно): берём наибольшую долю сдвига, не хуже исходного
      const room = st.furnitureLimits && !e.alt ? ctRoom(v) : undefined;
      if (room && !('error' in r)) {
        const hitArea = (pts: Point[]) => [...room.walls, ...room.boxes.filter((b) => b.z0 < c.elevation + c.thickness).map((b) => b.poly)].reduce((sum, q) => sum + overlap(q, pts), 0);
        const base0 = hitArea(c.points);
        if (hitArea(r.points) > base0 + 1) {
          let lo = 0;
          let hi = 1;
          for (let i = 0; i < 12; i++) {
            const m = (lo + hi) / 2;
            const t = ctTranslate(c, scale(d, m));
            if (!('error' in t) && hitArea(t.points) <= base0 + 1) lo = m;
            else hi = m;
          }
          r = ctTranslate(c, scale(d, lo));
        }
      }
    }
    if ('error' in r) {
      this.error = r.error;
      previewVariant(v);
      setOverlay({ labels: [{ at: e.world, text: r.error }] });
      return;
    }
    this.error = null;
    const next = updateCountertop(v, c.id, { points: r.points });
    previewVariant(next);
    setOverlay({ labels: edgeLabels(next.countertops[c.id], st.unit), guides });
  }

  end(): void {
    if (this.error) {
      flash(this.error);
      cancelPreview();
    } else commitVariant('Правка столешницы', variant());
    this.base = null;
  }
}

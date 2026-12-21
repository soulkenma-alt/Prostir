// Правка формы короба инструментом «Выбор»: вершины и стороны выбранного короба.
import { boxPolygon, boxSnapLines } from '../geometry/walls/boxes';
import { boxMoveEdge, boxMoveVertex } from '../geometry/walls/boxShape';
import { ctEdge, nearestEdge } from '../geometry/kitchen/countertop';
import { getDerived } from '../geometry/derived';
import { furnitureSnapLines, wallSnapLines } from '../geometry/furniture/furnitureSnap';
import { dist, dot, normalize, sub } from '../geometry/vec';
import { updateBoxes } from '../model/items';
import { formatLength } from '../model/units';
import type { DuctBox, Id, Point, Variant } from '../model/types';
import { cancelPreview, commitVariant, flash, previewVariant, useEditor, type Selection } from '../store/editor';
import { levelPieces } from '../geometry/walls/levels';
import { roomAt } from '../geometry/walls/rooms';
import { projectOnSegment } from '../geometry/segment';
import { AlignSnapper } from './align';
import { snapContourPoint } from './contourSnap';
import { setOverlay, tolerance, variant } from './helpers';
import type { ToolPointer } from './types';

/** zone — контур перепада пола / потолка (у выбранной комнаты), правится так же. */
export type BoxPartHit = { id: Id; kind: 'vertex' | 'edge'; index: number; zone?: boolean };

/** Перепад как короб по контуру — для общих функций правки. */
const zoneBox = (id: Id, points: Point[]): DuctBox => ({ id, name: '', shape: 'poly', x: 0, y: 0, rotation: 0, width: 0, depth: 0, height: null, points });

/** Вершина или сторона перепада в выбранной комнате. */
export function hitLevelPart(v: Variant, p: Point, tol: number, sel: Selection): BoxPartHit | null {
  if (sel.kind !== 'room') return null;
  const room = roomAt(getDerived(v).rooms, sel.point);
  if (!room) return null;
  const own = levelPieces(v)
    .filter((x) => x.room.key === room.key)
    .map((x) => x.zone)
    .reverse();
  for (const z of own) {
    const i = z.contour.findIndex((q) => dist(q, p) <= tol * 1.3);
    if (i >= 0) return { id: z.id, kind: 'vertex', index: i, zone: true };
  }
  for (const z of own) {
    const ne = nearestEdge({ points: z.contour }, p);
    // сторона на стене — это стена (её и тянут), а не перепад
    if (ne.d <= tol * 0.8 && !onWall(v, z.contour, ne.k)) return { id: z.id, kind: 'edge', index: ne.k, zone: true };
  }
  return null;
}

function onWall(v: Variant, pts: Point[], k: number): boolean {
  const a = pts[k];
  const b = pts[(k + 1) % pts.length];
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  return wallSnapLines(getDerived(v).geom).some((l) => projectOnSegment(m, l.a, l.b).dist < 5);
}

/** Вершина или сторона у выбранного (одного) короба. */
export function hitBoxPart(v: Variant, p: Point, tol: number, sel: Selection): BoxPartHit | null {
  if (sel.kind !== 'box' || sel.ids.length !== 1) return null;
  const b = v.boxes[sel.ids[0]];
  if (!b || b.round) return null;
  const poly = boxPolygon(b);
  const vi = poly.findIndex((q) => dist(q, p) <= tol * 1.3);
  if (vi >= 0) return { id: b.id, kind: 'vertex', index: vi };
  const ne = nearestEdge({ points: poly }, p);
  if (ne.d <= tol * 0.8) return { id: b.id, kind: 'edge', index: ne.k };
  return null;
}

function labels(b: DuctBox, unit: ReturnType<typeof useEditor.getState>['project']['settings']['unit']) {
  const poly = boxPolygon(b);
  return poly.map((a, i) => {
    const c = poly[(i + 1) % poly.length];
    return { at: { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }, text: formatLength(dist(a, c), unit) };
  });
}

export class BoxShapeDrag {
  private base: Variant | null = null;
  private hit: BoxPartHit | null = null;
  private start: Point = { x: 0, y: 0 };
  private error: string | null = null;
  private align = new AlignSnapper();

  begin(v: Variant, hit: BoxPartHit, start: Point): void {
    this.base = v;
    this.hit = hit;
    this.start = start;
    this.error = null;
    this.align.reset();
  }

  move(e: ToolPointer): void {
    const v = this.base!;
    const h = this.hit!;
    const z = h.zone ? v.levelZones?.[h.id] : undefined;
    const b = z ? zoneBox(z.id, z.contour) : v.boxes[h.id];
    if (!b) return;
    const st = useEditor.getState().project.settings;
    let r: DuctBox | { error: string };
    let guides: { from: Point; to: Point }[] | undefined;
    if (h.kind === 'vertex') {
      r = boxMoveVertex(b, h.index, snapContourPoint(e, v, [], this.align, new Set([h.id])).snap.point, st.lock90);
    } else {
      const ed = ctEdge({ points: boxPolygon(b) }, h.index);
      let off = dot(sub(e.world, this.start), ed.out);
      if (st.snapObjects) {
        // сторона прилипает к параллельным граням стен, других коробов и мебели
        const lines = [...wallSnapLines(getDerived(v).geom), ...boxSnapLines(Object.values(v.boxes).filter((x) => x.id !== b.id)), ...furnitureSnapLines(Object.values(v.furniture))];
        let best = tolerance(e, 10);
        for (const l of lines) {
          if (Math.abs(Math.abs(dot(normalize(sub(l.b, l.a)), ed.d)) - 1) > 1e-3) continue;
          const val = dot(sub(l.a, ed.a), ed.out);
          if (Math.abs(val - off) < best) {
            best = Math.abs(val - off);
            off = val;
            guides = [{ from: l.a, to: l.b }];
          }
        }
      }
      if (!guides && st.snapGrid) off = Math.round(off / 10) * 10;
      r = boxMoveEdge(b, h.index, off, st.lock90);
    }
    if ('error' in r) {
      this.error = r.error;
      previewVariant(v);
      setOverlay({ labels: [{ at: e.world, text: r.error }] });
      return;
    }
    this.error = null;
    previewVariant(z ? { ...v, levelZones: { ...v.levelZones, [z.id]: { ...z, contour: r.points! } } } : updateBoxes(v, [b.id], { shape: 'poly', points: r.points }));
    setOverlay({ labels: labels(r, st.unit), guides });
  }

  end(): void {
    if (this.error) {
      flash(this.error);
      cancelPreview();
    } else commitVariant(this.hit?.zone ? 'Контур перепада' : 'Форма короба', variant());
    this.base = null;
  }
}

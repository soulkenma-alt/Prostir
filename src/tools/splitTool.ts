import { snapAlong, wallStops } from '../geometry/walls/wallJoint';
import { splitWall } from '../commands/actions';
import { getDerived } from '../geometry/derived';
import { hitWall } from '../geometry/hit';
import { projectOnSegment } from '../geometry/segment';
import { add, dist, lerp, midpoint, normalize, scale, sub } from '../geometry/vec';
import { formatLength } from '../model/units';
import type { Id, Point } from '../model/types';
import { flash, useEditor } from '../store/editor';
import { parseExactInput } from './exactInput';
import { setOverlay, setStatus, tolerance, variant, wallsEditable } from './helpers';
import type { Tool, ToolPointer } from './types';

/** Разделение стены в выбранной точке. */
export class SplitTool implements Tool {
  id = 'split' as const;
  private target: { wallId: Id; point: Point; fromStart: boolean; ref?: Point } | null = null;
  private pressed = false;

  activate(): void {
    this.target = null;
    this.update();
  }

  deactivate(): void {
    this.target = null;
    setOverlay({});
  }

  private track(e: ToolPointer): void {
    const v = variant();
    const g = getDerived(v).geom;
    const wallId = hitWall(g, e.world, tolerance(e));
    if (!wallId) {
      this.target = null;
    } else {
      const gw = g.walls.get(wallId)!;
      const pr = projectOnSegment(e.world, gw.a, gw.b);
      const st = useEditor.getState().project.settings;
      const fromStart = pr.t <= 0.5;
      // линия соседней стены (её угол или грань) важнее сетки; Alt — свободно
      const r = snapAlong(pr.t * gw.length, gw.length, st.snapObjects && !e.alt ? wallStops(v, gw.a, gw.b, [wallId]) : [], tolerance(e, 10), st.snapGrid && !e.alt ? st.gridStep : 1);
      this.target = { wallId, point: lerp(gw.a, gw.b, r.s / gw.length), fromStart, ...(r.stop ? { ref: r.stop.ref } : {}) };
    }
    this.update();
  }

  pointerDown(e: ToolPointer): void {
    if (e.button !== 0) return;
    this.pressed = true;
    this.track(e);
  }

  pointerMove(e: ToolPointer): void {
    this.track(e);
  }

  pointerUp(e: ToolPointer): void {
    if (!this.pressed) return;
    this.pressed = false;
    this.track(e);
    if (!this.target) return;
    if (!wallsEditable()) {
      flash('Слой «Стены» скрыт или заблокирован');
      return;
    }
    splitWall(this.target.wallId, this.target.point);
    useEditor.setState({ selection: { kind: 'none' } });
    this.target = null;
    this.update();
  }

  abortGesture(): void {
    this.pressed = false;
  }

  cancel(): boolean {
    return false;
  }

  applyLength(text: string): boolean {
    if (!this.target) return false;
    const parsed = parseExactInput(text, useEditor.getState().project.settings.unit);
    if (!parsed) return false;
    const v = variant();
    const w = v.walls[this.target.wallId];
    if (!w) return false;
    const a = v.nodes[w.startNodeId];
    const b = v.nodes[w.endNodeId];
    const from = this.target.fromStart ? a : b;
    const to = this.target.fromStart ? b : a;
    const l = parsed.values[0];
    if (l <= 0 || l >= dist(a, b)) {
      flash('Расстояние должно быть меньше длины стены');
      return true;
    }
    splitWall(w.id, add(from, scale(normalize(sub(to, from)), l)));
    this.target = null;
    this.update();
    return true;
  }

  private update(): void {
    const unit = useEditor.getState().project.settings.unit;
    const t = this.target;
    if (t) {
      const v = variant();
      const w = v.walls[t.wallId];
      const a = v.nodes[w.startNodeId];
      const b = v.nodes[w.endNodeId];
      setOverlay({
        markers: [t.point],
        ...(t.ref ? { alignGuides: [{ from: t.ref, to: t.point }], alignTargets: [t.ref] } : {}),
        labels: [
          { at: midpoint(a, t.point), text: formatLength(dist(a, t.point), unit) },
          { at: midpoint(t.point, b), text: formatLength(dist(t.point, b), unit) },
        ],
      });
    } else setOverlay({});
    setStatus({
      hint: 'Наведите на стену и кликните, где её разделить. Можно ввести расстояние от ближнего конца.',
      acceptsLength: !!t,
      lengthPrompt: 'Расстояние от ближнего конца',
    });
  }
}

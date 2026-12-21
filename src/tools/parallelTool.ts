// «Параллельная стена» (ТЗ60 п. 9): клик по стене, затем курсором (или числом) — на каком расстоянии в свету от её грани;
// новая стена идёт через всю комнату (addParallelWall — та же функция, что в панели стены).
import { addParallelWallAction } from '../commands/actions';
import { computeWallGeometry } from '../geometry/walls/joints';
import { getDerived } from '../geometry/derived';
import { hitWall } from '../geometry/hit';
import { add, dot, midpoint, normalize, perp, scale, sub } from '../geometry/vec';
import { formatLength } from '../model/units';
import { addParallelWall } from '../model/wallConstraints';
import type { Id, Point } from '../model/types';
import type { WallProps } from '../model/ops';
import { flash, useEditor } from '../store/editor';
import { parseExactInput } from './exactInput';
import { setOverlay, setStatus, tolerance, variant, wallsEditable } from './helpers';
import type { Tool, ToolPointer } from './types';

/** Сторона стены и расстояние от её грани до точки (в свету, перпендикулярно). */
export function parallelTarget(wallId: Id, at: Point): { side: 'min' | 'max'; distance: number; face: [Point, Point]; nIn: Point } | null {
  const v = variant();
  const w = v.walls[wallId];
  const gw = computeWallGeometry(v).walls.get(wallId);
  if (!w || !gw) return null;
  const a = v.nodes[w.startNodeId];
  const b = v.nodes[w.endNodeId];
  const u = normalize(sub(b, a));
  const side = dot(sub(at, a), perp(u)) > 0 ? 'max' : 'min';
  const nIn = side === 'max' ? perp(u) : scale(perp(u), -1);
  const face = (side === 'max' ? gw.maxFace : gw.minFace) as [Point, Point];
  return { side, distance: dot(sub(at, face[0]), nIn), face, nIn };
}

export class ParallelTool implements Tool {
  id = 'parallel' as const;
  /** Выбранная стена (шаг 2) и стена под курсором (шаг 1). */
  private base: Id | null = null;
  private hover: Id | null = null;
  private at: Point | null = null;
  private kind: 'partition' | 'bearing' = 'partition';

  activate(): void {
    this.base = null;
    this.hover = null;
    this.update();
  }

  deactivate(): void {
    this.base = null;
    this.hover = null;
    setOverlay({});
  }

  private props(): WallProps {
    const st = useEditor.getState().project.settings;
    return { kind: this.kind, thickness: st.defaultThickness[this.kind], alignment: 'right', height: st.defaultHeight };
  }

  /** Расстояние по курсору: шаг сетки (если привязка) или 10 мм. */
  private distance(): { side: 'min' | 'max'; distance: number; face: [Point, Point]; nIn: Point } | null {
    if (!this.base || !this.at) return null;
    const t = parallelTarget(this.base, this.at);
    if (!t) return null;
    const st = useEditor.getState().project.settings;
    const step = st.snapGrid ? st.gridStep : 10;
    return { ...t, distance: Math.max(step, Math.round(t.distance / step) * step) };
  }

  pointerDown(e: ToolPointer): void {
    if (e.button !== 0) return;
    this.at = e.world;
    if (!this.base) {
      const id = hitWall(getDerived(variant()).geom, e.world, tolerance(e));
      if (!id) return;
      if (variant().walls[id]?.kind === 'virtual') {
        flash('От условной границы параллельную стену не строим — выберите стену');
        return;
      }
      this.base = id;
      this.update();
      return;
    }
    const t = this.distance();
    if (t) this.place(t.distance, t.side);
  }

  pointerMove(e: ToolPointer): void {
    this.at = e.world;
    if (!this.base) this.hover = hitWall(getDerived(variant()).geom, e.world, tolerance(e));
    this.update();
  }

  pointerUp(): void {}

  abortGesture(): void {}

  keyDown(e: KeyboardEvent): boolean {
    // B — несущая / перегородка
    if (this.base && (e.key === 'b' || e.key === 'B' || e.key === 'и' || e.key === 'И')) {
      this.kind = this.kind === 'partition' ? 'bearing' : 'partition';
      this.update();
      return true;
    }
    return false;
  }

  cancel(): boolean {
    if (!this.base) return false;
    this.base = null;
    this.update();
    return true;
  }

  applyLength(text: string): boolean {
    if (!this.base) return false;
    const p = parseExactInput(text, useEditor.getState().project.settings.unit);
    if (!p || !(p.values[0] > 0)) return false;
    const side = this.distance()?.side;
    this.place(p.values[0], side);
    return true;
  }

  private place(distance: number, side?: 'min' | 'max'): void {
    if (!wallsEditable()) {
      flash('Слой «Стены» скрыт или заблокирован');
      return;
    }
    const before = variant();
    addParallelWallAction(this.base!, distance, this.kind, side);
    if (variant() !== before) {
      this.base = null;
      useEditor.setState({ selection: { kind: 'none' } });
    }
    this.update();
  }

  private update(): void {
    const unit = useEditor.getState().project.settings.unit;
    const kindName = this.kind === 'partition' ? 'перегородка' : 'несущая';
    if (!this.base) {
      const g = this.hover ? getDerived(variant()).geom.walls.get(this.hover) : undefined;
      setOverlay(g ? { guides: [{ from: g.a, to: g.b }] } : {});
      setStatus({ hint: 'Клик по стене, от которой отмерить параллельную', acceptsLength: false });
      return;
    }
    const t = this.distance();
    const g = getDerived(variant()).geom.walls.get(this.base);
    if (!t || !g) {
      setOverlay(g ? { guides: [{ from: g.a, to: g.b }] } : {});
      setStatus({ hint: `Отведите курсор в комнату — расстояние в свету; или введите число (${kindName}, B — сменить)`, acceptsLength: true, lengthPrompt: 'Расстояние в свету' });
      return;
    }
    const res = addParallelWall(variant(), this.base, t.distance, this.props(), t.side);
    const m = midpoint(t.face[0], t.face[1]);
    const to = add(m, scale(t.nIn, t.distance));
    setOverlay({
      guides: [{ from: g.a, to: g.b }],
      ...(res.error ? {} : { previewVariant: res.variant }),
      dims: [{ from: m, to, text: formatLength(t.distance, unit) }],
    });
    setStatus({
      hint: res.error ? `✕ ${res.error}` : `Клик — поставить ${kindName} на ${formatLength(t.distance, unit)} в свету; число — точно; B — несущая/перегородка; Esc — другая стена`,
      acceptsLength: true,
      lengthPrompt: 'Расстояние в свету',
      lengthInitial: String(Math.round(t.distance)),
    });
  }
}

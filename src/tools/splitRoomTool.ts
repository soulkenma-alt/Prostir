// «Разделить комнату» (ТЗ v2 §3): курсор у стены — предпросмотр перегородки поперёк комнаты через эту точку; клик — поставить.
// Число — расстояние вдоль грани от её начала. Комната делится при записи (relabelAfterEdit: большая часть сохраняет название и номер,
// мебель и точки остаются на месте и относятся к части, где их центр). Undo — как у любой правки.
import { splitRoomAction } from '../commands/actions';
import { computeWallGeometry } from '../geometry/walls/joints';
import { getDerived } from '../geometry/derived';
import { hitWall } from '../geometry/hit';
import { dot, normalize, perp, sub } from '../geometry/vec';
import { formatLength } from '../model/units';
import { splitRoomAcross } from '../model/wallConstraints';
import type { Id, Point } from '../model/types';
import type { WallProps } from '../model/ops';
import { flash, useEditor } from '../store/editor';
import { parseExactInput } from './exactInput';
import { setOverlay, setStatus, tolerance, variant, wallsEditable } from './helpers';
import type { Tool, ToolPointer } from './types';

export class SplitRoomTool implements Tool {
  id = 'splitRoom' as const;
  private wall: Id | null = null;
  private at: Point | null = null;
  private kind: 'partition' | 'bearing' = 'partition';

  activate(): void {
    this.wall = null;
    this.update();
  }

  deactivate(): void {
    this.wall = null;
    setOverlay({});
  }

  private props(): WallProps {
    const st = useEditor.getState().project.settings;
    return { kind: this.kind, thickness: st.defaultThickness[this.kind], alignment: 'center', height: st.defaultHeight };
  }

  /** Положение вдоль грани: шаг сетки при привязке, иначе 10 мм. */
  private along(): number | undefined {
    if (!this.wall || !this.at) return undefined;
    const v = variant();
    const w = v.walls[this.wall];
    const gw = computeWallGeometry(v).walls.get(this.wall);
    if (!w || !gw) return undefined;
    const a = v.nodes[w.startNodeId];
    const u = normalize(sub(v.nodes[w.endNodeId], a));
    const face = dot(sub(this.at, a), perp(u)) > 0 ? gw.maxFace : gw.minFace;
    const st = useEditor.getState().project.settings;
    const step = st.snapGrid ? st.gridStep : 10;
    return Math.round(dot(sub(this.at, face[0]), u) / step) * step;
  }

  pointerDown(e: ToolPointer): void {
    if (e.button !== 0) return;
    this.track(e.world, tolerance(e));
    if (this.wall) this.place(this.along());
  }

  pointerMove(e: ToolPointer): void {
    this.track(e.world, tolerance(e) * 4);
    this.update();
  }

  private track(p: Point, tol: number): void {
    this.at = p;
    const id = hitWall(getDerived(variant()).geom, p, tol);
    if (id && variant().walls[id]?.kind !== 'virtual') this.wall = id;
    else if (!id) this.wall = null;
  }

  pointerUp(): void {}

  abortGesture(): void {}

  keyDown(e: KeyboardEvent): boolean {
    if (e.key === 'b' || e.key === 'B' || e.key === 'и' || e.key === 'И') {
      this.kind = this.kind === 'partition' ? 'bearing' : 'partition';
      this.update();
      return true;
    }
    return false;
  }

  cancel(): boolean {
    return false;
  }

  applyLength(text: string): boolean {
    if (!this.wall || !this.at) return false;
    const p = parseExactInput(text, useEditor.getState().project.settings.unit);
    if (!p || !(p.values[0] >= 0)) return false;
    this.place(p.values[0]);
    return true;
  }

  private place(offset?: number): void {
    if (!wallsEditable()) {
      flash('Слой «Стены» скрыт или заблокирован');
      return;
    }
    if (!this.wall || !this.at) return;
    if (splitRoomAction(this.wall, this.at, this.kind, offset)) {
      this.wall = null;
      useEditor.setState({ selection: { kind: 'none' } });
    }
    this.update();
  }

  private update(): void {
    const unit = useEditor.getState().project.settings.unit;
    const kindName = this.kind === 'partition' ? 'перегородка' : 'несущая';
    if (!this.wall || !this.at) {
      setOverlay({});
      setStatus({ hint: `Наведите на стену комнаты — где поставить ${kindName} поперёк; B — несущая/перегородка`, acceptsLength: false });
      return;
    }
    const along = this.along();
    const res = splitRoomAcross(variant(), this.wall, this.at, this.props(), along);
    const g = getDerived(variant()).geom.walls.get(this.wall);
    const dims = [];
    if (res.from && res.to) dims.push({ from: res.from, to: res.to, text: formatLength(Math.hypot(res.to.x - res.from.x, res.to.y - res.from.y), unit) });
    setOverlay({ guides: g ? [{ from: g.a, to: g.b }] : [], ...(res.error ? {} : { previewVariant: res.variant }), dims });
    setStatus({
      hint: res.error
        ? `✕ ${res.error}`
        : `Клик — ${kindName} на ${formatLength(res.along ?? 0, unit)} от начала стены (длина ${formatLength(res.length ?? 0, unit)}); число — точно; B — несущая/перегородка`,
      acceptsLength: true,
      lengthPrompt: 'От начала стены',
      lengthInitial: String(Math.round(res.along ?? 0)),
    });
  }
}

import { signedArea } from '../geometry/polygon';
import type { SnapOptions } from '../geometry/snap';
import { getActiveVariant } from '../model/factory';
import { flipAlignment, type WallProps } from '../model/ops';
import type { Id, Point, Variant, WallAlignment } from '../model/types';
import { useEditor, type Overlay, type ToolStatus } from '../store/editor';
import type { ToolPointer } from './types';

/** Допуск захвата в мм: на пальце крупнее. */
export function tolerance(e: Pick<ToolPointer, 'pointerType'>, px = 8): number {
  const s = useEditor.getState().view.scale;
  return (e.pointerType === 'touch' ? px * 2.2 : px) / s;
}

export function snapOptions(e: Pick<ToolPointer, 'pointerType'>, extra: Partial<SnapOptions> = {}): SnapOptions {
  const st = useEditor.getState().project.settings;
  return {
    grid: st.snapGrid,
    gridStep: st.gridStep,
    angle: st.snapAngle,
    objects: st.snapObjects,
    tolerance: tolerance(e, 10),
    ...extra,
  };
}

export function setOverlay(overlay: Overlay): void {
  useEditor.setState({ overlay });
}

export function setStatus(status: ToolStatus): void {
  useEditor.setState({ toolStatus: status });
}

export function wallsEditable(): boolean {
  const s = useEditor.getState();
  const l = s.project.layers.walls;
  return l.visible && !l.locked && s.workspace !== 'finish';
}

export function variant(): Variant {
  return getActiveVariant(useEditor.getState().project);
}

/** Свойства новой стены из панели инструментов. */
export function newWallProps(alignment: WallAlignment): WallProps {
  const s = useEditor.getState();
  return {
    kind: s.newWall.kind,
    thickness: s.newWall.thickness,
    alignment,
    height: s.project.settings.defaultHeight,
    ...(s.newWall.kind === 'virtual' && s.newWall.zone ? { zone: true } : {}),
  };
}

/**
 * Сторона толщины при рисовании «по внутренней грани»: если обход положительный (комната слева
 * от направления рисования), толщина уходит вправо, и наоборот.
 */
export function alignmentForPath(points: Point[], flipped: boolean): WallAlignment {
  if (useEditor.getState().project.settings.drawMode === 'center') return 'center';
  const area = points.length >= 3 ? signedArea(points) : 0;
  const base: WallAlignment = area >= 0 ? 'right' : 'left';
  return flipped ? flipAlignment(base) : base;
}

/** Временный вариант для предпросмотра ломаной. */
export function previewPolyline(points: Point[], closed: boolean, props: WallProps): Variant {
  const nodes: Variant['nodes'] = {};
  const walls: Variant['walls'] = {};
  const ids: Id[] = points.map((p, i) => {
    const id = `p${i}`;
    nodes[id] = { id, x: p.x, y: p.y };
    return id;
  });
  const n = closed ? ids.length : ids.length - 1;
  for (let i = 0; i < n; i++) {
    const id = `w${i}`;
    walls[id] = { id, startNodeId: ids[i], endNodeId: ids[(i + 1) % ids.length], ...props };
  }
  return { id: 'preview', name: '', nodes, walls, roomLabels: {}, openings: {}, furniture: {}, boxes: {}, countertops: {}, points: {}, routes: {}, groups: {}, groupOrder: [], roomOrder: [], finishes: { floors: {}, walls: {}, ceilings: {} } };
}

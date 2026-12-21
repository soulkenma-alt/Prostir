// Точка контура кликами (балка, короб, перепад, участок): углы стен и колонн, затем выравнивание с ними по вертикали и горизонтали —
// в том числе когда точка лежит на стене (скользит вдоль неё).
import { planCorners } from '../geometry/walls/contourSnap';
import { snapPoint, type SnapResult } from '../geometry/snap';
import { dist, normalize, sub } from '../geometry/vec';
import type { Id, Point, Variant } from '../model/types';
import { useEditor } from '../store/editor';
import { AlignSnapper, freeAxes, type AlignResult } from './align';
import { snapOptions, tolerance } from './helpers';
import type { ToolPointer } from './types';

export interface ContourSnap {
  snap: SnapResult;
  aligned: AlignResult | null;
}

export function snapContourPoint(e: ToolPointer, v: Variant, points: Point[], align: AlignSnapper, skip?: Set<Id>): ContourSnap {
  const anchor = points[points.length - 1] ?? null;
  const s = snapPoint(e.world, v, snapOptions(e, { anchor }));
  if (!useEditor.getState().project.settings.snapObjects) return { snap: s, aligned: null };
  if (s.kind === 'node' || s.kind === 'corner') return { snap: s, aligned: null };
  const corners = planCorners(v, skip);
  let near: Point | null = null;
  let nd = tolerance(e, 10);
  for (const p of corners) {
    const d = dist(p, e.world);
    if (d < nd) {
      nd = d;
      near = p;
    }
  }
  if (near) return { snap: { point: near, kind: 'corner' }, aligned: null };
  let axes = { x: true, y: true };
  if (s.kind === 'angle') axes = freeAxes(s, anchor);
  else if (s.kind === 'wall' || s.kind === 'midpoint') {
    // на стене — только вдоль неё
    const w = s.wallId ? v.walls[s.wallId] : undefined;
    const u = w && v.nodes[w.startNodeId] && v.nodes[w.endNodeId] ? normalize(sub(v.nodes[w.endNodeId], v.nodes[w.startNodeId])) : null;
    axes = { x: !!u && Math.abs(u.y) < 1e-3, y: !!u && Math.abs(u.x) < 1e-3 };
    // луч от прошлой точки ровно по вертикали / горизонтали уже упёрся в стену — он важнее
    if (anchor && (Math.abs(s.point.x - anchor.x) < 1e-6 || Math.abs(s.point.y - anchor.y) < 1e-6)) axes = { x: false, y: false };
  }
  const r = align.apply(e.world, s.point, [...corners, ...points.slice(0, -1)], tolerance(e, 10), tolerance(e, 24), axes);
  return r.guides.length ? { snap: { ...s, point: r.point }, aligned: r } : { snap: s, aligned: null };
}

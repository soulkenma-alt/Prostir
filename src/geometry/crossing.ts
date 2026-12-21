import type { FurnitureItem, Variant } from '../model/types';
import { convexOverlap, footprint } from './furniture/furniture';
import { computeWallGeometry } from './walls/joints';
import { isSolidWall } from '../model/wallKind';

/**
 * Предметы, через которые прошла новая или перенесённая стена (перегородка поставлена прямо через мебель).
 * Условные границы не считаются — они не препятствие.
 */
export function furnitureCrossedByWalls(before: Variant, after: Variant): FurnitureItem[] {
  const changed = Object.values(after.walls).filter((w) => {
    if (!isSolidWall(w)) return false;
    const old = before.walls[w.id];
    if (!old || old.startNodeId !== w.startNodeId || old.endNodeId !== w.endNodeId || old.thickness !== w.thickness) return true;
    const moved = (id: string) => {
      const a = before.nodes[id];
      const b = after.nodes[id];
      return !a || !b || a.x !== b.x || a.y !== b.y;
    };
    return moved(w.startNodeId) || moved(w.endNodeId);
  });
  if (changed.length === 0) return [];
  const geom = computeWallGeometry(after).walls;
  const polys = changed.map((w) => geom.get(w.id)?.polygon).filter((p): p is NonNullable<typeof p> => !!p && p.length >= 3);
  const out: FurnitureItem[] = [];
  for (const f of Object.values(after.furniture ?? {})) {
    const fp = footprint(f);
    if (polys.some((p) => convexOverlap(p, fp, 1))) out.push(f);
  }
  return out;
}

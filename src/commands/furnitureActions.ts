// Точное положение мебели: расстояния до стен/соседей, центрирование, выравнивание группы.
import { getDerived } from '../geometry/derived';
import { axes, edgeDistances, footprint, type Direction, type RayHit } from '../geometry/furniture/furniture';
import { bounds } from '../geometry/polygon';
import { roomAt } from '../geometry/walls/rooms';
import { add, dot, scale } from '../geometry/vec';
import { getActiveVariant } from '../model/factory';
import { updateFurniture } from '../model/items';
import type { FurnitureItem, Id, Point, Variant } from '../model/types';
import { commitVariant, flash, useEditor } from '../store/editor';
import { itemObstacles } from '../tools/furniturePlace';

const v = () => getActiveVariant(useEditor.getState().project);
const locked = () => {
  const l = useEditor.getState().project.layers.furniture;
  if (l.locked || !l.visible) {
    flash('Слой «Мебель» скрыт или заблокирован');
    return true;
  }
  return false;
};

/** Куда сдвигается предмет, когда расстояние в эту сторону уменьшается. */
function dirVector(f: FurnitureItem, dir: Direction): Point {
  const { ux, uy } = axes(f);
  return dir === 'right' ? ux : dir === 'left' ? scale(ux, -1) : dir === 'front' ? uy : scale(uy, -1);
}

/** Расстояния от краёв предмета до ближайших препятствий (или только до стен и коробов). */
export function furnitureDistances(variant: Variant, f: FurnitureItem, wallsOnly: boolean): Map<Direction, RayHit> {
  const hits = edgeDistances(f, itemObstacles(variant, f, new Set([f.id]), wallsOnly), ['left', 'right', 'back', 'front'], 20000);
  return new Map(hits.map((h) => [h.dir, h]));
}

/** Поставить предмет так, чтобы расстояние в сторону dir стало value. */
export function setFurnitureDistance(id: Id, dir: Direction, value: number, wallsOnly: boolean): void {
  if (locked()) return;
  const variant = v();
  const f = variant.furniture[id];
  if (!f) return;
  const hit = furnitureDistances(variant, f, wallsOnly).get(dir);
  if (!hit) {
    flash('В эту сторону нет стены или предмета');
    return;
  }
  const p = add({ x: f.x, y: f.y }, scale(dirVector(f, dir), hit.distance - value));
  commitVariant('Расстояние от предмета', updateFurniture(variant, [id], { x: p.x, y: p.y }));
}

/** По центру между соседями слева-справа (u) или сзади-спереди (v), или по центру комнаты. */
export function centerFurniture(id: Id, how: 'u' | 'v' | 'room', wallsOnly: boolean): void {
  if (locked()) return;
  const variant = v();
  const f = variant.furniture[id];
  if (!f) return;
  const { ux, uy } = axes(f);
  let c: Point = { x: f.x, y: f.y };
  if (how === 'room') {
    const room = roomAt(getDerived(variant).rooms, c);
    if (!room) {
      flash('Предмет не в комнате');
      return;
    }
    for (const u of [ux, uy]) {
      const ts = room.contour.map((p) => dot(p, u));
      c = add(c, scale(u, (Math.min(...ts) + Math.max(...ts)) / 2 - dot(c, u)));
    }
  } else {
    const hits = furnitureDistances(variant, f, wallsOnly);
    const [a, b, u] = how === 'u' ? (['left', 'right', ux] as const) : (['back', 'front', uy] as const);
    const ha = hits.get(a);
    const hb = hits.get(b);
    if (!ha || !hb) {
      flash('С одной из сторон нет стены или предмета');
      return;
    }
    c = add(c, scale(u, (hb.distance - ha.distance) / 2));
  }
  commitVariant('По центру', updateFurniture(variant, [id], { x: c.x, y: c.y }));
}

export type GroupAlign = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';

/** Выровнять выбранные предметы по первому: края или центры (по осям плана). */
export function alignFurnitureGroup(ids: Id[], how: GroupAlign): void {
  if (locked()) return;
  const variant = v();
  const items = ids.map((id) => variant.furniture[id]).filter(Boolean);
  if (items.length < 2) return;
  const bb = (f: FurnitureItem) => bounds(footprint(f));
  const r = bb(items[0]);
  let next = variant;
  for (const f of items.slice(1)) {
    const b = bb(f);
    let dx = 0;
    let dy = 0;
    if (how === 'left') dx = r.minX - b.minX;
    else if (how === 'right') dx = r.maxX - b.maxX;
    else if (how === 'hcenter') dx = (r.minX + r.maxX - b.minX - b.maxX) / 2;
    else if (how === 'top') dy = r.minY - b.minY;
    else if (how === 'bottom') dy = r.maxY - b.maxY;
    else dy = (r.minY + r.maxY - b.minY - b.maxY) / 2;
    next = updateFurniture(next, [f.id], { x: f.x + dx, y: f.y + dy });
  }
  commitVariant('Выровнять мебель', next);
}

/** Зазор между двумя предметами по оси плана, где они разнесены (второй двигается). */
export function furnitureGap(variant: Variant, ids: Id[]): { axis: 'x' | 'y'; gap: number; sign: number } | null {
  const [a, b] = ids.map((id) => variant.furniture[id]);
  if (!a || !b) return null;
  const A = bounds(footprint(a));
  const B = bounds(footprint(b));
  const gx = Math.max(B.minX - A.maxX, A.minX - B.maxX);
  const gy = Math.max(B.minY - A.maxY, A.minY - B.maxY);
  if (gx < -0.5 && gy < -0.5) return null;
  if (gx >= gy) return { axis: 'x', gap: gx, sign: B.minX >= A.maxX - 0.5 ? 1 : -1 };
  return { axis: 'y', gap: gy, sign: B.minY >= A.maxY - 0.5 ? 1 : -1 };
}

export function setFurnitureGap(ids: Id[], value: number): void {
  if (locked()) return;
  const variant = v();
  const g = furnitureGap(variant, ids);
  const b = variant.furniture[ids[1]];
  if (!g || !b) return;
  const d = (value - g.gap) * g.sign;
  commitVariant('Зазор между предметами', updateFurniture(variant, [b.id], g.axis === 'x' ? { x: b.x + d } : { y: b.y + d }));
}

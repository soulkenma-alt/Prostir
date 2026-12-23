// Выровнять точки кнопками (22.12.2026): светильники — в ряд, равномерно, по центру комнаты; розетки — на одну высоту, равномерно.
import { roomCenter, wallDistances, type FreeSide } from '../geometry/eng/pointAlign';
import { besideOpening } from '../geometry/eng/openingClash';
import { pointTieDims } from '../geometry/eng/eng';
import { hostOnWall, pointPos, pointSystem, updatePoints } from '../model/eng';
import { systemLayer } from '../model/engCatalog';
import { getActiveVariant } from '../model/factory';
import { edgeRise, shownHeight } from '../model/pointSize';
import type { EngPoint, Id, Point, Variant } from '../model/types';
import { commitVariant, flash, useEditor } from '../store/editor';

const cur = () => getActiveVariant(useEditor.getState().project);
const locked = (pts: EngPoint[]): boolean => {
  const layers = useEditor.getState().project.layers;
  if (!pts.some((p) => layers[systemLayer(pointSystem(p))].locked)) return false;
  flash('Слой точек заблокирован');
  return true;
};
const shift = (v: Variant, p: EngPoint, d: Point): Variant => updatePoints(v, [p.id], { x: p.x + d.x, y: p.y + d.y });

/** Свободные: в ряд по первой точке. 'y' — в горизонтальный ряд (одинаковый Y), 'x' — в вертикальный. */
export function alignFree(ids: Id[], axis: 'x' | 'y'): void {
  const v = cur();
  const pts = ids.map((id) => v.points[id]).filter((p) => p && !p.host);
  if (pts.length < 2 || locked(pts)) return;
  commitVariant(
    'Выровнять в ряд',
    updatePoints(
      v,
      pts.map((p) => p.id),
      { [axis]: pts[0][axis] },
    ),
  );
}

/** Равные промежутки между крайними: свободные — по прямой между ними, настенные — вдоль своей стены. */
export function spreadPoints(ids: Id[]): void {
  const v = cur();
  const pts = ids.map((id) => v.points[id]).filter(Boolean);
  if (pts.length < 3 || locked(pts)) return;
  const at = new Map(pts.map((p) => [p.id, pointPos(v, p)]));
  // крайние — самая далёкая пара
  let ends: [EngPoint, EngPoint] = [pts[0], pts[1]];
  let far = -1;
  for (const a of pts)
    for (const b of pts) {
      const d = Math.hypot(at.get(a.id)!.x - at.get(b.id)!.x, at.get(a.id)!.y - at.get(b.id)!.y);
      if (d > far) [far, ends] = [d, [a, b]];
    }
  const [a, b] = [at.get(ends[0].id)!, at.get(ends[1].id)!];
  const u = { x: (b.x - a.x) / (far || 1), y: (b.y - a.y) / (far || 1) };
  const T = (p: EngPoint) => (at.get(p.id)!.x - a.x) * u.x + (at.get(p.id)!.y - a.y) * u.y;
  // настенные — только вдоль одной стены
  if (pts.some((p) => !!p.host !== !!pts[0].host || (p.host && Math.abs(-(at.get(p.id)!.x - a.x) * u.y + (at.get(p.id)!.y - a.y) * u.x) > 5)))
    return flash('Равномерно — для точек на одной стене или для светильников на потолке');
  let next = v;
  [...pts]
    .sort((p, q) => T(p) - T(q))
    .forEach((p, i) => {
      const d = (far * i) / (pts.length - 1);
      if (!p.host) {
        next = updatePoints(next, [p.id], { x: a.x + u.x * d, y: a.y + u.y * d });
        return;
      }
      const w = v.walls[p.host.wallId];
      const [n0, n1] = [v.nodes[w.startNodeId], v.nodes[w.endNodeId]];
      const k = ((n1.x - n0.x) * u.x + (n1.y - n0.y) * u.y) / Math.hypot(n1.x - n0.x, n1.y - n0.y);
      next = updatePoints(next, [p.id], { host: hostOnWall(v, { ...p.host, offset: p.host.offset + (d - T(p)) * k }) });
    });
  commitVariant('Равные промежутки', next);
}

/** Низ (или верх — по настройке) прибора — как у первой точки. */
export function sameHeight(ids: Id[]): void {
  const v = cur();
  const pts = ids.map((id) => v.points[id]).filter(Boolean);
  if (pts.length < 2 || locked(pts)) return;
  const from = useEditor.getState().project.settings.heightFrom;
  const h = shownHeight(pts[0], from);
  let next = v;
  for (const p of pts) next = updatePoints(next, [p.id], { height: h + edgeRise(p, from), heightAuto: false });
  commitVariant('На одну высоту', next);
}

/** Одна точка — в центр комнаты; несколько — всей группой. */
export function centerInRoom(ids: Id[]): void {
  const v = cur();
  const pts = ids.map((id) => v.points[id]).filter((p) => p && !p.host);
  const c = pts.length ? roomCenter(v, pts[0]) : null;
  if (!c || locked(pts)) return;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const d = { x: c.x - (Math.min(...xs) + Math.max(...xs)) / 2, y: c.y - (Math.min(...ys) + Math.max(...ys)) / 2 };
  commitVariant(
    'По центру комнаты',
    pts.reduce((n, p) => shift(n, p, d), v),
  );
}

/** Расстояние свободной точки до стены — числом. */
export function setWallDistance(id: Id, side: FreeSide, value: number): void {
  const v = cur();
  const p = v.points[id];
  const td = p && !p.host ? wallDistances(v, p) : null;
  if (!td || locked([p])) return;
  const d = (value - td[side].d) * (side === 'left' || side === 'top' ? 1 : -1);
  const to = side === 'left' || side === 'right' ? { x: p.x + d, y: p.y } : { x: p.x, y: p.y + d };
  const max = side === 'left' || side === 'right' ? td.left.d + td.right.d : td.top.d + td.bottom.d;
  if (value > max) return flash('Дальше противоположной стены — столько места нет');
  commitVariant('Место точки', updatePoints(v, [id], to));
}

/** ⚠ «поверх проёма»: сдвинуть вдоль стены до ближайшего места рядом с окном или дверью. */
export function movePointOffOpening(id: Id): void {
  const v = getActiveVariant(useEditor.getState().project);
  const p = v.points[id];
  if (!p?.host) return;
  const host = besideOpening(v, { ...p, host: p.host }, pointTieDims(v, p));
  if (!host) return flash('Рядом с проёмом нет места — передвиньте сами или на другую стену');
  commitVariant('Точка: рядом с проёмом', updatePoints(v, [id], { host }));
}

// Инженерия: точки, трассы, группы. Чистые функции: Variant → Variant.
import { exitOf, pipeGap, routePort } from '../geometry/eng/devicePorts';
import { wallOffsets } from '../geometry/walls/joints';
import { projectOnSegment } from '../geometry/segment';
import { samplePath, segmentSamples } from '../geometry/spline';
import { add, cross, dist, dot, normalize, perp, scale, sub } from '../geometry/vec';
import { GROUP_COLORS, pointType, systemLayer } from './engCatalog';
import { uid } from './factory';
import type { CircuitGroup, EngPoint, EngRoute, EngSystem, Id, LayerId, Point, Variant, WallHost } from './types';
import { pointPlace } from './pointNiche';
import { isSolidWall } from './wallKind';

/** Положение и поворот точки: на стене — по грани стены (едет вместе со стеной), иначе x, y. */
export function pointPos(v: Variant, p: EngPoint): { x: number; y: number; rotation: number } {
  const h = p.host;
  const w = h ? v.walls[h.wallId] : undefined;
  if (h && w) {
    const a = v.nodes[w.startNodeId];
    const b = v.nodes[w.endNodeId];
    if (a && b) {
      const d = normalize(sub(b, a));
      const n = perp(d);
      const [oMin, oMax] = wallOffsets(w);
      const out = h.side === 'max' ? n : scale(n, -1);
      const o = h.reveal ? v.openings[h.reveal.openingId] : undefined;
      if (h.reveal && o && o.wallId === h.wallId) {
        // в откосе: на торце проёма, на глубине depth от грани комнаты, значком внутрь проёма
        const half = (o.width + (o.kind === 'window' && o.balconyDoor ? o.balconyDoor.width : 0)) / 2;
        const s = h.reveal.end === 'start' ? o.offset - half : o.offset + half;
        const face = h.side === 'max' ? oMax : oMin;
        const depth = Math.min(Math.abs(oMax - oMin), Math.max(0, h.reveal.depth));
        const q = add(add(a, scale(d, s)), scale(n, face - Math.sign(face - (oMax + oMin) / 2 || 1) * depth));
        const look = h.reveal.end === 'start' ? d : scale(d, -1);
        const rotation = ((Math.atan2(-look.x, look.y) * 180) / Math.PI + 360) % 360;
        return { x: q.x, y: q.y, rotation: Math.round(rotation * 1e6) / 1e6 };
      }
      const q = add(add(a, scale(d, h.offset)), scale(n, h.side === 'max' ? oMax : oMin));
      const rotation = ((Math.atan2(-out.x, out.y) * 180) / Math.PI + 360) % 360;
      return { x: q.x, y: q.y, rotation: Math.round(rotation * 1e6) / 1e6 };
    }
  }
  return { x: p.x, y: p.y, rotation: p.rotation };
}

export function pointSystem(p: Pick<EngPoint, 'type'>): EngSystem {
  return pointType(p.type)?.system ?? 'power';
}

export function pointLayer(p: Pick<EngPoint, 'type'>): LayerId {
  return systemLayer(pointSystem(p));
}

/** Вершины трассы: привязанные к точкам берутся из положения точки. */
export function routePoints(v: Variant, r: EngRoute): Point[] {
  return r.points.map((q, i) => {
    const id = r.attach[i];
    const p = id ? v.points[id] : undefined;
    if (!p) return q;
    return routeEnd(v, p, r, i === 0);
  });
}

/** Где труба трассы подходит к точке: у прибора с выводами — к нужному выводу (подача, обратка, холодная…). */
export function routeEnd(v: Variant, p: EngPoint, r: Pick<EngRoute, 'system' | 'line'>, first: boolean): Point {
  const pp = pointPlace(v, p);
  const q = routePort(p, r, first);
  if (!q) return { x: pp.x, y: pp.y };
  const a = (pointPos(v, p).rotation * Math.PI) / 180;
  // в пол, в боковую стену, открыто — перед стеной, где идут трубы прибора
  const out = p.host && exitOf(p) ? pipeGap(p) : 0;
  return { x: pp.x + Math.cos(a) * q.x - Math.sin(a) * out, y: pp.y + Math.sin(a) * q.x + Math.cos(a) * out };
}
/** Высота, на которой труба подходит к точке, мм от пола; стояк идёт от пола до потолка — труба врезается в него на своей высоте z. */
export const routeEndZ = (p: EngPoint, r: Pick<EngRoute, 'system' | 'line'>, first: boolean, z = 0): number =>
  pointType(p.type)?.symbol === 'riser' ? z : p.height + (routePort(p, r, first)?.z ?? 0);

/** Ломаная для отрисовки, длины и 3D: у кривой — с промежуточными точками. */
export function routePath(v: Variant, r: EngRoute): Point[] {
  return samplePath(routePoints(v, r), !!r.closed, r.shape === 'curve');
}

/** Промежуточные точки каждого участка (для выбора мышью и 3D). */
export function routeSegmentSamples(v: Variant, r: EngRoute): Point[][] {
  return segmentSamples(routePoints(v, r), !!r.closed, r.shape === 'curve');
}

export function addPoints(v: Variant, pts: EngPoint[]): Variant {
  const points = { ...v.points };
  for (const p of pts) points[p.id] = p;
  return { ...v, points };
}

export function updatePoints(v: Variant, ids: Id[], patch: Partial<EngPoint>): Variant {
  const points = { ...v.points };
  for (const id of ids) if (points[id]) points[id] = { ...points[id], ...patch, id };
  return { ...v, points };
}

/** Удалить точки; привязки трасс к ним снимаются (вершина остаётся на месте). */
export function deletePoints(v: Variant, ids: Id[]): Variant {
  const set = new Set(ids);
  const points = { ...v.points };
  for (const id of ids) delete points[id];
  const routes: Record<Id, EngRoute> = {};
  for (const r of Object.values(v.routes)) {
    const pts = routePoints(v, r);
    routes[r.id] = r.attach.some((a) => a && set.has(a)) ? { ...r, points: pts, attach: r.attach.map((a) => (a && set.has(a) ? null : a)) } : r;
  }
  // светильники, которыми управлял удалённый выключатель, — без этой связи
  const linked = Object.values(points).some((p) => p.control?.some((c) => set.has(c.switchId)));
  if (linked)
    for (const p of Object.values(points))
      if (p.control?.some((c) => set.has(c.switchId))) {
        const control = p.control.filter((c) => !set.has(c.switchId));
        points[p.id] = { ...p, control: control.length ? control : undefined };
      }
  return { ...v, points, routes };
}

export function addRoute(v: Variant, r: EngRoute): Variant {
  return { ...v, routes: { ...v.routes, [r.id]: r } };
}

export function updateRoute(v: Variant, id: Id, patch: Partial<EngRoute>): Variant {
  const r = v.routes[id];
  if (!r) return v;
  return { ...v, routes: { ...v.routes, [id]: { ...r, ...patch, id } } };
}

export function deleteRoutes(v: Variant, ids: Id[]): Variant {
  const routes = { ...v.routes };
  for (const id of ids) delete routes[id];
  return { ...v, routes };
}

export function addGroup(v: Variant, name?: string): { variant: Variant; id: Id } {
  const id = uid();
  const n = v.groupOrder.length + 1;
  const g: CircuitGroup = { id, name: name ?? `Группа ${n}`, breaker: 16, curve: 'C', rcd: 0, cable: 2.5, color: GROUP_COLORS[(n - 1) % GROUP_COLORS.length] };
  return { variant: { ...v, groups: { ...v.groups, [id]: g }, groupOrder: [...v.groupOrder, id] }, id };
}

export function updateGroup(v: Variant, id: Id, patch: Partial<CircuitGroup>): Variant {
  const g = v.groups[id];
  if (!g) return v;
  return { ...v, groups: { ...v.groups, [id]: { ...g, ...patch, id } } };
}

/** Удалить группу: точки и трассы остаются, но без группы. */
export function deleteGroup(v: Variant, id: Id): Variant {
  const groups = { ...v.groups };
  delete groups[id];
  const points = Object.fromEntries(Object.values(v.points).map((p) => [p.id, p.groupId === id ? { ...p, groupId: undefined } : p]));
  const routes = Object.fromEntries(Object.values(v.routes).map((r) => [r.id, r.groupId === id ? { ...r, groupId: undefined } : r]));
  return { ...v, groups, points, routes, groupOrder: v.groupOrder.filter((g) => g !== id) };
}

/** Ближайшая к точке грань стены: привязка для настенной точки. */
/** Точка у стены после сдвига вдоль неё: вышла за конец своей стены — на той, чья грань там (часть стены, наложенная стена соседа). */
export function hostOnWall(v: Variant, host: WallHost): WallHost {
  const w = v.walls[host.wallId];
  const a = w && v.nodes[w.startNodeId];
  const b = w && v.nodes[w.endNodeId];
  if (!a || !b || host.reveal || (host.offset >= 0 && host.offset <= dist(a, b))) return host;
  const pp = pointPos(v, { host, x: 0, y: 0, rotation: 0 } as EngPoint);
  const r = (pp.rotation * Math.PI) / 180;
  const look = { x: -Math.sin(r), y: Math.cos(r) };
  const hit = wallHostAt(v, add(pp, scale(look, 1)), 20);
  if (!hit) return host;
  const q = pointPos(v, { host: hit.host, x: 0, y: 0, rotation: 0 } as EngPoint);
  // та же сторона: грань другой стены рядом смотрит туда же
  return Math.abs(Math.cos(((q.rotation - pp.rotation) * Math.PI) / 180) - 1) < 1e-3 ? hit.host : host;
}

export function wallHostAt(v: Variant, p: Point, maxDist: number): { host: WallHost; pos: Point; d: number } | null {
  let best: { host: WallHost; pos: Point; d: number } | null = null;
  for (const w of Object.values(v.walls)) {
    if (!isSolidWall(w)) continue;
    const a = v.nodes[w.startNodeId];
    const b = v.nodes[w.endNodeId];
    if (!a || !b) continue;
    const L = dist(a, b);
    if (L < 1) continue;
    const d = normalize(sub(b, a));
    const n = perp(d);
    const t = dot(sub(p, a), d);
    if (t < 0 || t > L) continue;
    const off = dot(sub(p, a), n);
    const [oMin, oMax] = wallOffsets(w);
    for (const side of ['min', 'max'] as const) {
      const face = side === 'max' ? oMax : oMin;
      // точка со своей стороны грани (или чуть внутри стены)
      const dd = side === 'max' ? off - face : face - off;
      if (dd < -(oMax - oMin) / 2 - 1) continue;
      const ad = Math.abs(dd);
      if (ad > maxDist) continue;
      if (!best || ad < best.d) best = { host: { wallId: w.id, side, offset: t }, pos: add(add(a, scale(d, t)), scale(n, face)), d: ad };
    }
  }
  return best;
}

/**
 * После правки стен настенные точки остаются на месте: если стену разделили или слили,
 * точка переезжает на стену, проходящую через её прежнее положение; стену удалили — точка становится свободной.
 */
export function rehostPoints(before: Variant, after: Variant): Record<Id, EngPoint> {
  const out: Record<Id, EngPoint> = {};
  for (const p of Object.values(after.points ?? {})) {
    const h = p.host;
    if (!h) {
      out[p.id] = p;
      continue;
    }
    const wb = before.walls[h.wallId];
    const wa = after.walls[h.wallId];
    if (wb && wa && wa.startNodeId === wb.startNodeId && wa.endNodeId === wb.endNodeId) {
      out[p.id] = p;
      continue;
    }
    const old = pointPos(before, p);
    if (!wb) {
      out[p.id] = { ...p, ...old, host: null };
      continue;
    }
    const a0 = before.nodes[wb.startNodeId];
    const b0 = before.nodes[wb.endNodeId];
    const dirB = normalize(sub(b0, a0));
    const refB = add(a0, scale(dirB, h.offset));
    let best: { host: WallHost; d: number } | null = null;
    for (const w of Object.values(after.walls)) {
      const a = after.nodes[w.startNodeId];
      const b = after.nodes[w.endNodeId];
      if (!a || !b) continue;
      const dir = normalize(sub(b, a));
      if (Math.abs(cross(dir, dirB)) > 0.01) continue;
      const pr = projectOnSegment(refB, a, b);
      if (pr.dist > Math.max(w.thickness, 1)) continue;
      const same = dot(dir, dirB) > 0;
      const side = same ? h.side : h.side === 'max' ? 'min' : 'max';
      const d = pr.dist - (w.id === h.wallId ? 0.5 : 0);
      if (!best || d < best.d) best = { host: { wallId: w.id, side, offset: pr.t * dist(a, b) }, d };
    }
    out[p.id] = best ? { ...p, host: best.host } : { ...p, ...old, host: null };
  }
  return out;
}

/** Новая точка из каталога. */
export function makePoint(type: string, at: Point, rotation: number, host: WallHost | null, height: number, heightAuto: boolean): EngPoint {
  const t = pointType(type);
  return {
    id: uid(),
    type,
    x: at.x,
    y: at.y,
    rotation,
    host,
    height,
    heightAuto,
    ...(t?.power !== undefined ? { power: t.power } : {}),
  };
}

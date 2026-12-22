import type { Id, Point, Variant } from '../../model/types';
import { computeWallGeometry, endKey, type IncidentEdge, type WallGeometry } from './joints';
import { teeOrigin, withTeeLinks } from './tees';
import { interiorPoint, perimeter, pointInPolygon, signedArea } from '../polygon';
import { samePoint } from '../vec';

export type WallSide = 'min' | 'max';

export interface Room {
  /** Ключ по набору полурёбер — меняется при правке стен, для имени не используется. */
  key: string;
  /** Контур по опорным линиям (узлам). */
  refPolygon: Point[];
  /** Чистовой контур по граням стен. */
  contour: Point[];
  /** Острова внутри комнаты (колонны, отдельные стены). */
  holes: Point[][];
  /** Чистовая площадь, мм². */
  area: number;
  /** Периметр чистового контура, мм. */
  perimeter: number;
  labelPoint: Point;
  /** Какие грани стен обращены в эту комнату. */
  sides: { wallId: Id; side: WallSide }[];
}

interface Face {
  edges: { nodeId: Id; edge: IncidentEdge }[];
  refPolygon: Point[];
  contour: Point[];
  refArea: number;
  component: number;
}

const AREA_EPS = 1; // мм²

/**
 * Поиск комнат как граней планарного графа стен.
 * Обход «грань слева»: на каждом узле берём следующее ребро по часовой от входящего.
 * Внутренние грани имеют положительную площадь, внешняя граница компоненты — отрицательную/нулевую.
 */
export function findRooms(v: Variant, g: WallGeometry, opts: { zones?: boolean; raw?: boolean } = {}): Room[] {
  // стыки по грани: стена, к грани которой примыкает другая, в данных целая — для поиска комнат режем её и связываем перемычкой
  const tv = opts.raw ? null : withTeeLinks(v);
  if (tv) {
    return findRooms(tv, computeWallGeometry(tv), { ...opts, raw: true }).map((room) => ({
      ...room,
      sides: room.sides.flatMap((s) => {
        const id = teeOrigin(s.wallId);
        return id ? [{ ...s, wallId: id }] : [];
      }),
    }));
  }
  // границы зон делят комнату на зоны, но не на комнаты: для комнат их рёбра пропускаем
  const skip = (id: Id) => !opts.zones && !!v.walls[id]?.zone;
  const hasZones = !opts.zones && Object.values(v.walls).some((w) => w.zone);
  if (hasZones) {
    const nodeEdges = new Map<Id, IncidentEdge[]>();
    for (const [n, edges] of g.nodeEdges) {
      const keep = edges.filter((e) => !skip(e.wallId));
      if (keep.length) nodeEdges.set(n, keep);
    }
    const walls = new Map([...g.walls].filter(([id]) => !skip(id)));
    g = { ...g, nodeEdges, walls };
  }
  const index = new Map<string, number>();
  for (const edges of g.nodeEdges.values()) {
    edges.forEach((e, k) => index.set(endKey(e.wallId, e.atStart), k));
  }

  // компоненты связности
  const parent = new Map<Id, Id>();
  const find = (x: Id): Id => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  for (const id of g.nodeEdges.keys()) parent.set(id, id);
  for (const gw of g.walls.values()) {
    const a = find(gw.wall.startNodeId);
    const b = find(gw.wall.endNodeId);
    if (a !== b) parent.set(a, b);
  }
  const compIds = new Map<Id, number>();
  const compOf = (nodeId: Id): number => {
    const r = find(nodeId);
    if (!compIds.has(r)) compIds.set(r, compIds.size);
    return compIds.get(r)!;
  };

  const visited = new Set<string>();
  const faces: Face[] = [];

  for (const [startNode, edges] of g.nodeEdges) {
    for (const startEdge of edges) {
      const startKey = endKey(startEdge.wallId, startEdge.atStart);
      if (visited.has(startKey)) continue;

      const face: Face = { edges: [], refPolygon: [], contour: [], refArea: 0, component: compOf(startNode) };
      let nodeId = startNode;
      let edge = startEdge;
      for (let guard = 0; guard < 100000; guard++) {
        visited.add(endKey(edge.wallId, edge.atStart));
        face.edges.push({ nodeId, edge });
        face.refPolygon.push({ x: v.nodes[nodeId].x, y: v.nodes[nodeId].y });

        const w = v.walls[edge.wallId];
        const dest = edge.atStart ? w.endNodeId : w.startNodeId;
        const destEdges = g.nodeEdges.get(dest)!;
        const twinKey = endKey(edge.wallId, !edge.atStart);
        const k = index.get(twinKey)!;
        const next = destEdges[(k - 1 + destEdges.length) % destEdges.length];
        const nextKey = endKey(next.wallId, next.atStart);
        face.contour.push(g.ends.get(twinKey)!.right, g.ends.get(nextKey)!.left);

        nodeId = dest;
        edge = next;
        if (nextKey === startKey) break;
      }
      face.contour = dedupe(face.contour);
      face.refArea = signedArea(face.refPolygon);
      faces.push(face);
    }
  }

  const inner = faces.filter((f) => f.refArea > AREA_EPS);
  const outer = faces.filter((f) => f.refArea <= AREA_EPS);

  const rooms: Room[] = inner.map((f) => {
    const keys = f.edges.map((e) => endKey(e.edge.wallId, e.edge.atStart)).sort();
    return {
      key: keys.join('|'),
      refPolygon: f.refPolygon,
      contour: f.contour,
      holes: [],
      area: signedArea(f.contour),
      perimeter: perimeter(f.contour),
      labelPoint: interiorPoint(f.contour.length >= 3 ? f.contour : f.refPolygon),
      sides: f.edges.map((e) => ({ wallId: e.edge.wallId, side: e.edge.atStart ? 'max' : 'min' })),
    };
  });

  // Острова: внешняя граница другой компоненты, лежащая внутри комнаты, вычитается из её площади.
  for (const o of outer) {
    const probe = o.refPolygon[0];
    let best = -1;
    let bestArea = Infinity;
    inner.forEach((f, i) => {
      if (f.component === o.component) return;
      if (f.refArea < bestArea && pointInPolygon(probe, f.refPolygon)) {
        best = i;
        bestArea = f.refArea;
      }
    });
    if (best >= 0 && o.contour.length >= 3) {
      rooms[best].holes.push(o.contour);
      rooms[best].area += signedArea(o.contour);
    }
  }

  for (const r of rooms) r.area = Math.max(0, r.area);
  return rooms;
}

function dedupe(pts: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    if (out.length === 0 || !samePoint(out[out.length - 1], p, 1e-6)) out.push(p);
  }
  while (out.length > 1 && samePoint(out[0], out[out.length - 1], 1e-6)) out.pop();
  return out;
}

/** Для каждой стены — какие её грани обращены в комнаты. */
export function wallRoomSides(rooms: Room[]): Map<Id, { min: boolean; max: boolean }> {
  const m = new Map<Id, { min: boolean; max: boolean }>();
  for (const r of rooms) {
    for (const s of r.sides) {
      const cur = m.get(s.wallId) ?? { min: false, max: false };
      cur[s.side] = true;
      m.set(s.wallId, cur);
    }
  }
  return m;
}

export function roomAt(rooms: Room[], p: Point): Room | null {
  let best: Room | null = null;
  for (const r of rooms) {
    if (pointInPolygon(p, r.contour) && !r.holes.some((h) => pointInPolygon(p, h))) {
      if (!best || r.area < best.area) best = r;
    }
  }
  return best;
}

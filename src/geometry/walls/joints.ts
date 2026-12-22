import type { Id, Point, Variant, Wall } from '../../model/types';
import { lineIntersection } from '../segment';
import { add, angleOf, dist, len, normalize, perp, scale, sub } from '../vec';
import { isTeeLink, teeFaceLines } from './tees';

/** Смещения граней стены относительно опорной линии вдоль нормали n = perp(start→end). */
export function wallOffsets(w: Pick<Wall, 'thickness' | 'alignment'> & { offset?: number }): [number, number] {
  const o = w.offset ?? 0;
  switch (w.alignment) {
    case 'left':
      return [o, w.thickness + o];
    case 'right':
      return [-w.thickness + o, o];
    default:
      return [-w.thickness / 2 + o, w.thickness / 2 + o];
  }
}

/** Конец стены в узле, в системе координат «из узла наружу». */
export interface IncidentEdge {
  wallId: Id;
  /** true — узел является startNode стены. */
  atStart: boolean;
  /** Направление из узла вдоль стены (единичное). */
  dir: Point;
  angle: number;
  /** Смещение левой (по ходу dir) грани. */
  leftOff: number;
  /** Смещение правой грани (обычно ≤ 0). */
  rightOff: number;
  thickness: number;
}

export interface WallEnd {
  /** Угол на левой грани (по направлению из узла). */
  left: Point;
  /** Угол на правой грани. */
  right: Point;
}

export interface WallGeom {
  wall: Wall;
  a: Point;
  b: Point;
  length: number;
  /** Контур стены: [start.min, end.min, end.max, start.max]. */
  polygon: Point[];
  /** Грань со стороны отрицательной нормали (offset min). */
  minFace: [Point, Point];
  /** Грань со стороны положительной нормали (offset max). */
  maxFace: [Point, Point];
  startFree: boolean;
  endFree: boolean;
}

export interface WallGeometry {
  walls: Map<Id, WallGeom>;
  /** Ключ — endKey(wallId, atStart). */
  ends: Map<string, WallEnd>;
  /** Рёбра узла, отсортированы по углу. */
  nodeEdges: Map<Id, IncidentEdge[]>;
  /** Заливка «ступицы» в узлах, где сходятся 3+ стены. */
  hubs: { nodeId: Id; polygon: Point[] }[];
  /** С каких сторон стен комнаты (заполняет getDerived): от них отсчитано место окна в толще стены. */
  roomSides?: Map<Id, { min: boolean; max: boolean }>;
  /** Угловое остекление по окнам (заполняет getDerived, `windowCorners`). */
  windowCorners?: Map<Id, { start?: import('./openings').CornerJoin; end?: import('./openings').CornerJoin }>;
}

export const endKey = (wallId: Id, atStart: boolean): string => `${wallId}:${atStart ? 's' : 'e'}`;

const MIN_WALL_LENGTH = 0.5;

export function computeWallGeometry(v: Variant): WallGeometry {
  const all = new Map<Id, IncidentEdge[]>();
  const valid: Wall[] = [];

  for (const w of Object.values(v.walls)) {
    const na = v.nodes[w.startNodeId];
    const nb = v.nodes[w.endNodeId];
    if (!na || !nb || w.startNodeId === w.endNodeId) continue;
    const d = sub(nb, na);
    if (len(d) < MIN_WALL_LENGTH) continue;
    valid.push(w);
    const u = normalize(d);
    const [oMin, oMax] = wallOffsets(w);
    const push = (nodeId: Id, e: IncidentEdge) => {
      const list = all.get(nodeId);
      if (list) list.push(e);
      else all.set(nodeId, [e]);
    };
    push(w.startNodeId, {
      wallId: w.id,
      atStart: true,
      dir: u,
      angle: angleOf(u),
      leftOff: oMax,
      rightOff: oMin,
      thickness: w.thickness,
    });
    const back = scale(u, -1);
    push(w.endNodeId, {
      wallId: w.id,
      atStart: false,
      dir: back,
      angle: angleOf(back),
      leftOff: -oMin,
      rightOff: -oMax,
      thickness: w.thickness,
    });
  }

  // стены под демонтаж не участвуют в стыках остальных и в поиске комнат (стена после ремонта сплошная)
  const gone = new Set(valid.filter((w) => w.demolish).map((w) => w.id));
  let nodeEdges = all;
  let ends: Map<string, WallEnd>;
  let hubs: { nodeId: Id; polygon: Point[] }[];
  if (gone.size) {
    nodeEdges = new Map();
    for (const [n, list] of all) {
      const keep = list.filter((e) => !gone.has(e.wallId));
      if (keep.length) nodeEdges.set(n, keep);
    }
    ({ ends, hubs } = joinEnds(v, nodeEdges));
    // свои концы демонтируемой стены — по всем стенам узла
    const full = joinEnds(v, all).ends;
    for (const id of gone) for (const s of [true, false]) {
      const k = endKey(id, s);
      const e = full.get(k);
      if (e) ends.set(k, e);
    }
  } else ({ ends, hubs } = joinEnds(v, nodeEdges));

  const walls = new Map<Id, WallGeom>();
  for (const w of valid) {
    const s = ends.get(endKey(w.id, true));
    const e = ends.get(endKey(w.id, false));
    if (!s || !e) continue;
    const a = v.nodes[w.startNodeId];
    const b = v.nodes[w.endNodeId];
    // На старте левая грань — max, на конце левая (по ходу «из узла») — min.
    const startMax = s.left;
    const startMin = s.right;
    const endMin = e.left;
    const endMax = e.right;
    const edgesOf = gone.has(w.id) ? all : nodeEdges;
    walls.set(w.id, {
      wall: w,
      a: { x: a.x, y: a.y },
      b: { x: b.x, y: b.y },
      length: dist(a, b),
      polygon: [startMin, endMin, endMax, startMax],
      minFace: [startMin, endMin],
      maxFace: [startMax, endMax],
      startFree: (edgesOf.get(w.startNodeId)?.length ?? 0) === 1,
      endFree: (edgesOf.get(w.endNodeId)?.length ?? 0) === 1,
    });
  }

  return { walls, ends, nodeEdges, hubs };
}

/** Углы граней в узлах (подрезка стен в стыках) и «ступицы» узлов с 3+ стенами. */
function joinEnds(v: Variant, nodeEdges: Map<Id, IncidentEdge[]>): { ends: Map<string, WallEnd>; hubs: { nodeId: Id; polygon: Point[] }[] } {
  const ends = new Map<string, WallEnd>();
  const hubs: { nodeId: Id; polygon: Point[] }[] = [];
  // конец на грани другой стены (стык по грани) — срез вдоль этой грани, без клина
  const faces = teeFaceLines(v);

  for (const [nodeId, edges] of nodeEdges) {
    const face = faces.get(nodeId);
    if (face) {
      const node = v.nodes[nodeId];
      for (const e of edges) {
        if (isTeeLink(e.wallId)) {
          ends.set(endKey(e.wallId, e.atStart), { left: { x: node.x, y: node.y }, right: { x: node.x, y: node.y } });
          continue;
        }
        const cut = (off: number) => {
          const p = add(node, scale(perp(e.dir), off));
          const c = lineIntersection(p, e.dir, face.p, face.u);
          return c && dist(c, p) <= 4 * e.thickness + 1 ? c : p;
        };
        ends.set(endKey(e.wallId, e.atStart), { left: cut(e.leftOff), right: cut(e.rightOff) });
      }
      continue;
    }
    edges.sort((a, b) => a.angle - b.angle);
    const node = v.nodes[nodeId];
    const m = edges.length;
    const lefts: Point[] = new Array(m);
    const rights: Point[] = new Array(m);

    if (m === 1) {
      const e = edges[0];
      lefts[0] = add(node, scale(perp(e.dir), e.leftOff));
      rights[0] = add(node, scale(perp(e.dir), e.rightOff));
    } else {
      for (let k = 0; k < m; k++) {
        const e = edges[k];
        const nx = edges[(k + 1) % m];
        const pe = add(node, scale(perp(e.dir), e.leftOff));
        const pn = add(node, scale(perp(nx.dir), nx.rightOff));
        const c = lineIntersection(pe, e.dir, pn, nx.dir);
        const limit = 4 * Math.max(e.thickness, nx.thickness) + 1;
        if (c && dist(c, node) <= limit) {
          lefts[k] = c;
          rights[(k + 1) % m] = c;
        } else {
          // параллельные или слишком острый угол — без подрезки
          lefts[k] = pe;
          rights[(k + 1) % m] = pn;
        }
      }
    }

    for (let k = 0; k < m; k++) {
      ends.set(endKey(edges[k].wallId, edges[k].atStart), { left: lefts[k], right: rights[k] });
    }

    if (m >= 3) {
      const poly: Point[] = [];
      for (let k = 0; k < m; k++) poly.push(rights[k], lefts[k]);
      hubs.push({ nodeId, polygon: poly });
    }
  }

  return { ends, hubs };
}

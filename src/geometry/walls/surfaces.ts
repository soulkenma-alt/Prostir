// Поверхности помещения для отделки: пол и потолок — чистовой контур комнаты, стены — участки граней стен
// в порядке обхода контура (по участку на каждое ребро контура, лежащее на грани стены). Наклонные стены,
// ниши и выступы получаются сами — это просто рёбра контура. Ребро на условной границе — без стены (открыто).
// Кэш — по ссылке варианта (как derived).
import type { Id, Point, Variant } from '../../model/types';
import { getDerived, type NamedRoom } from '../derived';
import { dist, dot, normalize, sub } from '../vec';

/** Участок стороны стены, видимый из помещения. */
export interface WallSurface {
  /** Стена (null — ребро на условной границе или короб). */
  wallId: Id | null;
  side: 'min' | 'max';
  /** Концы участка на плане — по ходу обхода контура. */
  a: Point;
  b: Point;
  length: number;
  /** Где участок на стене: от начала стены (по её оси), мм; from < to. */
  from: number;
  to: number;
  height: number;
}

export interface RoomSurfaces {
  room: NamedRoom;
  /** Пол: контур, острова; площадь чистовая (короба на полу вычтены), мм². */
  floor: { contour: Point[]; holes: Point[][]; area: number };
  walls: WallSurface[];
  /** Периметр по стенам (без открытых рёбер), мм. */
  wallPerimeter: number;
}

/** Ребро контура лежит на грани, если оба конца ближе TOL к её прямой и внутри её длины (с запасом). */
const TOL = 1.5;

const cache = new WeakMap<Variant, Map<string, RoomSurfaces>>();

export function roomSurfaces(v: Variant, room: NamedRoom): RoomSurfaces {
  let byRoom = cache.get(v);
  if (!byRoom) cache.set(v, (byRoom = new Map()));
  const hit = byRoom.get(room.key);
  if (hit) return hit;

  const { geom } = getDerived(v);
  const c = room.contour;
  const walls: WallSurface[] = [];
  for (let i = 0; i < c.length; i++) {
    const p = c[i];
    const q = c[(i + 1) % c.length];
    const len = dist(p, q);
    if (len < 0.5) continue;
    let found: WallSurface | null = null;
    // у стены, разделённой на части, грани на одной прямой: ребро — той части, с которой перекрывается больше (22.12.2026)
    let best = -Infinity;
    for (const s of room.sides) {
      const g = geom.walls.get(s.wallId);
      if (!g) continue;
      const face = s.side === 'min' ? g.minFace : g.maxFace;
      const d = normalize(sub(face[1], face[0]));
      const n = { x: -d.y, y: d.x };
      if (Math.abs(dot(sub(p, face[0]), n)) > TOL || Math.abs(dot(sub(q, face[0]), n)) > TOL) continue;
      // положение вдоль оси стены (от её опорного начала)
      const axis = normalize(sub(g.b, g.a));
      const tp = dot(sub(p, g.a), axis);
      const tq = dot(sub(q, g.a), axis);
      const lo = Math.min(tp, tq);
      const hi = Math.max(tp, tq);
      const f0 = dot(sub(face[0], g.a), axis);
      const f1 = dot(sub(face[1], g.a), axis);
      const over = Math.min(hi, Math.max(f0, f1)) - Math.max(lo, Math.min(f0, f1));
      if (over < -TOL || over <= best + 1e-6) continue;
      best = over;
      found = { wallId: s.wallId, side: s.side, a: p, b: q, length: len, from: lo, to: hi, height: g.wall.height };
    }
    walls.push(found ?? { wallId: null, side: 'min', a: p, b: q, length: len, from: 0, to: len, height: 0 });
  }
  // стена нулевой толщины («Граница»): обе стороны на одной линии, сторону даёт направление обхода — как у стен с толщиной в этом же контуре
  const along = (w: WallSurface) => {
    const g = geom.walls.get(w.wallId!)!;
    return dot(sub(w.b, w.a), sub(g.b, g.a)) > 0;
  };
  const thin = (w: WallSurface) => !!w.wallId && (geom.walls.get(w.wallId)?.wall.thickness ?? 0) < 1;
  const ref = walls.find((w) => w.wallId && !thin(w));
  if (ref) {
    const alongIsMax = along(ref) === (ref.side === 'max');
    for (const w of walls) if (thin(w)) w.side = along(w) === alongIsMax ? 'max' : 'min';
  }
  const res: RoomSurfaces = {
    room,
    floor: { contour: c, holes: room.holes, area: room.area },
    walls,
    wallPerimeter: walls.filter((w) => w.wallId).reduce((a, w) => a + w.length, 0),
  };
  byRoom.set(room.key, res);
  return res;
}

/** Помещение по метке (labelId) — к нему привязана отделка пола и потолка. */
export function roomByLabel(v: Variant, labelId: Id): NamedRoom | undefined {
  return getDerived(v).rooms.find((r) => r.labelId === labelId);
}

/** Все стороны стен с отделкой, видимые из помещений: «стена + сторона» → помещения. */
export function wallSideRooms(v: Variant): Map<string, NamedRoom[]> {
  const out = new Map<string, NamedRoom[]>();
  for (const r of getDerived(v).rooms)
    for (const s of r.sides) {
      const k = `${s.wallId}:${s.side}`;
      const list = out.get(k) ?? [];
      list.push(r);
      out.set(k, list);
    }
  return out;
}

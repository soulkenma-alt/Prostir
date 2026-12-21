// Отделка пола: участки покрытий в помещениях, отметки чистого пола, перепады у дверей, проверки тёплого пола.
// Приоритет внутри комнаты: свой участок (area) > зона > вся комната. Без React/Konva; кэш по варианту и материалам.
import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from 'polygon-clipping';
import { floorBuild, type FinishMaterial, type FloorFinish } from '../../model/finish';
import { getMaterial } from '../../model/finishCatalog';
import type { Id, Opening, Point, Project, Variant } from '../../model/types';
import { getDerived, type NamedRoom } from '../derived';
import { floorBaseAt, levelPieces, roomFloorBase, zoneDelta } from '../walls/levels';
import { interiorPoint, pointInPolygon } from '../polygon';
import { roomAt } from '../walls/rooms';
import { add, dot, normalize, scale, sub } from '../vec';
import { hasBalconyDoor } from '../../model/windowLayout';

/** Замкнутое кольцо (первая точка повторена в конце) — как отдаёт polygon-clipping. */
export const ring = (pts: Point[]): Ring => [...pts, pts[0]].map((p) => [p.x, p.y] as [number, number]);
export const toPts = (r: Ring): Point[] => r.slice(0, -1).map(([x, y]) => ({ x, y }));
export const polyOf = (contour: Point[], holes: Point[][] = []): Polygon => [ring(contour), ...holes.map(ring)];

function mpArea(mp: MultiPolygon): number {
  let a = 0;
  for (const poly of mp)
    poly.forEach((r, i) => {
      let s = 0;
      for (let k = 0; k + 1 < r.length; k++) s += r[k][0] * r[k + 1][1] - r[k + 1][0] * r[k][1];
      a += (i === 0 ? 1 : -1) * Math.abs(s / 2);
    });
  return a;
}

/** Участок покрытия: что, где, площадь. */
export interface FloorPiece {
  finishId: Id;
  room: NamedRoom;
  /** Многоугольники с дырами (в точках плана). */
  polys: Point[][][];
  area: number;
  level: number;
  thickness: number;
}

/** В какой комнате участок / зона / комната покрытия. */
export function finishRoom(v: Variant, f: FloorFinish): NamedRoom | undefined {
  const rooms = getDerived(v).rooms;
  if (f.target.kind === 'room') {
    const id = f.target.labelId;
    return rooms.find((r) => r.labelId === id);
  }
  if (f.target.kind === 'zone') {
    const id = f.target.labelId;
    return rooms.find((r) => r.zones.some((z) => z.labelId === id));
  }
  return areaRoom(v, f.target.contour);
}

/** Комната участка: по точке внутри контура, иначе — с наибольшим перекрытием. */
export function areaRoom(v: Variant, contour: Point[]): NamedRoom | undefined {
  const rooms = getDerived(v).rooms;
  const hit = roomAt(rooms, interiorPoint(contour)) as NamedRoom | null;
  if (hit) return hit;
  let best: NamedRoom | undefined;
  let bestA = 1e4;
  for (const r of rooms) {
    const a = mpArea(polygonClipping.intersection([polyOf(contour)], [polyOf(r.contour, r.holes)]));
    if (a > bestA) [best, bestA] = [r, a];
  }
  return best;
}

/**
 * Покрытие с отметкой основания: своя, иначе — уровень пола комнаты («Проектирование»); у участка — ещё и перепад под ним.
 */
export function withFloorBase(v: Variant, f: FloorFinish, room = finishRoom(v, f)): FloorFinish {
  if (f.base !== undefined || !room) return f;
  const base = f.target.kind === 'area' ? roomFloorBase(v, room) + zoneDelta(v, interiorPoint(f.target.contour), 'floor') : roomFloorBase(v, room);
  return base ? { ...f, base } : f;
}

const cache = new WeakMap<Variant, FloorPiece[]>();

/** Все участки покрытий варианта (не пересекаются: участок вырезается из зоны, зона — из комнаты). */
export function floorPieces(v: Variant): FloorPiece[] {
  const hit = cache.get(v);
  if (hit) return hit;
  const all = Object.values(v.finishes.floors);
  const out: FloorPiece[] = [];
  for (const room of getDerived(v).rooms) {
    const roomPoly = polyOf(room.contour, room.holes);
    const mine = all.filter((f) => finishRoom(v, f)?.key === room.key);
    if (!mine.length) continue;
    const rank = (f: FloorFinish) => (f.target.kind === 'area' ? 0 : f.target.kind === 'zone' ? 1 : 2);
    // сначала более «частные» — они вырезаются из остальных
    let taken: MultiPolygon = [];
    for (const f of [...mine].sort((a, b) => rank(a) - rank(b))) {
      let shape: MultiPolygon;
      if (f.target.kind === 'room') shape = [roomPoly];
      else if (f.target.kind === 'zone') {
        const id = f.target.labelId;
        const z = room.zones.find((x) => x.labelId === id);
        if (!z) continue;
        shape = [polyOf(z.contour, z.holes)];
      } else shape = polygonClipping.intersection([polyOf(f.target.contour)], [roomPoly]);
      if (taken.length) shape = polygonClipping.difference(shape, taken);
      const area = mpArea(shape);
      if (area < 1e4) continue; // меньше 0,01 м²
      taken = taken.length ? polygonClipping.union(taken, shape) : shape;
      const b = floorBuild(withFloorBase(v, f, room));
      out.push({ finishId: f.id, room, polys: shape.map((p) => p.map(toPts)), area, level: b.level, thickness: b.thickness });
    }
  }
  cache.set(v, out);
  return out;
}

export function pieceAt(v: Variant, p: Point): FloorPiece | undefined {
  const pc = floorPieces(v).find((x) => x.polys.some((poly) => pointInPolygon(p, poly[0]) && !poly.slice(1).some((h) => pointInPolygon(p, h))));
  // покрытие комнаты на подиуме — выше на перепад (у участка он уже в отметке основания)
  const d = pc && v.finishes.floors[pc.finishId]?.target.kind !== 'area' ? zoneDelta(v, p, 'floor') : 0;
  return pc && d ? { ...pc, level: pc.level + d } : pc;
}

/** Перепад чистого пола в дверном проёме. */
export interface DoorStep {
  openingId: Id;
  at: Point;
  a: FloorPiece;
  b: FloorPiece;
  /** b.level − a.level, мм. */
  delta: number;
}

/** Двери и проходы: середина, нормаль стены и на каком расстоянии мерить пол. */
function doorPoints(v: Variant): { o: Opening; c: Point; n: Point; reach: number }[] {
  const out: { o: Opening; c: Point; n: Point; reach: number }[] = [];
  const { geom } = getDerived(v);
  for (const o of Object.values(v.openings)) {
    if ((o.kind === 'window' && !hasBalconyDoor(o)) || o.kind === 'hole') continue;
    const g = geom.walls.get(o.wallId);
    if (!g) continue;
    const d = normalize(sub(g.b, g.a));
    const n = { x: -d.y, y: d.x };
    const c = add(g.a, scale(d, o.offset));
    out.push({ o, c, n, reach: g.wall.thickness / 2 + 300 });
  }
  return out;
}

/** Перепады у дверей и проёмов: уровни пола по обе стороны (на 300 мм от оси стены). */
export function doorSteps(v: Variant): DoorStep[] {
  const out: DoorStep[] = [];
  for (const { o, c, n, reach } of doorPoints(v)) {
    // у пары совпавших стен тело толще — ищем ближайшую точку с покрытием
    let a: FloorPiece | undefined;
    let b: FloorPiece | undefined;
    for (const k of [reach, reach + 200, reach + 400]) {
      a ??= pieceAt(v, add(c, scale(n, -k)));
      b ??= pieceAt(v, add(c, scale(n, k)));
    }
    if (!a || !b || a.room.key === b.room.key) continue;
    out.push({ openingId: o.id, at: c, a, b, delta: b.level - a.level });
  }
  return out;
}

/** Перепады у дверей без отделки хотя бы с одной стороны: сравниваются только заданные уровни пола. */
function bareSteps(v: Variant, done: Set<Id>): { openingId: Id; at: Point; hi: NamedRoom; lo: NamedRoom; delta: number }[] {
  const rooms = getDerived(v).rooms;
  if (!rooms.some((r) => roomFloorBase(v, r)) && !levelPieces(v).some((x) => x.zone.surface === 'floor')) return [];
  return doorPoints(v).flatMap(({ o, c, n, reach }) => {
    if (done.has(o.id)) return [];
    const side = (s: 1 | -1) => {
      for (const k of [reach, reach + 200, reach + 400]) {
        const p = add(c, scale(n, s * k));
        const room = roomAt(rooms, p) as NamedRoom | null;
        if (room) return { room, z: floorBaseAt(v, p) };
      }
      return null;
    };
    const [a, b] = [side(-1), side(1)];
    if (!a || !b || a.room.key === b.room.key) return [];
    const [lo, hi] = a.z <= b.z ? [a, b] : [b, a];
    return [{ openingId: o.id, at: c, hi: hi.room, lo: lo.room, delta: hi.z - lo.z }];
  });
}

/** Перепад, начиная с которого нужен порог / профиль, мм. */
export const STEP_NOTE = 3;
/** Ступенька: заметно и опасно, мм. */
export const STEP_CRITICAL = 20;

/** Тепловое сопротивление слоёв над стяжкой (нагрев в стяжке или клее), м²·К/Вт; неизвестные слои — без вклада. */
export function resistanceAbove(f: FloorFinish, get: (id: Id | undefined) => FinishMaterial | undefined): { r: number; unknown: string[] } {
  const iScreed = f.layers.map((l) => l.kind).lastIndexOf('screed');
  let r = 0;
  const unknown: string[] = [];
  for (const l of f.layers.slice(iScreed + 1)) {
    if (l.kind === 'adhesive') continue;
    const m = get(l.materialId);
    if (m?.thermalR !== undefined) r += m.thermalR;
    else if (m) unknown.push(m.name);
  }
  return { r, unknown };
}

/** Порог, после которого тёплый пол заметно хуже греет (пример, ориентир производителей). */
export const R_LIMIT = 0.15;

export interface FinishIssue {
  key: string;
  level: 'critical' | 'note';
  message: string;
  at: Point;
  openingId?: Id;
  /** Точки меток комнат по обе стороны (выше, ниже) — переход к полу и порядок «сначала текущая комната». */
  rooms?: Point[];
}

/** Проверки отделки пола: перепады у дверей и совместимость с тёплым полом. */
export function floorIssues(v: Variant, p: Pick<Project, 'materials'>): FinishIssue[] {
  const out: FinishIssue[] = [];
  const name = (pc: FloorPiece) => pc.room.displayName;
  const steps = doorSteps(v);
  for (const s of bareSteps(v, new Set(steps.map((x) => x.openingId)))) {
    if (s.delta < STEP_NOTE) continue;
    out.push({
      key: `step-${s.openingId}`,
      level: s.delta >= STEP_CRITICAL ? 'critical' : 'note',
      message: `${s.hi.displayName} ↔ ${s.lo.displayName} · перепад пола ${Math.round(s.delta)} мм: «${s.hi.displayName}» выше${s.delta >= STEP_CRITICAL ? ' — ступенька' : ''}. Если перепад задуман — оставьте.`,
      at: s.at,
      openingId: s.openingId,
      rooms: [s.hi.labelPoint, s.lo.labelPoint],
    });
  }
  for (const s of steps) {
    const d = Math.abs(s.delta);
    if (d < STEP_NOTE) continue;
    const [lo, hi] = s.delta > 0 ? [s.a, s.b] : [s.b, s.a];
    out.push({
      key: `step-${s.openingId}`,
      level: d >= STEP_CRITICAL ? 'critical' : 'note',
      message: `${name(hi)} ↔ ${name(lo)} · перепад ${Math.round(d)} мм: «${name(hi)}» выше — ${d >= STEP_CRITICAL ? 'ступенька, нужен порог или пандус-профиль' : 'нужен порог или переходный профиль'}. Если перепад задуман (ванная ниже) — оставьте.`,
      at: s.at,
      openingId: s.openingId,
      rooms: [hi.room.labelPoint, lo.room.labelPoint],
    });
  }
  const get = (id: Id | undefined) => getMaterial(p, id);
  for (const z of Object.values(v.heating ?? {})) {
    const pc = pieceAt(v, z.at);
    if (!pc) continue;
    const f = v.finishes.floors[pc.finishId];
    if (!f) continue;
    for (const l of f.layers) {
      const m = get(l.materialId);
      if (!m || l.kind === 'screed' || l.kind === 'adhesive') continue;
      if (m.heat && !m.heat.ok)
        out.push({ key: `heat-ok-${f.id}-${l.id}`, level: 'critical', message: `«${m.name}» в «${name(pc)}» — не для тёплого пола (по данным материала).`, at: z.at });
    }
    const fin = get(f.materialId);
    if (fin?.heat?.maxTemp !== undefined)
      out.push({
        key: `heat-t-${f.id}`,
        level: 'note',
        message: `Тёплый пол под «${fin.name}» в «${name(pc)}»: температура поверхности не выше ${fin.heat.maxTemp} °C — ограничьте терморегулятор (сверьте с документацией производителя).`,
        at: z.at,
      });
    const R = resistanceAbove(f, get);
    if (R.r > R_LIMIT)
      out.push({
        key: `heat-r-${f.id}`,
        level: 'note',
        message: `Тепловое сопротивление над нагревом в «${name(pc)}» ${R.r.toFixed(3).replace('.', ',')} м²·К/Вт (больше ${String(R_LIMIT).replace('.', ',')}) — пол будет греть слабее, нужна большая мощность.`,
        at: z.at,
      });
  }
  return out;
}

/** Ось проёма — направление «в комнату b» (для подписи перепада). */
export function stepNormal(v: Variant, s: DoorStep): Point {
  const g = getDerived(v).geom.walls.get(v.openings[s.openingId]?.wallId ?? '');
  if (!g) return { x: 0, y: 1 };
  const d = normalize(sub(g.b, g.a));
  const n = { x: -d.y, y: d.x };
  return dot(sub(s.b.room.labelPoint, s.at), n) >= 0 ? n : scale(n, -1);
}

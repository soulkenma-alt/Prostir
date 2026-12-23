// Коммуникации к сантехнике и технике (22–23.12.2026): поставили ванну, мойку, варочную — вода, слив, розетка, газ встают сами
// на типовых местах и едут за предметом. Точку сдвинули вручную (`serves.own`) — остаётся, где поставлена.
import { edgeRise } from '../../model/pointSize';
import { addPoints, deletePoints, makePoint, pointPos, updatePoints, wallHostAt } from '../../model/eng';
import { pointType } from '../../model/engCatalog';
import type { EngPoint, FurnitureItem, Id, Point, Variant, WallHost } from '../../model/types';
import { GADGET_SOCKET_REACH } from '../furniture/gadgetChecks';
import { pointInPolygon } from '../polygon';
import { behindCooker } from './cooker';
import { fixtureNeeds, type FixtureNeed } from './fixtureNeeds';
import { getDerived } from '../derived';
import { footprint, toWorld } from '../furniture/furniture';
import { dot, sub } from '../vec';
import { openingGeom, wallPoint } from '../walls/openings';
import { hasBalconyDoor } from '../../model/windowLayout';

export { fixtureNeeds, type FixtureNeed };

/** Ближе этого готовый вывод той же системы используется вместо нового, мм. */
const REUSE = 500;
/** Дальше стена за спинкой не ищется: выводы — свободными точками у спинки. */
const WALL_REACH = 400;
type Place = Pick<EngPoint, 'x' | 'y' | 'rotation' | 'host' | 'height'>;

/** Где встанет вывод: на стене за спинкой (у ванны — у короткой стороны) (смотрит туда же, куда фасад) или на полу под предметом. */
function placeOf(v: Variant, f: FurnitureItem, n: FixtureNeed): Place {
  if (n.y !== undefined) return { ...toWorld(f, { x: n.x, y: n.y }), rotation: 0, host: null, height: n.height };
  // skew — насколько стена может быть не параллельна стороне предмета
  const onWall = (from: (k: number) => Point, rotation: number, skew: number, reach = WALL_REACH): Place | null => {
    for (let k = -20; k <= reach; k += 20) {
      const hit = wallHostAt(v, toWorld(f, from(k)), 30);
      const at = hit && face(v, hit.host);
      if (at && inOpening(v, at, n.height)) break;
      if (at && Math.cos(((at.rotation - rotation) * Math.PI) / 180) > Math.cos((skew * Math.PI) / 180)) return { ...at, host: hit.host, height: n.height + edgeRise({ type: n.type }) };
    }
    return null;
  };
  const place =
    (n.end !== undefined && onWall((k) => ({ x: (f.mirror ? 1 : -1) * (f.width / 2 + k), y: n.end! }), f.rotation + (f.mirror ? 90 : -90), 40)) ||
    onWall((k) => ({ x: n.x, y: -f.depth / 2 - k }), f.rotation, 8);
  if (place) return place;
  // общее для комнаты (вентилятор): за прибором стены нет — на ближайшую из других
  if (n.room) {
    const [w, d] = [f.width / 2, f.depth / 2];
    const sides: [(k: number) => Point, number][] = [
      [(k) => ({ x: 0, y: -d - k }), 0],
      [(k) => ({ x: -w - k, y: 0 }), -90],
      [(k) => ({ x: w + k, y: 0 }), 90],
      [(k) => ({ x: 0, y: d + k }), 180],
    ];
    const far = sides.map(([from, turn]) => onWall(from, f.rotation + turn, 40, 4000)).filter((q) => !!q);
    if (far.length) return far.reduce((a, b) => (Math.hypot(a.x - f.x, a.y - f.y) <= Math.hypot(b.x - f.x, b.y - f.y) ? a : b));
  }
  return { ...toWorld(f, { x: n.x, y: -f.depth / 2 }), rotation: f.rotation, host: null, height: n.height };
}
const face = (v: Variant, host: WallHost) => pointPos(v, { host, x: 0, y: 0, rotation: 0 } as EngPoint);

/** За спинкой дверь, проход или стекло окна — в них вывод не ставится. */
function inOpening(v: Variant, at: Point, height: number): boolean {
  const { geom } = getDerived(v);
  return Object.values(v.openings).some((o) => {
    const og = o.cut?.kind === 'recess' ? null : openingGeom(geom, o);
    if (!og || (o.kind === 'window' && !hasBalconyDoor(o) && height < o.sill) || height > o.sill + o.height) return false;
    // проём своей стены или совпавшей с ней стены соседней комнаты
    const q = sub(at, wallPoint(og, og.s0, 0));
    const [s, t] = [dot(q, og.dir), dot(q, og.n)];
    return s > 0 && s < og.s1 - og.s0 && t > og.oMin - 5 && t < og.oMax + 5;
  });
}

/** Коммуникации предмета. */
export const pointsOfItem = (v: Variant, itemId: Id): EngPoint[] => Object.values(v.points ?? {}).filter((p) => p.serves?.itemId === itemId);

/** Точка — в той же комнате, что и предмет (розетка за перегородкой не годится). Комнат нет — любая. */
function sameRoom(v: Variant, f: FurnitureItem, p: EngPoint): boolean {
  const room = getDerived(v).rooms.find((r) => pointInPolygon(f, r.contour));
  const pp = pointPos(v, p);
  return !room || pointInPolygon(toWorld({ ...f, x: pp.x, y: pp.y, rotation: pp.rotation }, { x: 0, y: p.host ? 30 : 0 }), room.contour);
}

/** Переносной технике хватит розетки рядом. */
function socketNear(v: Variant, f: FurnitureItem): boolean {
  const fp = footprint({ ...f, width: f.width + 2 * GADGET_SOCKET_REACH, depth: f.depth + 2 * GADGET_SOCKET_REACH });
  return Object.values(v.points ?? {}).some((p) => p.type.startsWith('socket') && p.type !== 'socketPower' && pointInPolygon(pointPos(v, p), fp) && sameRoom(v, f, p));
}

/** Такой прибор в комнате предмета уже есть (вентилятор — один на комнату). Комнаты нет — ставить некуда. */
function inRoom(v: Variant, f: FurnitureItem, type: string): boolean {
  return !getDerived(v).rooms.some((r) => pointInPolygon(f, r.contour)) || Object.values(v.points ?? {}).some((p) => p.type === type && sameRoom(v, f, p));
}

/** Чего предмету не хватает. */
export function missingNeeds(v: Variant, itemId: Id): FixtureNeed[] {
  const f = v.furniture[itemId];
  if (!f) return [];
  const have = new Set(pointsOfItem(v, itemId).map((p) => p.serves!.key));
  return fixtureNeeds(f, v).filter((n) => !have.has(n.key) && !(n.room && inRoom(v, f, n.type)) && !(n.shared && (socketNear(v, f) || !placeOf(v, f, n).host)));
}

/** Готовый свободный вывод рядом годится: та же система и назначение (вода — вода, розетка — розетка). */
function reusable(v: Variant, f: FurnitureItem, at: Point, type: string, taken: Set<Id>): EngPoint | null {
  const t = pointType(type)!;
  let best: EngPoint | null = null;
  let bd = REUSE;
  for (const p of Object.values(v.points ?? {})) {
    const q = pointType(p.type);
    if (behindCooker(v, f, p)) continue;
    if (!q || p.serves || taken.has(p.id) || q.system !== t.system || q.source) continue;
    // розетка вместо розетки, вывод — только такой же; газ, отопление, климат — тот же тип
    const socket = t.category === 'Розетки' && type !== 'socketPower';
    if (p.type !== type && (socket ? q.category !== 'Розетки' || p.type === 'socketPower' : !['cold', 'hot', 'drain'].includes(t.system) || q.category !== t.category)) continue;
    // к унитазу нужна труба 110, к остальному — 50
    if (t.system === 'drain' && (q.diameter === 110) !== (t.diameter === 110)) continue;
    const pp = pointPos(v, p);
    const d = Math.hypot(pp.x - at.x, pp.y - at.y);
    if (d < bd && sameRoom(v, f, p)) [bd, best] = [d, p];
  }
  return best;
}

/** Подвести к предметам то, чего ещё нет; готовые выводы рядом (оставленные раньше) используются. */
export function withFixturePoints(v: Variant, itemIds: Id[], skip?: (itemId: Id, key: string) => boolean): { variant: Variant; added: EngPoint[]; reused: EngPoint[] } {
  let next = v;
  const added: EngPoint[] = [];
  const reused: EngPoint[] = [];
  for (const id of itemIds) {
    const f = v.furniture[id];
    if (!f) continue;
    for (const n of missingNeeds(next, id)) {
      if (skip?.(id, n.key)) continue;
      const at = placeOf(next, f, n);
      const old = reusable(next, f, at, n.type, new Set(reused.map((p) => p.id)));
      if (old) {
        next = updatePoints(next, [old.id], { serves: { itemId: id, key: n.key, own: true } });
        reused.push(next.points[old.id]);
        continue;
      }
      const p: EngPoint = {
        ...makePoint(n.type, at, at.rotation, at.host, at.height, false),
        ...(n.label ? { label: n.label } : {}),
        ...(n.power ? { power: n.power } : {}),
        serves: { itemId: id, key: n.key },
      };
      next = addPoints(next, [p]);
      added.push(p);
    }
  }
  return { variant: next, added, reused };
}

const samePose = (a: FurnitureItem, b: FurnitureItem) =>
  a === b || (a.x === b.x && a.y === b.y && a.rotation === b.rotation && a.width === b.width && a.depth === b.depth && a.height === b.height && a.elevation === b.elevation && a.param === b.param);

/** Предмет передвинули — его выводы едут за ним; вывод сдвинули сам по себе — он «свой»; предмета нет — выводы без связи. */
export function syncFixturePoints(prev: Variant, next: Variant): Variant {
  let points = next.points;
  const set = (id: Id, patch: Partial<EngPoint>) => {
    if (points === next.points) points = { ...points };
    points[id] = { ...points[id], ...patch };
  };
  const walls = prev.walls !== next.walls || prev.nodes !== next.nodes;
  for (const p of Object.values(next.points ?? {})) {
    if (!p.serves) continue;
    const f = next.furniture[p.serves.itemId];
    if (!f) {
      set(p.id, { serves: undefined });
      continue;
    }
    const was = prev.points?.[p.id];
    const f0 = prev.furniture[f.id];
    if (!was || !f0 || p.serves.own || !was.serves) continue;
    const moved = was !== p && (was.host !== p.host || was.x !== p.x || was.y !== p.y || was.height !== p.height);
    if (samePose(f0, f)) {
      if (moved && !walls) set(p.id, { serves: { ...p.serves, own: true } });
      continue;
    }
    // комнату перенесли целиком — точка уже переехала вместе с ней
    if (moved) continue;
    const n = fixtureNeeds(f, next).find((x) => x.key === p.serves!.key);
    if (n) set(p.id, { type: n.type, ...placeOf(next, f, n) });
  }
  return points === next.points ? next : { ...next, points };
}

/** Выводы стоят не там, где их поставила бы программа (сдвинуты вручную или поставлены по прежним правилам). */
export function fixturesMoved(v: Variant, itemId: Id): boolean {
  const next = resetFixturePoints(v, itemId);
  return pointsOfItem(v, itemId).some((p) => {
    const [a, b] = [pointPos(v, p), pointPos(next, next.points[p.id])];
    return Math.hypot(a.x - b.x, a.y - b.y) > 5;
  });
}

/** «Вернуть на место»: выводы предмета — снова на типовые места (keepOwn — кроме сдвинутых вручную). */
export function resetFixturePoints(v: Variant, itemId: Id, keepOwn = false): Variant {
  const f = v.furniture[itemId];
  if (!f) return v;
  let next = v;
  for (const n of fixtureNeeds(f, v)) {
    const p = pointsOfItem(next, itemId).find((x) => x.serves!.key === n.key);
    if (p && !(keepOwn && p.serves!.own)) next = updatePoints(next, [p.id], { ...placeOf(next, f, n), serves: { itemId, key: n.key } });
  }
  return next;
}

/** Розетку или газ из-за плиты — на её обычное место сбоку; null — сбоку места нет. */
export function movedFromCooker(v: Variant, itemId: Id, pointId: Id): Variant | null {
  const [f, p] = [v.furniture[itemId], v.points[pointId]];
  if (!f || !p) return null;
  const needs = fixtureNeeds(f, v);
  const mine = p.serves?.itemId === itemId;
  const n = (mine && needs.find((x) => x.key === p.serves!.key)) || needs.find((x) => pointType(x.type)?.system === pointType(p.type)?.system);
  if (!n) return null;
  const next = updatePoints(v, [pointId], { ...placeOf(v, f, n), heightAuto: false, ...(mine ? { serves: { itemId, key: n.key } } : {}) });
  return behindCooker(next, f, next.points[pointId]) ? null : next;
}

/** Прибор сменили (индукция → газ): прежние выводы, которые ему больше не нужны, убрать; сдвинутые вручную — оставить. */
export function withoutStale(v: Variant, itemId: Id): Variant {
  const f = v.furniture[itemId];
  if (!f) return v;
  const keys = new Set(fixtureNeeds(f, v).map((n) => n.key));
  const old = pointsOfItem(v, itemId).filter((p) => !keys.has(p.serves!.key) && !p.serves!.own);
  return keys.size && old.length
    ? deletePoints(
        v,
        old.map((p) => p.id),
      )
    : v;
}

/** Кухню пересобрали: выводы убранных приборов уходят вместе с ними (сдвинутые вручную остаются). */
export function withoutOrphans(prev: Variant, next: Variant): Variant {
  const old = Object.values(next.points ?? {}).filter((p) => p.serves && !p.serves.own && prev.furniture[p.serves.itemId] && !next.furniture[p.serves.itemId]);
  return old.length
    ? deletePoints(
        next,
        old.map((p) => p.id),
      )
    : next;
}

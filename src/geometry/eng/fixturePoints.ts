// Коммуникации сантехники и стиральной машины (22.12.2026): поставили ванну, раковину, унитаз — вода, слив и розетка встают сами
// на типовых местах и едут за предметом. Точку сдвинули вручную (`serves.own`) — остаётся, где поставлена.
import { edgeRise } from '../../model/pointSize';
import { addPoints, makePoint, pointPos, updatePoints, wallHostAt } from '../../model/eng';
import { pointType } from '../../model/engCatalog';
import { catalogEntry } from '../../model/catalog';
import type { EngPoint, FurnitureItem, Id, Point, Variant, WallHost } from '../../model/types';
import { ctxOf, paramOf } from '../families';
import { getDerived } from '../derived';
import { toWorld } from '../furniture/furniture';
import { dot, sub } from '../vec';
import { openingGeom, wallPoint } from '../walls/openings';
import { hasBalconyDoor } from '../../model/windowLayout';

export interface FixtureNeed {
  key: string;
  type: string;
  /** Место в осях предмета: x — вдоль спинки; y нет — на стене за спинкой, есть — на полу под предметом. */
  x: number;
  y?: number;
  /** Лучше на стене у короткой стороны предмета (−x), вот здесь вдоль неё; стены там нет — за спинкой. */
  end?: number;
  /** Подпись вывода, когда по типу не видно, что это. */
  label?: string;
  height: number;
}

/** Ближе этого готовый вывод той же системы используется вместо нового, мм. */
const REUSE = 500;
/** Дальше стена за спинкой не ищется: выводы — свободными точками у спинки. */
const WALL_REACH = 400;
/** Горячая слева, холодная справа, по 75 мм от оси (межосевое 150). */
const HALF = 75;

const hotCold = (x: number, height: number, hot = 'hot', cold = 'cold', k = ''): FixtureNeed[] => [
  { key: `hot${k}`, type: hot, x: x - HALF, height },
  { key: `cold${k}`, type: cold, x: x + HALF, height },
];

/** Что подвести к предмету; пусто — коммуникации не нужны. */
export function fixtureNeeds(f: FurnitureItem): FixtureNeed[] {
  const p = paramOf(f);
  const c = p ? ctxOf(f) : null;
  const { width: W, depth: D } = f;
  if (p?.family === 'bath' && c) {
    // слив — как нарисован у ванны; смеситель — у короткой стороны, где слив (22.12.2026); нет там стены — над сливом за спинкой
    const x = -W / 2 + c.n('rim') + 120;
    return [{ key: 'drain', type: 'drainBath', x, y: 0, height: 0 }, ...hotCold(x, 800, 'hotBath', 'coldBath').map((n) => ({ ...n, end: x - n.x }))];
  }
  if (p?.family === 'shower' && c) return [{ key: 'drain', type: c.s('tray') === 'none' ? 'floorDrain' : 'drainBath', x: 0, y: 0, height: 0 }, ...hotCold(0, 1100, 'hotShower', 'coldShower')];
  if (p?.family === 'basin' && c) {
    const xs = c.n('bowls') === 2 ? [-W / 4, W / 4] : [0];
    return xs.flatMap((x, i) => [...hotCold(x, 550, 'hot', 'cold', i ? '2' : ''), { key: i ? 'drain2' : 'drain', type: 'drain50', x, height: 500 }]);
  }
  if (p?.family === 'towelRail' && c) {
    // стояки прибора — над выводами; электрическому нужен только кабель
    const x = W / 2 - c.n('tube') / 2;
    const height = Math.max(100, f.elevation - 50);
    if (c.b('electric')) return [{ key: 'power', type: 'output', label: 'Полотенцесушитель', x, height }];
    return [
      { key: 'hot', type: 'hot', label: 'Подача', x: -x, height },
      { key: 'back', type: 'hot', label: 'Обратка', x, height },
    ];
  }
  if (p?.family === 'toilet' && c) {
    if (c.b('bidet')) return [...hotCold(0, 250), { key: 'drain', type: 'drain50', x: 0, height: 100 }];
    if (c.b('urinal'))
      return [
        { key: 'cold', type: 'coldToilet', x: 0, height: 1200 },
        { key: 'drain', type: 'drain50', x: 0, height: 500 },
      ];
    // бачок в стене (инсталляция): вода — к бачку сверху
    const hidden = c.b('frame');
    return [
      { key: 'cold', type: 'coldToilet', x: 150, height: hidden ? 1000 : 200 },
      { key: 'drain', type: 'drain110', x: 0, height: hidden ? 165 : 125 },
    ];
  }
  if (catalogEntry(f.type)?.symbol === 'washer' || (p?.family === 'gadget' && p.config === 'laundryColumn'))
    return [
      { key: 'cold', type: 'coldWasher', x: -150, height: 800 },
      { key: 'drain', type: 'drainWasher', x: 0, height: 600 },
      { key: 'power', type: 'outWasher', x: 150, height: Math.max(1000, D ? f.elevation + (p ? 1000 : f.height + 150) : 1000) },
    ];
  return [];
}

type Place = Pick<EngPoint, 'x' | 'y' | 'rotation' | 'host' | 'height'>;

/** Где встанет вывод: на стене за спинкой (у ванны — у короткой стороны) (смотрит туда же, куда фасад) или на полу под предметом. */
function placeOf(v: Variant, f: FurnitureItem, n: FixtureNeed): Place {
  if (n.y !== undefined) return { ...toWorld(f, { x: n.x, y: n.y }), rotation: 0, host: null, height: n.height };
  // skew — насколько стена может быть не параллельна стороне предмета
  const onWall = (from: (k: number) => Point, rotation: number, skew: number): Place | null => {
    for (let k = -20; k <= WALL_REACH; k += 20) {
      const hit = wallHostAt(v, toWorld(f, from(k)), 30);
      const at = hit && face(v, hit.host);
      if (at && inOpening(v, at, n.height)) break;
      if (at && Math.cos(((at.rotation - rotation) * Math.PI) / 180) > Math.cos((skew * Math.PI) / 180)) return { ...at, host: hit.host, height: n.height };
    }
    return null;
  };
  const place = (n.end !== undefined && onWall((k) => ({ x: -f.width / 2 - k, y: n.end! }), f.rotation - 90, 40)) || onWall((k) => ({ x: n.x, y: -f.depth / 2 - k }), f.rotation, 8);
  if (place) return place;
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

/** Готовый свободный вывод рядом годится: та же система и назначение (вода — вода, розетка — розетка). */
function reusable(v: Variant, at: Point, type: string, taken: Set<Id>): EngPoint | null {
  const t = pointType(type)!;
  let best: EngPoint | null = null;
  let bd = REUSE;
  for (const p of Object.values(v.points ?? {})) {
    const q = pointType(p.type);
    if (!q || p.serves || taken.has(p.id) || q.system !== t.system || q.source) continue;
    if (t.system === 'power' ? !(p.type === type || q.category === 'Розетки') : q.category !== t.category) continue;
    // к унитазу нужна труба 110, к остальному — 50
    if (t.system === 'drain' && (q.diameter === 110) !== (t.diameter === 110)) continue;
    const pp = pointPos(v, p);
    const d = Math.hypot(pp.x - at.x, pp.y - at.y);
    if (d < bd) [bd, best] = [d, p];
  }
  return best;
}

/** Подвести к предметам то, чего ещё нет; готовые выводы рядом (оставленные раньше) используются. */
export function withFixturePoints(v: Variant, itemIds: Id[]): { variant: Variant; added: EngPoint[]; reused: EngPoint[] } {
  let next = v;
  const added: EngPoint[] = [];
  const reused: EngPoint[] = [];
  for (const id of itemIds) {
    const f = v.furniture[id];
    if (!f) continue;
    const have = new Set(pointsOfItem(next, id).map((p) => p.serves!.key));
    for (const n of fixtureNeeds(f)) {
      if (have.has(n.key)) continue;
      const at = placeOf(next, f, n);
      const old = reusable(next, at, n.type, new Set(reused.map((p) => p.id)));
      if (old) {
        next = updatePoints(next, [old.id], { serves: { itemId: id, key: n.key, own: true } });
        reused.push(old);
        continue;
      }
      const p: EngPoint = {
        ...makePoint(n.type, at, at.rotation, at.host, n.height + (at.host ? edgeRise({ type: n.type }) : 0), false),
        ...(n.label ? { label: n.label } : {}),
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
    const n = fixtureNeeds(f).find((x) => x.key === p.serves!.key);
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
  for (const n of fixtureNeeds(f)) {
    const p = pointsOfItem(next, itemId).find((x) => x.serves!.key === n.key);
    if (p && !(keepOwn && p.serves!.own)) next = updatePoints(next, [p.id], { ...placeOf(next, f, n), serves: { itemId, key: n.key } });
  }
  return next;
}

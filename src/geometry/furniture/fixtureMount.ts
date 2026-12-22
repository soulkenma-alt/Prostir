// Раковина на тумбе (13.12.2026): накладная / мебельная / встраиваемая… — над тумбой встаёт на неё (мебельная — во всю тумбу), едет с ней.
// Смеситель на раковине / борту ванны (12.12.2026): смеситель — отдельный предмет. Поставленный рядом с раковиной
// (до MOUNT_REACH от места под смеситель) встаёт на неё: место — у задней кромки по центру, высота — верх раковины
// (у накладной чаши — столешница позади чаши), поворот — как у раковины. Связь `FurnitureItem.mountOn` — при записи
// смеситель следует за раковиной; раковину удалили — связь снимается; смеситель увели (Alt / далеко) — тоже.
import type { Countertop, FurnitureItem, Id, Point, Variant } from '../../model/types';
import { furniturePieces } from './furnitureShape';
import { pointInPolygon } from '../polygon';
import { paramOf, ctxOf, isPassive } from '../families';
import { BASIN_ON_VANITY, basinAbove, basinBowls } from '../families/bath';

export const MOUNT_REACH = 400;

type HostKind = 'basin' | 'bath' | 'vanity' | 'top';

const basinMount = (f: FurnitureItem): string | null => (paramOf(f)?.family === 'basin' ? (ctxOf(f)?.s('mount') ?? 'overlay') : null);

/** Куда ставится предмет: смеситель — на раковину (deck) или борт ванны (rim); раковина — на тумбу (13.12.2026); остальное — никуда. */
export function mountTarget(f: Pick<FurnitureItem, 'type' | 'param'>): HostKind | null {
  const p = paramOf(f);
  if (p?.family === 'gadget') return ctxOf(f as FurnitureItem)?.s('sit') === 'top' ? 'top' : null;
  if (p?.family === 'basin') {
    const m = basinMount(f as FurnitureItem);
    return m && BASIN_ON_VANITY.has(m) ? 'vanity' : null;
  }
  if (p?.family !== 'faucet') return null;
  const c = ctxOf(f as FurnitureItem);
  const place = c?.s('place') ?? 'deck';
  return place === 'deck' ? 'basin' : place === 'rim' ? 'bath' : null;
}

/** Что предмет может нести: тумба — раковину и смеситель (без своей раковины), раковина — смеситель, ванна — смеситель на борт. */
function hostKinds(h: FurnitureItem, v: Variant): HostKind[] {
  const p = paramOf(h);
  if (p?.family === 'basin') return ['basin'];
  if (h.type === 'vanity') return Object.values(v.furniture).some((o) => o.mountOn === h.id && paramOf(o)?.family === 'basin') ? ['vanity'] : ['vanity', 'basin'];
  if (p?.family === 'bath') return ['bath'];
  return [];
}

/** Место под смеситель в осях раковины / ванны: точка (x, y) и высота от пола; на тумбе — середина верха. */
function spotOf(h: FurnitureItem, want: HostKind): { x: number; y: number; z: number } {
  const c = ctxOf(h);
  const top = h.elevation + h.height;
  if (want === 'vanity') return { x: 0, y: 0, z: top };
  const m = basinMount(h);
  if (m && c) {
    if (m === 'overlay') return { x: 0, y: -h.depth / 2 - 35, z: h.elevation }; // чаша на столешнице — смеситель позади
    if (m === 'under') return { x: 0, y: -h.depth / 2 - 40, z: top }; // подстольная — смеситель на столешнице позади
    const q = basinBowls(h.width, h.depth, { wing: c.s('wing'), bowls: c.n('bowls'), mount: m })[0];
    const hole = c.s('tapHole');
    const x = hole === 'left' ? q.x0 + 40 : hole === 'right' ? q.x1 - 40 : (q.x0 + q.x1) / 2;
    return { x, y: -h.depth / 2 + 35, z: top };
  }
  if (paramOf(h)?.family === 'bath') return { x: 0, y: -h.depth / 2 + 45, z: top };
  return { x: 0, y: -h.depth / 2 + 40, z: top };
}

const toWorld = (h: FurnitureItem, q: Point): Point => {
  const a = (h.rotation * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: h.x + q.x * c - q.y * s, y: h.y + q.x * s + q.y * c };
};

/**
 * Положение на хозяине. Смеситель: основание (−D/2 + 25 в осях смесителя) — на месте под смеситель.
 * Раковина на тумбе: по центру ширины, задней кромкой к задней кромке тумбы (меньшая — по центру глубины), высота — по монтажу.
 */
export function mountPose(h: FurnitureItem, f: FurnitureItem): Pick<FurnitureItem, 'x' | 'y' | 'rotation' | 'elevation'> {
  const m = basinMount(f);
  if (m && mountTarget(f) === 'vanity') {
    const y = -h.depth / 2 + f.depth / 2 + Math.max(0, (h.depth - f.depth) / 2);
    const p = toWorld(h, { x: 0, y });
    const top = h.elevation + h.height;
    return { x: p.x, y: p.y, rotation: h.rotation, elevation: Math.round(top - (f.height - basinAbove(m, f.height))) };
  }
  const s = spotOf(h, 'basin');
  const p = toWorld(h, { x: s.x, y: s.y + f.depth / 2 - 25 });
  return { x: p.x, y: p.y, rotation: h.rotation, elevation: Math.round(paramOf(h)?.family === 'bath' ? spotOf(h, 'bath').z : s.z) };
}

/** Ближайший подходящий хозяин к точке предмета (по месту под смеситель), не дальше MOUNT_REACH. */
export function nearestMountHost(v: Variant, f: FurnitureItem, exclude: Set<Id> = new Set()): FurnitureItem | null {
  const want = mountTarget(f);
  if (!want) return null;
  let best: { h: FurnitureItem; d: number } | null = null;
  for (const h of Object.values(v.furniture)) {
    if (h.id === f.id || exclude.has(h.id) || h.mountOn === f.id || !hostKinds(h, v).includes(want)) continue;
    const s = spotOf(h, want);
    const w = toWorld(h, s);
    const d = Math.hypot(w.x - f.x, w.y - f.y);
    if (d <= MOUNT_REACH && (!best || d < best.d)) best = { h, d };
  }
  return best?.h ?? null;
}

/** Смеситель у раковины — сразу на неё (для расстановки и переноса). */
export function mountSnap(v: Variant, raw: FurnitureItem, exclude: Set<Id> = new Set()): { item: FurnitureItem; label: string } | null {
  if (mountTarget(raw) === 'top') return topSnap(v, raw, exclude);
  const h = nearestMountHost(v, raw, exclude);
  if (!h) return null;
  // мебельная раковина садится на тумбу во всю её ширину и глубину
  const sized = basinMount(raw) === 'vanity' && h.type === 'vanity' ? { ...raw, width: h.width, depth: h.depth } : raw;
  return { item: { ...sized, ...mountPose(h, sized), mountOn: h.id }, label: `На «${h.name}»` };
}

const same = (a: FurnitureItem, b: Partial<FurnitureItem>) =>
  Math.abs(a.x - (b.x ?? a.x)) < 0.01 &&
  Math.abs(a.y - (b.y ?? a.y)) < 0.01 &&
  Math.abs(a.rotation - (b.rotation ?? a.rotation)) < 0.001 &&
  Math.abs(a.elevation - (b.elevation ?? a.elevation)) < 0.01;

// ── Техника сверху (13.12.2026): телевизор на тумбе, чайник на столешнице, монитор на столе — садится на верх того, что под центром,
// и ездит вместе с ним (`mountAt` — место в осях хозяина). Столешница — смещение от её первой вершины.

/** Верх, на который сядет предмет: предмет (тумба, стол, комод… с верхом до TOP_MAX) или столешница под центром; выше — главнее. */
export const TOP_MAX = 1300;
export type TopHost = { kind: 'item'; item: FurnitureItem; top: number } | { kind: 'ct'; ct: Countertop; top: number };

export function topHostAt(v: Variant, f: FurnitureItem, exclude: Set<Id> = new Set()): TopHost | null {
  const c = { x: f.x, y: f.y };
  let best: TopHost | null = null;
  for (const h of Object.values(v.furniture)) {
    if (h.id === f.id || exclude.has(h.id) || h.mountOn === f.id || isPassive(h) || mountTarget(h) === 'top' || h.host) continue;
    const top = h.elevation + h.height;
    if (top > TOP_MAX || top < 150) continue;
    if (!furniturePieces(h).some((pc) => pointInPolygon(c, pc))) continue;
    if (!best || top > best.top) best = { kind: 'item', item: h, top };
  }
  for (const ct of Object.values(v.countertops ?? {})) {
    const top = ct.elevation + ct.thickness;
    if (!pointInPolygon(c, ct.points)) continue;
    if (!best || top >= best.top) best = { kind: 'ct', ct, top };
  }
  return best;
}

const toLocal = (h: Pick<FurnitureItem, 'x' | 'y' | 'rotation'>, q: Point): Point => {
  const a = (-h.rotation * Math.PI) / 180;
  const dx = q.x - h.x;
  const dy = q.y - h.y;
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
};

/** Поставить сверху: место запоминается в осях хозяина; поворот — как у хозяина (лицом туда же), если почти совпадает. */
function topSnap(v: Variant, raw: FurnitureItem, exclude: Set<Id>): { item: FurnitureItem; label: string } | null {
  const h = topHostAt(v, raw, exclude);
  if (!h) return null;
  if (h.kind === 'item') {
    const loc0 = toLocal(h.item, raw);
    // всегда лицом туда же, что и тумба / стол (14.12.2026: из каталога предмет шёл с поворотом 0° и садился поперёк тумбы, наполовину в стене);
    // целиком на крышке: влезает — не свисает, не влезает — по центру
    const rot = 0;
    const fit = (pos: number, host: number, own: number) => (own <= host ? Math.max(-(host - own) / 2, Math.min((host - own) / 2, pos)) : 0);
    // телевизор у центра тумбы — ровно по центру (14.12.2026)
    const x0 = isTv(raw) && Math.abs(loc0.x) <= PAIR_TOL ? 0 : loc0.x;
    const loc = { x: fit(x0, h.item.width, raw.width), y: fit(loc0.y, h.item.depth, raw.depth) };
    const p = toWorld(h.item, loc);
    const item = { ...raw, x: p.x, y: p.y, mountOn: h.item.id, mountAt: { x: loc.x, y: loc.y, rot }, rotation: h.item.rotation + rot, elevation: Math.round(h.top) };
    return { item, label: `На «${h.item.name}»` };
  }
  const o = h.ct.points[0];
  const item = { ...raw, mountOn: h.ct.id, mountAt: { x: raw.x - o.x, y: raw.y - o.y, rot: raw.rotation }, elevation: Math.round(h.top) };
  return { item, label: 'На столешнице' };
}

/** Сдвинуть технику по своему хозяину к точке p, не свешивая с крышки (стрелки, 22.12.2026). */
export function shiftOnTop(v: Variant, f: FurnitureItem, p: Point): FurnitureItem {
  const at = f.mountAt;
  const h = f.mountOn ? v.furniture[f.mountOn] : undefined;
  if (!at) return { ...f, x: p.x, y: p.y };
  if (h) {
    const loc = toLocal(h, p);
    const fit = (pos: number, host: number, own: number) => Math.max(-Math.max(0, host - own) / 2, Math.min(Math.max(0, host - own) / 2, pos));
    const q = { x: fit(loc.x, h.width, f.width), y: fit(loc.y, h.depth, f.depth) };
    return { ...f, ...toWorld(h, q), mountAt: { ...q, rot: at.rot } };
  }
  const ct = f.mountOn ? v.countertops?.[f.mountOn] : undefined;
  if (!ct || !pointInPolygon(p, ct.points)) return f;
  return { ...f, x: p.x, y: p.y, mountAt: { x: p.x - ct.points[0].x, y: p.y - ct.points[0].y, rot: at.rot } };
}

/** Положение техники на хозяине по `mountAt`; хозяина нет — null. */
function topPose(v: Variant, f: FurnitureItem): Pick<FurnitureItem, 'x' | 'y' | 'rotation' | 'elevation'> | null {
  const at = f.mountAt;
  if (!at || !f.mountOn) return null;
  const h = v.furniture[f.mountOn];
  if (h) {
    const p = toWorld(h, at);
    return { x: p.x, y: p.y, rotation: h.rotation + at.rot, elevation: Math.round(h.elevation + h.height) };
  }
  const ct = v.countertops?.[f.mountOn];
  if (!ct) return null;
  return { x: ct.points[0].x + at.x, y: ct.points[0].y + at.y, rotation: at.rot, elevation: Math.round(ct.elevation + ct.thickness) };
}

// ── Телевизор и тумба (14.12.2026, решения пользователя): телевизор на ножках у стены над тумбой — на её крышке (не «проваливается» в неё);
// настенный над тумбой — висит не ниже её крышки; тумба и телевизор прилипают центр к центру (в обе стороны).

/** Насколько близко к центру тумбы телевизор (и наоборот) прилипает центр к центру, мм. */
export const PAIR_TOL = 250;
/** Настенный телевизор над тумбой: низ экрана над её крышкой, мм. */
export const WALL_TV_GAP = 150;

const gadgetIs = (f: Pick<FurnitureItem, 'type' | 'param'>, key: string, val: string) => paramOf(f)?.family === 'gadget' && ctxOf(f as FurnitureItem)?.s(key) === val;
export const isTv = (f: Pick<FurnitureItem, 'type' | 'param'>) => gadgetIs(f, 'kind', 'tv');
export const isWallTv = (f: Pick<FurnitureItem, 'type' | 'param'>) => isTv(f) && gadgetIs(f, 'sit', 'wall');

const sameTurn = (a: FurnitureItem, b: FurnitureItem) => Math.abs(((((a.rotation - b.rotation) % 360) + 540) % 360) - 180) < 1;
const planOverlap = (a: FurnitureItem, b: FurnitureItem) => {
  const pa = furniturePieces(a);
  const pb = furniturePieces(b);
  // центр одного внутри другого или вершина внутри — для прямоугольников мебели этого хватает
  return pa.some((p) =>
    pb.some((q) => p.some((pt) => pointInPolygon(pt, q)) || q.some((pt) => pointInPolygon(pt, p)) || pointInPolygon({ x: a.x, y: a.y }, q) || pointInPolygon({ x: b.x, y: b.y }, p)),
  );
};
/** Что может стоять под телевизором: не пассивное, не техника сверху, не встроенное, верх до TOP_MAX. */
const standLike = (o: FurnitureItem) => !isPassive(o) && !isTv(o) && mountTarget(o) !== 'top' && !o.host && !o.mountOn && o.elevation + o.height <= TOP_MAX;

/** Пара «телевизор ↔ тумба под ним» для предмета f (тот же поворот, перекрываются на плане); ближайшая по центру. */
function tvPartner(v: Variant, f: FurnitureItem, exclude: Set<Id>): FurnitureItem | null {
  const tv = isTv(f);
  if (!tv && !standLike(f)) return null;
  let best: { o: FurnitureItem; d: number } | null = null;
  for (const o of Object.values(v.furniture)) {
    if (o.id === f.id || exclude.has(o.id) || o.mountOn === f.id || f.mountOn === o.id) continue;
    if (tv ? !standLike(o) : !isTv(o) || !!o.mountOn) continue;
    if (!sameTurn(f, o) || !planOverlap(f, o)) continue;
    const d = Math.hypot(o.x - f.x, o.y - f.y);
    if (!best || d < best.d) best = { o, d };
  }
  return best?.o ?? null;
}

/** Тумба ↔ телевизор: центр к центру вдоль ширины, если ближе PAIR_TOL. Возвращает сдвинутый предмет и направляющую. */
export function tvPairCenter(v: Variant, f: FurnitureItem, exclude: Set<Id> = new Set()): { item: FurnitureItem; guide: { from: Point; to: Point } } | null {
  const o = tvPartner(v, f, exclude);
  if (!o) return null;
  const a = (o.rotation * Math.PI) / 180;
  const ux = { x: Math.cos(a), y: Math.sin(a) };
  const uy = { x: -Math.sin(a), y: Math.cos(a) };
  const off = (f.x - o.x) * ux.x + (f.y - o.y) * ux.y;
  if (Math.abs(off) > PAIR_TOL) return null;
  const item = Math.abs(off) < 0.01 ? f : { ...f, x: f.x - ux.x * off, y: f.y - ux.y * off };
  const reach = Math.max(o.depth, f.depth) / 2 + 150;
  const guide = { from: { x: o.x - uy.x * reach, y: o.y - uy.y * reach }, to: { x: o.x + uy.x * reach, y: o.y + uy.y * reach } };
  return { item, guide };
}

/** Настенный телевизор над тумбой / комодом — не ниже их крышки (низ на WALL_TV_GAP выше). */
export function liftWallTv(v: Variant, f: FurnitureItem, exclude: Set<Id> = new Set()): FurnitureItem {
  if (!isWallTv(f)) return f;
  let top = -Infinity;
  for (const o of Object.values(v.furniture)) {
    if (o.id === f.id || exclude.has(o.id) || !standLike(o) || !planOverlap(f, o)) continue;
    top = Math.max(top, o.elevation + o.height);
  }
  return top > -Infinity && f.elevation < top + 1 ? { ...f, elevation: Math.round(top + WALL_TV_GAP) } : f;
}

/** Телевизор (техника «сверху») на полу внутри тумбы — сажается на неё: так не бывает, предметы врезались бы друг в друга. */
function seatInside(v: Variant): Variant {
  let furniture: Variant['furniture'] | null = null;
  for (const f of Object.values(v.furniture)) {
    if (f.mountOn || f.host || mountTarget(f) !== 'top' || f.elevation > 1) continue;
    const h = topHostAt(furniture ? { ...v, furniture } : v, f);
    if (!h || h.kind !== 'item' || h.item.elevation >= f.elevation + f.height) continue;
    const s = topSnap(furniture ? { ...v, furniture } : v, f, new Set());
    if (s) (furniture ??= { ...v.furniture })[f.id] = s.item;
  }
  return furniture ? { ...v, furniture } : v;
}

/** При записи: смеситель следует за своей раковиной / ванной; хозяина нет — связь снимается. */
export function syncMounted(next0: Variant): Variant {
  const next = seatInside(next0);
  let furniture: Variant['furniture'] | null = next === next0 ? null : { ...next.furniture };
  // сначала раковины на тумбах, потом смесители на них (цепочка тумба → раковина → смеситель)
  const order = Object.values(next.furniture)
    .filter((f) => f.mountOn)
    .sort((a, b) => Number(mountTarget(b) === 'vanity') - Number(mountTarget(a) === 'vanity'));
  for (const f0 of order) {
    const f = furniture?.[f0.id] ?? f0;
    if (mountTarget(f) === 'top') {
      const pose = topPose(furniture ? { ...next, furniture } : next, f);
      if (!pose) {
        const { mountOn: _m, mountAt: _a, ...rest } = f;
        void _m;
        void _a;
        (furniture ??= { ...next.furniture })[f.id] = rest;
      } else if (!same(f, pose)) (furniture ??= { ...next.furniture })[f.id] = { ...f, ...pose };
      continue;
    }
    const h = (furniture ?? next.furniture)[f.mountOn!];
    if (!h || !mountTarget(f)) {
      const { mountOn: _m, ...rest } = f;
      void _m;
      (furniture ??= { ...next.furniture })[f.id] = rest;
      continue;
    }
    // мебельная раковина — во всю тумбу: тумбу изменили — раковина тоже
    const g = basinMount(f) === 'vanity' && h.type === 'vanity' && (f.width !== h.width || f.depth !== h.depth) ? { ...f, width: h.width, depth: h.depth } : f;
    const pose = mountPose(h, g);
    if (g !== f || !same(f, pose)) (furniture ??= { ...next.furniture })[f.id] = { ...g, ...pose };
  }
  return furniture ? { ...next, furniture } : next;
}

import { balconyDoorTop } from '../model/windowLayout';
import type { Opening } from '../model/types';
import { isPassive } from '../geometry/families';
import { clampIntoRoom } from './roomLock';
import { counterPair, isFridgeSurround } from '../model/kitchenAppliance';
import { fitAuto, fridgeGaps, isFreestandingFridge } from '../model/fridgeFit';
import { boxObstacles, boxOverlapsZ, boxSnapLines } from '../geometry/walls/boxes';
import { getDerived } from '../geometry/derived';
import { axes, collides, edgeDistances, footprint, pushOut, sweepTo, toWorld } from '../geometry/furniture/furniture';
import { allOpenings, wallPoint } from '../geometry/walls/openings';
import { doorDrawing } from '../geometry/walls/doors';
import { applianceBase } from '../model/appliance';
import { catalogEntry } from '../model/catalog';
import { inCounter, isHob, isSinkObject } from '../model/kitchenAppliance';
import { cabinetsUnder, countertopUnder, keepOverCabinets } from '../geometry/kitchen/counterSeat';
import { overlap as polyOverlap } from '../geometry/kitchen/countertopBuild';

const overlapArea = (a: FurnitureItem, b: FurnitureItem) => polyOverlap(footprint(a), footprint(b));
import { furniturePieces } from '../geometry/furniture/furnitureShape';
import { rectLines, type AlignLine, type FurnitureAligner } from '../geometry/furniture/furnitureAlign';
import { furnitureSnapLines, snapFurniture, wallSnapLines, type SnapLine } from '../geometry/furniture/furnitureSnap';
import { signedArea } from '../geometry/polygon';
import { roomAt } from '../geometry/walls/rooms';
import { pointInPolygon } from '../geometry/polygon';
import { cabinetOf, cornerSideOf, withCornerSide } from '../model/cabinet';
import { NICHE_NAMES, applianceKind, cabinetNiches, fitsNiche, hostedTogether, nicheTaken, placeInNiche } from '../model/niches';
import { dist, dot, midpoint, normalize, scale, sub, add } from '../geometry/vec';
import { formatLength } from '../model/units';
import type { FurnitureItem, Id, LengthUnit, Point, Variant } from '../model/types';
import { isSolidWall } from '../model/wallKind';
import { turnsBackToWall } from '../model/backToWall';
import { trimInZ } from '../geometry/walls/openingTrim';
import { liftWallTv, mountSnap, mountTarget, tvPairCenter } from '../geometry/furniture/fixtureMount';

const vOverlap = (a: FurnitureItem, b: FurnitureItem) => Math.min(a.elevation + a.height, b.elevation + b.height) - Math.max(a.elevation, b.elevation) > 1;

/** Привязать предмет к стенам и соседней мебели. */
export function snapItem(v: Variant, f: FurnitureItem, exclude: Set<Id>, tol: number, backTurn = false, room: Point[] | null = null) {
  // в своей комнате (14.12.2026): стены — только грани в эту комнату, соседи и короба — только в ней
  const inside = (p: Point) => !room || pointInPolygon(p, room);
  const others = Object.values(v.furniture).filter((o) => !exclude.has(o.id) && inside({ x: o.x, y: o.y }));
  // наличники и подоконник — только те, что на высоте предмета (низкий шкаф под подоконником к нему не липнет)
  const trim = trimInZ(v, f.elevation, f.elevation + f.height).flatMap((p) => p.lines);
  const d = getDerived(v);
  const lines = [
    ...wallSnapLines(
      d.geom,
      room ? [room] : d.rooms.map((r) => r.contour),
    ).filter((l) => !room || l.room),
    ...boxSnapLines(Object.values(v.boxes)).filter((l) => inside({ x: (l.a.x + l.b.x) / 2 + l.out.x * 30, y: (l.a.y + l.b.y) / 2 + l.out.y * 30 })),
    // края — только к предметам на той же высоте (смеситель из стены над раковиной не держит раковину, 13.12.2026)
    ...furnitureSnapLines(others.filter((o) => vOverlap(o, f))),
    ...trim,
    ...jambSnapLines(v, f),
  ];
  return snapFurniture(f, lines, tol, { backTurn: backTurn && turnsBackToWall(f) });
}

/** Препятствия для предмета: стены, короба и мебель, которая пересекается с ним по высоте. */
export function itemObstacles(v: Variant, f: FurnitureItem, exclude: Set<Id>, wallsOnly = false): Point[][] {
  const obstacles: Point[][] = [...getDerived(v).geom.walls.values()].filter((w) => isSolidWall(w.wall)).map((w) => w.polygon);
  obstacles.push(...boxObstacles(Object.values(v.boxes).filter((b) => !exclude.has(b.id) && boxOverlapsZ(b, f.elevation, f.elevation + f.height))));
  if (wallsOnly || isPassive(f)) return obstacles;
  // выступы проёмов по высоте предмета: наличник, подоконник
  obstacles.push(...trimInZ(v, f.elevation, f.elevation + f.height).map((p) => p.poly));
  for (const o of Object.values(v.furniture)) {
    // техника в нише своего шкафа и шкаф для неё — не препятствия
    if (!exclude.has(o.id) && !isPassive(o) && vOverlap(o, f) && !hostedTogether(o, f) && !counterPair(o, f)) obstacles.push(...furniturePieces(o));
  }
  return obstacles;
}

/** Техника (кроме встраиваемой в столешницу — варочная, мойка): упирается в открывание дверей, проходы и окна. */
export function isFloorAppliance(f: FurnitureItem): boolean {
  if (f.host || isHob(f) || isSinkObject(f)) return false;
  return !!applianceBase(f) || catalogEntry(f.type)?.category === 'Бытовая техника';
}

/** Высота прохода части проёма (дверь, проём, балконная дверь). */
const passTop = (o: Opening) => (o.kind === 'window' ? (balconyDoorTop(o) ?? o.height) : o.height);

/**
 * Куда нельзя при «Ограничениях» (те же зоны, что в проверках «Проём загорожен», «Дверь упирается», «Окно закрыто»):
 * любой мебели и технике — полоса 300 мм перед дверью / проёмом и открывание двери (если предмет по высоте в проходе:
 * верхний шкаф над дверью — можно); технике выше подоконника — ещё полоса 150 мм перед окном. Ковёр и шторы — везде.
 */
export function openingKeepOut(v: Variant, f: FurnitureItem): Point[][] {
  if (isPassive(f) || f.host) return [];
  const out: Point[][] = [];
  const z1 = f.elevation + f.height;
  const appliance = isFloorAppliance(f);
  for (const og of allOpenings(v, getDerived(v).geom)) {
    const strip = (s0: number, s1: number, depth: number) =>
      [
        [og.oMax, og.oMax + depth],
        [og.oMin, og.oMin - depth],
      ].map(([t0, t1]) => [wallPoint(og, s0, t0), wallPoint(og, s1, t0), wallPoint(og, s1, t1), wallPoint(og, s0, t1)]);
    for (const part of og.parts) {
      if (part.kind === 'hole') continue; // отверстие и ниша — не проход
      if (part.kind === 'window') {
        const sill = og.opening.sill;
        if (appliance && z1 > sill + 1 && f.elevation < sill + og.opening.height - 1) out.push(...strip(part.s0, part.s1, 150));
        continue;
      }
      if (f.elevation >= passTop(og.opening) - 1) continue;
      out.push(...strip(part.s0, part.s1, 300));
      if (part.kind === 'door') out.push(...doorDrawing(og, part).zones);
    }
  }
  return out;
}

/** Откосы двери / проёма: край предмета прилипает к краю проёма (как к наличнику), с обеих сторон стены, на 1 м в комнату. */
export function jambSnapLines(v: Variant, f: FurnitureItem): SnapLine[] {
  if (isPassive(f)) return [];
  const out: SnapLine[] = [];
  for (const og of allOpenings(v, getDerived(v).geom)) {
    for (const part of og.parts) {
      if (part.kind === 'window' || part.kind === 'hole' || f.elevation >= passTop(og.opening) - 1) continue;
      for (const [s, away] of [
        [part.s0, -1],
        [part.s1, 1],
      ] as const) {
        const o = normalize(sub(wallPoint(og, s + away, og.oMax), wallPoint(og, s, og.oMax)));
        for (const [t0, t1] of [
          [og.oMax, og.oMax + 1000],
          [og.oMin, og.oMin - 1000],
        ])
          out.push({ a: wallPoint(og, s, t0), b: wallPoint(og, s, t1), out: o, wall: false });
      }
    }
  }
  return out;
}

/**
 * Выступающие (внешние) углы комнат рядом с предметом: край предмета задерживается заподлицо с углом, пока курсор
 * не уведут дальше (магнитное выравнивание, отпускает по расстоянию).
 */
export function outerCornerLines(v: Variant, f: FurnitureItem): AlignLine[] {
  if (isPassive(f)) return [];
  const { ux, uy } = axes(f);
  const reach = Math.hypot(f.width, f.depth) / 2 + 600;
  const out: AlignLine[] = [];
  for (const r of getDerived(v).rooms) {
    const c = r.contour;
    const ccw = signedArea(c) > 0;
    for (let i = 0; i < c.length; i++) {
      const p = c[i];
      if (dist(p, f) > reach) continue;
      const a = c[(i + c.length - 1) % c.length];
      const b = c[(i + 1) % c.length];
      const turn = (p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x);
      // выступающий внутрь комнаты угол — поворот против обхода контура
      if (ccw ? turn >= -1e-6 : turn <= 1e-6) continue;
      for (const [axis, u] of [
        ['u', ux],
        ['v', uy],
      ] as const)
        out.push({ axis, value: dot(p, u), kind: 'edge', ref: p });
    }
  }
  return out;
}

/** Расстояние, на которое курсор уводят от упёршегося предмета, чтобы он «перепрыгнул» в свободное место (как отпускание привязок). */
export const STOP_RELEASE = 400;

/** 4 размерные линии от предмета до ближайших стен/предметов (в осях предмета). */
export function distanceDims(v: Variant, f: FurnitureItem, exclude: Set<Id>, unit: LengthUnit): { from: Point; to: Point; text: string }[] {
  return edgeDistances(f, itemObstacles(v, f, exclude))
    .filter((h) => h.distance < 15000)
    .map((h) => ({ from: h.from, to: h.to, text: formatLength(h.distance, unit) }));
}

/**
 * Линии выравнивания: края и центры соседних предметов и коробов, центр комнаты,
 * середины стен перед/за предметом, середина между соседями слева-справа и сзади-спереди.
 */
export function alignLines(v: Variant, f: FurnitureItem, exclude: Set<Id>): AlignLine[] {
  const out: AlignLine[] = [...outerCornerLines(v, f)];
  for (const o of Object.values(v.furniture)) if (!exclude.has(o.id)) out.push(...rectLines(f, footprint(o)));
  for (const b of Object.values(v.boxes)) if (b.shape === 'rect' && !exclude.has(b.id)) out.push(...rectLines(f, footprint(b)));
  const { ux, uy } = axes(f);
  const c = { x: f.x, y: f.y };
  const d = getDerived(v);
  const room = roomAt(d.rooms, c);
  if (room) {
    for (const [axis, u, w] of [
      ['u', ux, uy],
      ['v', uy, ux],
    ] as const) {
      const ts = room.contour.map((p) => dot(p, u));
      const ws = room.contour.map((p) => dot(p, w));
      const mid = (Math.min(...ts) + Math.max(...ts)) / 2;
      const at = (s: number) => add(scale(u, mid), scale(w, s));
      out.push({ axis, value: mid, kind: 'center', guide: [at(Math.min(...ws)), at(Math.max(...ws))] });
    }
  }
  // середины граней стен, параллельных оси (предмет перед стеной)
  for (const l of wallSnapLines(d.geom)) {
    if (dot(sub(c, l.a), l.out) < 0 || dot(sub(c, l.a), l.out) > 4000) continue;
    const dir = normalize(sub(l.b, l.a));
    const s = dot(sub(c, l.a), dir);
    if (s < 0 || s > dist(l.a, l.b)) continue;
    const m = midpoint(l.a, l.b);
    for (const [axis, u] of [
      ['u', ux],
      ['v', uy],
    ] as const) {
      if (Math.abs(Math.abs(dot(dir, u)) - 1) > 1e-3) continue;
      out.push({ axis, value: dot(m, u), kind: 'center', ref: m });
    }
  }
  // ровно посередине между соседями (одинаковые зазоры)
  const hits = new Map(edgeDistances(f, itemObstacles(v, f, exclude), ['left', 'right', 'back', 'front'], 6000).map((h) => [h.dir, h]));
  for (const [axis, a, b, u] of [
    ['u', 'left', 'right', ux],
    ['v', 'back', 'front', uy],
  ] as const) {
    const ha = hits.get(a);
    const hb = hits.get(b);
    if (!ha || !hb || ha.distance < 1 || hb.distance < 1) continue;
    out.push({ axis, value: dot(c, u) + (hb.distance - ha.distance) / 2, kind: 'center', guide: [ha.to, hb.to] });
  }
  return out;
}

export interface PlaceOptions {
  snap: boolean;
  /** Жёсткие ограничения: не заходить в мебель, короба и стены. */
  limits: boolean;
  tol: number;
  alignTol: number;
  release: number;
  aligner?: FurnitureAligner;
  /** Мебель со спинкой и техника у стены — спинкой к ней (Alt и ручной поворот R — нет). */
  backTurn?: boolean;
  /** Свободный перенос (Alt, «Свободно»): без ниш, привязок, разворота и выталкивания — проверки остаются. */
  free?: boolean;
  /** Прежнее положение при переносе: предмет идёт от него «с упором» (не проскакивает сквозь угол стены, дверную зону). */
  from?: Point;
  /** Технику «сверху» сажать на мебель / столешницу под центром (false — ставить на пол). */
  onTop?: boolean;
  /** Комната, в которой держим предмет (RoomLock): центр не выходит из неё, привязки — только в ней. */
  room?: Point[] | null;
}

export interface PlaceResult {
  item: FurnitureItem;
  guides: { from: Point; to: Point }[];
  alignGuides: { from: Point; to: Point }[];
  alignTargets: Point[];
  /** Встало в нишу: подпись «В нишу …». */
  niche?: string;
  /** Спинкой к стене: участок стены за спинкой (подсветка «спинкой к стене»). */
  backWall?: { a: Point; b: Point; out: Point; gap?: number };
}

/**
 * Техника «в столешнице» (варочная, мойка-предмет) — спинкой к ближней стене (13.12.2026): панель управления к человеку.
 * Над шкафом — поворот шкафа; иначе ближняя стена. Только поворот вокруг центра; стены дальше 1000 мм или нет столешницы — как был.
 */
export function counterItemFacing(v: Variant, f: FurnitureItem): number | null {
  if (!inCounter(f) || !countertopUnder(v, f)) return null;
  // над шкафом — как шкаф (у угла ближняя стена бывает боковой)
  const cab = cabinetsUnder(v, f).sort((p, q) => overlapArea(f, q) - overlapArea(f, p))[0];
  if (cab) return (((cab.rotation ?? 0) % 360) + 360) % 360;
  const d = getDerived(v);
  const c = { x: f.x, y: f.y };
  let best: { r: number; d: number } | null = null;
  for (const l of wallSnapLines(d.geom, d.rooms.map((r) => r.contour))) {
    if (!l.wall || l.room === false) continue;
    const ab = sub(l.b, l.a);
    const len2 = dot(ab, ab);
    if (len2 < 1) continue;
    const t = Math.max(0, Math.min(1, dot(sub(c, l.a), ab) / len2));
    const q = { x: l.a.x + ab.x * t, y: l.a.y + ab.y * t };
    if (dot(sub(c, q), l.out) <= 0) continue;
    const dd = dist(c, q);
    if (dd > 1000 || (best && dd >= best.d)) continue;
    best = { r: (Math.atan2(-l.out.x, l.out.y) * 180) / Math.PI, d: dd };
  }
  if (!best) return null;
  return ((Math.round(best.r * 10) / 10) % 360 + 360) % 360;
}

/** Привязка → выравнивание → выталкивание из препятствий. */
export function placeItem(v: Variant, raw: FurnitureItem, exclude: Set<Id>, o: PlaceOptions): PlaceResult {
  if (o.free) {
    // как есть: из ниши и с раковины снимается, иначе ничего не подгоняется
    const { host: _h, mountOn: _m, ...rest } = raw;
    void _h;
    void _m;
    return { item: raw.host || raw.mountOn ? rest : raw, guides: [], alignGuides: [], alignTargets: [] };
  }
  // смеситель у раковины / ванны — встаёт на неё и дальше едет вместе с ней
  const mounted = o.onTop === false && mountTarget(raw) === 'top' ? null : mountSnap(v, raw, exclude);
  if (mounted) return { item: mounted.item, guides: [], alignGuides: [], alignTargets: [], niche: mounted.label };
  if (raw.mountOn) {
    const { mountOn: _m, ...rest } = raw;
    void _m;
    raw = rest;
  }
  // техника над шкафом с подходящей свободной нишей — встаёт в нишу
  const inNiche = nicheSnap(v, raw);
  if (inNiche) return { item: inNiche.item, guides: [], alignGuides: [], alignTargets: [], niche: inNiche.label };
  // обрамление над стоящим холодильником — встаёт вокруг него (холодильник сядет в нишу при записи)
  const around = housingSnap(v, raw);
  if (around) return { item: around.item, guides: [], alignGuides: [], alignTargets: [], niche: around.label };
  if (o.backTurn) {
    const r = counterItemFacing(v, raw);
    if (r !== null && Math.abs(((((raw.rotation ?? 0) - r) % 360) + 360) % 360) > 0.5) raw = { ...raw, rotation: r };
  }
  // курсор за стеной своей комнаты — предмет остаётся в ней, у ближней стены
  if (o.room && !o.free) {
    const c = clampIntoRoom({ x: raw.x, y: raw.y }, o.room, Math.min(raw.width, raw.depth) / 2);
    if (c.x !== raw.x || c.y !== raw.y) raw = { ...raw, x: c.x, y: c.y };
  }
  let f = raw;
  if (raw.host) {
    // вытащили из ниши — дальше обычная расстановка
    const { host: _h, ...rest } = raw;
    void _h;
    f = rest;
    raw = f;
  }
  let guides: { from: Point; to: Point }[] = [];
  let free = { u: true, v: true };
  let backWall: PlaceResult['backWall'];
  if (o.snap) {
    const s = snapItem(v, raw, exclude, o.tol, o.backTurn, o.room ?? null);
    backWall = s.backWall;
    f = { ...raw, x: s.x, y: s.y, rotation: s.rotation };
    guides = s.guides;
    free = { u: !s.snapped.x, v: !s.snapped.y };
  }
  let alignGuides: { from: Point; to: Point }[] = [];
  let alignTargets: Point[] = [];
  if (o.snap && o.aligner) {
    const r = o.aligner.apply(f, { x: raw.x, y: raw.y }, alignLines(v, f, exclude), free, o.alignTol, o.release);
    f = { ...f, x: r.x, y: r.y };
    alignGuides = r.guides;
    alignTargets = r.targets;
  }
  // тумба ↔ телевизор — центр к центру (14.12.2026); настенный над тумбой — не ниже её крышки
  if (o.snap) {
    const pc = tvPairCenter(v, f, exclude);
    if (pc) {
      f = pc.item;
      alignGuides = [pc.guide];
      alignTargets = [];
    }
  }
  f = liftWallTv(v, f, exclude);
  // техника «сверху» после привязки к стене оказалась над тумбой — садится на неё (14.12.2026: телевизор на ножках у стены над тумбой
  // стоял на полу внутри неё — курсор был перед тумбой, а к стене его притянуло уже потом); до выталкивания — иначе тумба его вытолкнет
  if (o.onTop !== false && mountTarget(f) === 'top') {
    const m = mountSnap(v, f, exclude);
    if (m) return { item: m.item, guides, alignGuides: [], alignTargets: [], niche: m.label };
  }
  if (o.limits) {
    const obs = [...itemObstacles(v, f, exclude), ...openingKeepOut(v, f)];
    let pushed = pushOut(f, obs);
    if (o.from) {
      // с упором от прежнего положения; курсор увели далеко в свободное место — предмет переходит туда
      const swept = sweepTo(o.from, f, obs);
      const there = { ...f, x: raw.x, y: raw.y };
      if (swept && !(dist(swept, there) > STOP_RELEASE && !collides(there, obs))) pushed = swept;
    }
    if (dist(pushed, f) > 0.5) {
      alignGuides = [];
      alignTargets = [];
    }
    // вытолкнуло за стену в другую комнату — остаётся, где был (не «прыгает» к соседям)
    if (o.room && !pointInPolygon({ x: pushed.x, y: pushed.y }, o.room)) pushed = o.from ? { ...pushed, x: o.from.x, y: o.from.y } : f;
    // вытолкнуло от стены — спинка уже не у неё
    if (backWall && Math.abs(dot(sub(pushed, f), axes(f).uy)) > 1) backWall = undefined;
    f = pushed;
  }
  // варочная / мойка над шкафами — не нависает над их фасадами
  if (inCounter(f)) f = keepOverCabinets(v, f);
  return { item: orientCorner(v, f, exclude), guides, alignGuides, alignTargets, ...(backWall ? { backWall: f.wallGap ? { ...backWall, gap: f.wallGap } : backWall } : {}) };
}

/**
 * Угловой модуль (Г-образный или «слепой угол») у стены сбоку: развернуть к ней — стена слева или справа от модуля
 * (по точкам чуть снаружи боковых граней). Стена с обеих сторон или ни с одной — как был.
 */
export function orientCorner(v: Variant, f: FurnitureItem, exclude: Set<Id> = new Set()): FurnitureItem {
  const c = cabinetOf(f);
  const cur = c && cornerSideOf(c);
  if (!c || !cur) return f;
  const walls = itemObstacles(v, f, exclude, true);
  const touches = (sx: number) =>
    [-0.3, 0, 0.3].filter((k) => {
      const p = toWorld(f, { x: sx * (f.width / 2 + 15), y: k * f.depth });
      return walls.some((w) => pointInPolygon(p, w));
    }).length >= 2;
  const left = touches(-1);
  const right = touches(1);
  if (left === right) return f;
  const side = left ? 'left' : 'right';
  return side === cur ? f : { ...f, cabinet: withCornerSide(c, side) };
}

/**
 * Обрамление обычного холодильника над стоящим (не встроенным) холодильником: тот же поворот, по центру его ширины,
 * спинка — за холодильником на задний зазор (у стены вплотную — по его задней кромке, холодильник потом отодвинется в нише).
 * Размеры подгонит запись (`captureFridges` → `fitFridgeHousings`).
 */
export function housingSnap(v: Variant, raw: FurnitureItem): { item: FurnitureItem; label: string } | null {
  if (!isFridgeSurround(raw) || !fitAuto(raw)) return null;
  const fr = Object.values(v.furniture).find((x) => x.id !== raw.id && !x.host && isFreestandingFridge(x) && pointInPolygon({ x: raw.x, y: raw.y }, footprint(x)));
  if (!fr) return null;
  const rear = fridgeGaps(raw.fridgeFit, fr).rear;
  const walls = [...getDerived(v).geom.walls.values()].filter((w) => isSolidWall(w.wall)).map((w) => w.polygon);
  const back = edgeDistances(fr, walls, ['back'])[0]?.distance ?? Infinity;
  const backY = -fr.depth / 2 - Math.min(rear, Math.max(0, back));
  const p = toWorld(fr, { x: 0, y: backY + raw.depth / 2 });
  return { item: { ...raw, x: p.x, y: p.y, rotation: fr.rotation, elevation: 0 }, label: `Вокруг «${fr.name}»` };
}

/**
 * Техника (духовка, СВЧ, посудомойка, холодильник) над шкафом: ищем подходящую свободную нишу под курсором (центром предмета).
 * Из нескольких ниш — ближайшая по высоте к текущему уровню техники.
 */
export function nicheSnap(v: Variant, raw: FurnitureItem): { item: FurnitureItem; label: string } | null {
  if (!applianceKind(raw)) return null;
  for (const cab of Object.values(v.furniture)) {
    if (cab.id === raw.id) continue;
    const c = cabinetOf(cab);
    if (!c) continue;
    if (!pointInPolygon({ x: raw.x, y: raw.y }, footprint(cab))) continue;
    const cands = cabinetNiches(cab, c).filter((g) => fitsNiche(raw, g, cab) && !nicheTaken(v, cab.id, g.niche.id, raw.id));
    if (!cands.length) continue;
    const cur = raw.host?.cabinetId === cab.id ? cands.find((g) => g.niche.id === raw.host!.nicheId) : undefined;
    const g = cur ?? cands.sort((a, b) => Math.abs(a.z0 + cab.elevation - raw.elevation) - Math.abs(b.z0 + cab.elevation - raw.elevation))[0];
    const p = placeInNiche(cab, g, raw);
    return { item: { ...raw, ...p, host: { cabinetId: cab.id, sectionId: g.section.id, nicheId: g.niche.id } }, label: `В нишу «${cab.name}»: ${NICHE_NAMES[g.niche.kind]}` };
  }
  return null;
}

/**
 * Габарит группы как один предмет (в осях взятого предмета): для привязки комплекта к стене при переносе.
 * null — группа из предметов, повёрнутых по-разному (не кратно 90°), или в ней встроенная техника.
 */
export function groupFrame(v: Variant, ids: Id[], grabbed?: Id | null): { item: FurnitureItem; back: boolean } | null {
  const items = ids.map((id) => v.furniture[id]).filter((f): f is FurnitureItem => !!f);
  if (items.length < 2 || items.some((f) => f.host || f.mountOn)) return null;
  const g = (grabbed && v.furniture[grabbed]) || items[0];
  if (items.some((f) => Math.abs(((((f.rotation - g.rotation) % 90) + 90) % 90) % 90) > 0.5 && Math.abs(((((f.rotation - g.rotation) % 90) + 90) % 90) - 90) > 0.5)) return null;
  const backs = items.filter(turnsBackToWall);
  // ось глубины группы — как у предмета со спинкой (у комплекта прихожей — шкаф)
  const lead = backs.find((f) => Math.abs(wrapDeg(f.rotation - g.rotation)) < 0.5) ?? backs[0] ?? g;
  const { ux, uy } = axes(lead);
  const pts = items.flatMap((f) => footprint(f));
  const xs = pts.map((q) => dot(q, ux));
  const ys = pts.map((q) => dot(q, uy));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const c = add(scale(ux, (x0 + x1) / 2), scale(uy, (y0 + y1) / 2));
  const z0 = Math.min(...items.map((f) => f.elevation));
  const z1 = Math.max(...items.map((f) => f.elevation + f.height));
  const { cabinet: _c, param: _p, ...rest } = lead;
  void _c;
  void _p;
  return {
    item: { ...rest, x: c.x, y: c.y, width: x1 - x0, depth: y1 - y0, elevation: z0, height: z1 - z0, rotation: lead.rotation },
    back: backs.length > 0,
  };
}

const wrapDeg = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

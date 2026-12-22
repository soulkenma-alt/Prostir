// Остров, полуостров, обеденный стол и остров-стол при сборке кухни (решение пользователя 21.12.2026: «нет варианта со столом
// и островом» — добавить все четыре). Ставятся, только если вокруг остаётся проход: от ряда кухни до острова 1200 мм,
// с остальных сторон 900; у стола — место, чтобы отодвинуть стул (800). Не помещается — вариант с этим предметом не предлагается.
import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import type { FurnitureItem, Id, Point, Variant } from '../../model/types';
import { catalogEntry } from '../../model/catalog';
import { furnitureFromCatalog } from '../../model/items';
import { profileComputed, resolveProfile, type ResolvedProfile } from '../../model/sizeProfiles';
import { getDerived } from '../derived';
import { furniturePieces } from '../furniture/furnitureShape';
import { boxOnFloor, boxPolygon } from '../walls/boxes';
import { openingGeom, wallPoint } from '../walls/openings';
import { doorDrawing } from '../walls/doors';
import { isPassive } from '../families/core';
import { pointInPolygon } from '../polygon';
import { add, dot, scale, sub } from '../vec';
import { autoSlots, withBackPanel, type KitchenArm } from './kitchenPlan';
import { axes } from '../furniture/furniture';

export type KitchenExtraKind = 'island' | 'peninsula' | 'table' | 'islandTable';
export const EXTRA_KINDS: KitchenExtraKind[] = ['island', 'peninsula', 'table', 'islandTable'];
export const EXTRA_NAMES: Record<KitchenExtraKind, string> = {
  island: 'Остров',
  peninsula: 'Полуостров (барная стойка)',
  table: 'Обеденный стол со стульями',
  islandTable: 'Остров-стол',
};
export const EXTRA_SHORT: Record<KitchenExtraKind, string> = { island: 'остров', peninsula: 'полуостров', table: 'стол', islandTable: 'остров-стол' };
export const EXTRA_HINT: Record<KitchenExtraKind, string> = {
  island: 'Шкафы с отдельной столешницей посреди кухни. Нужен проход вокруг: 1200 мм от ряда, 900 с других сторон.',
  peninsula: 'Стойка 600 мм поперёк стены за концом ряда, в комнату; между ней и стеной — проход 1000 мм. Ряд для неё короче на 1,6 м. Барные стулья — если за ними есть где пройти.',
  table: 'Стол 1200×800 на четверых (в тесной кухне — 900×900), в стороне от рабочей зоны. Место, чтобы отодвинуть стул, — 800 мм.',
  islandTable: 'Остров глубиной 900 с местами для сидения с дальней стороны (полубарные стулья). Проход за стульями — 1200 мм.',
};

/** Проход между рядом кухни и островом, мм: фасады с двух сторон — при открытой дверце остаётся 600 (меньше 1000 — тесно). */
export const ISLAND_AISLE = 1200;
/** С остальных сторон острова и стойки, мм. */
export const EXTRA_SIDE = 900;
/** От края стола до препятствия со стороны стульев, мм. */
export const CHAIR_ROOM = 800;
/** Проход между полуостровом и стеной в конце ряда, мм: шкаф стойки открывается в него — с открытой дверцей остаётся 600. */
export const PENINSULA_PASS = 1000;
/** Сколько сборка оставляет за концом ряда под полуостров: стойка 600 + проход. */
export const PENINSULA_RESERVE = 600 + PENINSULA_PASS;
/** Свес столешницы над местами для сидения (ноги под столешницей), мм. */
export const SEAT_OVER = 300;
/** Свес столешницы острова и стойки со всех сторон — как передний по профилю (кромка без ступенек), мм. */
const edgeOver = (profile?: ResolvedProfile) => Math.max(0, profileComputed((profile ?? resolveProfile(undefined)).values).countertopFrontOverhang);
/** Стул задвинут под свес: от спины шкафа до переднего края сиденья, мм. */
export const SEAT_TUCK = 50;

interface Rect {
  c: Point;
  /** Ось ширины (u) и глубины (n); глубина — «к фасаду» предмета. */
  u: Point;
  n: Point;
  w: number;
  d: number;
}

const corners = (r: Rect, grow: { u0: number; u1: number; n0: number; n1: number } = { u0: 0, u1: 0, n0: 0, n1: 0 }): Point[] => {
  const at = (a: number, b: number) => add(add(r.c, scale(r.u, a)), scale(r.n, b));
  const a0 = -r.w / 2 - grow.u0;
  const a1 = r.w / 2 + grow.u1;
  const b0 = -r.d / 2 - grow.n0;
  const b1 = r.d / 2 + grow.n1;
  return [at(a0, b0), at(a1, b0), at(a1, b1), at(a0, b1)];
};
const poly = (pts: Point[]): Polygon => [[...pts.map((p) => [p.x, p.y] as [number, number]), [pts[0].x, pts[0].y]]];
const area = (m: MultiPolygon) =>
  m.reduce((s, pg) => s + pg.reduce((q, ring, i) => q + (i ? -1 : 1) * Math.abs(ring.reduce((a, p, k) => (k ? a + ring[k - 1][0] * p[1] - p[0] * ring[k - 1][1] : 0), 0) / 2), 0), 0);

/** Куда ставить: комната кухни без мебели, коробов и места у дверей. */
interface Space {
  room: Polygon;
  blocked: Polygon[];
  /** Нижние шкафы и техника рядов кухни: до них от острова — проход ISLAND_AISLE с любой стороны (дверцы открываются в проход). */
  rows: Polygon[];
}

function spaceOf(v: Variant, arms: KitchenArm[], items: FurnitureItem[], skip: Set<Id>): Space | null {
  const a = arms[0];
  if (!a) return null;
  const probe = add(add(a.S, scale(a.u, a.length / 2)), scale(a.out, 750));
  const rooms = getDerived(v).rooms;
  const room = rooms.find((r) => pointInPolygon(probe, r.contour));
  if (!room) return null;
  const blocked: Polygon[] = [];
  const rows: Polygon[] = [];
  for (const f of items) if (f.elevation <= 300 && !isPassive(f)) for (const pc of furniturePieces(f)) rows.push(poly(pc));
  for (const h of room.holes) blocked.push(poly(h));
  for (const f of [...Object.values(v.furniture).filter((f) => !skip.has(f.id)), ...items]) {
    if (f.elevation > 300 || isPassive(f)) continue;
    for (const pc of furniturePieces(f)) blocked.push(poly(pc));
  }
  for (const b of Object.values(v.boxes ?? {})) if (boxOnFloor(b)) blocked.push(poly(boxPolygon(b)));
  // двери: полотно при открывании и проход 900 по обе стороны проёма
  const geom = getDerived(v).geom;
  for (const o of Object.values(v.openings)) {
    const og = openingGeom(geom, o);
    if (!og) continue;
    for (const part of og.parts) {
      if (part.kind === 'window' || part.kind === 'hole') continue;
      for (const [t0, t1] of [
        [og.oMax, og.oMax + EXTRA_SIDE],
        [og.oMin, og.oMin - EXTRA_SIDE],
      ])
        blocked.push(poly([wallPoint(og, part.s0, t0), wallPoint(og, part.s1, t0), wallPoint(og, part.s1, t1), wallPoint(og, part.s0, t1)]));
      if (part.kind === 'door') for (const z of doorDrawing(og, part).zones) blocked.push(poly(z));
    }
  }
  return { room: poly(room.contour), blocked, rows };
}

/** Прямоугольник (с запасом) целиком в комнате и не задевает занятое; `rows` — ещё и шкафы рядов (свой запас). */
function fits(sp: Space, pts: Point[], rows?: Point[]): boolean {
  if (rows && !fits({ room: sp.room, blocked: sp.rows, rows: [] }, rows)) return false;
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const p = poly(pts);
  if (area(polygonClipping.difference(p, sp.room)) > 100) return false;
  for (const b of sp.blocked) {
    const r = b[0];
    if (r.every((q) => q[0] <= x0 + 1) || r.every((q) => q[0] >= x1 - 1) || r.every((q) => q[1] <= y0 + 1) || r.every((q) => q[1] >= y1 - 1)) continue;
    if (area(polygonClipping.intersection(p, b)) > 100) return false;
  }
  return true;
}

function make(type: string, r: Rect, profile?: ResolvedProfile, name?: string): FurnitureItem | null {
  const e = catalogEntry(type);
  if (!e) return null;
  const rotation = ((((Math.atan2(-r.n.x, r.n.y) * 180) / Math.PI) % 360) + 360) % 360;
  const f = furnitureFromCatalog(e, r.c, Math.round(rotation * 1e6) / 1e6, profile);
  return { ...f, width: r.w, depth: r.d, ...(name ? { name } : {}) };
}

/** Стулья вдоль стороны прямоугольника (side +1 — со стороны n, −1 — напротив), лицом к нему. */
function chairsAlong(r: Rect, side: 1 | -1, count: number, type: string, profile?: ResolvedProfile, gap = 5): FurnitureItem[] {
  const e = catalogEntry(type);
  if (!e || count < 1) return [];
  const out: FurnitureItem[] = [];
  const step = r.w / count;
  for (let i = 0; i < count; i++) {
    // стул у края, не под столешницей (иначе — «пересекаются» в проверках)
    const c = add(add(r.c, scale(r.u, -r.w / 2 + step * (i + 0.5))), scale(r.n, side * (r.d / 2 + e.depth / 2 + gap)));
    const n = scale(r.n, -side);
    const f = make(type, { c, u: { x: n.y, y: -n.x }, n, w: e.width, d: e.depth }, profile);
    if (f) out.push(f);
  }
  return out;
}

/** Шкаф острова или стойки: спина на виду — задняя панель; свес столешницы сзади и у торца, обращённого наружу (`end` — направление торца). */
function exposed(f: FurnitureItem, back: number, edge: number, end?: Point): FurnitureItem {
  const g = withBackPanel(f);
  const { ux } = axes(g);
  const side = end ? (dot(ux, end) > 0 ? 'right' : 'left') : null;
  return { ...g, counterOver: { back, ...(side && edge > 0 ? { [side]: edge } : {}) } };
}

/** Плечо, вдоль которого ставить остров: самое длинное, где стоят нижние шкафы. */
function mainArm(arms: KitchenArm[], items: FurnitureItem[]): { arm: KitchenArm; front: number; t0: number; t1: number } | null {
  let best: { arm: KitchenArm; front: number; t0: number; t1: number; len: number } | null = null;
  for (const arm of arms) {
    const mine = items.filter((f) => f.elevation < 300 && Math.abs(dot(sub({ x: f.x, y: f.y }, arm.S), arm.out)) < 1000);
    if (!mine.length) continue;
    let front = 0;
    let t0 = Infinity;
    let t1 = -Infinity;
    for (const f of mine)
      for (const pc of furniturePieces(f))
        for (const p of pc) {
          const q = sub(p, arm.S);
          front = Math.max(front, dot(q, arm.out));
          t0 = Math.min(t0, dot(q, arm.u));
          t1 = Math.max(t1, dot(q, arm.u));
        }
    const len = t1 - t0;
    if (!best || len > best.len) best = { arm, front, t0: Math.max(0, t0), t1: Math.min(arm.length, t1), len };
  }
  return best;
}

export interface ExtraResult {
  items: FurnitureItem[];
  /** Не поместилось — почему. */
  problem?: string;
  note?: string;
}

/**
 * Поставить дополнительный предмет к собранной кухне. items — предметы кухни этого плана; skip — предметы, которых после
 * сборки не будет (заменяемая кухня, убранные).
 */
export function placeKitchenExtra(v: Variant, kind: KitchenExtraKind, arms: KitchenArm[], items: FurnitureItem[], skip: Set<Id>, profile?: ResolvedProfile): ExtraResult {
  const sp = spaceOf(v, arms, items, skip);
  const main = mainArm(arms, items);
  const fail = (why: string): ExtraResult => ({ items: [], problem: `${EXTRA_NAMES[kind]}: ${why}` });
  if (!sp || !main) return fail('не найдена комната кухни');
  const { arm, front } = main;
  const mid = (main.t0 + main.t1) / 2;
  const along = (t: number, o: number) => add(add(arm.S, scale(arm.u, t)), scale(arm.out, o));
  // предметы по удалённости от ряда и от середины рабочей зоны: ближе к нужному — лучше
  const shifts = (span: number) => {
    const out: number[] = [0];
    for (let s = 100; s <= span; s += 100) out.push(s, -s);
    return out;
  };

  if (kind === 'island' || kind === 'islandTable') {
    // остров-стол: шкафы 600 + свес 300 над стульями (стулья задвинуты под него); остров: шкафы 900, свес 30 со всех сторон
    const seat = kind === 'islandTable';
    const EDGE_OVER = edgeOver(profile);
    const cab = seat ? 600 : 900;
    const over = seat ? SEAT_OVER : EDGE_OVER;
    const d = cab + over;
    const chairD = catalogEntry('chair.halfBar')?.depth ?? 440;
    // стулья выступают за край столешницы; за ними — проход
    const behind = (seat ? Math.max(0, SEAT_TUCK + chairD - over) : 0) + EXTRA_SIDE;
    const widths = seat ? [1800, 1500, 1200] : [2400, 1800, 1500, 1200];
    for (const w of widths)
      for (const dt of shifts(1500))
        for (const extraOff of [0, 100, 200]) {
          // r — столешница без переднего свеса; фасадом к ряду кухни: n смотрит на ряд (−out)
          const r: Rect = { c: along(mid + dt, front + ISLAND_AISLE + extraOff + d / 2), u: scale(arm.u, -1), n: scale(arm.out, -1), w, d };
          const g = ISLAND_AISLE - 1;
          if (!fits(sp, corners(r, { u0: EXTRA_SIDE + EDGE_OVER, u1: EXTRA_SIDE + EDGE_OVER, n0: behind, n1: ISLAND_AISLE + extraOff - 1 }), corners(r, { u0: g + EDGE_OVER, u1: g + EDGE_OVER, n0: Math.max(g, behind), n1: g }))) continue;
          // шкафы — со стороны ряда, модулями основных ширин (600, 450)
          const block: Rect = { ...r, c: add(r.c, scale(r.n, (d - cab) / 2)), d: cab };
          const slots = autoSlots('island', w, 'lower');
          const out: FurnitureItem[] = [];
          let at = -w / 2;
          slots.forEach((m, i) => {
            const piece = make('base.island', { ...block, c: add(block.c, scale(r.u, at + m.width / 2)), w: m.width }, profile, `${seat ? 'Остров-стол' : 'Остров'} ${m.width}`);
            at += m.width;
            if (!piece) return;
            const end = i === 0 ? scale(r.u, -1) : i === slots.length - 1 ? r.u : undefined;
            out.push(exposed(piece, over, EDGE_OVER, slots.length === 1 ? undefined : end));
            if (slots.length === 1) out[out.length - 1] = { ...out[out.length - 1], counterOver: { back: over, left: EDGE_OVER, right: EDGE_OVER } };
          });
          if (!out.length) return fail('нет модели в каталоге');
          if (seat) out.push(...chairsAlong(block, -1, Math.max(2, Math.floor(w / 600)), 'chair.halfBar', profile, SEAT_TUCK));
          return { items: out, note: `${EXTRA_NAMES[kind]} ${w}×${d}: проход до ряда ${ISLAND_AISLE + extraOff} мм` };
        }
    return fail(`не помещается: нужен проход ${ISLAND_AISLE} мм от ряда и ${EXTRA_SIDE} мм с других сторон`);
  }

  if (kind === 'peninsula') {
    // стойка поперёк стены сразу за концом ряда (сборка оставляет там PENINSULA_RESERVE): от стены в комнату; между ней и стеной
    // в конце — проход. Часть у стены (за линией фасадов ряда) открывается в проход, остальное — к кухне; стулья — со стороны прохода
    const d = 600;
    const EDGE_OVER = edgeOver(profile);
    const ends: { t: number; s: 1 | -1 }[] = [
      { t: main.t1, s: 1 },
      { t: main.t0, s: -1 },
    ];
    const chair = catalogEntry('chair.halfBar')?.depth ?? 440;
    for (const w of [1800, 1500, 1200])
      for (const e of ends) {
        const tc = e.t + (e.s * d) / 2;
        if (tc - d / 2 < -1 || tc + d / 2 > arm.length + 1) continue;
        const foot: Rect = { c: along(tc, w / 2), u: arm.out, n: scale(arm.u, -e.s), w, d };
        // со стороны кухни (за линией фасадов) — проход ряда; с дальней стороны — стулья и проход за ними
        const kitchenSide: Rect = { c: along(tc - (e.s * (d + EXTRA_SIDE)) / 2, (front + w) / 2), u: arm.out, n: foot.n, w: w - front, d: EXTRA_SIDE };
        const side = (depth: number): Rect => ({ c: along(tc + (e.s * (d + depth)) / 2, w / 2), u: arm.out, n: foot.n, w, d: depth });
        const outerSide = side(PENINSULA_PASS);
        const endSide: Rect = { c: along(tc, w + EXTRA_SIDE / 2), u: arm.out, n: foot.n, w: d, d: EXTRA_SIDE };
        if (w - front < 600) continue;
        if (![corners(foot), corners(kitchenSide), corners(outerSide), corners(endSide)].every((pts) => fits(sp, pts))) continue;
        // барные стулья — с дальней стороны, задвинуты под свес 300, если за ними остаётся место пройти (иначе стойка без стульев)
        const seated = fits(sp, corners(side(SEAT_TUCK + chair + CHAIR_ROOM)));
        const pens: FurnitureItem[] = [];
        // у стены, за линией фасадов ряда, — шкаф дверцами в проход; дальше — к кухне (спиной к стульям)
        const back = Math.min(w, Math.round(front / 50) * 50);
        const parts = [{ w: back, toPass: true }, ...autoSlots('peninsula', w - back, 'lower').map((m) => ({ w: m.width, toPass: false }))];
        let at = 0;
        const last = parts.map((p) => p.w >= 150).lastIndexOf(true);
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i];
          if (p.w < 150) {
            at += p.w;
            continue;
          }
          const piece = make('base.peninsula', { c: along(tc, at + p.w / 2), u: arm.out, n: p.toPass ? scale(arm.u, e.s) : scale(arm.u, -e.s), w: p.w, d }, profile, `Полуостров ${p.w}`);
          if (!piece) return fail('нет модели в каталоге');
          pens.push(exposed(piece, seated && !p.toPass ? SEAT_OVER : EDGE_OVER, EDGE_OVER, i === last ? arm.out : undefined));
          at += p.w;
        }
        const seat: Rect = { c: along(tc, (front + w) / 2), u: arm.out, n: scale(arm.u, e.s), w: w - front, d };
        const seats = seated ? chairsAlong(seat, 1, Math.max(1, Math.floor((w - front) / 550)), 'chair.halfBar', profile, SEAT_TUCK) : [];
        return { items: [...pens, ...seats], note: `Полуостров ${w}×${d}${seats.length ? `, ${seats.length} барных стула` : ''}` };
      }
    return fail(`не помещается: за концом ряда нужно место под стойку ${d} мм и проход ${PENINSULA_PASS} мм`);
  }

  // обеденный стол: 1200×800 на четверых, тесно — 900×900; ближе к кухне, но не в проходе у ряда
  const sizes: [number, number, number][] = [
    [1200, 800, 2],
    [900, 900, 1],
  ];
  for (const [w, d, per] of sizes)
    for (const turn of [false, true])
      // ближний край стола: от фасадов ряда — проход для открытой дверцы (как у острова) плюс стул, если он с этой стороны
      for (let off = ISLAND_AISLE + (turn ? 0 : (catalogEntry('chair')?.depth ?? 520)); off <= 5000; off += 200)
        for (const dt of shifts(2400).filter((x) => x % 200 === 0)) {
          const u = turn ? arm.out : arm.u;
          const n = turn ? scale(arm.u, -1) : scale(arm.out, -1);
          const r: Rect = { c: along(mid + dt, front + off + (turn ? w : d) / 2), u, n, w, d };
          if (!fits(sp, corners(r, { u0: 600, u1: 600, n0: CHAIR_ROOM, n1: CHAIR_ROOM }))) continue;
          const table = make('table', r, profile, `Обеденный стол ${w}×${d}`);
          if (!table) return fail('нет модели в каталоге');
          return { items: [table, ...chairsAlong(r, 1, per, 'chair', profile), ...chairsAlong(r, -1, per, 'chair', profile)], note: `Обеденный стол ${w}×${d}, ${per * 2} стула` };
        }
  return fail(`не помещается: вокруг стола нужно ${CHAIR_ROOM} мм, чтобы отодвинуть стулья`);
}

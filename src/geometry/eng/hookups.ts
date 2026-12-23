// Подключение приборов в 3D (23.12.2026): сифоны под раковинами и мойками, шланги машин, подводка унитаза и бойлера, воздуховод вытяжки,
// шнуры техники — от прибора до его вывода. Только рисунок: в данных плана ничего не хранится, длины в смету не идут.
import { cabinetOf } from '../../model/cabinet';
import { catalogEntry } from '../../model/catalog';
import { pointPlace } from '../../model/pointNiche';
import { pointType, SYSTEM_COLORS } from '../../model/engCatalog';
import { pointSystem } from '../../model/eng';
import type { EngPoint, EngSystem, FurnitureItem, Id, Variant } from '../../model/types';
import { basinBowls } from '../families/bath';
import { ctxOf, paramOf } from '../families';
import { footprint, toLocal, toWorld } from '../furniture/furniture';
import { sinkObjectBowls } from '../kitchen/sinkObjectFit';
import { sinkVolumes } from '../kitchen/sink';
import { pointInPolygon } from '../polygon';
import { convexOverlap } from '../furniture/furniture';
import { DEFAULT_SETTINGS } from '../../model/factory';
import { routeLevels, routePath3, routeRadius, type LevelSettings, type P3 } from './pipeLevels';
import { pipeParts } from './pointSolids';
import { Parts, type PointPart } from './solidKit';

export interface Hookup {
  system: EngSystem;
  itemId: Id;
  /** Вывод, к которому идёт; нет — свободный конец (сифон без точки слива). */
  pointId?: Id;
  /** Шнур питания этого прибора: в 3D — только если его включили (`FurnitureItem.cord`). */
  cordOf?: Id;
  parts: PointPart[];
}

const PLASTIC = '#e4e6e8';
const HOSE = '#8d949c';
const CORD = '#a3a9b0';
const CORD_R = 2.5;
const FOIL = '#b9c0c7';

const family = (f: FurnitureItem) => paramOf(f)?.family;

/** Ломаная без лишних вершин — деталями. */
function run(path: P3[], r: number, color: string): PointPart[] {
  const pts = path.filter((p, i) => !i || Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y, p.z - path[i - 1].z) > 1);
  return pipeParts(pts, r).map((q) => ({ ...q, color, noEdges: true }));
}

/** Что уже занимает место: трубы плана и проложенные раньше подводки; ids — к каким выводам они идут. */
interface Busy {
  part: Pick<PointPart, 'poly' | 'z0' | 'z1'>;
  box: [number, number, number, number];
  ids: Set<Id | null>;
}
const boxOf = (poly: { x: number; y: number }[]): Busy['box'] => [
  Math.min(...poly.map((q) => q.x)),
  Math.max(...poly.map((q) => q.x)),
  Math.min(...poly.map((q) => q.y)),
  Math.max(...poly.map((q) => q.y)),
];
const busyOf = (parts: Busy['part'][], ids: (Id | null | undefined)[]): Busy[] => {
  const set = new Set<Id | null>(ids.map((x) => x ?? null));
  return parts.map((part) => ({ part, box: boxOf(part.poly), ids: set }));
};
/** Сколько раз детали задевают занятое (кроме того, что идёт к тому же выводу). */
function hits(parts: PointPart[], busy: Busy[], own: Id): number {
  let n = 0;
  for (const q of parts) {
    const b = boxOf(q.poly);
    for (const o of busy)
      if (!o.ids.has(own) && q.z0 < o.part.z1 && q.z1 > o.part.z0 && b[0] < o.box[1] && b[1] > o.box[0] && b[2] < o.box[3] && b[3] > o.box[2] && convexOverlap(q.poly, o.part.poly, 0.5)) n++;
  }
  return n;
}

/**
 * Подводка от прибора к стене с выводом, вдоль неё и в вывод. off — на сколько не доходить до стены (внутри шкафа — перед задней стенкой).
 * zFirst — сначала по высоте (шланги смесителя висят вниз). Обычный путь занят трубой — берётся тот, что её обходит: дальше от стены
 * или поворот на другой высоте.
 */
function leadTo(v: Variant, f: FurnitureItem, s: P3, p: EngPoint, off: number, r: number, color: string, busy: Busy[], zFirst = false): PointPart[] {
  const at = pointPlace(v, p);
  const a = (at.rotation * Math.PI) / 180;
  const e = toLocal(f, at);
  const z = p.height;
  const paths = function* (): Generator<P3[]> {
    for (const more of [0, 28, 56, 84, -20]) {
      const k = p.host ? Math.max(r + 2, off + more) : 0;
      const m = toLocal(f, { x: at.x - Math.sin(a) * k, y: at.y + Math.cos(a) * k });
      // поворот вдоль стены — на высоте h
      const turn = (h: number): P3[] => [
        { ...s, z: zFirst ? h : s.z },
        { x: s.x, y: m.y, z: zFirst ? h : s.z },
        { x: s.x, y: m.y, z: h },
        { ...m, z: h },
        { ...m, z },
      ];
      yield turn(zFirst ? z : s.z);
      yield turn(zFirst ? s.z : z);
      for (const d of [45, -45, 90, -90]) if (z + d > 30) yield turn(z + d);
      if (!p.host) return;
    }
  };
  let best: PointPart[] = [];
  let bad = Infinity;
  for (const mid of paths()) {
    const parts = run(
      [s, ...mid, { ...e, z }].map((q) => ({ ...toWorld(f, q), z: q.z })),
      r,
      color,
    );
    const n = hits(parts, busy, p.id);
    if (n < bad) [best, bad] = [parts, n];
    if (!n) break;
  }
  return best;
}

/** Отступ от стены с выводом до места перед задней стенкой шкафа, где стоит прибор; шкафа нет — 45 мм. */
function offFrom(v: Variant, box: FurnitureItem | undefined, p: EngPoint): number {
  if (!box || !p.host) return 45;
  const at = pointPlace(v, p);
  const y = toLocal(box, at).y;
  const inside = -box.depth / 2 + (cabinetOf(box)?.back ?? 16) + 45;
  return y < inside ? inside - y : 45;
}

interface Bowl {
  owner: FurnitureItem;
  /** Шкаф, в котором чаша; нет — раковина сама по себе. */
  box?: FurnitureItem;
  x: number;
  y: number;
  /** Задний край чаши — за ним смеситель. */
  back: number;
  z0: number;
  top: number;
}

/** Все чаши плана — в осях хозяина; высоты — от пола. */
function bowlsOf(v: Variant): Bowl[] {
  const out: Bowl[] = [];
  const items = Object.values(v.furniture);
  const under = (q: { x: number; y: number }, owner: FurnitureItem) =>
    items.find((c) => c.id !== owner.id && !!cabinetOf(c) && c.elevation < 300 && c.height < 1200 && pointInPolygon(q, footprint(c)));
  const into = sinkObjectBowls(v);
  for (const b of into) {
    const f = v.furniture[b.sinkId];
    const c = { x: (b.poly[0].x + b.poly[2].x) / 2, y: (b.poly[0].y + b.poly[2].y) / 2 };
    const l = toLocal(f, c);
    out.push({ owner: f, box: under(c, f), x: l.x, y: l.y, back: Math.min(...b.poly.map((q) => toLocal(f, q).y)), z0: b.z0, top: f.elevation + f.height });
  }
  const taken = new Set(into.map((b) => b.sinkId));
  for (const f of items) {
    const c = family(f) === 'basin' && !taken.has(f.id) ? ctxOf(f) : null;
    if (c) {
      if (c.s('mount') === 'pedestal') continue; // сифон внутри пьедестала
      for (const b of basinBowls(f.width, f.depth, { wing: c.s('wing'), bowls: c.n('bowls'), mount: c.s('mount') })) {
        const x = (b.x0 + b.x1) / 2;
        const y = (b.y0 + b.y1) / 2;
        const top = f.elevation + f.height;
        const box = under(toWorld(f, { x, y }), f);
        out.push({ owner: f, box, x, y, back: b.y0, z0: box ? Math.min(top - c.n('bowlD'), box.elevation + box.height - 40) : top - Math.min(f.height, 180), top });
      }
      continue;
    }
    const cab = cabinetOf(f);
    if (!cab?.sink && f.type !== 'vanity') continue;
    if (out.some((b) => b.box?.id === f.id) || items.some((o) => o.id !== f.id && (o.type === 'plumbing.sink' || family(o) === 'basin') && pointInPolygon(o, footprint(f)))) continue;
    const boxes = cab?.sink
      ? sinkVolumes(v, f, cab)
          .filter((q) => q.kind === 'bowl')
          .map((q) => q.box)
      : [];
    if (boxes.length) for (const b of boxes) out.push({ owner: f, box: f, x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, back: b.y0, z0: f.elevation + b.z0, top: f.elevation + f.height });
    else out.push({ owner: f, box: f, x: 0, y: 0, back: -f.depth / 2 + 90, z0: f.elevation + f.height - 140, top: f.elevation + f.height });
  }
  return out;
}

/** Сифон чаши (колба под сливом и труба к выводу) и две гибкие подводки смесителя. */
function underBowl(v: Variant, b: Bowl, first: boolean, main: Bowl, busy: Busy[]): Hookup[] {
  const f = b.owner;
  const own = new Set([f.id, b.box?.id]);
  const c = toWorld(f, b);
  // свои выводы, а нет их — свободные рядом (поставленные вручную)
  const near = (s: EngSystem) => {
    let best: EngPoint | undefined;
    let bd = 900;
    for (const p of Object.values(v.points ?? {})) {
      if (pointSystem(p) !== s || pointType(p.type)?.source || pointType(p.type)?.diameter === 110 || (p.serves && !own.has(p.serves.itemId)) || p.height > b.top + 50) continue;
      const q = pointPlace(v, p);
      const d = Math.hypot(q.x - c.x, q.y - c.y) - (p.serves ? 400 : 0);
      if (d < bd) [bd, best] = [d, p];
    }
    return best;
  };
  const out: Hookup[] = [];
  const kit = new Parts();
  const zb = Math.max(b.z0 - 160, 40);
  const zOut = zb + 80;
  kit.pipe(c.x, c.y, b.z0 - 12, b.z0, 38, PLASTIC);
  if (first) {
    kit.pipe(c.x, c.y, zb + 110, b.z0 - 12, 17, PLASTIC);
    kit.pipe(c.x, c.y, zb, zb + 110, 31, PLASTIC);
    kit.pipe(c.x, c.y, zb + 100, zb + 116, 35, PLASTIC);
  } else {
    // вторая чаша — трубой к колбе первой
    const m = toWorld(f, main);
    kit.out.push(
      ...run(
        [
          { ...c, z: b.z0 - 12 },
          { ...c, z: zOut + 45 },
          { ...m, z: zOut + 45 },
        ],
        17,
        PLASTIC,
      ),
    );
  }
  const drain = first ? near('drain') : undefined;
  const parts: PointPart[] = kit.out.map((q) => ({ ...q, noEdges: true }));
  if (first) {
    if (drain) parts.push(...leadTo(v, f, { x: b.x, y: b.y, z: zOut }, drain, offFrom(v, b.box, drain), 17, PLASTIC, busy));
    else {
      const wall = b.box ? toLocal(f, toWorld(b.box, { x: 0, y: -b.box.depth / 2 })).y : -f.depth / 2;
      parts.push(
        ...run(
          [
            { ...c, z: zOut },
            { ...toWorld(f, { x: b.x, y: wall }), z: zOut },
          ],
          17,
          PLASTIC,
        ),
      );
    }
  }
  out.push({ system: 'drain', itemId: f.id, ...(drain ? { pointId: drain.id } : {}), parts });
  busy.push(...busyOf(parts, [drain?.id]));
  if (first)
    for (const [s, dx] of [
      ['hot', -32],
      ['cold', 32],
    ] as const) {
      const p = near(s);
      if (!p) continue;
      const from = { x: b.x + dx, y: b.back - 22, z: b.top - 45 };
      const hose = leadTo(v, f, from, p, offFrom(v, b.box, p), 8, SYSTEM_COLORS[s], busy, true);
      out.push({ system: s, itemId: f.id, pointId: p.id, parts: hose });
      busy.push(...busyOf(hose, [p.id]));
    }
  return out;
}

/** Откуда у прибора выходит шланг, труба или шнур — в осях предмета, z от пола. null — рисовать нечего. */
function outletOf(f: FurnitureItem, p: EngPoint, x: number): { at: P3; r: number; color: string; zFirst?: boolean } | null {
  const sys = pointSystem(p);
  if (p.serves?.key === 'fan') return null; // вентилятор — сам по себе, воздуховод ведут от него
  const [W, D, H, z] = [f.width, f.depth, f.height, f.elevation];
  const back = -D / 2;
  const inX = (m: number) => Math.max(-W / 2 + m, Math.min(W / 2 - m, x));
  const water = SYSTEM_COLORS[sys];
  const fam = family(f);
  const sym = catalogEntry(f.type)?.symbol;
  const cord = (h: number) => ({ at: { x: inX(60), y: back, z: h }, r: CORD_R, color: CORD });
  if (fam === 'toilet') {
    const c = ctxOf(f)!;
    if (sys === 'drain') return { at: { x: 0, y: back + (c.b('tank') ? 200 : 40), z: p.height }, r: c.b('bidet') || c.b('urinal') ? 17 : 52, color: PLASTIC };
    if (c.b('bidet')) return { at: { x: Math.sign(x) * 25, y: back + 60, z: 320 }, r: 8, color: water, zFirst: true };
    if (c.b('urinal')) return { at: { x: 0, y: back + 20, z: z + H + 110 }, r: 8, color: water };
    // бачок в стене — подводка тоже в стене
    return c.b('tank') && !c.b('frame') ? { at: { x: Math.sign(x || 1) * (W / 2 - 45), y: back + 70, z: z + c.n('bowlH') - 10 }, r: 8, color: water, zFirst: true } : null;
  }
  if (fam === 'towelRail') return { at: { x: inX(10), y: 0, z }, r: sys === 'power' ? CORD_R : 11, color: sys === 'power' ? CORD : SYSTEM_COLORS.heat, zFirst: true };
  if (fam === 'gadget') {
    const cfg = paramOf(f)!.config;
    if (cfg === 'boiler' || cfg === 'boilerFlat' || cfg === 'waterHeater')
      return sys === 'power' ? { ...cord(z + 60), zFirst: true } : { at: { x: inX(40), y: 0, z }, r: 9, color: water, zFirst: true };
    if (cfg === 'radiator') return { at: { x: (Math.sign(x) || 1) * (W / 2), y: 0, z: p.height }, r: 11, color: SYSTEM_COLORS.heat };
    if (cfg === 'laundryColumn')
      return sys === 'power' ? cord(z + 700) : { at: { x: inX(60), y: back, z: sys === 'drain' ? z + 120 : z + 780 }, r: sys === 'drain' ? 12 : 9, color: sys === 'drain' ? HOSE : water };
    return sys === 'power' || sys === 'climate' || sys === 'lowvoltage' ? cord(z + Math.min(60, H / 2)) : null;
  }
  switch (sym) {
    case 'washer':
    case 'dishwasher':
      if (sys === 'drain') return { at: { x: inX(60), y: back + 20, z: z + 120 }, r: 12, color: HOSE };
      if (sys === 'cold') return { at: { x: inX(60), y: back + 20, z: sym === 'washer' ? z + H - 80 : z + 130 }, r: 9, color: water };
      return cord(z + 150);
    case 'hood':
      return sys === 'vent'
        ? { at: { x: 0, y: f.hoodKind === 'island' ? 0 : Math.min(0, back + 140), z: z + H }, r: Math.max(50, (p.diameter ?? 125) / 2), color: FOIL, zFirst: true }
        : { ...cord(z + H - 20), zFirst: true };
    case 'stove':
    case 'hobInduction':
    case 'hobElectric':
      return sys === 'gas' ? { at: { x: inX(60), y: back + 60, z: sym === 'stove' ? z + H - 120 : z }, r: 10, color: SYSTEM_COLORS.gas } : cord(sym === 'stove' ? z + 100 : z);
    case 'oven':
    case 'microwave':
    case 'fridge':
    case 'dryer':
      return cord(z + 100);
  }
  return sys === 'gas' ? { at: { x: inX(60), y: back + 60, z }, r: 10, color: SYSTEM_COLORS.gas } : null;
}

const cache = new WeakMap<Variant, { key: string; list: Hookup[] }>();
/** Подключение всех приборов плана; settings — на какой высоте идут трассы (их обходят). */
export function hookups(v: Variant, settings: LevelSettings = DEFAULT_SETTINGS): Hookup[] {
  const key = `${settings.defaultHeight}/${settings.routeCeilingGap}/${settings.routeFloorLevel}`;
  const hit = cache.get(v);
  if (hit?.key === key) return hit.list;
  const out: Hookup[] = [];
  const levels = routeLevels(v, settings);
  const busy: Busy[] = Object.values(v.routes ?? {})
    .filter((r) => !r.zone)
    .flatMap((r) => busyOf(pipeParts(routePath3(v, r, levels.get(r.id)!), routeRadius(v, r)), r.attach));
  const mains = new Map<Id, Bowl>();
  for (const b of bowlsOf(v)) {
    const main = mains.get(b.owner.id);
    // у двойной тумбы у каждой раковины свой слив, у мойки — один сифон на обе чаши
    const own = family(b.owner) === 'basin' || !main;
    if (!main) mains.set(b.owner.id, b);
    out.push(...underBowl(v, b, own, main ?? b, busy));
  }
  // ванна: сифон под сливом и труба к выводу; с люком в экране сифон уже нарисован вместе с ванной
  for (const f of Object.values(v.furniture)) {
    const c = family(f) === 'bath' ? ctxOf(f) : null;
    if (!c || c.s('hatch') !== 'none') continue;
    const p = Object.values(v.points ?? {}).find((q) => q.serves?.itemId === f.id && pointSystem(q) === 'drain');
    const s = p ? toLocal(f, pointPlace(v, p)) : { x: -f.width / 2 + c.n('rim') + 120, y: 0 };
    const kit = new Parts();
    const at = toWorld(f, s);
    kit.pipe(at.x, at.y, f.elevation + 60, f.elevation + 150, 32, PLASTIC);
    kit.pipe(at.x, at.y, f.elevation, f.elevation + 60, 20, PLASTIC);
    out.push({ system: 'drain', itemId: f.id, ...(p ? { pointId: p.id } : {}), parts: kit.out.map((q) => ({ ...q, noEdges: true })) });
  }
  const withBowl = new Set([...mains.values()].flatMap((b) => [b.owner.id, b.box?.id]));
  for (const p of Object.values(v.points ?? {})) {
    const f = p.serves ? v.furniture[p.serves.itemId] : undefined;
    if (!f || (withBowl.has(f.id) && ['cold', 'hot', 'drain'].includes(pointSystem(p)))) continue;
    // шкаф под технику: вывод — у шкафа, а шланг — от самого прибора в нём
    const own = cabinetOf(f) ? Object.values(v.furniture).find((o) => o.host?.cabinetId === f.id && p.serves!.key.includes(o.host.nicheId)) : f;
    if (!own || own.storageOnly) continue;
    const o = outletOf(own, p, toLocal(own, pointPlace(v, p)).x);
    if (!o) continue;
    const box = own.host ? v.furniture[own.host.cabinetId] : undefined;
    // сбоку, в соседнем шкафу: перед его задней стенкой
    const pl = pointPlace(v, p);
    const a = (pl.rotation * Math.PI) / 180;
    const front = { x: pl.x - Math.sin(a) * 200, y: pl.y + Math.cos(a) * 200 };
    const next = Object.values(v.furniture).find((c) => c.id !== own.id && !!cabinetOf(c) && c.elevation < p.height && c.elevation + c.height > p.height && pointInPolygon(front, footprint(c)));
    const off = next || box ? offFrom(v, next ?? box, p) : Math.max(o.r + 2, Math.min(45, -toLocal(own, pl).y - own.depth / 2 > 20 ? (-toLocal(own, pl).y - own.depth / 2) / 2 : o.r + 2));
    const parts = leadTo(v, own, o.at, p, off, o.r, o.color, busy, o.zFirst);
    out.push({ system: pointSystem(p), itemId: f.id, pointId: p.id, ...(o.color === CORD ? { cordOf: own.id } : {}), parts });
    // шнур гибкий и обычно скрыт — трубы его не обходят
    if (o.color !== CORD) busy.push(...busyOf(parts, [p.id]));
  }
  cache.set(v, { key, list: out });
  return out;
}

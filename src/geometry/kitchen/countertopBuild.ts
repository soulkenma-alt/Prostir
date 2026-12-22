// Столешница по нижним модулям (этап E2): объединение реальных контуров модулей (Г-угловой — два плеча, нестандартный
// корпус — его многоугольник) при любом повороте, свес только у фасадных сторон, зазоры между модулями ≤ 20 мм
// закрываются, большие разрывы и разные уровни — отдельные столешницы с объяснением. Пересчёт по тем же модулям —
// с переносом вырезов (за своим модулем), закреплений, швов; ручные правки контура видны (состояние «правлена»).
// Без React и стора.
import { isCooker } from '../../model/kitchenAppliance';
import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import { cabinetOf, cornerSideOf, frameOf, sectionSpans } from '../../model/cabinet';
import { SINK_CORNER_TYPES } from '../../model/kitchenLayout';
import { catalogEntry } from '../../model/catalog';
import type { Countertop, CountertopCutout, CountertopSeam, FurnitureItem, Id, Point, Variant } from '../../model/types';
import { ctEdge, cutoutPolygon, makeCountertop } from './countertop';
import { axes, toLocal, toWorld } from '../furniture/furniture';
import { furniturePieces } from '../furniture/furnitureShape';
import { computeWallGeometry } from '../walls/joints';
import { boxPolygon } from '../walls/boxes';
import { isSolidWall } from '../../model/wallKind';
import { pointInPolygon, signedArea } from '../polygon';
import { add, cross, dist, dot, normalize, perp, scale, sub } from '../vec';

/** Зазор между модулями, который столешница перекрывает (больше — разрыв, отдельные столешницы). */
export const CT_BRIDGE = 20;
/** Поворот шкафа до этого угла от кратного 90° считается ровным при сборке столешницы, град. */
const ALMOST = 1;

/** Полоса мостика от стороны a→b наружу (n) — только на участке, где напротив стоит сосед (его проекция на сторону). */
function bridgeSpan(a: Point, b: Point, n: Point, other: Point[][]): Point[] | null {
  const d = normalize(sub(b, a));
  const L = dist(a, b);
  let t0 = Infinity;
  let t1 = -Infinity;
  for (const pc of other)
    for (const q of pc) {
      const h = dot(sub(q, a), n);
      if (h < -CT_BRIDGE || h > CT_BRIDGE * 2 + 1) continue;
      const t = dot(sub(q, a), d);
      t0 = Math.min(t0, t);
      t1 = Math.max(t1, t);
    }
  // сосед виден углом за пределами полосы — берём его проекцию целиком
  if (!(t1 > t0)) {
    for (const pc of other)
      for (const q of pc) {
        const t = dot(sub(q, a), d);
        t0 = Math.min(t0, t);
        t1 = Math.max(t1, t);
      }
  }
  const s0 = Math.max(0, t0);
  const s1 = Math.min(L, t1);
  if (s1 - s0 < 1) return null;
  const p0 = add(a, scale(d, s0));
  const p1 = add(a, scale(d, s1));
  return [p0, p1, add(p1, scale(n, CT_BRIDGE)), add(p0, scale(n, CT_BRIDGE))];
}
/** Разные уровни: верх модулей отличается больше чем на это — разные столешницы. */
const LEVEL_TOL = 2;

const mod = (i: number, n: number) => ((i % n) + n) % n;
const ring = (p: Point[]): [number, number][] => [...p.map((q) => [q.x, q.y] as [number, number]), [p[0].x, p[0].y]];
const unring = (r: [number, number][]): Point[] => r.slice(0, r.length - 1).map(([x, y]) => ({ x, y }));
const areaOf = (p: Point[]) => Math.abs(signedArea(p));
export const topOf = (f: FurnitureItem) => f.elevation + f.height;

/** Шкафы и техника под столешницу: нижние модули, доборы и встраиваемая техника высотой ~850. */
export function underCounter(f: FurnitureItem): boolean {
  if (f.host) return false;
  // отдельностоящая плита — своя поверхность: столешница над ней обрывается (§7.2)
  if (isCooker(f)) return false;
  if (f.tier === 'lower') return true;
  const cat = catalogEntry(f.type)?.category ?? '';
  return (cat.startsWith('Кухня — нижние') || cat === 'Бытовая техника') && f.elevation < 10 && f.height >= 780 && f.height <= 920;
}

export function overlap(a: Point[], b: Point[]): number {
  try {
    return polygonClipping.intersection([ring(a)] as Polygon, [ring(b)] as Polygon).reduce((s, pg) => s + areaOf(unring(pg[0])), 0);
  } catch {
    return 0;
  }
}

/** Убрать совпавшие (≤ 1 мм) и лежащие на прямой точки. */
export function cleanRing(pts: Point[]): Point[] {
  let p = pts.filter((q, i) => dist(q, pts[mod(i + 1, pts.length)]) > 1);
  for (let changed = true; changed && p.length > 3;) {
    changed = false;
    for (let i = 0; i < p.length; i++) {
      const a = p[mod(i - 1, p.length)];
      const b = p[mod(i + 1, p.length)];
      const ab = dist(a, b);
      if (ab < 1e-9 || Math.abs(cross(sub(p[i], a), sub(b, a))) / ab < 0.5) {
        p = p.filter((_, k) => k !== i);
        changed = true;
        break;
      }
    }
  }
  return p;
}

/** Самопересечение контура (несоседние стороны пересекаются). */
export function selfIntersects(p: Point[]): boolean {
  const n = p.length;
  const hit = (a: Point, b: Point, c: Point, d: Point) => {
    const d1 = cross(sub(b, a), sub(c, a));
    const d2 = cross(sub(b, a), sub(d, a));
    const d3 = cross(sub(d, c), sub(a, c));
    const d4 = cross(sub(d, c), sub(b, c));
    return d1 * d2 < -1e-6 && d3 * d4 < -1e-6;
  };
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (hit(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) return true;
    }
  return false;
}

/** Наружная нормаль стороны a→b контура. */
function outward(poly: Point[], a: Point, b: Point): Point {
  const d = normalize(sub(b, a));
  let n = perp(d);
  const m = scale(add(a, b), 0.5);
  if (pointInPolygon(add(m, scale(n, 1)), poly)) n = scale(n, -1);
  return n;
}

/** Фасадная ли сторона: модуль под ней и направление «к фасаду» (у Г-углового — внутренние стороны выемки). */
function isFront(items: FurnitureItem[], poly: Point[], a: Point, b: Point): boolean {
  const n = outward(poly, a, b);
  const m = scale(add(a, b), 0.5);
  const probe = sub(m, scale(n, 2));
  const f = items.find((it) => furniturePieces(it).some((pc) => pointInPolygon(probe, pc)));
  if (!f) return false;
  const c = f.cabinet?.corner || f.cabinet?.shape ? cabinetOf(f) : null;
  if (c?.corner) {
    // у Г-углового фасад — стороны выемки, не на его габарите
    const l = toLocal(f, m);
    return Math.abs(Math.abs(l.x) - f.width / 2) > 2 && Math.abs(Math.abs(l.y) - f.depth / 2) > 2;
  }
  return dot(n, axes(f).uy) > 0.3;
}

/**
 * Отступ задней стороны до стены (ТЗ «Мебель → Кухня» §2.2): у модуля с отступом от стены (wallGap) столешница доходит до стены —
 * 60 + 500 + 40 = 600. Сторона задняя, если наружу от неё — спинка модуля (у Г-углового — и сторона к боковой стене).
 */
function backShift(items: FurnitureItem[], poly: Point[], a: Point, b: Point): number {
  const n = outward(poly, a, b);
  const probe = sub(scale(add(a, b), 0.5), scale(n, 2));
  const f = items.find((it) => furniturePieces(it).some((pc) => pointInPolygon(probe, pc)));
  const g = f?.wallGap ?? 0;
  if (!f || g <= 0) return 0;
  const { ux, uy } = axes(f);
  if (dot(n, uy) < -0.7) return g;
  const c = f.cabinet?.corner ? cabinetOf(f) : null;
  if (c?.corner) {
    const side = c.corner.side === 'left' ? scale(ux, -1) : ux;
    if (dot(n, side) > 0.7) return g;
  }
  return 0;
}

/** Сдвиг фасадных сторон наружу на свес, задних — до стены (вершины — пересечения соседних прямых). */
/** Свес за спиной и по торцам шкафа (`counterOver`): полосы в мировых координатах. */
export function overPieces(f: FurnitureItem): Point[][] {
  const o = f.counterOver;
  if (!o) return [];
  const W = f.width / 2;
  const D = f.depth / 2;
  const l = Math.max(0, o.left ?? 0);
  const r = Math.max(0, o.right ?? 0);
  const b = Math.max(0, o.back ?? 0);
  const box = (x0: number, x1: number, y0: number, y1: number) => [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ].map((p) => toWorld(f, p));
  const out: Point[][] = [];
  if (b > 0) out.push(box(-W - l, W + r, -D - b, -D));
  if (l > 0) out.push(box(-W - l, -W, -D, D));
  if (r > 0) out.push(box(W, W + r, -D, D));
  return out;
}

function offsetFront(items: FurnitureItem[], poly: Point[], overhang: number): Point[] {
  const n = poly.length;
  if (overhang <= 0 && !items.some((f) => (f.wallGap ?? 0) > 0)) return poly;
  const lines = poly.map((a, i) => {
    const b = poly[(i + 1) % n];
    const d = normalize(sub(b, a));
    const shift = isFront(items, poly, a, b) ? Math.max(0, overhang) : backShift(items, poly, a, b);
    return { p: add(a, scale(outward(poly, a, b), shift)), d };
  });
  return poly.map((_q, i) => {
    const l1 = lines[mod(i - 1, n)];
    const l2 = lines[i];
    const den = cross(l1.d, l2.d);
    if (Math.abs(den) < 1e-9) return l2.p;
    const t = cross(sub(l2.p, l1.p), l2.d) / den;
    return add(l1.p, scale(l1.d, t));
  });
}

// ───────────── вырезы по модулям (сборка кухни) ─────────────

/** Что вырезать над модулем: мойка (шкаф под мойку, угловой под мойку, шкаф с назначенной мойкой) / варочная / ничего. */
export function cutoutRole(f: FurnitureItem): 'sink' | 'hob' | null {
  const cab = cabinetOf(f);
  // тумба без своей мойки (`sinkOff`) — выреза нет: мойка отдельным предметом может стоять на двух тумбах
  if (cab?.sink || ((f.type === 'kitchen-sink' || SINK_CORNER_TYPES.has(f.type)) && !cab?.sinkOff)) return 'sink';
  if (f.type === 'kitchen-hob' || f.type === 'kitchen-appliance' || f.hobAbove) return 'hob';
  return null;
}

/**
 * Вырез над модулем: прямоугольный — по ширине шкафа, посередине глубины столешницы у её передней стороны;
 * угловой под мойку — круглый на диагонали угла (ближе к углу стен). null — не помещается в контур.
 */
export function cutoutFor(ct: Pick<Countertop, 'points'>, f: FurnitureItem, role: 'sink' | 'hob', id: Id): CountertopCutout | null {
  const cab = cabinetOf(f);
  const inside = (cut: CountertopCutout) => cutoutPolygon(ct, cut).every((p) => pointInPolygon(p, ct.points));
  if (role === 'sink' && cab?.corner) {
    // в осях шкафа: внутренний угол Г — вершина плеч не на внешней рамке, угол стен — противоположный угол рамки
    const loc = furniturePieces(f)
      .flat()
      .map((p) => toLocal(f, p));
    const x0 = Math.min(...loc.map((p) => p.x));
    const x1 = Math.max(...loc.map((p) => p.x));
    const y0 = Math.min(...loc.map((p) => p.y));
    const y1 = Math.max(...loc.map((p) => p.y));
    const edge = (p: Point) => Math.abs(p.x - x0) < 1 || Math.abs(p.x - x1) < 1 || Math.abs(p.y - y0) < 1 || Math.abs(p.y - y1) < 1;
    const concaveL = loc.find((p) => !edge(p));
    if (!concaveL) return null;
    const farL = { x: concaveL.x - x0 > x1 - concaveL.x ? x0 : x1, y: concaveL.y - y0 > y1 - concaveL.y ? y0 : y1 };
    const far = toWorld(f, farL);
    const concave = toWorld(f, concaveL);
    // посередине между углом стен и внутренним углом — чаша не упирается ни в стены, ни в передний край
    const center = add(far, scale(sub(concave, far), 0.55));
    const D = 450;
    const ne = nearestEdgeOf(ct, center);
    if (!ne) return null;
    const cut: CountertopCutout = { id, kind: 'sink', shape: 'round', edge: ne.k, along: Math.round(ne.t), inset: Math.round(ne.d - D / 2), width: D, depth: D };
    return pointInPolygon(center, ct.points) && inside(cut) ? cut : null;
  }
  // диагональный под мойку: мойка на скосе — посередине скошенной грани, вдоль неё
  if (role === 'sink' && cab?.shape?.kind === 'diagonal') {
    const poly = furniturePieces(f)[0];
    let face: { a: Point; b: Point } | null = null;
    const { ux, uy } = axes(f);
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const d = normalize(sub(b, a));
      if (Math.abs(dot(d, ux)) > 0.05 && Math.abs(dot(d, uy)) > 0.05 && (!face || dist(a, b) > dist(face.a, face.b))) face = { a, b };
    }
    if (face) {
      const mid = scale(add(face.a, face.b), 0.5);
      const ne = nearestEdgeOf(ct, mid);
      if (!ne) return null;
      const e = ctEdge(ct, ne.k);
      const w = Math.min(760, Math.max(300, dist(face.a, face.b) - 200));
      const cut: CountertopCutout = {
        id,
        kind: 'sink',
        shape: 'rect',
        edge: ne.k,
        along: Math.round(dot(sub(mid, e.a), e.d)),
        inset: Math.round(Math.max(50, ne.d + 60)),
        width: Math.round(w),
        depth: 450,
        mount: 'inset',
      };
      return inside(cut) ? cut : null;
    }
  }
  // глухой угол под мойку: мойка над дверной частью, не над глухой
  let cx = 0;
  let wMax = f.width - 100;
  if (role === 'sink' && cab && SINK_CORNER_TYPES.has(f.type) && cornerSideOf(cab)) {
    const spans = sectionSpans(cab, frameOf(f, cab));
    const k = cab.sections.findIndex((s) => s.front !== 'blind');
    if (k >= 0) {
      cx = (spans[k].x0 + spans[k].x1) / 2;
      wMax = spans[k].x1 - spans[k].x0 - 60;
    }
  }
  const front = toWorld(f, { x: cx, y: f.depth / 2 });
  const ne = nearestEdgeOf(ct, front);
  if (!ne) return null;
  const e = ctEdge(ct, ne.k);
  // варочная — посередине всей глубины столешницы (она доходит до стены через сервисный зазор): корпус панели не нависает над фасадом
  const back = toWorld(f, { x: 0, y: -f.depth / 2 - (role === 'hob' ? Math.max(0, f.wallGap ?? 0) : 0) });
  const depthHere = dot(sub(back, e.a), scale(e.out, -1));
  // мойка выбрана в мастере (ещё не связана с вырезом) — вырез по ней, иначе по ширине шкафа
  const own = role === 'sink' && cab?.sink && !cab.sink.link && cab.sink.mount ? cab.sink : undefined;
  const w = own ? own.width : role === 'sink' ? Math.min(760, Math.max(300, wMax)) : Math.min(860, Math.max(260, f.width - 40));
  const d = Math.min(own ? own.depth : role === 'sink' ? 450 : 490, depthHere - 100);
  if (d < 250) return null;
  const along = dot(sub(toWorld(f, { x: cx, y: 0 }), e.a), e.d);
  // сдвиг выреза (крыло мойки) задан в осях шкафа (+x) — вдоль стороны столешницы со своим знаком
  const shift = own?.shift ? own.shift * (dot(e.d, axes(f).ux) < 0 ? -1 : 1) : 0;
  // форма выреза — по форме мойки (круглая, овальная без крыла), иначе прямоугольный
  const cutShape: CountertopCutout['shape'] = own && !own.shift && (own.shape === 'round' || own.shape === 'oval') ? own.shape : 'rect';
  const cut: CountertopCutout = {
    id,
    kind: role,
    shape: cutShape,
    edge: ne.k,
    along: Math.round(along + shift),
    inset: Math.round(Math.max(50, (depthHere - d) / 2)),
    width: Math.round(w),
    depth: Math.round(d),
    ...(role === 'sink' ? { mount: own?.mount ?? ('inset' as const) } : {}),
  };
  if (inside(cut)) return cut;
  // крыло не помещается с этой стороны (конец столешницы) — в другую сторону
  const back2 = shift ? { ...cut, along: Math.round(along - shift) } : null;
  return back2 && inside(back2) ? back2 : null;
}

/** Ближайшая сторона контура к точке: индекс, положение вдоль неё и расстояние внутрь. */
function nearestEdgeOf(ct: Pick<Countertop, 'points'>, p: Point): { k: number; t: number; d: number } | null {
  let best: { k: number; t: number; d: number } | null = null;
  for (let k = 0; k < ct.points.length; k++) {
    const e = ctEdge(ct, k);
    const t = dot(sub(p, e.a), e.d);
    if (t < 0 || t > e.length) continue;
    const d = dot(sub(p, e.a), scale(e.out, -1));
    if (!best || Math.abs(d) < Math.abs(best.d)) best = { k, t, d };
  }
  return best;
}

/** Вырезы мойки и варочной над модулями столешницы; links — шкаф под мойку ↔ его вырез. */
export function autoCutouts(ct: Countertop, items: FurnitureItem[], ids: () => Id): { ct: Countertop; links: { itemId: Id; cutoutId: Id }[] } {
  const cutouts = [...ct.cutouts];
  const links: { itemId: Id; cutoutId: Id }[] = [];
  for (const f of items) {
    const role = cutoutRole(f);
    if (!role || (!pointInPolygon(toWorld(f, { x: 0, y: 0 }), ct.points) && !cabinetOf(f)?.corner)) continue;
    const cut = cutoutFor(ct, f, role, ids());
    if (!cut) continue;
    cutouts.push(cut);
    if (role === 'sink') links.push({ itemId: f.id, cutoutId: cut.id });
  }
  const autoCuts = cutouts.filter((x) => !ct.cutouts.includes(x)).map((x) => x.id);
  return { ct: { ...ct, cutouts, ...(ct.source ? { source: { ...ct.source, autoCuts } } : {}) }, links };
}

export interface CounterPiece {
  points: Point[];
  items: Id[];
  /** Верх модулей = низ столешницы. */
  top: number;
}

export interface CounterBuild {
  pieces: CounterPiece[];
  /** Пояснения: разрывы, разные уровни, отверстия. */
  notes: string[];
  error?: string;
}

/** Что столешница не должна занимать (13.12.2026): тела стен и короба ниже её верха — задняя сторона «до стены» не заходит под короб. */
export interface CtRoom {
  walls: Point[][];
  boxes: { poly: Point[]; z0: number }[];
}
const roomCache = new WeakMap<object, CtRoom>();
export function ctRoom(v: Partial<Pick<Variant, 'walls' | 'nodes' | 'boxes'>>): CtRoom | undefined {
  if (!v.walls || !v.nodes) return undefined;
  const hit = roomCache.get(v.walls);
  if (hit && roomCache.get(v.boxes ?? v.walls) === hit) return hit;
  const g = computeWallGeometry(v as Variant);
  const room: CtRoom = {
    walls: [...g.walls.values()].filter((w) => isSolidWall(w.wall)).map((w) => w.polygon),
    boxes: Object.values(v.boxes ?? {}).map((b) => ({ poly: boxPolygon(b), z0: b.elevation ?? 0 })),
  };
  roomCache.set(v.walls, room);
  if (v.boxes) roomCache.set(v.boxes, room);
  return room;
}

/** Контур без стен и коробов (наибольший кусок); ничего не задето — тот же контур. */
export function clipToRoom(pts: Point[], top: number, room: CtRoom): Point[] {
  const bl = [...room.walls, ...room.boxes.filter((b) => b.z0 < top + 60).map((b) => b.poly)].filter((q) => overlap(q, pts) > 1);
  if (!bl.length) return pts;
  try {
    const d = polygonClipping.difference([ring(pts)] as Polygon, ...bl.map((q) => [ring(q)] as Polygon));
    const best = d.map((pg) => cleanRing(unring(pg[0]))).sort((a, b) => areaOf(b) - areaOf(a))[0];
    if (!best || best.length < 3) return pts;
    // почти ничего не срезано (касание грани) — контур как был: порядок сторон важен для вырезов (edge)
    if (areaOf(pts) - areaOf(best) < 100) return pts;
    const ccw = signedArea(best) < 0 ? [...best].reverse() : best;
    // начать с вершины, ближней к прежней первой, — сторона 0 остаётся той же стороной
    let k = 0;
    for (let i = 1; i < ccw.length; i++) if (Math.hypot(ccw[i].x - pts[0].x, ccw[i].y - pts[0].y) < Math.hypot(ccw[k].x - pts[0].x, ccw[k].y - pts[0].y)) k = i;
    return [...ccw.slice(k), ...ccw.slice(0, k)];
  } catch {
    return pts;
  }
}

/** Контуры столешницы по модулям со свесом спереди; room — не заходить в стены и короба. */
export function counterContours(all: FurnitureItem[], overhang: number, room?: CtRoom): CounterBuild {
  const notes: string[] = [];
  // шкаф повёрнут почти ровно (до 1° от кратного 90°) — для контура считаем его ровным: иначе кромка столешницы косая (12.12.2026)
  const items = all.filter(underCounter).map((f) => {
    const r = f.rotation ?? 0;
    const q = Math.round(r / 90) * 90;
    if (Math.abs(r - q) < 1e-6 || Math.abs(r - q) > ALMOST) return f;
    notes.push(
      `«${f.name}» повёрнут на ${Math.abs(r - q)
        .toFixed(1)
        .replace('.', ',')}° — столешница построена ровно; поверните шкаф точно («∥ Параллельно стене»)`,
    );
    return { ...f, rotation: q };
  });
  if (!items.length) return { pieces: [], notes: [], error: 'Нет нижних модулей под столешницу' };
  // мостики через зазоры ≤ 20 мм; соседи разного уровня — замечание
  const strips = new Map<Id, Point[][]>();
  const mixed = new Set<string>();
  for (const f of items)
    for (const pc of furniturePieces(f))
      for (let i = 0; i < pc.length; i++) {
        const a = pc[i];
        const b = pc[(i + 1) % pc.length];
        const n = outward(pc, a, b);
        const full = [a, b, add(b, scale(n, CT_BRIDGE)), add(a, scale(n, CT_BRIDGE))];
        for (const g of items) {
          if (g === f || !furniturePieces(g).some((q) => overlap(full, q) > 1)) continue;
          // мостик — только напротив соседа: не на всю сторону (иначе у короба / стены рядом торчит «язычок» CT_BRIDGE)
          const strip = bridgeSpan(a, b, n, furniturePieces(g));
          if (!strip) continue;
          if (Math.abs(topOf(f) - topOf(g)) > LEVEL_TOL) {
            const k = [f.id, g.id].sort().join('|');
            if (!mixed.has(k)) {
              mixed.add(k);
              notes.push(
                `Разные уровни: «${f.name}» — верх ${Math.round(topOf(f))} мм, «${g.name}» — ${Math.round(topOf(g))} мм. Столешница не усредняется: отдельные столешницы на каждом уровне (или выровняйте модули)`,
              );
            }
            continue;
          }
          strips.set(f.id, [...(strips.get(f.id) ?? []), strip]);
        }
      }
  // уровни
  const levels: { top: number; items: FurnitureItem[] }[] = [];
  for (const f of [...items].sort((a, b) => topOf(a) - topOf(b))) {
    const l = levels.find((x) => Math.abs(x.top - topOf(f)) <= LEVEL_TOL);
    if (l) l.items.push(f);
    else levels.push({ top: topOf(f), items: [f] });
  }
  const pieces: CounterPiece[] = [];
  for (const lv of levels) {
    const polys: Polygon[] = lv.items.flatMap((f) => [...furniturePieces(f), ...overPieces(f), ...(strips.get(f.id) ?? [])].map((p) => [ring(p)] as Polygon));
    let u: MultiPolygon;
    try {
      u = polygonClipping.union(polys[0], ...polys.slice(1));
    } catch {
      return { pieces: [], notes, error: 'Не удалось объединить контуры модулей' };
    }
    const parts: CounterPiece[] = [];
    for (const pg of u) {
      if (pg.length > 1) notes.push('Внутри ряда — пустое место, окружённое модулями: столешница построена по внешнему контуру, проверьте');
      const raw = cleanRing(unring(pg[0]));
      if (raw.length < 3 || areaOf(raw) < 1000) continue;
      const pts0 = cleanRing(offsetFront(lv.items, raw, overhang));
      const pts = room ? clipToRoom(pts0, lv.top, room) : pts0;
      if (selfIntersects(pts)) notes.push('Контур со свесом пересекает сам себя — проверьте модули у этого места');
      const inside = lv.items.filter((f) => furniturePieces(f).some((pc) => overlap(pc, raw) > 1));
      parts.push({ points: signedArea(pts) < 0 ? [...pts].reverse() : pts, items: inside.map((f) => f.id), top: lv.top });
    }
    if (parts.length > 1)
      notes.push(`Ряд на уровне ${Math.round(lv.top)} мм разорван (между модулями свободно больше ${CT_BRIDGE} мм): ${parts.length} отдельные столешницы, без мостика над пустым местом`);
    pieces.push(...parts);
  }
  return { pieces, notes };
}

/** Новые столешницы по контурам (толщина — общая, низ — верх модулей). */
export function countertopsFromPieces(pieces: CounterPiece[], overhang: number, ids: () => Id, kitchen?: Id, thickness = 38): Countertop[] {
  return pieces.map((p, i) => ({
    ...makeCountertop(ids(), p.points, pieces.length > 1 ? `Столешница ${i + 1}` : 'Столешница'),
    thickness,
    elevation: Math.round(p.top),
    source: { items: p.items, overhang, points: p.points, ...(kitchen ? { kitchen } : {}) },
    link: 'auto' as const,
  }));
}

// ───────────── состояние и пересчёт ─────────────

export type CtState = 'manual' | 'auto' | 'edited';

const samePoints = (a: Point[], b: Point[]) => {
  if (a.length !== b.length) return false;
  for (let s = 0; s < a.length; s++) if (a.every((p, i) => dist(p, b[(i + s) % b.length]) <= 0.5)) return true;
  return false;
};

/** Ручная (не по модулям), автоматическая без правок контура или правленая вручную. */
export function ctState(c: Countertop): CtState {
  if (!c.source) return 'manual';
  return samePoints(c.points, c.source.points) ? 'auto' : 'edited';
}

/**
 * Столешницу можно пересобрать вместе с кухней: контур по модулям без правок, без швов, вырезы — ровно те, что поставила сборка,
 * и не правлены (правка выреза убирает его из autoCuts). Материал и цвет — не правки: переносятся на новую.
 */
export function ctRebuildable(c: Countertop): boolean {
  if (ctState(c) !== 'auto' || c.seams?.length) return false;
  const auto = c.source?.autoCuts ?? [];
  return c.cutouts.length === auto.length && c.cutouts.every((x) => auto.includes(x.id));
}

export const CT_STATE_NAMES: Record<CtState, string> = {
  manual: 'ручная — модули её не меняют',
  auto: 'по модулям, без ручных правок',
  edited: 'по модулям, контур правлен вручную',
};

const center = (poly: Point[]) =>
  scale(
    poly.reduce((s, p) => add(s, p), { x: 0, y: 0 }),
    1 / poly.length,
  );

/** Вырез с тем же видом и размером, центр — в точке world (сторона — ближайшая той же ориентации). */
function placeCutout(ct: Pick<Countertop, 'points'>, cut: CountertopCutout, world: Point, dir: Point): CountertopCutout | null {
  if (!pointInPolygon(world, ct.points)) return null;
  let best: { k: number; d: number } | null = null;
  for (let k = 0; k < ct.points.length; k++) {
    const e = ctEdge(ct, k);
    if (dot(e.d, dir) < 0.9) continue;
    const t = dot(sub(world, e.a), e.d);
    if (t < 0 || t > e.length) continue;
    const d = dot(sub(world, e.a), scale(e.out, -1));
    if (d > 0 && (!best || d < best.d)) best = { k, d };
  }
  if (!best) return null;
  const e = ctEdge(ct, best.k);
  const half = cut.shape === 'round' ? cut.width / 2 : cut.depth / 2;
  return { ...cut, edge: best.k, along: Math.round(dot(sub(world, e.a), e.d) * 10) / 10, inset: Math.round((best.d - half) * 10) / 10 };
}

/** Куда переносится сторона: та же прямая (±1 мм) и направление. */
function mapEdge(oldC: Pick<Countertop, 'points'>, k: number, next: Pick<Countertop, 'points'>): { k: number; shift: number } | null {
  const e = ctEdge(oldC, k);
  for (let j = 0; j < next.points.length; j++) {
    const f = ctEdge(next, j);
    if (dot(e.d, f.d) < 0.9999) continue;
    if (Math.abs(cross(e.d, sub(f.a, e.a))) > 1) continue;
    const s = dot(sub(f.a, e.a), e.d);
    if (s > e.length || s + f.length < 0) continue;
    return { k: j, shift: s };
  }
  return null;
}

/** Линия шва на текущем контуре (луч внутрь до противоположной стороны). */
export function seamLine(c: Pick<Countertop, 'points'>, s: CountertopSeam): { a: Point; b: Point } | null {
  const n = c.points.length;
  let a: Point;
  let d: Point;
  if ('vertex' in s.at) {
    const i = s.at.vertex;
    if (i < 0 || i >= n) return null;
    a = c.points[i];
    d = s.at.dir === 0 ? normalize(sub(a, c.points[mod(i - 1, n)])) : normalize(sub(a, c.points[mod(i + 1, n)]));
  } else {
    if (s.at.edge < 0 || s.at.edge >= n) return null;
    const e = ctEdge(c, s.at.edge);
    if (s.at.along <= 0 || s.at.along >= e.length) return null;
    a = add(e.a, scale(e.d, s.at.along));
    d = scale(e.out, -1);
  }
  if (!pointInPolygon(add(a, scale(d, 2)), c.points)) return null;
  let best = Infinity;
  for (let k = 0; k < n; k++) {
    const p = c.points[k];
    const q = c.points[(k + 1) % n];
    const den = cross(d, sub(q, p));
    if (Math.abs(den) < 1e-9) continue;
    const t = cross(sub(p, a), sub(q, p)) / den;
    const u = cross(sub(p, a), d) / den;
    if (t > 1 && u >= -1e-9 && u <= 1 + 1e-9) best = Math.min(best, t);
  }
  return Number.isFinite(best) ? { a, b: add(a, scale(d, best)) } : null;
}

/** Внутренние (вогнутые) углы контура — кандидаты на стык у угла. */
export function concaveVertices(c: Pick<Countertop, 'points'>): number[] {
  const n = c.points.length;
  const s = Math.sign(signedArea(c.points));
  return c.points.map((_p, i) => i).filter((i) => s * cross(sub(c.points[i], c.points[mod(i - 1, n)]), sub(c.points[(i + 1) % n], c.points[i])) < -1e-6);
}

export interface CtRebuild {
  /** Первая — та же столешница (тот же id), остальные — новые. */
  next: Countertop[];
  /** Что изменится (для предпросмотра). */
  changes: string[];
  /** Будет потеряно ручное (правки контура, закрепления, вырезы, швы) — нужно подтверждение. */
  losses: string[];
  same: boolean;
  error?: string;
}

/** Пересчёт по тем же модулям: контур, уровень; вырезы, закрепления, швы, материал — переносятся. */
export function rebuildCountertop(v: Pick<Variant, 'furniture'> & Partial<Pick<Variant, 'walls' | 'nodes' | 'boxes'>>, c: Countertop, ids: () => Id): CtRebuild {
  const src = c.source;
  if (!src) return { next: [], changes: [], losses: [], same: true, error: 'Столешница ручная — модули её не меняют' };
  const items = src.items.map((id) => v.furniture[id]).filter((f): f is FurnitureItem => !!f && underCounter(f));
  const gone = src.items.length - items.length;
  const b = counterContours(items, src.overhang, ctRoom(v));
  if (b.error || !b.pieces.length) return { next: [], changes: [], losses: [], same: false, error: b.error ?? 'Модулей под столешницей не осталось' };
  const changes: string[] = [...b.notes];
  const losses: string[] = [];
  if (gone) changes.push(`Модулей под столешницей больше нет: ${gone} — их место не покрывается`);
  // основной кусок — наибольшее перекрытие с нынешним контуром
  const order = [...b.pieces].sort((p, q) => overlap(q.points, c.points) - overlap(p.points, c.points));
  const state = ctState(c);
  if (state === 'edited') losses.push('Контур правили вручную — правки контура заменятся новым контуром по модулям');
  const base = { thickness: c.thickness, material: c.material, color: c.color, layer: c.layer };
  const next: Countertop[] = order.map((p, i) => {
    const id = i === 0 ? c.id : ids();
    const pts = p.points;
    return {
      ...makeCountertop(id, pts, i === 0 ? c.name : `${c.name} (${i + 1})`),
      ...Object.fromEntries(Object.entries(base).filter(([, x]) => x !== undefined)),
      elevation: Math.round(p.top),
      source: { ...src, items: p.items, points: pts, anchors: {} },
      seams: [],
    } as Countertop;
  });
  if (order.length > 1) changes.push(`Столешница разделится на ${order.length}: модули больше не стоят одним рядом`);
  if (Math.abs(next[0].elevation - c.elevation) > 0.5) changes.push(`Высота низа: ${Math.round(c.elevation)} → ${next[0].elevation} мм`);
  const dA = (areaOf(next[0].points) - areaOf(c.points)) / 1e6;
  if (!samePoints(next[0].points, c.points))
    changes.push(`Контур: ${c.points.length} → ${next[0].points.length} вершин, площадь ${dA >= 0 ? '+' : '−'}${Math.abs(dA).toFixed(2).replace('.', ',')} м²`);
  // вырезы: за своим модулем, иначе на месте
  for (const cut of c.cutouts) {
    const poly = cutoutPolygon(c, cut);
    const anc = src.anchors?.[cut.id];
    const host = anc ? v.furniture[anc.item] : null;
    const world = host ? toWorld(host, anc!.at) : center(poly);
    const dir = host ? rotateLike(ctEdge(c, cut.edge).d, host) : ctEdge(c, cut.edge).d;
    const tgt = next.find((n) => pointInPolygon(world, n.points));
    const placed = tgt && placeCutout(tgt, cut, world, dir);
    if (!tgt || !placed) {
      losses.push(`Вырез «${cutName(cut)}» не попадает на новую столешницу — будет удалён`);
      continue;
    }
    tgt.cutouts.push(placed);
    if (anc && host) tgt.source!.anchors![cut.id] = anc;
    if (host && dist(world, center(poly)) > 1) changes.push(`Вырез «${cutName(cut)}» переедет за модулем «${host.name}»`);
  }
  // закрепления сторон и углов
  c.edgeLocks.forEach((l, k) => {
    if (!l?.pos && !l?.len) return;
    const m = mapEdge(c, k, next[0]);
    if (m) next[0].edgeLocks[m.k] = { ...l };
    else losses.push(`Закрепление стороны ${k + 1} (${[l.pos ? 'на месте' : '', l.len ? 'длина' : ''].filter(Boolean).join(', ')}) — такой стороны не будет`);
  });
  c.cornerLocks.forEach((l, i) => {
    if (!l) return;
    const j = next[0].points.findIndex((p) => dist(p, c.points[i]) <= 1);
    if (j >= 0) next[0].cornerLocks[j] = l;
    else losses.push(`Закрепление угла ${i + 1} — такого угла не будет`);
  });
  // швы
  for (const s of c.seams ?? []) {
    let at: CountertopSeam['at'] | null = null;
    if ('vertex' in s.at) {
      const p = c.points[s.at.vertex];
      const j = p ? next[0].points.findIndex((q) => dist(q, p) <= 1) : -1;
      if (j >= 0) at = { vertex: j, dir: s.at.dir };
    } else {
      const m = mapEdge(c, s.at.edge, next[0]);
      if (m && s.at.along - m.shift > 0) at = { edge: m.k, along: s.at.along - m.shift };
    }
    const seam = at ? { ...s, at } : null;
    if (seam && seamLine(next[0], seam)) next[0].seams!.push(seam);
    else losses.push(`${s.kind === 'joint' ? 'Стык плит' : 'Шов'} — места для него не будет`);
  }
  for (const n of next) if (!n.seams?.length) delete n.seams;
  const same = order.length === 1 && samePoints(next[0].points, c.points) && Math.abs(next[0].elevation - c.elevation) <= 0.5 && !losses.length && !gone;
  return { next, changes, losses, same };
}

function rotateLike(d: Point, host: FurnitureItem): Point {
  // направление стороны выреза — вдоль ширины модуля (если вырез ставили вдоль фасада), иначе прежнее
  const { ux } = axes(host);
  return Math.abs(dot(d, ux)) > 0.7 ? scale(ux, Math.sign(dot(d, ux)) || 1) : d;
}

const cutName = (c: CountertopCutout) => (c.kind === 'sink' ? 'мойка' : c.kind === 'hob' ? 'варочная' : 'другой');

/** Привязать вырезы к модулям под их центром (столешница по модулям; ручная — без привязки). */
export function anchorCutouts(v: Pick<Variant, 'furniture'>, c: Countertop): Countertop {
  if (!c.source) return c;
  const anchors: Record<Id, { item: Id; at: Point }> = {};
  for (const cut of c.cutouts) {
    const w = center(cutoutPolygon(c, cut));
    const linked = Object.values(v.furniture).find((f) => cabinetOf(f)?.sink?.link?.cutoutId === cut.id);
    const host = linked ?? c.source.items.map((id) => v.furniture[id]).find((f) => f && furniturePieces(f).some((pc) => pointInPolygon(w, pc)));
    if (host) anchors[cut.id] = { item: host.id, at: toLocal(host, w) };
  }
  return { ...c, source: { ...c.source, anchors } };
}

// ───────────── проверки ─────────────

export interface CtIssue {
  key: string;
  text: string;
  ids: Id[];
  polygon: Point[];
}

const issueCache = new WeakMap<object, CtIssue[]>();

/** Модули под столешницей не на её уровне (E12), столешница по модулям отстала от них. */
export function countertopIssues(v: Pick<Variant, 'furniture' | 'countertops'> & Partial<Pick<Variant, 'walls' | 'nodes' | 'boxes'>>): CtIssue[] {
  const hit = issueCache.get(v.countertops ?? {});
  if (hit && issueCache.get(v.furniture) === hit) return hit;
  const out: CtIssue[] = [];
  const all = Object.values(v.furniture).filter(underCounter);
  for (const c of Object.values(v.countertops ?? {})) {
    const under = all.filter((f) => furniturePieces(f).some((pc) => overlap(pc, c.points) > 0.3 * areaOf(pc)));
    const off = under.filter((f) => Math.abs(topOf(f) - c.elevation) > LEVEL_TOL);
    if (off.length) {
      const tops = [...new Set(under.map((f) => Math.round(topOf(f))))].sort((a, b) => a - b);
      out.push({
        key: `ct-level-${c.id}`,
        ids: off.map((f) => f.id),
        polygon: c.points,
        text: `«${c.name}» лежит на ${Math.round(c.elevation)} мм, а верх модулей под ней — ${tops.join(' / ')} мм (${off.map((f) => `«${f.name}»`).join(', ')}). Разноуровневая столешница: выровняйте модули, пересчитайте столешницу по модулям или разделите её`,
      });
    }
    if (c.source) {
      // сравнение с контуром, каким его построили (ручные правки контура — не повод)
      const items = c.source.items.map((id) => v.furniture[id]).filter((f): f is FurnitureItem => !!f && underCounter(f));
      const b = items.length === c.source.items.length ? counterContours(items, c.source.overhang, ctRoom(v)) : null;
      if (!b || b.error || b.pieces.length !== 1 || !samePoints(b.pieces[0].points, c.source.points)) {
        out.push({
          key: `ct-stale-${c.id}`,
          ids: [],
          polygon: c.points,
          text: `«${c.name}» построена по модулям, а модули с тех пор изменились — «Пересчитать по модулям» в её панели (сначала предпросмотр)`,
        });
      }
    }
  }
  issueCache.set(v.countertops ?? {}, out);
  issueCache.set(v.furniture, out);
  return out;
}

// Раскладка пола (ТЗ 29.11.2026, п. 51; TZ-FINISH часть 3): элементы покрытия (доска, плитка) по участку пола —
// направление, размер, шов, смещение рядов, начальная точка, рисунок; подрезки и узкие подрезки; подбор сдвига с минимумом
// подрезки; единое полотно на несколько помещений (общая сетка: origin и угол «главного» покрытия); запас и упаковки.
// Решения части 3: смещение «остаток ряда — в следующий ряд», не меньше 300 мм, или фиксированная доля; узкая подрезка —
// меньше ⅓ элемента, но не меньше 50 мм (порог настраивается); каждая подрезка — отдельный элемент (остатки — со сметой).
// Без React/Konva; результат кэшируется по варианту.
import { autoGrid, autoGroup } from './floorSeams';
import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import type { FinishMaterial, FloorFinish, FloorLayout, LayoutPattern } from '../../model/finish';
import { getMaterial } from '../../model/finishCatalog';
import type { Id, Point, Project, Variant } from '../../model/types';
import { floorPieces, polyOf, toPts, type FinishIssue } from './floorFinish';
import { doorwayStrips } from './doorwayFloor';

/**
 * Участки покрытия для раскладки: свои куски + полосы пола в проёмах (14.12.2026) — раскладка идёт через проём без ложного шва
 * на грани стены и без лишней подрезки. Полосы чуть заходят в комнату (0,5 мм), чтобы слиться с её куском.
 */
export function layoutArea(v: Variant, id: Id): Point[][][] {
  const own = floorPieces(v)
    .filter((x) => x.finishId === id)
    .flatMap((x) => x.polys);
  const strips = doorwayStrips(v).filter((s) => s.piece?.finishId === id);
  if (!own.length || !strips.length) return own;
  const grow = (r: Point[]): Point[] => {
    const c = r.reduce((s, q) => ({ x: s.x + q.x / r.length, y: s.y + q.y / r.length }), { x: 0, y: 0 });
    return r.map((q) => {
      const d = Math.hypot(q.x - c.x, q.y - c.y) || 1;
      return { x: q.x + ((q.x - c.x) / d) * 0.7, y: q.y + ((q.y - c.y) / d) * 0.7 };
    });
  };
  const u = polygonClipping.union(
    own.map((poly) => polyOf(poly[0], poly.slice(1))) as MultiPolygon,
    ...strips.map((s) => [polyOf(grow(s.polygon))] as MultiPolygon),
  );
  return u.map((poly) => poly.map(toPts));
}
import { pointInPolygon } from '../polygon';

/** Рисунки, которые считаются. Остальные (ёлочка-шеврон, палубная, своя) пока не предлагаются. */
export type SupportedPattern = 'straight' | 'offset' | 'diagonal' | 'herringbone' | 'checker' | 'modular';
export const LAYOUT_PATTERNS: { id: SupportedPattern; name: string; hint: string; waste: number }[] = [
  { id: 'straight', name: 'Прямая', hint: 'ряды без смещения — плитка, модульные доски', waste: 5 },
  { id: 'offset', name: 'Со смещением', hint: 'доска, ламинат: остаток ряда — в начало следующего или доля ½, ⅓', waste: 7 },
  { id: 'diagonal', name: 'По диагонали', hint: 'под 45° к направлению: больше подрезки', waste: 15 },
  { id: 'herringbone', name: 'Ёлочка', hint: 'паркет, доска «ёлочкой» (без шва в расчёте рисунка)', waste: 15 },
  { id: 'checker', name: 'Шахматная', hint: 'квадратная плитка рядами (как прямая; цвет — чередованием)', waste: 5 },
  { id: 'modular', name: 'Модульная', hint: 'готовые рисунки: «квадрат + половинка», «плетёнка»', waste: 10 },
];
export const isSupported = (p: LayoutPattern | undefined): p is SupportedPattern => LAYOUT_PATTERNS.some((x) => x.id === p);

/** Модульные рисунки (готовые). */
export type ModularKind = 'squareHalf' | 'basket';
export const MODULAR_NAMES: Record<ModularKind, string> = { squareHalf: 'Квадрат + половинка', basket: 'Плетёнка (2 доски ↔ 2 доски ↕)' };

/** Минимальное смещение соседних рядов в режиме «остаток — в следующий ряд», мм. */
export const MIN_ROW_SHIFT = 300;
/** Узкая подрезка: меньше ⅓ элемента, но не меньше этого, мм. */
export const NARROW_MIN = 50;

export interface LayoutSpec {
  L: number;
  W: number;
  joint: number;
  pattern: SupportedPattern;
  angle: number;
  origin: Point;
  /** Смещение рядов: доля длины (0,5) или 'rest' — остаток ряда в начало следующего (не меньше MIN_ROW_SHIFT). */
  offset: number | 'rest';
  modular?: ModularKind;
  /** Свой порог узкой подрезки, мм; нет — max(⅓ размера, 50). */
  narrow?: number;
  /** Ряд у порога со своими стыками (середины швов — точки на линии порога; geometry/floorSeams.ts `doorJoin`, 14.12.2026). */
  row0?: { a: Point; b: Point; joints: Point[] };
}

export interface LayoutElement {
  poly: Point[];
  full: boolean;
  narrow: boolean;
}

export interface LayoutResult {
  elements: LayoutElement[];
  full: number;
  cuts: number;
  narrow: number;
  /** Самая длинная непрерывная длина покрытия вдоль рядов, мм (для компенсационного шва). */
  run: number;
}

// ───── геометрия ─────

const rot = (p: Point, c: number, s: number): Point => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c });

/** Прямоугольники рисунка в локальных осях (u — вдоль рядов) в пределах [u0,u1]×[v0,v1]; ось элемента — 0 или 90°. */
function cells(spec: LayoutSpec, u0: number, u1: number, v0: number, v1: number, rowExtent: number, special?: { r: number; joints: number[] }): { x0: number; y0: number; x1: number; y1: number; turned: boolean }[] {
  const { L, W, joint: j } = spec;
  const out: { x0: number; y0: number; x1: number; y1: number; turned: boolean }[] = [];
  const P = spec.pattern;
  if (P === 'herringbone') {
    // H_i (L×W) в (iW, iW), V_i (W×L) в (iW + L, iW − L + W); полосы сдвинуты на (L, −L)
    const a = W + j;
    const l = L + j;
    const n0 = Math.floor((u0 + v0) / (2 * a)) - Math.ceil((l * 2) / a) - 4;
    const n1 = Math.ceil((u1 + v1) / (2 * a)) + 4;
    const k0 = Math.floor((u0 - v1) / (2 * l)) - 3;
    const k1 = Math.ceil((u1 - v0) / (2 * l)) + 3;
    for (let k = k0; k <= k1; k++)
      for (let i = n0; i <= n1; i++) {
        const bx = i * a + k * l;
        const by = i * a - k * l;
        if (bx > u1 + l || bx < u0 - 2 * l || by > v1 + l || by < v0 - 2 * l) continue;
        out.push({ x0: bx, y0: by, x1: bx + L, y1: by + W, turned: false });
        out.push({ x0: bx + l, y0: by - l + a, x1: bx + l + W, y1: by - l + a + L, turned: true });
      }
    return out;
  }
  if (P === 'modular') {
    const m = spec.modular ?? 'squareHalf';
    if (m === 'basket') {
      // ячейка L×L: n досок по ширине W; ячейки чередуются ↔ / ↕
      const c = L + j;
      const n = Math.max(1, Math.floor((L + j) / (W + j)));
      for (let r = Math.floor(v0 / c) - 1; r * c < v1 + c; r++)
        for (let q = Math.floor(u0 / c) - 1; q * c < u1 + c; q++) {
          const turned = (r + q) % 2 !== 0;
          for (let t = 0; t < n; t++) {
            const d = t * (W + j);
            out.push(turned ? { x0: q * c + d, y0: r * c, x1: q * c + d + W, y1: r * c + L, turned } : { x0: q * c, y0: r * c + d, x1: q * c + L, y1: r * c + d + W, turned });
          }
        }
      return out;
    }
    // «квадрат + половинка»: ячейка (L + L/2) × L — квадрат L×L и полоса (L/2)×L; ряды со смещением на половинку
    const h = L / 2;
    const cw = L + h + 2 * j;
    const ch = L + j;
    for (let r = Math.floor(v0 / ch) - 1; r * ch < v1 + ch; r++) {
      const sh = r % 2 ? h + j : 0;
      for (let q = Math.floor((u0 - sh) / cw) - 1; q * cw + sh < u1 + cw; q++) {
        const x = q * cw + sh;
        out.push({ x0: x, y0: r * ch, x1: x + L, y1: r * ch + L, turned: false });
        out.push({ x0: x + L + j, y0: r * ch, x1: x + L + j + h, y1: r * ch + L, turned: true });
      }
    }
    return out;
  }
  const rowH = W + j;
  const len = L + j;
  const r0 = Math.floor(v0 / rowH) - 1;
  const rEnd = Math.ceil((v1 + rowH) / rowH);
  const mod = (x: number) => ((x % len) + len) % len;
  // «остаток ряда — в начало следующего»: следующий ряд начинается отрезком (L − остаток последнего отрезка)
  const restNext = (sh: number) => {
    const rem = mod(u0 + rowExtent - sh);
    let next = mod(u0 + len - rem);
    const d = Math.abs(next - sh) % len;
    if (Math.min(d, len - d) < MIN_ROW_SHIFT) next = (next + len / 3) % len;
    return next;
  };
  // сдвиг каждого ряда; есть ряд у порога — смещение считается от него (решение 14.12.2026): его продолжающиеся стыки — сдвиг 0 его ряда
  const shifts = new Map<number, number>();
  if (P === 'offset') {
    // у ряда у порога два «семейства» стыков (по обе стороны подрезанной доски) — смещение от того, что занимает большую часть ряда
    let base = 0;
    if (special) {
      const J = special.joints;
      const k = J.findIndex((x, i) => i + 1 < J.length && Math.abs(J[i + 1] - x - len) > 0.5);
      base = k < 0 ? mod(J[0]) : J[k] - u0 >= u1 - J[k + 1] ? mod(J[0]) : mod(J[J.length - 1]);
    }
    const start = special ? special.r : r0;
    if (spec.offset === 'rest') {
      let sh = base;
      shifts.set(start, sh);
      for (let r = start + 1; r <= rEnd; r++) shifts.set(r, (sh = restNext(sh)));
      sh = base;
      for (let r = start - 1; r >= r0; r--) shifts.set(r, (sh = restNext(sh)));
    } else for (let r = r0; r <= rEnd; r++) shifts.set(r, mod(base + (r - (special ? special.r : 0)) * spec.offset * len));
  }
  for (let r = r0; r * rowH < v1 + rowH; r++) {
    const shift = shifts.get(r) ?? 0;
    if (special && r === special.r) {
      // ряд у порога: элементы между заданными стыками (длиннее элемента — целые подряд, остаток подрезан)
      // за крайними стыками — целые элементы подряд до краёв участка (единое полотно шире комнаты)
      const J = [...special.joints];
      while (J[0] > u0 - len) J.unshift(J[0] - len);
      while (J[J.length - 1] < u1 + len) J.push(J[J.length - 1] + len);
      for (let i = 0; i + 1 < J.length; i++)
        for (let x = J[i] + j / 2; x < J[i + 1] - j / 2 - 0.5; x += len) out.push({ x0: x, y0: r * rowH, x1: Math.min(x + L, J[i + 1] - j / 2), y1: r * rowH + W, turned: false });
      continue;
    }
    for (let q = Math.floor((u0 - shift) / len) - 1; q * len + shift < u1 + len; q++) {
      const x = q * len + shift;
      out.push({ x0: x, y0: r * rowH, x1: x + L, y1: r * rowH + W, turned: false });
    }
  }
  return out;
}

function segX(a: Point, b: Point, c: Point, d: Point): boolean {
  const o = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(a, b, c);
  const d2 = o(a, b, d);
  const d3 = o(c, d, a);
  const d4 = o(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

const area = (r: Point[]) => Math.abs(r.reduce((s, p, i) => s + p.x * r[(i + 1) % r.length].y - r[(i + 1) % r.length].x * p.y, 0)) / 2;

/** Раскладка на участке (многоугольники с дырами, точки плана). */
export function layoutPolys(polys: Point[][][], spec: LayoutSpec): LayoutResult {
  const a = ((spec.pattern === 'diagonal' ? spec.angle + 45 : spec.angle) * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  // в локальные оси: сдвиг на origin и поворот на −angle
  const toL = (p: Point) => rot({ x: p.x - spec.origin.x, y: p.y - spec.origin.y }, c, -s);
  const toW = (p: Point) => {
    const q = rot(p, c, s);
    return { x: q.x + spec.origin.x, y: q.y + spec.origin.y };
  };
  const local = polys.map((poly) => poly.map((r) => r.map(toL)));
  const all = local.flat(2);
  if (!all.length || spec.L <= 0 || spec.W <= 0) return { elements: [], full: 0, cuts: 0, narrow: 0, run: 0 };
  const u0 = Math.min(...all.map((p) => p.x));
  const u1 = Math.max(...all.map((p) => p.x));
  const v0 = Math.min(...all.map((p) => p.y));
  const v1 = Math.max(...all.map((p) => p.y));
  const edges: [Point, Point][] = local.flatMap((poly) => poly.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]] as [Point, Point])));
  const inside = (p: Point) => local.some((poly) => pointInPolygon(p, poly[0]) && !poly.slice(1).some((h) => pointInPolygon(p, h)));
  const mp: MultiPolygon = local.map((poly) => polyOf(poly[0], poly.slice(1)));
  const out: LayoutElement[] = [];
  let full = 0;
  let cuts = 0;
  let narrow = 0;
  const fullArea = spec.L * spec.W;
  // ряд у порога: стыки — на одной линии ряда (после поворота / сдвига сетки иначе — не применяется)
  let special: { r: number; joints: number[] } | undefined;
  if (spec.row0 && (spec.pattern === 'straight' || spec.pattern === 'offset' || spec.pattern === 'checker')) {
    const loc = spec.row0.joints.map(toL);
    const rowH = spec.W + spec.joint;
    const y = loc[0]?.y ?? NaN;
    const r = Math.round(y / rowH);
    if (loc.length > 1 && loc.every((q) => Math.abs(q.y - y) < 0.5) && Math.abs(y - r * rowH) < 0.5) special = { r, joints: loc.map((q) => q.x).sort((p, q) => p - q) };
  }
  for (const e of cells(spec, u0, u1, v0, v1, u1 - u0, special)) {
    if (e.x1 <= u0 || e.x0 >= u1 || e.y1 <= v0 || e.y0 >= v1) continue;
    const rect = [
      { x: e.x0, y: e.y0 },
      { x: e.x1, y: e.y0 },
      { x: e.x1, y: e.y1 },
      { x: e.x0, y: e.y1 },
    ];
    const crosses = edges.some(([p, q]) => rect.some((r, i) => segX(p, q, r, rect[(i + 1) % 4])));
    if (!crosses && rect.every(inside)) {
      full++;
      out.push({ poly: rect.map(toW), full: true, narrow: false });
      continue;
    }
    const cut = polygonClipping.intersection([[rect.concat(rect[0]).map((p) => [p.x, p.y] as [number, number])]] as Polygon[], mp);
    for (const piece of cut) {
      const ring = toPts(piece[0]);
      if (area(ring) < 100) continue; // меньше 1 см²
      // размеры подрезки в осях элемента
      const xs = ring.map((p) => p.x);
      const ys = ring.map((p) => p.y);
      const du = Math.max(...xs) - Math.min(...xs);
      const dv = Math.max(...ys) - Math.min(...ys);
      const [along, across] = e.turned ? [dv, du] : [du, dv];
      const lim = (d: number) => spec.narrow ?? Math.max(NARROW_MIN, d / 3);
      const isNarrow = across < Math.min(lim(spec.W), spec.W - 1) || along < Math.min(lim(spec.L), spec.L - 1);
      const isFull = area(ring) >= fullArea - 1;
      if (isFull) full++;
      else cuts++;
      if (!isFull && isNarrow) narrow++;
      out.push({ poly: ring.map(toW), full: isFull, narrow: !isFull && isNarrow });
    }
  }
  return { elements: out, full, cuts, narrow, run: u1 - u0 };
}

// ───── покрытие варианта ─────

/** Начальная точка по умолчанию: угол участка (минимум по осям раскладки). */
function cornerOrigin(polys: Point[][][], angle: number): Point {
  const a = (angle * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const pts = polys.flat(2);
  let best = pts[0];
  let bv = Infinity;
  for (const p of pts) {
    const q = rot(p, c, -s);
    const val = q.x + q.y;
    if (val < bv) {
      bv = val;
      best = p;
    }
  }
  return best ?? { x: 0, y: 0 };
}

/** Покрытие с раскладкой: главное покрытие единого полотна (его угол и начало — у всех с тем же canvasId). */
export function layoutMaster(v: Variant, f: FloorFinish): FloorFinish {
  const cid = f.layout?.canvasId;
  if (!cid) return f;
  return v.finishes.floors[cid]?.layout ? v.finishes.floors[cid] : f;
}

/** Параметры раскладки покрытия: размеры — из материала; нет материала с размерами или рисунок не считается — null. */
export function specOf(v: Variant, f: FloorFinish, m: FinishMaterial | undefined, polys: Point[][][]): LayoutSpec | null {
  if (!f.layout || !m?.length || !m.width) return null;
  const master = layoutMaster(v, f);
  const L = master.layout!;
  const pattern = isSupported(f.layout.pattern) ? f.layout.pattern : null;
  if (!pattern) return null;
  const masterPolys =
    master === f
      ? polys
      : floorPieces(v)
          .filter((p) => p.finishId === master.id)
          .flatMap((p) => p.polys);
  return {
    L: m.length,
    W: m.width,
    joint: f.layout.joint ?? m.joint ?? 0,
    pattern,
    angle: L.angle,
    // нет своего начала — сетка соседей с тем же покрытием (через проём), иначе от угла
    origin: L.origin ?? (master === f ? autoGrid(v, f, (pp) => cornerOrigin(pp, L.angle))?.origin : undefined) ?? cornerOrigin(masterPolys.length ? masterPolys : polys, L.angle),
    offset: f.layout.offset === undefined ? 'rest' : f.layout.offset,
    modular: f.layout.modular ?? patternsFor(m).modular[0],
    narrow: f.layout.narrow,
    ...(L.doorRow ? { row0: L.doorRow } : {}),
  };
}

export interface FloorLayoutInfo {
  finishId: Id;
  spec: LayoutSpec;
  result: LayoutResult;
  /** Площадь одного элемента, м². */
  elementM2: number;
  /** Запас, %, и сколько элементов с запасом. */
  reserve: number;
  withReserve: number;
  /** Упаковок (если у материала задано, сколько в упаковке). */
  packs?: number;
  /** Длина полотна больше допустимой без компенсационного шва (если у материала задана). */
  runTooLong?: { run: number; max: number };
}

const cache = new WeakMap<Variant, Map<Id, FloorLayoutInfo | null>>();

/** Раскладка покрытия пола (кэш по варианту; материалы проекта — в ключе не участвуют, сброс — при правке варианта). */
export function floorLayoutOf(v: Variant, p: Pick<Project, 'materials'>, id: Id): FloorLayoutInfo | null {
  let m = cache.get(v);
  if (!m) cache.set(v, (m = new Map()));
  const key = `${id}|${JSON.stringify(v.finishes.floors[id]?.materialId ? (getMaterial(p, v.finishes.floors[id].materialId!) ?? '') : '')}`;
  if (m.has(key)) return m.get(key)!;
  const f = v.finishes.floors[id];
  const mat = f ? getMaterial(p, f.materialId) : undefined;
  const polys = layoutArea(v, id);
  const spec = f && polys.length ? specOf(v, f, mat, polys) : null;
  let info: FloorLayoutInfo | null = null;
  if (f && mat && spec) {
    const result = layoutPolys(polys, spec);
    const n = result.full + result.cuts;
    const reserve = f.layout?.reserve ?? mat.waste ?? LAYOUT_PATTERNS.find((x) => x.id === spec.pattern)!.waste;
    const withReserve = Math.ceil(n * (1 + reserve / 100));
    const elementM2 = (spec.L * spec.W) / 1e6;
    const packs = mat.pack ? Math.ceil(mat.unit === 'm2' ? (withReserve * elementM2) / mat.pack - 1e-9 : withReserve / mat.pack - 1e-9) : undefined;
    const max = mat.maxRun;
    info = { finishId: id, spec, result, elementM2, reserve, withReserve, ...(packs !== undefined ? { packs } : {}), ...(max && result.run > max ? { runTooLong: { run: result.run, max } } : {}) };
  }
  m.set(key, info);
  return info;
}

/**
 * Подбор начальной точки с минимумом подрезки: перебор сдвигов сетки (шаг — доля элемента), сначала меньше узких подрезок,
 * потом меньше подрезок. Для единого полотна — по всем его участкам сразу.
 */
export function bestOrigin(v: Variant, p: Pick<Project, 'materials'>, id: Id, steps = 8): { origin: Point; narrow: number; cuts: number; before: { narrow: number; cuts: number } } | null {
  const f = v.finishes.floors[id];
  if (!f?.layout) return null;
  const master = layoutMaster(v, f);
  const auto = new Set(autoGroup(v, master.id).map((x) => x.id));
  const members = Object.values(v.finishes.floors).filter((x) => x.id === master.id || (master.layout?.canvasId && x.layout?.canvasId === master.layout.canvasId) || x.id === f.id || (auto.has(x.id) && !x.layout?.origin));
  const parts = members
    .map((x) => {
      const polys = floorPieces(v)
        .filter((pc) => pc.finishId === x.id)
        .flatMap((pc) => pc.polys);
      const spec = polys.length ? specOf(v, x, getMaterial(p, x.materialId), polys) : null;
      return spec ? { polys, spec } : null;
    })
    .filter((x): x is { polys: Point[][][]; spec: LayoutSpec } => !!x);
  if (!parts.length) return null;
  const score = (o: Point) =>
    parts.reduce(
      (acc, x) => {
        const r = layoutPolys(x.polys, { ...x.spec, origin: o });
        return { narrow: acc.narrow + r.narrow, cuts: acc.cuts + r.cuts };
      },
      { narrow: 0, cuts: 0 },
    );
  const s0 = parts[0].spec;
  const before = score(s0.origin);
  const a = ((s0.pattern === 'diagonal' ? s0.angle + 45 : s0.angle) * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const pu = s0.pattern === 'herringbone' ? 2 * (s0.W + s0.joint) : s0.L + s0.joint;
  const pv = s0.pattern === 'herringbone' || s0.pattern === 'modular' ? s0.L + s0.joint : s0.W + s0.joint;
  let best = { origin: s0.origin, ...before };
  for (let i = 0; i < steps; i++)
    for (let k = 0; k < Math.max(2, Math.round(steps / 2)); k++) {
      const du = (i / steps) * pu;
      const dv = (k / Math.max(2, Math.round(steps / 2))) * pv;
      const d = rot({ x: du, y: dv }, c, s);
      const o = { x: s0.origin.x + d.x, y: s0.origin.y + d.y };
      const r = score(o);
      if (r.narrow < best.narrow || (r.narrow === best.narrow && r.cuts < best.cuts)) best = { origin: o, ...r };
    }
  return { ...best, before };
}

/** Порядок полей раскладки по умолчанию: от материала (рисунок, шов). */
export function defaultLayout(m: FinishMaterial | undefined): FloorLayout {
  const ok = patternsFor(m).patterns;
  const pattern: LayoutPattern = m?.pattern && isSupported(m.pattern) && ok.includes(m.pattern) ? m.pattern : ok[0];
  return { pattern, angle: 0, ...(m?.joint !== undefined ? { joint: m.joint } : {}) };
}

/**
 * Раскладка при смене покрытия (12.12.2026): у каждого материала свой рисунок — прежний выбор запоминается в `picks`
 * под старым материалом; у нового — ранее выбранный для него или лучший (`defaultLayout`: рисунок материала, иначе первый подходящий).
 * Угол, начало, полотно, зазор и запас остаются; шов — по новому материалу.
 */
export function layoutForMaterial(lay: FloorLayout | undefined, fromId: Id | undefined, toId: Id, to: FinishMaterial | undefined): FloorLayout | undefined {
  if (!lay || fromId === toId) return lay;
  const picks = { ...(lay.picks ?? {}) };
  if (fromId) picks[fromId] = { pattern: lay.pattern, ...(lay.modular ? { modular: lay.modular } : {}), ...(lay.offset !== undefined ? { offset: lay.offset } : {}) };
  const ok = patternsFor(to).patterns;
  const was = picks[toId];
  const use = was && isSupported(was.pattern) && ok.includes(was.pattern) ? was : { pattern: defaultLayout(to).pattern };
  const { modular: _m, offset: _o, joint: _j, ...rest } = lay;
  void _m;
  void _o;
  void _j;
  return {
    ...rest,
    picks,
    pattern: use.pattern,
    ...(use.modular ? { modular: use.modular } : {}),
    ...(use.offset !== undefined ? { offset: use.offset } : {}),
    ...(to?.joint !== undefined ? { joint: to.joint } : {}),
  };
}

/** ⚠ по раскладке: полотно длиннее допустимого без компенсационного шва; узкие подрезки (замечание). */
export function layoutIssues(v: Variant, p: Pick<Project, 'materials'>): FinishIssue[] {
  const out: FinishIssue[] = [];
  for (const f of Object.values(v.finishes.floors)) {
    if (!f.layout) continue;
    const info = floorLayoutOf(v, p, f.id);
    const pc = floorPieces(v).find((x) => x.finishId === f.id);
    if (!info || !pc) continue;
    const at = pc.room.labelPoint;
    if (info.runTooLong)
      out.push({
        key: `run-${f.id}`,
        level: 'note',
        at,
        message: `«${pc.room.displayName}»: длина покрытия ${(info.runTooLong.run / 1000).toFixed(1).replace('.', ',')} м больше допустимой без компенсационного шва (${(info.runTooLong.max / 1000).toFixed(1).replace('.', ',')} м по данным материала) — нужен шов или порог.`,
      });
    if (info.result.narrow > 0)
      out.push({ key: `narrow-${f.id}`, level: 'note', at, message: `«${pc.room.displayName}»: узких подрезок ${info.result.narrow} — сдвиньте раскладку («Подобрать сдвиг» в свойствах пола).` });
  }
  return out;
}

const PLANKS = new Set(['laminate', 'parquetBoard', 'engineered', 'vinyl']);
const TILES = new Set(['ceramic', 'porcelain', 'stone']);

/**
 * Рисунки, подходящие покрытию (12.12.2026): доска / ламинат / кварцвинил — со смещением, прямая, по диагонали;
 * штучный паркет — ёлочка, палуба (со смещением), прямая, диагональ, плетёнка; плитка — прямая, вразбежку, по диагонали,
 * квадратная ещё шахматная и «квадрат + половинка», вытянутая (≥ 2:1) — ёлочка. Свой материал — всё.
 */
export function patternsFor(m: Pick<FinishMaterial, 'category' | 'length' | 'width'> | undefined): { patterns: SupportedPattern[]; modular: ModularKind[] } {
  const all = { patterns: LAYOUT_PATTERNS.map((p) => p.id), modular: ['squareHalf', 'basket'] as ModularKind[] };
  if (!m) return all;
  const L = Math.max(m.length ?? 0, m.width ?? 0);
  const W = Math.min(m.length ?? 0, m.width ?? 0) || 1;
  const square = L > 0 && Math.abs(L - W) / L < 0.02;
  if (m.category === 'parquet') return { patterns: ['herringbone', 'offset', 'straight', 'diagonal', 'modular'], modular: ['basket'] };
  if (PLANKS.has(m.category)) return { patterns: ['offset', 'straight', 'diagonal'], modular: [] };
  if (TILES.has(m.category)) {
    if (square) return { patterns: ['straight', 'offset', 'diagonal', 'checker', 'modular'], modular: ['squareHalf'] };
    return { patterns: L / W >= 2 ? ['straight', 'offset', 'diagonal', 'herringbone'] : ['straight', 'offset', 'diagonal'], modular: [] };
  }
  return all;
}

/** Название рисунка для покрытия: у плитки смещение — «вразбежку», у штучного паркета — «палуба». */
export function patternName(id: SupportedPattern, m: Pick<FinishMaterial, 'category'> | undefined): string {
  if (id === 'offset' && m && TILES.has(m.category)) return 'Вразбежку';
  if (id === 'offset' && m?.category === 'parquet') return 'Палуба (со смещением)';
  return LAYOUT_PATTERNS.find((p) => p.id === id)!.name;
}

export interface GridLayout {
  /** Покрытия, уложенные одной сеткой (одно полотно / одинаковая раскладка). */
  ids: Id[];
  spec: LayoutSpec;
  elements: LayoutElement[];
}

const gridCache = new WeakMap<Variant, Map<string, GridLayout[]>>();

/**
 * Раскладки для рисования (план, 3D; 14.12.2026): покрытия с одной и той же сеткой (единое полотно, тот же материал и рисунок) раскладываются
 * одним куском по объединённой площади — на границе комнат (в проёме) нет ложного шва и узких подрезок, остаются только настоящие швы.
 * Ряд у порога (row0) — своя раскладка. Счёт штук для сметы — по-прежнему у каждого покрытия (floorLayoutOf).
 */
export function gridLayouts(v: Variant, p: Pick<Project, 'materials'>): GridLayout[] {
  let m = gridCache.get(v);
  if (!m) gridCache.set(v, (m = new Map()));
  const ids = Object.values(v.finishes.floors).filter((f) => f.layout);
  const key = ids.map((f) => `${f.id}:${JSON.stringify(getMaterial(p, f.materialId) ?? '')}`).join('|');
  const hit = m.get(key);
  if (hit) return hit;
  const groups = new Map<string, { ids: Id[]; spec: LayoutSpec; polys: Point[][][] }>();
  for (const f of ids) {
    const info = floorLayoutOf(v, p, f.id);
    if (!info) continue;
    const k = info.spec.row0 ? `own:${f.id}` : `${f.materialId}|${JSON.stringify({ ...info.spec, row0: undefined })}`;
    const polys = layoutArea(v, f.id);
    const g = groups.get(k);
    if (g) {
      g.ids.push(f.id);
      g.polys.push(...polys);
    } else groups.set(k, { ids: [f.id], spec: info.spec, polys: [...polys] });
  }
  const out: GridLayout[] = [];
  for (const g of groups.values()) {
    if (g.ids.length === 1) {
      out.push({ ids: g.ids, spec: g.spec, elements: floorLayoutOf(v, p, g.ids[0])!.result.elements });
      continue;
    }
    const mp = g.polys.map((poly) => [polyOf(poly[0], poly.slice(1))] as MultiPolygon);
    const u = polygonClipping.union(mp[0], ...mp.slice(1));
    out.push({ ids: g.ids, spec: g.spec, elements: layoutPolys(u.map((poly) => poly.map(toPts)), g.spec).elements });
  }
  m.set(key, out);
  return out;
}

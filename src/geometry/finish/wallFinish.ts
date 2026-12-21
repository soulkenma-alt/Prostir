// Отделка стен (п. 53): область на стороне стены → многоугольники на развёртке (x — вдоль оси стены от её начала, y — от пола),
// за вычетом проёмов (дверей, окон, проходов, сквозных отверстий и ниш с этой стороны) и областей, лежащих выше по order.
// Тот же расчёт — для панели, развёртки, сметы. Без React/Konva; кэш по варианту.
import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import type { FinishCategory, FinishMaterial, WallFinish, WallRegion } from '../../model/finish';
import { getMaterial } from '../../model/finishCatalog';
import type { Id, Point, Project, Variant } from '../../model/types';
import { getDerived } from '../derived';
import type { ElevWall } from '../elevation';
import { layoutPolys } from './floorLayout';
import { wallLayoutOf } from './wallLayout';
import { openingGeom, wallPoint } from '../walls/openings';
import { openingOutline } from '../walls/openingProfile';
import { cross, dot, normalize, sub } from '../vec';

/** Сторона стены на развёртке: участок оси, занятый гранью, и высота. */
export interface SideFrame {
  wallId: Id;
  side: 'min' | 'max';
  from: number;
  to: number;
  height: number;
  /** Начало и направление оси стены в плане. */
  a: Point;
  axis: Point;
}

export function sideFrame(v: Variant, wallId: Id, side: 'min' | 'max'): SideFrame | null {
  const g = getDerived(v).geom.walls.get(wallId);
  if (!g || g.length < 1) return null;
  const axis = normalize(sub(g.b, g.a));
  const face = side === 'min' ? g.minFace : g.maxFace;
  const t0 = dot(sub(face[0], g.a), axis);
  const t1 = dot(sub(face[1], g.a), axis);
  return { wallId, side, from: Math.min(t0, t1), to: Math.max(t0, t1), height: g.wall.height, a: g.a, axis };
}

const ring = (pts: Point[]): [number, number][] => [...pts, pts[0]].map((p) => [p.x, p.y] as [number, number]);
const rect = (x0: number, x1: number, y0: number, y1: number): Point[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

/** Сторона стены, к которой ближе точка (по нормали к оси), и её грань. */
export function wallSideAt(v: Variant, wallId: Id, p: Point): { side: 'min' | 'max'; face: [Point, Point] } | null {
  const g = getDerived(v).geom.walls.get(wallId);
  if (!g || g.length < 1) return null;
  // ближайшая грань (опорная линия часто совпадает с одной из граней — по ней сторону не определить)
  const u = normalize(sub(g.b, g.a));
  const off = (f: [Point, Point]) => Math.abs(cross(u, sub(p, f[0])));
  const side = off(g.maxFace as [Point, Point]) < off(g.minFace as [Point, Point]) ? 'max' : 'min';
  return { side, face: (side === 'max' ? g.maxFace : g.minFace) as [Point, Point] };
}

/** Область отделки → контур в осях стены (без обрезки по стороне). */
export function regionPoly(r: WallRegion, f: SideFrame): Point[] {
  switch (r.kind) {
    case 'full':
      return rect(f.from, f.to, 0, f.height);
    case 'band':
      return rect(f.from, f.to, Math.min(r.from, r.to), Math.max(r.from, r.to));
    case 'column':
      return rect(Math.min(r.from, r.to), Math.max(r.from, r.to), 0, f.height);
    case 'rect':
      return rect(Math.min(r.x0, r.x1), Math.max(r.x0, r.x1), Math.min(r.y0, r.y1), Math.max(r.y0, r.y1));
    case 'poly':
      return r.points;
  }
}

/** Проёмы, вырезающие эту сторону: свои и совпавшей стены соседа; ниша — только с той стороны, куда открыта. */
export function sideHoles(v: Variant, f: SideFrame): Point[][] {
  const { geom } = getDerived(v);
  const g = geom.walls.get(f.wallId);
  if (!g) return [];
  const face = f.side === 'min' ? g.minFace : g.maxFace;
  const out: Point[][] = [];
  for (const o of Object.values(v.openings)) {
    const og = openingGeom(geom, o);
    if (!og || Math.abs(cross(og.dir, f.axis)) > 0.01) continue;
    // вырез проёма касается этой грани
    const nFace = { x: -f.axis.y, y: f.axis.x };
    const ds = og.cut.map((p) => dot(sub(p, face[0]), nFace));
    if (Math.min(...ds) > 2 || Math.max(...ds) < -2) continue;
    if (o.kind === 'hole' && o.cut?.kind === 'recess') {
      // ниша открыта в сторону rc.side стены проёма; эта сторона смотрит наружу от стены — сравниваем нормали
      const into = o.cut.side === 'max' ? og.n : { x: -og.n.x, y: -og.n.y };
      const thisOut = f.side === 'max' ? { x: -f.axis.y, y: f.axis.x } : { x: f.axis.y, y: -f.axis.x };
      if (dot(into, thisOut) <= 0) continue;
    }
    const mid = (og.oMin + og.oMax) / 2;
    const pts = openingOutline(o).map((p) => ({ x: dot(sub(wallPoint(og, og.s0 + p.x, mid), f.a), f.axis), y: p.y }));
    out.push(pts);
  }
  return out;
}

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

export const mpToPolys = (mp: MultiPolygon): Point[][][] => mp.map((poly) => poly.map((r) => r.slice(0, -1).map(([x, y]) => ({ x, y }))));

/** Видимая часть отделки стены. */
export interface WallPiece {
  finishId: Id;
  frame: SideFrame;
  /** Многоугольники в осях стены (кольца без повтора первой точки; первое — внешнее). */
  polys: Point[][][];
  /** Чистая площадь (за вычетом проёмов и перекрытий), мм². */
  area: number;
  /** Площадь области без вычета проёмов (для обоев и сметы «по стене»), мм². */
  gross: number;
}

const cache = new WeakMap<Variant, Map<Id, WallPiece>>();

/** Все видимые части отделки стен варианта. */
export function wallPieces(v: Variant): Map<Id, WallPiece> {
  const hit = cache.get(v);
  if (hit) return hit;
  const out = new Map<Id, WallPiece>();
  const bySide = new Map<string, WallFinish[]>();
  for (const w of Object.values(v.finishes.walls)) {
    const k = `${w.wallId}:${w.side}`;
    bySide.set(k, [...(bySide.get(k) ?? []), w]);
  }
  for (const list of bySide.values()) {
    const f = sideFrame(v, list[0].wallId, list[0].side);
    if (!f) continue;
    const side: Polygon = [ring(rect(f.from, f.to, 0, f.height))];
    const holes = sideHoles(v, f).map((h) => [ring(h)] as Polygon);
    // сверху вниз по order: каждая область закрывает то, что ниже
    const sorted = [...list].sort((a, b) => b.order - a.order);
    let covered: MultiPolygon = [];
    for (const w of sorted) {
      const pts = regionPoly(w.region, f);
      if (pts.length < 3) continue;
      let mp: MultiPolygon = polygonClipping.intersection([ring(pts)] as Polygon, side);
      const gross = mpArea(mp);
      if (covered.length) mp = polygonClipping.difference(mp, covered);
      if (holes.length) mp = polygonClipping.difference(mp, ...holes);
      covered = covered.length ? polygonClipping.union(covered, [ring(pts)] as Polygon) : [[ring(pts)]];
      out.set(w.id, { finishId: w.id, frame: f, polys: mpToPolys(mp), area: mpArea(mp), gross });
    }
  }
  cache.set(v, out);
  return out;
}

/** Чистая площадь стороны стены (вся грань минус проёмы), мм². */
export function sideNetArea(v: Variant, wallId: Id, side: 'min' | 'max'): number {
  const f = sideFrame(v, wallId, side);
  if (!f) return 0;
  const base: Polygon = [ring(rect(f.from, f.to, 0, f.height))];
  const holes = sideHoles(v, f).map((h) => [ring(h)] as Polygon);
  return mpArea(holes.length ? polygonClipping.difference(base, ...holes) : [base]);
}

// ───────────── Расход ─────────────

const PAINTS: FinishCategory[] = ['paint', 'ceilingPaint'];
const TILES: FinishCategory[] = ['ceramic', 'porcelain', 'stone'];
const ROLLS: FinishCategory[] = ['wallpaper'];
const PIECES: FinishCategory[] = ['wallPanels', 'slats', 'drywall'];

export const coatsOf = (m: FinishMaterial | undefined, coats?: number): number => coats ?? (m && PAINTS.includes(m.category) ? 2 : 1);

/** Сколько нужно материала на участок. qty — в единицах материала (м², шт., рулоны, л/кг по расходу). */
export interface Quantity {
  area: number;
  qty: number;
  unit: FinishMaterial['unit'];
  /** Пояснение расчёта: «12 полос по 2,75 м, 4 полосы из рулона». */
  note: string;
  /** Расход по норме (краска — л, штукатурка — кг) при счёте в м². */
  usage?: { qty: number; unit: 'l' | 'kg' };
  /** Плитка/панели: целых и подрезок. */
  full?: number;
  cuts?: number;
  /** Обои: длины кусков раскроя, мм (смета раскладывает куски нескольких стен по общим рулонам). */
  pieces?: number[];
  strips?: number;
}

/** Запас на подрезку куска обоев (сверху и снизу вместе), мм. */
export const WALLPAPER_TRIM = 50;

/**
 * Раскрой обоев по раппорту: полосы шириной рулона от левого края области; в каждой полосе — куски по высоте того, что надо оклеить
 * (над дверью, под и над окном — отдельные короткие куски). Длина куска: высота + подрезка, при рисунке — до целого раппорта;
 * стыковка со смещением — у каждой второй полосы ещё полраппорта. Свободная стыковка — без раппорта.
 */
export function wallpaperCut(m: Pick<FinishMaterial, 'width' | 'repeat' | 'match'>, polys: Point[][][]): { pieces: number[]; strips: number } {
  const W = m.width ?? 0;
  const R = m.match === 'free' ? 0 : Math.max(0, m.repeat ?? 0);
  const pieces: number[] = [];
  let strips = 0;
  if (W < 1) return { pieces, strips };
  for (const poly of polys) {
    const xs = poly[0].map((q) => q.x);
    const ys = poly.flat().map((q) => q.y);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const yLo = Math.min(...ys) - 1;
    const yHi = Math.max(...ys) + 1;
    const shape: Polygon = poly.map(ring);
    for (let x = x0, k = 0; x < x1 - 1; x += W, k++) {
      let parts: MultiPolygon = [];
      try {
        parts = polygonClipping.intersection(shape, [ring(rect(x, Math.min(x + W, x1), yLo, yHi))]);
      } catch {
        parts = [];
      }
      // куски полосы: связные участки по высоте (под окном и над ним — разные)
      const spans = parts
        .map((pg) => pg[0].map(([, y]) => y))
        .map((yy) => [Math.min(...yy), Math.max(...yy)] as [number, number])
        .filter(([a, b]) => b - a > 5)
        .sort((a, b) => a[0] - b[0]);
      if (!spans.length) continue;
      strips++;
      for (const [a, b] of spans) {
        const need = b - a + WALLPAPER_TRIM;
        const len = R > 0 ? Math.ceil(need / R - 1e-9) * R + (m.match === 'offset' && k % 2 === 1 ? R / 2 : 0) : need;
        pieces.push(Math.round(len));
      }
    }
  }
  return { pieces, strips };
}

/** Сколько рулонов на куски: самые длинные первыми, каждый — в первый рулон, где хватает остатка. */
export function packRolls(pieces: number[], rollLength: number): number {
  const left: number[] = [];
  for (const p of [...pieces].sort((a, b) => b - a)) {
    if (p > rollLength) {
      // кусок длиннее рулона — стыковать нельзя, но счёт по длине (рулонов на кусок)
      left.push(...Array.from({ length: Math.ceil(p / rollLength) - 1 }, () => 0), rollLength * Math.ceil(p / rollLength) - p);
      continue;
    }
    const i = left.findIndex((l) => l >= p);
    if (i >= 0) left[i] -= p;
    else left.push(rollLength - p);
  }
  return left.length;
}

/** Пояснение раскроя обоев. */
export function wallpaperNote(pieces: number[], strips: number, rolls: number, rollLength: number, repeat: number): string {
  const full = Math.max(0, ...pieces);
  const short = pieces.filter((p) => p < full - 1).length;
  const waste = rolls > 0 ? Math.max(0, 1 - pieces.reduce((s, p) => s + p, 0) / (rolls * rollLength)) : 0;
  return `${strips} полос${short ? `, кусков ${pieces.length} (коротких ${short})` : ''} по ${n1(full / 1000)} м${repeat ? `, раппорт ${repeat} мм` : ''}; рулонов ${rolls}, обрезки ≈ ${Math.round(waste * 100)}%`;
}

const m2 = (a: number) => a / 1e6;
const n1 = (x: number) => (Math.round(x * 100) / 100).toString().replace('.', ',');

/**
 * Расход материала на многоугольники (в осях стены или в плане). Запас (waste) учитывается здесь.
 * Обои — полосами по ширине рулона на высоту области (+ раппорт и 50 мм на подрезку); плитка — по раскладке;
 * панели — по площади элемента; краска и штукатурка — м² (и литры / кг по расходу × слои); прочее — м² с запасом.
 */
export function quantityFor(m: FinishMaterial | undefined, polys: Point[][][], area: number, coats?: number): Quantity {
  const waste = 1 + (m?.waste ?? 0) / 100;
  if (!m) return { area, qty: m2(area), unit: 'm2', note: 'материал не выбран' };
  const pts = polys.flat(2);
  if (ROLLS.includes(m.category) && m.width && m.length && pts.length) {
    const { pieces, strips } = wallpaperCut(m, polys);
    const bins = packRolls(pieces, m.length);
    const rolls = Math.ceil(bins * waste - 1e-9);
    return { area, qty: rolls, unit: 'roll', note: wallpaperNote(pieces, strips, bins, m.length, m.match === 'free' ? 0 : (m.repeat ?? 0)), pieces, strips };
  }
  if (TILES.includes(m.category) && m.length && m.width && pts.length) {
    const L = Math.max(m.length, m.width);
    const W = Math.min(m.length, m.width);
    const x0 = Math.min(...pts.map((p) => p.x));
    const y0 = Math.min(...pts.map((p) => p.y));
    const r = layoutPolys(polys, { L, W, joint: m.joint ?? 0, pattern: 'straight', angle: 0, origin: { x: x0, y: y0 }, offset: 0 });
    const n = r.full + r.cuts;
    const withReserve = Math.ceil(n * waste - 1e-9);
    const el = m2((m.length * m.width) as number);
    if (m.unit === 'pcs') return { area, qty: withReserve, unit: 'pcs', note: `целых ${r.full}, подрезок ${r.cuts}`, full: r.full, cuts: r.cuts };
    return { area, qty: Math.round(withReserve * el * 100) / 100, unit: m.unit, note: `${withReserve} шт.: целых ${r.full}, подрезок ${r.cuts}`, full: r.full, cuts: r.cuts };
  }
  if (PIECES.includes(m.category) && m.length && m.width) {
    const n = Math.ceil((area / (m.length * m.width)) * waste - 1e-9);
    if (m.unit === 'pcs') return { area, qty: n, unit: 'pcs', note: `${n} шт. ${m.length}×${m.width}` };
    return { area, qty: Math.round(m2(area) * waste * 100) / 100, unit: m.unit, note: `≈ ${n} шт.` };
  }
  const k = coatsOf(m, coats);
  if ((m.unit === 'l' || m.unit === 'kg') && m.usage) {
    const q = m2(area) * m.usage * k * waste;
    return { area, qty: Math.round(q * 100) / 100, unit: m.unit, note: `${n1(m.usage)} ${m.unit === 'l' ? 'л' : 'кг'}/м² × ${k} сл.` };
  }
  const usage = m.usage ? { qty: Math.round(m2(area) * m.usage * k * waste * 100) / 100, unit: m.category === 'decorPlaster' ? ('kg' as const) : ('l' as const) } : undefined;
  const note = usage ? `≈ ${n1(usage.qty)} ${usage.unit === 'kg' ? 'кг' : 'л'} (${n1(m.usage!)}/м² × ${k} сл.)` : '';
  return { area, qty: Math.round(m2(area) * waste * 100) / 100, unit: m.unit === 'roll' || m.unit === 'pcs' ? 'm2' : m.unit, note, ...(usage ? { usage } : {}) };
}

/** Расход для отделки стены по id. */
export function wallQuantity(v: Variant, p: Pick<Project, 'materials'>, id: Id): Quantity | null {
  const w = v.finishes.walls[id];
  const pc = wallPieces(v).get(id);
  if (!w || !pc) return null;
  const m = getMaterial(p, w.materialId);
  // плитка — по своей раскладке (geometry/wallLayout.ts): привязки, рисунок, откосы
  const lay = wallLayoutOf(v, p, id);
  if (m && lay) {
    const n = lay.withReserve;
    const rv = lay.revealCount ? `, откосы ${lay.revealCount}` : '';
    const note = `${n} шт. с запасом ${lay.reserve}%: целых ${lay.full}, подрезок ${lay.cuts}${lay.narrow ? ` (узких ${lay.narrow})` : ''}${rv}`;
    if (m.unit === 'pcs') return { area: pc.area, qty: n, unit: 'pcs', note, full: lay.full, cuts: lay.cuts };
    return { area: pc.area, qty: Math.round(((n * m.length! * m.width!) / 1e6) * 100) / 100, unit: m.unit, note, full: lay.full, cuts: lay.cuts };
  }
  return quantityFor(m, pc.polys, pc.area, w.coats);
}

/** Отделка стен на развёртке: многоугольники в координатах развёртки (x — общая ось, y — высота). */
export function elevationFinish(v: Variant, w: ElevWall): { id: Id; polys: Point[][][] }[] {
  const s = w.surface;
  if (!s.wallId) return [];
  const pcs = [...wallPieces(v).values()].filter((pc) => pc.frame.wallId === s.wallId && pc.frame.side === s.side);
  if (!pcs.length) return [];
  const toX = (f: SideFrame, t: number) => w.x0 + dot(sub({ x: f.a.x + f.axis.x * t, y: f.a.y + f.axis.y * t }, w.a), w.u);
  // только та часть стороны, что видна из этого помещения (участок from..to)
  return pcs
    .map((pc) => {
      const clipBox: Polygon = [ring(rect(s.from, s.to, -1, pc.frame.height + 1))];
      const mp = polygonClipping.intersection(pc.polys.map((poly) => poly.map(ring)) as MultiPolygon, clipBox);
      return { id: pc.finishId, polys: mpToPolys(mp).map((poly) => poly.map((r) => r.map((p) => ({ x: toX(pc.frame, p.x), y: p.y })))) };
    })
    .filter((x) => x.polys.length);
}

/** Подпись области. */
export function regionName(r: WallRegion): string {
  switch (r.kind) {
    case 'full':
      return 'вся сторона';
    case 'band':
      return `полоса ${Math.round(Math.min(r.from, r.to))}–${Math.round(Math.max(r.from, r.to))} мм от пола`;
    case 'column':
      return `участок ${Math.round(Math.abs(r.to - r.from))} мм по длине`;
    case 'rect':
      return `прямоугольник ${Math.round(Math.abs(r.x1 - r.x0))}×${Math.round(Math.abs(r.y1 - r.y0))}`;
    case 'poly':
      return 'свой контур';
  }
}

/**
 * Многоугольник с отверстиями (оси стены: x вдоль, y — высота) → прямоугольные полосы по высоте для 3D (призмы только вертикальные).
 * Прямоугольные области и проёмы — точно; наклонные края (арки, произвольный контур) — ступеньками не крупнее step.
 */
export function wallBands(rings: Point[][], step = 40): { x0: number; x1: number; y0: number; y1: number }[] {
  const edges = rings.flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length]] as const));
  const ys = [...new Set(rings.flat().map((p) => Math.round(p.y * 100) / 100))].sort((a, b) => a - b);
  const out: { x0: number; x1: number; y0: number; y1: number }[] = [];
  for (let i = 0; i + 1 < ys.length; i++) {
    const lo = ys[i];
    const hi = ys[i + 1];
    if (hi - lo < 0.5) continue;
    // наклонный край в полосе — дробим её
    const sloped = edges.some(([a, b]) => Math.abs(a.x - b.x) > 0.5 && Math.abs(a.y - b.y) > 0.5 && Math.min(a.y, b.y) < hi - 0.01 && Math.max(a.y, b.y) > lo + 0.01);
    const n = sloped ? Math.max(1, Math.ceil((hi - lo) / step)) : 1;
    for (let k = 0; k < n; k++) {
      const y0 = lo + ((hi - lo) * k) / n;
      const y1 = lo + ((hi - lo) * (k + 1)) / n;
      const ym = (y0 + y1) / 2;
      const xs: number[] = [];
      for (const [a, b] of edges) if ((a.y <= ym && b.y > ym) || (b.y <= ym && a.y > ym)) xs.push(a.x + ((ym - a.y) / (b.y - a.y)) * (b.x - a.x));
      xs.sort((p, q) => p - q);
      for (let j = 0; j + 1 < xs.length; j += 2) if (xs[j + 1] - xs[j] > 0.5) out.push({ x0: xs[j], x1: xs[j + 1], y0, y1 });
    }
  }
  return out;
}

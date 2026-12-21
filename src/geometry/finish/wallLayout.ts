// Раскладка плитки на стенах (14.12.2026, решения пользователя): развёртка и 3D, подрезки и узкие куски, расход.
// По горизонтали — сетка по периметру комнаты (непрерывно через углы): от выбранного угла (подрезка — в нём), по центру стены,
// по оси окна / ниши; или по швам плитки пола (каждая стена — к своим швам пола); или своё начало. По высоте — целая от низа области
// (от пола), целая сверху, по центру или шов на заданной высоте. У фартука и полос — своя раскладка (низ области). Откосы окон и ниш —
// тоже плиткой (по желанию). Без React и Konva.
import type { FinishMaterial, WallFinish, WallLayout } from '../../model/finish';
import { getMaterial } from '../../model/finishCatalog';
import type { Id, Point, Project, Variant } from '../../model/types';
import { getDerived, type NamedRoom } from '../derived';
import { floorLayoutOf, layoutPolys, type LayoutElement, type LayoutSpec, type SupportedPattern } from './floorLayout';
import { floorPieces } from './floorFinish';
import { seamsAcross } from './floorSeams';
import { openingGeom, wallPoint } from '../walls/openings';
import { openingOutline } from '../walls/openingProfile';
import { openingTrim, revealDepthAt } from '../walls/openingTrim';
import { pointInPolygon } from '../polygon';
import { regionPoly, sideFrame, wallPieces, type SideFrame } from './wallFinish';
import { cross, dot, normalize, sub } from '../vec';
import { hasBalconyDoor } from '../../model/windowLayout';

export const WALL_TILES = ['ceramic', 'porcelain', 'stone'];
export const isWallTile = (m: FinishMaterial | undefined): m is FinishMaterial => !!m && WALL_TILES.includes(m.category) && !!m.length && !!m.width;

export type WallHMode = NonNullable<WallLayout['hMode']>;
export type WallVMode = NonNullable<WallLayout['vMode']>;

export const H_MODE_NAMES: Record<WallHMode, string> = {
  corner: 'От угла',
  center: 'По центру стены',
  opening: 'По оси окна / ниши',
  floor: 'По швам пола',
  own: 'Своё начало',
};
export const H_MODE_HINTS: Record<WallHMode, string> = {
  corner: 'Целая плитка от угла, по кругу через все углы; подрезка — в этом же углу (за дверью её меньше видно).',
  center: 'Ось стены — по шву или по середине плитки (что даёт края крупнее); по краям одинаковые подрезки.',
  opening: 'Ось окна или ниши — по шву или по середине плитки; вокруг проёма симметрично.',
  floor: 'Вертикальные швы стен продолжают швы плитки пола этой комнаты.',
  own: 'Первый шов — на заданном расстоянии от левого края стороны.',
};
export const V_MODE_NAMES: Record<WallVMode, string> = {
  bottom: 'Целая снизу',
  top: 'Целая сверху',
  center: 'По центру высоты',
  at: 'Шов на высоте…',
};

/** Сторона стены как часть контура комнаты: перевод x стороны ↔ s по периметру. */
export interface SideRoom {
  room: NamedRoom;
  ring: Point[];
  /** Длина по контуру до начала каждой стороны контура. */
  cum: number[];
  total: number;
  k: number;
  sAt: (x: number) => number;
  xAt: (s: number) => number;
}

/** Комната, в которую смотрит сторона стены, и сторона её контура на той же прямой. */
export function sideRoom(v: Variant, f: SideFrame): SideRoom | null {
  const g = getDerived(v).geom.walls.get(f.wallId);
  if (!g) return null;
  const face = f.side === 'min' ? g.minFace : g.maxFace;
  const out = f.side === 'max' ? { x: -f.axis.y, y: f.axis.x } : { x: f.axis.y, y: -f.axis.x };
  const fa = face[0];
  const fb = face[1];
  const mid = { x: (fa.x + fb.x) / 2 + out.x * 20, y: (fa.y + fb.y) / 2 + out.y * 20 };
  let best: { r: NamedRoom; k: number; ov: number } | null = null;
  for (const r of getDerived(v).rooms) {
    const ring = r.contour;
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k];
      const b = ring[(k + 1) % ring.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1) continue;
      const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
      if (Math.abs(cross(d, f.axis)) > 0.01 || Math.abs(cross(d, sub(fa, a))) > 3) continue;
      const t0 = dot(sub(fa, a), d);
      const t1 = dot(sub(fb, a), d);
      const ov = Math.min(len, Math.max(t0, t1)) - Math.max(0, Math.min(t0, t1));
      if (ov > 10 && (!best || ov > best.ov) && (pointInPolygon(mid, ring) || ov > (best?.ov ?? 0))) best = { r, k, ov };
    }
  }
  if (!best) return null;
  const ring = best.r.contour;
  const cum: number[] = [0];
  for (let i = 0; i < ring.length; i++) cum.push(cum[i] + Math.hypot(ring[(i + 1) % ring.length].x - ring[i].x, ring[(i + 1) % ring.length].y - ring[i].y));
  const total = cum[ring.length];
  const a = ring[best.k];
  const d = normalize(sub(ring[(best.k + 1) % ring.length], a));
  const k = best.k;
  const sg = dot(d, f.axis) >= 0 ? 1 : -1;
  const x0 = dot(sub(a, f.a), f.axis);
  return { room: best.r, ring, cum, total, k, sAt: (x) => cum[k] + (x - x0) * sg, xAt: (s) => x0 + (s - cum[k]) * sg };
}

/** Угол комнаты по умолчанию для подрезки: ближний к двери комнаты (подрезка за дверью); нет двери — первый. */
export function quietCorner(v: Variant, room: NamedRoom): Point {
  const { geom } = getDerived(v);
  let best: { p: Point; d: number } | null = null;
  for (const o of Object.values(v.openings)) {
    if (o.kind !== 'door') continue;
    const og = openingGeom(geom, o);
    if (!og) continue;
    const c = wallPoint(og, (og.s0 + og.s1) / 2, (og.oMin + og.oMax) / 2);
    for (const p of room.contour) {
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      if (d < 1500 + (og.s1 - og.s0) && (!best || d < best.d)) best = { p, d };
    }
  }
  return best?.p ?? room.contour[0];
}

/** Проём на стороне: прямоугольник в осях стороны и глубина откоса. */
interface SideOpening {
  id: Id;
  name: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  depth: number;
  /** Нижний откос (ниша) — у окна подоконник. */
  bottom: boolean;
}

function sideOpenings(v: Variant, f: SideFrame): SideOpening[] {
  const { geom } = getDerived(v);
  const g = geom.walls.get(f.wallId);
  if (!g) return [];
  const face = f.side === 'min' ? g.minFace : g.maxFace;
  const thisOut = f.side === 'max' ? { x: -f.axis.y, y: f.axis.x } : { x: f.axis.y, y: -f.axis.x };
  const out: SideOpening[] = [];
  for (const o of Object.values(v.openings)) {
    if (o.kind === 'door') continue;
    const og = openingGeom(geom, o);
    if (!og || Math.abs(cross(og.dir, f.axis)) > 0.01) continue;
    const nFace = { x: -f.axis.y, y: f.axis.x };
    const ds = og.cut.map((p) => dot(sub(p, face[0]), nFace));
    if (Math.min(...ds) > 2 || Math.max(...ds) < -2) continue;
    const wallT = og.oMax - og.oMin;
    let depth = wallT;
    if (o.kind === 'hole' && o.cut?.kind === 'recess') {
      const into = o.cut.side === 'max' ? og.n : { x: -og.n.x, y: -og.n.y };
      if (dot(into, thisOut) <= 0) continue;
      depth = o.cut.depth;
    } else if (o.kind === 'window') depth = revealDepthAt(og, dot(og.n, thisOut) > 0 ? 'min' : 'max', openingTrim(o, wallT).revealDepth);
    const mid = (og.oMin + og.oMax) / 2;
    const pts = openingOutline(o).map((p) => ({ x: dot(sub(wallPoint(og, og.s0 + p.x, mid), f.a), f.axis), y: p.y }));
    out.push({
      id: o.id,
      name: o.kind === 'window' ? (hasBalconyDoor(o) ? 'балконная дверь' : 'окно') : o.cut?.kind === 'recess' ? 'ниша' : 'проём',
      x0: Math.min(...pts.map((p) => p.x)),
      x1: Math.max(...pts.map((p) => p.x)),
      y0: Math.min(...pts.map((p) => p.y)),
      y1: Math.max(...pts.map((p) => p.y)),
      depth: Math.max(0, depth),
      bottom: o.kind === 'hole' && Math.min(...pts.map((p) => p.y)) > 1,
    });
  }
  return out;
}

/** Окна и ниши на стороне (для «По оси окна»). */
export function sideOpeningList(v: Variant, wallId: Id, side: 'min' | 'max'): { id: Id; name: string }[] {
  const f = sideFrame(v, wallId, side);
  return f ? sideOpenings(v, f).map((o) => ({ id: o.id, name: o.name })) : [];
}

export interface RevealLayout {
  openingId: Id;
  at: 'left' | 'right' | 'top' | 'bottom';
  /** Положение в осях стороны: бок — x, верх / низ — y; размер — x0…x1 (верх/низ) или y0…y1 (бок), глубина depth. */
  x: number;
  y: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  depth: number;
  /** Элементы в осях откоса: бок — (глубина, высота), верх / низ — (x стороны, глубина). */
  elements: LayoutElement[];
}

export interface WallLayoutInfo {
  finishId: Id;
  /** Элементы в осях стороны (x, y). */
  elements: LayoutElement[];
  full: number;
  cuts: number;
  narrow: number;
  reveals: RevealLayout[];
  revealCount: number;
  withReserve: number;
  reserve: number;
  /** Привязка по горизонтали, как получилась (по комнате или по стене). */
  hMode: WallHMode;
  room?: NamedRoom;
  /** Угол подрезки (режим «от угла»). */
  corner?: Point;
  /** Плитка пола не найдена / не параллельна (режим «по швам пола»). */
  floorMissing?: boolean;
}

const mod = (x: number, p: number) => ((x % p) + p) % p;

/** Где режется крайний кусок у краёв [p0, p1] при шве в Hs (период P): меньший из двух кусков. */
const edgeCut = (Hs: number, P: number, p0: number, p1: number) => Math.min(mod(Hs - p0, P) || P, mod(p1 - Hs, P) || P);

const cache = new WeakMap<Variant, Map<string, WallLayoutInfo | null>>();

/** Раскладка плитки на отделке стены (только плитка с размерами; не плитка — null). */
export function wallLayoutOf(v: Variant, p: Pick<Project, 'materials'>, id: Id): WallLayoutInfo | null {
  const w = v.finishes.walls[id];
  const m = w && getMaterial(p, w.materialId);
  if (!w || !isWallTile(m)) return null;
  let c = cache.get(v);
  if (!c) cache.set(v, (c = new Map()));
  const key = `${id}|${m.id}|${m.length}|${m.width}|${m.joint}|${m.waste}`;
  if (c.has(key)) return c.get(key)!;
  const info = compute(v, p, w, m);
  c.set(key, info);
  return info;
}

function compute(v: Variant, p: Pick<Project, 'materials'>, w: WallFinish, m: FinishMaterial): WallLayoutInfo | null {
  const pc = wallPieces(v).get(w.id);
  const f = pc?.frame;
  if (!pc || !f) return null;
  const lay: WallLayout = w.layout ?? { pattern: 'straight' };
  const L = Math.max(m.length!, m.width!);
  const W = Math.min(m.length!, m.width!);
  const j = lay.joint ?? m.joint ?? 2;
  const pattern = (['straight', 'offset', 'herringbone', 'diagonal'].includes(lay.pattern) ? lay.pattern : 'straight') as SupportedPattern;
  const rowsUp = !!lay.vertical && (pattern === 'straight' || pattern === 'offset');
  const angle = rowsUp ? 90 : 0;
  const eh = rowsUp ? W : L;
  const ey = rowsUp ? L : W;
  const P = eh + j;
  const PY = ey + j;
  const offset = lay.offset ?? (pattern === 'offset' ? 0.5 : 0);
  // область по высоте
  const reg = regionPoly(w.region, f);
  const bottom = Math.max(0, Math.min(...reg.map((q) => q.y)));
  const top = Math.min(f.height, Math.max(...reg.map((q) => q.y)));
  const holes = sideOpenings(v, f);
  // ── по горизонтали: координата h — s по периметру комнаты (непрерывно через углы) или x стороны
  const sr = sideRoom(v, f);
  let hMode: WallHMode = lay.hMode ?? 'corner';
  let toH = (x: number) => x;
  let toX = (h: number) => h;
  let Hs = f.from - j / 2;
  let corner: Point | undefined;
  let floorMissing = false;
  const wrapAt = (S0: number) => {
    // h = s от вершины S0 (разрыв сетки — только в этой вершине)
    const base = mod(sr!.cum[sr!.k] - S0, sr!.total);
    const sx = sr!.sAt;
    toH = (x) => base + (sx(x) - sr!.cum[sr!.k]);
    toX = (h) => sr!.xAt(h - base + sr!.cum[sr!.k]);
  };
  const vertexS = (pt: Point) => {
    let bi = 0;
    for (let i = 1; i < sr!.ring.length; i++) if (Math.hypot(sr!.ring[i].x - pt.x, sr!.ring[i].y - pt.y) < Math.hypot(sr!.ring[bi].x - pt.x, sr!.ring[bi].y - pt.y)) bi = i;
    return { i: bi, s: sr!.cum[bi] };
  };
  /** s по периметру для точки на контуре комнаты (проекция на ближайшую сторону). */
  const pointS = (pt: Point) => {
    let best = { s: 0, d: Infinity };
    for (let i = 0; i < sr!.ring.length; i++) {
      const a = sr!.ring[i];
      const b = sr!.ring[(i + 1) % sr!.ring.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const t = Math.max(0, Math.min(len, ((pt.x - a.x) * (b.x - a.x) + (pt.y - a.y) * (b.y - a.y)) / len));
      const q = { x: a.x + ((b.x - a.x) * t) / len, y: a.y + ((b.y - a.y) * t) / len };
      const d = Math.hypot(pt.x - q.x, pt.y - q.y);
      if (d < best.d) best = { s: sr!.cum[i] + t, d };
    }
    return best;
  };
  /** Ось (центр стены / окна) по периметру: разрыв — в вершине напротив; шов или середина плитки — что даёт края крупнее. */
  const axisAt = (sc: number, p0: number, p1: number) => {
    const opp = mod(sc + sr!.total / 2, sr!.total);
    let bi = 0;
    for (let i = 1; i < sr!.ring.length; i++) if (Math.abs(mod(sr!.cum[i] - opp + sr!.total / 2, sr!.total) - sr!.total / 2) < Math.abs(mod(sr!.cum[bi] - opp + sr!.total / 2, sr!.total) - sr!.total / 2)) bi = i;
    const S0 = sr!.cum[bi];
    wrapAt(S0);
    const h = mod(sc - S0, sr!.total);
    const q0 = h + (p0 - sc);
    const q1 = h + (p1 - sc);
    const seam = h;
    const mid = h - eh / 2 - j / 2;
    Hs = edgeCut(mid, P, q0, q1) > edgeCut(seam, P, q0, q1) ? mid : seam;
  };
  if (hMode === 'floor') {
    // швы пола вдоль этой стены: сетка плитки пола в той же комнате
    const fl = sr && floorPieces(v).find((x) => x.room.key === sr.room.key);
    const spec = fl && floorLayoutOf(v, p, fl.finishId)?.spec;
    const across = spec && seamsAcross(spec, f.a, f.axis);
    if (across) Hs = across.c0;
    else floorMissing = true;
  } else if (hMode === 'own') Hs = (lay.origin?.x ?? f.from) - j / 2;
  else if (!sr) {
    // сторона не у комнаты — по самой стене
    if (hMode === 'center') Hs = (f.from + f.to) / 2 - eh / 2 - j / 2;
    else if (hMode === 'opening') {
      const o = holes.find((x) => x.id === lay.hRef) ?? holes[0];
      Hs = o ? (o.x0 + o.x1) / 2 - eh / 2 - j / 2 : f.from - j / 2;
    }
  } else if (hMode === 'corner') {
    const cp = lay.hRef && typeof lay.hRef === 'object' ? lay.hRef : quietCorner(v, sr.room);
    const { i, s } = vertexS(cp);
    corner = sr.ring[i];
    wrapAt(s);
    Hs = -j / 2;
  } else if (hMode === 'center') {
    const pt = lay.hRef && typeof lay.hRef === 'object' ? lay.hRef : { x: f.a.x + f.axis.x * ((f.from + f.to) / 2), y: f.a.y + f.axis.y * ((f.from + f.to) / 2) };
    const { s } = pointS(pt);
    // края той стены (стороны контура), где центр
    let k = 0;
    for (let i = 0; i < sr.ring.length; i++) if (s >= sr.cum[i] - 0.5 && s <= sr.cum[i + 1] + 0.5) k = i;
    axisAt((sr.cum[k] + sr.cum[k + 1]) / 2, sr.cum[k], sr.cum[k + 1]);
  } else if (hMode === 'opening') {
    // окно / ниша этой комнаты (может быть и на другой стене)
    let target: { s: number; half: number } | null = null;
    for (const wf of Object.values(v.finishes.walls)) {
      const fr = sideFrame(v, wf.wallId, wf.side);
      const o = fr && sideOpenings(v, fr).find((x) => x.id === lay.hRef);
      const sr2 = o && sideRoom(v, fr!);
      if (o && sr2 && sr2.room.key === sr.room.key) {
        const a = sr2.sAt(o.x0);
        const b = sr2.sAt(o.x1);
        target = { s: (a + b) / 2, half: Math.abs(b - a) / 2 };
        break;
      }
    }
    if (!target) {
      const o = holes[0];
      if (o) target = { s: (sr.sAt(o.x0) + sr.sAt(o.x1)) / 2, half: (o.x1 - o.x0) / 2 };
    }
    if (target) axisAt(target.s, target.s - target.half, target.s + target.half);
    else {
      hMode = 'corner';
      const { i, s } = vertexS(quietCorner(v, sr.room));
      corner = sr.ring[i];
      wrapAt(s);
      Hs = -j / 2;
    }
  }
  // ── по высоте
  const vMode: WallVMode = lay.vMode ?? 'bottom';
  let Ys = bottom - j / 2;
  if (vMode === 'top') Ys = top - ey - j / 2 - Math.floor((top - ey - bottom) / PY) * PY;
  else if (vMode === 'center') {
    const mid = (bottom + top) / 2;
    const seam = mid;
    const tile = mid - ey / 2 - j / 2;
    Ys = edgeCut(tile, PY, bottom, top) > edgeCut(seam, PY, bottom, top) ? tile : seam;
  } else if (vMode === 'at') Ys = lay.vAt ?? bottom;
  // начало сетки по шву (элемент начинается через полшва)
  const origin = rowsUp ? { x: Hs - j / 2, y: Ys + j / 2 } : { x: Hs + j / 2, y: Ys + j / 2 };
  const spec: LayoutSpec = { L: rowsUp ? L : eh, W: rowsUp ? W : ey, joint: j, pattern, angle, origin, offset: offset === undefined ? 0 : offset, narrow: lay.narrow };
  // раскладка в координатах h (по периметру), обратно — в x стороны
  const inH = pc.polys.map((poly) => poly.map((r) => r.map((q) => ({ x: toH(q.x), y: q.y }))));
  const res = layoutPolys(inH, spec);
  const elements = res.elements.map((e) => ({ ...e, poly: e.poly.map((q) => ({ x: toX(q.x), y: q.y })) }));
  // откосы
  const reveals: RevealLayout[] = [];
  let revealCount = 0;
  if (lay.reveals)
    for (const o of holes) {
      if (o.depth < 10) continue;
      const sideSpec = (): LayoutSpec => ({ ...spec, angle: 0, L: eh, W: ey, origin: { x: 0, y: Ys + j / 2 }, offset: 0 });
      const sideEls = (y0: number, y1: number) =>
        layoutPolys(
          [
            [
              [
                { x: 0, y: y0 },
                { x: o.depth, y: y0 },
                { x: o.depth, y: y1 },
                { x: 0, y: y1 },
              ],
            ],
          ],
          sideSpec(),
        );
      const flatEls = (x0: number, x1: number) => {
        const r = layoutPolys(
          [
            [
              [
                { x: toH(x0), y: 0 },
                { x: toH(x1), y: 0 },
                { x: toH(x1), y: o.depth },
                { x: toH(x0), y: o.depth },
              ],
            ],
          ],
          { ...spec, angle: 0, L: eh, W: ey, origin: { x: Hs + j / 2, y: 0 }, offset: 0 },
        );
        return { ...r, elements: r.elements.map((e) => ({ ...e, poly: e.poly.map((q) => ({ x: toX(q.x), y: q.y })) })) };
      };
      const lft = sideEls(o.y0, o.y1);
      const rgt = sideEls(o.y0, o.y1);
      const tp = flatEls(o.x0, o.x1);
      reveals.push({ openingId: o.id, at: 'left', x: o.x0, y: 0, x0: o.x0, x1: o.x0, y0: o.y0, y1: o.y1, depth: o.depth, elements: lft.elements });
      reveals.push({ openingId: o.id, at: 'right', x: o.x1, y: 0, x0: o.x1, x1: o.x1, y0: o.y0, y1: o.y1, depth: o.depth, elements: rgt.elements });
      reveals.push({ openingId: o.id, at: 'top', x: 0, y: o.y1, x0: o.x0, x1: o.x1, y0: o.y1, y1: o.y1, depth: o.depth, elements: tp.elements });
      revealCount += lft.full + lft.cuts + rgt.full + rgt.cuts + tp.full + tp.cuts;
      if (o.bottom) {
        const bt = flatEls(o.x0, o.x1);
        reveals.push({ openingId: o.id, at: 'bottom', x: 0, y: o.y0, x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y0, depth: o.depth, elements: bt.elements });
        revealCount += bt.full + bt.cuts;
      }
    }
  const reserve = lay.reserve ?? m.waste ?? 10;
  const n = res.full + res.cuts + revealCount;
  return {
    finishId: w.id,
    elements,
    full: res.full,
    cuts: res.cuts,
    narrow: res.narrow,
    reveals,
    revealCount,
    reserve,
    withReserve: Math.ceil(n * (1 + reserve / 100) - 1e-9),
    hMode,
    ...(sr ? { room: sr.room } : {}),
    ...(corner ? { corner } : {}),
    ...(floorMissing ? { floorMissing } : {}),
  };
}

/** Отделки стен комнаты с той же плиткой (для правки сразу всех стен комнаты). */
export function wallLayoutGroup(v: Variant, id: Id): WallFinish[] {
  const w = v.finishes.walls[id];
  const f = w && sideFrame(v, w.wallId, w.side);
  const sr = f && sideRoom(v, f);
  if (!w || !sr) return w ? [w] : [];
  return Object.values(v.finishes.walls).filter((x) => {
    if (x.id === w.id) return true;
    if (x.materialId !== w.materialId || (x.apron ?? false) !== (w.apron ?? false) || (x.region.kind === 'full') !== (w.region.kind === 'full')) return false;
    const fr = sideFrame(v, x.wallId, x.side);
    const r2 = fr && sideRoom(v, fr);
    return !!r2 && r2.room.key === sr.room.key;
  });
}

/** Углы комнаты стороны (для выбора угла подрезки): номер и точка. */
export function roomCorners(v: Variant, wallId: Id, side: 'min' | 'max'): Point[] {
  const f = sideFrame(v, wallId, side);
  const sr = f && sideRoom(v, f);
  return sr ? sr.ring : [];
}

/** Плитка на развёртке: элементы раскладки сторон, видимых на этой стене развёртки (x — общая ось развёртки, y — высота). */
export function elevationTiles(v: Variant, p: Pick<Project, 'materials'>, w: { surface: { wallId: Id | null; side: 'min' | 'max'; from: number; to: number }; x0: number; a: Point; u: Point }): { id: Id; elements: LayoutElement[] }[] {
  const s = w.surface;
  if (!s.wallId) return [];
  const out: { id: Id; elements: LayoutElement[] }[] = [];
  for (const pc of wallPieces(v).values()) {
    if (pc.frame.wallId !== s.wallId || pc.frame.side !== s.side) continue;
    const info = wallLayoutOf(v, p, pc.finishId);
    if (!info) continue;
    const f = pc.frame;
    const toX = (t: number) => w.x0 + dot(sub({ x: f.a.x + f.axis.x * t, y: f.a.y + f.axis.y * t }, w.a), w.u);
    const els = info.elements
      .filter((e) => {
        const xs = e.poly.map((q) => q.x);
        return Math.max(...xs) > s.from + 0.5 && Math.min(...xs) < s.to - 0.5;
      })
      .map((e) => ({ ...e, poly: e.poly.map((q) => ({ x: toX(Math.max(s.from, Math.min(s.to, q.x))), y: q.y })) }));
    out.push({ id: pc.finishId, elements: els });
  }
  return out;
}

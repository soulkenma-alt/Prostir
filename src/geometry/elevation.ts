import { pointBox } from '../model/pointSize';
import { pointName } from '../model/socketBlock';
import { windowCells } from '../model/windowLayout';
import type { SashType } from '../model/types';
// Развёртка стены (ТЗ 29.11.2026, п. 61): вид на сторону стены изнутри помещения, из тех же данных, что план и 3D.
// Ось X развёртки — вправо для зрителя, стоящего в помещении лицом к стене; Z — вверх от пола.
// «Все стены» — стороны помещения подряд в реальном порядке обхода, в ту же сторону (слева направо), начиная с выбранной.
// Предметы: проёмы этой стены (и совпавшей с ней стены соседа), точки на этой стороне, мебель / короба / столешницы
// не дальше NEAR от грани (корпусная мебель фасадом к стене-зрителю — с фасадами). Чистая геометрия, без React.
import type { Selection } from '../store/editor';
import type { ElevationTarget } from '../store/editor';
import { cabinetOf } from '../model/cabinet';
import { pointPos } from '../model/eng';
import { openingTotalWidth, openingName } from '../model/items';
import type { FurnitureItem, Id, Opening, Point, Variant } from '../model/types';
import { boxPolygon, boxRoleName } from './walls/boxes';
import { cabinetParts, type PartRole } from './furniture/cabinetParts';
import { getDerived, type NamedRoom } from './derived';
import { axes, toWorld } from './furniture/furniture';
import { furniturePieces } from './furniture/furnitureShape';
import { openingGeom, wallPoint } from './walls/openings';
import { openingOutline } from './walls/openingProfile';
import { pointInPolygon } from './polygon';
import { roomAt } from './walls/rooms';
import { roomSurfaces, wallSideRooms, type WallSurface } from './walls/surfaces';
import { cross, dot, normalize, sub } from './vec';

/** Насколько далеко от грани стены предмет ещё показывается на её развёртке, мм. */
export const ELEV_NEAR = 650;

export interface ElevWall {
  /** Участок стороны стены (null у стены — открытое ребро: условная граница). */
  surface: WallSurface;
  /** Левый (для зрителя) конец в плане, направление вправо, нормаль в помещение. */
  a: Point;
  u: Point;
  n: Point;
  length: number;
  height: number;
  /** Начало участка на общей оси развёртки, мм. */
  x0: number;
  /** Подпись: «Стена 2 · 3600». */
  label: string;
  /** Номер стороны в обходе помещения (1…). */
  number: number;
}

export interface ElevPane {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  type: SashType;
  /** Петли (куда уезжает раздвижная) — у края x0. */
  hingeLeft: boolean;
}

export type ElevKind = 'opening' | 'furniture' | 'point' | 'box' | 'countertop';

export interface ElevFront {
  role: PartRole;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface ElevItem {
  key: string;
  kind: ElevKind;
  id: Id;
  /** Индекс участка в ElevationView.walls. */
  wall: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Расстояние от грани стены до ближнего края, мм (меньше — дальше от зрителя, рисуется раньше). */
  d: number;
  label: string;
  /** Обрезан краем стены. */
  clipped: boolean;
  openingKind?: Opening['kind'];
  /** Отверстие / проход с аркой: контур на развёртке (x — по общей оси, y — высота), тот же, что в 3D. */
  outline?: Point[];
  /** Ниша: 'open' — открыта к зрителю, 'behind' — с другой стороны стены (пунктиром). */
  niche?: 'open' | 'behind';
  /** Окно: створки по отдельности (по общей оси развёртки) — для обозначений открывания (21.12.2026). */
  panes?: ElevPane[];
  fronts?: ElevFront[];
  /** Хозяин встроенного прибора. */
  host?: Id;
}

export interface ElevationView {
  room: NamedRoom;
  /** Все стороны помещения слева направо, начиная с текущей. */
  sequence: ElevWall[];
  /** Показанные участки (одна стена или все). */
  walls: ElevWall[];
  items: ElevItem[];
  width: number;
  height: number;
  /** Индекс текущей стены в sequence. */
  current: number;
}

const FRONT_ROLES: PartRole[] = ['door', 'flap', 'drawerFront', 'glass', 'niche', 'handle', 'gola', 'plinth'];

/** Помещение цели: по метке, иначе по точке внутри. */
export function elevationRoom(v: Variant, t: ElevationTarget): NamedRoom | null {
  const rooms = getDerived(v).rooms;
  return (t.roomLabel ? rooms.find((r) => r.labelId === t.roomLabel) : undefined) ?? (roomAt(rooms, t.roomPoint) as NamedRoom | null) ?? null;
}

/** Стороны помещения слева направо (для зрителя внутри), с осями. */
export function roomSequence(v: Variant, room: NamedRoom): ElevWall[] {
  const surf = roomSurfaces(v, room).walls;
  if (!surf.length) return [];
  const orient = (s: WallSurface) => {
    const d = normalize(sub(s.b, s.a));
    const mid = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 };
    let n = { x: -d.y, y: d.x };
    if (!pointInPolygon({ x: mid.x + n.x * 2, y: mid.y + n.y * 2 }, room.contour)) n = { x: -n.x, y: -n.y };
    // зритель смотрит на стену (вдоль −n); «вправо» для него в осях плана (y вниз) — (n.y, −n.x)
    const right = { x: n.y, y: -n.x };
    const flip = dot(d, right) < 0;
    return { a: flip ? s.b : s.a, u: flip ? { x: -d.x, y: -d.y } : d, n, flip };
  };
  // направление обхода — по большинству длины: у крошечной стенки в пару мм сторона комнаты определяется ненадёжно
  const vote = surf.reduce((sum, s) => sum + (orient(s).flip ? -s.length : s.length), 0);
  const ordered = vote < 0 ? [...surf].reverse() : surf;
  let x = 0;
  let k = 0;
  return ordered.map((s) => {
    const o = orient(s);
    const w: ElevWall = { surface: s, a: o.a, u: o.u, n: o.n, length: s.length, height: s.height, x0: x, label: '', number: 0 };
    x += s.length;
    if (s.wallId) {
      k++;
      w.number = k;
      w.label = `Стена ${k} · ${Math.round(s.length)}`;
    } else w.label = `Открыто · ${Math.round(s.length)}`;
    return w;
  });
}

/** Сколько той же прямой стены слева и справа от показанного участка (стена разделена на части) — до углов комнаты, мм. */
export function beyond(ev: Pick<ElevationView, 'sequence'>, w: ElevWall): { left: number; right: number } {
  const seq = ev.sequence;
  const i = seq.findIndex((x) => x.surface === w.surface);
  const go = (step: 1 | -1) => {
    let sum = 0;
    for (let k = 1; i >= 0 && k < seq.length; k++) {
      const x = seq[(((i + step * k) % seq.length) + seq.length) % seq.length];
      const d = sub(x.a, w.a);
      if (dot(x.u, w.u) < 0.9999 || Math.abs(d.x * w.u.y - d.y * w.u.x) > 3) break;
      sum += x.length;
    }
    return sum;
  };
  return { left: go(-1), right: go(1) };
}

const distToSeg = (p: Point, a: Point, b: Point) => {
  const d = sub(b, a);
  const L2 = dot(d, d) || 1;
  const t = Math.max(0, Math.min(1, dot(sub(p, a), d) / L2));
  return Math.hypot(p.x - (a.x + d.x * t), p.y - (a.y + d.y * t));
};

/** Цель развёртки по выбранному: стена, комната, предмет, проём, точка; иначе прежняя или первая комната. */
export function elevationTargetFor(v: Variant, sel: Selection, prev: ElevationTarget | null, side?: 'min' | 'max'): ElevationTarget | null {
  const { rooms } = getDerived(v);
  const sides = wallSideRooms(v);
  const prevRoom = prev ? elevationRoom(v, prev) : null;
  const of = (r: NamedRoom, wallId: Id | null, s: 'min' | 'max', all = prev?.all ?? false): ElevationTarget => ({ roomLabel: r.labelId, roomPoint: r.labelPoint, wallId, side: s, all });
  const byWall = (wallId: Id, want?: 'min' | 'max'): ElevationTarget | null => {
    const opts = (['min', 'max'] as const).filter((s) => !want || s === want).flatMap((s) => (sides.get(`${wallId}:${s}`) ?? []).map((r) => ({ r, s })));
    const pick = opts.find((o) => prevRoom && o.r.key === prevRoom.key) ?? opts[0];
    return pick ? of(pick.r, wallId, pick.s) : null;
  };
  const nearest = (p: Point): ElevationTarget | null => {
    const r = roomAt(rooms, p) as NamedRoom | null;
    if (!r) return null;
    let best: WallSurface | null = null;
    let bd = Infinity;
    for (const s of roomSurfaces(v, r).walls) {
      if (!s.wallId) continue;
      const d = distToSeg(p, s.a, s.b);
      if (d < bd) [bd, best] = [d, s];
    }
    return of(r, best?.wallId ?? null, best?.side ?? 'min');
  };
  let t: ElevationTarget | null = null;
  if (sel.kind === 'walls' && sel.ids.length) t = byWall(sel.ids[0], side);
  else if (sel.kind === 'room') {
    const r = roomAt(rooms, sel.point) as NamedRoom | null;
    if (r) t = of(r, prevRoom?.key === r.key ? (prev?.wallId ?? null) : null, prev?.side ?? 'min');
  } else if (sel.kind === 'opening') {
    const o = v.openings[sel.id];
    if (o) t = byWall(o.wallId);
  } else if (sel.kind === 'points' && sel.ids.length) {
    const p = v.points[sel.ids[0]];
    if (p) {
      // комната — та, куда смотрит прибор (держаться он может и за наложенную стену соседней)
      const pp = pointPos(v, p);
      const a = (pp.rotation * Math.PI) / 180;
      t = nearest(p.host && !p.host.reveal ? { x: pp.x - Math.sin(a) * 10, y: pp.y + Math.cos(a) * 10 } : pp);
      if (!t && p.host) t = byWall(p.host.wallId, p.host.side);
    }
  } else if (sel.kind === 'furniture' && sel.ids.length) {
    const f = v.furniture[sel.ids[0]];
    if (f) {
      // спинкой к стене — эта стена; иначе ближняя
      const back = toWorld(f, { x: 0, y: -f.depth / 2 });
      t = nearest(back);
    }
  }
  if (!t && prevRoom && prev) t = { ...prev, roomLabel: prevRoom.labelId, roomPoint: prevRoom.labelPoint };
  if (!t) {
    const r = rooms.find((x) => roomSurfaces(v, x).walls.some((s) => s.wallId)) ?? rooms[0];
    if (r) t = of(r, null, 'min');
  }
  return t;
}

/** Проекция точки плана на ось участка: x вдоль (от левого конца), d — в помещение от грани. */
const proj = (w: ElevWall, p: Point) => ({ x: dot(sub(p, w.a), w.u), d: dot(sub(p, w.a), w.n) });

function rangeOf(w: ElevWall, pts: Point[]) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let d0 = Infinity;
  let d1 = -Infinity;
  for (const p of pts) {
    const q = proj(w, p);
    x0 = Math.min(x0, q.x);
    x1 = Math.max(x1, q.x);
    d0 = Math.min(d0, q.d);
    d1 = Math.max(d1, q.d);
  }
  return { x0, x1, d0, d1 };
}

/** Участок [x0, x1] на стене длиной L: обрезать; нет пересечения (меньше 1 мм) — null. */
function clip(x0: number, x1: number, L: number) {
  const a = Math.max(0, x0);
  const b = Math.min(L, x1);
  return b - a < 1 ? null : { a, b, clipped: a > x0 + 0.5 || b < x1 - 0.5 };
}

function itemsOn(v: Variant, w: ElevWall, idx: number): ElevItem[] {
  const out: ElevItem[] = [];
  const L = w.length;
  const { geom } = getDerived(v);
  const push = (it: Omit<ElevItem, 'wall' | 'x0' | 'x1' | 'clipped'> & { x0: number; x1: number }) => {
    const c = clip(it.x0, it.x1, L);
    if (!c) return;
    out.push({ ...it, wall: idx, x0: w.x0 + c.a, x1: w.x0 + c.b, clipped: c.clipped });
  };
  // проёмы: параллельны, вырез касается грани (своя стена или совпавшая стена соседа)
  if (w.surface.wallId)
    for (const o of Object.values(v.openings)) {
      const og = openingGeom(geom, o);
      if (!og || Math.abs(cross(og.dir, w.u)) > 0.01) continue;
      const r = rangeOf(w, og.cut);
      if (r.d1 < -2 || r.d0 > 2) continue;
      const c = (r.x0 + r.x1) / 2;
      const half = openingTotalWidth(o) / 2;
      const shaped = o.kind === 'hole' || (o.kind === 'passage' && !!o.shape && o.shape !== 'rect');
      if (!shaped) {
        if (o.kind === 'window') {
          // створки — каждая на своём месте; балконная дверь — от пола
          const mid = (og.oMin + og.oMax) / 2;
          const X = (s: number) => w.x0 + proj(w, wallPoint(og, og.s0 + s, mid)).x;
          const panes: ElevPane[] = windowCells(o).map((cell) => {
            const [a, b] = [X(cell.x0), X(cell.x1)];
            return { x0: Math.min(a, b), x1: Math.max(a, b), z0: cell.z0, z1: cell.z1, type: cell.sash.type, hingeLeft: ((cell.sash.hinge ?? 'start') === 'start') === a < b };
          });
          const z0 = Math.min(...panes.map((p) => p.z0));
          push({ key: `o:${o.id}`, kind: 'opening', id: o.id, x0: c - half, x1: c + half, z0, z1: o.sill + o.height, d: 0, label: openingName(o), openingKind: o.kind, panes });
          continue;
        }
        push({ key: `o:${o.id}`, kind: 'opening', id: o.id, x0: c - half, x1: c + half, z0: o.sill, z1: o.sill + o.height, d: 0, label: openingName(o), openingKind: o.kind });
        continue;
      }
      // контур формы: x вдоль стены → ось развёртки (у зрителя может идти в обратную сторону)
      const mid = (og.oMin + og.oMax) / 2;
      const outline = openingOutline(o).map((p) => ({ x: w.x0 + proj(w, wallPoint(og, og.s0 + p.x, mid)).x, y: p.y }));
      const rc = o.cut?.kind === 'recess' ? o.cut : null;
      const niche = rc ? (dot(rc.side === 'max' ? og.n : { x: -og.n.x, y: -og.n.y }, w.n) > 0 ? 'open' : 'behind') : undefined;
      const zs = outline.map((p) => p.y);
      push({ key: `o:${o.id}`, kind: 'opening', id: o.id, x0: c - half, x1: c + half, z0: Math.min(...zs), z1: Math.max(...zs), d: 0, label: openingName(o), openingKind: o.kind, outline, niche });
    }
  // инженерные точки на этой стороне стены (и свободные у самой грани)
  for (const p of Object.values(v.points)) {
    const pos = pointPos(v, p);
    const q = proj(w, pos);
    // держаться точка может и за наложенную стену соседней комнаты — тогда по месту: та же плоскость и смотрит в эту комнату
    const rot = (pos.rotation * Math.PI) / 180;
    const faces = -Math.sin(rot) * w.n.x + Math.cos(rot) * w.n.y > 0.99;
    const onThis = (!!p.host && p.host.wallId === w.surface.wallId && p.host.side === w.surface.side) || (Math.abs(q.d) <= 30 && (!p.host || (faces && !p.host.reveal)));
    if (!onThis || q.x < -1 || q.x > L + 1) continue;
    // блок в рамке — по её размеру
    const box = pointBox(p);
    const sw = box.w / 2;
    const low = p.height + box.lo;
    push({ key: `p:${p.id}`, kind: 'point', id: p.id, x0: q.x - sw, x1: q.x + sw, z0: low, z1: p.height + box.hi, d: Math.max(0, q.d), label: pointName(p) });
  }
  // короба
  for (const b of Object.values(v.boxes)) {
    const r = rangeOf(w, boxPolygon(b));
    if (r.d1 < -2 || r.d0 > ELEV_NEAR) continue;
    const z0 = b.elevation ?? 0;
    push({ key: `b:${b.id}`, kind: 'box', id: b.id, x0: r.x0, x1: r.x1, z0, z1: b.height === null ? Math.max(w.height, z0) : z0 + b.height, d: Math.max(0, r.d0), label: boxRoleName(b) });
  }
  // столешницы
  for (const ct of Object.values(v.countertops ?? {})) {
    const r = rangeOf(w, ct.points);
    if (r.d1 < -2 || r.d0 > ELEV_NEAR) continue;
    push({ key: `c:${ct.id}`, kind: 'countertop', id: ct.id, x0: r.x0, x1: r.x1, z0: ct.elevation, z1: ct.elevation + ct.thickness, d: Math.max(0, r.d0), label: 'Столешница' });
  }
  // мебель
  for (const f of Object.values(v.furniture)) {
    const pts = furniturePieces(f).flat();
    if (!pts.length) continue;
    const r = rangeOf(w, pts);
    const centre = proj(w, { x: f.x, y: f.y });
    if (r.d1 < -2 || r.d0 > ELEV_NEAR || centre.d < 0) continue;
    push({
      key: `f:${f.id}`,
      kind: 'furniture',
      id: f.id,
      x0: r.x0,
      x1: r.x1,
      z0: f.elevation,
      z1: f.elevation + f.height,
      d: Math.max(0, r.d0),
      label: f.name,
      fronts: fronts(f, w),
      ...(f.host ? { host: f.host.cabinetId } : {}),
    });
  }
  return out;
}

/** Фасады корпусной мебели, повёрнутой фасадом к зрителю (в координатах участка, без сдвига x0). */
function fronts(f: FurnitureItem, w: ElevWall): ElevFront[] | undefined {
  const c = cabinetOf(f);
  if (!c || dot(axes(f).uy, w.n) < 0.7) return undefined;
  const out: ElevFront[] = [];
  for (const p of cabinetParts(f, c)) {
    if (!FRONT_ROLES.includes(p.role)) continue;
    const r = rangeOf(
      w,
      p.poly.map((q) => toWorld(f, q)),
    );
    out.push({ role: p.role, x0: r.x0, x1: r.x1, z0: f.elevation + p.z0, z1: f.elevation + p.z1 });
  }
  return out;
}

const cache = new WeakMap<Variant, Map<string, ElevationView | null>>();

/** Развёртка по цели. null — помещение не найдено или у него нет стен. */
export function buildElevation(v: Variant, t: ElevationTarget): ElevationView | null {
  const key = `${t.roomLabel}|${t.roomPoint.x},${t.roomPoint.y}|${t.wallId}|${t.side}|${t.all}`;
  let m = cache.get(v);
  if (!m) cache.set(v, (m = new Map()));
  if (m.has(key)) return m.get(key)!;
  const room = elevationRoom(v, t);
  let res: ElevationView | null = null;
  if (room) {
    const seq0 = roomSequence(v, room);
    let cur = seq0.findIndex((w) => w.surface.wallId === t.wallId && w.surface.side === t.side);
    if (cur < 0) cur = seq0.findIndex((w) => w.surface.wallId === t.wallId);
    if (cur < 0)
      cur = Math.max(
        0,
        seq0.findIndex((w) => !!w.surface.wallId),
      );
    if (seq0.length) {
      // общая ось — от текущей стены вправо по кругу
      const rot = [...seq0.slice(cur), ...seq0.slice(0, cur)];
      let x = 0;
      const sequence = rot.map((w) => {
        const r = { ...w, x0: x };
        x += w.length;
        return r;
      });
      const walls = t.all ? sequence : [{ ...sequence[0], x0: 0 }];
      const items = walls.flatMap((w, i) => itemsOn(v, w, i)).sort((a, b) => a.d - b.d || a.z0 - b.z0);
      res = {
        room,
        sequence,
        walls,
        items,
        width: walls.reduce((s, w) => s + w.length, 0),
        height: Math.max(1, ...walls.map((w) => w.height)),
        current: 0,
      };
    }
  }
  m.set(key, res);
  return res;
}

/** Сдвиг по развёртке (dx вдоль стены участка) — в плане. */
export function planShift(w: ElevWall, dx: number): Point {
  return { x: w.u.x * dx, y: w.u.y * dx };
}

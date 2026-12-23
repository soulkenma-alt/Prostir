// Инженерия: длины трасс со спусками, автотрассы, высоты точек по месту, привязки к углам, итоги групп.
import { roomSpan } from '../walls/roomSpan';
import { nicheOf, type NicheSeat } from '../../model/pointNiche';
import { pointBox } from '../../model/pointSize';
import { hasLowVoltage } from '../../model/socketBlock';
import { heatGroupPower } from './heating';
import { pointType } from '../../model/engCatalog';
import { pointPos, routeEndZ, pointSystem, routePath } from '../../model/eng';
import type { EngPoint, EngRoute, EngSystem, Id, Point, ProjectSettings, Variant } from '../../model/types';
import { footprint } from '../furniture/furniture';
import { wallOffsets } from '../walls/joints';
import { faceRange, openingGeom, wallPoint } from '../walls/openings';
import { pointInPolygon, signedArea } from '../polygon';
import { segmentIntersection } from '../segment';
import { add, dist, normalize, perp, scale, sub } from '../vec';
import { getDerived } from '../derived';
import { isSolidWall } from '../../model/wallKind';

export type EngSettings = Pick<ProjectSettings, 'defaultHeight' | 'routeCeilingGap' | 'routeFloorLevel' | 'routeReserve' | 'engHeights'>;

/** Высота прокладки трассы от пола. */
export function routeZ(r: Pick<EngRoute, 'level' | 'levelHeight'>, s: Pick<EngSettings, 'defaultHeight' | 'routeCeilingGap' | 'routeFloorLevel'>): number {
  if (r.level === 'ceiling') return s.defaultHeight - s.routeCeilingGap;
  if (r.level === 'floor') return s.routeFloorLevel;
  return r.levelHeight ?? 1000;
}

export interface RouteLength {
  /** По плану, мм. */
  plan: number;
  /** Спуски и подъёмы к точкам, мм. */
  vertical: number;
  /** С запасом, мм. */
  total: number;
  /** Для замкнутой зоны (тёплый пол) — площадь, мм². */
  area?: number;
}

/**
 * Длина трассы: по плану + спуски с уровня прокладки к каждой привязанной точке
 * (у концов — один спуск, у промежуточных точек — спуск и подъём обратно) + запас в %.
 */
export function routeLength(v: Variant, r: EngRoute, s: EngSettings): RouteLength {
  const pts = routePath(v, r);
  let plan = 0;
  for (let i = 0; i + 1 < pts.length; i++) plan += dist(pts[i], pts[i + 1]);
  // замкнутая — с отрезком от последней вершины к первой
  if (r.closed && pts.length > 2) plan += dist(pts[pts.length - 1], pts[0]);
  if (r.zone) return { plan, vertical: 0, total: plan, area: Math.abs(signedArea(pts)) };
  const z = routeZ(r, s);
  let vertical = 0;
  const last = r.points.length - 1;
  r.attach.forEach((id, i) => {
    const p = id ? v.points[id] : undefined;
    if (!p) return;
    // у кольца каждая точка промежуточная: спуск и подъём
    const end = !r.closed && (i === 0 || i === last);
    vertical += Math.abs(z - routeEndZ(p, r, i === 0, z)) * (end ? 1 : 2);
  });
  return { plan, vertical, total: (plan + vertical) * (1 + s.routeReserve / 100) };
}

/** Высота по правилу каталога. */
export function baseHeight(type: string, s: EngSettings): number {
  const h = pointType(type)?.height ?? 300;
  if (h === 'socket') return s.engHeights.socket;
  if (h === 'switch') return s.engHeights.switch;
  if (h === 'ceiling') return s.defaultHeight;
  return h;
}

const SOCKETS = new Set(['socket', 'socketDouble', 'socketTriple', 'socketLan', 'socketDoubleLan', 'socketBlock', 'lowBlock', 'socketIP', 'lan', 'tv']);

/**
 * Высота «по месту»: розетка над столешницей — кухонная высота (1100), за тумбой/комодом/кроватью — выше их верха,
 * иначе — по типу. reason — пояснение для подсказки.
 */
export function contextHeight(v: Variant, type: string, at: Point, s: EngSettings): { height: number; reason: string } {
  const base = baseHeight(type, s);
  if (!SOCKETS.has(type)) return { height: base, reason: '' };
  for (const c of Object.values(v.countertops ?? {})) {
    if (pointInPolygon(at, c.points) || nearPolygon(at, c.points, 120)) return { height: s.engHeights.kitchenSocket, reason: 'над столешницей' };
  }
  let best: { top: number; name: string } | null = null;
  for (const f of Object.values(v.furniture)) {
    if (f.elevation > 300) continue;
    const top = f.elevation + f.height;
    if (top < base - 50 || top > 1300) continue;
    const fp = footprint({ ...f, width: f.width + 200, depth: f.depth + 200 });
    if (!pointInPolygon(at, fp)) continue;
    if (!best || top > best.top) best = { top, name: f.name };
  }
  if (best) {
    // нижние кухонные модули без столешницы — как над столешницей
    if (best.top >= 820 && best.top <= 920) return { height: s.engHeights.kitchenSocket, reason: `над «${best.name}»` };
    return { height: Math.round((best.top + 150) / 50) * 50, reason: `над «${best.name}»` };
  }
  return { height: base, reason: '' };
}

function nearPolygon(p: Point, poly: Point[], d: number): boolean {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ab = sub(b, a);
    const L2 = ab.x * ab.x + ab.y * ab.y;
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / L2)) : 0;
    if (dist(p, add(a, scale(ab, t))) <= d) return true;
  }
  return false;
}

/** Места для выключателя у дверей: со стороны ручки, в 150 мм от проёма, на обеих гранях стены. */
export function switchSpots(v: Variant): { pos: Point; wallId: Id; side: 'min' | 'max'; offset: number }[] {
  const g = getDerived(v).geom;
  const out: { pos: Point; wallId: Id; side: 'min' | 'max'; offset: number }[] = [];
  for (const o of Object.values(v.openings)) {
    if (o.kind !== 'door' && o.kind !== 'passage') continue;
    const og = openingGeom(g, o);
    if (!og) continue;
    const handleAtEnd = o.kind === 'passage' ? null : o.hinge === 'start';
    const ends = handleAtEnd === null ? [og.s0 - 150, og.s1 + 150] : [handleAtEnd ? og.s1 + 150 : og.s0 - 150];
    for (const side of ['min', 'max'] as const) {
      const [f0, f1] = faceRange(og, side);
      for (const s of ends) {
        if (s < f0 + 30 || s > f1 - 30) continue;
        out.push({ pos: wallPoint(og, s, side === 'max' ? og.oMax : og.oMin), wallId: o.wallId, side, offset: s });
      }
    }
  }
  return out;
}

/**
 * Как назвать углы для человека; startFirst — начало стены первое (левее, выше).
 * На плане — по чертежу; на развёртке и в 3D (out — куда смотрит точка) — как видит стоящий в комнате лицом к стене.
 */
export function tieSides(td: { a: Point; b: Point }, out?: Point): { start: string; end: string; startFirst: boolean } {
  const dx = td.b.x - td.a.x;
  const dy = td.b.y - td.a.y;
  if (out) {
    const startLeft = dx * out.y - dy * out.x > 0;
    return { start: startLeft ? 'левого' : 'правого', end: startLeft ? 'правого' : 'левого', startFirst: startLeft };
  }
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const startFirst = horizontal ? dx > 0 : dy > 0;
  const [one, two] = horizontal ? ['левого', 'правого'] : ['верхнего', 'нижнего'];
  return { start: startFirst ? one : two, end: startFirst ? two : one, startFirst };
}

/** Привязка настенной точки к углам: расстояния вдоль грани до её концов — от середины; half — половина прибора; в нише — до её краёв. */
export function pointTieDims(v: Variant, p: EngPoint): { toStart: number; toEnd: number; half: number; a: Point; b: Point; at: Point; niche: NicheSeat | null } | null {
  const h = p.host;
  const w = h ? v.walls[h.wallId] : undefined;
  if (!h || !w || (h.reveal && v.openings[h.reveal.openingId])) return null;
  const gw = getDerived(v).geom.walls.get(w.id);
  if (!gw) return null;
  const dir = normalize(sub(gw.b, gw.a));
  const [oMin, oMax] = wallOffsets(w);
  const t = h.side === 'max' ? oMax : oMin;
  const P = (s: number) => add(add(gw.a, scale(dir, s)), scale(perp(dir), t));
  // до видимых углов комнаты, а не до концов стены под прибором (она может быть частью или стеной соседней комнаты)
  const span = roomSpan(getDerived(v), P(h.offset), dir, scale(perp(dir), h.side === 'max' ? 1 : -1));
  const niche = nicheOf(v, p);
  // прибор в нише — до её краёв
  const [f0, f1] = niche ? [h.offset + niche.s0, h.offset + niche.s1] : span ? [h.offset + span.s0, h.offset + span.s1] : faceRange({ wall: gw, dir }, h.side);
  return { toStart: h.offset - f0, toEnd: f1 - h.offset, half: pointBox(p).w / 2, a: P(f0), b: P(f1), at: P(h.offset), niche };
}

export interface GroupStats {
  points: EngPoint[];
  power: number;
  /** Ток при 230 В, А. */
  current: number;
  overload: boolean;
  cable: number;
}

export function groupStats(v: Variant, groupId: Id, s: EngSettings): GroupStats {
  const g = v.groups[groupId];
  const points = Object.values(v.points).filter((p) => p.groupId === groupId);
  // точки группы и тёплый пол, подключённый к ней
  const power = points.reduce((sum, p) => sum + (p.power ?? 0), 0) + heatGroupPower(v, groupId);
  const current = power / 230;
  const cable = Object.values(v.routes)
    .filter((r) => r.groupId === groupId)
    .reduce((sum, r) => sum + routeLength(v, r, s).total, 0);
  return { points, power, current, overload: !!g && current > g.breaker, cable };
}

/** Сколько раз отрезок пересекает тела стен (для выбора обхода автотрассы). */
export function wallCrossings(v: Variant, a: Point, b: Point): number {
  let n = 0;
  for (const gw of getDerived(v).geom.walls.values()) {
    if (!isSolidWall(gw.wall)) continue;
    const poly = gw.polygon;
    let hit = false;
    for (let i = 0; i < poly.length && !hit; i++) if (segmentIntersection(a, b, poly[i], poly[(i + 1) % poly.length])) hit = true;
    if (hit) n++;
  }
  return n;
}

/**
 * Автотрасса: от источника по ближайшим точкам, напрямую от точки к точке (кратчайший путь по потолку/полу).
 * С ortho — участки углом по осям плана, обход выбирается с меньшим числом пересечений стен.
 * Вершины в точках привязаны к ним.
 */
export function autoRoute(
  v: Variant,
  source: EngPoint,
  targets: EngPoint[],
  ortho = false,
  at?: (p: EngPoint, first: boolean) => Point,
  path?: (a: Point, b: Point) => Point[] | null,
  flip = false,
): { points: Point[]; attach: (Id | null)[] } {
  const pos = (p: EngPoint, first = false) => {
    const q = at?.(p, first) ?? pointPos(v, p);
    return { x: q.x, y: q.y };
  };
  const points: Point[] = [pos(source, true)];
  const attach: (Id | null)[] = [source.id];
  const left = [...targets];
  let cur = pos(source, true);
  while (left.length) {
    left.sort((a, b) => dist(pos(a), cur) - dist(pos(b), cur));
    const next = left.shift()!;
    const to = pos(next);
    const own = path?.(cur, to);
    if (own)
      for (const q of own) {
        points.push(q);
        attach.push(null);
      }
    else if (ortho && Math.abs(to.x - cur.x) > 1 && Math.abs(to.y - cur.y) > 1) {
      const c1 = { x: to.x, y: cur.y };
      const c2 = { x: cur.x, y: to.y };
      const k1 = wallCrossings(v, cur, c1) + wallCrossings(v, c1, to);
      const k2 = wallCrossings(v, cur, c2) + wallCrossings(v, c2, to);
      points.push(k1 <= k2 !== flip ? c1 : c2);
      attach.push(null);
    }
    points.push(to);
    attach.push(next.id);
    cur = to;
  }
  return { points, attach };
}

/** Источник трасс для системы: щиток, стояк, коллектор, бойлер. */
export function sourcesFor(v: Variant, system: EngSystem): EngPoint[] {
  return Object.values(v.points).filter((p) => {
    const t = pointType(p.type);
    if (!t?.source) return false;
    if (system === 'power' || system === 'light' || system === 'climate') return t.type === 'panel';
    if (system === 'lowvoltage') return t.type === 'lvPanel';
    return t.system === system || (system === 'cold' && t.type === 'manifold') || (system === 'hot' && t.type === 'boiler');
  });
}

/** Точки системы, к которым нужна трасса (без источников и узлов). */
export function routeTargets(v: Variant, system: EngSystem): EngPoint[] {
  return Object.values(v.points).filter(
    (p) =>
      (pointSystem(p) === system || (system === 'lowvoltage' && hasLowVoltage(p))) &&
      !pointType(p.type)?.source &&
      !['meterCold', 'meterHot', 'meterPower', 'meterBox', 'waterBox', 'gasBox', 'hatch', 'filter', 'valve'].includes(p.type),
  );
}

/** Модули DIN-рейки: ввод (автомат 2P + реле напряжения), группа — автомат 1P (1 модуль) или дифавтомат (2). */
export interface PanelModules {
  input: number;
  groups: number;
  total: number;
  /** Бокс с запасом 20%: число модулей. */
  box: number;
}

const BOXES = [6, 9, 12, 18, 24, 36, 48, 54, 72, 96];

export function panelModules(v: Variant): PanelModules {
  const input = 4;
  const groups = v.groupOrder.reduce((s, id) => s + (v.groups[id] ? (v.groups[id].rcd > 0 ? 2 : 1) : 0), 0);
  const total = input + groups;
  const need = Math.ceil(total * 1.2);
  return { input, groups, total, box: BOXES.find((b) => b >= need) ?? need };
}

export interface GroupRow {
  n: number;
  name: string;
  breaker: string;
  rcd: string;
  cable: string;
  /** кВт, А, м. */
  power: number;
  current: number;
  length: number;
  points: number;
}

/** Список групп щитка — для таблицы, копирования и CSV. */
export function groupRows(v: Variant, s: EngSettings): GroupRow[] {
  return v.groupOrder
    .filter((id) => v.groups[id])
    .map((id, i) => {
      const g = v.groups[id];
      const st = groupStats(v, id, s);
      return {
        n: i + 1,
        name: g.name,
        breaker: `${g.curve}${g.breaker}`,
        rcd: g.rcd > 0 ? `${g.rcd} мА` : '—',
        cable: `3×${String(g.cable).replace('.', ',')}`,
        power: Math.round(st.power / 100) / 10,
        current: Math.round(st.current * 10) / 10,
        length: Math.round(st.cable / 100) / 10,
        points: st.points.length,
      };
    });
}

/** Таблица групп текстом (через табуляцию — вставляется в Excel / таблицы) или CSV (через «;»). */
export function groupTableText(rows: GroupRow[], sep: '\t' | ';'): string {
  const num = (x: number) => String(x).replace('.', ',');
  const head = ['№', 'Группа', 'Автомат', 'УЗО/диф', 'Кабель, мм²', 'Мощность, кВт', 'Ток, А', 'Кабель, м', 'Точек'];
  const q = (x: string) => (sep === ';' && /[;"\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);
  return [head, ...rows.map((r) => [String(r.n), r.name, r.breaker, r.rcd, r.cable, num(r.power), num(r.current), num(r.length), String(r.points)])].map((row) => row.map(q).join(sep)).join('\n');
}

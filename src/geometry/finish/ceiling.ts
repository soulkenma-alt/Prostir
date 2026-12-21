// Потолок (п. 54): основной уровень комнаты, зоны (свой материал/цвет, свой уровень ниже — короб, островок),
// декоративные элементы (карниз, молдинг, световая линия, розетка); площади, боковые грани уровней, длины. Без React/Konva.
import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import type { CeilingDecor, CeilingDecorKind, CeilingFinish, CeilingZone, FinishMaterial } from '../../model/finish';
import { getMaterial } from '../../model/finishCatalog';
import type { Id, Point, Project, Variant } from '../../model/types';
import type { NamedRoom } from '../derived';
import { levelPieces, roomCeiling } from '../walls/levels';
import { perimeter } from '../polygon';
import { roomByLabel } from '../walls/surfaces';
import { dist } from '../vec';
import { mpToPolys, quantityFor, type Quantity } from './wallFinish';

export const DECOR_NAMES: Record<CeilingDecorKind, string> = { cornice: 'Карниз (галтель)', molding: 'Молдинг', lightLine: 'Световая линия', rosette: 'Розетка' };

const ring = (pts: Point[]): [number, number][] => [...pts, pts[0]].map((p) => [p.x, p.y] as [number, number]);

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

const segDist = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
};

/** Лежит ли отрезок на контуре комнаты (оба конца и середина ближе 2 мм к одному ребру). */
function onContour(a: Point, b: Point, rings: Point[][]): boolean {
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  for (const r of rings)
    for (let i = 0; i < r.length; i++) {
      const p = r[i];
      const q = r[(i + 1) % r.length];
      if (segDist(a, p, q) < 2 && segDist(b, p, q) < 2 && segDist(m, p, q) < 2) return true;
    }
  return false;
}

export interface CeilingZoneInfo {
  zone: CeilingZone;
  polys: Point[][][];
  area: number;
  /** Длина края зоны внутри комнаты (не по стенам), мм — по ней идёт боковая грань уровня и световая линия. */
  edge: number;
  /** Площадь боковой грани уровня (край × перепад), мм². */
  sideArea: number;
  /** Высота зоны от плиты пола, мм. */
  height: number;
  /** Перепад из «Проектирования» (Variant.levelZones): правится там. */
  fromLevel?: boolean;
}

export interface CeilingInfo {
  ceiling: CeilingFinish;
  room: NamedRoom;
  /** Высота основного потолка, мм. */
  height: number;
  roomArea: number;
  /** Основной уровень: комната минус зоны. */
  main: { polys: Point[][][]; area: number };
  zones: CeilingZoneInfo[];
  /** Периметр комнаты, мм. */
  perimeter: number;
}

const cache = new WeakMap<Variant, Map<Id, CeilingInfo | null>>();

export function ceilingInfo(v: Variant, c: CeilingFinish): CeilingInfo | null {
  let m = cache.get(v);
  if (!m) cache.set(v, (m = new Map()));
  if (m.has(c.id)) return m.get(c.id)!;
  const room = roomByLabel(v, c.labelId);
  let res: CeilingInfo | null = null;
  if (room) {
    const roomPoly: Polygon = [ring(room.contour), ...room.holes.map(ring)];
    const rings = [room.contour, ...room.holes];
    const height = c.height ?? roomCeiling(v, room);
    const zones: CeilingZoneInfo[] = [];
    let taken: MultiPolygon = [];
    // зоны отделки, затем перепады из «Проектирования» — там, где отделка не задала свой уровень
    const levels = levelPieces(v).filter((x) => x.zone.surface === 'ceiling' && x.room.key === room.key);
    const all: (CeilingZone & { fromLevel?: boolean })[] = [
      ...(c.zones ?? []),
      ...levels.map(({ zone: z }) => ({ id: z.id, name: z.name ?? 'Перепад потолка', contour: z.contour, drop: z.delta, fromLevel: true })),
    ];
    for (const z of all) {
      if (z.contour.length < 3) continue;
      let mp = polygonClipping.intersection([ring(z.contour), ...(z.holes ?? []).map(ring)] as Polygon, roomPoly);
      if (taken.length) mp = polygonClipping.difference(mp, taken);
      taken = taken.length ? polygonClipping.union(taken, mp) : mp;
      const polys = mpToPolys(mp);
      let edge = 0;
      for (const poly of polys)
        for (const r of poly)
          for (let i = 0; i < r.length; i++) {
            const a = r[i];
            const b = r[(i + 1) % r.length];
            if (!onContour(a, b, rings)) edge += dist(a, b);
          }
      const drop = Math.max(0, z.drop || 0);
      zones.push({ zone: z, polys, area: mpArea(mp), edge, sideArea: edge * drop, height: height - drop, ...(z.fromLevel ? { fromLevel: true } : {}) });
    }
    const mainMp = taken.length ? polygonClipping.difference(roomPoly, taken) : [roomPoly];
    res = {
      ceiling: c,
      room,
      height,
      roomArea: mpArea([roomPoly]),
      main: { polys: mpToPolys(mainMp), area: mpArea(mainMp) },
      zones,
      perimeter: perimeter(room.contour) + room.holes.reduce((s, h) => s + perimeter(h), 0),
    };
  }
  m.set(c.id, res);
  return res;
}

/** Длина / число декоративного элемента. */
export function decorAmount(info: CeilingInfo, d: CeilingDecor): { length: number; count: number } {
  if (d.kind === 'rosette') return { length: 0, count: Math.max(0, Math.round(d.count ?? 1)) };
  const length = d.along === 'perimeter' ? info.perimeter : d.along === 'zones' ? info.zones.reduce((s, z) => s + z.edge, 0) : Math.max(0, d.length ?? 0);
  return { length, count: 0 };
}

/** Погонаж: штуки по длине элемента (с запасом) или метры. */
export function linearQuantity(m: FinishMaterial | undefined, length: number, count = 0): Quantity {
  const waste = 1 + (m?.waste ?? 0) / 100;
  if (count) return { area: 0, qty: count, unit: 'pcs', note: `${count} шт.` };
  if (m?.unit === 'pcs' && m.length) {
    const n = Math.ceil((length * waste) / m.length - 1e-9);
    return { area: 0, qty: n, unit: 'pcs', note: `${(length / 1000).toFixed(2).replace('.', ',')} м, по ${m.length} мм` };
  }
  return { area: 0, qty: Math.round((length / 1000) * waste * 100) / 100, unit: 'm', note: '' };
}

/** Строки расхода потолка: основной уровень, зоны (низ + боковая грань), декор. */
export interface CeilingLine {
  key: string;
  name: string;
  materialId?: Id;
  q: Quantity;
}

export function ceilingLines(v: Variant, p: Pick<Project, 'materials'>, c: CeilingFinish): CeilingLine[] {
  const info = ceilingInfo(v, c);
  if (!info) return [];
  const out: CeilingLine[] = [];
  out.push({ key: 'main', name: info.zones.length ? 'Основной уровень' : 'Потолок', materialId: c.materialId, q: quantityFor(getMaterial(p, c.materialId), info.main.polys, info.main.area, c.coats) });
  info.zones.forEach((z, i) => {
    const mid = z.zone.materialId ?? c.materialId;
    const area = z.area + z.sideArea;
    out.push({ key: z.zone.id, name: z.zone.name || `Зона ${i + 1}`, materialId: mid, q: quantityFor(getMaterial(p, mid), z.polys, area, c.coats) });
  });
  for (const d of c.decor ?? []) {
    const a = decorAmount(info, d);
    out.push({ key: d.id, name: DECOR_NAMES[d.kind], materialId: d.materialId, q: linearQuantity(getMaterial(p, d.materialId), a.length, a.count) });
  }
  return out;
}

/** Потолок комнаты по метке. */
export const ceilingOfRoom = (v: Variant, labelId: Id | null | undefined): CeilingFinish | undefined => (labelId ? Object.values(v.finishes.ceilings).find((c) => c.labelId === labelId) : undefined);

/** Внутренний контур, смещённый на d внутрь (смещение рёбер и пересечение соседних). Нет — слишком узко. */
export function insetPolygon(poly: Point[], d: number): Point[] | null {
  const n = poly.length;
  if (n < 3) return null;
  let s = 0;
  for (let i = 0; i < n; i++) s += poly[i].x * poly[(i + 1) % n].y - poly[(i + 1) % n].x * poly[i].y;
  const sign = s > 0 ? 1 : -1;
  const lines = poly.map((p, i) => {
    const q = poly[(i + 1) % n];
    const L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const dir = { x: (q.x - p.x) / L, y: (q.y - p.y) / L };
    // внутрь: у контура против часовой (s > 0 в осях y вниз — по часовой на экране) — левая нормаль
    const nrm = { x: -dir.y * sign, y: dir.x * sign };
    return { p: { x: p.x + nrm.x * d, y: p.y + nrm.y * d }, dir };
  });
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const A = lines[(i + n - 1) % n];
    const B = lines[i];
    const den = A.dir.x * B.dir.y - A.dir.y * B.dir.x;
    if (Math.abs(den) < 1e-9) {
      out.push(B.p);
      continue;
    }
    const t = ((B.p.x - A.p.x) * B.dir.y - (B.p.y - A.p.y) * B.dir.x) / den;
    out.push({ x: A.p.x + A.dir.x * t, y: A.p.y + A.dir.y * t });
  }
  // проверка: площадь того же знака и меньше
  let s2 = 0;
  for (let i = 0; i < n; i++) s2 += out[i].x * out[(i + 1) % n].y - out[(i + 1) % n].x * out[i].y;
  if (Math.sign(s2) !== Math.sign(s) || Math.abs(s2) >= Math.abs(s)) return null;
  return out;
}

// Угловой Г-шкаф: можно ли пользоваться ящиками плеч. Ящик плеча выдвигается прямо, поперёк своей грани — проверяем
// реальные детали (cabinetParts) в закрытом и открытом положении: короб против полок, открытый ящик против фасадов
// и ручек другого плеча, два открытых ящика разных плеч друг против друга. Ничего не исправляет — только сообщает.
import polygonClipping, { type Polygon } from 'polygon-clipping';
import type { CabinetSpec } from '../../model/cabinet';
import type { FurnitureItem, Point } from '../../model/types';
import { cabinetParts, CLOSED, type CabinetPart } from '../furniture/cabinetParts';
import { signedArea } from '../polygon';

export interface CornerConflict {
  /** shelf — короб ящика пересекает полку; blocked — открытый ящик упирается в фасад/ручку другого плеча;
   *  both-open — открытые одновременно ящики двух плеч сталкиваются. */
  kind: 'shelf' | 'blocked' | 'both-open';
  level: 'critical' | 'note';
  /** Устойчивый ключ (для сравнения «было/стало»). */
  key: string;
  text: string;
  /** Ключи деталей, участвующих в конфликте. */
  parts: string[];
}

type Size = Pick<FurnitureItem, 'width' | 'depth' | 'height'>;

const ring = (p: Point[]): Polygon => [[...p.map((q) => [q.x, q.y] as [number, number]), [p[0].x, p[0].y]]];

/** Площадь пересечения контуров в плане, мм² (быстрый отсев по рамкам). */
function overlapArea(a: Point[], b: Point[]): number {
  const bx = (p: Point[]) => ({ x0: Math.min(...p.map((q) => q.x)), x1: Math.max(...p.map((q) => q.x)), y0: Math.min(...p.map((q) => q.y)), y1: Math.max(...p.map((q) => q.y)) });
  const A = bx(a);
  const B = bx(b);
  if (A.x1 <= B.x0 + 0.5 || B.x1 <= A.x0 + 0.5 || A.y1 <= B.y0 + 0.5 || B.y1 <= A.y0 + 0.5) return 0;
  let s = 0;
  for (const poly of polygonClipping.intersection(ring(a), ring(b)))
    for (const [k, r] of poly.entries()) {
      const area = Math.abs(signedArea(r.slice(0, -1).map(([x, y]) => ({ x, y }))));
      s += k === 0 ? area : -area;
    }
  return s;
}

const zOver = (a: CabinetPart, b: CabinetPart) => Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 1;
const hits = (a: CabinetPart, b: CabinetPart) => zOver(a, b) && overlapArea(a.poly, b.poly) > 4;

/** Ключ ящика по ключу детали: «sec:<секция>:drawer:<зона>». */
const drawerOf = (key: string) => /^(sec:[^:]+:drawer:[^:]+)/.exec(key)?.[1] ?? null;
const FRONT_ROLES = new Set(['door', 'flap', 'drawerFront', 'handle', 'glass']);

/** Конфликты ящиков углового Г-шкафа (пусто — у шкафа нет угла или ящиков). */
export function cornerConflicts(f: Size, c: CabinetSpec): CornerConflict[] {
  if (c.corner?.kind !== 'L') return [];
  const closed = cabinetParts(f, c, CLOSED);
  const opened = cabinetParts(f, c, { ...CLOSED, drawers: 1 });
  const legName = (sid?: string) => (c.sections.findIndex((s) => s.id === sid) === 1 ? 'боковое плечо' : 'плечо вдоль стены');
  const drawerName = (parts: CabinetPart[]) => (parts.find((p) => p.role === 'drawerFront' && !p.key.includes(':frame'))?.name ?? parts[0].name).replace(/^Короб /, '').replace(/^ящика/, 'Ящик');
  const group = (parts: CabinetPart[]) => {
    const m = new Map<string, CabinetPart[]>();
    for (const p of parts) {
      const k = drawerOf(p.key);
      if (k) m.set(k, [...(m.get(k) ?? []), p]);
    }
    return m;
  };
  const closedDrawers = group(closed);
  const openDrawers = group(opened);
  if (!openDrawers.size) return [];
  const out: CornerConflict[] = [];
  const shelves = closed.filter((p) => p.role === 'shelf' && p.key.includes(':shelf:'));

  // 1. короб закрытого ящика пересекает полку (Г-полка заходит в оба плеча)
  for (const [dk, parts] of closedDrawers) {
    const boxes = parts.filter((p) => p.role === 'drawerBox');
    for (const sh of shelves) {
      if (!boxes.some((b) => hits(b, sh))) continue;
      out.push({
        kind: 'shelf',
        level: 'critical',
        key: `shelf:${dk}:${sh.key}`,
        text: `${drawerName(parts)}: ${sh.name.toLowerCase()} проходит через короб — сдвиньте полку, уберите её или сделайте полки «свои в каждом плече»`,
        parts: [dk, sh.key],
      });
    }
  }

  // 2. открытый ящик упирается в закрытые фасады / ручки другого плеча
  const otherFronts = closed.filter((p) => FRONT_ROLES.has(p.role) && !drawerOf(p.key));
  for (const [dk, parts] of openDrawers) {
    const sid = parts[0].sectionId;
    const moving = parts.filter((p) => p.role === 'drawerFront' || p.role === 'drawerBox' || p.role === 'handle');
    const hit = otherFronts.find((o) => o.sectionId !== sid && moving.some((m) => hits(m, o)));
    if (!hit) continue;
    out.push({
      kind: 'blocked',
      level: 'critical',
      key: `blocked:${dk}:${hit.key}`,
      text: `${drawerName(parts)}: при выдвижении упирается в ${hit.role === 'handle' ? 'ручку' : 'фасад'} соседнего плеча (${legName(hit.sectionId)}) — ящик не откроется полностью. Поставьте «Планку у угла» (Конструкция → плечи), другую ручку или петли у угла, либо полки вместо ящика`,
      parts: [dk, hit.key],
    });
  }
  // и ящики другого плеча — закрытые (их фасады стоят у угла)
  for (const [dk, parts] of openDrawers) {
    const sid = parts[0].sectionId;
    const moving = parts.filter((p) => p.role === 'drawerFront' || p.role === 'drawerBox' || p.role === 'handle');
    for (const [ok, oparts] of closedDrawers) {
      if (ok === dk || oparts[0].sectionId === sid) continue;
      const fronts = oparts.filter((p) => p.role !== 'drawerBox');
      const hit = fronts.find((o) => moving.some((m) => hits(m, o)));
      if (!hit) continue;
      out.push({
        kind: 'blocked',
        level: 'critical',
        key: `blocked:${dk}:${ok}`,
        text: `${drawerName(parts)}: при выдвижении упирается в закрытый ${drawerName(oparts).toLowerCase()} — ящик не откроется полностью. Поставьте «Планку у угла» (Конструкция → плечи) или разнесите ящики по высоте`,
        parts: [dk, ok],
      });
    }
  }

  // 3. открыты одновременно ящики двух плеч — сталкиваются у угла (по одному — можно)
  const list = [...openDrawers];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const [ak, ap] = list[i];
      const [bk, bp] = list[j];
      if (ap[0].sectionId === bp[0].sectionId) continue;
      if (out.some((x) => x.kind === 'blocked' && (x.parts[0] === ak || x.parts[0] === bk) && (x.parts[1] === ak || x.parts[1] === bk))) continue;
      const mov = (ps: CabinetPart[]) => ps.filter((p) => p.role === 'drawerFront' || p.role === 'drawerBox' || p.role === 'handle');
      if (!mov(ap).some((a) => mov(bp).some((b) => hits(a, b)))) continue;
      out.push({
        kind: 'both-open',
        level: 'note',
        key: `both:${ak}:${bk}`,
        text: `${drawerName(ap)} и ${drawerName(bp).toLowerCase()} нельзя открыть одновременно — сталкиваются у угла (по одному открываются)`,
        parts: [ak, bk],
      });
    }
  return out;
}

/** Новые критичные конфликты угла после правки (были до неё — не считаются). */
export function newCornerBlockers(f0: Size, c0: CabinetSpec, f1: Size, c1: CabinetSpec): CornerConflict[] {
  if (!c1.corner) return [];
  const before = new Set(cornerConflicts(f0, c0).map((x) => x.key));
  return cornerConflicts(f1, c1).filter((x) => x.level === 'critical' && !before.has(x.key));
}

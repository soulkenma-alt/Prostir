// Уровни пола и потолка (20.12.2026): отметка пола комнаты, высота потолка и перепады внутри комнаты (подиум, ступенька, опущенная
// часть потолка). Хранятся отдельно от отделки (RoomLabel.floorBase / ceilingHeight, Variant.levelZones) — их меряют в голой квартире.
// Всё считается от одного нуля (плита перекрытия). Без React/Konva.
import polygonClipping, { type MultiPolygon } from 'polygon-clipping';
import type { FurnitureItem, Id, LevelZone, Point, Variant } from '../../model/types';
import { getDerived, type NamedRoom } from '../derived';
import { footprint } from '../furniture/furniture';
import type { FinishIssue } from '../finish/floorFinish';
import { interiorPoint, pointInPolygon } from '../polygon';
import { roomAt } from './rooms';

type RoomLike = Pick<NamedRoom, 'labelId' | 'sides'>;

/** Отметка пола комнаты без слоёв отделки, мм от нуля. Заданная в отделке комнаты (старые проекты) — важнее. */
export function roomFloorBase(v: Variant, room: Pick<NamedRoom, 'labelId'>): number {
  if (!room.labelId) return 0;
  const f = Object.values(v.finishes.floors).find((x) => x.target.kind === 'room' && x.target.labelId === room.labelId && x.base !== undefined);
  return f?.base ?? v.roomLabels[room.labelId]?.floorBase ?? 0;
}

/** Высота перекрытия над комнатой — по самым высоким стенам. */
export const roomSlab = (v: Variant, room: RoomLike): number => Math.max(0, ...room.sides.map((s) => v.walls[s.wallId]?.height ?? 0));

/** Своя высота потолка комнаты (нет — undefined: по высоте стен). */
export function ownCeiling(v: Variant, labelId: Id | null | undefined): number | undefined {
  if (!labelId) return undefined;
  return Object.values(v.finishes.ceilings).find((c) => c.labelId === labelId)?.height ?? v.roomLabels[labelId]?.ceilingHeight;
}

export const roomCeiling = (v: Variant, room: RoomLike): number => ownCeiling(v, room.labelId) ?? roomSlab(v, room);

export interface LevelPiece {
  zone: LevelZone;
  room: NamedRoom;
  /** Часть зоны внутри комнаты (более поздняя зона перекрывает раннюю). */
  polys: Point[][][];
  area: number;
}

const ring = (pts: Point[]) => [...pts, pts[0]].map((p) => [p.x, p.y] as [number, number]);

function areaOf(polys: Point[][][]): number {
  const one = (r: Point[]) => Math.abs(r.reduce((s, p, i) => s + p.x * r[(i + 1) % r.length].y - r[(i + 1) % r.length].x * p.y, 0) / 2);
  return polys.reduce((s, poly) => s + one(poly[0]) - poly.slice(1).reduce((h, r) => h + one(r), 0), 0);
}

const cache = new WeakMap<Variant, LevelPiece[]>();

/** Все перепады внутри комнат: части зон, обрезанные своей комнатой. */
export function levelPieces(v: Variant): LevelPiece[] {
  const hit = cache.get(v);
  if (hit) return hit;
  const out: LevelPiece[] = [];
  const zones = Object.values(v.levelZones ?? {});
  if (zones.length) {
    const rooms = getDerived(v).rooms;
    const taken = new Map<string, MultiPolygon>();
    for (const z of [...zones].reverse()) {
      if (z.contour.length < 3) continue;
      const room = roomAt(rooms, interiorPoint(z.contour)) as NamedRoom | null;
      if (!room) continue;
      let mp = polygonClipping.intersection([ring(z.contour)], [ring(room.contour), ...room.holes.map(ring)]);
      const key = `${z.surface}:${room.key}`;
      const prev = taken.get(key);
      if (prev?.length) mp = polygonClipping.difference(mp, prev);
      if (!mp.length) continue;
      taken.set(key, prev?.length ? polygonClipping.union(prev, mp) : mp);
      const polys = mp.map((p) => p.map((r) => r.slice(0, -1).map(([x, y]) => ({ x, y }))));
      out.unshift({ zone: z, room, polys, area: areaOf(polys) });
    }
  }
  cache.set(v, out);
  return out;
}

const inPolys = (p: Point, polys: Point[][][]) => polys.some((poly) => pointInPolygon(p, poly[0]) && !poly.slice(1).some((h) => pointInPolygon(p, h)));

/** Перепад в точке относительно комнаты: пол — выше (+) / ниже (−), потолок — на сколько ниже. */
export function zoneDelta(v: Variant, p: Point, surface: LevelZone['surface']): number {
  if (!v.levelZones) return 0;
  return levelPieces(v).find((x) => x.zone.surface === surface && inPolys(p, x.polys))?.zone.delta ?? 0;
}

/** Отметка пола без отделки в точке (вне комнат — 0). */
export function floorBaseAt(v: Variant, p: Point): number {
  const room = roomAt(getDerived(v).rooms, p) as NamedRoom | null;
  return room ? roomFloorBase(v, room) + zoneDelta(v, p, 'floor') : 0;
}

/** Заданы ли уровни в комнате (иначе всё как раньше: пол 0, потолок по стенам). */
const leveled = (v: Variant, room: NamedRoom) => roomFloorBase(v, room) !== 0 || ownCeiling(v, room.labelId) !== undefined || levelPieces(v).some((x) => x.room.key === room.key);

/** Высота от пола до потолка под предметом — наименьшая по центру и углам; null — уровни здесь не заданы. */
export function clearHeightAt(v: Variant, f: Pick<FurnitureItem, 'x' | 'y' | 'width' | 'depth' | 'rotation'>): number | null {
  const room = roomAt(getDerived(v).rooms, f) as NamedRoom | null;
  if (!room || !leveled(v, room)) return null;
  const top = roomCeiling(v, room);
  // углы чуть внутрь: предмет вплотную к краю перепада ему не мешает
  const pts = [{ x: f.x, y: f.y }, ...footprint(f).map((q) => ({ x: f.x + (q.x - f.x) * 0.95, y: f.y + (q.y - f.y) * 0.95 }))];
  return top - Math.max(...pts.map((p) => zoneDelta(v, p, 'ceiling'))) - floorBaseAt(v, f);
}

/** Предмет не помещается по высоте под заданный потолок. */
export function heightIssues(v: Variant): FinishIssue[] {
  const out: FinishIssue[] = [];
  for (const f of Object.values(v.furniture)) {
    if (f.host) continue;
    const h = clearHeightAt(v, f);
    const top = f.elevation + f.height;
    if (h === null || top <= h + 1) continue;
    out.push({
      key: `ceil-${f.id}`,
      level: 'critical',
      message: `«${f.name}» не помещается по высоте: верх ${Math.round(top)} мм, от пола до потолка здесь ${Math.round(h)} мм.`,
      at: { x: f.x, y: f.y },
    });
  }
  return out;
}

export const signed = (n: number): string => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(Math.round(n))}`;

/** Подпись комнаты на плане: «пол +50 · потолок 2650» — только то, что задано. */
export function roomLevelText(v: Variant, room: NamedRoom): string {
  const base = roomFloorBase(v, room);
  const ceil = ownCeiling(v, room.labelId);
  return [base !== 0 ? `пол\u00a0${signed(base)}` : '', ceil !== undefined ? `потолок\u00a0${Math.round(ceil)}` : ''].filter(Boolean).join(' · ');
}

/** Подпись перепада: отметка от нуля; у пола приподнятой комнаты — ещё и разница с ней. */
export function levelPieceText(v: Variant, x: LevelPiece): string {
  if (x.zone.surface === 'ceiling') return `потолок ${Math.round(roomCeiling(v, x.room) - x.zone.delta)}`;
  const base = roomFloorBase(v, x.room);
  return `пол ${signed(base + x.zone.delta)}`;
}

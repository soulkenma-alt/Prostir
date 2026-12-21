// Операции с комнатами: метки, порядок, тип, «входит в состав», толщина стен комнаты.
import { computeWallGeometry } from '../geometry/walls/joints';
import { centroid, interiorPoint, pointInPolygon } from '../geometry/polygon';
import { DEFAULT_ZONE_NAME } from '../geometry/derived';
import { findRooms, roomAt, type Room, type WallSide } from '../geometry/walls/rooms';
import { dist } from '../geometry/vec';
import { findZones, hasZoneWalls } from '../geometry/walls/zones';
import { deleteWalls } from './ops';
import { uid } from './factory';
import { DEFAULT_ROOM_NAME, ROOM_TYPES, detectRoomType, typeRoomName, type RoomTypeId } from './roomTypes';
import type { Id, Point, RoomLabel, Variant, WallKind, ZoneLabel } from './types';

/**
 * У каждой комнаты должна быть метка (по ней хранится название, тип и порядок в списке).
 * Новые метки добавляются в конец ручного порядка, удалённые — убираются из него.
 */
export function ensureRoomLabels(v: Variant): Variant {
  const rooms = findRooms(v, computeWallGeometry(v));
  let roomLabels = v.roomLabels;
  const claimed = new Set<string>();
  for (const l of Object.values(roomLabels)) {
    const r = roomAt(rooms, l.anchor);
    if (r) claimed.add(r.key);
  }
  const fresh = rooms.filter((r) => !claimed.has(r.key)).sort((a, b) => a.labelPoint.y - b.labelPoint.y || a.labelPoint.x - b.labelPoint.x);
  if (fresh.length) {
    roomLabels = { ...roomLabels };
    for (const r of fresh) {
      const id = uid();
      roomLabels[id] = { id, name: DEFAULT_ROOM_NAME, anchor: r.labelPoint };
    }
  }
  const prev = v.roomOrder ?? [];
  const order = prev.filter((id) => roomLabels[id]);
  for (const id of Object.keys(roomLabels)) if (!order.includes(id)) order.push(id);
  const sameOrder = order.length === prev.length && order.every((x, i) => x === prev[i]);
  if (roomLabels === v.roomLabels && sameOrder) return v;
  return { ...v, roomLabels, roomOrder: order };
}

/**
 * У каждой зоны — своя метка (название «Зона», покрытие пола — позже). Метки без зоны удаляются,
 * метка стоит в точке подписи своей зоны (после правки стен переезжает вместе с зоной).
 */
export function ensureZoneLabels(v: Variant): Variant {
  const labels = v.zoneLabels ?? {};
  if (!hasZoneWalls(v)) return Object.keys(labels).length ? { ...v, zoneLabels: {} } : v;
  const g = computeWallGeometry(v);
  const zones = findZones(v, g, findRooms(v, g));
  const next: Record<Id, ZoneLabel> = {};
  const used = new Set<string>();
  let changed = false;
  for (const l of Object.values(labels)) {
    const z = zones.find((z) => !used.has(z.key) && roomAt([z], l.anchor));
    if (!z) {
      changed = true;
      continue;
    }
    used.add(z.key);
    if (dist(z.labelPoint, l.anchor) > 1) {
      next[l.id] = { ...l, anchor: z.labelPoint };
      changed = true;
    } else next[l.id] = l;
  }
  for (const z of zones) {
    if (used.has(z.key)) continue;
    const id = uid();
    next[id] = { id, name: DEFAULT_ZONE_NAME, anchor: z.labelPoint };
    changed = true;
  }
  return changed ? { ...v, zoneLabels: next } : v;
}

export function updateZoneLabel(v: Variant, labelId: Id, patch: Partial<ZoneLabel>): Variant {
  const l = v.zoneLabels?.[labelId];
  if (!l) return v;
  return { ...v, zoneLabels: { ...v.zoneLabels, [labelId]: { ...l, ...patch } } };
}

export function updateRoomLabel(v: Variant, labelId: Id, patch: Partial<RoomLabel>): Variant {
  const l = v.roomLabels[labelId];
  if (!l) return v;
  return { ...v, roomLabels: { ...v.roomLabels, [labelId]: { ...l, ...patch, id: labelId } } };
}

/** Переименование: тип подхватывается из названия, если узнаётся. */
export function renameRoomLabel(v: Variant, labelId: Id, name: string): Variant {
  const detected = detectRoomType(name);
  return updateRoomLabel(v, labelId, detected ? { name, type: detected } : { name });
}

/**
 * Смена типа. Название подставляется по типу, пока его не меняли вручную: «Кімната», пусто или название другого типа
 * (12.12.2026); своё название («Спальня мамы») остаётся.
 */
export function setRoomType(v: Variant, labelId: Id, type: RoomTypeId): Variant {
  const l = v.roomLabels[labelId];
  if (!l) return v;
  const cur = (l.name ?? '').trim();
  const auto = !cur || cur === DEFAULT_ROOM_NAME || ROOM_TYPES.some((t) => typeRoomName(t.id) === cur || t.name === cur);
  return updateRoomLabel(v, labelId, auto ? { type, name: typeRoomName(type) } : { type });
}

/** Ручной порядок: переставить метку на место index. */
export function moveRoomInOrder(v: Variant, labelId: Id, index: number): Variant {
  const order = (v.roomOrder ?? []).filter((id) => id !== labelId);
  order.splice(Math.max(0, Math.min(index, order.length)), 0, labelId);
  return { ...v, roomOrder: order };
}

export interface RoomWall {
  wallId: Id;
  kind: WallKind;
  /** Сторона стены, обращённая в комнату. */
  side: WallSide;
}

export interface SharedWall extends RoomWall {
  /** Метка соседней комнаты по другую сторону стены. */
  neighbor: Room;
}

/** Стены комнаты (по точке внутри): свои и общие с соседними комнатами. */
export function roomWalls(v: Variant, at: Point): { own: RoomWall[]; shared: SharedWall[] } {
  const rooms = findRooms(v, computeWallGeometry(v));
  const room = roomAt(rooms, at);
  if (!room) return { own: [], shared: [] };
  const own: RoomWall[] = [];
  const shared: SharedWall[] = [];
  const seen = new Set<Id>();
  for (const s of room.sides) {
    if (seen.has(s.wallId)) continue;
    seen.add(s.wallId);
    const w = v.walls[s.wallId];
    if (!w || w.kind === 'virtual') continue;
    const other: WallSide = s.side === 'max' ? 'min' : 'max';
    const neighbor = rooms.find((r) => r.key !== room.key && r.sides.some((x) => x.wallId === s.wallId && x.side === other));
    if (neighbor) shared.push({ wallId: s.wallId, kind: w.kind, side: s.side, neighbor });
    else own.push({ wallId: s.wallId, kind: w.kind, side: s.side });
  }
  return { own, shared };
}

/**
 * Новая толщина стен комнаты по типу. Если опорная линия стены — грань этой комнаты,
 * толщина уходит наружу и внутренние размеры комнаты не меняются.
 */
export function setRoomWallThickness(v: Variant, walls: RoomWall[], thickness: Partial<Record<WallKind, number>>): Variant {
  const next = { ...v.walls };
  let changed = false;
  for (const rw of walls) {
    const t = thickness[rw.kind];
    const w = next[rw.wallId];
    if (!w || t === undefined || !(t > 0) || w.thickness === t) continue;
    next[rw.wallId] = { ...w, thickness: t };
    changed = true;
  }
  return changed ? { ...v, walls: next } : v;
}

/**
 * Удалить комнату: её собственные стены (и условные границы), стены-обрубки внутри,
 * мебель, короба и название. Общие с соседними комнатами стены остаются.
 */
export function deleteRoom(v: Variant, at: Point): { variant: Variant; removedWalls: number } | null {
  const rooms = findRooms(v, computeWallGeometry(v));
  const room = roomAt(rooms, at);
  if (!room) return null;
  const own = new Set<Id>();
  for (const s of room.sides) {
    const other: WallSide = s.side === 'max' ? 'min' : 'max';
    const shared = rooms.some((r) => r.key !== room.key && r.sides.some((x) => x.wallId === s.wallId && x.side === other));
    if (!shared) own.add(s.wallId);
  }
  const inside = (p: Point) => pointInPolygon(p, room.contour);
  for (const w of Object.values(v.walls)) {
    if (own.has(w.id)) continue;
    const a = v.nodes[w.startNodeId];
    const b = v.nodes[w.endNodeId];
    if (a && b && inside({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })) own.add(w.id);
  }
  let next = deleteWalls(v, [...own]);
  const furniture = { ...next.furniture };
  for (const f of Object.values(furniture)) if (inside(f)) delete furniture[f.id];
  const boxes = { ...next.boxes };
  for (const b of Object.values(boxes)) if (inside(b.shape === 'rect' ? b : centroid(b.points))) delete boxes[b.id];
  const roomLabels = { ...next.roomLabels };
  for (const l of Object.values(roomLabels)) if (inside(l.anchor)) delete roomLabels[l.id];
  const levelZones = next.levelZones && Object.fromEntries(Object.entries(next.levelZones).filter(([, z]) => !inside(interiorPoint(z.contour))));
  next = { ...next, furniture, boxes, ...(levelZones ? { levelZones } : {}), roomLabels, roomOrder: (next.roomOrder ?? []).filter((id) => roomLabels[id]) };
  return { variant: next, removedWalls: own.size };
}

/**
 * Названия комнат после правки стен.
 * Разделение (перегородкой, границей): название и номер остаются у большей части, меньшая получает новую метку «Кімната».
 * Объединение (стену убрали): остаётся название большей из прежних комнат, остальные метки удаляются
 * (метки частей «входит в состав» не трогаем).
 */
export function relabelAfterEdit(before: Variant, after: Variant): Variant {
  const labels = Object.values(after.roomLabels);
  if (labels.length === 0) return after;
  const roomsB = findRooms(before, computeWallGeometry(before));
  const roomsA = findRooms(after, computeWallGeometry(after));
  const roomLabels = { ...after.roomLabels };
  let changed = false;

  // разделение: метка переезжает в большую часть
  for (const l of labels) {
    const rb = roomAt(roomsB, l.anchor);
    if (!rb) continue;
    const parts = roomsA.filter((r) => pointInPolygon(r.labelPoint, rb.contour));
    if (parts.length < 2) continue;
    const biggest = parts.reduce((a, b) => (b.area > a.area ? b : a));
    // уровень пола и потолка — у обеих частей прежней комнаты
    if (l.floorBase !== undefined || l.ceilingHeight !== undefined)
      for (const r of parts) {
        if (r.key === biggest.key || labels.some((x) => x.id !== l.id && roomAt([r], x.anchor))) continue;
        const id = uid();
        roomLabels[id] = { id, name: DEFAULT_ROOM_NAME, anchor: r.labelPoint, floorBase: l.floorBase, ceilingHeight: l.ceilingHeight };
        changed = true;
      }
    if (roomAt(roomsA, l.anchor)?.key === biggest.key) continue;
    roomLabels[l.id] = { ...l, anchor: biggest.labelPoint };
    changed = true;
  }

  // объединение: в одной комнате несколько меток из разных прежних комнат — остаётся метка большей
  const byRoom = new Map<string, { l: RoomLabel; area: number; from: string | null }[]>();
  for (const l of Object.values(roomLabels)) {
    if (l.partOf) continue;
    const ra = roomAt(roomsA, l.anchor);
    if (!ra) continue;
    const rb = roomAt(roomsB, l.anchor);
    const list = byRoom.get(ra.key) ?? [];
    list.push({ l, area: rb?.area ?? 0, from: rb?.key ?? null });
    byRoom.set(ra.key, list);
  }
  const heir = new Map<Id, Id>();
  for (const list of byRoom.values()) {
    if (list.length < 2 || new Set(list.map((x) => x.from)).size < 2) continue;
    list.sort((a, b) => b.area - a.area);
    for (const x of list.slice(1)) {
      delete roomLabels[x.l.id];
      heir.set(x.l.id, list[0].l.id);
      changed = true;
    }
  }
  if (!changed) return after;
  // части «входит в состав» удалённой метки переходят к оставшейся основной
  for (const l of Object.values(roomLabels)) {
    if (l.partOf && heir.has(l.partOf)) roomLabels[l.id] = { ...l, partOf: heir.get(l.partOf)! };
  }
  return { ...after, roomLabels, roomOrder: (after.roomOrder ?? []).filter((id) => roomLabels[id]) };
}

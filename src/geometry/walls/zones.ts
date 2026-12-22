// Зоны внутри комнаты (кухонная и гостиная в кухне-вітальні): границы зон — стены 'virtual' с zone.
// Комната ищется без границ зон, зоны — грани с ними; зона принадлежит комнате, в которой её точка подписи.
import type { Variant } from '../../model/types';
import type { WallGeometry } from './joints';
import { findRooms, roomAt, type Room } from './rooms';

export interface Zone extends Room {
  /** Ключ комнаты, в которую входит зона. */
  roomKey: string;
}

export const hasZoneWalls = (v: Variant) => Object.values(v.walls).some((w) => w.zone);

/** Зоны по комнатам: только комнаты, которые границы делят хотя бы на 2 части. */
export function findZones(v: Variant, g: WallGeometry, rooms: Room[]): Zone[] {
  if (!hasZoneWalls(v)) return [];
  const faces = findRooms(v, g, { zones: true });
  const byRoom = new Map<string, Zone[]>();
  for (const f of faces) {
    const r = roomAt(rooms, f.labelPoint);
    if (!r) continue;
    const list = byRoom.get(r.key) ?? [];
    list.push({ ...f, roomKey: r.key });
    byRoom.set(r.key, list);
  }
  return [...byRoom.values()].filter((l) => l.length >= 2).flat();
}

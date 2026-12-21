// Зоны отделки одним списком (разбор «Отделки», этап 3): участки и зоны пола, области стен (фартук, полоса, акцент), зоны потолка —
// с комнатой, поверхностью и площадью. Без React: из этого строится каталог «Зоны отделки» и тест.
import { ceilingInfo } from '../geometry/finish/ceiling';
import { getDerived } from '../geometry/derived';
import { areaRoom, floorPieces } from '../geometry/finish/floorFinish';
import { wallSideRooms } from '../geometry/walls/surfaces';
import { wallPieces } from '../geometry/finish/wallFinish';
import type { Id, Variant } from '../model/types';

export type ZoneSurface = 'floor' | 'walls' | 'ceiling';

export interface FinishZoneRow {
  id: Id;
  surface: ZoneSurface;
  /** Ключ комнаты (`NamedRoom.key`); нет — вне комнат. */
  roomKey: string | null;
  roomName: string;
  /** «Фартук», «Участок «Плитка у входа»», «Короб по периметру». */
  label: string;
  /** мм². */
  area: number;
  materialId?: Id;
  color?: string;
  /** Для перехода: пол — id покрытия, стена — стена и сторона, потолок — id потолка. */
  wall?: { wallId: Id; side: 'min' | 'max' };
  ceilingId?: Id;
}

export const SURFACE_NAMES: Record<ZoneSurface, string> = { floor: 'Пол', walls: 'Стены', ceiling: 'Потолок' };

export function finishZoneRows(v: Variant): FinishZoneRow[] {
  const d = getDerived(v);
  const out: FinishZoneRow[] = [];
  const pcs = floorPieces(v);
  for (const f of Object.values(v.finishes.floors)) {
    const t = f.target;
    if (t.kind === 'room') continue;
    const room = t.kind === 'area' ? areaRoom(v, t.contour) : d.rooms.find((r) => r.zones.some((z) => z.labelId === t.labelId));
    const zone = t.kind === 'zone' ? d.rooms.flatMap((r) => r.zones).find((z) => z.labelId === t.labelId) : undefined;
    out.push({
      id: f.id,
      surface: 'floor',
      roomKey: room?.key ?? null,
      roomName: room?.displayName ?? 'вне комнат',
      label: f.name ? `Участок «${f.name}»` : t.kind === 'zone' ? `Зона «${zone?.name ?? '?'}»` : 'Участок пола',
      area: pcs.filter((p) => p.finishId === f.id).reduce((s, p) => s + p.area, 0),
      materialId: f.materialId,
    });
  }
  const sides = wallSideRooms(v);
  const wp = wallPieces(v);
  for (const w of Object.values(v.finishes.walls)) {
    if (w.region.kind === 'full') continue;
    const room = sides.get(`${w.wallId}:${w.side}`)?.[0];
    out.push({
      id: w.id,
      surface: 'walls',
      roomKey: room?.key ?? null,
      roomName: room?.displayName ?? 'снаружи',
      label: w.apron ? 'Фартук' : w.region.kind === 'band' ? 'Полоса' : 'Акцентный участок',
      area: wp.get(w.id)?.area ?? 0,
      materialId: w.materialId,
      color: w.color,
      wall: { wallId: w.wallId, side: w.side },
    });
  }
  for (const c of Object.values(v.finishes.ceilings)) {
    const info = ceilingInfo(v, c);
    for (const z of c.zones ?? []) {
      const zi = info?.zones.find((x) => x.zone.id === z.id);
      out.push({
        id: z.id,
        surface: 'ceiling',
        roomKey: info?.room.key ?? null,
        roomName: info?.room.displayName ?? '?',
        label: `${z.name ?? 'Зона потолка'}${z.drop ? ` · −${z.drop} мм` : ''}`,
        area: zi?.area ?? 0,
        materialId: z.materialId,
        color: z.color,
        ceilingId: c.id,
      });
    }
  }
  return out;
}

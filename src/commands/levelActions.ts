// Уровни пола и потолка в «Проектировании» (20.12.2026): комната целиком и перепады внутри неё — с историей отмен.
import { getActiveVariant, uid } from '../model/factory';
import type { Id, LevelZone, Point, RoomLabel } from '../model/types';
import { contourAxis, planCorners, squareContour } from '../geometry/walls/contourSnap';
import { commitVariant, flash, useEditor } from '../store/editor';

const variant = () => getActiveVariant(useEditor.getState().project);

function withLabel(labelId: Id, key: 'floorBase' | 'ceilingHeight', value: number | undefined): Record<Id, RoomLabel> | null {
  const v = variant();
  const l = v.roomLabels[labelId];
  if (!l) return null;
  const next = { ...l };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return { ...v.roomLabels, [labelId]: next };
}

/** Отметка пола комнаты. Значение живёт в одном месте: прежнее из отделки этой комнаты убирается. */
export function setRoomFloorBase(labelId: Id, value: number | undefined): void {
  const v = variant();
  const roomLabels = withLabel(labelId, 'floorBase', value || undefined);
  if (!roomLabels) return;
  const floors = Object.fromEntries(
    Object.entries(v.finishes.floors).map(([id, f]) => {
      if (f.target.kind !== 'room' || f.target.labelId !== labelId || f.base === undefined) return [id, f];
      const { base: _b, ...rest } = f;
      return [id, rest];
    }),
  );
  commitVariant('Уровень пола', { ...v, roomLabels, finishes: { ...v.finishes, floors } });
}

/** Высота потолка комнаты от нуля; undefined — по высоте стен. */
export function setRoomCeiling(labelId: Id, value: number | undefined): void {
  const v = variant();
  const roomLabels = withLabel(labelId, 'ceilingHeight', value !== undefined && value > 0 ? value : undefined);
  if (!roomLabels) return;
  const ceilings = Object.fromEntries(
    Object.entries(v.finishes.ceilings).map(([id, c]) => {
      if (c.labelId !== labelId || c.height === undefined) return [id, c];
      const { height: _h, ...rest } = c;
      return [id, rest];
    }),
  );
  commitVariant('Высота потолка', { ...v, roomLabels, finishes: { ...v.finishes, ceilings } });
}

/** Типовой перепад новой зоны, мм: подиум +150, потолок ниже на 100. */
export const NEW_DELTA = { floor: 150, ceiling: 100 } as const;

export function addLevelZone(surface: LevelZone['surface'], contour: Point[]): Id {
  const v = variant();
  const id = uid();
  commitVariant(surface === 'floor' ? 'Перепад пола' : 'Перепад потолка', { ...v, levelZones: { ...v.levelZones, [id]: { id, surface, contour, delta: NEW_DELTA[surface] } } });
  return id;
}

export function updateLevelZone(id: Id, patch: Partial<Pick<LevelZone, 'name' | 'delta'>>): void {
  const v = variant();
  const z = v.levelZones?.[id];
  if (!z) return;
  commitVariant('Перепад уровня', { ...v, levelZones: { ...v.levelZones, [id]: { ...z, ...patch } } });
}

/** «Выровнять стороны»: почти ровные стороны контура — по осям комнаты. */
export function squareLevelZone(id: Id, room: Point[]): void {
  const v = variant();
  const z = v.levelZones?.[id];
  if (!z) return;
  const contour = squareContour(z.contour, planCorners(v, new Set([id])), contourAxis(room), 8);
  if (contour.every((p, i) => Math.hypot(p.x - z.contour[i].x, p.y - z.contour[i].y) < 0.5)) return flash('Стороны уже ровные');
  commitVariant('Выровнять перепад', { ...v, levelZones: { ...v.levelZones, [id]: { ...z, contour } } });
}

export function deleteLevelZone(id: Id): void {
  const v = variant();
  const levelZones = { ...v.levelZones };
  delete levelZones[id];
  commitVariant('Удаление перепада', { ...v, levelZones });
}

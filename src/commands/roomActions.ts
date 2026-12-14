// Действия с комнатами: порядок, тип, «входит в состав», поворот, толщина стен.
import { getDerived, type NamedRoom } from '../geometry/derived';
import { getActiveVariant } from '../model/factory';
import { finishRoomMove, prepareRoomMove, roomMoveCollides } from '../model/ops';
import {
  deleteRoom,
  moveRoomInOrder,
  renameRoomLabel,
  roomWalls,
  setRoomType,
  setRoomWallThickness,
  updateRoomLabel,
  updateZoneLabel,
  type RoomWall,
} from '../model/roomOps';
import type { RoomTypeId } from '../model/roomTypes';
import type { Id, WallKind } from '../model/types';
import { commitVariant, flash, setSelection, useEditor } from '../store/editor';
import { selectedRoom } from './actions';

const v = () => getActiveVariant(useEditor.getState().project);

function roomsLocked(): boolean {
  const l = useEditor.getState().project.layers.rooms;
  if (l.locked) flash('Слой «Комнаты» заблокирован');
  return l.locked;
}

function wallsLocked(): boolean {
  const l = useEditor.getState().project.layers.walls;
  if (l.locked) flash('Слой «Стены» заблокирован');
  return l.locked;
}

export function renameRoomAction(room: NamedRoom, name: string): void {
  const n = name.trim();
  if (!n || !room.labelId || n === room.name || roomsLocked()) return;
  commitVariant('Название комнаты', renameRoomLabel(v(), room.labelId, n));
}

export function setRoomTypeAction(room: NamedRoom, type: RoomTypeId): void {
  if (!room.labelId || roomsLocked()) return;
  commitVariant('Тип комнаты', setRoomType(v(), room.labelId, type));
}

export function setRoomPartOfAction(room: NamedRoom, parent: Id | null): void {
  if (!room.labelId || roomsLocked()) return;
  commitVariant('Входит в состав', updateRoomLabel(v(), room.labelId, { partOf: parent }));
}

/** Ручной порядок: переставить комнату на место index (в списке основных комнат). */
export function moveRoomTo(room: NamedRoom, index: number): void {
  if (!room.labelId) return;
  const s = useEditor.getState();
  if (s.project.settings.roomSort !== 'manual') {
    useEditor.setState({ project: { ...s.project, settings: { ...s.project.settings, roomSort: 'manual' } } });
  }
  // индекс в общем порядке меток: перед комнатой, которая сейчас стоит на месте index
  const mains = getDerived(v(), 'manual').rooms.filter((r) => !r.partOf && r.labelId);
  const target = mains[index];
  const order = v().roomOrder ?? [];
  const at = target?.labelId ? order.indexOf(target.labelId) : order.length;
  commitVariant('Порядок комнат', moveRoomInOrder(v(), room.labelId, at < 0 ? order.length : at));
}

/** Поворот комнаты вокруг её центра (с дверями, окнами, мебелью и коробами). */
export function rotateRoomBy(room: NamedRoom, deg: number): void {
  if (wallsLocked() || !deg) return;
  const plan = prepareRoomMove(v(), room.labelPoint);
  if (!plan) return;
  const t = { delta: { x: 0, y: 0 }, angle: deg };
  if (roomMoveCollides(plan, t)) {
    flash('После поворота комната налезет на другую — поворот отменён');
    return;
  }
  commitVariant('Поворот комнаты', finishRoomMove(plan, t));
  setSelection({ kind: 'room', point: room.labelPoint });
}

/**
 * Толщина стен комнаты по типу. Если у комнаты есть общие стены с соседями —
 * спрашиваем, какие из них тоже менять.
 */
export function applyRoomWallThickness(room: NamedRoom, thickness: Partial<Record<WallKind, number>>): void {
  if (wallsLocked()) return;
  const { own, shared } = roomWalls(v(), room.labelPoint);
  const relevant = (w: RoomWall) => thickness[w.kind] !== undefined;
  const ownWalls = own.filter(relevant);
  const sharedWalls = shared.filter(relevant);
  const run = (extra: RoomWall[]) => {
    const next = setRoomWallThickness(v(), [...ownWalls, ...extra], thickness);
    if (next === v()) {
      flash('Толщина стен уже такая');
      return;
    }
    commitVariant('Толщина стен комнаты', next);
  };
  if (sharedWalls.length === 0) {
    run([]);
    return;
  }
  // группируем общие стены по соседней комнате
  const rooms = getDerived(v(), useEditor.getState().project.settings.roomSort).rooms;
  const byNeighbor = new Map<string, { label: string; walls: RoomWall[] }>();
  for (const sw of sharedWalls) {
    const named = rooms.find((r) => r.key === sw.neighbor.key);
    const key = sw.neighbor.key;
    const entry = byNeighbor.get(key) ?? { label: named?.displayName ?? 'соседней комнатой', walls: [] };
    entry.walls.push(sw);
    byNeighbor.set(key, entry);
  }
  useEditor.setState({
    dialog: {
      kind: 'checklist',
      title: 'Общие стены',
      message: 'Часть стен этой комнаты — общие с соседними. Отметьте, какие тоже менять (у соседа изменится толщина этой стены).',
      items: [...byNeighbor].map(([key, e]) => ({ id: key, label: `Общая с «${e.label}» (${e.walls.length})`, checked: false })),
      confirmText: 'Применить',
      onConfirm: (ids) => run(ids.flatMap((id) => byNeighbor.get(id)?.walls ?? [])),
    },
  });
}

/** Смена толщины по умолчанию в настройках: предложить применить к выбранной комнате. */
export function offerApplyDefaultThickness(kind: WallKind, thickness: number): void {
  const target = selectedRoom();
  if (!target) return;
  const name = kind === 'bearing' ? 'несущих' : 'перегородок';
  useEditor.setState({
    dialog: {
      kind: 'confirm',
      title: 'Применить к комнате?',
      message: `Новая толщина ${name} — ${Math.round(thickness)} мм — будет у следующих стен. Применить и к стенам комнаты «${target.displayName}»?`,
      onConfirm: () => applyRoomWallThickness(target, { [kind]: thickness }),
    },
  });
}

/** Удалить комнату (с подтверждением): её стены, мебель, короба; общие с соседями стены остаются. */
export function deleteRoomAction(room: NamedRoom): void {
  if (wallsLocked()) return;
  useEditor.setState({
    dialog: {
      kind: 'confirm',
      title: 'Удалить комнату?',
      message: `Будут удалены стены комнаты «${room.displayName}», её двери и окна, мебель и короба внутри. Общие стены с соседними комнатами останутся. Отменить можно через Ctrl+Z.`,
      onConfirm: () => {
        const r = deleteRoom(v(), room.labelPoint);
        if (!r) return;
        commitVariant('Удаление комнаты', r.variant);
        setSelection({ kind: 'none' });
        if (r.removedWalls === 0) flash('Все стены комнаты общие с соседями — удалены только мебель и название');
      },
    },
  });
}

/** Название зоны внутри комнаты. */
export function renameZoneAction(labelId: Id, name: string): void {
  const v = getActiveVariant(useEditor.getState().project);
  const n = name.trim();
  if (!n || v.zoneLabels?.[labelId]?.name === n) return;
  commitVariant('Название зоны', updateZoneLabel(v, labelId, { name: n }));
}

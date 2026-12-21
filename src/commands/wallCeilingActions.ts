// Отделка стен и потолка (п. 53–54): назначить на сторону стены / всю стену / все стены комнаты / область,
// порядок слоёв, зоны и уровни потолка, декор — с историей отмен.
import type { NamedRoom } from '../geometry/derived';
import { insetPolygon } from '../geometry/finish/ceiling';
import { roomSurfaces, wallSideRooms } from '../geometry/walls/surfaces';
import { sideFrame } from '../geometry/finish/wallFinish';
import { getActiveVariant, uid } from '../model/factory';
import type { CeilingDecor, CeilingFinish, CeilingZone, WallFinish, WallLayout, WallRegion } from '../model/finish';
import { wallLayoutGroup } from '../geometry/finish/wallLayout';
import type { Id, Point, Variant } from '../model/types';
import { commitVariant, flash, useEditor, askConfirm } from '../store/editor';

const project = () => useEditor.getState().project;
const variant = () => getActiveVariant(project());

function locked(): boolean {
  const l = project().layers.finish;
  if (l?.locked) flash('Слой «Отделка» заблокирован');
  return !!l?.locked;
}

function commitWalls(label: string, walls: Record<Id, WallFinish>): void {
  const v = variant();
  commitVariant(label, { ...v, finishes: { ...v.finishes, walls } });
}

function commitCeilings(label: string, ceilings: Record<Id, CeilingFinish>): void {
  const v = variant();
  commitVariant(label, { ...v, finishes: { ...v.finishes, ceilings } });
}

/** Материал стен по умолчанию: ванная, санузел — плитка, остальное — краска. */
export const defaultWallMaterial = (roomType: string | undefined): Id => (roomType === 'bathroom' || roomType === 'toilet' ? 'std-wallTile' : 'std-paint');

const sideList = (wallId: Id, side: 'min' | 'max') => Object.values(variant().finishes.walls).filter((w) => w.wallId === wallId && w.side === side);

// ───────────── Стены ─────────────

/** Добавить отделку на сторону стены — поверх уже лежащих (order выше). */
export function addWallFinish(wallId: Id, side: 'min' | 'max', region: WallRegion, materialId?: Id, extra: Partial<WallFinish> = {}): Id | null {
  if (locked()) return null;
  const list = sideList(wallId, side);
  const id = uid();
  const order = list.length ? Math.max(...list.map((w) => w.order)) + 1 : 0;
  const w: WallFinish = { id, wallId, side, region, order, ...(materialId ? { materialId } : {}), ...extra };
  commitWalls('Отделка стены', { ...variant().finishes.walls, [id]: w });
  return id;
}

export function updateWallFinish(id: Id, patch: Partial<WallFinish>, label = 'Отделка стены'): void {
  if (locked()) return;
  const w = variant().finishes.walls[id];
  if (!w) return;
  const next: WallFinish = { ...w, ...patch, id };
  for (const k of Object.keys(patch) as (keyof WallFinish)[]) if (patch[k] === undefined) delete next[k];
  commitWalls(label, { ...variant().finishes.walls, [id]: next });
}

/**
 * Раскладка плитки на стене (14.12.2026): правка у этой отделки или у всех стен комнаты с той же плиткой (сетка общая — через углы).
 */
export function setWallLayout(id: Id, patch: Partial<WallLayout>, all: boolean, label = 'Раскладка плитки на стене'): void {
  if (locked()) return;
  const v = variant();
  const ids = all ? wallLayoutGroup(v, id).map((x) => x.id) : [id];
  const walls = { ...v.finishes.walls };
  for (const x of ids) {
    const w = walls[x];
    if (!w) continue;
    const layout: WallLayout = { ...(w.layout ?? { pattern: 'straight' }), ...patch };
    for (const k of Object.keys(patch) as (keyof WallLayout)[]) if (patch[k] === undefined) delete layout[k];
    walls[x] = { ...w, layout };
  }
  commitWalls(label, walls);
}

export function deleteWallFinish(id: Id): void {
  if (locked()) return;
  const walls = { ...variant().finishes.walls };
  delete walls[id];
  commitWalls('Удаление отделки стены', walls);
}

/** Выше / ниже среди отделок той же стороны (верхняя закрывает нижнюю). */
export function moveWallFinish(id: Id, dir: 1 | -1): void {
  if (locked()) return;
  const w = variant().finishes.walls[id];
  if (!w) return;
  const list = sideList(w.wallId, w.side).sort((a, b) => a.order - b.order);
  const i = list.findIndex((x) => x.id === id);
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  const other = list[j];
  commitWalls('Порядок отделки стены', { ...variant().finishes.walls, [id]: { ...w, order: other.order }, [other.id]: { ...other, order: w.order } });
}

/** «Основная» отделка участка — вся сторона или участок по длине (не полоса, не фартук): её заменяет назначение на стену / комнату. */
const isBase = (w: WallFinish, from: number, to: number): boolean => {
  if (w.apron) return false;
  if (w.region.kind === 'full') return true;
  if (w.region.kind !== 'column') return false;
  const a = Math.max(from, Math.min(w.region.from, w.region.to));
  const b = Math.min(to, Math.max(w.region.from, w.region.to));
  return b - a >= 0.9 * Math.abs(w.region.to - w.region.from);
};

/** Положить основную отделку на участок [from, to] стороны (замена прежней основной; полосы и фартуки остаются сверху). */
function baseOn(walls: Record<Id, WallFinish>, wallId: Id, side: 'min' | 'max', from: number, to: number, materialId: Id, color?: string, v: Variant = variant()): void {
  const f = sideFrame(v, wallId, side);
  if (!f) return;
  const list = Object.values(walls).filter((w) => w.wallId === wallId && w.side === side);
  for (const w of list) if (isBase(w, from, to)) delete walls[w.id];
  const whole = from <= f.from + 1 && to >= f.to - 1;
  const rest = Object.values(walls).filter((w) => w.wallId === wallId && w.side === side);
  const order = rest.length ? Math.min(...rest.map((w) => w.order)) - 1 : 0;
  const id = uid();
  walls[id] = { id, wallId, side, region: whole ? { kind: 'full' } : { kind: 'column', from, to }, order, materialId, ...(color ? { color } : {}) };
}

/** Вся стена: одна или обе стороны. */
export function applyToWall(wallId: Id, sides: ('min' | 'max')[], materialId: Id, color?: string): void {
  if (locked()) return;
  const walls = { ...variant().finishes.walls };
  for (const s of sides) {
    const f = sideFrame(variant(), wallId, s);
    if (f) baseOn(walls, wallId, s, f.from, f.to, materialId, color);
  }
  commitWalls(sides.length > 1 ? 'Отделка стены с обеих сторон' : 'Отделка стороны стены', walls);
}

/** Основная отделка нескольких стен одним действием: стороны, обращённые в комнаты (нет комнат — обе). */
export function applyToWalls(wallIds: Id[], materialId: Id, color?: string): number {
  if (locked()) return 0;
  const v = variant();
  const rooms = wallSideRooms(v);
  const walls = { ...v.finishes.walls };
  let n = 0;
  for (const id of wallIds) {
    const faced = (['min', 'max'] as const).filter((s) => rooms.get(`${id}:${s}`)?.length);
    for (const s of faced.length ? faced : (['min', 'max'] as const)) {
      const f = sideFrame(v, id, s);
      if (f) {
        baseOn(walls, id, s, f.from, f.to, materialId, color);
        n++;
      }
    }
  }
  if (n) commitWalls(`Отделка стен: ${wallIds.length}`, walls);
  return n;
}

/** Все стены комнаты (стороны, видимые из неё; участок — только в пределах комнаты). */
export function applyToRoomWalls(room: NamedRoom, materialId: Id, color?: string): number {
  if (locked()) return 0;
  const v = variant();
  const walls = { ...v.finishes.walls };
  let n = 0;
  for (const s of roomSurfaces(v, room).walls) {
    if (!s.wallId) continue;
    baseOn(walls, s.wallId, s.side, s.from, s.to, materialId, color);
    n++;
  }
  if (n) commitWalls('Отделка стен комнаты', walls);
  return n;
}

/** Отделки стен, видимые из комнаты (по сторонам и участкам комнаты). */
export function roomWallFinishes(room: NamedRoom): WallFinish[] {
  const v = variant();
  const surf = roomSurfaces(v, room).walls.filter((s) => s.wallId);
  return Object.values(v.finishes.walls).filter((w) =>
    surf.some((s) => {
      if (s.wallId !== w.wallId || s.side !== w.side) return false;
      if (w.region.kind === 'full' || w.region.kind === 'band') return true;
      const xs = w.region.kind === 'column' ? [w.region.from, w.region.to] : w.region.kind === 'rect' ? [w.region.x0, w.region.x1] : w.region.points.map((p) => p.x);
      return Math.max(...xs) > s.from + 1 && Math.min(...xs) < s.to - 1;
    }),
  );
}

// ───────────── Потолок ─────────────

const ceilingByLabel = (labelId: Id) => Object.values(variant().finishes.ceilings).find((c) => c.labelId === labelId);

/** Потолок комнаты: создать (материал по умолчанию — краска для потолка) или изменить. */
export function setCeiling(labelId: Id, patch: Partial<CeilingFinish>, label = 'Потолок'): Id | null {
  if (locked()) return null;
  const c = ceilingByLabel(labelId);
  const id = c?.id ?? uid();
  const next: CeilingFinish = { ...(c ?? { id, labelId, materialId: 'std-ceilingPaint' }), ...patch, id, labelId };
  for (const k of Object.keys(patch) as (keyof CeilingFinish)[]) if (patch[k] === undefined) delete next[k];
  commitCeilings(c ? label : 'Новый потолок', { ...variant().finishes.ceilings, [id]: next });
  return id;
}

/** Удалить отделку потолка целиком — вместе с зонами и декором (есть они — сначала вопрос). */
export function deleteCeiling(labelId: Id): void {
  if (locked()) return;
  const c = ceilingByLabel(labelId);
  if (!c) return;
  const run = () => {
    const ceilings = { ...variant().finishes.ceilings };
    delete ceilings[c.id];
    commitCeilings('Удаление отделки потолка', ceilings);
  };
  const z = c.zones?.length ?? 0;
  const d = c.decor?.length ?? 0;
  if (!z && !d) return run();
  askConfirm('Удалить отделку потолка?', `Удалятся основное покрытие${z ? `, зоны (${z})` : ''}${d ? `, декор (${d})` : ''}. Отменить — Ctrl+Z.\nОставить зоны и декор — «Снять основное покрытие».`, run, 'Удалить всё');
}

/** Снять только основное покрытие потолка: зоны и декор остаются (нет их — отделка потолка удаляется). */
export function clearCeilingMain(labelId: Id): void {
  if (locked()) return;
  const c = ceilingByLabel(labelId);
  if (!c) return;
  if (!c.zones?.length && !c.decor?.length) {
    const ceilings = { ...variant().finishes.ceilings };
    delete ceilings[c.id];
    return commitCeilings('Снято покрытие потолка', ceilings);
  }
  setCeiling(labelId, { materialId: undefined, color: undefined, coats: undefined }, 'Снято основное покрытие потолка');
}

function editZones(labelId: Id, label: string, fn: (z: CeilingZone[]) => CeilingZone[]): void {
  const c = ceilingByLabel(labelId);
  setCeiling(labelId, { zones: fn(c?.zones ?? []) }, label);
}

/** Зона потолка по контуру (инструмент «Зона потолка»). */
export function addCeilingZone(labelId: Id, contour: Point[], drop = 0): Id | null {
  if (locked()) return null;
  const id = uid();
  editZones(labelId, 'Зона потолка', (zs) => [...zs, { id, contour, drop }]);
  return id;
}

/** Короб по периметру комнаты: рамка шириной width, ниже основного на drop. */
export function addFrameZone(room: NamedRoom, width: number, drop: number): Id | null {
  if (locked() || !room.labelId) return null;
  const inner = insetPolygon(room.contour, width);
  if (!inner) {
    flash('Комната слишком узкая для короба такой ширины');
    return null;
  }
  const id = uid();
  editZones(room.labelId, 'Короб по периметру', (zs) => [...zs, { id, name: 'Короб по периметру', contour: room.contour, holes: [inner], drop, materialId: 'std-drywall' }]);
  return id;
}

export function updateCeilingZone(labelId: Id, zoneId: Id, patch: Partial<CeilingZone>): void {
  if (locked()) return;
  editZones(labelId, 'Зона потолка', (zs) =>
    zs.map((z) => {
      if (z.id !== zoneId) return z;
      const n = { ...z, ...patch };
      for (const k of Object.keys(patch) as (keyof CeilingZone)[]) if (patch[k] === undefined) delete n[k];
      return n;
    }),
  );
}

export function deleteCeilingZone(labelId: Id, zoneId: Id): void {
  if (locked()) return;
  editZones(labelId, 'Удаление зоны потолка', (zs) => zs.filter((z) => z.id !== zoneId));
}

export function addCeilingDecor(labelId: Id, d: Omit<CeilingDecor, 'id'>): void {
  if (locked()) return;
  const c = ceilingByLabel(labelId);
  setCeiling(labelId, { decor: [...(c?.decor ?? []), { ...d, id: uid() }] }, 'Декор потолка');
}

export function updateCeilingDecor(labelId: Id, id: Id, patch: Partial<CeilingDecor>): void {
  if (locked()) return;
  const c = ceilingByLabel(labelId);
  setCeiling(labelId, { decor: (c?.decor ?? []).map((d) => (d.id === id ? { ...d, ...patch } : d)) }, 'Декор потолка');
}

export function deleteCeilingDecor(labelId: Id, id: Id): void {
  if (locked()) return;
  const c = ceilingByLabel(labelId);
  setCeiling(labelId, { decor: (c?.decor ?? []).filter((d) => d.id !== id) }, 'Удаление декора потолка');
}

// ───────────── Несколько комнат сразу (11.12.2026) ─────────────

/** Все стены нескольких комнат одним материалом (и цветом) — одна запись в истории. */
export function wallsForRooms(rooms: NamedRoom[], materialId: Id, color?: string): number {
  if (locked() || !rooms.length) return 0;
  const v = variant();
  const walls = { ...v.finishes.walls };
  let n = 0;
  for (const room of rooms)
    for (const s of roomSurfaces(v, room).walls) {
      if (!s.wallId) continue;
      baseOn(walls, s.wallId, s.side, s.from, s.to, materialId, color);
      n++;
    }
  if (n) commitWalls(`Отделка стен: ${rooms.length} комн.`, walls);
  return n;
}

/** Без записи (стили интерьера): основная отделка всех стен комнаты в walls (полосы и фартуки остаются); число сторон. */
export function roomWallsInto(v: Variant, walls: Record<Id, WallFinish>, room: NamedRoom, materialId: Id, color?: string): number {
  let n = 0;
  for (const s of roomSurfaces(v, room).walls) {
    if (!s.wallId) continue;
    baseOn(walls, s.wallId, s.side, s.from, s.to, materialId, color, v);
    n++;
  }
  return n;
}

/** Потолок нескольких комнат одним материалом (и цветом); зоны и декор каждой комнаты остаются. */
export function ceilingForRooms(labelIds: Id[], materialId: Id, color?: string): number {
  if (locked() || !labelIds.length) return 0;
  const ceilings = { ...variant().finishes.ceilings };
  for (const labelId of labelIds) {
    const c = Object.values(ceilings).find((x) => x.labelId === labelId);
    const id = c?.id ?? uid();
    const next: CeilingFinish = { ...(c ?? { id, labelId }), id, labelId, materialId };
    if (color) next.color = color;
    else delete next.color;
    ceilings[id] = next;
  }
  commitCeilings(`Потолок: ${labelIds.length} комн.`, ceilings);
  return labelIds.length;
}

// Операции с проёмами и мебелью. Чистые функции: Variant → Variant.
import { boxPolygon } from '../geometry/walls/boxes';
import { catalogEntry, type CatalogItem } from './catalog';
import { uid } from './factory';
import { applyProfileToNew, type ResolvedProfile } from './sizeProfiles';
import { defaultCabinet } from './cabinet';
import { defaultSink } from './sink';
import type { DuctBox, FurnitureItem, Id, Opening, Point, Variant } from './types';

export function addOpening(v: Variant, o: Omit<Opening, 'id'>): { variant: Variant; id: Id } {
  const id = uid();
  return { variant: { ...v, openings: { ...v.openings, [id]: { ...o, id } } }, id };
}

export function updateOpening(v: Variant, id: Id, patch: Partial<Opening>): Variant {
  const o = v.openings[id];
  if (!o) return v;
  return { ...v, openings: { ...v.openings, [id]: { ...o, ...patch, id } } };
}

export function deleteOpenings(v: Variant, ids: Id[]): Variant {
  const openings = { ...v.openings };
  for (const id of ids) delete openings[id];
  return { ...v, openings };
}

/** Полная ширина блока (окно + балконная дверь). */
/** Название проёма: дверь, окно, проём (long — «Проём без двери»), отверстие, ниша. */
export function openingName(o: Pick<Opening, 'kind' | 'cut'>, long = false): string {
  if (o.kind === 'hole') return o.cut?.kind === 'recess' ? 'Ниша' : 'Отверстие';
  return o.kind === 'door' ? 'Дверь' : o.kind === 'window' ? 'Окно' : long ? 'Проём без двери' : 'Проём';
}

export function openingTotalWidth(o: Pick<Opening, 'kind' | 'width' | 'balconyDoor'> & { glazing?: Opening['glazing'] }): number {
  // с остеклением (21.12.2026) ширина — весь блок, двери внутри
  return o.width + (o.kind === 'window' && o.balconyDoor && !o.glazing ? o.balconyDoor.width : 0);
}

/** Новый предмет из каталога; с профилем — размеры и основание кухонных модулей по профилю (model/sizeProfiles.ts). */
export function furnitureFromCatalog(c: CatalogItem, at: Point, rotation = 0, profile?: ResolvedProfile): FurnitureItem {
  const f: FurnitureItem = {
    id: uid(),
    type: c.type,
    name: c.name,
    x: at.x,
    y: at.y,
    rotation,
    width: c.width,
    depth: c.depth,
    height: c.height,
    elevation: c.elevation,
    clearance: c.clearance,
    ...(c.tier ? { tier: c.tier } : {}),
    ...(c.cabinet ? { cabinet: structuredClone(c.cabinet) } : {}),
    // плитка «вида» (кресло без подлокотников, сушилка настенная…) — своя конфигурация семейства поверх записи каталога
    ...(c.param && c.param.config !== catalogEntry(c.type)?.param?.config ? { param: { family: c.param.family, config: c.param.config, v: {} } } : {}),
  };
  const g = profile ? applyProfileToNew(f, c, profile) : f;
  return withNewSink(g);
}

/**
 * Предмет, который ставят вручную (библиотека, «По одному», «В ряд от угла»): «Тумба под мойку» — без своей мойки (`sinkOff`),
 * мойку ставят отдельным предметом (можно одну на две тумбы) или назначают в панели. «Собрать кухню» берёт furnitureFromCatalog — с мойкой.
 */
export function manualFromCatalog(c: CatalogItem, at: Point, rotation = 0, profile?: ResolvedProfile): FurnitureItem {
  const f = furnitureFromCatalog(c, at, rotation, profile);
  const cab = f.type === 'kitchen-sink' ? f.cabinet : undefined;
  if (!cab) return f;
  const { sink: _s, ...rest } = cab;
  void _s;
  return { ...f, cabinet: { ...rest, sinkOff: true } };
}

/** Новая «Тумба под мойку» — сразу с мойкой (чаша и смеситель видны в 3D и без столешницы), под мойкой — царги. */
function withNewSink(f: FurnitureItem): FurnitureItem {
  if (f.type !== 'kitchen-sink') return f;
  const c = f.cabinet ?? defaultCabinet(f);
  if (c.sink) return f;
  return { ...f, cabinet: { ...c, sink: defaultSink(f.width), ...(c.topKind === 'full' ? { topKind: 'rails' as const } : {}) } };
}

export function addFurniture(v: Variant, items: FurnitureItem[]): Variant {
  const furniture = { ...v.furniture };
  for (const f of items) furniture[f.id] = f;
  return { ...v, furniture };
}

export function updateFurniture(v: Variant, ids: Id[], patch: Partial<FurnitureItem>): Variant {
  const furniture = { ...v.furniture };
  for (const id of ids) if (furniture[id]) furniture[id] = { ...furniture[id], ...patch, id };
  return { ...v, furniture };
}

export function deleteFurniture(v: Variant, ids: Id[]): Variant {
  const furniture = { ...v.furniture };
  for (const id of ids) delete furniture[id];
  return { ...v, furniture };
}

/** Поворот вокруг центра каждого предмета. */
export function rotateFurniture(v: Variant, ids: Id[], deltaDeg: number): Variant {
  const furniture = { ...v.furniture };
  for (const id of ids) {
    const f = furniture[id];
    if (f) furniture[id] = { ...f, rotation: normDeg(f.rotation + deltaDeg) };
  }
  return { ...v, furniture };
}

/** Поворот группы вокруг общей точки c (взаимное расположение сохраняется); один предмет — вокруг своего центра. */
export function rotateFurnitureAround(v: Variant, ids: Id[], deltaDeg: number, c: { x: number; y: number }): Variant {
  const r = (deltaDeg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const furniture = { ...v.furniture };
  for (const id of ids) {
    const f = furniture[id];
    if (!f) continue;
    const dx = f.x - c.x;
    const dy = f.y - c.y;
    const round = (n: number) => Math.round(n * 1e6) / 1e6;
    furniture[id] = { ...f, x: round(c.x + dx * cos - dy * sin), y: round(c.y + dx * sin + dy * cos), rotation: round(normDeg(f.rotation + deltaDeg)) };
  }
  return { ...v, furniture };
}

/** Копии предметов со сдвигом; возвращает id копий. */
export function duplicateFurniture(v: Variant, ids: Id[], shift: Point): { variant: Variant; ids: Id[] } {
  const copies: FurnitureItem[] = [];
  const newIds = new Map(ids.filter((id) => v.furniture[id]).map((id) => [id, uid()]));
  for (const id of ids) {
    const f = v.furniture[id];
    if (f) copies.push(rehostCopy({ ...f, id: newIds.get(id)!, x: f.x + shift.x, y: f.y + shift.y }, newIds));
  }
  return { variant: addFurniture(v, regroupCopies(copies)), ids: copies.map((c) => c.id) };
}

/**
 * Группы у копий: предметы одной группы, скопированные вместе, — новая группа (копия комплекта — отдельный комплект);
 * скопированный в одиночку — без группы.
 */
export function regroupCopies(copies: FurnitureItem[]): FurnitureItem[] {
  const count = new Map<Id, number>();
  for (const f of copies) if (f.groupId) count.set(f.groupId, (count.get(f.groupId) ?? 0) + 1);
  const fresh = new Map([...count].filter(([, n]) => n > 1).map(([g]) => [g, uid()]));
  return copies.map((f) => {
    if (!f.groupId) return f;
    const g = fresh.get(f.groupId);
    if (g) return { ...f, groupId: g };
    const { groupId: _g, ...rest } = f;
    void _g;
    return rest;
  });
}

/** Все предметы группы того же предмета (без группы — он сам). */
export function groupMembers(v: Pick<Variant, 'furniture'>, id: Id): Id[] {
  const g = v.furniture[id]?.groupId;
  if (!g) return [id];
  return Object.values(v.furniture)
    .filter((f) => f.groupId === g)
    .map((f) => f.id);
}

/** Сгруппировать (новая постоянная группа) или разгруппировать предметы. */
export function setGroup(v: Variant, ids: Id[], group: boolean): Variant {
  const g = group && ids.length > 1 ? uid() : undefined;
  const furniture = { ...v.furniture };
  for (const id of ids) {
    const f = furniture[id];
    if (!f) continue;
    if (g) furniture[id] = { ...f, groupId: g };
    else {
      const { groupId: _g, ...rest } = f;
      void _g;
      furniture[id] = rest;
    }
  }
  return { ...v, furniture };
}

/**
 * Копия встроенной техники: копировали и шкаф — техника встаёт в ту же нишу копии шкафа (ниши внутри шкафа те же);
 * шкаф не копировали — техника без привязки (иначе она уехала бы в нишу исходного шкафа).
 */
export function rehostCopy(f: FurnitureItem, newIds: Map<Id, Id>): FurnitureItem {
  if (!f.host) return f;
  const cab = newIds.get(f.host.cabinetId);
  if (cab) return { ...f, host: { ...f.host, cabinetId: cab } };
  const { host: _h, ...rest } = f;
  void _h;
  return rest;
}

export function normDeg(d: number): number {
  const r = ((d % 360) + 360) % 360;
  return Math.abs(r - 360) < 1e-9 ? 0 : r;
}

export function addBox(v: Variant, b: Omit<DuctBox, 'id'>): { variant: Variant; id: Id } {
  const id = uid();
  return { variant: { ...v, boxes: { ...v.boxes, [id]: { ...b, id } } }, id };
}

export function updateBoxes(v: Variant, ids: Id[], patch: Partial<DuctBox>): Variant {
  const boxes = { ...v.boxes };
  for (const id of ids) if (boxes[id]) boxes[id] = { ...boxes[id], ...patch, id };
  return { ...v, boxes };
}

export function deleteBoxes(v: Variant, ids: Id[]): Variant {
  const boxes = { ...v.boxes };
  for (const id of ids) delete boxes[id];
  return { ...v, boxes };
}

/** Сдвиг коробов (у произвольного — всех точек). */
export function translateBoxes(v: Variant, ids: Id[], d: Point): Variant {
  const boxes = { ...v.boxes };
  for (const id of ids) {
    const b = boxes[id];
    if (b) boxes[id] = { ...b, x: b.x + d.x, y: b.y + d.y, points: b.points.map((p) => ({ x: p.x + d.x, y: p.y + d.y })) };
  }
  return { ...v, boxes };
}

/**
 * Короб, стоящий в углу (вершина короба совпадает с узлом стен), едет вместе с этим углом,
 * когда стены правят (длина, перенос узла или стены).
 */
export function followBoxes(before: Variant, after: Variant): Variant {
  let boxes: Variant['boxes'] | null = null;
  for (const b of Object.values(after.boxes ?? {})) {
    if (before.boxes?.[b.id] !== b) continue; // короб уже двигали в этой правке
    const poly = boxPolygon(b);
    let shift: Point | null = null;
    for (const n of Object.values(before.nodes)) {
      if (!poly.some((p) => Math.hypot(p.x - n.x, p.y - n.y) < 2)) continue;
      const m = after.nodes[n.id];
      if (!m) continue;
      shift = { x: m.x - n.x, y: m.y - n.y };
      break;
    }
    if (!shift || Math.hypot(shift.x, shift.y) < 1e-6) continue;
    boxes ??= { ...after.boxes };
    boxes[b.id] = { ...b, x: b.x + shift.x, y: b.y + shift.y, points: b.points.map((p) => ({ x: p.x + shift!.x, y: p.y + shift!.y })) };
  }
  return boxes ? { ...after, boxes } : after;
}

/**
 * Поставить проём на заданное расстояние от угла (до ближнего края проёма).
 * which: от угла у начала грани (start) или у конца (end). Проём не выходит за участок стены.
 */
export function setOpeningEdgeDistance(v: Variant, id: Id, which: 'start' | 'end', mm: number, f0: number, f1: number): Variant {
  const o = v.openings[id];
  if (!o || !(mm >= 0)) return v;
  const total = openingTotalWidth(o);
  const s0 = which === 'start' ? f0 + mm : f1 - mm - total;
  const clamped = Math.min(Math.max(s0, f0), Math.max(f0, f1 - total));
  return updateOpening(v, id, { offset: clamped + total / 2 });
}

// Полное дерево секций (ТЗ «Мебель → Кухня» v1.1, §6): зона секции может делиться по вертикали на колонки
// (зона «split»), у каждой колонки — свои зоны снизу вверх, и любая из них может делиться дальше.
// Деление по горизонтали — это зоны колонки (вставка ящика/двери в колонку). Фасады и наполнение у каждой зоны свои,
// id существующих зон при вставке/удалении/делении не меняются. Только данные — без React, Konva, three.
import { frameOf, sectionSpans, type CabinetSpec, type ZoneCol, type ZoneKind, type ZoneSpec } from './cabinet';
import { uid } from './factory';
import type { FurnitureItem, Id } from './types';

type Size = Pick<FurnitureItem, 'width' | 'depth' | 'height'>;

/** Наименьшая ширина фасада колонки, мм (ограничение интерфейса, §6.3). */
export const COL_MIN = 100;
/** Код ошибки переполнения (§6.3, §16.3). */
export const SECTION_OVERFLOW = 'SECTION_OVERFLOW';

export interface ColBox {
  col: ZoneCol;
  /** Фасадный диапазон колонки слева направо от левого края фасада секции, мм. */
  x0: number;
  x1: number;
}

/** Ширины колонок: заданные — как есть, «авто» делят остаток; между колонками — зазор фасадов. */
export function colLayout(cols: ZoneCol[], W: number, gap: number): { boxes: ColBox[]; free: number } {
  const fixed = cols.reduce((s, c) => s + (c.width ?? 0), 0);
  const autos = cols.filter((c) => c.width === null).length;
  const rest = W - fixed - gap * Math.max(0, cols.length - 1);
  const autoW = autos ? rest / autos : 0;
  const boxes: ColBox[] = [];
  let x = 0;
  for (const col of cols) {
    const w = col.width ?? autoW;
    boxes.push({ col, x0: x, x1: x + w });
    x += w + gap;
  }
  return { boxes, free: autos ? Math.min(0, rest) : rest };
}

/** Ширина фасада секции i (накладные фасады перекрывают боковины и половину перегородок) — как в cabinetParts. */
export function sectionFrontW(f: Size, c: CabinetSpec, i: number): number {
  const fr = frameOf(f, c);
  const spans = sectionSpans(c, fr);
  const sp = spans[i];
  if (!sp) return 0;
  const t = c.body;
  const x0 = (i === 0 ? -fr.W / 2 : sp.x0 - t / 2) + c.gap / 2;
  const x1 = (i === spans.length - 1 ? fr.W / 2 : sp.x1 + t / 2) - c.gap / 2;
  return x1 - x0;
}

const MIN_H: Record<ZoneKind, number> = { drawer: 60, door: 100, flap: 100, open: 20, niche: 100, blind: 50, split: 60 };
const NAMES: Record<ZoneKind, string> = { drawer: 'ящик', door: 'дверь', flap: 'откидной', open: 'открытая часть', niche: 'ниша', blind: 'глухая панель', split: 'колонки' };

function stackHeights(zones: ZoneSpec[], H: number, gap: number) {
  const fixed = zones.reduce((s, z) => s + (z.height ?? 0), 0);
  const autos = zones.filter((z) => z.height === null).length;
  const rest = H - fixed - gap * Math.max(0, zones.length - 1);
  const autoH = autos ? rest / autos : 0;
  return { hs: zones.map((z) => z.height ?? autoH), free: autos ? Math.min(0, rest) : rest };
}

/**
 * Ошибка дерева зон: колонки не помещаются по ширине, зоны колонки — по высоте, фасад меньше минимума.
 * Заданные размеры не подгоняются молча — переполнение даёт ошибку (§6.3). null — всё помещается.
 */
export function treeError(zones: ZoneSpec[], H: number, W: number, gap: number): string | null {
  const { hs } = stackHeights(zones, H, gap);
  for (const [i, z] of zones.entries()) {
    if (z.kind !== 'split' || !z.cols?.length) continue;
    const L = colLayout(z.cols, W, gap);
    if (L.free < -0.5) return `Колонки не помещаются по ширине: не хватает ${Math.round(-L.free)} мм (${SECTION_OVERFLOW})`;
    if (L.free > 0.5) return `Колонки: не занято ${Math.round(L.free)} мм по ширине`;
    for (const b of L.boxes) {
      const w = b.x1 - b.x0;
      if (w < COL_MIN - 0.5) return `Колонка ${Math.round(w)} мм — уже ${COL_MIN} мм (${SECTION_OVERFLOW})`;
      const S = stackHeights(b.col.zones, hs[i], gap);
      if (S.free < -0.5) return `Зоны колонки не помещаются: не хватает ${Math.round(-S.free)} мм (${SECTION_OVERFLOW})`;
      if (S.free > 0.5) return `Колонка: не занято ${Math.round(S.free)} мм по высоте`;
      const low = b.col.zones.findIndex((q, k) => S.hs[k] < MIN_H[q.kind] - 0.5);
      if (low >= 0) return `${NAMES[b.col.zones[low].kind]} в колонке: ${Math.round(S.hs[low])} мм — меньше ${MIN_H[b.col.zones[low].kind]} мм (${SECTION_OVERFLOW})`;
      const inner = treeError(b.col.zones, hs[i], w, gap);
      if (inner) return inner;
    }
  }
  return null;
}

/** Все зоны дерева (с вложенными), в порядке обхода. */
export function treeZones(zones: ZoneSpec[]): ZoneSpec[] {
  return zones.flatMap((z) => [z, ...(z.cols ? z.cols.flatMap((c) => treeZones(c.zones)) : [])]);
}

/** Где зона: список, в котором она лежит, и колонка-хозяин (нет — верхний уровень секции). */
export function findZone(zones: ZoneSpec[], id: Id, col: ZoneCol | null = null, split: ZoneSpec | null = null): { zone: ZoneSpec; list: ZoneSpec[]; col: ZoneCol | null; split: ZoneSpec | null } | null {
  for (const z of zones) {
    if (z.id === id) return { zone: z, list: zones, col, split };
    for (const c of z.cols ?? []) {
      const r = findZone(c.zones, id, c, z);
      if (r) return r;
    }
  }
  return null;
}

/** Колонка по id и её зона «split». */
export function findCol(zones: ZoneSpec[], colId: Id): { col: ZoneCol; split: ZoneSpec } | null {
  for (const z of zones)
    for (const c of z.cols ?? []) {
      if (c.id === colId) return { col: c, split: z };
      const r = findCol(c.zones, colId);
      if (r) return r;
    }
  return null;
}

/** Заменить зону (по id) в дереве; fn → null — удалить. */
export function mapZone(zones: ZoneSpec[], id: Id, fn: (z: ZoneSpec) => ZoneSpec | ZoneSpec[] | null): ZoneSpec[] {
  const out: ZoneSpec[] = [];
  for (const z of zones) {
    if (z.id === id) {
      const r = fn(z);
      if (r) out.push(...(Array.isArray(r) ? r : [r]));
      continue;
    }
    out.push(z.cols ? { ...z, cols: z.cols.map((c) => ({ ...c, zones: mapZone(c.zones, id, fn) })) } : z);
  }
  return out;
}

/** Заменить колонку (по id); fn → null — удалить колонку. */
export function mapCol(zones: ZoneSpec[], colId: Id, fn: (c: ZoneCol) => ZoneCol | null): ZoneSpec[] {
  return zones.map((z) => {
    if (!z.cols) return z;
    const cols = z.cols.flatMap((c) => {
      if (c.id === colId) {
        const r = fn(c);
        return r ? [r] : [];
      }
      return [{ ...c, zones: mapCol(c.zones, colId, fn) }];
    });
    return { ...z, cols };
  });
}

/** Новая зона того же назначения (дверь — одна створка), с новым id и «авто» высотой. */
function sibling(z: ZoneSpec, newId: () => Id, opening?: ZoneSpec['opening']): ZoneSpec {
  const base: ZoneSpec = { id: newId(), kind: z.kind === 'niche' || z.kind === 'split' ? 'door' : z.kind, height: null };
  if (base.kind === 'door') return { ...base, doors: 1, opening: opening ?? 'right' };
  if (base.kind === 'flap') return { ...base, opening: z.opening ?? 'up' };
  if (base.kind === 'drawer') return { ...base, fill: z.fill ?? 'none' };
  return base;
}

/**
 * «Разделить по вертикали»: зона становится колонками (n ≥ 2). Сама зона (её id, фасад, наполнение) — в первой колонке,
 * остальные — новые зоны того же назначения. Двустворчатая дверь → две одностворчатые (левая и правая).
 */
export function splitVertical(zones: ZoneSpec[], id: Id, n = 2, newId: () => Id = uid): ZoneSpec[] | { error: string } {
  const at = findZone(zones, id);
  if (!at) return { error: 'Зона не найдена' };
  const z = at.zone;
  if (z.kind === 'niche') return { error: 'Нишу под технику делить нельзя — её размер задаёт прибор' };
  if (z.kind === 'split') return { error: 'Зона уже разделена — добавьте колонку' };
  const first: ZoneSpec = { ...z, height: null, lock: undefined, ...(z.kind === 'door' ? { doors: 1 as const, opening: 'left' as const, doorSplit: undefined } : {}) };
  const cols: ZoneCol[] = [{ id: newId(), width: null, zones: [first] }];
  for (let k = 1; k < n; k++) cols.push({ id: newId(), width: null, zones: [sibling(z, newId, 'right')] });
  return mapZone(zones, id, () => ({ id: newId(), kind: 'split', height: z.height, ...(z.lock ? { lock: true } : {}), cols }));
}

/** «Разделить по горизонтали» (вложенная зона или зона колонки): зона делится на две по высоте — над ней новая того же вида. */
export function splitHorizontal(zones: ZoneSpec[], id: Id, newId: () => Id = uid): ZoneSpec[] | { error: string } {
  const at = findZone(zones, id);
  if (!at) return { error: 'Зона не найдена' };
  if (!at.col) return { error: 'Зоны секции делятся по высоте вставкой («＋ вставить выше/ниже»)' };
  const z = at.zone;
  if (z.kind === 'split') return { error: 'Разделите одну из колонок' };
  return mapZone(zones, id, () => [{ ...z, height: null, lock: undefined }, sibling(z, newId, z.opening)]);
}

/** Добавить колонку слева/справа от колонки (новая — дверь, «авто» ширина). */
export function addColumn(zones: ZoneSpec[], colId: Id, side: 'left' | 'right', kind: ZoneKind = 'door', newId: () => Id = uid): ZoneSpec[] | { error: string } {
  const at = findCol(zones, colId);
  if (!at) return { error: 'Колонка не найдена' };
  const zone = sibling({ id: '', kind, height: null }, newId, side === 'left' ? 'left' : 'right');
  const col: ZoneCol = { id: newId(), width: null, zones: [zone] };
  return mapZone(zones, at.split.id, (s) => {
    const i = s.cols!.findIndex((c) => c.id === colId);
    const cols = [...s.cols!];
    cols.splice(side === 'left' ? i : i + 1, 0, col);
    return { ...s, cols };
  });
}

/** Вставить зону в колонку на место at (снизу вверх) — деление колонки по горизонтали. Высота — заданная или «авто». */
export function insertInColumn(zones: ZoneSpec[], colId: Id, at: number, kind: ZoneKind, height: number | null = null, newId: () => Id = uid): ZoneSpec[] | { error: string } {
  if (kind === 'niche' || kind === 'split') return { error: 'В колонку — ящик, дверь, откидной, открытая часть или глухая панель' };
  if (!findCol(zones, colId)) return { error: 'Колонка не найдена' };
  const z = { ...sibling({ id: '', kind, height: null }, newId, 'left'), height };
  return mapCol(zones, colId, (c) => {
    const list = [...c.zones];
    list.splice(Math.max(0, Math.min(at, list.length)), 0, z);
    return { ...c, zones: list };
  });
}

/**
 * Удалить зону из колонки: соседние остаются как были (ящик не превращается в дверь, §6.1). Колонка без зон
 * удаляется; осталась одна колонка с одной зоной — деление снимается (зона занимает место «split»).
 */
export function removeInTree(zones: ZoneSpec[], id: Id): ZoneSpec[] | { error: string } {
  const at = findZone(zones, id);
  if (!at) return { error: 'Зона не найдена' };
  if (!at.col || !at.split) return { error: 'Зону секции удаляют в списке зон' };
  const col = at.col;
  const split = at.split;
  let next = mapZone(zones, id, () => null);
  // освободившееся место — соседу в колонке («авто»), чтобы колонка не осталась с дырой
  if (col.zones.length > 1) {
    const rest = col.zones.filter((z) => z.id !== id);
    if (!rest.some((z) => z.height === null)) {
      const tgt = rest.find((z) => !z.lock) ?? rest[0];
      next = mapZone(next, tgt.id, (z) => ({ ...z, height: null }));
    }
    return next;
  }
  // колонка опустела — убрать её; ширина уходит соседям («авто»)
  next = mapCol(next, col.id, () => null);
  const s = findZone(next, split.id)!.zone;
  if (s.cols!.length === 1 && s.cols![0].zones.length === 1) return unsplit(next, s.id);
  if (!s.cols!.some((c) => c.width === null)) next = mapCol(next, s.cols![s.cols!.length - 1].id, (c) => ({ ...c, width: null }));
  return next;
}

/** Снять деление: остаётся первая зона первой колонки на месте «split» (высота и замок «split»). */
export function unsplit(zones: ZoneSpec[], splitId: Id): ZoneSpec[] {
  return mapZone(zones, splitId, (s) => {
    const z = s.cols?.[0]?.zones[0];
    if (!z) return { id: s.id, kind: 'door', height: s.height, doors: 1, opening: 'left' };
    const { cols: _c, ...rest } = z.kind === 'split' ? { ...z, cols: undefined } : z;
    return { ...rest, ...(z.kind === 'split' ? { kind: 'door' as const, doors: 1 as const, opening: 'left' as const } : {}), height: s.height, ...(s.lock ? { lock: true } : { lock: undefined }) };
  });
}

/** Ширина колонки (null — «авто») и замок. */
export function setColWidth(zones: ZoneSpec[], colId: Id, width: number | null, lock?: boolean): ZoneSpec[] {
  return mapCol(zones, colId, (c) => ({ ...c, width, ...(lock !== undefined ? { lock } : {}) }));
}

/**
 * Высота зоны в колонке с закреплением: остальные «авто» берут остаток; если «авто» нет — их высоты (незакреплённые)
 * становятся «авто». Не помещается — ошибка, не скрытая подгонка (§6.3).
 */
export function setColZoneHeight(zones: ZoneSpec[], id: Id, height: number, lock = true): ZoneSpec[] {
  const at = findZone(zones, id);
  if (!at?.col) return mapZone(zones, id, (z) => ({ ...z, height, lock }));
  const others = at.col.zones.filter((z) => z.id !== id);
  const needAuto = !others.some((z) => z.height === null);
  let next = mapZone(zones, id, (z) => ({ ...z, height, ...(lock ? { lock: true } : { lock: undefined }) }));
  if (needAuto) for (const o of others) if (!o.lock) next = mapZone(next, o.id, (z) => ({ ...z, height: null }));
  return next;
}

/** Изменить зону дерева (тип фасада, открывание, створки, наполнение). */
export function patchInTree(zones: ZoneSpec[], id: Id, patch: Partial<ZoneSpec>): ZoneSpec[] {
  return mapZone(zones, id, (z) => ({ ...z, ...patch }));
}

// Мебель при перепланировке (ТЗ 29.11.2026, п. 17): статус предмета относительно исходной планировки
// (`Project.baselineVariantId`). Варианты копируются с теми же id мебели — статус считается сам, без ручных пометок:
// есть в исходной и стоит на месте — остаётся; сдвинут / повёрнут — переносится; был, а в варианте нет — удаляется;
// нет в исходной — новый. Перенос мебели — отдельно от демонтажа стен (rebuildDiff). Без React и Konva.
import type { FurnitureItem, Id, Variant } from './types';

export type FurnStatus = 'keep' | 'move' | 'remove' | 'new';

export const FURN_STATUS_NAMES: Record<FurnStatus, string> = {
  keep: 'Существующая — остаётся',
  move: 'Существующая — переносится',
  remove: 'Удаляется',
  new: 'Новая',
};
export const FURN_STATUSES: FurnStatus[] = ['keep', 'move', 'remove', 'new'];

/** Сдвиг меньше 5 мм и поворот меньше 0,5° — «на месте» (округления при правке). */
const MOVE_EPS = 5;
const TURN_EPS = 0.5;

export interface FurnDiff {
  /** Статус предметов варианта (keep / move / new). */
  status: Record<Id, Exclude<FurnStatus, 'remove'>>;
  /** Предметы исходной, которых в варианте нет (в т.ч. убранные в «не размещённые»). */
  removed: FurnitureItem[];
  /** Где стоял перенесённый предмет в исходной. */
  from: Record<Id, FurnitureItem>;
  counts: Record<FurnStatus, number>;
}

const turn = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

/** Перенесён ли предмет: положение, поворот или уровень от пола. */
export function furnitureMoved(a: Pick<FurnitureItem, 'x' | 'y' | 'rotation' | 'elevation'>, b: Pick<FurnitureItem, 'x' | 'y' | 'rotation' | 'elevation'>): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) >= MOVE_EPS || turn(a.rotation, b.rotation) >= TURN_EPS || Math.abs(a.elevation - b.elevation) >= MOVE_EPS;
}

const cache = new WeakMap<Variant, WeakMap<Variant, FurnDiff>>();

export function furnitureDiff(base: Variant, plan: Variant): FurnDiff {
  const hit = cache.get(base)?.get(plan);
  if (hit) return hit;
  const status: FurnDiff['status'] = {};
  const from: FurnDiff['from'] = {};
  const counts: FurnDiff['counts'] = { keep: 0, move: 0, remove: 0, new: 0 };
  for (const f of Object.values(plan.furniture)) {
    const b = base.furniture[f.id];
    const s = !b ? 'new' : furnitureMoved(b, f) ? 'move' : 'keep';
    status[f.id] = s;
    if (s === 'move') from[f.id] = b!;
    counts[s]++;
  }
  const removed = Object.values(base.furniture).filter((b) => !plan.furniture[b.id]);
  counts.remove = removed.length;
  const d = { status, removed, from, counts };
  let m = cache.get(base);
  if (!m) cache.set(base, (m = new WeakMap()));
  m.set(plan, d);
  return d;
}

/** Статус одного предмета варианта (null — исходная не отмечена или это она сама). */
export function furnitureStatusOf(base: Variant | undefined, plan: Variant, id: Id): Exclude<FurnStatus, 'remove'> | null {
  if (!base || base.id === plan.id || !plan.furniture[id]) return null;
  return furnitureDiff(base, plan).status[id] ?? null;
}

/** Мебель плана по фильтру статусов (пока показ «Демонтаж / монтаж» включён). */
export function filterByStatus(base: Variant, plan: Variant, show: Record<FurnStatus, boolean>): Record<Id, FurnitureItem> {
  const d = furnitureDiff(base, plan);
  if (FURN_STATUSES.every((s) => show[s])) return plan.furniture;
  const out: Record<Id, FurnitureItem> = {};
  for (const [id, f] of Object.entries(plan.furniture)) if (show[d.status[id]]) out[id] = f;
  return out;
}

/** Видимое на плане при показе «Демонтаж / монтаж»: скрытая фильтром мебель не рисуется и не выбирается. */
export function shownByStatus(vis: Variant, p: { variants: Variant[]; baselineVariantId?: Id }, on: boolean, show: Record<FurnStatus, boolean>): Variant {
  const base = on ? p.variants.find((x) => x.id === p.baselineVariantId) : undefined;
  if (!base || base.id === vis.id || FURN_STATUSES.every((s) => show[s])) return vis;
  return { ...vis, furniture: filterByStatus(base, vis, show) };
}

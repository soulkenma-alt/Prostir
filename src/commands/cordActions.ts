// Шнуры питания в 3D (23.12.2026): по умолчанию не рисуются; включаются у одного прибора или сразу у всех. Хранятся в плане.
import { hookups } from '../geometry/eng/hookups';
import { getActiveVariant } from '../model/factory';
import type { Id, Variant } from '../model/types';
import { useEditor } from '../store/editor';
import { updateFurnitureAction } from './actions';

/** Приборы, у которых есть шнур: сам прибор или техника, встроенная в этот шкаф; без id — все. */
export function withCord(v: Variant, id?: Id): Id[] {
  return [...new Set(hookups(v, useEditor.getState().project.settings).flatMap((h) => (h.cordOf && (!id || h.cordOf === id || h.itemId === id) ? [h.cordOf] : [])))];
}
/** Шнуры показаны у всех приборов из списка. */
export const cordsOn = (v: Variant, ids: Id[]): boolean => ids.length > 0 && ids.every((id) => !!v.furniture[id]?.cord);

export function showCords(id: Id | undefined, on: boolean): void {
  const v = getActiveVariant(useEditor.getState().project);
  // выключить — и у тех, чью розетку уже убрали
  const ids = on || id ? withCord(v, id) : Object.values(v.furniture).flatMap((f) => (f.cord ? [f.id] : []));
  if (ids.length) updateFurnitureAction(ids, { cord: on || undefined }, on ? 'Показать шнуры питания' : 'Убрать шнуры питания');
}

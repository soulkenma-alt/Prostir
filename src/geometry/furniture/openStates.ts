// Дверцы у мебели из семейств (люк в экране ванны, дверь душа) — от той же кнопки 3D «Открыть дверцы мебели» (23.12.2026).
import type { FurnitureItem } from '../../model/types';
import { ctxOf, paramOf, withState } from '../families';

const KEYS = new Set(['door', 'hatch']);
const doors = (f: FurnitureItem) => {
  const c = ctxOf(f);
  return c ? (c.fam.states ?? []).filter((s) => KEYS.has(s.key) && s.options.some((o) => o.id === 'open') && (!s.when || s.when(c))) : [];
};
export const hasOpenStates = (f: FurnitureItem): boolean => doors(f).length > 0;
/** Тот же предмет с открытыми дверцами — только для рисунка. */
export function openedItem(f: FurnitureItem): FurnitureItem {
  const list = doors(f);
  const spec = paramOf(f);
  return list.length && spec ? { ...f, param: list.reduce((s, x) => withState(s, x.key, 'open'), spec) } : f;
}

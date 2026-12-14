// Мебель при перепланировке (п. 17): вернуть перенесённый предмет на место из исходной планировки, вернуть удалённый.
// Каждое — один шаг отмены. Статусы считаются сами (model/furnitureStatus), здесь — только правка варианта.
import { getActiveVariant } from '../model/factory';
import type { Id, Variant } from '../model/types';
import { commitVariant, flash, useEditor } from '../store/editor';
import { furnitureLocked } from './actions';

const baseOf = (): Variant | undefined => {
  const p = useEditor.getState().project;
  return p.variants.find((v) => v.id === p.baselineVariantId);
};

/** Перенесённый предмет — на исходное место (положение, поворот, уровень); встроенная в него техника едет следом (syncHosted). */
export function returnToBase(id: Id): void {
  if (furnitureLocked()) return;
  const v = getActiveVariant(useEditor.getState().project);
  const b = baseOf()?.furniture[id];
  const f = v.furniture[id];
  if (!b || !f) return;
  commitVariant('Вернуть на исходное место', { ...v, furniture: { ...v.furniture, [id]: { ...f, x: b.x, y: b.y, rotation: b.rotation, elevation: b.elevation } } });
}

/** Удалённый предмет — обратно в вариант, как в исходной (из «не размещённых» тоже убирается). Хозяина-шкафа нет — без привязки. */
export function restoreRemoved(id: Id): void {
  if (furnitureLocked()) return;
  const v = getActiveVariant(useEditor.getState().project);
  const b = baseOf()?.furniture[id];
  if (!b || v.furniture[id]) return;
  const item = b.host && !v.furniture[b.host.cabinetId] ? { ...b, host: undefined } : b;
  let unplaced = v.unplaced;
  if (unplaced?.[id]) {
    const { [id]: _, ...rest } = unplaced;
    unplaced = Object.keys(rest).length ? rest : undefined;
  }
  commitVariant('Вернуть предмет', { ...v, furniture: { ...v.furniture, [id]: item }, unplaced });
  useEditor.setState({ selection: { kind: 'furniture', ids: [id] } });
  flash(`Возвращён: ${b.name}`);
}

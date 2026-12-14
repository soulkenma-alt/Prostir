// Купленная мебель: убрать с плана в «Мою кухонную мебель», вернуть на план, удалить насовсем (с подтверждением).
import { getActiveVariant } from '../model/factory';
import { deleteUnplaced, isBought, placeUnplaced, unplaceItems } from '../model/ownership';
import type { Id } from '../model/types';
import { askChoice, askConfirm, commitVariant, flash, setSelection, useEditor } from '../store/editor';

const variant = () => getActiveVariant(useEditor.getState().project);

/** Убрать купленные предметы с плана (они остаются в проекте, в «Моей кухонной мебели»). */
export function unplaceAction(ids: Id[]): void {
  const v = variant();
  const next = unplaceItems(v, ids);
  if (next === v) return;
  commitVariant('Убрать с плана', next);
  setSelection({ kind: 'none' });
  flash('Убрано с плана — в «Мебель → Кухня → Моя кухонная мебель». Поставить можно оттуда; Ctrl+Z — вернуть');
}

/** Вернуть на план — на прежнее место (если там уже что-то стоит, ⚠ покажет пересечение) и выбрать. */
export function placeUnplacedAction(id: Id): void {
  const v = variant();
  const f = v.unplaced?.[id];
  if (!f) return;
  commitVariant(`Поставить на план: ${f.name}`, placeUnplaced(v, id));
  setSelection({ kind: 'furniture', ids: [id] });
  flash(`«${f.name}» на прежнем месте — перетащите, куда нужно`);
}

export function deleteUnplacedAction(id: Id): void {
  const f = variant().unplaced?.[id];
  if (!f) return;
  askConfirm('Удалить купленный предмет?', `«${f.name}» отмечен как купленный. Удалить его из проекта? (Ctrl+Z — вернуть)`, () => commitVariant('Удалить из моей мебели', deleteUnplaced(variant(), id)), 'Удалить');
}

/**
 * Удаление выбранной мебели, где есть купленная: вопрос — убрать с плана (останется в «Моей мебели») или удалить насовсем.
 * Возвращает false, если купленных нет (удалять как обычно).
 */
export function askDeleteBought(ids: Id[], remove: () => void): boolean {
  const bought = ids.map((id) => variant().furniture[id]).filter((f) => isBought(f));
  if (!bought.length) return false;
  const names = bought.map((f) => `«${f.name}»`).slice(0, 3).join(', ') + (bought.length > 3 ? ' …' : '');
  const many = bought.length > 1;
  askChoice('Удалить купленную мебель?', `${names} — ${many ? 'отмечены как купленные' : 'отмечен как купленный'}. «Убрать с плана» — ${many ? 'останутся' : 'останется'} в «Моей кухонной мебели».`, [
    { label: 'Отмена', run: () => {} },
    { label: 'Удалить насовсем', run: remove },
    { label: 'Убрать с плана', primary: true, run: () => unplaceAction(ids) },
  ]);
  return true;
}

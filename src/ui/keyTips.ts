// Неочевидные приёмы — в нижней строке рядом с подсказкой: что делают Alt, Shift, Ctrl и клавиши
// для текущего инструмента и выбранного. [клавиша, что делает].
import type { ProjectSettings } from '../model/types';
import type { Selection, ToolId } from '../store/editor';

export type KeyTip = [string, string];

const DRAG_CANCEL: KeyTip = ['Правая кнопка', 'во время перетаскивания — отменить'];

export function keyTips(tool: ToolId, sel: Selection, st: ProjectSettings): KeyTip[] {
  switch (tool) {
    case 'select':
      switch (sel.kind) {
        case 'walls':
          return [
            ['Alt', 'тащить только эту стену, без общей стены соседа'],
            ['Shift', st.wallMoveDetach ? 'тащить вместе с соседними стенами' : 'оторвать от соседних стен'],
            ['Ctrl', st.wallMoveFree ? 'тащить только поперёк' : 'тащить в любую сторону'],
            ['Shift+клик', 'ещё стена'],
            DRAG_CANCEL,
          ];
        case 'node':
          return [['Alt', 'тащить свободно: конец сойдёт с грани стены'], DRAG_CANCEL];
        case 'room':
          return [
            ['Shift', 'поворот ручкой ⟳ — шагом 15°'],
            ['Двойной клик', 'переименовать'],
          ];
        case 'furniture':
          return [
            ['Alt', 'тащить свободно: без привязок, поворота спинкой и выталкивания (проверки остаются)'],
            ['← ↑ → ↓', 'сдвиг 10 мм (Shift — 100, Ctrl — 1)'],
            ['Shift+клик', 'выбрать несколько'],
            ['R', 'повернуть'],
            ['Ctrl+D', 'копия'],
            DRAG_CANCEL,
          ];
        case 'box':
        case 'points':
          return [['Shift+клик', 'выбрать несколько'], ['Ctrl+D', 'копия'], DRAG_CANCEL];
        case 'none':
          return [
            ['Правая кнопка + тянуть', 'двигать план'],
            ['Колесо', 'масштаб'],
            ['Shift+клик', 'выбрать несколько'],
          ];
        default:
          return [DRAG_CANCEL];
      }
    case 'wall':
      return [
        ['Цифры', 'длина, Enter'],
        ['F', 'сторона толщины'],
        ['Backspace', 'шаг назад'],
        ['Двойной клик', 'завершить'],
      ];
    case 'rect':
      return [
        ['Цифры', 'размер, Enter'],
        ['Tab', 'ширина → длина'],
        ['F', 'сторона толщины'],
      ];
    case 'furniture':
      return [
        ['R', 'повернуть (до отхода от места)'],
        ['Alt', 'свободно: без привязок, поворота спинкой и выталкивания'],
      ];
    case 'box':
      return [
        ['R', 'повернуть'],
        ['Enter', 'замкнуть контур'],
        ['Backspace', 'шаг назад'],
      ];
    case 'opening':
      return [
        ['F', 'сторона открывания'],
        ['Shift+F', 'петли'],
        ['Цифры', 'расстояние от угла'],
      ];
    case 'countertop':
    case 'route':
      return [
        ['Enter', 'завершить'],
        ['Backspace', 'шаг назад'],
      ];
    default:
      return [];
  }
}

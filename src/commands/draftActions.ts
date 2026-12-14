// Режим добавления: новый предмет из библиотеки настраивается в панели ДО установки.
// Выделение на плане снимается, чтобы правка не ушла в ранее поставленный шкаф.
import { isKitchenEntry, type CatalogItem } from '../model/catalog';
import { manualFromCatalog } from '../model/items';
import type { FurnitureItem } from '../model/types';
import { fitMessage, fitResize } from '../model/cabinet';
import { DRAFT_ID, flash, useEditor, activeProfile } from '../store/editor';
import { savePrefs } from '../store/uiPrefs';
import { refreshFurniturePreview, switchTool } from '../tools';

/** Взять предмет из библиотеки: черновик с размерами и конструкцией по умолчанию, панель — на него. */
export function pickFurnitureTemplate(c: CatalogItem, extra: Partial<ReturnType<typeof useEditor.getState>> = {}): void {
  const draft: FurnitureItem = { ...manualFromCatalog(c, { x: 0, y: 0 }, 0, activeProfile()), id: DRAFT_ID };
  useEditor.setState({ furnitureTemplate: c, furnitureDraft: draft, draftPart: undefined, selection: { kind: 'none' }, ...extra });
  switchTool(placeTool());
}

/** Чем ставить новый предмет: кухонный в режиме «в ряд от угла» — инструментом «Кухня», иначе — по одному. */
function placeTool(): 'furniture' | 'kitchen' {
  const s = useEditor.getState();
  return s.kitchenPlace === 'run' && s.furnitureTemplate && isKitchenEntry(s.furnitureTemplate) ? 'kitchen' : 'furniture';
}

/** Переключить способ размещения кухонных модулей; уже выбранный модуль остаётся (тот же черновик). */
export function setKitchenPlace(kitchenPlace: 'single' | 'run' | 'build'): void {
  useEditor.setState({ kitchenPlace, ...(kitchenPlace !== 'build' ? { kitchenBuild: null } : {}) });
  if (kitchenPlace !== 'build') savePrefs({ kitchenPlace });
  const s = useEditor.getState();
  if (s.furnitureDraft && (s.tool === 'furniture' || s.tool === 'kitchen')) switchTool(placeTool());
  else if (kitchenPlace === 'run' && s.tool === 'furniture') switchTool('kitchen');
}

/** Поменять новый предмет (без истории: он ещё не в плане). Призрак под курсором обновляется сразу. */
export function patchDraft(patch: Partial<FurnitureItem>): void {
  const d = useEditor.getState().furnitureDraft;
  if (!d) return;
  // новые размеры — конструкция подгоняется (заданные числами ящики, секции, полки)
  const fit = fitResize(d, patch);
  useEditor.setState({ furnitureDraft: { ...d, ...fit.patch, id: DRAFT_ID } });
  refreshFurniturePreview();
  if (fit.notes.length) flash(fitMessage(fit.notes));
}

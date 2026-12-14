import type { PointerEvent as ReactPointerEvent } from 'react';
import { useEditor } from '../store/editor';
import { catalogCoversPlan, panelWidth } from './layoutFit';

/** Телефон: панели — выдвижные снизу. */
export const isPhone = (): boolean => window.innerWidth <= 760;

/**
 * Нижняя панель на телефоне: свёрнута (видна шапка) / половина / почти весь экран.
 * Каталог и свойства одновременно не открыты: у открытого каталога то же состояние `sheet`.
 */
export type SheetLevel = 'peek' | 'half' | 'full';

export function sheetLevel(): SheetLevel {
  const s = useEditor.getState();
  if (s.catalog) return s.sheet;
  return s.panelOpen ? s.sheet : 'peek';
}

export function setSheetLevel(level: SheetLevel): void {
  const s = useEditor.getState();
  if (s.catalog) {
    // каталог не сворачивается до шапки — закрывается (инструмент остаётся)
    if (level === 'peek') useEditor.setState({ catalog: null, sheet: 'half' });
    else useEditor.setState({ sheet: level });
    return;
  }
  if (level === 'peek') useEditor.setState({ panelOpen: false, sheet: 'half' });
  else useEditor.setState({ panelOpen: true, sheet: level });
}

/**
 * Ручка нижней панели: провести вверх — больше, вниз — меньше; касание — свёрнута → половина → весь экран → половина.
 * Возвращает обработчики для области ручки (полоска + шапка).
 */
let y0: number | null = null;
export function sheetGrab() {
  return {
    onPointerDown: (e: ReactPointerEvent) => {
      if (!isPhone() || (e.target as HTMLElement).closest('button, input, select, a')) return;
      y0 = e.clientY;
    },
    onPointerUp: (e: ReactPointerEvent) => {
      if (y0 === null) return;
      const dy = e.clientY - y0;
      y0 = null;
      const cur = sheetLevel();
      if (dy < -30) setSheetLevel(cur === 'peek' ? 'half' : 'full');
      else if (dy > 30) setSheetLevel(cur === 'full' ? 'half' : 'peek');
      else setSheetLevel(cur === 'half' ? 'full' : 'half');
    },
    onPointerCancel: () => {
      y0 = null;
    },
  };
}

/** Открытый каталог сейчас закрывает план (телефон, тесный планшет) — см. catalogCoversPlan. */
export function catalogCovers(): boolean {
  const s = useEditor.getState();
  const win = window.innerWidth;
  return catalogCoversPlan(win, s.catalogPinned, s.catalogWidth, s.panelCollapsed ? 34 : panelWidth(win, s.panelWide, s.panelUserWidth));
}

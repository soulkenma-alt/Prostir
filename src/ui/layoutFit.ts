// Сколько места остаётся чертежу: на планшете закреплённый каталог и широкая панель свойств не сжимают план
// в полоску — при нехватке места они показываются поверх плана (как незакреплённый каталог). Цвета и вид прежние.
import { useEffect, useState } from 'react';

/** Наименьшая ширина чертежа, при которой с ним ещё удобно работать, px. */
export const MIN_CANVAS = 420;
export const PALETTE_W = 64;
/** Панель свойств: обычная, на узком экране (планшет), широкая (схема шкафа). */
export const PANEL_W = 320;
export const PANEL_W_NARROW = 280;
/** Широкий экран (от WIDE_MIN): панели свойств больше места — схема шкафа крупнее. */
export const PANEL_W_WIDE = 360;
export const WIDE_MIN = 1400;
export const NARROW_MAX = 1100;
export const PHONE_MAX = 760;

export interface LayoutFit {
  /** Закреплённый каталог стоит рядом с планом (иначе — поверх). */
  catalogDocked: boolean;
  /** Панель свойств стоит рядом с планом (иначе — поверх правого края плана). */
  panelDocked: boolean;
  /** Ширина плана при этом, px. */
  canvas: number;
}

/** Ширина панели свойств: широкая (схема шкафа) — не уже своей; своя (перетащили край) — она; иначе — по ширине окна. */
export function panelWidth(win: number, wide: boolean, user = 0): number {
  if (wide) return Math.max(user, Math.min(560, win / 2));
  if (user > 0) return user;
  if (win >= WIDE_MIN) return PANEL_W_WIDE;
  return win <= NARROW_MAX ? PANEL_W_NARROW : PANEL_W;
}

/**
 * Раскладка для ширины окна win: сначала уступает каталог (становится плавающим), затем панель.
 * catalog — ширина закреплённого каталога (0 — закрыт или не закреплён), panel — ширина панели (0 — свёрнута).
 */
export function layoutFit(win: number, catalog: number, panel: number): LayoutFit {
  // телефон: свои нижние панели (ui/sheet.ts), раскладку не меняем
  if (win <= PHONE_MAX) return { catalogDocked: !!catalog, panelDocked: true, canvas: win };
  let free = win - PALETTE_W;
  const panelDocked = !panel || free - panel >= MIN_CANVAS;
  if (panelDocked) free -= panel;
  // панель уже поверх плана — каталог тоже поверх (иначе видимая часть плана между ними — полоска)
  const catalogDocked = panelDocked && !!catalog && free - catalog >= MIN_CANVAS;
  if (catalogDocked) free -= catalog;
  return { catalogDocked, panelDocked, canvas: free };
}

/** Ширина окна (обновляется при повороте планшета и изменении окна). */
export function useWindowWidth(): number {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

/**
 * Открытый каталог закрывает план: телефон, или планшет (≤ NARROW_MAX), где каталог не встал рядом с планом.
 * Тогда выбор в каталоге сворачивает его, а пока он открыт — широкая панель свойств не показывается.
 */
export function catalogCoversPlan(win: number, pinned: boolean, catalog: number, panel: number): boolean {
  if (win <= PHONE_MAX) return true;
  if (win > NARROW_MAX) return false;
  return !(pinned && layoutFit(win, catalog, panel).catalogDocked);
}

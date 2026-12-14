import { describe, expect, it } from 'vitest';
import { layoutFit, MIN_CANVAS, panelWidth } from './layoutFit';

describe('место для чертежа на планшете', () => {
  const cases: [number, boolean][] = [
    [1440, false],
    [1024, false],
    [768, false],
    [1024, true],
    [768, true],
  ];
  it.each(cases)('ширина %i, широкая панель %s: план не уже минимума', (win, wide) => {
    const fit = layoutFit(win, 280, panelWidth(win, wide));
    expect(fit.canvas).toBeGreaterThanOrEqual(MIN_CANVAS);
  });
  it('1440: каталог и панель рядом с планом', () => {
    expect(layoutFit(1440, 280, panelWidth(1440, false))).toMatchObject({ catalogDocked: true, panelDocked: true });
  });
  it('1024 и 768: закреплённый каталог — поверх плана, обычная панель — рядом', () => {
    for (const w of [1024, 768]) expect(layoutFit(w, 280, panelWidth(w, false))).toMatchObject({ catalogDocked: false, panelDocked: true });
  });
  it('768 и широкая схема шкафа: панель поверх плана', () => {
    expect(layoutFit(768, 0, panelWidth(768, true)).panelDocked).toBe(false);
    // и закреплённый каталог тогда тоже поверх — не остаётся полоски плана между ними
    expect(layoutFit(768, 280, panelWidth(768, true))).toMatchObject({ panelDocked: false, catalogDocked: false });
  });
});

describe('своя ширина правой панели (ТЗ «Регрессии» §12)', () => {
  it('своя ширина важнее ширины по окну; широкая (схема шкафа) — не уже своей', () => {
    expect(panelWidth(1440, false, 420)).toBe(420);
    expect(panelWidth(1440, false, 0)).toBe(panelWidth(1440, false));
    expect(panelWidth(1440, true, 600)).toBe(600);
    expect(panelWidth(1440, true, 300)).toBe(panelWidth(1440, true));
  });
  it('широкая своя панель не закрывает план: не помещается — панель поверх, план не уже минимума', () => {
    for (const win of [1000, 1100, 1280])
      for (const user of [260, 420, 600]) {
        const fit = layoutFit(win, 280, panelWidth(win, false, user));
        if (fit.panelDocked) expect(win - 60 - (fit.catalogDocked ? 280 : 0) - user, `${win}/${user}`).toBeGreaterThanOrEqual(MIN_CANVAS);
      }
  });
});

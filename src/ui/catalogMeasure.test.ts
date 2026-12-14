// Рулетка — в категории «Выбор» (29.11.2026): отдельной категории нет, инструмент и клавиша M на месте; старые настройки не ломаются.
import { afterEach, describe, expect, it } from 'vitest';
import { loadPrefs } from '../store/uiPrefs';
import { CATEGORIES } from './ToolPalette';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage ??= {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};

describe('рулетка в «Выборе»', () => {
  afterEach(() => localStorage.removeItem('planner.ui'));

  it('нет отдельной категории, рулетка — инструмент «Выбора» с клавишей M', () => {
    expect(CATEGORIES.some((c) => (c.id as string) === 'measure')).toBe(false);
    const sel = CATEGORIES.find((c) => c.id === 'select')!;
    expect(sel.tools).toContain('measure');
    expect(sel.tools).toContain('calibrate');
    expect(sel.items!.map((i) => i.label)).toEqual(['Выбор', 'Рамкой', 'Рука', 'Рулетка']);
  });

  it('«Разделить стену» — прежний инструмент split', () => {
    const plan = CATEGORIES.find((c) => c.id === 'plan')!;
    expect(plan.items!.some((i) => i.label === 'Разделить стену')).toBe(true);
    expect(plan.tools).toContain('split');
  });

  it('старое lastCatalog: measure → select, остальное сохраняется', () => {
    localStorage.setItem('planner.ui', JSON.stringify({ lastCatalog: 'measure', catalogPinned: true, catalogWidth: 300 }));
    const p = loadPrefs();
    expect(p.lastCatalog).toBe('select');
    expect(p.catalogPinned).toBe(true);
    expect(p.catalogWidth).toBe(300);
    localStorage.setItem('planner.ui', JSON.stringify({ lastCatalog: 'eng' }));
    expect(loadPrefs().lastCatalog).toBe('eng');
  });
});

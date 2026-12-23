// После перезагрузки страницы: вид — с начала, личное — остаётся (23.12.2026).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const box = new Map<string, string>();
beforeEach(() => {
  box.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, x: string) => void box.set(k, x) });
  vi.resetModules();
});

describe('вид после перезагрузки', () => {
  it('каталоги, панели и меню — в начальном состоянии; цвета, избранное, уроки — на месте', async () => {
    box.set(
      'planner.ui',
      JSON.stringify({
        lastCatalog: 'eng',
        catalogPinned: true,
        catalogWidth: 460,
        panelWidth: 500,
        panelCollapsed: true,
        engOpen: ['water'],
        catalogSel: { a: 'b' },
        finishView: 'technical',
        myColors: ['#112233'],
        favMaterials: ['oak'],
        lessonsDone: ['walls'],
        tourOffered: true,
        startScreen: false,
      }),
    );
    const { loadPrefs } = await import('./uiPrefs');
    const p = loadPrefs();
    expect(p).toMatchObject({ catalogPinned: false, catalogWidth: 280, panelWidth: 0, panelCollapsed: false, lastCatalog: 'furniture' });
    expect([p.engOpen, p.catalogSel, p.finishView]).toEqual([undefined, undefined, undefined]);
    expect(p).toMatchObject({ myColors: ['#112233'], favMaterials: ['oak'], lessonsDone: ['walls'], tourOffered: true, startScreen: false });
  });
  it('пока страница открыта, вид помнится', async () => {
    const { loadPrefs, savePrefs } = await import('./uiPrefs');
    savePrefs({ catalogPinned: true });
    expect(loadPrefs().catalogPinned).toBe(true);
  });
});

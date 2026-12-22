// ТЗ «Регрессии» §19–20: угловые — форма корпуса и назначение раздельно, наполнение по совместимости (не «раз разрешены
// механизмы»), верхние угловые отдельно; дверь-книжка — сторона складывания подбирается, открывание — временное сужение прохода.
import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { cabinetOf } from '../../model/cabinet';
import { furnitureFromCatalog } from '../../model/items';
import { createProject, getActiveVariant } from '../../model/factory';
import type { FurnitureItem } from '../../model/types';
import { configureCorner, foldAway, foldScore, planKitchen } from './kitchenPlan';
import { cornerParts, cornersFrom } from './kitchenSmart';

const make = (type: string, x = 0, y = 0, rot = 0): FurnitureItem => furnitureFromCatalog(catalogEntry(type)!, { x, y }, rot);
const v = getActiveVariant(createProject());

describe('угловые: раздельные характеристики', () => {
  it('форма × назначение → виды угловых и обратно', () => {
    expect(cornersFrom(['L', 'blind'], 'plain')).toEqual(['L', 'blind']);
    expect(cornersFrom(['L', 'blind'], 'sink')).toEqual(['sink', 'blindSink']);
    expect(cornersFrom(['diagonal'], 'both')).toEqual(['diagonal', 'diagonalSink']);
    expect(cornerParts({ corners: ['sink', 'blindSink'] })).toEqual({ shapes: ['L', 'blind'], use: 'sink' });
    expect(cornerParts({ corners: ['diagonal', 'diagonalSink'] })).toEqual({ shapes: ['diagonal'], use: 'both' });
  });
});

describe('угловые: наполнение по совместимости', () => {
  it('«слепой угол»: карусель не ставится (не подходит), LeMans — ставится', () => {
    const notes: string[] = [];
    const blind = make('kitchen-corner-blind');
    const a = configureCorner(v, blind, { corner: 'blind', cornerFills: ['carousel'] }, 0, notes);
    expect(cabinetOf(a)!.mechanism).toBeUndefined();
    expect(notes.join()).toMatch(/Карусель/);
    const b = configureCorner(v, blind, { corner: 'blind', cornerFills: ['carousel', 'lemans'] }, 0, []);
    expect(cabinetOf(b)!.mechanism?.kind).toBe('lemans');
  });

  it('Г-образный: карусель; только полки — без механизма; под мойку — механизма нет с пояснением', () => {
    const L = make('kitchen-corner');
    expect(cabinetOf(configureCorner(v, L, { corner: 'L', cornerFills: ['carousel', 'shelves'] }, 0, []))!.mechanism?.kind).toBe('carousel');
    expect(cabinetOf(configureCorner(v, L, { corner: 'L', cornerFills: ['shelves'] }, 0, []))!.mechanism).toBeUndefined();
    const notes: string[] = [];
    expect(cabinetOf(configureCorner(v, L, { corner: 'sink', cornerFills: ['carousel'] }, 0, notes))!.mechanism).toBeUndefined();
    expect(notes[0]).toMatch(/мойка/);
  });

  it('дверь и сторона складывания из ответов', () => {
    const L = make('kitchen-corner');
    const a = configureCorner(v, L, { corner: 'L', cornerDoor: 'separate' }, 0, []);
    expect(cabinetOf(a)!.corner!.door).toBe('separate');
    const b = configureCorner(v, L, { corner: 'L', cornerFold: 'B' }, 0, []);
    expect(cabinetOf(b)!.corner!.foldHinge).toBe('B');
  });
});

describe('дверь-книжка: сторона складывания', () => {
  it('ничего рядом — сторона прежняя', () => {
    const L = make('kitchen-corner');
    expect(foldAway(L, [L]).item).toBe(L);
  });

  it('высокий шкаф там, куда открывается книжка, — другая сторона (если там лучше)', () => {
    const L = make('kitchen-corner');
    const c = cabinetOf(L)!;
    const B: FurnitureItem = { ...L, cabinet: { ...c, corner: { ...c.corner!, foldHinge: 'B' } } };
    // пенал перед фасадом у торца плеча А (там створка книжки с петлями «А»)
    const zonesA = foldScore(L, []);
    expect(zonesA).toBe(0);
    for (const dx of [-700, 700]) {
      const tall = { ...make('kitchenTallOven'), x: dx, y: 700 };
      const sa = foldScore(L, [tall]);
      const sb = foldScore(B, [tall]);
      if (Math.abs(sa - sb) < 1000) continue;
      const r = foldAway(sa > sb ? L : B, [tall]);
      expect(cabinetOf(r.item)!.corner!.foldHinge ?? 'A').toBe(sa > sb ? 'B' : 'A');
      return;
    }
    throw new Error('пенал не задел ни одну сторону — тест не проверяет выбор');
  });
});

describe('верхний угловой отдельно от нижнего', () => {
  it('«без верхнего углового» — в верхнем ряду угол пустой', async () => {
    const { addPolyline, rectangleCorners } = await import('../../model/ops');
    const vv = addPolyline(v, rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })), true, { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 });
    const { smartCandidates, DEFAULT_NEEDS } = await import('./kitchenSmart');
    const base = smartCandidates(vv, { ...DEFAULT_NEEDS, shape: 'L', roomLabel: null }, []).find((c) => c.spec.shape === 'L')!;
    const withUpper = planKitchen(vv, base.spec);
    const without = planKitchen(vv, { ...base.spec, upperCorner: 'none' });
    const upperCorners = (p: ReturnType<typeof planKitchen>) => p.cornerItems.filter((f) => f.tier === 'upper').length;
    expect(upperCorners(withUpper)).toBe(1);
    expect(upperCorners(without)).toBe(0);
    const diag = planKitchen(vv, { ...base.spec, upperCorner: 'diagonal' });
    expect(diag.cornerItems.find((f) => f.tier === 'upper')!.type).toBe('kitchen-upper-diagonal');
  });
});

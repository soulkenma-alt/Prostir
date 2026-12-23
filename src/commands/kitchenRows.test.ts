// Кухня мастера (21.12.2026): основные ширины 600 / 450, верхние ровно над нижними, вытяжка над варочной той же ширины,
// вырез мойки уходит вместе с мойкой, варианты с островом / полуостровом / столом / островом-столом.
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners } from '../model/ops';
import { commitVariant, loadProject, setSelection, useEditor } from '../store/editor';
import { applyVariant, openKitchenWizard, proposeVariants, setNeeds } from './kitchenWizardActions';
import { deleteSelection } from './actions';
import { autoSlots } from '../geometry/kitchen/kitchenPlan';
import { cutoutRole } from '../geometry/kitchen/countertopBuild';
import { getWarnings } from '../geometry/derived';
import { kitchensOf } from '../model/kitchenLayout';
import { acceptOffer, unservedItems } from './fixtureActions';
import type { FurnitureItem } from '../model/types';

const v = () => getActiveVariant(useEditor.getState().project);
function room(w: number, h: number) {
  loadProject(createProject());
  const r = addPolyline(
    v(),
    rectangleCorners({ x: 0, y: 0 }, { x: w, y: h }).map((point) => ({ point })),
    true,
    { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 },
  );
  commitVariant('Комната', r);
}
/** Края модулей вдоль стены y = 0 (прямая кухня у верхней стены). */
const edges = (fs: FurnitureItem[]) => fs.flatMap((f) => [Math.round(f.x - f.width / 2), Math.round(f.x + f.width / 2)]);

describe('основные ширины', () => {
  it('600 и 450, прочая ширина — одна и последней', () => {
    expect(autoSlots('k', 2100, 'lower').map((s) => s.width)).toEqual([600, 600, 450, 450]);
    expect(autoSlots('k', 1800, 'lower').map((s) => s.width)).toEqual([600, 600, 600]);
    const odd = autoSlots('k', 1700, 'lower').map((s) => s.width);
    expect(odd.reduce((a, b) => a + b, 0)).toBe(1700);
    expect(odd.filter((w) => w !== 600 && w !== 450)).toHaveLength(1);
    expect(odd.slice(0, -1).every((w) => w === 600 || w === 450)).toBe(true);
  });
});

describe('ряды мастера', () => {
  beforeEach(() => room(3600, 2800));
  it('прямая: верхние стоят над нижними той же ширины, над варочной — вытяжка той же ширины', () => {
    openKitchenWizard(null);
    setNeeds({ shapes: ['straight'] });
    proposeVariants();
    applyVariant(0);
    const all = Object.values(v().furniture);
    const lower = all.filter((f) => f.elevation < 300 && f.height <= 1500 && f.tier !== 'upper' && !f.host && !/^hob|oven|dishwasherBuiltIn/.test(f.type));
    const upper = all.filter((f) => f.tier === 'upper' && !/filler/.test(f.type));
    const lowEdges = new Set(edges(lower));
    // каждый верхний шкаф над нижними: оба края совпадают с краями нижних
    for (const u of upper) for (const e of edges([u])) expect(lowEdges.has(e) || [...lowEdges].some((x) => Math.abs(x - e) <= 1)).toBe(true);
    const hob = all.find((f) => /^hob/.test(f.type))!;
    const under = lower.find((f) => Math.abs(f.x - hob.x) < 50)!;
    const hood = all.find((f) => f.type === 'hoodApp');
    if (hood) expect(Math.abs(hood.x - under.x)).toBeLessThan(2);
    // нижние — 600 и 450, кроме одного на стену (и угловых / техники)
    const plain = lower.filter((f) => /^kitchen-(cabinet|drawers)$/.test(f.type));
    expect(plain.filter((f) => f.width !== 600 && f.width !== 450).length).toBeLessThanOrEqual(1);
  });

  it('удалили тумбу под мойку — её вырез в столешнице уходит, вырез варочной остаётся', () => {
    openKitchenWizard(null);
    proposeVariants();
    applyVariant(0);
    acceptOffer();
    const sink = Object.values(v().furniture).find((f) => cutoutRole(f) === 'sink')!;
    expect(sink).toBeTruthy();
    const kinds = () => Object.values(v().countertops).flatMap((c) => c.cutouts.map((x) => x.kind));
    expect(kinds()).toContain('sink');
    setSelection({ kind: 'furniture', ids: [sink.id] });
    deleteSelection();
    // к мойке подведены вода и слив — сначала вопрос о них (23.12.2026)
    const d = useEditor.getState().dialog;
    if (d?.kind !== 'choice') throw new Error('нет вопроса о коммуникациях');
    d.options.find((o) => o.label === 'Убрать всё')!.run();
    expect(kinds()).not.toContain('sink');
    expect(kinds()).toContain('hob');
  });
  it('собранной кухне выводы предлагаются, по «Поставить» — на местах; пересобрали — без дублей и без потерянных', () => {
    openKitchenWizard(null);
    proposeVariants();
    applyVariant(0);
    expect(Object.keys(v().points)).toHaveLength(0);
    acceptOffer();
    expect(unservedItems(v())).toEqual([]);
    const types = Object.values(v().points).map((p) => p.type);
    for (const t of ['cold', 'hot', 'drain50', 'outHob']) expect(types).toContain(t);
    expect(
      getWarnings(v(), { comfort: 800, min: 600, head: 1810 })
        .filter((w) => /нет розетки|закрыта:|Рамки/.test(w.message))
        .map((w) => w.message),
    ).toEqual([]);
    openKitchenWizard(kitchensOf(v())[0].id);
    proposeVariants();
    applyVariant(1);
    acceptOffer();
    expect(unservedItems(v())).toEqual([]);
    const keys = Object.values(v().points).map((p) => `${p.serves?.itemId}/${p.serves?.key}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(Object.values(v().points).every((p) => p.serves && v().furniture[p.serves.itemId])).toBe(true);
  });
});

describe('остров, полуостров, стол', () => {
  beforeEach(() => room(6000, 4500));
  it('в просторной кухне — варианты с каждым, без критичных замечаний', () => {
    openKitchenWizard(null);
    setNeeds({ shapes: ['straight'], extras: ['island', 'peninsula', 'table', 'islandTable'] });
    proposeVariants();
    const list = useEditor.getState().kitchenWizard!.results ?? [];
    for (const word of ['остров', 'стол']) {
      const c = list.find((x) => x.title.includes(` · ${word}`));
      expect(c, word).toBeTruthy();
      expect(c!.status).toBe('ok');
    }
  });
  it('остров собран модулями 600 / 450 и стоит в 1200 мм от ряда', () => {
    openKitchenWizard(null);
    setNeeds({ shapes: ['straight'], extras: ['island'] });
    proposeVariants();
    const list = useEditor.getState().kitchenWizard!.results ?? [];
    applyVariant(list.findIndex((x) => x.title.endsWith(' · остров')));
    const isl = Object.values(v().furniture).filter((f) => f.type === 'base.island');
    expect(isl.length).toBeGreaterThan(1);
    expect(isl.every((f) => f.width === 600 || f.width === 450)).toBe(true);
    const row = Object.values(v().furniture).filter((f) => f.type === 'kitchen-drawers' || f.type === 'kitchen-cabinet');
    // ряд и остров — вдоль одной стены: просвет между фасадом ряда и островом
    const gap = Math.abs(isl[0].y - row[0].y) - isl[0].depth / 2 - row[0].depth / 2;
    expect(gap).toBeGreaterThanOrEqual(1199);
  });
  it('тесная кухня — вариантов с островом нет', () => {
    room(3000, 2400);
    openKitchenWizard(null);
    setNeeds({ shapes: ['straight'], extras: ['island'] });
    proposeVariants();
    const list = useEditor.getState().kitchenWizard!.results ?? [];
    expect(list.some((x) => x.title.includes('остров'))).toBe(false);
  });
});

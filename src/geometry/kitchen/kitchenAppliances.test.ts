// ТЗ «Мебель → Кухня» v1.1, этап 4: техника, вытяжки, мойка, валидатор (A01–A15, §16.5–16.7).
import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../model/catalog';
import { cabinetOf, isCabinet } from '../../model/cabinet';
import { createVariant } from '../../model/factory';
import { addFurniture, furnitureFromCatalog } from '../../model/items';
import { requiredClearance, HOOD_KINDS, HOOD_HOUSING, housingModeFor, counterPair, sinkBowls, defaultSinkObject } from '../../model/kitchenAppliance';
import { resolveProfile, profileComputed } from '../../model/sizeProfiles';
import type { Countertop, FurnitureItem, Variant } from '../../model/types';
import { counterContours } from './countertopBuild';
import { kitchenChecks } from './kitchenChecks';
import { makeCountertop } from './countertop';
import { furniturePieces } from '../furniture/furnitureShape';

const UA = resolveProfile('ukraine');
const card = (t: string) => CATALOG.find((c) => c.type === t)!;
let n = 0;
const make = (t: string, p: Partial<FurnitureItem> = {}): FurnitureItem => ({ ...furnitureFromCatalog(card(t), { x: 0, y: 0 }, 0, UA), id: `i${++n}`, ...p });
const withItems = (items: FurnitureItem[], cts: Countertop[] = []): Variant => {
  const v = addFurniture(createVariant(), items);
  return { ...v, countertops: Object.fromEntries(cts.map((c) => [c.id, c])) };
};
const codes = (v: Variant) => kitchenChecks(v).map((i) => i.code);
const rectCt = (id: string, x0: number, x1: number, y0: number, y1: number, elevation: number): Countertop => ({ ...makeCountertop(id, [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]), elevation });

describe('плита и столешница (A01–A05, §16.6)', () => {
  it('A01/A03: обычная плита — отдельно, без корпуса; столешница по модулям обрывается у плиты (две части)', () => {
    const stove = make('stove', { x: 0, y: 250, heatSource: 'gas' });
    expect(isCabinet(stove)).toBe(false);
    expect(cabinetOf(stove)).toBeNull();
    const left = make('kitchen-cabinet', { x: -600, y: 250 });
    const right = make('kitchen-cabinet', { x: 600, y: 250 });
    const b = counterContours([left, right, stove].filter((f) => f.type !== 'stove'), 40);
    expect(b.pieces).toHaveLength(2);
    for (const pc of b.pieces) for (const sp of furniturePieces(stove)) expect(Math.max(...pc.points.map((q) => q.x)) <= Math.min(...sp.map((q) => q.x)) + 0.5 || Math.min(...pc.points.map((q) => q.x)) >= Math.max(...sp.map((q) => q.x)) - 0.5).toBe(true);
    // столешница через плиту — ошибка
    const top = profileComputed(UA.values).worktopZ - 38;
    const ct = rectCt('ct', -900, 900, 0, 500, top);
    expect(codes(withItems([left, right, stove], [ct]))).toContain('WORKTOP_INTERSECTS_COOKER');
    // две части — без ошибки, но с разницей уровня 858 vs 850
    const v2 = withItems([left, right, stove], [rectCt('a', -900, -300, 0, 500, top), rectCt('b', 300, 900, 0, 500, top)]);
    const c2 = kitchenChecks(v2);
    expect(c2.map((i) => i.code)).not.toContain('WORKTOP_INTERSECTS_COOKER');
    const lv = c2.find((i) => i.code === 'WORKTOP_COOKER_LEVEL_DIFFERENCE')!;
    expect(lv.text).toContain('разница 8 мм');
    expect(c2.map((i) => i.code)).toContain('UNVERIFIED_APPLIANCE_VENTILATION'); // газ — не проверено
  });

  it('A02: газ/электро/индукция/комбинированная — у плиты и у панели', () => {
    for (const t of ['stove', 'hobInduction', 'hobElectric']) for (const h of ['gas', 'electric', 'induction', 'mixed'] as const) expect(make(t, { heatSource: h }).heatSource).toBe(h);
  });

  it('A04/A05: варочная — от верха столешницы; вырез не выводится из габарита', () => {
    const hob = make('hobInduction');
    expect(hob.elevation + hob.height).toBe(profileComputed(UA.values).worktopZ);
    expect(hob.install?.cutout).toBeUndefined();
    const base = make('kitchen-hob', { x: 0, y: 250 });
    const h = { ...hob, x: 0, y: 250 };
    const ct = rectCt('ct', -300, 300, 0, 560, profileComputed(UA.values).worktopZ - 38);
    expect(codes(withItems([base, h], [ct]))).toContain('WORKTOP_CUTOUT_UNKNOWN');
    // в столешнице — не пересечение с нижним шкафом
    expect(counterPair(h, base)).toBe(true);
  });
});

describe('техника в шкафах (A06–A09)', () => {
  it('A07: встраиваемая ПММ — прибор, без своего корпуса', () => {
    const d = make('dishwasherBuiltIn');
    expect(isCabinet(d)).toBe(false);
  });
  it('A08/§16.5: холодильник 650 в обрамлении 570 — глубина та же, выступ 80, вентиляция не проверена', () => {
    const s = make('tall.fridge.freestanding', { x: 0, y: 285 });
    const fr = make('fridge', { x: 0, y: 325 });
    expect(fr.depth).toBe(650);
    const v = withItems([s, fr]);
    const r = kitchenChecks(v);
    expect(r.find((i) => i.code === 'FRIDGE_PROTRUSION')!.text).toContain('80 мм');
    expect(r.map((i) => i.code)).toContain('FRIDGE_SURROUND_UNVERIFIED');
    expect(r.map((i) => i.code)).not.toContain('FRIDGE_SURROUND_TOO_SMALL');
    // обрамление: боковины и верх, без двери перед прибором
    expect(cabinetOf(s)!.sections[0].front).not.toBe('drawers');
    // широкий холодильник 900 в обрамлении 632 — физически не входит
    const wide = make('fridgeWide', { x: 0, y: 325 });
    expect(codes(withItems([s, wide]))).toContain('FRIDGE_SURROUND_TOO_SMALL');
  });
  it('A09: встраиваемый холодильник — прибор + пенал, старый составной шаблон не дублирует прибор', () => {
    expect(card('fridgeBuiltInApp').hidden).toBe(true);
    expect(isCabinet(make('fridgeBuiltIn'))).toBe(true);
    expect(isCabinet(make('fridgeUnitBuiltIn'))).toBe(false);
  });
});

describe('вытяжки (A10–A14, §16.6)', () => {
  it('A10/A11: 6 конструкций; шкаф — только у совместимых; один шкаф на любой источник нагрева', () => {
    expect(HOOD_KINDS).toHaveLength(6);
    expect(HOOD_KINDS.filter((k) => HOOD_HOUSING[k] !== 'none')).toEqual(['telescopic', 'fully_integrated', 'under_cabinet']);
    expect(housingModeFor('chimney')).toBeNull();
    expect(housingModeFor('telescopic')).toBe('telescopic');
  });

  it('A12/A13: нет данных — UNVERIFIED; 750 при 700 — ошибка на 50 мм; смена на индукцию — проверка по её данным', () => {
    const stove = make('stove', { x: 0, y: 300, heatSource: 'gas' });
    const top = stove.elevation + stove.height; // 850
    const hood = make('hoodApp', { x: 0, y: 250, hoodKind: 'telescopic', elevation: top + 700 });
    const housing = make('wall.hood.housing', { x: 0, y: 160, elevation: top + 700, housingMode: 'telescopic', linkedId: hood.id });
    hood.linkedId = housing.id;
    let r = kitchenChecks(withItems([stove, hood, housing]));
    expect(r.map((i) => i.code)).toContain('UNVERIFIED_HOOD_CLEARANCE');
    expect(r.map((i) => i.code)).not.toContain('HOOD_HOUSING_MISMATCH');
    // тестовое (не нормативное) требование 750 у вытяжки и у плиты для газа
    const req = { hoodMinClearance: { gas: 750 } };
    const h2 = { ...hood, install: { ...(hood.install ?? { applianceId: 'h', category: 'hood' as const, installation: 'built-in' as const, evidence: 'user-supplied' as const }), ...req } };
    const s2 = { ...stove, install: { applianceId: 's', category: 'cooker' as const, installation: 'freestanding' as const, evidence: 'user-supplied' as const, ...req } };
    r = kitchenChecks(withItems([s2, h2, housing]));
    const e = r.find((i) => i.code === 'HOOD_CLEARANCE_TOO_SMALL')!;
    expect(e.level).toBe('error');
    expect(e.text).toContain('не хватает 50 мм');
    // индукция той же плиты: шкаф тот же, требования для индукции не заданы — «не проверено»
    r = kitchenChecks(withItems([{ ...s2, heatSource: 'induction' }, h2, housing]));
    expect(r.map((i) => i.code)).toContain('UNVERIFIED_HOOD_CLEARANCE');
    expect(r.filter((i) => i.code === 'HOOD_HOUSING_MISMATCH')).toHaveLength(0);
    // только одна сторона задала — частично
    expect(requiredClearance({ hoodMinClearance: { gas: 650 } }, undefined, 'gas')).toEqual({ value: 650, partial: true });
    expect(requiredClearance(undefined, undefined, 'gas')).toBeNull();
    // комбинированная — наибольшее из заданных
    expect(requiredClearance({ hoodMinClearance: { gas: 750, electric: 650 } }, { hoodMinClearance: { electric: 700 } }, 'mixed')!.value).toBe(750);
  });

  it('купольная вытяжка со шкафом — несовместимо; телескопическая без шкафа — предупреждение', () => {
    const chim = make('hoodApp', { hoodKind: 'chimney' });
    const hs = make('wall.hood.housing', { housingMode: 'telescopic', linkedId: chim.id });
    chim.linkedId = hs.id;
    expect(kitchenChecks(withItems([chim, hs])).find((i) => i.code === 'HOOD_HOUSING_MISMATCH')!.level).toBe('error');
    const tel = make('hoodApp', { hoodKind: 'telescopic' });
    expect(kitchenChecks(withItems([tel])).find((i) => i.code === 'HOOD_HOUSING_MISMATCH')!.level).toBe('warning');
  });

  it('A14: воздуховод через полку шкафа под вытяжку — DUCT_SHELF_COLLISION', () => {
    const hood = make('hoodApp', { hoodKind: 'telescopic', x: 0, y: 160 });
    const housing = make('wall.hood.housing', { x: 0, y: 160, housingMode: 'telescopic', linkedId: hood.id });
    const c = cabinetOf(housing)!;
    const withShelf = { ...housing, cabinet: { ...c, sections: [{ ...c.sections[0], front: 'doors' as const, doors: 1 as const, shelves: [{ id: 's1', z: 300 }], shelfMode: 'manual' as const }] } } as FurnitureItem;
    hood.linkedId = housing.id;
    hood.install = { applianceId: 'h', category: 'hood', installation: 'built-in', evidence: 'user-supplied', duct: { width: 150, depth: 150 } };
    expect(codes(withItems([hood, withShelf]))).toContain('DUCT_SHELF_COLLISION');
    expect(codes(withItems([hood, housing]))).not.toContain('DUCT_SHELF_COLLISION');
  });
});

describe('мойка (A15, §16.7)', () => {
  it('две чаши; без выреза — предупреждение; с вырезом без отверстия — «нет выреза»', () => {
    const cab = make('kitchen-sink', { x: 0, y: 250 });
    expect(cab.width).toBe(800);
    const sink = make('plumbing.sink', { x: 0, y: 280, sinkObj: { preset: 'double', bowlDepth: 180 } });
    expect(sinkBowls(sink.sinkObj!, sink.width, sink.depth)).toHaveLength(2);
    expect(sinkBowls(defaultSinkObject(), 600, 480)).toHaveLength(1);
    expect(isCabinet(sink)).toBe(false);
    expect(sink.elevation + sink.height).toBe(profileComputed(UA.values).worktopZ);
    const ct = rectCt('ct', -400, 400, 0, 560, profileComputed(UA.values).worktopZ - 38);
    expect(codes(withItems([cab, sink], [ct]))).toContain('SINK_INSTALLATION_UNVERIFIED');
    const s2 = { ...sink, sinkObj: { ...sink.sinkObj!, cutout: { width: 760, depth: 460 }, installationType: 'inset' as const } };
    expect(codes(withItems([cab, s2], [ct]))).toContain('WORKTOP_CUTOUT_UNKNOWN');
    // вырез есть — предупреждений нет; вырез за краем — ошибка
    const ctCut = { ...ct, cutouts: [{ id: 'c', kind: 'sink' as const, shape: 'rect' as const, edge: 2, along: 400, inset: 50, width: 760, depth: 460 }] };
    const r = codes(withItems([cab, s2], [ctCut]));
    expect(r).not.toContain('WORKTOP_CUTOUT_UNKNOWN');
    expect(r).not.toContain('SINK_INSTALLATION_UNVERIFIED');
    const ctOut = { ...ct, cutouts: [{ id: 'c', kind: 'sink' as const, shape: 'rect' as const, edge: 2, along: 400, inset: 50, width: 900, depth: 460 }] };
    expect(codes(withItems([cab, s2], [ctOut]))).toContain('WORKTOP_CUTOUT_OUTSIDE');
  });
});

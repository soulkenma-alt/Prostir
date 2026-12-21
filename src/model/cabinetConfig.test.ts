import { describe, expect, it } from 'vitest';
import { editCabinet, setSection } from '../commands/cabinetActions';
import { patchDraft, pickFurnitureTemplate } from '../commands/draftActions';
import { cabinetParts, CLOSED } from '../geometry/furniture/cabinetParts';
import { DRAFT_ID, loadProject, useEditor } from '../store/editor';
import { applyLayout, cabinetOf, defaultCabinet, frameOf, layoutOf, newBasket, newDivider, patchSections, type CabinetSpec } from './cabinet';
import { applyPreset, presetsFor } from './cabinetPresets';
import { CATALOG, catalogEntry } from './catalog';
import { createProject, getActiveVariant } from './factory';
import { addFurniture, furnitureFromCatalog } from './items';
import type { FurnitureItem } from './types';

const item = (type: string, patch: Partial<FurnitureItem> = {}): FurnitureItem => ({ ...furnitureFromCatalog(catalogEntry(type)!, { x: 0, y: 0 }), ...patch });

describe('корпус по деталям', () => {
  it('боковину можно убрать, толщина детали меняет внутренний размер', () => {
    const f = item('wardrobe');
    const c = cabinetOf(f)!;
    const fr0 = frameOf(f, c);
    const c2: CabinetSpec = { ...c, panels: { left: { off: true }, right: { thickness: 25 } } };
    const fr = frameOf(f, c2);
    expect(fr.x0).toBe(-f.width / 2);
    expect(fr.x1).toBe(fr0.x1 - 9);
    const parts = cabinetParts(f, c2);
    expect(parts.some((p) => p.key === 'body:left')).toBe(false);
    const right = parts.find((p) => p.key === 'body:right')!;
    expect(Math.max(...right.poly.map((q) => q.x)) - Math.min(...right.poly.map((q) => q.x))).toBeCloseTo(25);
  });

  it('свой материал детали — только при «по деталям»; остальные — общий материал', () => {
    const f = item('chest');
    const c: CabinetSpec = { ...cabinetOf(f)!, bodyMaterial: 'oak-light', panels: { top: { material: 'walnut' } } };
    const top = (cc: CabinetSpec) => cabinetParts(f, cc).find((p) => p.key === 'body:top')!;
    expect(top(c).material).toBe('oak-light');
    const per = { ...c, bodyPerPart: true };
    expect(top(per).material).toBe('walnut');
    expect(cabinetParts(f, per).find((p) => p.key === 'body:left')!.material).toBe('oak-light');
  });
});

describe('наполнение: корзины, перегородки, штанга', () => {
  it('корзина и перегородка — детали секции; корзина выдвигается с ящиками', () => {
    const f = item('wardrobe');
    const c = cabinetOf(f)!;
    const sid = c.sections[1].id;
    const c2 = setSection(c, sid, { baskets: [newBasket(100)], dividers: [newDivider(200, 0, 600)] });
    const parts = cabinetParts(f, c2);
    const bk = parts.find((p) => p.key.includes(':basket:') && !p.key.match(/:basket:[^:]+:/))!;
    const dv = parts.find((p) => p.key.includes(':divider:'))!;
    expect(bk.sectionId).toBe(sid);
    expect(dv.z1 - dv.z0).toBeCloseTo(600);
    const out = cabinetParts(f, c2, { ...CLOSED, drawers: 1 }).find((p) => p.key === bk.key)!;
    expect(Math.max(...out.poly.map((q) => q.y))).toBeGreaterThan(Math.max(...bk.poly.map((q) => q.y)));
  });

  it('высота штанги задаётся числом', () => {
    const f = item('wardrobe');
    const c = cabinetOf(f)!;
    const sid = c.sections[0].id;
    const rod = cabinetParts(f, setSection(c, sid, { rodZ: 1500 })).find((p) => p.key.endsWith(':rod'))!;
    expect(rod.z1 - frameOf(f, c).z0).toBeCloseTo(1500);
  });
});

describe('тип шкафа и одинаковые секции', () => {
  it('тип определяется по секциям; «с ящиками» делает ящики во всех секциях', () => {
    const c = defaultCabinet(item('wardrobe'));
    expect(layoutOf(c)).toBe('doors');
    const d = applyLayout(c, 'drawers');
    expect(d.sections.every((s) => s.front === 'drawers' && s.drawers.length === 3)).toBe(true);
    expect(layoutOf(defaultCabinet(item('tvStand')))).toBe('combo');
  });

  it('область правки — явная: «все секции» — во все, по умолчанию — только выбранная (тип шкафа не решает за пользователя)', () => {
    const c = { ...defaultCabinet(item('wardrobe')), layout: 'doors' as const };
    const sid = c.sections[0].id;
    expect(patchSections(c, sid, { doors: 2 }, 'all').sections.every((s) => s.doors === 2)).toBe(true);
    const one = patchSections(c, sid, { doors: 2 });
    expect(one.sections[0].doors).toBe(2);
    expect(one.sections[1].doors).toBe(1);
    // секции стали разными — тип шкафа определяется по секциям, а не остаётся «одинаковым»
    expect(one.layout).toBeUndefined();
    const combo = applyLayout(c, 'combo');
    const p = patchSections(combo, sid, { doors: 2 }).sections;
    expect(p[0].doors).toBe(2);
    expect(p[1].doors).toBe(1);
  });
});

describe('каталог: универсальные шкафы с готовыми конфигурациями', () => {
  it('почти одинаковые модели скрыты, но открываются в старых проектах', () => {
    const visible = CATALOG.filter((c) => !c.hidden).map((c) => c.type);
    expect(visible).not.toContain('kitchen-drawers-2');
    expect(visible).not.toContain('wardrobe3');
    expect(catalogEntry('kitchen-drawers-4')).not.toBeNull();
    expect(cabinetOf(item('kitchen-drawers-4'))!.sections[0].drawers).toHaveLength(4);
  });

  it('пресет меняет конструкцию и размеры, материалы остаются', () => {
    const f = item('kitchen-drawers');
    const base = { ...cabinetOf(f)!, facadeMaterial: 'walnut' };
    const p4 = presetsFor('kitchen-drawers').find((p) => p.id === 'four_drawers')!;
    const patch = applyPreset(f, base, p4);
    expect(patch.cabinet!.sections[0].drawers).toHaveLength(4);
    expect(patch.cabinet!.facadeMaterial).toBe('walnut');
    const w3 = applyPreset(item('wardrobe'), null, presetsFor('wardrobe').find((p) => p.id === 'w3')!);
    expect(w3.width).toBe(1500);
    expect(w3.cabinet!.sections).toHaveLength(3);
  });
});

describe('новый шкаф настраивается до установки', () => {
  it('правки нового шкафа не трогают выбранный поставленный шкаф', () => {
    const placed = item('kitchen-cabinet', { width: 600 });
    const p = createProject();
    loadProject({ ...p, variants: [addFurniture(getActiveVariant(p), [placed])] });
    useEditor.setState({ selection: { kind: 'furniture', ids: [placed.id] } });
    pickFurnitureTemplate(catalogEntry('kitchen-drawers')!);
    // выделение снято, панель — на новом
    expect(useEditor.getState().selection.kind).toBe('none');
    patchDraft({ width: 450, height: 720 });
    editCabinet(DRAFT_ID, (x) => setSection(x, x.sections[0].id, { drawers: x.sections[0].drawers.slice(0, 2) }), 'test');
    const d = useEditor.getState().furnitureDraft!;
    expect(d.width).toBe(450);
    expect(cabinetOf(d)!.sections[0].drawers).toHaveLength(2);
    const after = getActiveVariant(useEditor.getState().project).furniture[placed.id];
    expect(after.width).toBe(600);
    expect(after.cabinet).toBeUndefined();
    // правка не попала в историю
    expect(useEditor.getState().past).toHaveLength(0);
  });
});

// «Мои модули» по частям (п. 28): перенос выбранных частей, остальное у шкафа на месте; вид шаблона; группа мебели.
import { describe, expect, it } from 'vitest';
import { catalogEntry } from './catalog';
import { cabinetOf, type CabinetSpec } from './cabinet';
import { furnitureFromCatalog } from './items';
import { applyModuleParts, moduleKind, moduleParts, placeable, sameStructure } from './moduleParts';
import type { FurnitureItem } from './types';
import { parseModules, GROUP_TYPE, type MyModule } from '../io/myModules';
import { useEditor } from '../store/editor';
import { expandMyGroup, GROUP_PREFIX } from '../commands/myModuleActions';

const cab = (type = 'wardrobe', w = 1000): FurnitureItem & { cabinet: CabinetSpec } => {
  const f = { ...furnitureFromCatalog(catalogEntry(type)!, { x: 0, y: 0 }, 0), width: w };
  return { ...f, cabinet: structuredClone(cabinetOf(f)!) };
};
/** Модуль — тот же шкаф, но с другим цветом, ручкой, полками и стилем фасада. */
const styled = () => {
  const f = cab();
  const c = f.cabinet;
  c.bodyColor = '#112233';
  c.facadeMaterial = 'oak';
  c.handle = { ...c.handle, kind: 'knob', color: '#ff0000' };
  c.sections = c.sections.map((s) => ({ ...s, shelves: [...s.shelves, { id: 'extra', z: 300 } as never], style: 'frame' }));
  return { ...f, width: 1200, height: 2000 };
};

describe('применение частей модуля', () => {
  it('только отделка: цвета и материалы переносятся, полки, вид фасада и ручка шкафа — свои', () => {
    const t = cab();
    const m = styled();
    const r = applyModuleParts(t, t.cabinet, m, ['finish']);
    const c = r.patch.cabinet!;
    expect(r.done).toEqual(['finish']);
    expect(c.bodyColor).toBe('#112233');
    expect(c.facadeMaterial).toBe('oak');
    expect(c.handle.color).toBe('#ff0000');
    expect(c.handle.kind).toBe(t.cabinet.handle.kind);
    expect(c.sections[0].shelves.length).toBe(t.cabinet.sections[0].shelves.length);
    expect(c.sections[0].style).toBe(t.cabinet.sections[0].style);
    expect(r.patch.width).toBeUndefined();
  });

  it('фасады без отделки: вид и ручка — с модуля, цвет ручки и материалы — свои', () => {
    const t = cab();
    const r = applyModuleParts(t, t.cabinet, styled(), ['fronts']);
    const c = r.patch.cabinet!;
    expect(c.sections[0].style).toBe('frame');
    expect(c.handle.kind).toBe('knob');
    expect(c.handle.color).toBe(t.cabinet.handle.color);
    expect(c.bodyColor).toBe(t.cabinet.bodyColor);
  });

  it('размеры — по модулю, конструкция подгоняется; без размеров — размеры шкафа', () => {
    const t = cab();
    const r = applyModuleParts(t, t.cabinet, styled(), ['construction', 'sizes']);
    expect(r.patch).toMatchObject({ width: 1200, height: 2000 });
    expect(r.done).toEqual(['construction', 'sizes']);
  });

  it('конструкция на другой вид мебели — пропуск с причиной; наполнение при других секциях — пропуск', () => {
    const t = cab('chest', 800);
    const r = applyModuleParts(t, t.cabinet, styled(), ['construction', 'fill', 'finish']);
    expect(r.skipped.map((x) => x.part)).toContain('construction');
    if (!sameStructure(styled().cabinet!, t.cabinet)) expect(r.skipped.map((x) => x.part)).toContain('fill');
    expect(r.done).toContain('finish');
  });
});

describe('вид шаблона и формат', () => {
  it('только отделка — шаблон отделки (не ставится на план), несколько предметов — группа', () => {
    expect(moduleKind(['finish'])).toBe('finish');
    expect(placeable(['finish'])).toBe(false);
    expect(moduleKind(undefined)).toBe('construction');
    expect(placeable(undefined)).toBe(true);
    expect(moduleKind(['finish'], 3)).toBe('group');
    expect(moduleParts({ parts: ['finish', 'sizes'] })).toEqual(['sizes']);
  });

  it('файл модулей: части и группа читаются, повреждённая группа — ошибка', () => {
    const f = cab();
    const ok: MyModule = { id: 'g', name: 'Группа', type: GROUP_TYPE, width: 2000, depth: 600, height: 2200, elevation: 0, clearance: 0, group: [{ ...f, ref: 'a' }] };
    const fin: MyModule = { id: 'f', name: 'Бежевый', type: 'wardrobe', width: 1000, depth: 600, height: 2200, elevation: 0, clearance: 0, cabinet: f.cabinet, parts: ['finish'] };
    const bad = { ...ok, id: 'b', name: 'Битая', group: [] };
    const text = JSON.stringify({ kind: 'planner-my-modules', formatVersion: 1, modules: [ok, fin, bad] });
    const r = parseModules(
      text,
      [],
      (t) => !!catalogEntry(t),
      () => null,
      () => 'n',
    );
    expect(r.modules.map((m) => m.name)).toEqual(['Группа', 'Бежевый']);
    expect(r.modules[1].parts).toEqual(['finish']);
    expect(r.errors[0]).toContain('группа повреждена');
  });

  it('группа ставится на место призрака с поворотом, новыми id и общей группой', () => {
    const a = { ...cab(), x: 0, y: 0 };
    const m: MyModule = {
      id: 'grp',
      name: 'Г',
      type: GROUP_TYPE,
      width: 2000,
      depth: 600,
      height: 2200,
      elevation: 0,
      clearance: 0,
      group: [
        { ...a, ref: 'a', x: -500, y: 0 },
        { ...a, ref: 'b', x: 500, y: 0 },
      ],
    };
    useEditor.setState({ myModules: [m] });
    const g = { ...cab(), type: GROUP_PREFIX + 'grp', x: 1000, y: 1000, rotation: 90 };
    const out = expandMyGroup(g)!;
    expect(out).toHaveLength(2);
    expect(out[0].id).not.toBe(out[1].id);
    expect(out[0].groupId).toBe(out[1].groupId);
    expect(out[0].x).toBeCloseTo(1000, 5);
    expect(out[0].y).toBeCloseTo(500, 5);
    expect(out[1].rotation).toBe(90);
    expect(expandMyGroup(cab())).toBeNull();
  });
});

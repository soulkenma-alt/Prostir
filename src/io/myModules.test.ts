// 7.1: файл «Моих модулей» — версия, проверка, конфликты id и названий, без потерь конструкции.
import { describe, expect, it } from 'vitest';
import { cabinetOf } from '../model/cabinet';
import { CATALOG, catalogEntry } from '../model/catalog';
import { mergeModules, modulesToJson, parseModules, type MyModule } from './myModules';

const e = CATALOG.find((x) => x.type === 'kitchenTallOven')!;
const base: MyModule = { id: 'm1', name: 'Пенал 600', type: e.type, width: e.width, depth: e.depth, height: e.height, elevation: 0, clearance: 0 };
const withCab: MyModule = { ...base, cabinet: cabinetOf({ ...base, id: 'x', x: 0, y: 0, rotation: 0, tier: 'lower' } as never)! };
let n = 0;
const ids = () => `new${++n}`;
const parse = (text: string, existing: MyModule[] = []) => parseModules(text, existing, (t) => !!catalogEntry(t), () => null, ids);

describe('файл «Моих модулей»', () => {
  it('сохранить → загрузить: конструкция без потерь', () => {
    const r = parse(modulesToJson([withCab]));
    expect(r.errors).toEqual([]);
    expect(r.modules[0]).toEqual(withCab);
  });
  it('чужой файл, новая версия — отказ с объяснением', () => {
    expect(() => parse('{"kind":"x","modules":[]}')).toThrow('не файл');
    expect(() => parse('не json')).toThrow('не JSON');
    expect(() => parse(JSON.stringify({ kind: 'planner-my-modules', formatVersion: 99, modules: [] }))).toThrow('более новой');
  });
  it('плохие модули пропускаются с причиной, хорошие загружаются', () => {
    const bad = [
      { ...base, type: 'нет такого' },
      { ...base, width: -5 },
      { ...base, name: '' },
      { ...withCab, cabinet: { ...withCab.cabinet!, sections: [withCab.cabinet!.sections[0], withCab.cabinet!.sections[0]] } },
    ];
    const r = parse(JSON.stringify({ kind: 'planner-my-modules', formatVersion: 1, modules: [...bad, base] }));
    expect(r.modules).toHaveLength(1);
    expect(r.errors).toHaveLength(4);
    expect(r.errors.join(' ')).toMatch(/неизвестный тип.*размеры.*нет названия.*id секций/);
  });
  it('тот же id — новый id; то же название — заменить или копия «(2)»', () => {
    const existing = [{ ...base }];
    const r = parse(modulesToJson([{ ...base, width: 450 }]), existing);
    expect(r.modules[0].id).not.toBe('m1');
    expect(r.sameName).toEqual([0]);
    const replaced = mergeModules(existing, r, true);
    expect(replaced).toHaveLength(1);
    expect(replaced[0]).toMatchObject({ id: 'm1', width: 450 });
    const copied = mergeModules(existing, r, false);
    expect(copied.map((m) => m.name)).toEqual(['Пенал 600', 'Пенал 600 (2)']);
    expect(existing[0].width).toBe(e.width); // исходный список не меняется
  });
});

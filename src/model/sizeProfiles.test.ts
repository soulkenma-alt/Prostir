// ТЗ «Мебель → Кухня» v1.1, этап 1: три профиля (P01–P09), миграция старых проектов (S01–S03), «Применить профиль»,
// «Мои модули», сохранение/открытие кухни с механизмом и столешницей, копия варианта.
import { beforeEach, describe, expect, it } from 'vitest';
import { cabinetOf, cornerDepths, frontZoneH } from './cabinet';
import { ensureZones } from './cabinetStack';
import { CATALOG, catalogEntry } from './catalog';
import { createProject, getActiveVariant } from './factory';
import { furnitureFromCatalog } from './items';
import { addPolyline, rectangleCorners } from './ops';
import { newVariant } from './variants';
import {
  PROFILE_IDS,
  PROFILE_NAMES,
  PROGRAM,
  UKRAINE,
  editProfile,
  lowerHeight,
  migrateProfileSettings,
  profileComputed,
  profileProblems,
  resolveProfile,
  worktopHeight,
  withOverrides,
} from './sizeProfiles';
import { MODULE_ALIASES, moduleTypeOf } from './moduleRegistry';
import type { FurnitureItem } from './types';
import { mergeModules, modulesToJson, parseModules, type MyModule } from '../io/myModules';
import { parseProjectText, serializeProject } from '../io/projectFile';
import { activeProfile, commitVariant, loadProject, redo, setSelection, undo, useEditor } from '../store/editor';
import { applyProfileToSelected, copyToCustomProfile, profileChange, resetCustomProfile, setCustomProfileValue, setKitchenProfile } from '../commands/profileActions';
import { pickFurnitureTemplate } from '../commands/draftActions';
import { setMechanism } from '../commands/mechanismActions';
import { countertopFromModules } from '../commands/countertopActions';

const cat = (t: string) => catalogEntry(t)!;
const at = { x: 0, y: 0 };
const UA = resolveProfile('ukraine');
const PR = resolveProfile('program');
const v = () => getActiveVariant(useEditor.getState().project);
const runPrimary = () => {
  const d = useEditor.getState().dialog;
  if (!d || d.kind !== 'choice') throw new Error('нет окна');
  d.options.find((o) => o.primary)!.run();
  useEditor.setState({ dialog: null });
};

describe('P01–P02: профили', () => {
  it('P01: новый проект — «Стандарт Украины»', () => {
    expect(createProject().settings.kitchenProfile).toBe('ukraine');
    loadProject(createProject());
    expect(activeProfile().id).toBe('ukraine');
  });
  it('P02: ровно три названия, без серий и «Как раньше»', () => {
    expect(PROFILE_IDS).toEqual(['program', 'ukraine', 'custom']);
    const names = Object.values(PROFILE_NAMES);
    expect(names).toEqual(['Стандарт программы', 'Стандарт Украины', 'Мой стандарт']);
    for (const bad of ['Как раньше', 'Влада', 'Флет', 'Мері', 'Тіна']) expect(names.join(' ')).not.toMatch(bad);
    // неизвестный id не даёт четвёртого профиля
    expect(resolveProfile('vlada').id).toBe('ukraine');
  });
});

describe('P03–P05: значения и формулы', () => {
  it('P03: Украина — 720+100=820; 820+38=858; 482+18=500; 60+500+40=600; над столешницей 542', () => {
    const c = profileComputed(UKRAINE);
    expect(c.baseTotalHeight).toBe(820);
    expect(c.worktopZ).toBe(858);
    expect(c.baseBodyDepth + UKRAINE.facadeThickness).toBe(500);
    expect(c.baseBodyDepth).toBe(482);
    expect(UKRAINE.baseRearServiceGap + UKRAINE.baseOuterDepth + c.countertopFrontOverhang).toBe(600);
    expect(c.countertopFrontOverhang).toBe(40);
    expect(c.wallGapAboveWorktop).toBe(542);
  });
  it('P04: программа — 750+100=850; 850+38=888; 582+18=600; 0+600+20=620', () => {
    const c = profileComputed(PROGRAM);
    expect([c.baseTotalHeight, c.worktopZ, c.baseBodyDepth, c.countertopFrontOverhang, c.wallGapAboveWorktop]).toEqual([850, 888, 582, 20, 512]);
    expect(PROGRAM.baseRearServiceGap + PROGRAM.baseOuterDepth + c.countertopFrontOverhang).toBe(620);
  });
  it('новые модули: глубина с фасадом, отступ от стены у нижних, источник в экземпляре (§16.1)', () => {
    const f = furnitureFromCatalog(cat('kitchen-cabinet'), at, 0, UA);
    expect([f.width, f.depth, f.height, f.elevation]).toEqual([600, 500, 820, 0]);
    expect(f.wallGap).toBe(60);
    expect(f.createdFromProfileId).toBe('ukraine');
    expect(cabinetOf(f)!.base).toMatchObject({ kind: 'legs', height: 100, setback: 50 });
    expect(cabinetOf(f)!).toMatchObject({ body: 16, back: 4, facade: 18, gap: 2 });
    expect(lowerHeight(UKRAINE)).toBe(820);
    expect(worktopHeight(UKRAINE)).toBe(858);
    const u = furnitureFromCatalog(cat('kitchenUpper'), at, 0, UA);
    expect([u.width, u.depth, u.height, u.elevation, u.wallGap]).toEqual([600, 320, 720, 1400, undefined]);
    const t = furnitureFromCatalog(cat('kitchenTall'), at, 0, UA);
    expect([t.depth, t.height, t.wallGap]).toEqual([570, 2140, undefined]);
    const l = furnitureFromCatalog(cat('kitchen-corner'), at, 0, UA);
    expect([l.width, l.depth, l.height]).toEqual([900, 900, 820]);
    expect(cornerDepths(l, cabinetOf(l)!)).toEqual({ back: 500, side: 500 });
    // варочная — по верху столешницы (A04), а не на 820
    const hob = furnitureFromCatalog(cat('hobInduction'), at, 0, UA);
    expect(hob.elevation + hob.height).toBe(858);
    // мебель комнат профиль не трогает
    const sofa = CATALOG.find((c) => c.type === 'sofa')!;
    const s = furnitureFromCatalog(sofa, at, 0, UA);
    expect(s).toMatchObject({ width: sofa.width, depth: sofa.depth, height: sofa.height });
    expect(s.createdFromProfileId).toBeUndefined();
    // программа: прежние размеры каталога
    const p = furnitureFromCatalog(cat('kitchen-cabinet'), at, 0, PR);
    expect([p.depth, p.height, p.wallGap]).toEqual([600, 850, undefined]);
    expect(furnitureFromCatalog(cat('kitchenUpper'), at, 0, PR).depth).toBe(350);
  });
  it('P05: ширина от профиля не зависит', () => {
    for (const w of [450, 600, 800]) {
      const e = { ...cat('kitchen-cabinet'), width: w };
      expect(furnitureFromCatalog(e, at, 0, UA).width).toBe(w);
      expect(furnitureFromCatalog(e, at, 0, PR).width).toBe(w);
    }
  });
});

describe('P06, P09: «Мой стандарт»', () => {
  beforeEach(() => loadProject(createProject()));
  it('P06: правится, переживает сохранение/открытие; готовые не правятся', () => {
    expect(resolveProfile('ukraine').editable).toBe(false);
    expect(resolveProfile('program').editable).toBe(false);
    setCustomProfileValue('legsHeight', 150);
    expect(activeProfile()).toMatchObject({ id: 'custom', editable: true });
    expect(activeProfile().values.legsHeight).toBe(150);
    pickFurnitureTemplate(cat('kitchen-cabinet'));
    expect(useEditor.getState().furnitureDraft!.height).toBe(870);
    const loaded = parseProjectText(serializeProject(useEditor.getState().project));
    expect(loaded.settings.kitchenProfile).toBe('custom');
    expect(loaded.settings.customProfile!.legsHeight).toBe(150);
    copyToCustomProfile('program');
    expect(activeProfile().values.baseOuterDepth).toBe(600);
    resetCustomProfile();
    expect(activeProfile().values).toEqual(UKRAINE);
  });
  it('свес пересчитывает отступ сзади (не < 0); отступ — свес (отрицательный — предупреждение)', () => {
    const a = editProfile(UKRAINE, 'countertopFrontOverhang', 20);
    expect(a.baseRearServiceGap).toBe(80);
    const b = editProfile(UKRAINE, 'countertopFrontOverhang', 200);
    expect(b.baseRearServiceGap).toBe(0);
    const c = editProfile(UKRAINE, 'baseRearServiceGap', 120);
    expect(profileComputed(c).countertopFrontOverhang).toBe(-20);
    expect(profileProblems(c).warnings.join(' ')).toMatch(/утоплена/);
  });
  it('P09: нулевые и отрицательные размеры — ошибка; дробные сохраняются', () => {
    expect(profileProblems({ ...UKRAINE, baseBodyHeight: 0 }).errors.length).toBe(1);
    expect(profileProblems({ ...UKRAINE, wallHeight: -5 }).errors.length).toBe(1);
    expect(profileProblems({ ...UKRAINE, baseRearServiceGap: 0 }).errors).toEqual([]);
    setCustomProfileValue('baseOuterDepth', 512.5);
    const f = furnitureFromCatalog(cat('kitchen-cabinet'), at, 0, activeProfile());
    expect(f.depth).toBe(512.5);
  });
});

describe('P07–P08: смена профиля и «Применить профиль к выбранным»', () => {
  beforeEach(() => {
    loadProject(createProject());
    const a = { ...furnitureFromCatalog(cat('kitchen-cabinet'), { x: 500, y: 300 }, 0, UA), id: 'a' };
    const b = { ...furnitureFromCatalog(cat('kitchen-drawers'), { x: 1100, y: 300 }, 0, PR), id: 'b' };
    commitVariant('кухня', { ...v(), furniture: { a, b } });
  });

  it('P07 (§16.2): смена профиля не меняет поставленное; новый — по новому', () => {
    const before = v().furniture;
    expect(before.a).toMatchObject({ width: 600, depth: 500, height: 820 });
    setKitchenProfile('program');
    expect(v().furniture).toBe(before);
    pickFurnitureTemplate(cat('kitchen-cabinet'));
    expect(useEditor.getState().furnitureDraft).toMatchObject({ width: 600, depth: 600, height: 850 });
    expect(useEditor.getState().message?.text).toMatch(/Уже размещённые модули не изменятся/);
  });

  it('P08: предпросмотр 500→600, 820→850; без подтверждения ничего; закреплённая зона — конфликт; Undo/Redo', () => {
    const ch = profileChange(v().furniture.a, PR)!;
    expect(ch.changes.join(' ')).toMatch(/Г 500 → 600/);
    expect(ch.changes.join(' ')).toMatch(/В 820 → 850/);
    expect(ch.changes.join(' ')).toMatch(/отступ от стены 60 → 0/);
    // у шкафа b закрепляем все зоны: в меньшую высоту они не помещаются
    const fb = v().furniture.b;
    const c0 = cabinetOf(fb)!;
    const s = ensureZones(fb, c0, c0.sections[0]);
    if ('error' in s) throw new Error(s.error);
    const h = (frontZoneH(fb, c0) - 2 * c0.gap) / 3;
    const zones = s.zones!.map((z) => ({ ...z, height: h, lock: true }));
    const locked: FurnitureItem = { ...fb, cabinet: { ...c0, sections: [{ ...s, zones }] } };
    commitVariant('замок', { ...v(), furniture: { ...v().furniture, b: locked } });
    expect(profileChange(v().furniture.b, UA)!.conflict).toMatch(/не помещаются: не хватает 30 мм/);

    setKitchenProfile('program');
    setSelection({ kind: 'furniture', ids: ['a', 'b'] });
    applyProfileToSelected();
    const d = useEditor.getState().dialog;
    expect(d?.kind).toBe('choice');
    expect(d && 'message' in d ? d.message : '').toMatch(/Г 500 → 600/);
    expect(v().furniture.a.height).toBe(820);
    runPrimary();
    expect(v().furniture.a).toMatchObject({ width: 600, depth: 600, height: 850, createdFromProfileId: 'program' });
    expect(v().furniture.a.wallGap).toBeUndefined();
    undo();
    expect(v().furniture.a).toMatchObject({ depth: 500, height: 820, wallGap: 60 });
    redo();
    expect(v().furniture.a.height).toBe(850);
  });

  it('положение у стены сохраняется: задняя грань с учётом отступа', () => {
    const f = v().furniture.a; // Украина: спинка в 60 от стены
    const wall = f.y - f.depth / 2 - (f.wallGap ?? 0);
    const n = profileChange(f, PR)!.next!;
    expect(n.y - n.depth / 2 - (n.wallGap ?? 0)).toBeCloseTo(wall, 6);
    const back = profileChange(n, UA)!.next!;
    expect(back.y).toBeCloseTo(f.y, 6);
  });

  it('правка размеров запоминается в dimensionOverrides', () => {
    const f = v().furniture.a;
    const g = withOverrides(f, { ...f, width: 450 });
    expect(g.dimensionOverrides).toEqual(['width']);
    expect(withOverrides(g, { ...g, height: 800 }).dimensionOverrides).toEqual(['width', 'height']);
  });
});

describe('S01–S03: старые проекты', () => {
  const withKitchen = () => {
    const p = createProject();
    const vv = getActiveVariant(p);
    const k = { ...furnitureFromCatalog(cat('kitchen-cabinet'), at, 0, PR), id: 'k', depth: 460, height: 810 };
    const fr = { ...furnitureFromCatalog(cat('fridgeBuiltInApp'), { x: 2000, y: 0 }, 0), id: 'fr' };
    const odd = { ...k, id: 'odd', type: 'kitchen-unknown-xyz', name: 'Неизвестный' };
    return { ...p, variants: p.variants.map((x) => (x.id === vv.id ? { ...x, furniture: { k, fr, odd } } : x)) };
  };
  it('без профиля: с кухней — «Стандарт программы», без неё — «Украина»', () => {
    const raw = JSON.parse(serializeProject(createProject()));
    delete raw.settings.kitchenProfile;
    expect(parseProjectText(JSON.stringify(raw)).settings.kitchenProfile).toBe('ukraine');
    const raw2 = JSON.parse(serializeProject(withKitchen()));
    delete raw2.settings.kitchenProfile;
    expect(parseProjectText(JSON.stringify(raw2)).settings.kitchenProfile).toBe('program');
  });
  it('S01: «Как раньше», «Влада», «Флет Люкс», «Мой профиль» — открываются без изменения мебели', () => {
    const p = withKitchen();
    const f0 = getActiveVariant(p).furniture;
    for (const [old, want] of [
      ['legacy', 'program'],
      ['ua', 'ukraine'],
      ['vlada', 'custom'],
      ['flat-lux', 'custom'],
      ['my', 'custom'],
    ] as const) {
      const raw = JSON.parse(serializeProject(p));
      raw.settings.kitchenProfile = old;
      raw.settings.myProfile = old === 'my' ? { base: 150, lowerDepth: 482 } : undefined;
      const loaded = parseProjectText(JSON.stringify(raw));
      expect(loaded.settings.kitchenProfile).toBe(want);
      expect('myProfile' in loaded.settings).toBe(false);
      expect(loaded.settings.kitchenSchemaVersion).toBe(1);
      expect(getActiveVariant(loaded).furniture).toEqual(f0);
    }
    const vl = migrateProfileSettings({ kitchenProfile: 'vlada' }, true);
    expect(vl.customProfile).toMatchObject({ baseBodyHeight: 710, baseOuterDepth: 460, tallHeight: 2132 });
    const my = migrateProfileSettings({ kitchenProfile: 'my', myProfile: { base: 150, lowerDepth: 482 } }, true);
    expect(my.customProfile).toMatchObject({ legsHeight: 150, baseOuterDepth: 500 });
  });
  it('S02–S03: встроенный холодильник и неизвестный тип — объект и размеры на месте; алиасы', () => {
    const loaded = getActiveVariant(parseProjectText(serializeProject(withKitchen())));
    expect(loaded.furniture.fr).toMatchObject({ width: 600, depth: 600, height: 2100 });
    expect(loaded.furniture.odd).toMatchObject({ type: 'kitchen-unknown-xyz', depth: 460, height: 810 });
    expect(moduleTypeOf(loaded.furniture.k)).toBe('base.storage');
    expect(moduleTypeOf(loaded.furniture.fr)).toBe('tall.fridge.builtin');
    expect(moduleTypeOf(loaded.furniture.odd)).toBe('legacy.custom');
    expect(MODULE_ALIASES['kitchen-drawers-4']).toMatchObject({ moduleTypeId: 'base.storage', presetId: 'four_drawers' });
  });
});

describe('«Мои модули» — сохранить и импортировать', () => {
  it('уникальные id, размеры и конструкция сохранены, повтор имени — копия «(2)»', () => {
    const f = furnitureFromCatalog(cat('kitchen-cabinet'), at, 0, UA);
    const m: MyModule = { id: 'm1', name: 'Мой 600', type: f.type, width: f.width, depth: f.depth, height: f.height, elevation: 0, clearance: 0, tier: 'lower', cabinet: f.cabinet };
    let n = 0;
    const imp = parseModules(modulesToJson([m]), [m], () => true, () => null, () => `new${n++}`);
    expect(imp.errors).toEqual([]);
    expect(imp.modules[0].id).toBe('new0');
    const list = mergeModules([m], imp, false);
    expect(list.map((x) => x.name)).toEqual(['Мой 600', 'Мой 600 (2)']);
    expect(new Set(list.map((x) => x.id)).size).toBe(2);
    expect(list[1]).toMatchObject({ width: 600, depth: 500, height: 820 });
    expect(list[1].cabinet).toEqual(f.cabinet);
  });
});

describe('Проект с Г-угловым, механизмом и столешницей', () => {
  it('сохранение/открытие воспроизводит всё; копия варианта — свои данные', () => {
    loadProject(createProject());
    commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2500 }).map((point) => ({ point })), true, { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 }));
    const l = { ...furnitureFromCatalog(cat('kitchen-corner'), { x: 550, y: 550 }, 0, UA), id: 'l', name: 'Угол' };
    const r = { ...furnitureFromCatalog(cat('kitchen-cabinet'), { x: 1300, y: 310 }, 0, UA), id: 'r' };
    commitVariant('кухня', { ...v(), furniture: { l, r } });
    setMechanism('l', 'carousel');
    setSelection({ kind: 'furniture', ids: ['l', 'r'] });
    countertopFromModules(20);
    const ct = Object.values(v().countertops)[0];
    expect(ct.thickness).toBe(38);
    const before = v();
    const loaded = getActiveVariant(parseProjectText(serializeProject(useEditor.getState().project)));
    expect(loaded.furniture).toEqual(before.furniture);
    expect(loaded.countertops).toEqual(before.countertops);
    expect(loaded.furniture.l.cabinet!.mechanism?.kind).toBe('carousel');
    const copy = newVariant(useEditor.getState().project, 'Копия', before);
    expect(copy.id).not.toBe(before.id);
    expect(copy.furniture).toEqual(before.furniture);
    for (const id of Object.values(copy.countertops)[0].source!.items) expect(copy.furniture[id]).toBeDefined();
  });
});

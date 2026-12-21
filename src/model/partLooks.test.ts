// Отделка по деталям, пипетка, валик, «копия только для выбранных мест» (ТЗ 29.11, п. 46–50).
import { beforeEach, describe, expect, it } from 'vitest';
import { applyLookAt, appearanceAt, brushPick, startPipette, stopBrush } from '../commands/brushActions';
import { copyMaterialFor, materialUseList } from '../commands/finishActions';
import { cabinetParts } from '../geometry/furniture/cabinetParts';
import { parseRoller } from '../io/rollerTemplates';
import { commitVariant, loadProject, undo, useEditor } from '../store/editor';
import { cabinetOf, type CabinetSpec } from './cabinet';
import { catalogEntry } from './catalog';
import { createProject, getActiveVariant } from './factory';
import { addFurniture, furnitureFromCatalog } from './items';
import { applyModuleParts } from './moduleParts';
import { applyLooks, groupKey, isFrontPart, withLook } from './partLooks';

const v = () => getActiveVariant(useEditor.getState().project);
const wardrobe = () => {
  const f = furnitureFromCatalog(catalogEntry('wardrobe')!, { x: 0, y: 0 }, 0);
  return { ...f, cabinet: structuredClone(cabinetOf(f)!) as CabinetSpec };
};

describe('отделка по деталям', () => {
  it('группа «полки» красит все полки; своя у одной полки главнее; фасады и стекло не трогает', () => {
    const f = wardrobe();
    const shelves = cabinetParts(f, f.cabinet).filter((p) => p.role === 'shelf');
    expect(shelves.length).toBeGreaterThan(1);
    const c: CabinetSpec = { ...f.cabinet, looks: { [groupKey('shelf')]: { color: '#112233' }, [shelves[0].key]: { color: '#aa0000' } } };
    const parts = cabinetParts(f, c);
    const s = parts.filter((p) => p.role === 'shelf');
    expect(s[0].color).toBe('#aa0000');
    expect(s.slice(1).every((p) => p.color === '#112233')).toBe(true);
    // фасады — без изменений
    const before = cabinetParts(f, f.cabinet).filter(isFrontPart);
    const after = parts.filter(isFrontPart);
    expect(after.map((p) => p.color)).toEqual(before.map((p) => p.color));
  });

  it('материал детали — его цвет и рисунок; свой цвет снимает рисунок корпуса', () => {
    const f = wardrobe();
    const c: CabinetSpec = { ...f.cabinet, bodyMaterial: 'oak', looks: { [groupKey('side')]: { color: '#ffffff' }, [groupKey('plinth')]: { material: 'walnut' } } };
    const parts = cabinetParts(f, c);
    const side = parts.find((p) => p.role === 'side')!;
    expect(side.color).toBe('#ffffff');
    expect(side.material).toBeUndefined();
    const plinth = parts.find((p) => p.role === 'plinth');
    if (plinth) expect(plinth.material).toBe('walnut');
  });

  it('ключ детали, которой больше нет, не мешает и не теряется; группа переживает смену конструкции', () => {
    const f = wardrobe();
    const looks = withLook(withLook(undefined, 'sec:нет:shelf:нет', { color: '#000001' }), groupKey('shelf'), { color: '#123456' });
    const parts = applyLooks(cabinetParts(f, f.cabinet), looks);
    expect(parts.filter((p) => p.role === 'shelf').every((p) => p.color === '#123456')).toBe(true);
    expect(Object.keys(looks!)).toHaveLength(2);
    // пусто — поле убирается
    expect(withLook({ a: { color: '#111111' } }, 'a', null)).toBeUndefined();
    // материал главнее цвета — цвет не хранится
    expect(withLook(undefined, 'k', { material: 'oak', color: '#fff000' })).toEqual({ k: { material: 'oak' } });
  });

  it('шаблон отделки («Мои модули» / валик) переносит отделку деталей', () => {
    const t = wardrobe();
    const m = { ...wardrobe(), cabinet: { ...wardrobe().cabinet, looks: { [groupKey('shelf')]: { color: '#abcdef' } } } };
    const r = applyModuleParts(t, t.cabinet, m, ['finish']);
    expect(r.patch.cabinet!.looks).toEqual({ [groupKey('shelf')]: { color: '#abcdef' } });
  });
});

describe('пипетка и валик', () => {
  let id = '';
  beforeEach(() => {
    loadProject(createProject());
    const f = furnitureFromCatalog(catalogEntry('wardrobe')!, { x: 1000, y: 1000 }, 0);
    id = f.id;
    commitVariant('шкаф', addFurniture(v(), [f]));
    useEditor.setState({ brush: null });
  });

  it('берёт только цвет детали и кладёт его подряд; выбор не меняется; Esc — выключить', () => {
    const f = v().furniture[id];
    const shelf = cabinetParts(f, cabinetOf(f)!).find((p) => p.role === 'shelf')!;
    const side = cabinetParts(f, cabinetOf(f)!).find((p) => p.role === 'side')!;
    startPipette();
    expect(brushPick({ kind: 'furniture', ids: [id], part: shelf.key })).toBe(true);
    const b = useEditor.getState().brush;
    expect(b?.kind === 'pipette' && b.look).toEqual({ color: shelf.color });
    brushPick({ kind: 'furniture', ids: [id], part: side.key });
    brushPick({ kind: 'furniture', ids: [id], part: 'body:right' });
    const c = cabinetOf(v().furniture[id])!;
    expect(c.looks?.[side.key]).toEqual({ color: shelf.color });
    expect(c.looks?.['body:right']).toEqual({ color: shelf.color });
    expect(useEditor.getState().selection.kind).toBe('none');
    // каждый мазок — своя отмена
    undo();
    expect(cabinetOf(v().furniture[id])!.looks?.['body:right']).toBeUndefined();
    expect(stopBrush()).toBe(true);
    expect(brushPick({ kind: 'furniture', ids: [id] })).toBe(false);
  });

  it('клик по фасаду — свой цвет этого фасада; по шкафу целиком (на плане) — фасады шкафа', () => {
    const f = v().furniture[id];
    const door = cabinetParts(f, cabinetOf(f)!).find(isFrontPart)!;
    expect(applyLookAt({ kind: 'furniture', ids: [id], part: door.key }, { color: '#00ff00' }).ok).toBe(true);
    const sec = cabinetOf(v().furniture[id])!.sections.find((s) => s.facades && Object.values(s.facades).some((x) => x.color === '#00ff00'));
    expect(sec).toBeTruthy();
    applyLookAt({ kind: 'furniture', ids: [id] }, { color: '#0000ff' });
    expect(cabinetOf(v().furniture[id])!.facadeColor).toBe('#0000ff');
    expect(appearanceAt({ kind: 'furniture', ids: [id] })?.color).toBe('#0000ff');
  });

  it('файл шаблонов валика: проверка вида и полей', () => {
    const ok = JSON.stringify({ kind: 'planner-roller-templates', formatVersion: 1, templates: [{ id: 'a', name: 'Белый', kind: 'look', look: { color: '#ffffff' } }, { name: 'Битый', kind: 'look', look: {} }, { name: 'Шкаф', kind: 'cabinet', type: 'wardrobe', cabinet: { sections: [] } }] });
    const r = parseRoller(ok, [{ id: 'a', name: 'x', kind: 'look', look: { color: '#000000' } }], () => 'new');
    expect(r.templates.map((t) => t.name)).toEqual(['Белый']);
    expect(r.templates[0].id).toBe('new');
    expect(r.errors).toHaveLength(2);
    expect(() => parseRoller('{}', [], () => 'x')).toThrow();
  });
});

describe('библиотека: где используется, копия для части мест', () => {
  it('копия меняет ссылку только в отмеченных местах, одна отмена', () => {
    loadProject(createProject());
    const vv = v();
    const floors = {
      a: { id: 'a', target: { kind: 'area' as const, contour: [] }, materialId: 'std-laminate', layers: [{ id: 'l1', kind: 'finish' as const, thickness: 8, materialId: 'std-laminate' }] },
      b: { id: 'b', target: { kind: 'area' as const, contour: [] }, materialId: 'std-laminate', layers: [] },
    };
    commitVariant('пол', { ...vv, finishes: { ...vv.finishes, floors } });
    const uses = materialUseList(useEditor.getState().project, 'std-laminate');
    expect(uses).toHaveLength(2);
    const nid = copyMaterialFor('std-laminate', [uses[0].key])!;
    const f = v().finishes.floors;
    expect(f.a.materialId).toBe(nid);
    expect(f.a.layers[0].materialId).toBe(nid);
    expect(f.b.materialId).toBe('std-laminate');
    expect(useEditor.getState().project.materials[nid].name).toContain('копия');
    undo();
    expect(v().finishes.floors.a.materialId).toBe('std-laminate');
  });
});

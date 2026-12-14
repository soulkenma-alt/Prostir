// Этап E1: создание кухни одной командой, отмена/повтор (E13), группа после сохранения/загрузки и копии варианта,
// «Исключить из группы», пересборка, «В ряд от угла» с препятствием — вопрос.
import { beforeEach, describe, expect, it } from 'vitest';
import { getDerived } from '../geometry/derived';
import { createProject, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { kitchenOfItem, kitchensOf, type KitchenWallRef } from '../model/kitchenLayout';
import { newVariant } from '../model/variants';
import { parseProjectText, serializeProject } from '../io/projectFile';
import type { Point } from '../model/types';
import { commitVariant, loadProject, redo, undo, useEditor } from '../store/editor';
import { buildKitchenInto, createKitchen, excludeFromKitchen, startKitchenBuild, toggleBuildWall, updateKitchenLayout } from './kitchenBuildActions';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);

function wallAt(p: Point, c: Point): KitchenWallRef {
  const g = getDerived(v()).geom;
  let best: { id: string; d: number } | null = null;
  for (const gw of g.walls.values()) {
    const ab = { x: gw.b.x - gw.a.x, y: gw.b.y - gw.a.y };
    const t = Math.max(0, Math.min(1, ((p.x - gw.a.x) * ab.x + (p.y - gw.a.y) * ab.y) / (ab.x * ab.x + ab.y * ab.y)));
    const d = Math.hypot(gw.a.x + ab.x * t - p.x, gw.a.y + ab.y * t - p.y);
    if (!best || d < best.d) best = { id: gw.wall.id, d };
  }
  const gw = g.walls.get(best!.id)!;
  const n = { x: -(gw.b.y - gw.a.y), y: gw.b.x - gw.a.x };
  return { wallId: best!.id, side: (c.x - gw.a.x) * n.x + (c.y - gw.a.y) * n.y > 0 ? 'max' : 'min' };
}
const C = { x: 1500, y: 1250 };

beforeEach(() => {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2500 }).map((point) => ({ point })), true, props));
});

function buildL(upper = false) {
  startKitchenBuild({ shape: 'L', upper });
  toggleBuildWall(wallAt({ x: 0, y: 1250 }, C));
  toggleBuildWall(wallAt({ x: 1500, y: 0 }, C));
  createKitchen();
}

describe('E01/E13: Г-кухня одной командой', () => {
  it('создаётся группа с одним угловым и рядами; Ctrl+Z убирает всё, Ctrl+Y возвращает', () => {
    const before = Object.keys(v().furniture).length;
    const steps = useEditor.getState().past.length;
    buildL();
    const ks = kitchensOf(v());
    expect(ks).toHaveLength(1);
    expect(ks[0].corners).toHaveLength(1);
    expect(ks[0].furniture.length).toBeGreaterThan(3);
    expect(Object.keys(v().furniture).length).toBe(before + ks[0].corners.length + ks[0].furniture.length);
    expect(useEditor.getState().past.length).toBe(steps + 1);
    expect(useEditor.getState().kitchenBuild).toBeNull();
    undo();
    expect(Object.keys(v().furniture).length).toBe(before);
    expect(kitchensOf(v())).toHaveLength(0);
    redo();
    expect(kitchensOf(v())[0].furniture).toEqual(ks[0].furniture);
  });
  it('отмена сборки до «Создать» — ничего не создаётся', () => {
    startKitchenBuild({ shape: 'L' });
    toggleBuildWall(wallAt({ x: 0, y: 1250 }, C));
    toggleBuildWall(wallAt({ x: 1500, y: 0 }, C));
    const steps = useEditor.getState().past.length;
    useEditor.setState({ kitchenBuild: null });
    expect(useEditor.getState().past.length).toBe(steps);
    expect(Object.keys(v().furniture)).toHaveLength(0);
  });
});

describe('Группа кухни: сохранение, копия варианта, правки', () => {
  it('после сохранения и загрузки — та же группа и те же размеры', () => {
    buildL(true);
    const p = parseProjectText(serializeProject(useEditor.getState().project));
    const v2 = getActiveVariant(p);
    expect(v2.kitchens).toEqual(v().kitchens);
    for (const id of kitchensOf(v2)[0].furniture) expect(v2.furniture[id]).toEqual(v().furniture[id]);
  });
  it('копия варианта — группа ссылается на мебель копии; пустой вариант — без группы', () => {
    buildL();
    const p = useEditor.getState().project;
    const copy = newVariant(p, 'Копия', v());
    const k = kitchensOf(copy)[0];
    expect(k.furniture.every((id) => copy.furniture[id])).toBe(true);
    expect(newVariant(p, 'Пустой').kitchens).toBeUndefined();
  });
  it('«Исключить из группы» — предмет на месте, в группе его нет; удалённый — не числится', () => {
    buildL();
    const k = kitchensOf(v())[0];
    const id = k.furniture[0];
    const f = v().furniture[id];
    excludeFromKitchen(id);
    expect(v().furniture[id]).toEqual(f);
    expect(kitchenOfItem(v(), id)).toBeNull();
    const other = k.furniture[1];
    const vv = v();
    const furniture = { ...vv.furniture };
    delete furniture[other];
    commitVariant('Удалить', { ...vv, furniture });
    expect(kitchensOf(v())[0].furniture).not.toContain(other);
  });
  it('«Обновить компоновку» заменяет модули группы, чужая мебель не трогается', () => {
    buildL();
    const k = kitchensOf(v())[0];
    const old = new Set([...k.furniture, ...k.corners]);
    updateKitchenLayout(k.id);
    expect(useEditor.getState().kitchenBuild?.replace).toBe(k.id);
    createKitchen();
    const k2 = kitchensOf(v())[0];
    expect(k2.id).toBe(k.id);
    expect(kitchensOf(v())).toHaveLength(1);
    // модули на прежних местах сохраняют id (ТЗ «Умная кухня» §29), дублей нет
    expect([...k2.furniture, ...k2.corners].every((id) => old.has(id))).toBe(true);
    expect(Object.keys(v().furniture).length).toBe(k2.furniture.length + k2.corners.length);
  });
  it('план с вопросом без ответа не создаётся', () => {
    const vv = v();
    const box = { id: 'b1', name: 'Короб', shape: 'poly' as const, x: 0, y: 0, rotation: 0, width: 0, depth: 0, points: [{ x: 1300, y: 0 }, { x: 1700, y: 0 }, { x: 1700, y: 300 }, { x: 1300, y: 300 }], height: null };
    commitVariant('Короб', { ...vv, boxes: { b1: box } });
    const r = buildKitchenInto(v(), { shape: 'straight', walls: [wallAt({ x: 1500, y: 0 }, C)], corner: 'L', lower: true, upper: false, choices: {}, slots: {} });
    expect('error' in r && r.error).toMatch(/без решения/);
  });
});

describe('«В ряд от угла»: препятствие — вопрос, а не молчаливый перепрыгнувший модуль', () => {
  it('третий модуль упирается в короб — окно с выбором; «Поставить за препятствием» — за коробом; «Остановить» — ряд сброшен', async () => {
    const { addKitchenModule } = await import('../tools/kitchenTool');
    const vv = v();
    const box = { id: 'b1', name: 'Короб', shape: 'poly' as const, x: 0, y: 0, rotation: 0, width: 0, depth: 0, points: [{ x: 1300, y: 0 }, { x: 1700, y: 0 }, { x: 1700, y: 300 }, { x: 1300, y: 300 }], height: null };
    commitVariant('Короб', { ...vv, boxes: { b1: box } });
    const north = wallAt({ x: 1500, y: 0 }, C);
    const g = getDerived(v()).geom.walls.get(north.wallId)!;
    // ряд от угла у x = 0
    const fromStart = Math.min(g.a.x, g.b.x) === g.a.x;
    useEditor.setState({ kitchenRun: { ...north, fromStart }, furnitureDraft: null, kitchen: { tier: 'lower', kind: 'cabinet', width: 600 } });
    addKitchenModule();
    addKitchenModule();
    expect(Object.keys(v().furniture)).toHaveLength(2);
    addKitchenModule();
    const d = useEditor.getState().dialog as { kind: string; message: string; options: { label: string; run: () => void }[] } | null;
    expect(d?.kind).toBe('choice');
    expect(d!.message).toMatch(/Короб/);
    expect(Object.keys(v().furniture)).toHaveLength(2);
    d!.options.find((o) => o.label.startsWith('Поставить'))!.run();
    const xs = Object.values(v().furniture).map((f) => f.x);
    expect(Math.max(...xs)).toBeGreaterThan(1700);
    useEditor.setState({ dialog: null });
    // снова: следующий модуль за коробом встаёт без вопроса (препятствие позади)
    addKitchenModule();
    expect(useEditor.getState().dialog).toBeNull();
  });
});

describe('E2: столешница по кухне — одна команда, пересчёт после перепланировки', () => {
  it('«Столешница по кухне» — одна столешница в группе; Обновить компоновку → ⚠ не нужна, пересчёт с предпросмотром — одна команда', async () => {
    const { countertopFromKitchen, previewCtRebuild, applyCtRebuild } = await import('./countertopActions');
    buildL();
    const k = kitchensOf(v())[0];
    // столешница строится вместе с кухней; «Столешница по кухне» её не дублирует
    const steps = useEditor.getState().past.length;
    countertopFromKitchen(k.id, 20);
    expect(useEditor.getState().past.length).toBe(steps);
    const ks = kitchensOf(v())[0];
    expect(ks.countertops).toHaveLength(1);
    const ct = v().countertops[ks.countertops[0]];
    expect(ct.source?.kitchen).toBe(k.id);
    // повторно — не дублирует
    countertopFromKitchen(k.id, 20);
    expect(Object.keys(v().countertops)).toHaveLength(1);
    // вырез + материал; «независимая» (§30) — сама не пересчитывается, только по команде с предпросмотром
    commitVariant('Вырез', { ...v(), countertops: { [ct.id]: { ...ct, link: 'independent', material: 'stone-white', cutouts: [{ id: 'c1', kind: 'hob', shape: 'rect', edge: 0, along: 300, inset: 60, width: 500, depth: 400 }] } } });
    updateKitchenLayout(k.id);
    useEditor.setState({ kitchenBuild: { ...useEditor.getState().kitchenBuild!, corner: 'blind' } });
    createKitchen();
    const ct2 = v().countertops[ct.id];
    expect(ct2.points).toEqual(ct.points); // контур сам не меняется
    expect(ct2.source!.items.every((id) => v().furniture[id])).toBe(true);
    // крайний модуль ряда убрали — модули изменились
    const k2 = kitchensOf(v())[0];
    const far = k2.furniture.map((id) => v().furniture[id]).filter((f) => f.tier === 'lower').sort((a, b) => b.x + b.y - (a.x + a.y))[0];
    const fur = { ...v().furniture };
    delete fur[far.id];
    commitVariant('Удалить', { ...v(), furniture: fur });
    setSelectionCt(ct.id);
    previewCtRebuild(ct.id);
    expect(useEditor.getState().ctRebuild).toBe(ct.id);
    const before = useEditor.getState().past.length;
    applyCtRebuild();
    expect(useEditor.getState().past.length).toBe(before + 1);
    const ct3 = v().countertops[ct.id];
    expect(ct3.material).toBe('stone-white');
    expect(ct3.points).not.toEqual(ct.points);
    undo();
    expect(v().countertops[ct.id].points).toEqual(ct.points);
  });
});

function setSelectionCt(id: string) {
  useEditor.setState({ selection: { kind: 'countertop', id } });
}

// Мебель при перепланировке (п. 17): статусы относительно исходной, фильтр, «Вернуть на место», «Вернуть».
import { beforeEach, describe, expect, it } from 'vitest';
import { restoreRemoved, returnToBase } from '../commands/furnitureStatusActions';
import { commitProject, commitVariant, loadProject, undo, useEditor } from '../store/editor';
import { catalogEntry } from './catalog';
import { createProject, getActiveVariant } from './factory';
import { filterByStatus, furnitureDiff, furnitureStatusOf, shownByStatus } from './furnitureStatus';
import { addFurniture, furnitureFromCatalog } from './items';
import { newVariant } from './variants';

const v = () => getActiveVariant(useEditor.getState().project);
const all = { keep: true, move: true, remove: true, new: true };
let ids: string[] = [];

beforeEach(() => {
  loadProject(createProject());
  const e = catalogEntry('chest')!;
  const items = [0, 1, 2].map((i) => furnitureFromCatalog(e, { x: 1000 * i, y: 500 }, 0));
  ids = items.map((f) => f.id);
  commitVariant('мебель', addFurniture(v(), items));
  // исходная — первый вариант; второй — его копия (те же id мебели)
  const p = useEditor.getState().project;
  const copy = newVariant(p, 'Вариант 2', v());
  commitProject('вариант', { ...p, variants: [...p.variants, copy], activeVariantId: copy.id, baselineVariantId: p.activeVariantId });
});

const base = () => useEditor.getState().project.variants.find((x) => x.id === useEditor.getState().project.baselineVariantId)!;

describe('статусы мебели относительно исходной', () => {
  it('копия без правок — всё остаётся; перенос, удаление, новый — свои статусы; стены не участвуют', () => {
    expect(furnitureDiff(base(), v()).counts).toEqual({ keep: 3, move: 0, remove: 0, new: 0 });
    const cur = v();
    const { [ids[2]]: _gone, ...rest } = cur.furniture;
    const added = furnitureFromCatalog(catalogEntry('nightstand')!, { x: 300, y: 1500 }, 0);
    commitVariant('правка', { ...cur, furniture: { ...rest, [ids[1]]: { ...cur.furniture[ids[1]], x: cur.furniture[ids[1]].x + 400 }, [added.id]: added } });
    const d = furnitureDiff(base(), v());
    expect(d.counts).toEqual({ keep: 1, move: 1, remove: 1, new: 1 });
    expect(d.status[ids[0]]).toBe('keep');
    expect(d.status[ids[1]]).toBe('move');
    expect(d.from[ids[1]].x).toBe(1000);
    expect(d.removed.map((f) => f.id)).toEqual([ids[2]]);
    expect(furnitureStatusOf(base(), v(), added.id)).toBe('new');
    // в самой исходной статусов нет
    expect(furnitureStatusOf(base(), base(), ids[0])).toBeNull();
  });

  it('поворот — тоже перенос; сдвиг меньше 5 мм — на месте', () => {
    const cur = v();
    commitVariant('поворот', { ...cur, furniture: { ...cur.furniture, [ids[0]]: { ...cur.furniture[ids[0]], rotation: 90 }, [ids[1]]: { ...cur.furniture[ids[1]], x: cur.furniture[ids[1]].x + 3 } } });
    const d = furnitureDiff(base(), v());
    expect(d.status[ids[0]]).toBe('move');
    expect(d.status[ids[1]]).toBe('keep');
  });

  it('фильтр: скрытые статусы не рисуются и не выбираются', () => {
    const cur = v();
    commitVariant('сдвиг', { ...cur, furniture: { ...cur.furniture, [ids[1]]: { ...cur.furniture[ids[1]], y: 900 } } });
    expect(Object.keys(filterByStatus(base(), v(), { ...all, keep: false }))).toEqual([ids[1]]);
    const p = useEditor.getState().project;
    expect(shownByStatus(v(), p, false, { ...all, keep: false })).toBe(v());
    expect(Object.keys(shownByStatus(v(), p, true, { ...all, move: false }).furniture).sort()).toEqual([ids[0], ids[2]].sort());
  });
});

describe('вернуть', () => {
  it('«Вернуть на исходное место» и «Вернуть» удалённый — по одной отмене', () => {
    const cur = v();
    const { [ids[2]]: _gone, ...rest } = cur.furniture;
    commitVariant('правка', { ...cur, furniture: { ...rest, [ids[0]]: { ...cur.furniture[ids[0]], x: 2500, rotation: 180 } } });
    returnToBase(ids[0]);
    expect(furnitureStatusOf(base(), v(), ids[0])).toBe('keep');
    restoreRemoved(ids[2]);
    expect(furnitureDiff(base(), v()).counts.remove).toBe(0);
    undo();
    expect(v().furniture[ids[2]]).toBeUndefined();
    undo();
    expect(v().furniture[ids[0]].x).toBe(2500);
  });
});

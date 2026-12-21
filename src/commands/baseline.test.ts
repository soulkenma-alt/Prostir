// Исходная планировка в сторе (29.11.2026): защита при записи, режим корректировки, история, независимость вариантов.
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, defaultOpening, getActiveVariant } from '../model/factory';
import { addOpening } from '../model/items';
import { addPolyline, addWall, moveWalls, rectangleCorners, type WallProps } from '../model/ops';
import { commitVariant, loadProject, redo, switchVariant, undo, useEditor } from '../store/editor';
import { addVariant, deleteVariant, fixBaseline, toggleBaselineEdit } from './variantActions';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'center', height: 2700 };
const st = () => useEditor.getState();
const v = () => getActiveVariant(st().project);
const parts = () => Object.values(v().walls).filter((w) => w.kind === 'partition').length;
const addPartition = () => commitVariant('Перегородка', addWall(v(), { point: { x: 2000, y: 0 } }, { point: { x: 2000, y: 3000 } }, partition));
type Choice = { kind: 'choice'; options: { label: string; primary?: boolean; run: () => void }[] };
/** Проём под своим id (для проверок по вариантам). */
const withId = (r: { variant: ReturnType<typeof v>; id: string }, id: string) => {
  const { [r.id]: o, ...rest } = r.variant.openings;
  return { ...r.variant, openings: { ...rest, [id]: { ...o, id } } };
};
const answer = (primary: boolean) => (st().dialog as unknown as Choice).options.find((o) => !!o.primary === primary)!.run();

describe('исходная планировка', () => {
  beforeEach(() => {
    loadProject(createProject());
    commitVariant(
      'Комната',
      addPolyline(
        v(),
        rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
        true,
        bearing,
      ),
    );
  });

  it('первый новый вариант предлагает зафиксировать исходную; одна запись в истории', () => {
    const base = v().id;
    const before = st().past.length;
    addVariant(false);
    answer(true);
    expect(st().project.baselineVariantId).toBe(base);
    expect(st().project.variants).toHaveLength(2);
    expect(st().past.length).toBe(before + 1);
    undo();
    expect(st().project.baselineVariantId).toBeUndefined();
    expect(st().project.variants).toHaveLength(1);
    redo();
    expect(st().project.baselineVariantId).toBe(base);
  });

  it('в исходной перегородка не добавляется без корректировки, в режиме корректировки — добавляется, другие варианты не меняются', () => {
    addVariant(false);
    answer(true);
    const other = v().id;
    switchVariant(st().project.baselineVariantId!);
    addPartition();
    expect(parts()).toBe(0);
    expect(st().message?.text).toContain('Исходная планировка защищена');
    toggleBaselineEdit();
    addPartition();
    expect(parts()).toBe(1);
    switchVariant(other);
    expect(st().baselineEdit).toBe(false); // переключение варианта снимает режим корректировки
    expect(parts()).toBe(0);
  });

  it('в обычном варианте перегородки свои: исходная не меняется', () => {
    addVariant(false);
    answer(true);
    addPartition();
    expect(parts()).toBe(1);
    switchVariant(st().project.baselineVariantId!);
    expect(parts()).toBe(0);
  });

  it('несущие стены можно уточнять и в исходной — правка переходит во все варианты', () => {
    addVariant(false);
    answer(false); // без фиксации
    fixBaseline();
    const base = st().project.baselineVariantId!;
    switchVariant(base);
    const before = Object.keys(v().walls).length;
    commitVariant('Стена', addWall(v(), { point: { x: 4000, y: 0 } }, { point: { x: 6000, y: 0 } }, bearing));
    expect(Object.keys(v().walls).length).toBeGreaterThan(before);
    const other = st().project.variants.find((x) => x.id !== base)!;
    expect(Object.keys(other.walls).length).toBe(Object.keys(v().walls).length);
  });

  // решение 11.12.2026: при корректировке ошибок исходной несущие стены меняются и во всех вариантах; перегородки — нет
  it('корректировка исходной: сдвиг несущей стены переходит во все варианты, перегородки остаются своими', () => {
    addVariant(false);
    answer(true);
    const base = st().project.baselineVariantId!;
    const other = v().id;
    addPartition(); // своя перегородка у нового варианта
    switchVariant(base);
    toggleBaselineEdit();
    // обмер ошибся: правая несущая стена на 100 мм дальше
    const right = Object.values(v().walls).find((w) => w.kind === 'bearing' && v().nodes[w.startNodeId].x === 4000 && v().nodes[w.endNodeId].x === 4000)!;
    commitVariant('Уточнить обмер', moveWalls(v(), [right.id], { x: 100, y: 0 }, false));
    const xs = (id: string) => {
      const vv = st().project.variants.find((x) => x.id === id)!;
      const w = vv.walls[right.id];
      return [vv.nodes[w.startNodeId].x, vv.nodes[w.endNodeId].x];
    };
    expect(xs(base)).toEqual([4100, 4100]);
    expect(xs(other)).toEqual([4100, 4100]);
    const vOther = st().project.variants.find((x) => x.id === other)!;
    expect(Object.values(vOther.walls).filter((w) => w.kind === 'partition')).toHaveLength(1);
    expect(Object.values(v().walls).filter((w) => w.kind === 'partition')).toHaveLength(0);
  });

  // решение 11.12.2026: исправление проёма в несущей стене исходной — во все варианты, где его не меняли
  it('корректировка исходной: проём в несущей стене меняется во всех вариантах, кроме изменивших его по-своему', () => {
    const top = Object.values(v().walls).find((w) => v().nodes[w.startNodeId].y === 0 && v().nodes[w.endNodeId].y === 0)!;
    commitVariant('Окно', withId(addOpening(v(), { ...defaultOpening('window'), wallId: top.id, offset: 2000 }), 'win'));
    addVariant(false);
    answer(true);
    const base = st().project.baselineVariantId!;
    const v2 = v().id;
    addVariant(false); // третий — своё окно шире
    const v3 = v().id;
    commitVariant('Окно шире', { ...v(), openings: { ...v().openings, win: { ...v().openings.win, width: 1800 } } });
    switchVariant(base);
    toggleBaselineEdit();
    commitVariant('Окно по обмеру', { ...v(), openings: { ...v().openings, win: { ...v().openings.win, width: 1500 } } });
    const win = (id: string) => st().project.variants.find((x) => x.id === id)!.openings.win;
    expect(win(base).width).toBe(1500);
    expect(win(v2).width).toBe(1500);
    expect(win(v3).width).toBe(1800);
    expect(st().message?.text).toContain('не перенесён');
    // новый проём в несущей стене — во все варианты; удалённый — из всех, где не меняли
    const left = Object.values(v().walls).find((w) => v().nodes[w.startNodeId].x === 0 && v().nodes[w.endNodeId].x === 0)!;
    commitVariant('Дверь', withId(addOpening(v(), { ...defaultOpening('door'), wallId: left.id, offset: 1500 }), 'door'));
    expect(win(v2)).toBeDefined();
    expect(st().project.variants.every((x) => x.openings.door)).toBe(true);
    const { door: _d, ...rest } = v().openings;
    commitVariant('Без двери', { ...v(), openings: rest });
    expect(st().project.variants.some((x) => x.openings.door)).toBe(false);
  });

  it('проём исходной без корректировки не меняется, обычный вариант свои проёмы в другие не переносит', () => {
    const top = Object.values(v().walls).find((w) => v().nodes[w.startNodeId].y === 0 && v().nodes[w.endNodeId].y === 0)!;
    commitVariant('Окно', withId(addOpening(v(), { ...defaultOpening('window'), wallId: top.id, offset: 2000 }), 'win'));
    addVariant(false);
    answer(true);
    const base = st().project.baselineVariantId!;
    commitVariant('Окно шире', { ...v(), openings: { ...v().openings, win: { ...v().openings.win, width: 1800 } } });
    expect(st().project.variants.find((x) => x.id === base)!.openings.win.width).toBe(1300);
  });

  it('удаление исходного варианта снимает отметку', () => {
    addVariant(false);
    answer(true);
    switchVariant(st().project.baselineVariantId!);
    deleteVariant();
    (st().dialog as unknown as { onConfirm: () => void }).onConfirm();
    expect(st().project.variants).toHaveLength(1);
    expect(st().project.baselineVariantId).toBeUndefined();
  });
});

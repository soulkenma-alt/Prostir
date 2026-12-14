// Рабочие пространства и виды (ТЗ 29.11, п. 5–6, 61): «Отделка» только выбирает; переключение не сбрасывает выбор;
// развёртка берёт цель из выбранного; перенос на развёртке меняет общую модель одной записью истории.
import { beforeEach, describe, expect, it } from 'vitest';
import { deleteSelection, rotateSelection } from '../commands/actions';
import { buildElevation } from '../geometry/elevation';
import { getDerived } from '../geometry/derived';
import { catalogEntry } from '../model/catalog';
import { createProject, getActiveVariant } from '../model/factory';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners } from '../model/ops';
import { commitVariant, loadProject, setSelection, undo, useEditor } from '../store/editor';
import { switchTool } from '../tools';
import { applyMove, holeFromOutline, placeHoleAt } from '../commands/elevationActions';
import { setViewMode, setWorkspace } from './workspace';

const st = () => useEditor.getState();
const v = () => getActiveVariant(st().project);
const bearing = { thickness: 200, kind: 'bearing' as const, alignment: 'right' as const, height: 2700 };

describe('пространства и виды', () => {
  let cabId = '';
  beforeEach(() => {
    loadProject(createProject());
    useEditor.setState({ workspace: 'design', viewMode: '2d', elevation: null });
    commitVariant(
      'Комната',
      addPolyline(
        v(),
        rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
        true,
        bearing,
      ),
    );
    const c = getDerived(v()).rooms[0].contour;
    const y0 = Math.min(...c.map((p) => p.y));
    const x0 = Math.min(...c.map((p) => p.x));
    const cab = furnitureFromCatalog(catalogEntry('kitchen-cabinet')!, { x: 0, y: 0 }, 0);
    cabId = cab.id;
    commitVariant('Шкаф', addFurniture(v(), [{ ...cab, x: x0 + 1000, y: y0 + cab.depth / 2 }]));
  });

  it('в «Отделке» выбор сохраняется, а удаление, поворот и инструменты рисования — нет', () => {
    setSelection({ kind: 'furniture', ids: [cabId] });
    setWorkspace('finish');
    expect(st().selection).toEqual({ kind: 'furniture', ids: [cabId] });
    const before = st().past.length;
    deleteSelection();
    rotateSelection(90);
    expect(v().furniture[cabId]).toBeDefined();
    expect(st().past.length).toBe(before);
    expect(st().message?.text).toContain('Проектировании');
    switchTool('wall');
    expect(st().tool).toBe('select');
    setWorkspace('design');
    expect(st().selection).toEqual({ kind: 'furniture', ids: [cabId] });
    switchTool('wall');
    expect(st().tool).toBe('wall');
  });

  it('развёртка: цель по выбранному шкафу; вид и пространство независимы', () => {
    setSelection({ kind: 'furniture', ids: [cabId] });
    setViewMode('elevation');
    expect(st().viewMode).toBe('elevation');
    const t = st().elevation!;
    expect(t).not.toBeNull();
    const e = buildElevation(v(), t)!;
    expect(e.items.some((i) => i.kind === 'furniture' && i.id === cabId)).toBe(true);
    setWorkspace('finish');
    expect(st().viewMode).toBe('elevation');
    expect(st().elevation).toEqual(t);
  });

  it('перенос шкафа на развёртке: вдоль стены и вверх — одна запись, отменяется', () => {
    setSelection({ kind: 'furniture', ids: [cabId] });
    setViewMode('elevation');
    const e = buildElevation(v(), st().elevation!)!;
    const it = e.items.find((i) => i.kind === 'furniture' && i.id === cabId)!;
    const f0 = v().furniture[cabId];
    const w = e.walls[it.wall];
    const before = st().past.length;
    applyMove(v(), e, it, 300, 100);
    const f1 = v().furniture[cabId];
    expect(st().past.length).toBe(before + 1);
    expect(f1.x - f0.x).toBeCloseTo(w.u.x * 300, 6);
    expect(f1.y - f0.y).toBeCloseTo(w.u.y * 300, 6);
    expect(f1.elevation).toBe(f0.elevation + 100);
    undo();
    expect(v().furniture[cabId].x).toBe(f0.x);
  });

  it('развёртка: ниша кликом — со стороны, на которую смотрим, не глубже стены; контур по точкам — отверстие, неверный — отказ', () => {
    setSelection({ kind: 'none' });
    setViewMode('elevation');
    const e = buildElevation(v(), st().elevation!)!;
    const w = e.walls[0];
    const before = st().past.length;
    const id = placeHoleAt(v(), w, w.x0 + 1000, 1300, true)!;
    const n = v().openings[id];
    expect(n.kind).toBe('hole');
    expect(n.cut).toMatchObject({ kind: 'recess', side: w.surface.side });
    expect(n.sill).toBe(1300 - n.height / 2);
    expect(st().past.length).toBe(before + 1);
    // контур: треугольник
    const tri = [
      { x: w.x0 + 2000, z: 1000 },
      { x: w.x0 + 2400, z: 1000 },
      { x: w.x0 + 2200, z: 1500 },
    ];
    const h = holeFromOutline(v(), w, tri, {})!;
    const o = v().openings[h];
    expect(o.profile?.shape).toBe('polygon');
    expect([o.width, o.height, o.sill]).toEqual([400, 500, 1000]);
    expect(o.cut).toBeUndefined();
    // самопересечение — не записывается
    const n0 = st().past.length;
    expect(holeFromOutline(v(), w, [tri[0], { x: w.x0 + 2400, z: 1500 }, tri[1], { x: w.x0 + 2000, z: 1500 }], {})).toBeNull();
    expect(st().past.length).toBe(n0);
  });
});

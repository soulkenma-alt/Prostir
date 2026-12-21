// Сохранность данных отделки (разбор 11.12.2026, §1): ссылки на материал везде, копия не трогает смету, слои при смене покрытия,
// полотно — отсоединить / разделить, потолок — снять покрытие или удалить с зонами, заблокированный слой.
import { beforeEach, describe, expect, it } from 'vitest';
import { getDerived } from '../geometry/derived';
import { floorLayoutOf } from '../geometry/finish/floorLayout';
import { createProject, getActiveVariant } from '../model/factory';
import { finishRefs, replaceRefs } from '../model/materialRefs';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { commitVariant, loadProject, setLayer, undo, useEditor } from '../store/editor';
import { copyMaterialFor, materialUseList, newMaterial, resetOrDeleteMaterial } from './finishActions';
import { canvasMembers, detachFromCanvas, floorForRooms, floorSwapCompare, floorSwapNote, splitCanvas, swapFloorLayers } from './floorActions';
import { addFinish } from './finishOptionActions';
import { ceilingForRooms, clearCeilingMain, deleteCeiling } from './wallCeilingActions';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const rooms = () => getDerived(v()).rooms.filter((r) => r.labelId);
const floors = () => Object.values(v().finishes.floors);
const ceilings = () => Object.values(v().finishes.ceilings);

function withZoneAndDecor(materialId: string) {
  const c = ceilings()[0];
  const r = rooms().find((x) => x.labelId === c.labelId)!;
  const xs = r.contour.map((p) => p.x);
  const ys = r.contour.map((p) => p.y);
  const x0 = Math.min(...xs) + 300;
  const y0 = Math.min(...ys) + 300;
  const next = {
    ...c,
    zones: [{ id: 'z1', name: 'Короб', drop: 100, materialId, contour: [{ x: x0, y: y0 }, { x: x0 + 1000, y: y0 }, { x: x0 + 1000, y: y0 + 1000 }, { x: x0, y: y0 + 1000 }] }],
    decor: [{ id: 'd1', kind: 'cornice' as const, along: 'perimeter' as const, materialId }],
  };
  commitVariant('зона', { ...v(), finishes: { ...v().finishes, ceilings: { ...v().finishes.ceilings, [c.id]: next } } });
}

describe('сохранность отделки', () => {
  beforeEach(() => {
    loadProject(createProject());
    for (const [a, b] of [
      [
        { x: 0, y: 0 },
        { x: 4000, y: 3000 },
      ],
      [
        { x: 0, y: -3200 },
        { x: 4000, y: -200 },
      ],
    ])
      commitVariant(
        'R',
        addPolyline(
          v(),
          rectangleCorners(a, b).map((point) => ({ point })),
          true,
          bearing,
        ),
      );
  });

  it('ссылки: зоны и декор потолка, плинтус; замена не трогает работы сметы', () => {
    ceilingForRooms([rooms()[0].labelId!], 'std-ceilingPaint');
    withZoneAndDecor('std-ceilingPaint');
    const fin = { ...v().finishes, extras: [{ id: 'w', kind: 'work' as const, name: 'Покраска', unit: 'м²', qtyFrom: 'ceiling' as const }] };
    const refs = finishRefs(fin, 'std-ceilingPaint');
    expect(refs.map((r) => r.place).sort()).toEqual(['ceiling', 'czone', 'decor']);
    const next = replaceRefs(fin, 'std-ceilingPaint', 'X', (k) => k.startsWith('czone'));
    expect(next.extras).toEqual(fin.extras);
    const c = Object.values(next.ceilings)[0];
    expect(c.materialId).toBe('std-ceilingPaint');
    expect(c.zones![0].materialId).toBe('X');
    expect(c.decor![0].materialId).toBe('std-ceilingPaint');
  });

  it('свой материал в зоне потолка и в сохранённой отделке — удалить нельзя, место в списке', () => {
    const id = newMaterial('ceilingPaint');
    ceilingForRooms([rooms()[0].labelId!], 'std-ceilingPaint');
    withZoneAndDecor(id);
    expect(materialUseList(useEditor.getState().project, id).map((u) => u.ref.place).sort()).toEqual(['czone', 'decor']);
    // новая пустая отделка — прежняя (с материалом) уходит в снимок
    addFinish('empty');
    const uses = materialUseList(useEditor.getState().project, id);
    expect(uses.length).toBe(2);
    expect(uses.every((u) => u.optionId)).toBe(true);
    expect(uses[0].label).toContain('сохранённая');
    resetOrDeleteMaterial(id);
    expect(useEditor.getState().project.materials[id]).toBeTruthy();
  });

  it('копия для части мест сохраняет работы и расходы сметы, одна отмена', () => {
    floorForRooms(
      rooms().map((r) => ({ labelId: r.labelId! })),
      'std-laminate',
      false,
    );
    const extras = [{ id: 'w', kind: 'work' as const, name: 'Укладка', unit: 'м²', qtyFrom: 'floor' as const, price: 200 }];
    commitVariant('смета', { ...v(), finishes: { ...v().finishes, extras } });
    const uses = materialUseList(useEditor.getState().project, 'std-laminate').filter((u) => u.ref.place === 'floor');
    expect(uses.length).toBe(2);
    const past = useEditor.getState().past.length;
    const nid = copyMaterialFor('std-laminate', [uses[0].key]);
    expect(nid).toBeTruthy();
    expect(v().finishes.extras).toEqual(extras);
    expect(floors().filter((f) => f.materialId === nid).length).toBe(1);
    expect(useEditor.getState().past.length).toBe(past + 1);
  });

  it('ламинат → плитка: подложка меняется на клей, стяжка остаётся; окно показывает разницу', () => {
    floorForRooms([{ labelId: rooms()[0].labelId! }], 'std-laminate', false);
    const f = floors()[0];
    expect(f.layers.map((l) => l.kind)).toEqual(['screed', 'underlay', 'finish']);
    const layers = swapFloorLayers(f.layers, 'std-floorTile');
    expect(layers.map((l) => l.kind)).toEqual(['screed', 'adhesive', 'finish']);
    expect(layers[0].id).toBe(f.layers[0].id);
    const note = floorSwapNote(f, 'std-floorTile')!;
    expect(note.before).toContain('подложка');
    expect(note.after).toContain('клей');
    // тот же вид покрытия — слоёв не меняем
    expect(floorSwapNote(f, 'std-laminate')).toBeNull();
    // таблица окна: сверху вниз, подложка уходит, клей новый, итог и перепад
    const cmp = floorSwapCompare('Комната', f, 'std-floorTile')!;
    expect(cmp.before.map((r) => r.mark ?? '')).toEqual(['changed', 'gone', '']);
    expect(cmp.after.map((r) => r.mark ?? '')).toEqual(['changed', 'new', '']);
    expect(cmp.after[1].name.toLowerCase()).toContain('клей');
    expect(cmp.dh).toBe(note.dh);
    // несколько комнат: по умолчанию — слои под новое покрытие
    floorForRooms([{ labelId: rooms()[0].labelId! }], 'std-floorTile', false);
    expect(floors()[0].layers.map((l) => l.kind)).toEqual(['screed', 'adhesive', 'finish']);
  });

  it('полотно: отсоединить главную комнату — сетка у обеих на месте, разделить — у каждой своё', () => {
    floorForRooms(
      rooms().map((r) => ({ labelId: r.labelId! })),
      'std-laminate',
      true,
    );
    const [a, b] = canvasMembers(v(), floors()[0].id);
    expect(b).toBeTruthy();
    const sa = floorLayoutOf(v(), useEditor.getState().project, a.id)!.spec;
    const sb = floorLayoutOf(v(), useEditor.getState().project, b.id)!.spec;
    detachFromCanvas(a.id);
    expect(canvasMembers(v(), a.id).length).toBe(1);
    expect(canvasMembers(v(), b.id).length).toBe(1);
    const ta = floorLayoutOf(v(), useEditor.getState().project, a.id)!.spec;
    const tb = floorLayoutOf(v(), useEditor.getState().project, b.id)!.spec;
    expect(ta.origin.x).toBeCloseTo(sa.origin.x, 0);
    expect(tb.origin.y).toBeCloseTo(sb.origin.y, 0);
    expect(tb.angle).toBe(sb.angle);
    undo();
    splitCanvas(b.id);
    expect(floors().every((f) => !f.layout?.canvasId)).toBe(true);
  });

  it('потолок: снять основное покрытие — зоны и декор остаются; удалить всё — после вопроса', () => {
    ceilingForRooms([rooms()[0].labelId!], 'std-ceilingPaint');
    withZoneAndDecor('std-ceilingPaint');
    const lid = rooms()[0].labelId!;
    clearCeilingMain(lid);
    const c = ceilings()[0];
    expect(c.materialId).toBeUndefined();
    expect(c.zones!.length).toBe(1);
    expect(c.decor!.length).toBe(1);
    deleteCeiling(lid);
    const d = useEditor.getState().dialog;
    expect(d?.kind).toBe('choice');
    expect(ceilings().length).toBe(1);
    if (d?.kind === 'choice') d.options.find((o) => o.primary)!.run();
    expect(ceilings().length).toBe(0);
  });

  it('заблокированный слой — ничего не меняется', () => {
    setLayer('finish', { locked: true });
    const before = v();
    expect(floorForRooms([{ labelId: rooms()[0].labelId! }], 'std-laminate', false)).toBe(0);
    expect(v()).toBe(before);
  });
});

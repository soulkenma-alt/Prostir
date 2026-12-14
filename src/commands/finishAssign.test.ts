// Разбор «Отделки», этап 2: цель назначения слева (выбранная комната или отмеченные), стандартные слои с «было / станет»,
// что вернёт «Вернуть стандартные значения».
import { beforeEach, describe, expect, it } from 'vitest';
import { getDerived } from '../geometry/derived';
import { createProject, getActiveVariant } from '../model/factory';
import { STD_MATERIALS } from '../model/finishCatalog';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { assignTargets } from '../ui/FinishMulti';
import { stdDiff } from '../ui/FinishPanels';
import { floorForRooms, restoreStandardLayers, standardLayersNote, updateFloorLayer } from './floorActions';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const rooms = () => getDerived(v()).rooms.filter((r) => r.labelId);

describe('назначение отделки, этап 2', () => {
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
      commitVariant('R', addPolyline(v(), rectangleCorners(a, b).map((point) => ({ point })), true, bearing));
  });

  it('цель: выбранная комната — только она, даже при отметках; без выбора — отмеченные', () => {
    const [a, b] = rooms();
    useEditor.setState({ finishMarked: [a.labelId!, b.labelId!], selection: { kind: 'none' } });
    expect(assignTargets().rooms.map((r) => r.key)).toEqual([a.key, b.key]);
    expect(assignTargets().only).toBe(false);
    useEditor.setState({ selection: { kind: 'room', point: b.labelPoint } });
    const t = assignTargets();
    expect(t.only).toBe(true);
    expect(t.rooms.map((r) => r.key)).toEqual([b.key]);
    expect(t.marked).toBe(2);
    useEditor.setState({ finishMarked: [], selection: { kind: 'none' } });
    expect(assignTargets().rooms).toEqual([]);
  });

  it('«Восстановить стандартные слои»: окно было / станет, покрытие то же', () => {
    const r = rooms()[0];
    floorForRooms([{ labelId: r.labelId!, type: r.type }], 'std-laminate', false);
    const f = Object.values(v().finishes.floors)[0];
    expect(standardLayersNote(f.id, r.type)).toBeNull();
    const screed = f.layers.find((l) => l.kind === 'screed')!;
    updateFloorLayer(f.id, screed.id, { thickness: 30 });
    const note = standardLayersNote(f.id, r.type)!;
    expect(note.dh).toBe(20);
    restoreStandardLayers(f.id, r.type);
    const d = useEditor.getState().dialog as { kind: string; message?: string; options?: { label: string; run: () => void }[] } | null;
    expect(d?.message).toContain('Было: стяжка 30');
    d!.options!.find((o) => o.label === 'Восстановить')!.run();
    const after = Object.values(v().finishes.floors)[0];
    expect(after.layers.find((l) => l.kind === 'screed')!.thickness).toBe(50);
    expect(after.materialId).toBe('std-laminate');
  });

  it('«Вернуть стандартные значения» перечисляет изменённые поля', () => {
    const std = STD_MATERIALS.find((m) => m.id === 'std-laminate')!;
    const d = stdDiff({ ...std, price: 450, name: 'Мой ламинат' }, std);
    expect(d).toContain('цена: 450 → пусто');
    expect(d).toContain(`название: Мой ламинат → ${std.name}`);
    expect(d).toHaveLength(2);
    expect(stdDiff(std, std)).toEqual([]);
  });
});

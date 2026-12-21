// Смета отделки (п. 57): площади, количество с запасом, упаковки, цена за упаковку, пустая цена ≠ 0, работы по площадям, фильтр по помещению.
import { describe, expect, it } from 'vitest';
import { addPolyline, rectangleCorners } from '../../model/ops';

describe('смета отделки', () => {
  it('пол, стены, потолок, цены и работы', async () => {
    const { loadProject, commitVariant, useEditor } = await import('../../store/editor');
    const { createProject, getActiveVariant } = await import('../../model/factory');
    const { addFloorFinish } = await import('../../commands/floorActions');
    const { applyToRoomWalls, setCeiling } = await import('../../commands/wallCeilingActions');
    const { addAreaWorks, setMaterialPrice, updateExtra } = await import('../../commands/estimateActions');
    const { buildEstimate, estimateTable } = await import('./estimate');
    const { getDerived } = await import('../derived');
    loadProject(createProject());
    const V = () => getActiveVariant(useEditor.getState().project);
    const P = () => useEditor.getState().project;
    const props = { thickness: 100, kind: 'partition' as const, alignment: 'right' as const, height: 2700 };
    commitVariant(
      'комната',
      addPolyline(
        V(),
        rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2000 }).map((point) => ({ point })),
        true,
        props,
      ),
    );
    const room = getDerived(V()).rooms[0];
    addFloorFinish({ kind: 'room', labelId: room.labelId! }, 'laminate');
    applyToRoomWalls(getDerived(V()).rooms[0], 'std-paint');
    setCeiling(room.labelId!, { materialId: 'std-ceilingPaint' });

    let e = buildEstimate(V(), P());
    expect(e.floorArea).toBeCloseTo(6e6, -2);
    expect(e.wallArea).toBeCloseTo(10000 * 2700, -2);
    expect(e.ceilingArea).toBeCloseTo(6e6, -2);
    // все цены пустые — суммы нет, но ничего не считается нулём
    expect(e.total).toBe(0);
    expect(e.missing).toBe(e.rows.length);
    const lam = e.rows.find((r) => r.materialId === 'std-laminate')!;
    expect(lam.qty).toBeCloseTo(6 * 1.07, 2);
    expect(lam.packs).toBe(Math.ceil((6 * 1.07) / 2.13));
    expect(lam.cost).toBeUndefined();
    // грунт — сопутствующий к краске (стены и потолок)
    expect(e.rows.some((r) => r.section === 'related' && r.materialId === 'std-primer')).toBe(true);

    setMaterialPrice('std-laminate', 600, 'pack');
    addAreaWorks();
    const floorWork = V().finishes.extras!.find((x) => x.qtyFrom === 'floor')!;
    updateExtra(floorWork.id, { price: 100 });
    e = buildEstimate(V(), P());
    const lam2 = e.rows.find((r) => r.materialId === 'std-laminate')!;
    expect(lam2.cost).toBe(lam2.packs! * 600);
    expect(e.extras.find((x) => x.id === floorWork.id)!.amount).toBeCloseTo(6, 2);
    expect(e.works).toBeCloseTo(600, 2);
    expect(e.total).toBeCloseTo(lam2.cost! + 600, 2);
    expect(estimateTable(e, ';')).toContain('Итого');

    // фильтр: чужое помещение — пусто
    const none = buildEstimate(V(), P(), 'нет-такого');
    expect(none.rows.length).toBe(0);
    expect(none.floorArea).toBe(0);
    const mine = buildEstimate(V(), P(), room.labelId!);
    expect(mine.rows.length).toBe(e.rows.length);
  });
});

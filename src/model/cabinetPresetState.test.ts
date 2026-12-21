// «Готовые конфигурации»: какая выбрана и изменена ли вручную; своя ручка у одного фасада.
import { describe, expect, it } from 'vitest';
import { editCabinet, setSection } from '../commands/cabinetActions';
import { updateFurnitureAction } from '../commands/actions';
import { cabinetParts } from '../geometry/furniture/cabinetParts';
import { loadProject, useEditor } from '../store/editor';
import { cabinetOf } from './cabinet';
import { applyPreset, hasCustomConstruction, presetsFor, presetState } from './cabinetPresets';
import { catalogEntry } from './catalog';
import { createProject, getActiveVariant } from './factory';
import { addFurniture, furnitureFromCatalog } from './items';
import type { FurnitureItem } from './types';

const item = (type: string): FurnitureItem => furnitureFromCatalog(catalogEntry(type)!, { x: 0, y: 0 });
const current = (id: string) => Object.values(getActiveVariant(useEditor.getState().project).furniture).find((x) => x.id === id)!;

describe('готовые конфигурации', () => {
  it('после применения — выбрана и не изменена; правка руками — «изменено вручную»', () => {
    for (const type of ['kitchen-drawers', 'wardrobe', 'kitchen-cabinet']) {
      for (const p of presetsFor(type)) {
        const f = item(type);
        const pr = createProject();
        loadProject({ ...pr, variants: [addFurniture(getActiveVariant(pr), [f])] });
        updateFurnitureAction([f.id], applyPreset(f, cabinetOf(f), p), 'пресет');
        const st = presetState(type, cabinetOf(current(f.id))!);
        expect(st?.preset.id, `${type}/${p.id}`).toBe(p.id);
        expect(st?.modified, `${type}/${p.id}`).toBe(false);
        expect(hasCustomConstruction(type, cabinetOf(current(f.id))!)).toBe(false);
      }
    }
    const f = item('kitchen-drawers');
    const pr = createProject();
    loadProject({ ...pr, variants: [addFurniture(getActiveVariant(pr), [f])] });
    const p4 = presetsFor('kitchen-drawers').find((p) => p.id === 'four_drawers')!;
    updateFurnitureAction([f.id], applyPreset(f, cabinetOf(f), p4), 'пресет');
    editCabinet(f.id, (x) => setSection(x, x.sections[0].id, { drawers: x.sections[0].drawers.slice(0, 2) }), 'руками');
    const c = cabinetOf(current(f.id))!;
    expect(presetState('kitchen-drawers', c)?.modified).toBe(true);
    expect(hasCustomConstruction('kitchen-drawers', c)).toBe(true);
  });

  it('своя ручка одного фасада не меняет ручки остальных', () => {
    const f = item('kitchen-drawers');
    const c = cabinetOf(f)!;
    const sec = c.sections[0];
    const d0 = sec.drawers[0].id;
    const c2 = { ...c, sections: [{ ...sec, facades: { [`drawer:${d0}`]: { handle: { kind: 'knob' as const } } } }] };
    const handles = (cc: typeof c) => cabinetParts(f, cc).filter((p) => p.key.endsWith(':handle'));
    const before = handles(c);
    const after = handles(c2);
    expect(after.length).toBeGreaterThan(1);
    const changed = after.filter((p) => JSON.stringify(p) !== JSON.stringify(before.find((b) => b.key === p.key)));
    expect(changed.map((p) => p.key)).toEqual([`sec:${sec.id}:drawer:${d0}:handle`]);
  });
});

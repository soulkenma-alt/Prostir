// Решение пользователя 25.11.2026: прошлую кухню в комнате (не собранную мастером) мастер предлагает заменить —
// её предметы убираются той же командой, что и сборка (одна отмена).
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { loadProject, commitVariant, undo, useEditor } from '../store/editor';
import { applyVariant, openKitchenWizard, proposeVariants, setNeeds } from './kitchenWizardActions';
import { strayKitchenItems } from '../geometry/kitchen/kitchenSmart';
import { catalogEntry } from '../model/catalog';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import { CORNER_TYPE } from '../model/kitchenLayout';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
let oldIds: string[] = [];

beforeEach(() => {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })), true, props));
  const e = catalogEntry('kitchen-filler')!;
  const olds = [
    furnitureFromCatalog(e, { x: 150, y: 400 }, 0),
    furnitureFromCatalog(e, { x: 3450, y: 400 }, 0),
    furnitureFromCatalog(e, { x: 150, y: 2400 }, 180),
    furnitureFromCatalog(e, { x: 3450, y: 2400 }, 180),
  ];
  commitVariant('прошлая кухня', addFurniture(v(), olds));
  oldIds = Object.keys(v().furniture);
});

describe('прошлая кухня в комнате', () => {
  it('находится: кухонные предметы вне кухонь мастера', () => {
    openKitchenWizard(null);
    expect(strayKitchenItems(v(), useEditor.getState().kitchenWizard!.needs).map((f) => f.id).sort()).toEqual([...oldIds].sort());
  });

  it('«Заменить новой кухней»: угловой встаёт, применение убирает старое; одна отмена возвращает всё', () => {
    openKitchenWizard(null);
    setNeeds({ corner: 'L', shape: 'L', clearOld: true });
    proposeVariants();
    const list = useEditor.getState().kitchenWizard!.results ?? [];
    const withCorner = list.findIndex((c) => c.plan.items.some((f) => f.type === CORNER_TYPE.L));
    expect(withCorner, 'есть вариант с Г-угловым').toBeGreaterThanOrEqual(0);
    expect(list[withCorner].status).not.toBe('problem');
    const before = v();
    applyVariant(withCorner);
    for (const id of oldIds) expect(v().furniture[id], 'старый добор убран').toBeUndefined();
    expect(Object.values(v().furniture).some((f) => f.type === CORNER_TYPE.L)).toBe(true);
    undo();
    expect(v()).toBe(before);
  });

  it('«Оставить»: старое на месте', () => {
    openKitchenWizard(null);
    setNeeds({ clearOld: false });
    proposeVariants();
    applyVariant(0);
    for (const id of oldIds) expect(v().furniture[id]).toBeDefined();
  });
});

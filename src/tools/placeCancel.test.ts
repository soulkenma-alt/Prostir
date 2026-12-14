// ПКМ / Esc при размещении: незавершённое размещение отменяется, поставленное остаётся, история не меняется.
// Короткий ПКМ на плане и Esc вызывают одно и то же: `currentTool().cancel()`, а если инструменту нечего отменять — «Выбор».
import { beforeEach, describe, expect, it } from 'vitest';
import { pickFurnitureTemplate, setKitchenPlace } from '../commands/draftActions';
import { getDerived } from '../geometry/derived';
import { catalogEntry } from '../model/catalog';
import { createProject, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { addKitchenModule } from './kitchenTool';
import { currentTool, switchTool } from './index';
import type { ToolPointer } from './types';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const count = () => Object.keys(v().furniture).length;
const at = (x: number, y: number, button = 0): ToolPointer => ({ world: { x, y }, screen: { x, y }, pointerType: 'mouse', button, shift: false, ctrl: false, alt: false });
/** то, что делают короткий ПКМ на плане и Esc */
const cancelPlacement = () => {
  if (!currentTool().cancel()) switchTool('select');
};

beforeEach(() => {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2500 }).map((point) => ({ point })), true, props));
});

describe('ПКМ / Esc при размещении мебели', () => {
  it('призрак шкафа → отмена: предмет не создан, «Выбор», черновик и призрак убраны, история та же', () => {
    const steps = useEditor.getState().past.length;
    setKitchenPlace('single');
    pickFurnitureTemplate(catalogEntry('kitchen-cabinet')!);
    expect(useEditor.getState().tool).toBe('furniture');
    currentTool().pointerMove(at(1500, 1200));
    expect(useEditor.getState().overlay.previewFurniture).toHaveLength(1);
    cancelPlacement();
    const s = useEditor.getState();
    expect(s.tool).toBe('select');
    expect(s.overlay.previewFurniture).toBeUndefined();
    expect(s.furnitureDraft).toBeNull();
    expect(count()).toBe(0);
    expect(s.past.length).toBe(steps);
  });

  it('холодильник: выбрали и передумали — не добавлен', () => {
    pickFurnitureTemplate(catalogEntry('fridge')!);
    currentTool().pointerMove(at(800, 800));
    cancelPlacement();
    expect(count()).toBe(0);
  });

  it('поставленный ЛКМ — остаётся (Ctrl+Z его уберёт), отмена следующего его не трогает', () => {
    setKitchenPlace('single');
    pickFurnitureTemplate(catalogEntry('kitchen-cabinet')!);
    currentTool().pointerDown(at(1500, 1200));
    currentTool().pointerUp(at(1500, 1200));
    expect(count()).toBe(1);
    const steps = useEditor.getState().past.length;
    pickFurnitureTemplate(catalogEntry('kitchen-cabinet')!);
    currentTool().pointerMove(at(600, 1200));
    cancelPlacement();
    expect(count()).toBe(1);
    expect(useEditor.getState().past.length).toBe(steps);
  });
});

describe('ПКМ / Esc в «В ряд от угла»', () => {
  it('три модуля поставлены, четвёртый — призрак: отмена завершает серию, три остаются', () => {
    setKitchenPlace('run');
    pickFurnitureTemplate(catalogEntry('kitchen-cabinet')!);
    expect(useEditor.getState().tool).toBe('kitchen');
    const g = [...getDerived(v()).geom.walls.values()].find((w) => Math.abs(w.a.y) < 1 && Math.abs(w.b.y) < 1)!;
    const n = { x: -(g.b.y - g.a.y), y: g.b.x - g.a.x };
    const side = (1500 - g.a.x) * n.x + (1250 - g.a.y) * n.y > 0 ? 'max' : 'min';
    useEditor.setState({ kitchenRun: { wallId: g.wall.id, side, fromStart: Math.min(g.a.x, g.b.x) === g.a.x } });
    addKitchenModule();
    addKitchenModule();
    addKitchenModule();
    expect(count()).toBe(3);
    const steps = useEditor.getState().past.length;
    cancelPlacement();
    const s = useEditor.getState();
    expect(s.tool).toBe('select');
    expect(s.kitchenRun).toBeNull();
    expect(count()).toBe(3);
    expect(s.past.length).toBe(steps);
  });
});

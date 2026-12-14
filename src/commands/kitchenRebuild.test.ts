// ТЗ «Умная кухня», этап 1 — сохранность мебели: пересборка не трогает купленные, установленные и изменённые вручную
// шкафы без решения; обычные модули на прежних местах сохраняют id; «Убрать с плана» — в «Мою кухонную мебель»;
// отмена возвращает всё; не размещённое переживает сохранение файла (сценарии В и К).
import { beforeEach, describe, expect, it } from 'vitest';
import { getDerived } from '../geometry/derived';
import { createProject, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { kitchenProtected, kitchensOf, type KitchenWallRef } from '../model/kitchenLayout';
import { furnitureSig, isCustomized, protectReasons } from '../model/ownership';
import { parseProjectText, serializeProject } from '../io/projectFile';
import type { Point } from '../model/types';
import { commitVariant, loadProject, undo, useEditor } from '../store/editor';
import { createKitchen, setKeepChoice, startKitchenBuild, toggleBuildWall, updateKitchenLayout } from './kitchenBuildActions';
import { placeUnplacedAction, unplaceAction } from './ownershipActions';
import { updateFurnitureAction } from './actions';
import { onTestFinished } from 'vitest';
import { purchases } from '../model/ownership';

/** Включить купленную мебель на время теста. */
const usePurchases = () => {
  purchases.on = true;
  onTestFinished(() => {
    purchases.on = false;
  });
};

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
  commitVariant(
    'Комната',
    addPolyline(
      v(),
      rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2500 }).map((point) => ({ point })),
      true,
      props,
    ),
  );
  startKitchenBuild({ shape: 'L', upper: false });
  toggleBuildWall(wallAt({ x: 0, y: 1250 }, C));
  toggleBuildWall(wallAt({ x: 1500, y: 0 }, C));
  createKitchen();
});

const kitchen = () => kitchensOf(v())[0];
const ids = () => [...kitchen().corners, ...kitchen().furniture];
const rebuild = (keep?: Record<string, 'keep' | 'unplace' | 'replace'>) => {
  updateKitchenLayout(kitchen().id);
  for (const [id, c] of Object.entries(keep ?? {})) setKeepChoice(id, c);
  createKitchen();
};

describe('снимок сборки', () => {
  it('только что собранные модули не считаются изменёнными; правка конструкции — изменён вручную', () => {
    for (const id of ids()) expect(isCustomized(v().furniture[id])).toBe(false);
    const id = kitchen().furniture[0];
    updateFurnitureAction([id], { height: 900 }, 'Размер');
    expect(protectReasons(v().furniture[id])).toContain('custom');
    // перенос — не правка конструкции
    const f = v().furniture[kitchen().furniture[1]];
    expect(furnitureSig({ ...f, x: f.x + 500 })).toBe(furnitureSig(f));
  });
});

describe('пересборка (сценарий В)', () => {
  it('без своих правок: модули на прежних местах сохраняют id, лишних нет', () => {
    const before = ids();
    rebuild();
    expect(ids().sort()).toEqual(before.sort());
    expect(Object.keys(v().furniture)).toHaveLength(before.length);
  });

  it('изменённый вручную шкаф остаётся как есть, новые модули — вокруг него', () => {
    const id = kitchen().furniture[1];
    updateFurnitureAction([id], { height: 900 }, 'Размер');
    const mine = v().furniture[id];
    expect(kitchenProtected(v(), kitchen().id).map((x) => x.item.id)).toEqual([id]);
    rebuild();
    expect(v().furniture[id]).toEqual(mine);
    expect(ids()).toContain(id);
    // никто не налезает на оставленный шкаф
    const others = ids()
      .filter((x) => x !== id)
      .map((x) => v().furniture[x]);
    for (const o of others) if (o.tier === mine.tier) expect(Math.hypot(o.x - mine.x, o.y - mine.y)).toBeGreaterThan(Math.min(o.width, mine.width) / 2);
  });

  it('«Заменить новым» — изменённый шкаф заменяется (Ctrl+Z возвращает)', () => {
    const id = kitchen().furniture[1];
    updateFurnitureAction([id], { height: 900 }, 'Размер');
    rebuild({ [id]: 'replace' });
    expect(v().furniture[id]?.height ?? 0).not.toBe(900);
    undo();
    expect(v().furniture[id].height).toBe(900);
  });

  it('купленный не удаляется: остаётся или уходит в «Мою мебель»; «заменить» к нему не применяется', () => {
    usePurchases(); // прежняя функция «Уже куплен» (выключена 11.12.2026)
    const id = kitchen().furniture[0];
    updateFurnitureAction([id], { bought: true, assembly: 'installed' }, 'Куплен');
    const mine = v().furniture[id];
    rebuild({ [id]: 'replace' });
    expect(v().furniture[id]).toEqual(mine);
    rebuild({ [id]: 'unplace' });
    expect(v().furniture[id]).toBeUndefined();
    expect(v().unplaced?.[id]?.name).toBe(mine.name);
    expect(ids()).not.toContain(id);
  });

  it('отмена пересборки возвращает размеры, конструкцию и размещение (сценарий К)', () => {
    const id = kitchen().furniture[1];
    updateFurnitureAction([id], { height: 900 }, 'Размер');
    const snap = JSON.stringify(v().furniture);
    const k = JSON.stringify(kitchen());
    rebuild({ [id]: 'replace' });
    undo();
    expect(JSON.stringify(v().furniture)).toBe(snap);
    expect(JSON.stringify(kitchen())).toBe(k);
  });
});

describe('«Моя кухонная мебель»', () => {
  it('убрать с плана / поставить; не размещённое сохраняется в файле', () => {
    usePurchases(); // прежняя функция «Уже куплен» (выключена 11.12.2026)
    const id = kitchen().furniture[0];
    updateFurnitureAction([id], { bought: true }, 'Куплен');
    unplaceAction([id]);
    expect(v().furniture[id]).toBeUndefined();
    expect(v().unplaced?.[id]).toBeTruthy();
    const back = parseProjectText(serializeProject(useEditor.getState().project));
    expect(getActiveVariant(back).unplaced?.[id]?.bought).toBe(true);
    placeUnplacedAction(id);
    expect(v().furniture[id]).toBeTruthy();
    expect(v().unplaced).toBeUndefined();
  });

  it('некупленный с плана не убирается', () => {
    const id = kitchen().furniture[0];
    unplaceAction([id]);
    expect(v().furniture[id]).toBeTruthy();
  });
});

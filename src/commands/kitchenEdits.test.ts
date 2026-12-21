// ТЗ «Регрессии» §30 (связанные столешницы), §31 (зазоры и доборы), §33 (предпочтения отдельно от параметров кухни).
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { kitchensOf } from '../model/kitchenLayout';
import { isHob } from '../model/kitchenAppliance';
import type { FurnitureItem, Variant } from '../model/types';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { applyVariant, openKitchenWizard, proposeVariants, restoredNeeds, setNeeds } from './kitchenWizardActions';
import { updateFurnitureAction } from './actions';
import { fillGap, growCabinetIntoGap, leaveGap } from './fillerActions';
import { kitchenGaps, sideClearance } from '../geometry/kitchen/fillers';
import { kitchenChecks } from '../geometry/kitchen/kitchenChecks';
import { axes } from '../geometry/furniture/furniture';
import { ctLinkOf } from '../geometry/kitchen/countertopLink';
import { cabinetOf } from '../model/cabinet';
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
const cts = (vv: Variant) => Object.values(vv.countertops ?? {});

function kitchen(needs: Parameters<typeof setNeeds>[0] = {}) {
  openKitchenWizard(null);
  setNeeds({ shape: 'straight', ...needs });
  proposeVariants();
  applyVariant(0);
  return v();
}

beforeEach(() => {
  loadProject(createProject());
  commitVariant(
    'Комната',
    addPolyline(
      v(),
      rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })),
      true,
      props,
    ),
  );
});

/** Обычный нижний шкаф кухни с дверцами (не мойка, не под технику). */
const plainCab = (vv: Variant): FurnitureItem =>
  Object.values(vv.furniture).find(
    (f) => cabinetOf(f) && f.elevation < 100 && f.height < 1000 && !/sink|appliance|filler/.test(f.type) && !Object.values(vv.furniture).some((g) => g.host?.cabinetId === f.id),
  )!;

describe('связанная столешница (§30)', () => {
  it('сборка ставит «автоматическую»; шкаф уже — столешница пересчитана; «независимая» — нет', () => {
    const a = kitchen();
    const ct = cts(a)[0];
    expect(ctLinkOf(ct)).toBe('auto');
    // шкаф мельче: контур столешницы меняется (одним куском)
    const cab = plainCab(a);
    updateFurnitureAction([cab.id], { depth: cab.depth - 100 }, 'мельче');
    const b = cts(v()).find((c) => c.id === ct.id)!;
    expect(b.points).not.toEqual(ct.points);
    // независимая — не меняется
    commitVariant('link', { ...v(), countertops: { ...v().countertops, [ct.id]: { ...b, link: 'independent' } } });
    const before = cts(v()).find((c) => c.id === ct.id)!.points;
    const cab2 = v().furniture[cab.id];
    updateFurnitureAction([cab.id], { depth: cab2.depth + 100 }, 'глубже');
    expect(cts(v()).find((c) => c.id === ct.id)!.points).toEqual(before);
  });

  it('варочную убрали — вырез сборки под неё убран, вырез мойки на месте', () => {
    const a = kitchen();
    const ct = cts(a)[0];
    const hobCut = ct.cutouts.find((x) => x.kind === 'hob');
    expect(hobCut).toBeTruthy();
    const hob = Object.values(a.furniture).find((f) => isHob(f))!;
    const furniture = { ...a.furniture };
    delete furniture[hob.id];
    commitVariant('убрать варочную', { ...a, furniture });
    const after = cts(v()).find((c) => c.id === ct.id)!;
    expect(after.cutouts.some((x) => x.kind === 'hob')).toBe(false);
    expect(after.cutouts.some((x) => x.kind === 'sink')).toBe(ct.cutouts.some((x) => x.kind === 'sink'));
  });
});

describe('зазоры и доборы (§31)', () => {
  /** Сдвинуть шкаф от соседа / стены, чтобы получился зазор. */
  function makeGap(w = 60) {
    kitchen();
    const cab = plainCab(v());
    // уменьшить шкаф с правой стороны: зазор справа (у соседа или стены)
    const { ux } = axes(cab);
    updateFurnitureAction([cab.id], { width: cab.width - w, x: cab.x - (ux.x * w) / 2, y: cab.y - (ux.y * w) / 2 }, 'зазор');
    return cab.id;
  }

  it('зазор найден, предложены добор / шкаф шире / оставить', () => {
    const id = makeGap();
    const g = kitchenGaps(v()).find((x) => x.cabinetId === id || x.otherId === id);
    expect(g?.width).toBeGreaterThanOrEqual(55);
    const issue = kitchenChecks(v()).find((x) => x.code === 'KITCHEN_GAP' && x.ids.includes(id));
    expect(issue?.fixes?.map((x) => x.kind)).toEqual(['fillGap', 'growCabinet', 'leaveGap']);
  });

  it('добор связан со шкафом и следует за ним; «оставить» — больше не предлагается', () => {
    const id = makeGap();
    const g = kitchenGaps(v()).find((x) => x.cabinetId === id || x.otherId === id)!;
    fillGap(g.cabinetId, g.side, g.width);
    const filler = Object.values(v().furniture).find((f) => f.fillerLink?.cabinetId === g.cabinetId)!;
    expect(filler.width).toBe(g.width);
    expect(kitchenGaps(v()).some((x) => x.cabinetId === g.cabinetId && x.side === g.side)).toBe(false);
    // шкаф уже ещё на 20 — добор шире на 20 (заполняет зазор)
    const cab = v().furniture[g.cabinetId];
    const { ux } = axes(cab);
    const s = g.side === 'right' ? -1 : 1;
    updateFurnitureAction([cab.id], { width: cab.width - 20, x: cab.x + (s * ux.x * 20) / 2, y: cab.y + (s * ux.y * 20) / 2 }, 'уже');
    const f2 = v().furniture[filler.id];
    expect(Math.round(f2.width)).toBe(g.width + 20);
    expect(sideClearance(v(), v().furniture[g.cabinetId], g.side, new Set()).d).toBeLessThan(1);
  });

  it('купленный шкаф не расширяется — только добор; «оставить» убирает вопрос', () => {
    usePurchases(); // прежняя функция «Уже куплен» (выключена 11.12.2026)
    const id = makeGap();
    const g = kitchenGaps(v()).find((x) => x.cabinetId === id || x.otherId === id)!;
    const cab = v().furniture[g.cabinetId];
    commitVariant('куплен', { ...v(), furniture: { ...v().furniture, [cab.id]: { ...cab, bought: true } } });
    growCabinetIntoGap(cab.id, g.side, g.width);
    expect(v().furniture[cab.id].width).toBe(cab.width);
    expect(
      kitchenChecks(v())
        .find((x) => x.code === 'KITCHEN_GAP' && x.ids[0] === cab.id)
        ?.fixes?.some((x) => x.kind === 'growCabinet'),
    ).toBe(false);
    leaveGap([cab.id, ...(g.otherId ? [g.otherId] : [])], g.side);
    expect(kitchenGaps(v()).some((x) => x.cabinetId === cab.id && x.side === g.side)).toBe(false);
  });
});

describe('предпочтения отдельно от параметров кухни (§33)', () => {
  it('новая кухня берёт предпочтения прошлой, но не её мойку, вытяжку и угловые', () => {
    kitchen({
      cooks: 2,
      priority: 'storage',
      hotZone: 'strict',
      hoodMode: 'exact',
      hoodKind: 'angled',
      sinkMode: 'exact',
      sinkOptions: [{ id: 'x', shape: 'round', kind: 'single', mount: 'undermount' }],
    });
    expect(kitchensOf(v()).length).toBe(1);
    const n = restoredNeeds(v(), undefined);
    expect(n.cooks).toBe(2);
    expect(n.priority).toBe('storage');
    expect(n.hotZone).toBe('strict');
    expect(n.hoodKind).not.toBe('angled');
    expect(n.sinkOptions).toBeUndefined();
    // своя кухня — её ответы целиком
    const own = restoredNeeds(v(), kitchensOf(v())[0]);
    expect(own.hoodKind).toBe('angled');
    expect(own.sinkOptions?.[0].shape).toBe('round');
  });
});

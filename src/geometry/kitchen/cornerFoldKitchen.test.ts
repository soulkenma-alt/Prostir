// ТЗ UX-кухни §16 (P0 — ложные критические): Г-образный угловой с дверью-книжкой в кухнях мастера. Книжка считается по
// своей кинематике (пара створок вокруг петли у торца), не как две двери; «нельзя открыть одновременно» с соседом — не
// критично и не штраф варианту; дверь соседа рядом с угловым открывается на 90° (ось накладной петли у лицевой кромки).
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import { loadProject, commitVariant, useEditor, activeProfile } from '../../store/editor';
import { openKitchenWizard, proposeVariants, setNeeds } from '../../commands/kitchenWizardActions';
import { smartCandidates } from './kitchenSmart';
import { buildKitchenInto } from '../../commands/kitchenBuildActions';
import { getWarnings, passageRule } from '../derived';
import { captureFridges, fitFridgeHousings, syncHosted } from '../../model/niches';
import { catalogEntry } from '../../model/catalog';
import { addFurniture, furnitureFromCatalog } from '../../model/items';
import { cabinetOf } from '../../model/cabinet';
import { openingZones } from '../furniture/cabinetZones';
import { furniturePieces } from '../furniture/furnitureShape';
import { convexOverlap } from '../furniture/furniture';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const room = (w: number, h: number) => {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: w, y: h }).map((point) => ({ point })), true, props));
};

beforeEach(() => room(3600, 2800));

describe('Г-образный угловой с дверью-книжкой в кухнях мастера', () => {
  // обычная, квадратная, узкая длинная, П-образная по трём стенам
  for (const [w, h, shape] of [
    [3600, 2800, 'L'],
    [2600, 2400, 'L'],
    [3000, 1900, 'L'],
    [3200, 2600, 'U'],
  ] as const)
    it(`${w}×${h}, ${shape}: у книжки нет критичных замечаний по открыванию и проходу`, () => {
      room(w, h);
      openKitchenWizard(null);
      setNeeds({ corner: 'L', shape });
      const all = smartCandidates(v(), useEditor.getState().kitchenWizard!.needs, [], { profile: activeProfile() });
      const rule = passageRule(useEditor.getState().project.settings);
      let checked = 0;
      for (const c of all) {
        const corners = new Set(c.plan.cornerItems.filter((f) => f.type === 'kitchen-corner').map((f) => f.id));
        if (!corners.size) continue;
        const r = buildKitchenInto(v(), c.spec, c.plan);
        if ('error' in r) continue;
        checked++;
        const ws = getWarnings(syncHosted(fitFridgeHousings(captureFridges(r.variant))), rule, {});
        const bad = ws.filter((x) => x.level === 'critical' && x.furnitureIds.some((id) => corners.has(id)) && /книжк|Угловой/.test(x.message) && (x.kind === 'passage' || /^(open|zone)-/.test(x.key)));
        expect(bad.map((x) => x.message)).toEqual([]);
        // «нельзя открыть одновременно» — только как замечание, не критично
        for (const x of ws.filter((x) => /^(both|near)-/.test(x.key))) expect(x.level).not.toBe('critical');
      }
      expect(checked, 'есть кухни с Г-угловым').toBeGreaterThan(0);
    });

  it('«нельзя открыть одновременно» не штрафует вариант — уходит в пояснения', () => {
    openKitchenWizard(null);
    setNeeds({ corner: 'L', shape: 'L' });
    proposeVariants();
    for (const c of useEditor.getState().kitchenWizard!.results ?? []) expect(c.cons.some((x) => /одновременно|впритык/.test(x)), c.title).toBe(false);
  });
});

describe('ось накладной петли — у лицевой кромки', () => {
  it('дверь шкафа вплотную к соседнему открывается на 90° без столкновения с ним', () => {
    const e = catalogEntry('kitchen-cabinet')!;
    const a = { ...furnitureFromCatalog(e, { x: 1000, y: 300 }, 180), width: 400 };
    const b = { ...furnitureFromCatalog(e, { x: 1500, y: 300 }, 180), width: 600 };
    commitVariant('шкафы', addFurniture(v(), [a, b]));
    for (const f of [a, b]) {
      const other = f === a ? b : a;
      for (const z of openingZones(f, cabinetOf(f)!)) for (const p of furniturePieces(other)) expect(z.polys.some((zp) => convexOverlap(zp, p, 1)), `${f.width} → ${other.width}`).toBe(false);
    }
  });
});

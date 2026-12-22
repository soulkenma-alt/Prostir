// ТЗ UX-кухни §26: сборщик сам перевешивает дверь холодильника в обрамлении, если она упирается (стена, пенал, угловой).
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import { loadProject, commitVariant, useEditor, activeProfile } from '../../store/editor';
import { openKitchenWizard, setNeeds } from '../../commands/kitchenWizardActions';
import { smartCandidates } from './kitchenSmart';
import { buildKitchenInto } from '../../commands/kitchenBuildActions';
import { captureFridges, fitFridgeHousings, syncHosted } from '../../model/niches';
import { kitchenChecks } from './kitchenChecks';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);

beforeEach(() => loadProject(createProject()));

describe('петли холодильника в сборке', () => {
  for (const [w, h] of [
    [3600, 2800],
    [2600, 2400],
    [3000, 1900],
  ] as const)
    it(`${w}×${h}: дверь холодильника открывается (нет FRIDGE_DOOR_BLOCKED)`, () => {
      commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: w, y: h }).map((point) => ({ point })), true, props));
      openKitchenWizard(null);
      setNeeds({ shape: 'auto' });
      const all = smartCandidates(v(), useEditor.getState().kitchenWizard!.needs, [], { profile: activeProfile() });
      let checked = 0;
      for (const c of all.slice(0, 12)) {
        const r = buildKitchenInto(v(), c.spec, c.plan);
        if ('error' in r) continue;
        const built = syncHosted(fitFridgeHousings(captureFridges(r.variant)));
        if (!Object.values(built.furniture).some((f) => f.type === 'tall.fridge.freestanding')) continue;
        checked++;
        expect(kitchenChecks(built).filter((x) => x.code === 'FRIDGE_DOOR_BLOCKED').map((x) => x.text), c.title).toEqual([]);
      }
      expect(checked).toBeGreaterThan(0);
    });
});

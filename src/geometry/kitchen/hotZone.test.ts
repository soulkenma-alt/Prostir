// ТЗ UX-кухни §22: горячая зона — варочная у входа (дверь / проход ближе буфера) — минус в оценке и пояснение.
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, defaultOpening, getActiveVariant } from '../../model/factory';
import { addOpening } from '../../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import type { Variant } from '../../model/types';
import { loadProject, commitVariant, useEditor, activeProfile } from '../../store/editor';
import { openKitchenWizard, setNeeds } from '../../commands/kitchenWizardActions';
import { smartCandidates } from './kitchenSmart';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const wallAlong = (vv: Variant, at: number) =>
  Object.values(vv.walls).find((w) => vv.nodes[w.startNodeId].y === at && vv.nodes[w.endNodeId].y === at)!;

beforeEach(() => {
  loadProject(createProject());
  let r = addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 4200, y: 3000 }).map((point) => ({ point })), true, props);
  // дверь в стене у одного края длинной стороны
  r = addOpening(r, { ...defaultOpening('door'), wallId: wallAlong(r, 0).id, offset: 3600 }).variant;
  commitVariant('Комната', r);
});

describe('горячая зона варочной', () => {
  it('у варианта с варочной у двери — пояснение; буфер настраивается', () => {
    openKitchenWizard(null);
    setNeeds({ shape: 'straight' });
    const all = smartCandidates(v(), useEditor.getState().kitchenWizard!.needs, [], { profile: activeProfile() });
    const hot = all.filter((c) => c.cons.some((x) => x.startsWith('Варочная у входа')));
    const cool = all.filter((c) => !c.cons.some((x) => x.startsWith('Варочная у входа')));
    expect(cool.length, 'есть варианты без варочной у двери').toBeGreaterThan(0);
    // с большим буфером горячих не меньше
    setNeeds({ hotBuffer: 600 });
    const all6 = smartCandidates(v(), useEditor.getState().kitchenWizard!.needs, [], { profile: activeProfile() });
    const hot6 = all6.filter((c) => c.cons.some((x) => x.startsWith('Варочная у входа'))).length;
    expect(hot6).toBeGreaterThanOrEqual(hot.length);
    expect(hot6, 'с буфером 600 горячая зона находится').toBeGreaterThan(0);
    // лучший вариант — не с варочной у двери
    const best = [...all].sort((a, b) => b.score - a.score)[0];
    expect(best.cons.some((x) => x.startsWith('Варочная у входа'))).toBe(false);
  });
});

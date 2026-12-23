// ТЗ «Регрессии» часть Б (26.11.2026): варочная — нагрев и число зон из мастера в настоящем приборе; газовой нужен вывод газа.
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import { addPoints, deletePoints } from '../../model/eng';
import { heatSourceOf, hobZonesOf, isHob } from '../../model/kitchenAppliance';
import type { Variant } from '../../model/types';
import { commitVariant, loadProject, useEditor } from '../../store/editor';
import { applyVariant, needsFromKitchen, openKitchenWizard, proposeVariants, setNeeds } from '../../commands/kitchenWizardActions';
import { acceptOffer } from '../../commands/fixtureActions';
import { kitchenChecks } from './kitchenChecks';
import { kitchenRooms, roomSides, sideKey, type KitchenNeeds } from './kitchenSmart';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);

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

function propose(needs: Partial<KitchenNeeds>) {
  openKitchenWizard(null);
  setNeeds(needs);
  proposeVariants();
  const res = useEditor.getState().kitchenWizard!.results!;
  expect(res.length).toBeGreaterThan(0);
  return res;
}
const hobOf = (vv: Variant) => Object.values(vv.furniture).find((f) => isHob(f))!;

describe('варочная из мастера', () => {
  it('газовая, 5 конфорок, 750 — такой прибор и стоит в кухне; ответы восстанавливаются', () => {
    propose({ shape: 'straight', hobHeat: 'gas', hobZones: 5, hobWidth: 750 });
    applyVariant(0);
    const hob = hobOf(v());
    expect(heatSourceOf(hob)).toBe('gas');
    expect(hobZonesOf(hob)).toBe(5);
    expect(hob.name).toMatch(/Газовая/);
    const k = Object.values(v().kitchens ?? {})[0];
    const { wizard: _w, ...spec } = k.spec;
    void _w;
    const n = needsFromKitchen(v(), { ...k, spec });
    expect(n.hobHeat).toBe('gas');
    expect(n.hobZones).toBe(5);
  });

  it('индукция, 2 зоны — индукционная панель с двумя зонами', () => {
    propose({ shape: 'straight', hobHeat: 'induction', hobZones: 2, hobWidth: 450 });
    applyVariant(0);
    const hob = hobOf(v());
    expect(heatSourceOf(hob)).toBe('induction');
    expect(hobZonesOf(hob)).toBe(2);
  });
});

describe('газ', () => {
  it('нет вывода газа — минус в карточке и ⚠ GAS_NO_POINT; с выводом — ⚠ нет', () => {
    const res = propose({ shape: 'straight', hobHeat: 'gas' });
    expect(res.every((c) => c.cons.some((x) => x.includes('нет вывода газа')))).toBe(true);
    applyVariant(0);
    // собранной кухне вывод газа предлагается (23.12.2026); приняли — ⚠ нет, убрали — ⚠
    acceptOffer();
    const gas = Object.values(v().points).filter((p) => p.type === 'gasOutlet');
    expect(gas).toHaveLength(1);
    expect(kitchenChecks(v()).some((i) => i.code === 'GAS_NO_POINT')).toBe(false);
    commitVariant('Без газа', deletePoints(v(), [gas[0].id]));
    expect(kitchenChecks(v()).some((i) => i.code === 'GAS_NO_POINT')).toBe(true);
    const hob = hobOf(v());
    commitVariant('Газ', addPoints(v(), [{ id: 'g1', type: 'gasOutlet', x: hob.x, y: hob.y - 300, rotation: 0, host: null, height: 600 }]));
    expect(kitchenChecks(v()).some((i) => i.code === 'GAS_NO_POINT')).toBe(false);
  });

  it('вывод газа на плане: вариант с варочной у него получает плюс', () => {
    commitVariant('Газ', addPoints(v(), [{ id: 'g1', type: 'gasOutlet', x: 1800, y: 60, rotation: 0, host: null, height: 600 }]));
    const res = propose({ shape: 'auto', hobHeat: 'gas' });
    expect(res.some((c) => c.pros.some((x) => x.startsWith('Газовая варочная у вывода газа')) || c.cons.some((x) => x.startsWith('До вывода газа')))).toBe(true);
    expect(res.some((c) => c.cons.some((x) => x.includes('нет вывода газа')))).toBe(false);
  });

  it('индукция — газ не проверяется', () => {
    const res = propose({ shape: 'straight', hobHeat: 'induction' });
    expect(res.some((c) => c.cons.some((x) => /газ/i.test(x)))).toBe(false);
  });
});

describe('выбранные стены', () => {
  it('две выбранные стены — кухня только на них, другие не добавляются', () => {
    const room = kitchenRooms(v())[0];
    const sides = roomSides(v(), room).sort((x, y) => y.length - x.length);
    const pick = [sides[0], sides.find((s) => s !== sides[0] && Math.abs(s.a.x - s.b.x) > 1 !== Math.abs(sides[0].a.x - sides[0].b.x) > 1)!];
    const walls = new Set(pick.flatMap((s) => s.walls.map((w) => w.wallId)));
    const res = propose({ shape: 'auto', sides: pick.map(sideKey) });
    for (const c of res) for (const w of c.spec.walls) expect(walls.has(w.wallId), c.title).toBe(true);
  });
});

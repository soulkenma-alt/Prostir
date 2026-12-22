// ТЗ «Регрессии UI/UX и конструктор кухни» §17 (P0): техника кухни — настоящие приборы (варочная, духовка, СВЧ), купленные — со своими размерами.
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../../model/factory';
import { addFurniture, furnitureFromCatalog } from '../../model/items';
import { catalogEntry } from '../../model/catalog';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import { isHob } from '../../model/kitchenAppliance';
import type { FurnitureItem, Variant } from '../../model/types';
import { commitVariant, loadProject, useEditor } from '../../store/editor';
import { applyVariant, openKitchenWizard, proposeVariants, setNeeds } from '../../commands/kitchenWizardActions';
import { DEFAULT_NEEDS, missingRequired, runsAfterMicrowave } from './kitchenSmart';
import { footprint } from '../furniture/furniture';
import { pointInPolygon } from '../polygon';
import { getWarnings } from '../derived';
import { onTestFinished } from 'vitest';
import { purchases } from '../../model/ownership';

/** Включить купленную мебель на время теста. */
const usePurchases = () => {
  purchases.on = true;
  onTestFinished(() => {
    purchases.on = false;
  });
};

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const items = (vv: Variant) => Object.values(vv.furniture);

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

function build(needs: Parameters<typeof setNeeds>[0]) {
  openKitchenWizard(null);
  setNeeds(needs);
  proposeVariants();
  const res = useEditor.getState().kitchenWizard!.results!;
  expect(res.length).toBeGreaterThan(0);
  applyVariant(0);
  return v();
}

describe('техника — настоящие приборы', () => {
  it('варочная над шкафом под неё, духовка в нише под ней, обе — предметы плана', () => {
    const vv = build({ shape: 'straight', oven: 'buy', ovenPlace: 'underHob', microwave: 'no' });
    const hob = items(vv).find((f) => isHob(f))!;
    expect(hob).toBeTruthy();
    const under = items(vv).find((f) => f.id !== hob.id && !isHob(f) && f.elevation === 0 && footprint(f) && pointInPolygon({ x: hob.x, y: hob.y }, footprint(f)))!;
    expect(under).toBeTruthy();
    // на столешнице: стекло выше её верха
    const ct = Object.values(vv.countertops)[0];
    expect(hob.elevation + hob.height).toBeGreaterThan(ct.elevation + ct.thickness);
    const oven = items(vv).find((f) => f.type === 'oven')!;
    expect(oven.host?.cabinetId).toBe(under.id);
    // ниша шкафа под духовку — до стены (у шкафа нет задней стенки), духовка не глубже ниши
    expect(oven.depth).toBeLessThanOrEqual(560);
  });

  it('СВЧ на столешнице — прибор у стены на свободном участке; в пенале — в нише пенала', () => {
    const a = build({ shape: 'L', microwave: 'buy', microwavePlace: 'counter' });
    const mw = items(a).find((f) => f.type === 'microwave');
    expect(mw).toBeTruthy();
    const ct = Object.values(a.countertops).find((c) => pointInPolygon({ x: mw!.x, y: mw!.y }, c.points));
    expect(ct).toBeTruthy();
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
    const b = build({ shape: 'straight', oven: 'buy', ovenPlace: 'tall', microwave: 'buy', microwavePlace: 'tall' });
    const mw2 = items(b).find((f) => f.type === 'microwaveBuiltIn')!;
    expect(b.furniture[mw2.host!.cabinetId].type).toBe('kitchenTallOven');
  });

  it('купленная варочная и вытяжка переезжают в кухню со своими размерами и id', () => {
    usePurchases(); // прежняя функция «Уже куплен» (выключена 11.12.2026)
    const own = (type: string, width: number): FurnitureItem => ({ ...furnitureFromCatalog(catalogEntry(type)!, { x: 1800, y: 1400 }, 0), width, bought: true });
    const hob = own('hobInduction', 770);
    const hood = { ...own('hoodApp', 900), x: 1000, elevation: 1700 };
    commitVariant('Купленное', addFurniture(v(), [hob, hood]));
    const vv = build({ shape: 'straight' });
    expect(items(vv).filter((f) => isHob(f))).toHaveLength(1);
    expect(vv.furniture[hob.id].width).toBe(770);
    expect(vv.furniture[hood.id].width).toBe(900);
    // переехал: стоит на столешнице, а не посреди комнаты
    const ct = Object.values(vv.countertops)[0];
    expect(pointInPolygon({ x: vv.furniture[hob.id].x, y: vv.furniture[hob.id].y }, ct.points)).toBe(true);
  });
});

describe('проверки состава и столешницы', () => {
  it('missingRequired: нет самого прибора — названо (шкаф под варочную / нишу под духовку прибором не считаем)', () => {
    const n = { ...DEFAULT_NEEDS, hob: 'buy', oven: 'buy', microwave: 'buy', microwavePlace: 'tall', fridge: 'no' } as typeof DEFAULT_NEEDS;
    const sink = furnitureFromCatalog(catalogEntry('kitchen-sink')!, { x: 0, y: 0 }, 0);
    const base = [sink];
    const miss = missingRequired(n, base);
    expect(miss).toEqual(expect.arrayContaining(['варочная', 'духовка', 'микроволновка']));
    const hob = furnitureFromCatalog(catalogEntry('hobInduction')!, { x: 0, y: 0 }, 0);
    const oven = furnitureFromCatalog(catalogEntry('oven')!, { x: 0, y: 0 }, 0);
    const mw = furnitureFromCatalog(catalogEntry('microwaveBuiltIn')!, { x: 0, y: 0 }, 0);
    expect(missingRequired(n, [...base, hob])).not.toContain('варочная');
    expect(missingRequired(n, [...base, oven])).not.toContain('духовка');
    expect(missingRequired(n, [...base, mw])).not.toContain('микроволновка');
    // СВЧ на полке верхнего шкафа прибором не ставится — не требуем
    expect(missingRequired({ ...n, microwavePlace: 'upper' }, base)).not.toContain('микроволновка');
  });

  it('runsAfterMicrowave: СВЧ занимает место на самом длинном участке — самый длинный считается после неё', () => {
    const r = runsAfterMicrowave([1000, 800], true);
    expect(Math.max(...r)).toBe(800);
    expect(runsAfterMicrowave([1000, 800], false)).toEqual([1000, 800]);
  });
});

describe('посудомойка в собранной кухне — модуль под неё (ТЗ 29.11.2026, п. 39)', () => {
  it('мастер ставит модуль base.dishwasher, машина — встраиваемая в его нише, на полу; фасад модуля на двери машины', () => {
    for (const width of [450, 600]) {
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
      const vv = build({ shape: 'straight', dishwasher: 'buy', dishwasherWidth: width });
      const mod = items(vv).find((f) => f.type === 'base.dishwasher')!;
      expect(mod, `модуль ${width}`).toBeTruthy();
      expect(mod.width).toBe(width);
      const m = items(vv).find((f) => f.host?.cabinetId === mod.id)!;
      expect(m.type).toBe('dishwasherBuiltIn');
      expect(m.elevation).toBe(0);
      expect(items(vv).some((f) => f.type === 'dishwasher' || f.type === 'dishwasher45')).toBe(false);
      // машина помещается — критичных «не помещается» нет
      expect(
        getWarnings(vv, { comfort: 800, min: 600, head: 1810 })
          .filter((w) => w.key === `cab-host-${m.id}` && w.level === 'critical')
          .map((w) => w.message),
      ).toEqual([]);
    }
  });
});

// ТЗ UX-кухни §18 (P0): выбранная в мастере вытяжка — настоящий объект в кухне (а не пустое место над варочной).
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import { cutoutPolygon } from './countertop';
import { signedArea } from '../polygon';
import { loadProject, commitVariant, undo, redo, useEditor } from '../../store/editor';
import { applyVariant, openKitchenWizard, proposeVariants, setNeeds } from '../../commands/kitchenWizardActions';
import { isHood, isHoodHousing, type HoodKind } from '../../model/kitchenAppliance';
import type { KitchenNeeds } from './kitchenSmart';
import { designClearance } from './kitchenHood';
import { footprint } from '../furniture/furniture';
import { overlap } from './countertopBuild';
import { kitchenChecks } from './kitchenChecks';
import { getWarnings, passageRule } from '../derived';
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
// низ вытяжки — проектная высота по виду (§21.3: наклонная ниже на 100)
const all = () => Object.values(v().furniture);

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

function build(needs: Partial<KitchenNeeds>) {
  openKitchenWizard(null);
  setNeeds(needs);
  proposeVariants();
  const w = useEditor.getState().kitchenWizard!;
  expect(w.results?.length, 'есть варианты').toBeGreaterThan(0);
  // вытяжка есть уже в варианте (план), а не только после применения
  const planned = w.results![0].plan.items.filter(isHood);
  applyVariant(0);
  return planned;
}

describe('вытяжка в кухне мастера', () => {
  it('«Не нужна» — вытяжки нет', () => {
    build({ hood: 'no' });
    expect(all().filter(isHood)).toEqual([]);
  });

  for (const kind of ['chimney', 'angled', 'telescopic', 'fully_integrated', 'under_cabinet'] as HoodKind[])
    it(`${kind}: прибор над варочной, у встраиваемых — шкаф со связью`, () => {
      const planned = build({ hood: 'buy', hoodKind: kind });
      expect(planned.length).toBe(1);
      const hoods = all().filter(isHood);
      expect(hoods.length).toBe(1);
      const h = hoods[0];
      expect(h.hoodKind).toBe(kind);
      // над вырезом варочной в столешнице
      const ct = Object.values(v().countertops ?? {}).find((c) => c.cutouts.some((x) => x.kind === 'hob'))!;
      expect(ct, 'столешница с вырезом варочной').toBeTruthy();
      const cut = cutoutPolygon(
        ct,
        ct.cutouts.find((x) => x.kind === 'hob')!,
      );
      // встраиваемая в шкафу глубиной 350 перекрывает варочную частично (выдвижная панель — дальше): достаточно трети
      expect(overlap(footprint(h), cut), 'над варочной').toBeGreaterThan(0.3 * Math.abs(signedArea(cut)));
      // низ вытяжки — не ниже проектного расстояния от столешницы
      const work = ct.elevation + ct.thickness;
      expect(h.elevation - work).toBeGreaterThanOrEqual(designClearance(kind) - 1);
      const housings = all().filter(isHoodHousing);
      if (kind === 'telescopic' || kind === 'fully_integrated' || kind === 'under_cabinet') {
        expect(housings.length).toBe(1);
        expect(h.linkedId).toBe(housings[0].id);
        expect(housings[0].linkedId).toBe(h.id);
        expect(housings[0].housingMode).toBe(kind);
      } else expect(housings).toEqual([]);
      // вытяжка в своём шкафу — не «пересекаются» и вариант не уходит в проблемные из-за этого
      const ws = getWarnings(v(), passageRule(useEditor.getState().project.settings), {});
      expect(ws.filter((x) => x.level === 'critical' && x.furnitureIds.includes(h.id)).map((x) => x.message)).toEqual([]);
      // ни одной ошибки «шкаф не подходит к вытяжке»
      expect(kitchenChecks(v()).filter((x) => x.code === 'HOOD_HOUSING_MISMATCH')).toEqual([]);
      // вытяжка не налезает на верхние шкафы
      for (const f of all().filter((x) => x.tier === 'upper' && !isHoodHousing(x) && !isHood(x) && x.id !== h.id)) {
        const zOver = Math.min(f.elevation + f.height, h.elevation + h.height) - Math.max(f.elevation, h.elevation) > 1;
        expect(zOver && overlap(footprint(f), footprint(h)) > 100, `${f.name} × вытяжка`).toBe(false);
      }
    });

  it('без верхних шкафов вытяжка не пропадает (купольная — сама, телескопическая — со своим шкафом)', () => {
    build({ hood: 'buy', hoodKind: 'chimney', upper: false });
    expect(all().filter(isHood).length).toBe(1);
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
    build({ hood: 'buy', hoodKind: 'telescopic', upper: false });
    expect(all().filter(isHood).length).toBe(1);
    expect(all().filter(isHoodHousing).length).toBe(1);
  });

  it('с антресолями — над вытяжкой только «короб воздуховода» без полок (§21)', () => {
    build({ hood: 'buy', hoodKind: 'telescopic', mezzanine: true });
    const h = all().find(isHood)!;
    const mz = all().filter((f) => /Антресоль|mezzanine/i.test(f.name + f.type));
    expect(mz.length).toBeGreaterThan(0);
    for (const m of mz) if (overlap(footprint(m), footprint(h)) > 100) expect(m.name, m.name).toMatch(/короб воздуховода/);
  });

  it('уже купленная — с отметкой «куплена»; отмена убирает кухню вместе с вытяжкой и шкафом', () => {
    usePurchases(); // прежняя функция «Уже куплен» (выключена 11.12.2026)
    build({ hood: 'have', hoodKind: 'telescopic' });
    expect(all().find(isHood)!.bought).toBe(true);
    undo();
    expect(all().filter((f) => isHood(f) || isHoodHousing(f))).toEqual([]);
    redo();
    expect(all().filter(isHood).length).toBe(1);
  });
});

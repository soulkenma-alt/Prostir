// ТЗ «Регрессии» §25 (раздельные компромиссы), §26.4 (порядок по приоритетам), §29 (закреплённые модули).
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { kitchensOf } from '../model/kitchenLayout';
import { keptInRebuild, protectReasons } from '../model/ownership';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { applyWithLocks, openKitchenWizard, proposeVariants, setNeeds, setPreviewLock } from './kitchenWizardActions';
import { compromiseOf, pickDistinct, priorityValue, type SmartCandidate } from '../geometry/kitchen/kitchenSmart';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const room = (w: number, h: number) => {
  loadProject(createProject());
  commitVariant(
    'Комната',
    addPolyline(
      v(),
      rectangleCorners({ x: 0, y: 0 }, { x: w, y: h }).map((point) => ({ point })),
      true,
      props,
    ),
  );
};
const results = () => useEditor.getState().kitchenWizard!.results!;

describe('компромиссы раздельно (§25)', () => {
  it('по умолчанию из старого ответа; новые разрешения — только отмеченные', () => {
    expect(compromiseOf({})).toMatchObject({ reduceWorktop: true, changeDishwasherWidth: true, changeSinkConfiguration: false, changeCornerConstruction: false, changeHoodKind: false });
    expect(compromiseOf({ allowCompact: false })).toMatchObject({ reduceWorktop: false, changeDishwasherWidth: false });
    expect(compromiseOf({ compromise: { reduceWorktop: true } })).toMatchObject({ reduceWorktop: true, changeDishwasherWidth: false, resizeOrdinaryCabinets: true });
  });

  it('тесная стена: уменьшена только рабочая поверхность, посудомойка остаётся 600; пояснение «разрешено вами»', () => {
    room(3400, 2400);
    openKitchenWizard(null);
    setNeeds({ shape: 'straight', cooks: 2, worktop: 'more', compromise: { reduceWorktop: true, changeDishwasherWidth: false } });
    proposeVariants();
    const comp = results().filter((c) => c.cons.some((x) => x.startsWith('Компромисс (разрешено вами)')));
    expect(comp.length, 'компромиссные варианты есть').toBeGreaterThan(0);
    for (const c of comp) {
      expect(c.cons.find((x) => x.startsWith('Компромисс (разрешено вами)'))).toMatch(/рабочая поверхность уменьшена с желаемых 1200 до 450/);
      expect(c.plan.items.filter((f) => /^dishwasher/.test(f.type)).every((f) => f.width >= 590)).toBe(true);
      expect(c.status).not.toBe('ok');
    }
  });
});

describe('порядок по приоритетам (§26.4)', () => {
  it('приоритет — сначала лучший по нему, потом общая оценка', () => {
    const mk = (id: string, score: number, storage: number, usable: number): SmartCandidate =>
      ({
        id,
        layoutId: id,
        score,
        spec: { shape: 'straight', walls: [{ wallId: id, side: 'left' }] },
        metrics: { storage, hotGap: Infinity, corner: 0 },
        surface: { usable },
      }) as unknown as SmartCandidate;
    const a = mk('a', 10, 100, 2000);
    const b = mk('b', 5, 300, 1000);
    expect(pickDistinct([a, b], 2)[0].id).toBe('a');
    expect(pickDistinct([a, b], 2, 'storage')[0].id).toBe('b');
    expect(pickDistinct([a, b], 2, 'worktop')[0].id).toBe('a');
    expect(priorityValue(a, 'balance')).toBe(0);
  });

  it('у вариантов есть показатели: хранение по объёму шкафов, замечания по проходам', () => {
    room(3600, 2800);
    openKitchenWizard(null);
    setNeeds({ shape: 'straight' });
    proposeVariants();
    for (const c of results()) {
      expect(c.metrics?.storage).toBeGreaterThan(0);
      expect(c.metrics?.passage).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('закреплённые модули (§29)', () => {
  beforeEach(() => room(3600, 2800));

  it('закрепить холодильник в карточке → применить и подобрать остальные: он на месте, второго нет', () => {
    openKitchenWizard(null);
    setNeeds({ shape: 'straight' });
    proposeVariants();
    const c = results()[0];
    const fridge = c.plan.items.find((f) => /^fridge/.test(f.type))!;
    const target = fridge.host?.cabinetId ?? fridge.id;
    expect(fridge).toBeTruthy();
    setPreviewLock(c.id!, target, { position: true, dimensions: true });
    applyWithLocks(0, 'now');
    const vv = v();
    const locked = Object.values(vv.furniture).find((f) => f.kitchenLock)!;
    const fr = c.plan.items.find((f) => f.id === target)!;
    expect(locked.type).toBe(fr.type);
    expect(Math.hypot(locked.x - fr.x, locked.y - fr.y)).toBeLessThan(1);
    expect(locked.kitchenLock).toEqual({ position: true, dimensions: true });
    expect(protectReasons(locked)).toContain('locked');
    expect(keptInRebuild(locked, 'replace')).toBe(true);
    const w = useEditor.getState().kitchenWizard!;
    expect(w.replace).toBe(kitchensOf(vv)[0].id);
    expect(w.needs.lockedRoles).toContain('fridge');
    const r = w.results!;
    expect(r.length).toBeGreaterThan(0);
    for (const x of r) {
      expect(x.plan.kept).toContain(locked.id);
      expect(x.plan.items.some((f) => /^fridge/.test(f.type))).toBe(false);
      expect(x.cons.some((t) => /Не поставлено: .*холодильник/.test(t))).toBe(false);
    }
  });

  it('закрепления — только в своей карточке; снять все — пусто', () => {
    openKitchenWizard(null);
    setNeeds({ shape: 'straight' });
    proposeVariants();
    const [a, b] = results();
    setPreviewLock(a.id!, a.plan.items[0].id, { position: true });
    if (b) {
      setPreviewLock(b.id!, b.plan.items[0].id, { configuration: true });
      expect(useEditor.getState().kitchenWizard!.previewLocks!.card).toBe(b.id);
      setPreviewLock(b.id!, b.plan.items[0].id, { configuration: false });
      expect(useEditor.getState().kitchenWizard!.previewLocks).toBeUndefined();
    }
  });
});

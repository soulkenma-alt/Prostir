/**
 * Мастер «Собрать кухню»: ответы запоминаются в кухне и возвращаются при «Изменить кухню»; мультивыбор угловых, моек, вытяжек;
 * «Показать ещё» (после замечаний пользователя 25.11.2026).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { applyVariant, chooseVariantMod, needsFromKitchen, openKitchenWizard, proposeVariants, setNeeds, showMoreVariants, toggleVariant, variantMods, viewVariant } from './kitchenWizardActions';
import { cabinetOf } from '../model/cabinet';
import { choiceCombos, DEFAULT_NEEDS, exactKey, groupLayouts, layoutKey, modOptions, type KitchenNeeds, type SmartCandidate } from '../geometry/kitchen/kitchenSmart';
import { CORNER_TYPE, SINK_CORNER_TYPES } from '../model/kitchenLayout';
import { isHood } from '../model/kitchenAppliance';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const wiz = () => useEditor.getState().kitchenWizard!;

beforeEach(() => {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })), true, props));
});

function propose(needs: Partial<KitchenNeeds>, replace: string | null = null) {
  openKitchenWizard(replace);
  setNeeds(needs);
  proposeVariants();
  return wiz().results ?? [];
}

describe('ответы мастера запоминаются в кухне', () => {
  it('после «Применить» «Изменить кухню» открывается с прежними ответами', () => {
    const asked: Partial<KitchenNeeds> = { shape: 'L', fridgeSurround: false, dishwasherWidth: 450, ovenPlace: 'tall', microwave: 'buy', microwavePlace: 'tall', cooks: 2, storage: 'drawers' };
    expect(propose(asked).length).toBeGreaterThan(0);
    applyVariant(0);
    const k = Object.values(v().kitchens ?? {})[0];
    expect(k, 'кухня создана').toBeDefined();
    openKitchenWizard(k.id);
    const n = wiz().needs;
    for (const [key, val] of Object.entries(asked)) expect(n[key as keyof KitchenNeeds], key).toEqual(val);
    expect(n.clearOld).toBeUndefined();
  });

  it('новая кухня — предпочтения прошлой (кроме помещения и стен)', () => {
    propose({ cooking: 'much', mechanisms: true, sides: [] });
    applyVariant(0);
    openKitchenWizard(null);
    expect(wiz().needs.cooking).toBe('much');
    expect(wiz().needs.mechanisms).toBe(true);
  });

  it('кухня без сохранённых ответов: ответы восстанавливаются по её составу', () => {
    propose({ shape: 'L', fridgeSurround: false, dishwasherWidth: 450, ovenPlace: 'tall' });
    applyVariant(0);
    const k = Object.values(v().kitchens ?? {})[0];
    const { wizard: _w, ...spec } = k.spec;
    void _w;
    const n = needsFromKitchen(v(), { ...k, spec });
    expect(n.shape).toBe('L');
    expect(n.fridgeSurround).toBe(false);
    expect(n.dishwasherWidth).toBe(450);
    expect(n.ovenPlace).toBe('tall');
    expect(n.sides?.length).toBe(2);
  });
});

describe('мультивыбор', () => {
  it('угловые: только отмеченные виды', () => {
    const list = propose({ shape: 'L', corners: ['L', 'diagonal'], corner: 'auto' });
    const allowed = new Set([CORNER_TYPE.L, CORNER_TYPE.diagonal]);
    const lower = list.flatMap((c) => c.plan.cornerItems.filter((f) => f.elevation < 300).map((f) => f.type));
    expect(lower.length).toBeGreaterThan(0);
    for (const t of lower) expect(allowed.has(t), t).toBe(true);
  });

  it('мойки и вытяжки: все сочетания доступны — шкаф другой ширины отдельной планировкой, остальное модификацией', () => {
    const n = { ...DEFAULT_NEEDS, sinkKinds: ['single', 'one_and_half'], hoodKinds: ['chimney', 'telescopic'] } as KitchenNeeds;
    // ограничения slice(0, 6) больше нет: 3 × 3 = 9 сочетаний
    expect(choiceCombos({ ...n, sinkKinds: ['single', 'one_and_half', 'double'], hoodKinds: ['chimney', 'telescopic', 'fully_integrated'] }).length).toBe(9);
    const list = propose({ sinkKinds: ['single', 'one_and_half'], sinkKind: 'single', hoodKinds: ['chimney', 'telescopic'], hoodKind: 'chimney' });
    expect(list.length).toBeGreaterThan(0);
    // каждое отмеченное сочетание — у варианта или его модификации
    const reach = new Set<string>();
    for (const c of list) {
      const o = variantMods(c);
      for (const sk of o.sinks.length ? o.sinks : [c.mod?.sinkKind]) for (const hk of o.hoods.length ? o.hoods : [c.mod?.hoodKind]) reach.add(`${sk}/${hk}`);
    }
    for (const cb of choiceCombos(n)) expect(reach.has(`${cb.patch.sinkPick}/${cb.patch.hoodKind}`), JSON.stringify(cb.patch)).toBe(true);
    // модификация: та же планировка, телескопическая — в своём шкафу; перебор не повторяется
    const c = list.find((x) => variantMods(x).hoods.length)!;
    chooseVariantMod(c.id!, { hoodKind: 'telescopic' });
    const m = wiz().results!.find((x) => x.layoutId === c.layoutId)!;
    expect(m.spec.hood?.kind).toBe('telescopic');
    expect(m.plan.items.some(isHood)).toBe(true);
    expect(m.status).toBeDefined();
    expect(wiz().results!.length).toBe(list.length);
  });

  for (const viewFirst of [false, true])
    it(`выбранная модификация применяется${viewFirst ? ' и после «Посмотреть на плане»' : ''}`, () => {
      const list = propose({ shape: 'L', sinkKinds: ['single', 'one_and_half'], hoodKinds: ['chimney', 'telescopic'] });
      const i = list.findIndex((x) => variantMods(x).hoods.length && variantMods(x).sinks.length);
      expect(i).toBeGreaterThanOrEqual(0);
      if (viewFirst) viewVariant(i);
      chooseVariantMod(wiz().results![i].id!, { hoodKind: 'telescopic' });
      chooseVariantMod(wiz().results![i].id!, { sinkKind: 'one_and_half' });
      applyVariant(i);
      const items = Object.values(v().furniture);
      expect(items.find(isHood)?.hoodKind).toBe('telescopic');
      expect(items.map((f) => cabinetOf(f)?.sink).find(Boolean)?.bowls).toBe(2);
    });

  it('отмечены мойки не с одной чашей — угловых под мойку нет (их мойка не выполнила бы выбор); у мойки в угловом — без модификаций мойки', () => {
    const list = propose({ shape: 'L', sinkKinds: ['single', 'double'] });
    expect(list.length).toBeGreaterThan(0);
    expect(list.some((c) => [...c.plan.items, ...c.plan.cornerItems].some((f) => SINK_CORNER_TYPES.has(f.type)))).toBe(false);
    const one = propose({ shape: 'L', corner: 'diagonalSink' });
    const c = one.find((x) => x.plan.cornerItems.some((f) => SINK_CORNER_TYPES.has(f.type)));
    if (c) expect(modOptions({ ...wiz().needs, sinkKinds: ['single', 'one_and_half'] }, { ...c, mod: { sinkKind: 'single' } }).sinks).toEqual([]);
  });

  it('один отмеченный — как раньше (без подписи сочетания)', () => {
    expect(choiceCombos({ ...DEFAULT_NEEDS, sinkKinds: ['double'] }).length).toBe(1);
    const list = propose({ sinkKinds: ['double'], sinkKind: 'double' });
    expect(list.every((c) => !c.combo)).toBe(true);
  });
});

describe('«Показать ещё»', () => {
  it('добавляет новые планировки, прежние и раскрытая карточка остаются, повторов нет', () => {
    const first = propose({});
    toggleVariant(first[0].id!);
    showMoreVariants();
    const next = wiz().results ?? [];
    expect(next.length).toBeGreaterThan(first.length);
    expect(next.slice(0, first.length).map((c) => c.id)).toEqual(first.map((c) => c.id));
    expect(new Set(next.map((c) => c.layoutId)).size).toBe(next.length);
    expect(wiz().expanded).toBe(first[0].id);
  });
});

describe('подпись планировки (ТЗ §7.7)', () => {
  const pool = () => propose({ shape: 'L' }).concat([]);
  it('название, порядок предметов и id не влияют; другой угловой — другая планировка', () => {
    const c = pool()[0];
    const renamed: SmartCandidate = { ...c, title: 'Другое название', plan: { ...c.plan, items: [...c.plan.items].reverse().map((f) => ({ ...f, id: f.id + 'x' })) } };
    expect(layoutKey(renamed)).toBe(layoutKey(c));
    expect(exactKey(renamed)).toBe(exactKey(c));
    const other = { ...c, plan: { ...c.plan, cornerItems: c.plan.cornerItems.map((f) => ({ ...f, type: f.type + '-x' })) } };
    if (c.plan.cornerItems.some((f) => f.elevation < 300)) expect(layoutKey(other)).not.toBe(layoutKey(c));
  });
  it('другая ширина обычного шкафа — та же планировка; холодильник на другом месте — другая', () => {
    const c = pool()[0];
    const segs = c.plan.segments.map((s) => ({ ...s, slots: s.slots.map((p) => (!p.slot.role && p.slot.kind !== 'own' ? { ...p, slot: { ...p.slot, width: p.slot.width - 50 } } : p)) }));
    expect(layoutKey({ ...c, plan: { ...c.plan, segments: segs } })).toBe(layoutKey(c));
    const moved = c.plan.segments.map((s) => ({ ...s, slots: s.slots.map((p) => (p.slot.role === 'Х' ? { ...p, t0: p.t0 + 600, t1: p.t1 + 600 } : p)) }));
    expect(layoutKey({ ...c, plan: { ...c.plan, segments: moved } })).not.toBe(layoutKey(c));
  });
  it('в показе нет двух карточек одной планировки', () => {
    for (const shape of ['L', 'straight', 'auto'] as const) {
      const list = propose({ shape });
      expect(new Set(list.map((c) => layoutKey(c))).size, shape).toBe(list.length);
      // группы: представитель — лучший по весу
      for (const g of groupLayouts(list)) expect(g[0].score).toBeGreaterThanOrEqual(g[g.length - 1].score);
    }
  });
});

describe('рабочая поверхность между мойкой и варочной', () => {
  it('не больше свободной столешницы (посудомойка и угловой не считаются)', () => {
    for (const shape of ['L', 'U', 'straight'] as const) {
      const list = propose({ shape, dishwasherWidth: 450, ovenPlace: 'tall' });
      for (const c of list) {
        const m = c.pros.map((x) => /^Между мойкой и варочной — (\d+) мм/.exec(x)).find(Boolean);
        if (m) expect(Number(m[1]), c.title).toBeLessThanOrEqual(c.surface!.free + 10);
      }
    }
  });
});

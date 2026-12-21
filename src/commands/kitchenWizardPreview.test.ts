// ТЗ UX-кухни §27–29 (P0): подписи техники в предпросмотре — по фактическому составу; варианты — только проверенные,
// по группам; комплектация — по настоящим предметам.
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { loadProject, commitVariant, useEditor } from '../store/editor';
import { openKitchenWizard, proposeVariants, setNeeds } from './kitchenWizardActions';
import { missingRequired, previewApplianceList, previewLabels, previewShort, previewTier, workSurface, type KitchenNeeds } from '../geometry/kitchen/kitchenSmart';
import { isHood } from '../model/kitchenAppliance';
import { catalogEntry } from '../model/catalog';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import { CORNER_TYPE } from '../model/kitchenLayout';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);

beforeEach(() => {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })), true, props));
});

function results(needs: Partial<KitchenNeeds>) {
  openKitchenWizard(null);
  setNeeds(needs);
  proposeVariants();
  const w = useEditor.getState().kitchenWizard!;
  return { list: w.results ?? [], n: w.needs };
}

describe('подписи техники в предпросмотре', () => {
  it('по умолчанию: холодильник, мойка, посудомойка, варочная + духовка, вытяжка; обычные шкафы без подписей', () => {
    const { list, n } = results({ hood: 'buy', hoodKind: 'telescopic', mezzanine: true });
    const c = list[0];
    const labels = previewLabels(c, n);
    const texts = [...labels.values()];
    for (const t of ['Холодильник', 'Мойка', 'Посудомойка', 'Варочная + духовка', 'Вытяжка']) expect(texts, t).toContain(t);
    expect(texts.join(' ')).not.toMatch(/ПММ|\b[ХДМПВ]\b/);
    for (const f of c.plan.items) {
      if (/^(kitchen-cabinet|kitchen-drawers|kitchenUpper|kitchen-filler|kitchen-bottle|wall\.mezzanine)/.test(f.type) || previewTier(f) === 'mezz') expect(labels.has(f.id), `${f.type} без подписи`).toBe(false);
    }
    // шкаф под вытяжку не подписан (подпись у самой вытяжки — один раз)
    expect(texts.filter((t) => t === 'Вытяжка').length).toBe(1);
    // холодильник в обрамлении подписан один раз (обрамление), сам прибор внутри — нет
    expect(texts.filter((t) => t === 'Холодильник').length).toBe(1);
  });

  it('на схеме — короткие обозначения: Х, М, ПМ, В+ДШ, ДШ+СВЧ, ВТ', () => {
    expect(['Холодильник', 'Мойка', 'Посудомойка', 'Варочная + духовка', 'Духовка + СВЧ', 'Варочная + посудомойка', 'Вытяжка'].map(previewShort)).toEqual(['Х', 'М', 'ПМ', 'В+ДШ', 'ДШ+СВЧ', 'В+ПМ', 'ВТ']);
  });

  it('пенал «Духовка + СВЧ» и «Варочная + посудомойка»', () => {
    const { list, n } = results({ oven: 'buy', ovenPlace: 'tall', microwave: 'buy', microwavePlace: 'tall', dishwasherPlace: 'hob' });
    const texts = [...previewLabels(list[0], n).values()];
    expect(texts).toContain('Духовка + СВЧ');
    expect(texts).toContain('Варочная + посудомойка');
  });

  it('СВЧ на полке — в перечне техники без своего объекта', () => {
    const { list, n } = results({ microwave: 'buy', microwavePlace: 'upper' });
    expect(previewApplianceList(list[0], n)).toContain('СВЧ (на полке верхнего шкафа)');
  });

  it('ярусы: антресоли отдельно от верхних, вытяжка — в верхних', () => {
    const { list } = results({ hood: 'buy', hoodKind: 'chimney', mezzanine: true });
    const items = list[0].plan.items;
    expect(items.some((f) => previewTier(f) === 'mezz')).toBe(true);
    expect(items.filter(isHood).every((f) => previewTier(f) === 'upper')).toBe(true);
    expect(items.filter((f) => f.type === 'kitchenUpper' && !/Антресоль/.test(f.name)).every((f) => previewTier(f) === 'upper')).toBe(true);
  });
});

describe('финальная проверка вариантов', () => {
  it('показаны только проверенные, по группам: подходящие → компромиссные → проблемные', () => {
    const { list } = results({});
    expect(list.length).toBeGreaterThan(0);
    const order = { ok: 0, compromise: 1, problem: 2 } as const;
    for (const c of list) expect(c.status, c.title).toBeDefined();
    const ranks = list.map((c) => order[c.status!]);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
    for (const c of list.filter((x) => x.status === 'ok')) expect(c.cons.some((x) => /^(Критично|Не поставлено|Не удалось)/.test(x)), c.title).toBe(false);
  });

  it('комплектация — по настоящим предметам: без вытяжки в кухне — «вытяжка» не поставлена', () => {
    const { list, n } = results({ hood: 'buy' });
    const items = list[0].plan.items;
    expect(missingRequired(n, items)).toEqual([]);
    expect(missingRequired(n, items.filter((f) => !isHood(f)))).toEqual(['вытяжка']);
  });

  it('выбранный угловой не встал — вариант не «подходящий» (угол оставлен свободным — компромисс)', () => {
    // в каждом углу — старые доборы прошлой кухни (без группы): угловой встать не может
    const e = catalogEntry('kitchen-filler')!;
    const olds = [
      furnitureFromCatalog(e, { x: 150, y: 400 }, 0),
      furnitureFromCatalog(e, { x: 3450, y: 400 }, 0),
      furnitureFromCatalog(e, { x: 150, y: 2400 }, 180),
      furnitureFromCatalog(e, { x: 3450, y: 2400 }, 180),
    ];
    commitVariant('старые доборы', addFurniture(v(), olds));
    const { list } = results({ corner: 'L', shape: 'L' });
    expect(list.length).toBeGreaterThan(0);
    for (const c of list) {
      const has = c.plan.items.some((f) => f.type === CORNER_TYPE.L);
      if (c.status === 'ok') expect(has, c.title).toBe(true);
      if (!has && c.spec.shape !== 'straight') expect(c.cons.some((x) => /^Компромисс: .*угловой не поставлен/.test(x)), c.title).toBe(true);
    }
  });
});

describe('рабочая поверхность варианта (§21)', () => {
  it('свободная — без мойки и варочной, не больше всей; участки ≥ 600 считаются зонами', () => {
    const { list, n } = results({});
    expect(list.length).toBeGreaterThan(0);
    for (const c of list) {
      const s = c.surface ?? workSurface(c.plan, n);
      expect(s.total, c.title).toBeGreaterThan(0);
      expect(s.free, c.title).toBeLessThan(s.total);
      expect(s.longest, c.title).toBeLessThanOrEqual(s.free);
      if (s.longest >= 600) expect(s.zones, c.title).toBeGreaterThanOrEqual(1);
    }
  });

  it('СВЧ на столешнице отнимает место у самого длинного участка', () => {
    const { list, n } = results({});
    const c = list[0];
    const a = workSurface(c.plan, n);
    const b = workSurface(c.plan, { microwave: 'buy', microwavePlace: 'counter' });
    expect(b.free).toBe(Math.max(0, a.free - Math.min(500, a.longest)));
  });
});

describe('аудит вопросов мастера (§ этап 7)', () => {
  it('«Сложные механизмы — можно»: в нижнем угловом механизм, «не надо» — без него', () => {
    const yes = results({ shape: 'L', corner: 'L', mechanisms: true }).list.find((c) => c.plan.cornerItems.length);
    const no = results({ shape: 'L', corner: 'L', mechanisms: false }).list.find((c) => c.plan.cornerItems.length);
    expect(yes, 'есть вариант с угловым').toBeDefined();
    expect(yes!.plan.cornerItems.some((f) => f.cabinet?.mechanism)).toBe(true);
    expect(yes!.spec.cornerMechanism).toBe(true);
    expect(no!.plan.cornerItems.some((f) => f.cabinet?.mechanism)).toBe(false);
  });

  it('«Мелкая техника — да» при одном свободном участке даёт минус варианта', () => {
    const { list } = results({ small: true });
    for (const c of list) {
      const s = c.surface!;
      expect(c.cons.some((x) => /Мелкой технике нет своего места/.test(x)), c.title).toBe(s.zones < 2);
    }
  });
});

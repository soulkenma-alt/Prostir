// Коммуникации ко всем приборам (23.12.2026): что кому нужно, общие розетки, пары «тумба + раковина», газ, кухня.
import { beforeEach, describe, expect, it } from 'vitest';
import { missingNeeds, pointsOfItem, withFixturePoints } from '../geometry/eng/fixturePoints';
import { getWarnings } from '../geometry/derived';
import { CATALOG, catalogEntry } from '../model/catalog';
import { addPoints, makePoint, pointPos, wallHostAt } from '../model/eng';
import { pointType } from '../model/engCatalog';
import { createProject, getActiveVariant } from '../model/factory';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners } from '../model/ops';
import type { FurnitureItem, Variant } from '../model/types';
import { commitVariant, undo, useEditor } from '../store/editor';
import { acceptOffer, autoFixtures, declineOffer, offerAllFixtures, offerFixtures, offerKey, offerOf, toggleOffer, unservedItems } from './fixtureActions';

const cur = () => getActiveVariant(useEditor.getState().project);
beforeEach(() => {
  const project = createProject();
  useEditor.setState({ project, previewBase: null, past: [], future: [], selection: { kind: 'none' }, workspace: 'design', dialog: null, freeMove: false });
  const v = addPolyline(
    getActiveVariant(project),
    rectangleCorners({ x: 0, y: 0 }, { x: 6000, y: 4000 }).map((point) => ({ point })),
    true,
    { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 },
  );
  commitVariant('комната', v);
});
/** Предмет спинкой к верхней стене. */
const item = (type: string, x: number, extra: Partial<FurnitureItem> = {}): FurnitureItem => {
  const c = catalogEntry(type)!;
  const f = { ...furnitureFromCatalog(c, { x, y: 0 }, 0), ...extra };
  return { ...f, y: extra.y ?? f.depth / 2 };
};
const put = (...items: FurnitureItem[]) => commitVariant('м', addFurniture(cur(), items));
const serve = (v: Variant, ...items: FurnitureItem[]) =>
  withFixturePoints(
    addFurniture(v, items),
    items.map((f) => f.id),
  ).variant;
const types = (v: Variant, f: FurnitureItem) =>
  pointsOfItem(v, f.id)
    .map((p) => p.type)
    .sort();

describe('что подводится', () => {
  it('вся техника и сантехника каталога получает выводы известных типов', () => {
    const without: string[] = [];
    for (const c of CATALOG.filter((c) => !c.hidden && /Бытовая техника|Техника|сантехника/.test(c.category))) {
      const f = item(c.type, 3000);
      const v = serve(cur(), f);
      const pts = pointsOfItem(v, f.id);
      if (!pts.length) without.push(c.type);
      for (const p of pts) {
        expect(pointType(p.type), c.type).toBeTruthy();
        expect(p.height, c.type).toBeGreaterThanOrEqual(0);
        expect(p.height, c.type).toBeLessThan(2700);
      }
      expect(missingNeeds(v, f.id), c.type).toEqual([]);
    }
    // этим своя вода или электричество не нужны
    expect(without.sort()).toEqual(
      [
        'bath.mirrorCabinet',
        'bath.overWasher',
        'bath.tall',
        'faucet.basin',
        'glassPanel',
        'plumbing.faucet',
        'screen.bath',
        'screen.curtain',
        'screen.shower',
        'shelf.bath',
        'shelf.niche',
        'tech.ironing',
        'tech.projScreen',
      ].sort(),
    );
  });
  it('кухня: мойка, посудомойка, варочная, духовка, вытяжка, холодильник', () => {
    const of = (type: string) => {
      const f = item(type, 3000);
      return types(serve(cur(), f), f);
    };
    expect(of('plumbing.sink')).toEqual(['cold', 'drain50', 'hot']);
    expect(of('dishwasherBuiltIn')).toEqual(['coldDishwasher', 'drain50', 'outDishwasher']);
    expect(of('hobInduction')).toEqual(['outHob']);
    expect(of('oven')).toEqual(['outOven']);
    expect(of('hoodApp')).toEqual(['outHood', 'ventHood']);
    expect(of('fridge')).toEqual(['socket']);
    expect(of('tech.boiler')).toEqual(['cold', 'hot', 'outBoiler']);
    expect(of('tech.ac')).toEqual(['ac']);
    expect(of('tech.radiator')).toEqual(['heatReturn', 'heatSupply']);
  });
  it('газовая варочная — газ и розетка поджига; сменили на газ — старый вывод уходит', () => {
    const f = item('hobElectric', 3000);
    commitVariant('м', serve(cur(), f));
    expect(types(cur(), f)).toEqual(['outHob']);
    commitVariant('газ', { ...cur(), furniture: { ...cur().furniture, [f.id]: { ...cur().furniture[f.id], heatSource: 'gas' } } });
    offerFixtures([f.id]);
    acceptOffer();
    expect(types(cur(), f)).toEqual(['gasOutlet', 'socket']);
  });
});

describe('без лишнего', () => {
  it('мойка на тумбе под мойку: выводы у одного из двух', () => {
    const cab = item('kitchen-sink', 3000);
    const sink = item('plumbing.sink', 3000);
    let v = serve(cur(), cab);
    expect(types(v, cab)).toEqual(['cold', 'drain50', 'hot']);
    v = serve(v, sink);
    expect(types(v, sink)).toEqual([]);
    expect(missingNeeds(v, sink.id)).toEqual([]);
    // оба сразу — тоже один комплект
    const both = serve(cur(), item('kitchen-sink', 1000), item('plumbing.sink', 1000));
    expect(Object.keys(both.points)).toHaveLength(3);
  });
  it('мелкая техника берёт розетку рядом; не у стены — ничего не ставится', () => {
    const kettle = item('tech.kettle', 3000, { elevation: 890 });
    let v = serve(cur(), kettle);
    expect(types(v, kettle)).toEqual(['socket']);
    expect(pointsOfItem(v, kettle.id)[0].host).toBeTruthy();
    const toaster = item('tech.toaster', 3500, { elevation: 890 });
    v = serve(v, toaster);
    expect(types(v, toaster)).toEqual([]);
    const lamp = item('tech.laptop', 3000, { y: 2000, elevation: 750 });
    expect(types(serve(cur(), lamp), lamp)).toEqual([]);
  });
  it('розетка за стеной, в соседней комнате, не считается', () => {
    let v = addPolyline(
      cur(),
      rectangleCorners({ x: 0, y: -3200 }, { x: 6000, y: -200 }).map((point) => ({ point })),
      true,
      { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 },
    );
    const h = wallHostAt(v, { x: 3000, y: -205 }, 60)!;
    v = addPoints(v, [makePoint('socket', h.pos, 0, h.host, 300, false)]);
    expect(pointPos(v, Object.values(v.points)[0]).y).toBeLessThan(-150);
    const f = item('fridge', 3000);
    v = serve(v, f);
    expect(Object.keys(v.points)).toHaveLength(2);
  });
  it('посудомойка рядом с мойкой: выводы — в шкафу мойки, не за машиной', () => {
    const cab = item('kitchen-sink', 3000, { width: 600 });
    const dw = item('dishwasherBuiltIn', 3600, { width: 598 });
    const v = serve(cur(), cab, dw);
    for (const p of pointsOfItem(v, dw.id)) expect(pointPos(v, p).x).toBeLessThan(3300);
  });
});

describe('шкафы под технику без самой техники', () => {
  it('пенал под духовку и СВЧ, шкаф под варочную — выводы у шкафа, поставленная варочная берёт их', () => {
    const tall = item('kitchenTallOven', 1000);
    const cab = item('kitchen-hob', 3000);
    let v = serve(cur(), tall, cab);
    expect(types(v, tall)).toEqual(['outOven', 'socket']);
    expect(types(v, cab)).toEqual(['outHob']);
    const hob = item('hobInduction', 3000);
    v = serve(v, hob);
    expect(types(v, hob)).toEqual([]);
    const both = serve(cur(), item('kitchen-hob', 3000), item('hobInduction', 3000));
    expect(Object.keys(both.points)).toHaveLength(1);
  });
  it('обычный шкаф — без выводов', () => {
    for (const t of ['kitchen-cabinet', 'wardrobe', 'kitchenUpper']) {
      const f = item(t, 3000);
      expect(types(serve(cur(), f), f)).toEqual([]);
    }
  });
});

describe('план целиком', () => {
  it('«Подвести ко всем приборам» — одной отменой; предупреждений о розетках и закрытых точках нет', () => {
    put(item('fridge', 400), item('washer', 1200), item('hobInduction', 2200), item('sofa', 4500));
    expect(unservedItems(cur())).toHaveLength(3);
    offerAllFixtures();
    expect(Object.keys(cur().points)).toHaveLength(0);
    acceptOffer();
    expect(unservedItems(cur())).toEqual([]);
    const keys = getWarnings(cur(), { comfort: 800, min: 600, head: 1810 }).map((w) => w.key + ' ' + w.message);
    expect(keys.filter((k) => /нет розетки|закрыта:|Рамки/.test(k))).toEqual([]);
    undo();
    expect(Object.keys(cur().points)).toHaveLength(0);
  });
  it('выводы едут за прибором на той же высоте', () => {
    const f = item('fridge', 1000);
    commitVariant('м', serve(cur(), f));
    const before = pointsOfItem(cur(), f.id)[0];
    expect(pointPos(cur(), before).x).toBeCloseTo(1000);
    commitVariant('перенос', { ...cur(), furniture: { ...cur().furniture, [f.id]: { ...cur().furniture[f.id], x: 2000 } } });
    const after = pointsOfItem(cur(), f.id)[0];
    expect(pointPos(cur(), after).x).toBeCloseTo(2000);
    expect(after.height).toBe(before.height);
  });
});

describe('предложение (23.12.2026)', () => {
  const offer = () => useEditor.getState().fixtureOffer;
  /** Как при установке из каталога. */
  const place = (...items: FurnitureItem[]) => {
    const r = autoFixtures(
      addFurniture(cur(), items),
      items.map((f) => f.id),
    );
    commitVariant('м', r.variant);
  };
  it('поставили прибор — точек ещё нет, есть предложение; следующий прибор добавляется к нему; снятое не ставится', () => {
    const fridge = item('fridge', 400);
    const washer = item('washer', 1500);
    place(fridge);
    place(washer);
    expect(Object.keys(cur().points)).toHaveLength(0);
    const r = offerOf(cur(), offer())!;
    expect(r.added).toHaveLength(4);
    toggleOffer(offerKey(r.added.find((p) => p.type === 'drainWasher')!));
    acceptOffer();
    expect(types(cur(), fridge)).toEqual(['socket']);
    expect(types(cur(), washer)).toEqual(['coldWasher', 'outWasher']);
    expect(offer()).toBeNull();
    undo();
    expect(Object.keys(cur().points)).toHaveLength(0);
    expect(cur().furniture[washer.id]).toBeTruthy();
  });
  it('«Не нужно» — ничего; прибор убрали — предлагать нечего; мебели без выводов не предлагается', () => {
    place(item('sofa', 4500));
    expect(offer()).toBeNull();
    const f = item('fridge', 400);
    place(f);
    declineOffer();
    expect(Object.keys(cur().points)).toHaveLength(0);
    offerFixtures([f.id]);
    expect(offerOf(cur(), offer())).not.toBeNull();
    undo();
    expect(offerOf(cur(), offer())).toBeNull();
  });
  it('предложение следует за передвинутым прибором', () => {
    const f = item('fridge', 1000);
    place(f);
    commitVariant('перенос', { ...cur(), furniture: { ...cur().furniture, [f.id]: { ...cur().furniture[f.id], x: 2000 } } });
    expect(pointPos(cur(), offerOf(cur(), offer())!.added[0]).x).toBeCloseTo(2000);
  });
});

describe('отступ шкафов от стены (профиль «Украина» — 60 мм)', () => {
  const xs = (gap: number, type: string) => {
    const shift = (f: FurnitureItem) => ({ ...f, y: f.y + gap });
    const machine = shift(item(type, 3000));
    const v = serve(cur(), shift(item('kitchen-sink', 3000 + machine.width / 2 + 300)), machine);
    return pointsOfItem(v, machine.id).map((p) => Math.abs(pointPos(v, p).x - 3000) < machine.width / 2);
  };
  it('с отступом — за самим прибором, вплотную к стене — в соседнем шкафу', () => {
    for (const t of ['dishwasher', 'oven']) {
      expect(xs(60, t).every(Boolean), t).toBe(true);
      expect(xs(0, t).some(Boolean), t).toBe(false);
    }
  });
});

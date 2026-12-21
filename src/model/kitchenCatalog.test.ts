// ТЗ «Мебель → Кухня» v1.1, этап 2: каталог (C01–C06) и геометрия угловых/торцевых (G01–G08).
import { describe, expect, it } from 'vitest';
import { CATALOG, isKitchenEntry, type CatalogItem } from './catalog';
import { cabinetOf, cornerSideOf, withCornerSide } from './cabinet';
import { furnitureFromCatalog } from './items';
import { presetsFor } from './cabinetPresets';
import { resolveProfile } from './sizeProfiles';
import { MODULE_ALIASES, KITCHEN_TABS, PLACEMENT_TABS, TECH_GROUPS, entryKind, groupOf, matchesQuery, moduleTypeOf, placementOf } from './moduleRegistry';
import { furniturePieces } from '../geometry/furniture/furnitureShape';
import { cabinetParts, shapeOutline } from '../geometry/furniture/cabinetParts';
import type { FurnitureItem } from './types';

const visible = CATALOG.filter((c) => !c.hidden && isKitchenEntry(c));
const cardsOf = (g: string, p: string) => visible.filter((c) => { const mt = moduleTypeOf(c); return !!mt && groupOf(mt) === g && placementOf(mt) === p; });
const card = (type: string) => CATALOG.find((c) => c.type === type)!;
const UA = resolveProfile('ukraine');
const make = (type: string, patch: Partial<FurnitureItem> = {}) => ({ ...furnitureFromCatalog(card(type), { x: 0, y: 0 }, 0, UA), ...patch });
const search = (q: string) =>
  CATALOG.filter((c) => !c.hidden && isKitchenEntry(c) && matchesQuery(q, [c.name, c.category, ...(c.synonyms ?? []), TECH_GROUPS.find((g) => g.id === moduleTypeOf(c))?.title]));
const finite = (f: FurnitureItem) => {
  const c = cabinetOf(f)!;
  for (const p of cabinetParts(f, c)) for (const q of p.poly) if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) return false;
  for (const piece of furniturePieces(f)) for (const q of piece) if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) return false;
  return true;
};

describe('каталог «Мебель → Кухня» (C01–C06)', () => {
  it('C01: у видимых карточек мебели уникальный moduleTypeId; приборы — тип + подтип + ширина', () => {
    const ids = visible.map((c) => moduleTypeOf(c));
    expect(ids.every(Boolean)).toBe(true);
    const furn = visible.filter((c) => entryKind(moduleTypeOf(c)) === 'Мебель').map((c) => moduleTypeOf(c));
    expect(new Set(furn).size).toBe(furn.length);
    const app = visible.filter((c) => entryKind(moduleTypeOf(c)) === 'Прибор').map((c) => [moduleTypeOf(c), MODULE_ALIASES[c.type]?.subtype, c.width].join('|'));
    expect(new Set(app).size).toBe(app.length);
  });

  it('C02: Нижние/Верхние/Высокие — Прямые/Угловые/Торцевые, в каждой есть карточки', () => {
    expect(KITCHEN_TABS.map((t) => t.title)).toEqual(['Нижние', 'Верхние', 'Высокие', 'Техника', 'Столешницы', 'Мои модули']);
    expect(PLACEMENT_TABS.map((t) => t.title)).toEqual(['Прямые', 'Угловые', 'Торцевые']);
    for (const g of ['base', 'wall', 'tall']) for (const p of ['straight', 'corner', 'end']) expect(cardsOf(g, p).length, `${g}/${p}`).toBeGreaterThan(0);
  });

  it('C03: есть все типы §3, в т.ч. высокий слепой угол, обычный холодильник, антресоль', () => {
    const ids = new Set(visible.map((c) => moduleTypeOf(c)));
    for (const id of [
      'base.storage', 'base.sink', 'base.hob', 'base.oven', 'base.appliance', 'base.bottle', 'base.open',
      'base.corner.l', 'base.corner.diagonal', 'base.corner.blind', 'base.corner.sink',
      'base.end.chamfer', 'base.end.radius', 'base.end.open',
      'wall.storage', 'wall.open.shelf', 'wall.mezzanine', 'wall.hood.housing',
      'wall.corner.l', 'wall.corner.diagonal', 'wall.corner.blind', 'wall.end.chamfer', 'wall.end.radius', 'wall.end.open',
      'tall.storage', 'tall.oven.mw', 'tall.fridge.builtin', 'tall.fridge.freestanding',
      'tall.corner.l', 'tall.corner.diagonal', 'tall.corner.blind', 'tall.end.chamfer', 'tall.end.radius', 'tall.end.open',
      'appliance.hood', 'appliance.hob', 'appliance.fridge',
    ]) expect(ids.has(id), id).toBe(true);
  });

  it('C04: поиск находит типы вне выбранной вкладки', () => {
    const types = (q: string) => search(q).map((c) => moduleTypeOf(c));
    expect(types('слепой угол')).toEqual(expect.arrayContaining(['base.corner.blind', 'wall.corner.blind', 'tall.corner.blind']));
    expect(types('угловой')).toEqual(expect.arrayContaining(['base.corner.l', 'wall.corner.l', 'tall.corner.l']));
    expect(types('вытяжка')).toEqual(expect.arrayContaining(['appliance.hood', 'wall.hood.housing']));
    expect(types('индукционная')).toContain('appliance.hob');
    expect(types('антресоль')).toContain('wall.mezzanine');
    expect(types('Антресоли')).toContain('wall.mezzanine'); // регистр и окончание
    // «встроенный холодильник» находит и прибор, и пенал — с пометкой
    const fr = search('холодильник');
    expect(fr.map((c) => entryKind(moduleTypeOf(c)))).toEqual(expect.arrayContaining(['Прибор', 'Мебель']));
  });

  it('C05: шкаф под вытяжку — мебель без прибора; вытяжка — прибор без шкафа', () => {
    const housing = make('wall.hood.housing');
    expect(entryKind(moduleTypeOf(housing))).toBe('Мебель');
    expect(housing.host).toBeUndefined();
    const hood = make('hoodApp');
    expect(entryKind(moduleTypeOf(hood))).toBe('Прибор');
    expect(cabinetOf(hood)).toBeNull();
  });

  it('C06: 2/3/4 ящика — пресеты base.storage, не отдельные карточки', () => {
    const ids = presetsFor('kitchen-cabinet').map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining(['two_drawers', 'three_drawers', 'four_drawers']));
    for (const t of ['kitchen-drawers', 'kitchen-drawers-2', 'kitchen-drawers-4']) {
      expect(card(t).hidden).toBe(true);
      expect(moduleTypeOf(card(t))).toBe('base.storage');
    }
    expect(visible.filter((c) => moduleTypeOf(c) === 'base.storage')).toHaveLength(1);
  });
});

describe('ящики разной высоты: малые — сверху (21.12.2026)', () => {
  it('1 малый + 2 больших и 2 малых + 1 большой — в готовых, малые ящики наверху', () => {
    const ps = presetsFor('kitchen-cabinet');
    const f = { width: 450, height: 820 };
    const hs = (id: string) => ps.find((p) => p.id === id)!.sections(f)[0].drawers.map((d) => d.height);
    const one = hs('small_plus_two_large');
    expect(one[2]).toBeLessThan(one[0]);
    expect(one[0]).toBe(one[1]);
    const two = hs('two_small_plus_large');
    expect(two[0]).toBeGreaterThan(two[1]);
    expect(two[1]).toBe(two[2]);
  });
});

describe('геометрия угловых и торцевых (G01–G08)', () => {
  it('G01: Г-образный 900×900 с плечами 500 — Г-полигон, не квадрат', () => {
    const f = make('kitchen-corner', { width: 900, depth: 900 });
    const pieces = furniturePieces(f);
    expect(pieces).toHaveLength(2);
    const area = pieces.reduce((s, p) => s + Math.abs(p.reduce((a, q, i) => a + q.x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * q.y, 0) / 2), 0);
    expect(area).toBeLessThan(900 * 900 * 0.9);
    expect(area).toBeCloseTo(900 * 500 + 500 * 400, -2);
  });

  it('G02: диагональный — фасад на скошенной грани', () => {
    for (const t of ['base.corner.diagonal', 'kitchen-upper-diagonal', 'kitchen-tall-corner']) {
      const f = make(t);
      const c = cabinetOf(f)!;
      expect(c.shape?.kind, t).toBe('diagonal');
      const { poly, fronts } = shapeOutline(f, c);
      const a = poly[fronts[0]];
      const b = poly[(fronts[0] + 1) % poly.length];
      expect(Math.abs(b.x - a.x), t).toBeGreaterThan(50);
      expect(Math.abs(b.y - a.y), t).toBeGreaterThan(50);
      expect(furniturePieces(f)[0].length, t).toBe(5);
    }
  });

  it('G03: глухой угол — глухая зона + дверь, сторона доступа меняется', () => {
    for (const t of ['kitchen-corner-blind', 'wall.corner.blind', 'tall.corner.blind']) {
      const f = make(t);
      const c = cabinetOf(f)!;
      expect(c.sections.map((s) => s.front), t).toEqual(['blind', 'doors']);
      const side = cornerSideOf(c);
      expect(side, t).not.toBeNull();
      const m = withCornerSide(c, side === 'left' ? 'right' : 'left');
      expect(cornerSideOf(m), t).not.toBe(side);
    }
  });

  it('G04: зеркальность и поворот угловых сохраняются через JSON', () => {
    for (const t of ['kitchen-corner', 'tall.corner.l', 'kitchen-corner-blind', 'base.corner.diagonal']) {
      const f0 = make(t, { rotation: 90 });
      const c0 = cabinetOf(f0)!;
      const side = cornerSideOf(c0) ?? 'left';
      const f = { ...f0, cabinet: withCornerSide(c0, side === 'left' ? 'right' : 'left') };
      const back = JSON.parse(JSON.stringify(f)) as FurnitureItem;
      expect(back.rotation).toBe(90);
      expect(cornerSideOf(cabinetOf(back)!)).toBe(cornerSideOf(f.cabinet));
      expect(furniturePieces(back)).toEqual(furniturePieces(f));
    }
  });

  it('G06: высокий угловой — на полу, на высоту пенала', () => {
    const f = make('tall.corner.l');
    expect(f.elevation ?? 0).toBe(0);
    expect(f.height).toBe(UA.values.tallHeight);
    expect(cabinetOf(f)!.corner).toBeTruthy();
  });

  it('G07: радиусный торец — дуга в контуре', () => {
    for (const t of ['kitchen-end-radius', 'kitchen-upper-radius', 'tall.end.radius']) {
      const f = make(t);
      const { poly } = shapeOutline(f, cabinetOf(f)!);
      expect(poly.length, t).toBeGreaterThan(10);
    }
  });

  it('G08: недопустимый радиус/диагональ — без NaN и падения', () => {
    const radius = make('kitchen-end-radius');
    const rc = cabinetOf(radius)!;
    expect(finite({ ...radius, cabinet: { ...rc, shape: { ...rc.shape!, size: 99999 } } })).toBe(true);
    expect(finite({ ...radius, cabinet: { ...rc, shape: { ...rc.shape!, size: -5 } } })).toBe(true);
    const diag = make('base.corner.diagonal');
    const dc = cabinetOf(diag)!;
    expect(finite({ ...diag, cabinet: { ...dc, shape: { ...dc.shape!, size: 5000, size2: 5000 } } })).toBe(true);
    expect(finite({ ...diag, width: 100, depth: 100 })).toBe(true);
  });

  it('новые типы строятся без NaN (все видимые кухонные карточки)', () => {
    for (const c of visible as CatalogItem[]) {
      const f = make(c.type);
      if (cabinetOf(f)) expect(finite(f), c.type).toBe(true);
    }
  });
});

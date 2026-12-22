// Этап E1 (единое ТЗ D–G): «Собрать кухню» — прямая, Г, П. Приёмочные E01–E07 (планировщик; создание и отмена — в kitchenBuild.test).
import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { cabinetOf, cornerSideOf } from '../../model/cabinet';
import { createVariant } from '../../model/factory';
import { addFurniture, furnitureFromCatalog } from '../../model/items';
import { addPolyline, rectangleCorners } from '../../model/ops';
import type { KitchenBuildSpec, KitchenWallRef } from '../../model/kitchenLayout';
import type { FurnitureItem, Point, Variant } from '../../model/types';
import { getDerived } from '../derived';
import { footprint } from '../furniture/furniture';
import { planKitchen } from './kitchenPlan';
import polygonClipping, { type Polygon } from 'polygon-clipping';

const props = { thickness: 100, kind: 'partition' as const, alignment: 'left' as const, height: 2700 };

/** Комната по контуру (мм). */
function room(pts: Point[]): Variant {
  return addPolyline(createVariant(), pts.map((point) => ({ point })), true, props);
}

/** Внутренняя грань стены, ближайшей к точке p (сторона — к центру комнаты c). */
function wallAt(v: Variant, p: Point, c: Point): KitchenWallRef {
  const g = getDerived(v).geom;
  let best: { id: string; d: number } | null = null;
  for (const gw of g.walls.values()) {
    const ab = { x: gw.b.x - gw.a.x, y: gw.b.y - gw.a.y };
    const L2 = ab.x * ab.x + ab.y * ab.y;
    const t = Math.max(0, Math.min(1, ((p.x - gw.a.x) * ab.x + (p.y - gw.a.y) * ab.y) / L2));
    const d = Math.hypot(gw.a.x + ab.x * t - p.x, gw.a.y + ab.y * t - p.y);
    if (!best || d < best.d) best = { id: gw.wall.id, d };
  }
  const gw = g.walls.get(best!.id)!;
  const n = { x: -(gw.b.y - gw.a.y), y: gw.b.x - gw.a.x };
  const side = (c.x - gw.a.x) * n.x + (c.y - gw.a.y) * n.y > 0 ? 'max' : 'min';
  return { wallId: best!.id, side };
}

const C = { x: 1500, y: 1250 };
const base = (): Variant => room(rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2500 }));
const W = { west: { x: 0, y: 1250 }, north: { x: 1500, y: 0 }, east: { x: 3000, y: 1250 }, south: { x: 1500, y: 2500 } };
const spec = (v: Variant, shape: KitchenBuildSpec['shape'], walls: Point[], extra: Partial<KitchenBuildSpec> = {}): KitchenBuildSpec => ({
  shape,
  walls: walls.map((p) => wallAt(v, p, C)),
  corner: 'L',
  lower: true,
  upper: false,
  choices: {},
  slots: {},
  ...extra,
});

const area = (a: Point[], b: Point[]) =>
  polygonClipping
    .intersection([[...a.map((p) => [p.x, p.y] as [number, number]), [a[0].x, a[0].y]]] as Polygon, [[...b.map((p) => [p.x, p.y] as [number, number]), [b[0].x, b[0].y]]] as Polygon)
    .reduce((s, pg) => s + pg.reduce((q, r) => q + Math.abs(r.reduce((z, p, i) => (i ? z + r[i - 1][0] * p[1] - p[0] * r[i - 1][1] : 0), 0)) / 2, 0), 0);
/** Ни одной пары предметов, наложенных и в плане, и по высоте. */
function noOverlaps(items: FurnitureItem[]) {
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      if (Math.min(a.elevation + a.height, b.elevation + b.height) - Math.max(a.elevation, b.elevation) <= 1) continue;
      expect(area(footprint(a), footprint(b)), `${a.name} × ${b.name}`).toBeLessThan(5);
    }
}
/** Все предметы в комнате (с допуском 1 мм). */
function inside(items: FurnitureItem[], x1: number, y1: number) {
  for (const f of items) for (const p of footprint(f)) expect(p.x > -1 && p.y > -1 && p.x < x1 + 1 && p.y < y1 + 1, f.name).toBe(true);
}

describe('E01: Г-кухня по двум стенам', () => {
  it('один угловой шкаф, два ряда, нет наложений и двойного угла', () => {
    const v = base();
    const plan = planKitchen(v, spec(v, 'L', [W.west, W.north]));
    expect(plan.error).toBeUndefined();
    expect(plan.ok).toBe(true);
    expect(plan.corners).toHaveLength(1);
    expect(plan.corners[0].right).toBe(true);
    expect(plan.cornerItems).toHaveLength(1);
    expect(plan.items.filter((f) => f.type === 'kitchen-corner')).toHaveLength(1);
    noOverlaps(plan.items);
    inside(plan.items, 3000, 2500);
    // оба ряда идут от торцов углового: занято у угла 900 по одной стене и 900 по другой
    const rows = plan.rows.filter((r) => r.tier === 'lower');
    expect(rows[0].b).toBeCloseTo(plan.arms[0].length - 900, 3);
    expect(rows[1].a).toBeCloseTo(900, 3);
    // каждый участок заполнен без «шкафа 5 мм»: модули ≥ 150, остаток объяснён
    for (const s of plan.segments) {
      for (const p of s.slots) expect(p.slot.width).toBeGreaterThanOrEqual(150);
      expect(s.slots.reduce((q, p) => q + p.slot.width, 0) + s.rest).toBeCloseTo(s.t1 - s.t0, 3);
    }
  });
  it('угловой развёрнут боковой стороной к другой стене', () => {
    const v = base();
    const plan = planKitchen(v, spec(v, 'L', [W.west, W.north]));
    const corner = plan.cornerItems[0];
    // плечо 1 — вдоль западной стены: угловой спинкой к ней, его сторона к северной стене
    expect(cornerSideOf(cabinetOf(corner)!)).toBeTruthy();
    const back = plan.arms[0];
    const P = plan.corners[0].P;
    const c = { x: corner.x, y: corner.y };
    expect(Math.hypot(c.x - (P.x - back.u.x * 450 + back.out.x * 450), c.y - (P.y - back.u.y * 450 + back.out.y * 450))).toBeLessThan(0.01);
  });
});

describe('E02: П-кухня по трём стенам', () => {
  it('два угла, два угловых шкафа, три ряда, нет наложений', () => {
    const v = base();
    const plan = planKitchen(v, spec(v, 'U', [W.west, W.north, W.east]));
    expect(plan.error).toBeUndefined();
    expect(plan.corners).toHaveLength(2);
    expect(plan.cornerItems).toHaveLength(2);
    expect(new Set(plan.cornerItems.map((f) => f.id)).size).toBe(2);
    expect(new Set(plan.segments.map((s) => s.arm))).toEqual(new Set([0, 1, 2]));
    noOverlaps(plan.items);
    inside(plan.items, 3000, 2500);
  });
  it('стены не подряд (запад + восток) — понятный отказ, а не кухня', () => {
    const v = base();
    const plan = planKitchen(v, spec(v, 'L', [W.west, W.east]));
    expect(plan.error).toMatch(/параллельны/);
    expect(plan.items).toEqual([]);
  });
});

describe('E03: ряд из противоположного конца', () => {
  it('прямая: модули начинаются от другого конца, остаток — у другого', () => {
    const v = base();
    const a = planKitchen(v, spec(v, 'straight', [W.north]));
    const b = planKitchen(v, spec(v, 'straight', [W.north], { reverse: true }));
    const first = (p: typeof a) => p.segments[0].slots[0].item!;
    expect(Math.abs(first(a).x - first(b).x)).toBeGreaterThan(1000);
    // ширины те же, порядок зеркальный
    expect(a.segments[0].slots.map((s) => s.slot.width)).toEqual(b.segments[0].slots.map((s) => s.slot.width));
  });
  it('Г: обход в обратном порядке — угловой спинкой к другой стене, сторона зеркальная', () => {
    const v = base();
    const a = planKitchen(v, spec(v, 'L', [W.west, W.north]));
    const b = planKitchen(v, spec(v, 'L', [W.west, W.north], { reverse: true }));
    expect(a.cornerItems[0].rotation).not.toBe(b.cornerItems[0].rotation);
    expect(cornerSideOf(cabinetOf(a.cornerItems[0])!)).not.toBe(cornerSideOf(cabinetOf(b.cornerItems[0])!));
    noOverlaps(b.items);
  });
});

describe('E04: препятствие посередине стены', () => {
  const withBox = () => {
    const v = base();
    // короб 400×300 у северной стены, x 1300…1700
    const box = { id: 'b1', name: 'Короб', shape: 'poly', x: 0, y: 0, rotation: 0, width: 0, depth: 0, points: [{ x: 1300, y: 0 }, { x: 1700, y: 0 }, { x: 1700, y: 300 }, { x: 1300, y: 300 }], height: null };
    return { ...v, boxes: { b1: box } } as unknown as Variant;
  };
  it('без решения — вопрос, создать нельзя; ряд не перепрыгивает молча', () => {
    const v = withBox();
    const plan = planKitchen(v, spec(v, 'straight', [W.north]));
    expect(plan.pending).toBe(1);
    expect(plan.ok).toBe(false);
    expect(plan.obstacles[0].name).toBe('Короб');
    expect(plan.items.every((f) => f.x + f.width / 2 <= 1300 + 0.5)).toBe(true);
  });
  it('«остановить» — ряд до короба; «продолжить» — до и после; «промежуток» — до короба пусто', () => {
    const v = withBox();
    const key = 'lower:box:b1';
    const stop = planKitchen(v, spec(v, 'straight', [W.north], { choices: { [key]: 'stop' } }));
    const cont = planKitchen(v, spec(v, 'straight', [W.north], { choices: { [key]: 'continue' } }));
    const gap = planKitchen(v, spec(v, 'straight', [W.north], { choices: { [key]: 'gap' } }));
    for (const p of [stop, cont, gap]) {
      expect(p.ok).toBe(true);
      noOverlaps(p.items);
      for (const f of p.items) expect(area(footprint(f), [{ x: 1300, y: 0 }, { x: 1700, y: 0 }, { x: 1700, y: 300 }, { x: 1300, y: 300 }])).toBeLessThan(1);
    }
    expect(stop.items.every((f) => f.x < 1300)).toBe(true);
    expect(cont.items.some((f) => f.x < 1300) && cont.items.some((f) => f.x > 1700)).toBe(true);
    expect(gap.items.every((f) => f.x > 1700)).toBe(true);
    expect(gap.segments.find((s) => s.kind === 'gap')).toBeTruthy();
  });
  it('окно над столешницей — можно «не мешает»: ряд проходит под ним', () => {
    const v0 = base();
    const north = wallAt(v0, W.north, C);
    const g = getDerived(v0).geom.walls.get(north.wallId)!;
    const len = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y);
    const o = { id: 'w1', kind: 'window', wallId: north.wallId, offset: len / 2, width: 1200, height: 1400, sill: 850, balconyDoor: null };
    const v = { ...v0, openings: { w1: o } } as unknown as Variant;
    const ask = planKitchen(v, spec(v, 'straight', [W.north]));
    expect(ask.obstacles.map((x) => x.name)).toEqual(['Окно']);
    const through = planKitchen(v, spec(v, 'straight', [W.north], { choices: { [ask.obstacles[0].key]: 'through' } }));
    expect(through.ok).toBe(true);
    expect(through.segments).toHaveLength(1);
  });
});

describe('E05: закреплённые ширины', () => {
  it('две закреплённые ширины не меняются, остальные подгоняются, остаток — добор', () => {
    const v = base();
    const s0 = spec(v, 'straight', [W.north]);
    const p0 = planKitchen(v, s0);
    const seg = p0.segments[0];
    const L = seg.t1 - seg.t0;
    const slots = [
      { id: 'a', kind: 'sink' as const, width: 800, locked: true },
      { id: 'b', kind: 'door' as const, width: 600 },
      { id: 'c', kind: 'door' as const, width: 600 },
      { id: 'd', kind: 'drawers' as const, width: 450, locked: true },
      { id: 'e', kind: 'door' as const, width: 600 },
    ];
    const p = planKitchen(v, { ...s0, slots: { [seg.key]: slots } });
    const got = p.segments[0].slots.map((x) => x.slot);
    expect(got.find((x) => x.id === 'a')!.width).toBe(800);
    expect(got.find((x) => x.id === 'd')!.width).toBe(450);
    const sum = got.reduce((s, x) => s + x.width, 0);
    expect(sum).toBeLessThanOrEqual(L + 0.5);
    expect(p.segments[0].rest).toBeCloseTo(L - sum, 3);
    if (p.segments[0].restKind === 'filler') expect(p.segments[0].filler!.width).toBeCloseTo(L - sum, 3);
    noOverlaps(p.items);
  });
  it('закреплённые не помещаются — выпадает незакреплённый, с объяснением', () => {
    const v = base();
    const s0 = spec(v, 'straight', [W.north]);
    const seg = planKitchen(v, s0).segments[0];
    const slots = [
      { id: 'a', kind: 'door' as const, width: 900, locked: true },
      { id: 'b', kind: 'door' as const, width: 900, locked: true },
      { id: 'c', kind: 'door' as const, width: 900, locked: true },
      { id: 'd', kind: 'door' as const, width: 600 },
    ];
    const p = planKitchen(v, { ...s0, slots: { [seg.key]: slots } });
    expect(p.segments[0].slots.map((x) => x.slot.id)).toEqual(['a', 'b', 'c']);
    expect(p.problems.some((x) => x.includes('не поместились'))).toBe(true);
  });
});

describe('E06: верхний и нижний ряд', () => {
  it('верхний над нижним — нет ложной коллизии по плану; верхний шкаф на стене не мешает нижнему ряду', () => {
    const v0 = base();
    const up = furnitureFromCatalog(catalogEntry('kitchenUpper')!, { x: 1500, y: 175 });
    const v = addFurniture(v0, [up]);
    const plan = planKitchen(v, spec(v, 'L', [W.west, W.north], { upper: true }));
    expect(plan.obstacles.filter((o) => o.tier === 'lower')).toEqual([]);
    expect(plan.obstacles.filter((o) => o.tier === 'upper').map((o) => o.name)).toEqual([up.name]);
    const choice = { [plan.obstacles[0].key]: 'continue' as const };
    const p2 = planKitchen(v, spec(v, 'L', [W.west, W.north], { upper: true, choices: choice }));
    expect(p2.ok).toBe(true);
    expect(p2.items.some((f) => f.tier === 'upper')).toBe(true);
    expect(p2.cornerItems.map((f) => f.type).sort()).toEqual(['kitchen-corner', 'kitchenUpperCorner']);
    noOverlaps([...p2.items, up]);
  });
  it('пенал в нижнем ряду — верхний ряд обходит его без вопроса', () => {
    const v = base();
    const s0 = spec(v, 'straight', [W.north], { upper: true });
    const seg = planKitchen(v, s0).segments.find((s) => s.tier === 'lower')!;
    const p = planKitchen(v, { ...s0, slots: { [seg.key]: [{ id: 't', kind: 'tall', width: 600, locked: true }, { id: 'x', kind: 'door', width: 600 }] } });
    expect(p.pending).toBe(0);
    noOverlaps(p.items);
    expect(p.items.some((f) => f.type === 'kitchenTall')).toBe(true);
  });
});

describe('E07: угол не 90°', () => {
  it('87° — угловой не ставится, предупреждение, ряды не налезают друг на друга', () => {
    // северная стена наклонена: угол у (0,0) между западной и северной ≈ 87°
    const a = (3 * Math.PI) / 180;
    const v = room([
      { x: 0, y: 0 },
      { x: 3000 * Math.cos(a), y: 3000 * Math.sin(a) },
      { x: 3000 * Math.cos(a), y: 2500 },
      { x: 0, y: 2500 },
    ]);
    const plan = planKitchen(v, spec(v, 'L', [{ x: 0, y: 1250 }, { x: 1500, y: 80 }]));
    expect(plan.error).toBeUndefined();
    expect(plan.corners[0].right).toBe(false);
    expect(Math.abs(plan.corners[0].angle - 87)).toBeLessThan(0.2);
    expect(plan.cornerItems).toEqual([]);
    expect(plan.problems.some((x) => /87[.,]0°.*не 90°/.test(x))).toBe(true);
    noOverlaps(plan.items);
  });
});

describe('доборы: у высокого — один во всю высоту; участок без модулей пустой; ряд до наличника', () => {
  const doorNorth = (v0: Variant, x0: number, w: number): Variant => {
    const north = wallAt(v0, W.north, C);
    const g = getDerived(v0).geom.walls.get(north.wallId)!;
    const len = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y);
    const cx = x0 + w / 2;
    const offset = g.b.x > g.a.x ? cx - g.a.x : g.a.x - cx;
    const o = { id: 'd1', kind: 'door', wallId: north.wallId, offset: Math.max(0, Math.min(len, offset)), width: w, height: 2000, sill: 0, swing: 'max', hinge: 'start' };
    return { ...v0, openings: { d1: o } } as unknown as Variant;
  };
  it('остаток у холодильника — один добор во всю его высоту, верхнего добора сбоку нет', () => {
    const v = base();
    const seg = planKitchen(v, spec(v, 'straight', [W.north])).segments[0];
    const L = seg.t1 - seg.t0;
    // шкафы + холодильник 600, остаток 50 мм — у холодильника
    const ws = [600, 600, 600, L - 1800 - 600 - 50];
    expect(ws[3]).toBeGreaterThanOrEqual(150);
    const list: { id: string; kind: 'door' | 'fridge'; width: number }[] = [...ws.map((w, i) => ({ id: `s${i}`, kind: 'door' as const, width: w })), { id: 'f', kind: 'fridge', width: 600 }];
    const slots = { 'lower:0:0': list };
    const p = planKitchen(v, spec(v, 'straight', [W.north], { upper: true, slots }));
    const fridge = p.items.find((f) => f.type.startsWith('fridge'))!;
    const fillers = p.items.filter((f) => /filler/.test(f.type));
    expect(fillers.map((f) => f.type)).toEqual(['kitchen-filler']);
    expect(fillers[0].height).toBe(fridge.height);
  });
  it('за дверью, где модуль не помещается, доборов нет; ряд кончается у края наличника', () => {
    const v = doorNorth(base(), 2100, 800); // дверь 2100…2900, за ней 100 мм до стены
    const ask = planKitchen(v, spec(v, 'straight', [W.north], { upper: true }));
    const choices = Object.fromEntries(ask.obstacles.map((o) => [o.key, 'continue' as const]));
    const p = planKitchen(v, spec(v, 'straight', [W.north], { upper: true, choices }));
    expect(p.ok).toBe(true);
    for (const f of p.items) expect(f.x + f.width / 2).toBeLessThanOrEqual(2100 - 70 + 0.5);
  });
});

describe('угловые: диагональный, под мойку, дверь у угла', () => {
  const sq = (P: Point, r: number): Point[] => [
    { x: P.x - r, y: P.y - r },
    { x: P.x + r, y: P.y - r },
    { x: P.x + r, y: P.y + r },
    { x: P.x - r, y: P.y + r },
  ];
  it('диагональный: целый угол корпуса — в углу стен, срез — к комнате', () => {
    const v = base();
    const p = planKitchen(v, spec(v, 'L', [W.west, W.north], { corner: 'diagonal' }));
    expect(p.ok).toBe(true);
    const ci = p.cornerItems.find((f) => f.elevation < 300)!;
    expect(ci.type).toBe('base.corner.diagonal');
    const P = p.corners[0].P;
    expect(area(footprint(ci), sq(P, 40))).toBeGreaterThan(1500); // угол стен закрыт корпусом
    noOverlaps(p.items);
  });
  it('угловой под мойку ставится в угол', () => {
    const v = base();
    const p = planKitchen(v, spec(v, 'L', [W.west, W.north], { corner: 'sink' }));
    expect(p.cornerItems.some((f) => f.type === 'base.corner.sink')).toBe(true);
  });
  it('дверь у угла — угловой не ставится, угол свободен, с пояснением', () => {
    const v0 = base();
    const north = wallAt(v0, W.north, C);
    const g = getDerived(v0).geom.walls.get(north.wallId)!;
    const len = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y);
    const cx = 500; // дверь 100…900 у западного угла
    const offset = g.b.x > g.a.x ? cx - g.a.x : g.a.x - cx;
    const o = { id: 'd1', kind: 'door', wallId: north.wallId, offset: Math.max(0, Math.min(len, offset)), width: 800, height: 2000, sill: 0, swing: 'max', hinge: 'start' };
    const v = { ...v0, openings: { d1: o } } as unknown as Variant;
    const p = planKitchen(v, spec(v, 'L', [W.west, W.north]));
    expect(p.cornerItems.filter((f) => f.elevation < 300)).toHaveLength(0);
    expect(p.problems.some((x) => /у угла дверь/.test(x))).toBe(true);
  });
});

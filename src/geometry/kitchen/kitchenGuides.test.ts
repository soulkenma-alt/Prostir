// ТЗ «Мебель → Кухня» v1.1, этап 5: «Собрать кухню» по направляющим — стены и/или «Граница» (§11.6, §16.8–16.9, B06, B11, B13–B21).
import { describe, expect, it } from 'vitest';
import polygonClipping, { type Polygon } from 'polygon-clipping';
import { buildKitchenInto } from '../../commands/kitchenBuildActions';
import { createVariant } from '../../model/factory';
import { flippedSides, type KitchenBuildSpec, type KitchenWallRef } from '../../model/kitchenLayout';
import { addPolyline } from '../../model/ops';
import { resolveProfile } from '../../model/sizeProfiles';
import type { FurnitureItem, Point, Variant } from '../../model/types';
import { counterContours } from './countertopBuild';
import { getDerived } from '../derived';
import { footprint } from '../furniture/furniture';
import { kitchenChecks } from './kitchenChecks';
import { isGuideBoundary, planKitchen } from './kitchenPlan';
import { underCounter } from './countertopBuild';

const UA = resolveProfile('ukraine');
const wallProps = { thickness: 100, kind: 'partition' as const, alignment: 'left' as const, height: 2700 };
const lineProps = { thickness: 0, kind: 'virtual' as const, alignment: 'center' as const, height: 2700 };
const poly = (v: Variant, pts: Point[], props: typeof wallProps | typeof lineProps) => addPolyline(v, pts.map((point) => ({ point })), false, props);

/** Грань ближайшей к p стены/линии со стороны точки c. */
function guideAt(v: Variant, p: Point, c: Point): KitchenWallRef {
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
  return { wallId: best!.id, side: (c.x - gw.a.x) * n.x + (c.y - gw.a.y) * n.y > 0 ? 'max' : 'min' };
}
const spec = (v: Variant, shape: KitchenBuildSpec['shape'], at: Point[], c: Point, extra: Partial<KitchenBuildSpec> = {}): KitchenBuildSpec => ({
  shape,
  walls: at.map((p) => guideAt(v, p, c)),
  corner: 'L',
  lower: true,
  upper: true,
  choices: {},
  slots: {},
  ...extra,
});

const ring = (a: Point[]) => [...a.map((p) => [p.x, p.y] as [number, number]), [a[0].x, a[0].y] as [number, number]];
const area = (a: Point[], b: Point[]) =>
  polygonClipping.intersection([ring(a)] as Polygon, [ring(b)] as Polygon).reduce((s, pg) => s + pg.reduce((q, r) => q + Math.abs(r.reduce((z, p, i) => (i ? z + r[i - 1][0] * p[1] - p[0] * r[i - 1][1] : 0), 0)) / 2, 0), 0);
function noOverlaps(items: FurnitureItem[]) {
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      if (Math.min(a.elevation + a.height, b.elevation + b.height) - Math.max(a.elevation, b.elevation) <= 1) continue;
      expect(area(footprint(a), footprint(b)), `${a.name} × ${b.name}`).toBeLessThan(5);
    }
}
const inBox = (items: FurnitureItem[], x0: number, y0: number, x1: number, y1: number) => {
  for (const f of items) for (const p of footprint(f)) expect(p.x > x0 - 1 && p.y > y0 - 1 && p.x < x1 + 1 && p.y < y1 + 1, f.name).toBe(true);
};

// §16.8: П по «Границе» без стен — (0,0)→(0,2500)→(3000,2500)→(3000,0); кухня внутри П
const IN = { x: 1500, y: 1200 };
const uBoundary = () => poly(createVariant(), [{ x: 0, y: 0 }, { x: 0, y: 2500 }, { x: 3000, y: 2500 }, { x: 3000, y: 0 }], lineProps);
const U_AT = [{ x: 0, y: 1200 }, { x: 1500, y: 2500 }, { x: 3000, y: 1200 }];

describe('B13/§16.8: П-кухня по трём участкам «Границы» без стен', () => {
  it('нижние и два угловых внутри П, без наложений; навесные не ставятся (NO_WALL_SUPPORT); стен не появилось', () => {
    const v = uBoundary();
    expect(Object.values(v.walls).every(isGuideBoundary)).toBe(true);
    const plan = planKitchen(v, spec(v, 'U', U_AT, IN), UA);
    expect(plan.error).toBeUndefined();
    expect(plan.ok).toBe(true);
    expect(plan.arms.map((a) => a.support)).toEqual(['boundary', 'boundary', 'boundary']);
    expect(plan.cornerItems).toHaveLength(2); // по одному нижнему угловому на угол
    expect(plan.items.length).toBeGreaterThan(4);
    expect(plan.items.every((f) => f.elevation < 1000)).toBe(true); // ни одного навесного
    expect(plan.problems.some((p) => p.includes('KITCHEN_GUIDE_NO_WALL_SUPPORT'))).toBe(true);
    noOverlaps(plan.items);
    inBox(plan.items, 0, 0, 3000, 2500);
    const r = buildKitchenInto(v, spec(v, 'U', U_AT, IN), plan);
    if ('error' in r) throw new Error(r.error);
    expect(Object.keys(r.variant.furniture)).toHaveLength(plan.items.length); // всё из предпросмотра создано
    expect(r.variant.walls).toBe(v.walls); // ни одной новой стены, «Граница» не тронута
    expect(r.variant.nodes).toBe(v.nodes);
    expect(r.layout.guides?.map((g) => g.kind)).toEqual(['boundary', 'boundary', 'boundary']);
    // B20: столешница по фактическим нижним шкафам — один П-контур
    const lower = Object.values(r.variant.furniture).filter(underCounter);
    expect(counterContours(lower, 40).pieces).toHaveLength(1);
  });

  it('B15: «⇄ Сторона» — снаружи П угол смотрит наружу: предпросмотр не строится, план не меняется', () => {
    const v = uBoundary();
    const s = spec(v, 'U', U_AT, IN);
    const flipped = planKitchen(v, flippedSides(s), UA);
    expect(flipped.error).toContain('KITCHEN_GUIDE_INVALID_U');
    expect(flipped.items).toHaveLength(0);
    expect(planKitchen(v, flippedSides(flippedSides(s)), UA).ok).toBe(true);
  });

  it('B11: одинаковые входы — одинаковый план', () => {
    const v = uBoundary();
    const a = planKitchen(v, spec(v, 'U', U_AT, IN), UA).items.map((f) => [f.type, f.width, Math.round(f.x), Math.round(f.y), f.rotation]);
    const b = planKitchen(v, spec(v, 'U', U_AT, IN), UA).items.map((f) => [f.type, f.width, Math.round(f.x), Math.round(f.y), f.rotation]);
    expect(a).toEqual(b);
  });

  it('B19: «Границу» сдвинули или удалили — мебель на месте, KITCHEN_GUIDE_REFERENCE_CHANGED', () => {
    const v = uBoundary();
    const r = buildKitchenInto(v, spec(v, 'U', U_AT, IN), planKitchen(v, spec(v, 'U', U_AT, IN), UA));
    if ('error' in r) throw new Error(r.error);
    const built = r.variant;
    expect(kitchenChecks(built).map((i) => i.code)).not.toContain('KITCHEN_GUIDE_REFERENCE_CHANGED');
    const w = Object.values(built.walls)[1];
    const moved: Variant = { ...built, nodes: { ...built.nodes, [w.endNodeId]: { ...built.nodes[w.endNodeId], x: built.nodes[w.endNodeId].x + 300 } } };
    expect(kitchenChecks(moved).map((i) => i.code)).toContain('KITCHEN_GUIDE_REFERENCE_CHANGED');
    expect(moved.furniture).toBe(built.furniture); // ничего не сдвинулось
    const { [w.id]: _gone, ...walls } = built.walls;
    void _gone;
    expect(kitchenChecks({ ...built, walls }).map((i) => i.code)).toContain('KITCHEN_GUIDE_REFERENCE_CHANGED');
  });

  it('B21: старая кухня без снимка направляющих — без предупреждения', () => {
    const v = uBoundary();
    const r = buildKitchenInto(v, spec(v, 'U', U_AT, IN), planKitchen(v, spec(v, 'U', U_AT, IN), UA));
    if ('error' in r) throw new Error(r.error);
    const k = { ...r.layout, guides: undefined };
    const w = Object.values(r.variant.walls)[1];
    const old: Variant = { ...r.variant, kitchens: { [k.id]: k }, nodes: { ...r.variant.nodes, [w.endNodeId]: { ...r.variant.nodes[w.endNodeId], x: 9999 } } };
    expect(kitchenChecks(old).map((i) => i.code)).not.toContain('KITCHEN_GUIDE_REFERENCE_CHANGED');
  });
});

describe('B14/§16.9: смешанная П', () => {
  it('стена + «Граница» + стена: навесные — только у стен, угловые не двоятся', () => {
    let v = poly(createVariant(), [{ x: 0, y: 1800 }, { x: 0, y: 0 }], wallProps);
    v = poly(v, [{ x: 3000, y: 0 }, { x: 3000, y: 1800 }], wallProps);
    v = poly(v, [{ x: 0, y: 1800 }, { x: 3000, y: 1800 }], lineProps);
    const c = { x: 1500, y: 900 };
    // П открыта к y = 0: стена запад → граница → стена восток
    const s = spec(v, 'U', [{ x: 0, y: 900 }, { x: 1500, y: 1800 }, { x: 3000, y: 900 }], c);
    const plan = planKitchen(v, s, UA);
    expect(plan.error).toBeUndefined();
    expect(plan.arms.map((a) => a.support)).toEqual(['wall', 'boundary', 'wall']);
    expect(plan.cornerItems).toHaveLength(2); // нижние угловые; верхних угловых нет — у «Границы» нет опоры
    expect(plan.cornerItems.every((f) => f.elevation < 1000)).toBe(true);
    const upper = plan.items.filter((f) => f.elevation > 1000);
    expect(upper.length).toBeGreaterThan(0);
    // все навесные — у стен (x у 0 или 3000), ни одного вдоль «Границы»
    for (const f of upper) expect(Math.min(f.x, 3000 - f.x)).toBeLessThan(400);
    expect(plan.problems.some((p) => p.includes('KITCHEN_GUIDE_NO_WALL_SUPPORT'))).toBe(true);
    noOverlaps(plan.items);
  });

  it('«Граница» + стена + «Граница»: согласованная геометрия без наложений', () => {
    let v = poly(createVariant(), [{ x: 0, y: 0 }, { x: 3000, y: 0 }], wallProps);
    v = poly(v, [{ x: 0, y: 1800 }, { x: 0, y: 0 }], lineProps);
    v = poly(v, [{ x: 3000, y: 0 }, { x: 3000, y: 1800 }], lineProps);
    const c = { x: 1500, y: 900 };
    const plan = planKitchen(v, spec(v, 'U', [{ x: 0, y: 900 }, { x: 1500, y: 0 }, { x: 3000, y: 900 }], c), UA);
    expect(plan.error).toBeUndefined();
    expect(plan.arms.map((a) => a.support)).toEqual(['boundary', 'wall', 'boundary']);
    expect(plan.cornerItems.filter((f) => f.elevation < 1000)).toHaveLength(2);
    noOverlaps(plan.items);
    inBox(plan.items, 0, 0, 3000, 1800);
  });
});

describe('B06/B17: недопустимые направляющие', () => {
  it('разрыв между участками — KITCHEN_GUIDE_DISCONNECTED, план не строится', () => {
    let v = poly(createVariant(), [{ x: 0, y: 0 }, { x: 0, y: 2500 }], lineProps);
    v = poly(v, [{ x: 600, y: 3200 }, { x: 3000, y: 3200 }], lineProps);
    v = poly(v, [{ x: 3000, y: 3200 }, { x: 3000, y: 0 }], lineProps);
    const plan = planKitchen(v, spec(v, 'U', [{ x: 0, y: 1200 }, { x: 1800, y: 3200 }, { x: 3000, y: 1200 }], IN), UA);
    expect(plan.error).toContain('KITCHEN_GUIDE_DISCONNECTED');
    expect(plan.items).toHaveLength(0);
  });

  it('поворот не 90° — KITCHEN_GUIDE_INVALID_U', () => {
    const v = poly(createVariant(), [{ x: 0, y: 0 }, { x: 0, y: 2500 }, { x: 3000, y: 3000 }, { x: 3000, y: 0 }], lineProps);
    const plan = planKitchen(v, spec(v, 'U', [{ x: 0, y: 1200 }, { x: 1500, y: 2750 }, { x: 3000, y: 1200 }], IN), UA);
    expect(plan.error).toContain('KITCHEN_GUIDE_INVALID_U');
  });

  it('слишком узкая П: угловые заняли бы один объём — KITCHEN_GUIDE_INVALID_U', () => {
    const v = poly(createVariant(), [{ x: 0, y: 0 }, { x: 0, y: 2500 }, { x: 1400, y: 2500 }, { x: 1400, y: 0 }], lineProps);
    const plan = planKitchen(v, spec(v, 'U', [{ x: 0, y: 1200 }, { x: 700, y: 2500 }, { x: 1400, y: 1200 }], { x: 700, y: 1200 }), UA);
    expect(plan.error).toContain('KITCHEN_GUIDE_INVALID_U');
    expect(plan.items).toHaveLength(0);
  });
});

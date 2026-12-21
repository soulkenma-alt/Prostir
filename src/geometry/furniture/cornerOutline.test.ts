// Г-образный угловой на плане: закрытые фасады не выходят за габарит корпуса (дефект corner_issue.png, 29.11.2026).
// Причина была в отрисовке: контуром корпуса на плане служило дно (`body:bottom`), а оно уже на толщину торцов —
// фасады, правильно доходящие до торца плеча, выглядели выступающими на ~16 мм.
import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { cabinetOf, type CabinetSpec } from '../../model/cabinet';
import { furnitureFromCatalog } from '../../model/items';
import { cabinetParts, cornerBodyOutline, cornerOutline } from './cabinetParts';
import { pointInPolygon } from '../polygon';

const EPS = 0.01;
const bbox = (p: { x: number; y: number }[]) => ({
  x0: Math.min(...p.map((q) => q.x)),
  x1: Math.max(...p.map((q) => q.x)),
  y0: Math.min(...p.map((q) => q.y)),
  y1: Math.max(...p.map((q) => q.y)),
});
/** Точка внутри или на границе многоугольника (проверка со сдвигом внутрь на EPS по обеим осям не годится — берём близость к рёбрам). */
const inside = (q: { x: number; y: number }, poly: { x: number; y: number }[]) => {
  if (pointInPolygon(q, poly)) return true;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy)));
    if (Math.hypot(a.x + t * dx - q.x, a.y + t * dy - q.y) < 0.5) return true;
  }
  return false;
};

const base = furnitureFromCatalog(catalogEntry('kitchen-corner')!, { x: 0, y: 0 });
const cases: [string, number, number, Partial<NonNullable<CabinetSpec['corner']>>][] = [
  ['книжка, левый', 1000, 1000, {}],
  ['книжка, правый', 1000, 1000, { side: 'right' }],
  ['разные плечи и глубины', 1250, 900, { depthBack: 600, depthSide: 520 }],
  ['раздельные двери, правый', 1100, 950, { door: 'separate', side: 'right', depthBack: 580, depthSide: 640 }],
];

describe('Г-образный угловой: фасады в габарите корпуса', () => {
  for (const [name, W, D, patch] of cases)
    it(name, () => {
      const f = { ...base, width: W, depth: D };
      const c0 = cabinetOf(base)!;
      const c: CabinetSpec = { ...c0, corner: { ...c0.corner!, ...patch } };
      const body = cornerBodyOutline(f, c);
      const all = cornerOutline(f, c);
      // корпус на плане — во всю ширину и глубину предмета (торцы и задние стенки включены)
      const bb = bbox(body);
      expect(bb.x1 - bb.x0).toBeCloseTo(W, 6);
      expect(bb.y1 - bb.y0).toBeCloseTo(D, 6);
      const fronts = cabinetParts(f, c).filter((p) => ['door', 'flap', 'drawerFront'].includes(p.role));
      expect(fronts.length).toBeGreaterThan(0);
      for (const p of fronts) {
        // закрытый фасад — внутри номинального Г-контура и не дальше торцов корпуса
        for (const q of p.poly) expect(inside(q, all), `${p.key} (${q.x.toFixed(1)}, ${q.y.toFixed(1)})`).toBe(true);
        const fb = bbox(p.poly);
        expect(fb.x0).toBeGreaterThanOrEqual(bb.x0 - EPS);
        expect(fb.x1).toBeLessThanOrEqual(bb.x1 + EPS);
        expect(fb.y0).toBeGreaterThanOrEqual(bb.y0 - EPS);
        expect(fb.y1).toBeLessThanOrEqual(bb.y1 + EPS);
        // и не налезает на корпус (лежит снаружи его контура, на грани плеча)
        const mid = p.poly.reduce((a, q) => ({ x: a.x + q.x / p.poly.length, y: a.y + q.y / p.poly.length }), { x: 0, y: 0 });
        expect(pointInPolygon(mid, body), p.key).toBe(false);
      }
    });

  it('дно уже корпуса на толщину торцов — поэтому контуром на плане служит cornerBodyOutline', () => {
    const c = cabinetOf(base)!;
    const bottom = cabinetParts(base, c).find((p) => p.key === 'body:bottom')!;
    const bb = bbox(bottom.poly);
    expect(bb.x1).toBeCloseTo(base.width / 2 - c.body, 6);
    expect(bbox(cornerBodyOutline(base, c)).x1).toBeCloseTo(base.width / 2, 6);
  });
});

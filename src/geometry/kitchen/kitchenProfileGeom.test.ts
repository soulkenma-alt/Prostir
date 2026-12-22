// ТЗ «Мебель → Кухня» v1.1, этап 1: отступ нижних от стены (сервисная зона 60 у «Стандарта Украины») в привязке, «К стене»,
// «Собрать кухню» и столешнице по модулям (§2.2, §16.1: шкаф в 60 от стены, фронт на 560, столешница до 600, свес 40).
import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { createProject, createVariant, getActiveVariant } from '../../model/factory';
import { furnitureFromCatalog } from '../../model/items';
import { addPolyline, rectangleCorners } from '../../model/ops';
import { resolveProfile } from '../../model/sizeProfiles';
import type { KitchenBuildSpec, KitchenWallRef } from '../../model/kitchenLayout';
import type { Point, Variant } from '../../model/types';
import { alignSelectionToWall } from '../../commands/actions';
import { commitVariant, loadProject, setSelection, useEditor } from '../../store/editor';
import { counterContours } from './countertopBuild';
import { getDerived } from '../derived';
import { footprint } from '../furniture/furniture';
import { snapItem } from '../../tools/furniturePlace';
import { planKitchen } from './kitchenPlan';

const UA = resolveProfile('ukraine');
const PR = resolveProfile('program');
const props = { thickness: 100, kind: 'partition' as const, alignment: 'left' as const, height: 2700 };
/** Внутренние грани стен комнаты (толщина 100 уходит внутрь: опорная линия — снаружи). */
const F = 100;
const room = (): Variant => addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2500 }).map((point) => ({ point })), true, props);
const minY = (pts: Point[]) => Math.min(...pts.map((p) => p.y));
const maxY = (pts: Point[]) => Math.max(...pts.map((p) => p.y));
const minX = (pts: Point[]) => Math.min(...pts.map((p) => p.x));

function wallAt(v: Variant, p: Point, c: Point): KitchenWallRef {
  const g = getDerived(v).geom;
  let best: { id: string; d: number } | null = null;
  for (const gw of g.walls.values()) {
    const ab = { x: gw.b.x - gw.a.x, y: gw.b.y - gw.a.y };
    const t = Math.max(0, Math.min(1, ((p.x - gw.a.x) * ab.x + (p.y - gw.a.y) * ab.y) / (ab.x * ab.x + ab.y * ab.y)));
    const d = Math.hypot(gw.a.x + ab.x * t - p.x, gw.a.y + ab.y * t - p.y);
    if (!best || d < best.d) best = { id: gw.wall.id, d };
  }
  const gw = g.walls.get(best!.id)!;
  const n = { x: -(gw.b.y - gw.a.y), y: gw.b.x - gw.a.x };
  return { wallId: best!.id, side: (c.x - gw.a.x) * n.x + (c.y - gw.a.y) * n.y > 0 ? 'max' : 'min' };
}
const spec = (v: Variant, shape: KitchenBuildSpec['shape'], walls: Point[]): KitchenBuildSpec => ({
  shape,
  walls: walls.map((p) => wallAt(v, p, { x: 1500, y: 1250 })),
  corner: 'L',
  lower: true,
  upper: true,
  choices: {},
  slots: {},
});

describe('Отступ нижних от стены', () => {
  it('привязка: спинка в 60 от стены, верхний — у стены', () => {
    const v = room();
    const f = { ...furnitureFromCatalog(catalogEntry('kitchen-cabinet')!, { x: 1500, y: 430 }, 0, UA), id: 'a' };
    const s = snapItem(v, f, new Set(['a']), 80);
    expect(s.y - f.depth / 2).toBeCloseTo(F + 60, 3);
    const u = { ...furnitureFromCatalog(catalogEntry('kitchenUpper')!, { x: 1500, y: 280 }, 0, UA), id: 'u' };
    expect(snapItem(v, u, new Set(['u']), 80).y - u.depth / 2).toBeCloseTo(F, 3);
  });

  it('«К стене» ставит с отступом', () => {
    loadProject(createProject());
    const v0 = getActiveVariant(useEditor.getState().project);
    const f = { ...furnitureFromCatalog(catalogEntry('kitchen-cabinet')!, { x: 1500, y: 700 }, 0, UA), id: 'a' };
    commitVariant('x', { ...room(), id: v0.id, name: v0.name, furniture: { a: f } });
    setSelection({ kind: 'furniture', ids: ['a'] });
    alignSelectionToWall();
    const a = getActiveVariant(useEditor.getState().project).furniture.a;
    expect(a.y - a.depth / 2).toBeCloseTo(F + 60, 3);
  });

  it('§16.1: фронт на 560, столешница от стены до 600 (свес 40); программа — 0 + 600 + 20', () => {
    const f = { ...furnitureFromCatalog(catalogEntry('kitchen-cabinet')!, { x: 1500, y: 60 + 250 }, 180, UA), id: 'a' };
    // поворот 180: фасад к −y; ставим зеркально — проверяем в общем виде через footprint
    const g = { ...f, rotation: 0 };
    expect(maxY(footprint(g))).toBeCloseTo(560, 6);
    const b = counterContours([g], 40);
    expect(minY(b.pieces[0].points)).toBeCloseTo(0, 6);
    expect(maxY(b.pieces[0].points)).toBeCloseTo(600, 6);
    const p = { ...furnitureFromCatalog(catalogEntry('kitchen-cabinet')!, { x: 1500, y: 300 }, 0, PR), id: 'p' };
    const bp = counterContours([p], 20);
    expect([minY(bp.pieces[0].points), maxY(bp.pieces[0].points)]).toEqual([0, 620]);
  });

  it('«Собрать кухню» по Украине: ряды и угловой в 60 от стен, верхние у стены; столешница до стены', () => {
    const v = room();
    const plan = planKitchen(v, spec(v, 'L', [{ x: 0, y: 1250 }, { x: 1500, y: 0 }]), UA);
    expect(plan.ok).toBe(true);
    const lower = [...plan.cornerItems, ...plan.items].filter((f) => f.elevation === 0 && f.type !== 'kitchen-filler');
    const upper = [...plan.cornerItems, ...plan.items].filter((f) => f.elevation >= 1400);
    expect(lower.length).toBeGreaterThan(2);
    expect(upper.length).toBeGreaterThan(1);
    for (const f of lower) {
      expect(f.wallGap).toBe(60);
      const fp = footprint(f);
      // ни один нижний не ближе 60 к стенам угла (x = 0, y = 0)
      expect(Math.min(minX(fp), minY(fp))).toBeGreaterThan(F + 59.5);
    }
    // по северной стене (y = 0) задняя грань ровно в 60; у западной (x = 0) — тоже
    expect(lower.some((f) => Math.abs(minY(footprint(f)) - F - 60) < 0.5)).toBe(true);
    expect(lower.some((f) => Math.abs(minX(footprint(f)) - F - 60) < 0.5)).toBe(true);
    for (const f of upper) expect(Math.min(minX(footprint(f)), minY(footprint(f)))).toBeLessThan(F + 0.5);
    const ct = counterContours(lower, 40);
    expect(ct.error).toBeUndefined();
    const pts = ct.pieces.flatMap((p) => p.points);
    expect(Math.min(...pts.map((p) => p.x))).toBeCloseTo(F, 3);
    expect(Math.min(...pts.map((p) => p.y))).toBeCloseTo(F, 3);
  });
});

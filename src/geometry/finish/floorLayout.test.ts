// Раскладка пола (п. 51): элементы закрывают участок без наложений, подрезки и узкие подрезки, смещение рядов, подбор сдвига.
import { describe, expect, it } from 'vitest';
import { layoutPolys, MIN_ROW_SHIFT, type LayoutSpec } from './floorLayout';

const room = (w: number, h: number) => [[[{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }]]];
const area = (r: { x: number; y: number }[]) => Math.abs(r.reduce((s, p, i) => s + p.x * r[(i + 1) % r.length].y - r[(i + 1) % r.length].x * p.y, 0)) / 2;
const spec = (p: Partial<LayoutSpec>): LayoutSpec => ({ L: 300, W: 300, joint: 0, pattern: 'straight', angle: 0, origin: { x: 0, y: 0 }, offset: 'rest', ...p });
const covered = (r: ReturnType<typeof layoutPolys>) => r.elements.reduce((s, e) => s + area(e.poly), 0);

describe('раскладка пола', () => {
  it('прямая плитка 300×300 в комнате 3000×2000: 60 целых, 10 подрезок по 200 мм (не узкие), площадь сходится', () => {
    const r = layoutPolys(room(3000, 2000), spec({}));
    expect(r.full).toBe(60);
    expect(r.cuts).toBe(10);
    expect(r.narrow).toBe(0);
    expect(covered(r)).toBeCloseTo(3000 * 2000, -2);
  });

  it('узкая подрезка: ряд 30 мм у стены — узкий; порог настраивается', () => {
    const r = layoutPolys(room(3000, 2000), spec({ L: 600, W: 600, origin: { x: 0, y: 30 } }));
    expect(r.narrow).toBeGreaterThan(0);
    const r2 = layoutPolys(room(3000, 2000), spec({ L: 600, W: 600, origin: { x: 0, y: 30 }, narrow: 20 }));
    expect(r2.narrow).toBeLessThan(r.narrow);
  });

  it('ёлочка, «плетёнка», «квадрат + половинка», диагональ — без дыр и наложений', () => {
    for (const p of [
      { pattern: 'herringbone' as const, L: 600, W: 100 },
      { pattern: 'modular' as const, modular: 'basket' as const, L: 400, W: 200 },
      { pattern: 'modular' as const, modular: 'squareHalf' as const, L: 400, W: 400 },
      { pattern: 'diagonal' as const, L: 300, W: 300 },
      { pattern: 'offset' as const, L: 1200, W: 200, offset: 0.5 },
    ]) {
      const r = layoutPolys(room(3000, 2000), spec(p));
      expect(covered(r) / (3000 * 2000), p.pattern + (p as { modular?: string }).modular).toBeCloseTo(1, 2);
    }
  });

  it('смещение «остаток ряда — в следующий»: соседние ряды сдвинуты не меньше 300 мм', () => {
    const r = layoutPolys(room(3100, 1000), spec({ pattern: 'offset', L: 1200, W: 200, offset: 'rest' }));
    // начало первого элемента в каждом ряду (x целого элемента, касающегося левой стены) — по рядам
    const rows = new Map<number, number[]>();
    for (const e of r.elements) {
      const y = Math.round(Math.min(...e.poly.map((p) => p.y)));
      const xs = e.poly.map((p) => p.x);
      rows.set(y, [...(rows.get(y) ?? []), Math.min(...xs), Math.max(...xs)]);
    }
    const ends = [...rows.keys()].sort((a, b) => a - b).map((y) => rows.get(y)!.filter((x) => x > 1 && x < 3099).sort((a, b) => a - b)[0]);
    for (let i = 1; i < ends.length; i++) {
      const d = Math.abs(ends[i] - ends[i - 1]) % 1200;
      expect(Math.min(d, 1200 - d)).toBeGreaterThanOrEqual(MIN_ROW_SHIFT - 1);
    }
    expect(r.run).toBeCloseTo(3100, 0);
  });
});

describe('раскладка в проекте: подбор сдвига, единое полотно, плинтус, пороги', () => {
  it('подбор сдвига убирает узкие подрезки; второе помещение по общей сетке', async () => {
    const { loadProject, commitVariant, useEditor } = await import('../../store/editor');
    const { createProject, getActiveVariant } = await import('../../model/factory');
    const { addPolyline, rectangleCorners } = await import('../../model/ops');
    const { addFloorFinish, joinFloorCanvas, optimizeFloorLayout, setFloorLayout, setSkirting } = await import('../../commands/floorActions');
    const { floorLayoutOf, layoutMaster } = await import('./floorLayout');
    const { skirtingOf } = await import('./skirting');
    const { getDerived } = await import('../derived');
    loadProject(createProject());
    const v0 = getActiveVariant(useEditor.getState().project);
    const props = { thickness: 100, kind: 'partition' as const, alignment: 'right' as const, height: 2700 };
    let v = addPolyline(v0, rectangleCorners({ x: 0, y: 0 }, { x: 3030, y: 2030 }).map((point) => ({ point })), true, props);
    v = addPolyline(v, rectangleCorners({ x: 3130, y: 0 }, { x: 6130, y: 2030 }).map((point) => ({ point })), true, props);
    commitVariant('комнаты', v);
    const rooms = getDerived(getActiveVariant(useEditor.getState().project)).rooms;
    expect(rooms.length).toBe(2);
    const [a, b] = rooms.map((r) => addFloorFinish({ kind: 'room', labelId: r.labelId! }, 'tile')!);
    const P = () => useEditor.getState().project;
    const V = () => getActiveVariant(P());
    // плитка 600×600: ряд 30 мм у стены — узкие подрезки
    setFloorLayout(a, { pattern: 'straight', angle: 0, origin: { x: 0, y: 0 } });
    const mat = V().finishes.floors[a].materialId!;
    expect(floorLayoutOf(V(), P(), a)).toBeTruthy();
    const before = floorLayoutOf(V(), P(), a)!.result.narrow;
    optimizeFloorLayout(a);
    const after = floorLayoutOf(V(), P(), a)!.result.narrow;
    expect(after).toBeLessThanOrEqual(before);
    if (before > 0) expect(after).toBeLessThan(before);
    joinFloorCanvas(b, a);
    expect(layoutMaster(V(), V().finishes.floors[b]).id).toBe(a);
    expect(floorLayoutOf(V(), P(), b)!.spec.origin).toEqual(floorLayoutOf(V(), P(), a)!.spec.origin);
    expect(V().finishes.floors[b].materialId).toBe(mat);
    // плинтус — по контуру комнаты
    setSkirting(a, { materialId: 'std-skirting' });
    const sk = skirtingOf(V(), P(), V().finishes.floors[a])!;
    expect(sk.perimeter).toBeGreaterThan(9000);
    expect(sk.pieces).toBeGreaterThan(3);
    setSkirting(a, { off: true });
    expect(skirtingOf(V(), P(), V().finishes.floors[a])).toBeNull();
  });
});

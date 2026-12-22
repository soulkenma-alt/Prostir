// ТЗ «Умная кухня», дополнение к этапу 3: глухой угол — обе ориентации. Сборка сама разворачивает глухой угол зеркально,
// если так помещается больше (шкаф 600, свои шкафы); закреплённая пользователем ориентация не меняется.
import { describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../../model/factory';
import { addPolyline, rectangleCorners } from '../../model/ops';
import type { KitchenBuildSpec, KitchenSlot, KitchenWallRef } from '../../model/kitchenLayout';
import type { Point, Variant } from '../../model/types';
import { getDerived } from '../derived';
import { planKitchen } from './kitchenPlan';
import { kitchenChecks } from './kitchenChecks';
import { cabinetOf, withCornerSide, cornerSideOf } from '../../model/cabinet';
import { DEFAULT_NEEDS, kitchenRooms, roomId, smartCandidates } from './kitchenSmart';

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

// комната в свету 2000 × 1600: плечо 1 — верхняя стена 2000, плечо 2 — правая 1600
const v = addPolyline(getActiveVariant(createProject()), rectangleCorners({ x: 0, y: 0 }, { x: 2200, y: 1800 }).map((point) => ({ point })), true, {
  thickness: 100,
  kind: 'partition',
  alignment: 'left',
  height: 2700,
});
const C = { x: 1100, y: 900 };
const walls = [wallAt(v, { x: 1100, y: 0 }, C), wallAt(v, { x: 2200, y: 900 }, C)];
const base: KitchenBuildSpec = { shape: 'L', walls, corner: 'blind', lower: true, upper: false, choices: {}, slots: {} };
const lowerFill = (spec: KitchenBuildSpec) => planKitchen(v, spec).segments.filter((s) => s.tier === 'lower' && s.kind === 'fill');
const lost = (spec: KitchenBuildSpec) => planKitchen(v, spec).segments.reduce((n, s) => n + s.dropped.reduce((w, d) => w + d.width, 0), 0);

/** Закреплённые места: на верхней стене 600 + 600, на правой 600 (по ключам участков исходной ориентации). */
function slots(): Record<string, KitchenSlot[]> {
  const segs = lowerFill({ ...base, cornerFlip: { 0: false } });
  const top = segs.find((s) => s.arm === 0)!;
  const right = segs.find((s) => s.arm === 1)!;
  const sl = (key: string, w: number, k: number): KitchenSlot => ({ id: `${key}:m${k}`, kind: 'door', width: w, locked: true });
  return { [top.key]: [sl(top.key, 600, 0), sl(top.key, 600, 1)], [right.key]: [sl(right.key, 600, 0)] };
}

describe('глухой угол: обе ориентации', () => {
  it('исходная ориентация не вмещает второй шкаф 600 — сборка сама разворачивает угол', () => {
    const spec = { ...base, slots: slots() };
    // глухая часть вдоль верхней стены: на ней остаётся 1000 — второй 600 выпадает
    expect(lost({ ...spec, cornerFlip: { 0: false } })).toBe(600);
    // вдоль правой: на верхней 1400, на правой 600 — всё помещается
    expect(lost({ ...spec, cornerFlip: { 0: true } })).toBe(0);
    const auto = planKitchen(v, spec);
    expect(auto.cornerFlips[0]).toBe(true);
    expect(auto.segments.every((s) => !s.dropped.length)).toBe(true);
    expect(auto.cornerNotes.join(' ')).toMatch(/развёрнут зеркально/);
    // глухая часть — у угла: угловой стоит спинкой к правой стене
    const corner = auto.cornerItems[0];
    expect(corner.x).toBeGreaterThan(1500);
  });
  it('ориентация задана (закреплена) — не меняется; сообщение говорит, что не поместилось', () => {
    const p = planKitchen(v, { ...base, slots: slots(), cornerFlip: { 0: false }, cornerLock: { 0: true } });
    expect(p.cornerFlips[0]).toBe(false);
    expect(p.problems.some((t) => /не поместились/.test(t))).toBe(true);
  });
  it('обе ориентации одинаковы — остаётся исходная, без пояснений', () => {
    const p = planKitchen(v, base);
    expect(p.cornerFlips[0]).toBe(false);
    expect(p.cornerNotes).toEqual([]);
  });
  it('сборщик с вопросами перебирает Г-образный и глухой угол в обеих ориентациях', () => {
    const room = kitchenRooms(v)[0];
    const all = smartCandidates(v, { ...DEFAULT_NEEDS, roomLabel: roomId(room), shape: 'L', upper: false }, []);
    const blind = all.filter((c) => c.spec.corner === 'blind');
    expect(all.some((c) => c.spec.corner === 'L')).toBe(true);
    expect(new Set(blind.map((c) => `${c.spec.walls[0].wallId}|${!!c.spec.cornerFlip?.[0]}`)).size).toBeGreaterThanOrEqual(2);
    for (const c of blind) expect(c.pros.some((t) => /Глухой угол: глухая часть вдоль стены/.test(t))).toBe(true);
  });
  it('⚠ глухая часть открыта в комнату: после сборки нет; развернули вручную — есть, с подсказкой', () => {
    const plan = planKitchen(v, { ...base, slots: slots() });
    const furniture = Object.fromEntries(plan.items.map((f) => [f.id, f]));
    const built = { ...v, furniture };
    expect(kitchenChecks(built).filter((i) => i.code === 'BLIND_CORNER_EXPOSED')).toEqual([]);
    const corner = plan.cornerItems[0];
    const c = cabinetOf(corner)!;
    const flipped = { ...corner, cabinet: withCornerSide(c, cornerSideOf(c) === 'left' ? 'right' : 'left') };
    const issues = kitchenChecks({ ...built, furniture: { ...furniture, [corner.id]: flipped } }).filter((i) => i.code === 'BLIND_CORNER_EXPOSED');
    expect(issues).toHaveLength(1);
    expect(issues[0].text).toMatch(/переключите «Глухая часть»/);
  });
});

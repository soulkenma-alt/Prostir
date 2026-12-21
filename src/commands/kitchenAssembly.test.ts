import { footprint } from '../geometry/furniture/furniture';
import { pointInPolygon } from '../geometry/polygon';
// Сборка кухни мастером после разбора 21.12.2026: сторона из нескольких стен на одной прямой, стены прежней кухни пропали,
// кухня в своей зоне и ряд вдоль её границы, задняя декоративная панель, остров-стол со свесом, полуостров без верхних над проходом.
import { describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners } from '../model/ops';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { applyVariant, openKitchenWizard, proposeVariants, setNeeds } from './kitchenWizardActions';
import { kitchenRooms, roomSides, shapeCandidates } from '../geometry/kitchen/kitchenSmart';
import { cabinetOf, frameOf } from '../model/cabinet';
import { cabinetParts } from '../geometry/furniture/cabinetParts';
import { furniturePieces } from '../geometry/furniture/furnitureShape';
import { getWarnings, passageRule } from '../geometry/derived';
import type { Variant } from '../model/types';

const v = () => getActiveVariant(useEditor.getState().project);
const WALL = { thickness: 100, kind: 'partition' as const, alignment: 'left' as const, height: 2700 };
function room(w: number, h: number) {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: w, y: h }).map((point) => ({ point })), true, WALL));
}
const critical = () => getWarnings(v(), passageRule(useEditor.getState().project.settings)).filter((w) => w.level === 'critical');
function propose(patch: object) {
  openKitchenWizard(null);
  setNeeds(patch as never);
  proposeVariants();
  return useEditor.getState().kitchenWizard!.results!;
}

describe('стороны комнаты', () => {
  it('сторона из двух стен на одной прямой — одно плечо, Г-кухня по ней строится', () => {
    loadProject(createProject());
    // верхняя сторона — две стены (0..1500 и 1500..4000), как перегородка, дорисованная к стене
    let w: Variant = v();
    w = addPolyline(w, [{ point: { x: 0, y: 0 } }, { point: { x: 1500, y: 0 } }], false, WALL);
    w = addPolyline(w, [{ point: { x: 1500, y: 0 } }, { point: { x: 4000, y: 0 } }, { point: { x: 4000, y: 3000 } }, { point: { x: 0, y: 3000 } }, { point: { x: 0, y: 0 } }], false, WALL);
    commitVariant('k', w);
    const r = kitchenRooms(v())[0];
    const sides = roomSides(v(), r);
    const top = sides.find((s) => Math.round(s.length) === 3800 && Math.abs(s.a.y - s.b.y) < 1 && s.a.y < 1500)!;
    if (!top) throw new Error(sides.map((s) => `${Math.round(s.length)} ${s.walls.length} ${JSON.stringify(s.a)}`).join(' | '));
    expect(top.walls).toHaveLength(2);
    expect(shapeCandidates(v(), r, ['L']).length).toBeGreaterThan(0);
    const res = propose({ shapes: ['L'] });
    expect(res.some((c) => c.status === 'ok' && c.title.includes('3800'))).toBe(true);
  });

  it('стены прежней кухни пропали — мастер выбирает стены заново и говорит об этом', () => {
    room(4000, 3000);
    const res = propose({ shapes: ['L'] });
    applyVariant(0);
    const k = Object.values(v().kitchens ?? {})[0];
    // подменить сохранённые стены несуществующей
    const spec = { ...k.spec, wizard: { ...(k.spec.wizard as object), sides: ['нет-такой:min', 'и-этой:min'] } };
    useEditor.setState({ project: { ...useEditor.getState().project, variants: useEditor.getState().project.variants.map((x) => (x.id === v().id ? { ...x, kitchens: { [k.id]: { ...k, spec } } } : x)) } });
    expect(res.length).toBeGreaterThan(0);
    openKitchenWizard(k.id);
    const n = useEditor.getState().kitchenWizard!.needs;
    expect(n.sidesLost).toBe(2);
    expect(n.sides).toBeUndefined();
    proposeVariants();
    expect(useEditor.getState().kitchenWizard!.results!.length).toBeGreaterThan(0);
  });
});

describe('зона и граница', () => {
  for (const zone of [true, false])
    it(`${zone ? 'граница зоны' : '«Граница»'}: кухня в своей части, ряд вдоль границы с задней панелью`, () => {
      room(6000, 4500);
      commitVariant('b', addPolyline(v(), [{ point: { x: 3500, y: 0 } }, { point: { x: 3500, y: 4500 } }], false, { thickness: 0, kind: 'virtual', alignment: 'center', height: 2700, ...(zone ? { zone: true } : {}) } as never));
      const res = propose({ shapes: ['L'] });
      const i = res.findIndex((c) => c.plan.arms.some((a) => a.support !== 'wall'));
      expect(i).toBeGreaterThanOrEqual(0);
      applyVariant(i);
      const all = Object.values(v().furniture);
      // ничего не заходит за границу
      expect(all.filter((f) => furniturePieces(f).some((p) => p.some((q) => q.x > 3502)))).toEqual([]);
      const atLine = all.filter((f) => f.elevation < 300 && cabinetOf(f) && Math.max(...furniturePieces(f).flat().map((q) => q.x)) > 3480);
      expect(atLine.length).toBeGreaterThan(0);
      expect(atLine.filter((f) => !cabinetOf(f)!.corner && !cabinetOf(f)!.shape).every((f) => (cabinetOf(f)!.backPanel ?? 0) > 0)).toBe(true);
    });
});

describe('задняя панель', () => {
  it('в цвет фасада, в пределах глубины: корпус мельче на её толщину', () => {
    room(6000, 4500);
    propose({ shapes: ['straight'], extras: ['island'] });
    const res = useEditor.getState().kitchenWizard!.results!;
    applyVariant(res.findIndex((c) => c.title.endsWith('· остров')));
    const isl = Object.values(v().furniture).filter((f) => f.type === 'base.island');
    expect(isl.length).toBeGreaterThan(0);
    for (const f of isl) {
      const c = cabinetOf(f)!;
      expect(c.backPanel).toBe(18);
      const panel = cabinetParts(f, c).find((p) => p.key === 'body:backPanel')!;
      expect(panel.z0).toBe(0);
      expect(frameOf(f, c).yBack).toBe(-f.depth / 2 + 18);
      const ys = panel.poly.map((p) => p.y);
      expect(Math.min(...ys)).toBeCloseTo(-f.depth / 2);
    }
  });
});

describe('остров-стол и полуостров', () => {
  it('остров-стол: шкафы 600, столешница со свесом 300 над стульями, стулья не врезаются, без критичных замечаний', () => {
    room(6000, 4500);
    const res = propose({ shapes: ['straight'], extras: ['islandTable'] });
    const i = res.findIndex((c) => c.title.endsWith('остров-стол'));
    expect(i).toBeGreaterThanOrEqual(0);
    applyVariant(i);
    const all = Object.values(v().furniture);
    const isl = all.filter((f) => f.type === 'base.island');
    const chairs = all.filter((f) => f.type === 'chair.halfBar');
    expect(isl.every((f) => f.depth === 600 && f.counterOver?.back === 300)).toBe(true);
    expect(chairs.length).toBeGreaterThanOrEqual(2);
    const ct = Object.values(v().countertops).find((c) => c.source?.items.includes(isl[0].id))!;
    const ys = ct.points.map((p) => p.y);
    // 600 шкаф + 300 свес + передний свес
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThanOrEqual(900);
    // стул под свесом: передний край сиденья под столешницей
    for (const ch of chairs) expect(furniturePieces(ch).flat().some((q) => q.y >= Math.min(...ys) - 1 && q.y <= Math.max(...ys) + 1)).toBe(true);
    expect(critical()).toEqual([]);
  });

  it('полуостров: над проходом к стойке верхних нет, столешница без ступенек', () => {
    room(6000, 4500);
    const res = propose({ shapes: ['straight'], extras: ['peninsula'] });
    const i = res.findIndex((c) => c.title.endsWith('полуостров'));
    expect(i).toBeGreaterThanOrEqual(0);
    applyVariant(i);
    const all = Object.values(v().furniture);
    const pen = all.filter((f) => f.type === 'base.peninsula');
    expect(pen.length).toBeGreaterThan(0);
    const penX = Math.max(...pen.flatMap((f) => furniturePieces(f).flat().map((q) => q.x)));
    const ups = all.filter((f) => f.elevation >= 1000 && !/hood/i.test(f.type));
    // стойка у начала ряда, проход — между ней и стеной: над стойкой и проходом верхних нет
    expect(ups.length).toBeGreaterThan(0);
    expect(ups.every((f) => f.x - f.width / 2 >= penX - 1)).toBe(true);
    const ct = Object.values(v().countertops).find((c) => c.source?.items.includes(pen[0].id))!;
    expect(ct.points.length).toBeLessThanOrEqual(6);
    expect(critical()).toEqual([]);
  });
});

describe('висящая «Граница»', () => {
  it('упирается в стену: две отдельные стороны, вдоль каждой можно поставить ряд (шкафы со своей стороны), поперёк ряд её не пересекает', () => {
    room(4000, 3000);
    // граница от нижней стены внутрь на 1000 мм (отделяет место у двери)
    commitVariant('b', addPolyline(v(), [{ point: { x: 2900, y: 3000 } }, { point: { x: 2900, y: 1900 } }], false, { thickness: 0, kind: 'virtual', alignment: 'center', height: 2700 } as never));
    const r = kitchenRooms(v())[0];
    const lens = roomSides(v(), r).map((s) => Math.round(s.length));
    expect(lens).toContain(2800);
    expect(lens).toContain(1000);
    expect(lens).not.toContain(2000);
    // ряд вдоль самой «Границы» (её сторона отмечена вручную — короче обычного порога): шкафы спиной к ней, с той стороны, что отмечена
    const sides = roomSides(v(), r).filter((s) => s.walls.every((w) => v().walls[w.wallId]?.kind === 'virtual'));
    const keys = new Set(sides.map((s) => `${s.walls[0].wallId}:${s.walls[0].side}`));
    expect(keys.size).toBe(2);
    const snap = useEditor.getState().project;
    const sideOf: number[] = [];
    for (const s of sides) {
      loadProject(snap);
      const res0 = propose({ sides: [`${s.walls[0].wallId}:${s.walls[0].side}`] });
      expect(res0.length).toBeGreaterThan(0);
      applyVariant(0);
      const xs = Object.values(v().furniture).filter((f) => f.elevation < 300).map((f) => Math.sign(f.x - 2900));
      expect(xs.length).toBeGreaterThan(0);
      expect(new Set(xs).size).toBe(1);
      sideOf.push(xs[0]);
    }
    // две стороны границы — шкафы по разные стороны от неё
    expect(sideOf[0]).toBe(-sideOf[1]);
    loadProject(snap);
    const res = propose({ shapes: ['L'] });
    const i = res.findIndex((c) => c.plan.arms.some((a) => Math.abs(a.length - 2800) < 2));
    expect(i).toBeGreaterThanOrEqual(0);
    applyVariant(i);
    // ничего не пересекает линию границы
    const cross = Object.values(v().furniture).filter((f) => furniturePieces(f).some((p) => p.some((q) => q.x > 2901 && q.y > 1900) && p.some((q) => q.x < 2899 && q.y > 1900)));
    expect(cross).toEqual([]);
  });
});

describe('варочная не на краю ряда', () => {
  it('в подходящих вариантах сбоку от варочной не меньше 300 мм с обеих сторон (или угловой); правила кухни не нарушены', () => {
    for (const [w, h] of [
      [4000, 3000],
      [3200, 2600],
      [2600, 2400],
    ]) {
      room(w, h);
      const res = propose({});
      expect(res.length).toBeGreaterThan(0);
      for (const c of res) {
        const H = c.plan.segments.flatMap((s) => s.slots.filter((p) => p.slot.role === 'В').map((p) => ({ s, p })))[0];
        if (!H || c.status !== 'ok') continue;
        // за краем участка вплотную нижний шкаф (угловой) — столешница продолжается
        const arm = c.plan.arms[H.s.arm];
        const lows = [...c.plan.items, ...c.plan.cornerItems].filter((f) => f.elevation < 300 && f.height < 1200);
        const at = (q: number) => lows.some((f) => pointInPolygon({ x: arm.S.x + arm.u.x * q + arm.out.x * 300, y: arm.S.y + arm.u.y * q + arm.out.y * 300 }, footprint(f)));
        const left = H.p.t0 - H.s.t0 + (at(H.s.t0 - 40) ? 400 : 0);
        const right = H.s.t1 - H.p.t1 + (at(H.s.t1 + 40) ? 400 : 0);
        expect(Math.min(left, right), `${w}×${h} ${c.title}`).toBeGreaterThanOrEqual(300);
        expect(c.cons.join(' '), `${w}×${h} ${c.title}`).not.toMatch(/Нарушено правило/);
      }
    }
  });
});

describe('высокие в разных концах', () => {
  it('холодильник в одном конце ряда, пенал с духовкой — в другом: такой вариант есть среди предложенных', () => {
    room(4000, 3000);
    openKitchenWizard(null);
    setNeeds({ ovenPlace: 'tall', shapes: ['L'] } as never);
    proposeVariants();
    const res = useEditor.getState().kitchenWizard!.results!;
    const split = res.filter((c) => {
      const F = c.plan.items.find((f) => f.height > 1500 && /fridge|surround/i.test(f.type + f.name));
      const O = c.plan.items.find((f) => f.height > 1500 && f !== F && !/fridge|холодил/i.test(f.type + f.name));
      return F && O && Math.hypot(F.x - O.x, F.y - O.y) > 1500;
    });
    expect(split.length).toBeGreaterThan(0);
    expect(split.some((c) => c.status !== 'problem')).toBe(true);
  });
});

describe('тесная Г-кухня (по проекту пользователя 21.12.2026)', () => {
  it('варочная у углового на коротком плече, мойка и высокие — на длинном: есть вариант без нарушенных правил', () => {
    room(2300, 3100);
    openKitchenWizard(null);
    setNeeds({ shapes: ['L'], ovenPlace: 'tall', microwave: 'buy', microwavePlace: 'tall', dishwasher: 'no', fridgeSurround: true, corners: ['L', 'blind'], corner: 'auto', cornerUse: 'plain' } as never);
    proposeVariants();
    const res = useEditor.getState().kitchenWizard!.results!;
    expect(res.some((c) => c.status !== 'problem' && !c.cons.some((t) => t.startsWith('Нарушено правило')))).toBe(true);
  });
});

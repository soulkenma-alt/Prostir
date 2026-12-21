// ТЗ «Умная кухня», этап 2 — сборщик с опросом: разные формы среди вариантов, купленные шкафы используются без изменений
// (сценарий А), запланированная посудомойка — зарезервированное место, а не купленный прибор (сценарий Б), одна отмена.
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, defaultOpening, getActiveVariant } from '../model/factory';
import { addOpening } from '../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { furnitureSig } from '../model/ownership';
import type { Variant } from '../model/types';
import { commitVariant, loadProject, undo, useEditor } from '../store/editor';
import { getWarnings, passageRule } from '../geometry/derived';
import { kitchenRooms, roomSides, sideKey } from '../geometry/kitchen/kitchenSmart';
import { addBoughtItems, applyVariant, openKitchenWizard, proposeVariants, setNeeds } from './kitchenWizardActions';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const wiz = () => useEditor.getState().kitchenWizard!;

function wallAlong(vv: Variant, horizontal: boolean, at: number) {
  return Object.values(vv.walls).find((w) => {
    const a = vv.nodes[w.startNodeId];
    const b = vv.nodes[w.endNodeId];
    return horizontal ? a.y === at && b.y === at : a.x === at && b.x === at;
  })!;
}

beforeEach(() => {
  loadProject(createProject());
  // комната 3600×2800: окно на верхней стене, дверь на левой
  let r = addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })), true, props);
  r = addOpening(r, { ...defaultOpening('window'), wallId: wallAlong(r, true, 0).id, offset: 1800 }).variant;
  r = addOpening(r, { ...defaultOpening('door'), wallId: wallAlong(r, false, 0).id, offset: 2200 }).variant;
  commitVariant('Комната', r);
  openKitchenWizard(null);
});

describe('сборщик кухни', () => {
  it('предлагает разные формы (среди них прямая) и объясняет плюсы и минусы', () => {
    proposeVariants();
    const res = wiz().results!;
    expect(res.length).toBeGreaterThanOrEqual(2);
    expect(new Set(res.map((c) => c.spec.shape)).size).toBeGreaterThanOrEqual(2);
    expect(res.some((c) => c.spec.shape === 'straight')).toBe(true);
    for (const c of res) expect(c.pros.length + c.cons.length).toBeGreaterThan(0);
  });

  it('сценарий А: купленные 600 и 450 стоят в каждом варианте без изменений; применение — одна отмена', () => {
    addBoughtItems('kitchen-cabinet', 600, 1, 'assembled');
    addBoughtItems('kitchen-cabinet', 450, 1, 'packed');
    const own = Object.values(v().unplaced ?? {});
    expect(own.length).toBe(2);
    const sig = Object.fromEntries(own.map((f) => [f.id, furnitureSig(f)]));
    proposeVariants();
    // каждый купленный — в расстановке или с причиной, почему не поместился; лучший вариант использует оба
    for (const c of wiz().results!) expect([...c.ownUsed, ...c.ownMissed.map((m) => m.id)].sort()).toEqual(own.map((f) => f.id).sort());
    expect(wiz().results![0].ownUsed.length).toBe(2);
    applyVariant(0);
    for (const f of own) {
      const placed = v().furniture[f.id];
      expect(placed).toBeTruthy();
      expect(placed.bought).toBe(true);
      expect(furnitureSig(placed)).toBe(sig[f.id]);
    }
    expect(v().unplaced).toBeUndefined();
    undo();
    expect(Object.keys(v().furniture).length).toBe(0);
    expect(Object.keys(v().unplaced ?? {}).length).toBe(2);
  });

  it('сценарий А: шкаф, которому нет места, остаётся в «Моей мебели» с причиной', () => {
    addBoughtItems('kitchen-cabinet', 600, 12, 'packed');
    proposeVariants();
    const c = wiz().results![0];
    expect(c.ownMissed.length).toBeGreaterThan(0);
    expect(c.ownMissed[0].reason).toMatch(/мм/);
    applyVariant(0);
    expect(Object.keys(v().unplaced ?? {}).length).toBe(c.ownMissed.length);
  });

  it('сценарий Б: посудомойка «куплю потом» — место рядом с мойкой зарезервировано, прибор не отмечен купленным', () => {
    setNeeds({ dishwasher: 'buy' });
    proposeVariants();
    const c = wiz().results![0];
    const dish = c.plan.items.find((f) => /^dishwasher/.test(f.type));
    expect(dish).toBeTruthy();
    expect(dish!.bought).toBeFalsy();
    expect(c.toBuy.some((t) => /посудомо/i.test(t.name))).toBe(true);
  });

  it('микроволновка в пенале добавляет пенал, на столешнице — рабочую поверхность', () => {
    setNeeds({ microwave: 'buy', microwavePlace: 'tall' });
    proposeVariants();
    expect(wiz().results!.some((c) => c.plan.items.some((f) => f.type === 'kitchenTallOven'))).toBe(true);
    expect(wiz().results![0].pros.some((p) => /Микроволновка/.test(p))).toBe(true);
  });

  it('отмеченные стены: варианты только по ним, полностью занятые — выше', () => {
    const sides = roomSides(v(), kitchenRooms(v())[0]);
    const top = sides.find((sd) => Math.abs(sd.a.y - sd.b.y) < 1 && sd.a.y < 1400)!;
    const right = sides.find((sd) => Math.abs(sd.a.x - sd.b.x) < 1 && sd.a.x > 1800)!;
    const bottom = sides.find((sd) => Math.abs(sd.a.y - sd.b.y) < 1 && sd.a.y > 1400)!;
    // одна стена — только прямая по ней
    setNeeds({ sides: [sideKey(top)] });
    proposeVariants();
    let res = wiz().results!;
    expect(res.length).toBeGreaterThan(0);
    for (const c of res) {
      expect(c.spec.shape).toBe('straight');
      expect(c.spec.walls.map((w) => w.wallId)).toEqual(top.walls.map((w) => w.wallId));
    }
    // две соседние (без окна и двери) — Г по ним первой, остальные — только по ним
    setNeeds({ sides: [sideKey(bottom), sideKey(right)] });
    proposeVariants();
    res = wiz().results!;
    expect(res[0].spec.shape).toBe('L');
    expect(res[0].pros).toContain('Занимает все выбранные вами стены');
    const ok = new Set([...bottom.walls, ...right.walls].map((w) => w.wallId));
    for (const c of res) for (const w of c.spec.walls) expect(ok.has(w.wallId)).toBe(true);
  });
});

describe('проход к двери в «Собрать кухню»', () => {
  it('ряд вдоль стены не заходит в полосу и зону открывания двери на соседней стене', () => {
    proposeVariants();
    applyVariant(0);
    const ws = getWarnings(v(), passageRule(useEditor.getState().project.settings), useEditor.getState().project.materials);
    expect(ws.filter((x) => x.kind === 'doorway' || x.kind === 'door')).toEqual([]);
  });
});

describe('доборы в «Собрать кухню»', () => {
  it('остаток ряда — не больше 50 мм: ширины шкафов подбираются; у двери добора нет', () => {
    let atDoor = 0;
    for (const [W, H] of [
      [3170, 2830],
      [3333, 2470],
      [2880, 3640],
      [4120, 2655],
    ]) {
      loadProject(createProject());
      const g = getActiveVariant(useEditor.getState().project);
      let r = addPolyline(g, rectangleCorners({ x: 0, y: 0 }, { x: W, y: H }).map((point) => ({ point })), true, props);
      const top = Object.values(r.walls).find((w) => r.nodes[w.startNodeId].y === 0 && r.nodes[w.endNodeId].y === 0)!;
      r = addOpening(r, { ...defaultOpening('door'), wallId: top.id, offset: W - 600 }).variant;
      commitVariant('Комната', r);
      openKitchenWizard(null);
      proposeVariants();
      const res = useEditor.getState().kitchenWizard!.results!;
      expect(res.length, `${W}×${H}`).toBeGreaterThan(0);
      for (const c of res)
        for (const s of c.plan.segments) {
          if (/:(o|way|swing):/.test(s.endKey ?? '') && s.slots.length) atDoor++;
          if (s.restKind !== 'filler') continue;
          const last = s.slots[s.slots.length - 1]?.item;
          const atTall = !!last && last.height > 1500;
          // у высокого добор может быть шире (место пенала не подбирается), иначе — узкий
          // подбирать нечем (только техника и мойка) — широкий добор допустим, но вариант помечен минусом
          const fixed = s.slots.every((q) => /^(dishwasher|sink|fridge|appliance|hob|own)$/.test(q.slot.kind));
          if (!atTall && !fixed) expect(s.rest, `${W}×${H} ${c.title} ${s.key}`).toBeLessThan(50);
          if (!atTall && fixed && s.rest >= 50) expect(c.cons.some((x) => /Широкий добор/.test(x)), `${c.title} ${s.key}`).toBe(true);
          // у двери — никогда
          expect(/:(o|way|swing):/.test(s.endKey ?? '') && !((s.slots[s.slots.length - 1]?.item?.height ?? 0) > 1500), `${c.title} ${s.key}`).toBe(false);
        }
    }
    // ряд, упёршийся в дверь, в этих комнатах есть (проверка не пустая)
    expect(atDoor).toBeGreaterThan(0);
  });
});

// Расширенная библиотека мебели: комплекты и группы, привязка к окну, пассивный декор, новые шкафы,
// сохранение/открытие параметрической мебели, отмена правки параметров, совместимость старых проектов.
import { beforeEach, describe, expect, it } from 'vitest';
import { CATALOG, catalogEntry } from '../model/catalog';
import { createProject, defaultOpening, getActiveVariant } from '../model/factory';
import { addFurniture, addOpening, duplicateFurniture, furnitureFromCatalog, groupMembers, setGroup, updateOpening } from '../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { expandKit } from '../model/kits';
import { cabinetOf, defaultCabinet } from '../model/cabinet';
import { applyPreset, presetsFor } from '../model/cabinetPresets';
import type { FurnitureItem, Variant } from '../model/types';
import { checkPlan } from '../geometry/furniture/clearance';
import { computeWallGeometry } from '../geometry/walls/joints';
import { cabinetParts } from '../geometry/furniture/cabinetParts';
import { slopeTop } from '../geometry/furniture/cabinetExtras';
import { isPassive, paramGeom, paramOf, withValue } from '../geometry/families';
import { nearestWindow, syncWindowLinked, windowPose } from '../geometry/walls/windowLink';
import { itemObstacles } from '../tools/furniturePlace';
import { parseProjectText, serializeProject } from '../io/projectFile';
import { commitVariant, loadProject, redo, undo, useEditor } from '../store/editor';
import { setWindowLink } from './actions';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const item = (type: string, x = 2000, y = 1500): FurnitureItem => furnitureFromCatalog(catalogEntry(type)!, { x, y });

/** Комната 4000×3000; окно 1200 на верхней стене (y = 0), центр x = 2000. */
function roomWithWindow(): { v: Variant; win: string } {
  const pts = rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 });
  let v = addPolyline(getActiveVariant(createProject()), pts.map((point) => ({ point })), true, bearing);
  const w = Object.values(v.walls).find((x) => v.nodes[x.startNodeId].y === 0 && v.nodes[x.endNodeId].y === 0)!;
  const a = v.nodes[w.startNodeId];
  const r = addOpening(v, { ...defaultOpening('window'), wallId: w.id, offset: Math.abs(2000 - a.x), width: 1200 });
  v = r.variant;
  return { v, win: r.id };
}

describe('комплекты и постоянные группы', () => {
  it('«Прихожая-комплект» ставит 5 предметов одной группой, спинками к задней грани комплекта', () => {
    const g = { ...item('hall.set', 1000, 300), rotation: 0 };
    const items = expandKit(g)!;
    expect(items.map((x) => x.type)).toEqual(['hallWardrobe', 'shoeCabinet', 'mirror', 'hanger', 'bench']);
    expect(new Set(items.map((x) => x.groupId)).size).toBe(1);
    for (const f of items) {
      expect(f.y - f.depth / 2).toBeCloseTo(g.y - g.depth / 2, 6);
      expect(f.x - f.width / 2).toBeGreaterThanOrEqual(g.x - g.width / 2 - 0.5);
      expect(f.x + f.width / 2).toBeLessThanOrEqual(g.x + g.width / 2 + 0.5);
    }
    // повёрнут на 90° — части повёрнуты вместе
    const r = expandKit({ ...g, rotation: 90 })!;
    expect(r.every((x) => x.rotation === 90)).toBe(true);
    expect(r.every((x) => Math.abs(x.x - (g.x + g.depth / 2 - x.depth / 2)) < 1e-6)).toBe(true);
  });

  it('клик выбирает всю группу (groupMembers), копия комплекта — новая группа, разгруппировать', () => {
    const items = expandKit(item('hall.set', 1000, 300))!;
    let v = addFurniture(getActiveVariant(createProject()), items);
    expect(groupMembers(v, items[0].id).sort()).toEqual(items.map((x) => x.id).sort());
    const copy = duplicateFurniture(v, items.map((x) => x.id), { x: 0, y: 1000 });
    const g0 = items[0].groupId;
    const g1 = copy.variant.furniture[copy.ids[0]].groupId;
    expect(g1).toBeTruthy();
    expect(g1).not.toBe(g0);
    // скопированный в одиночку — без группы
    const one = duplicateFurniture(v, [items[0].id], { x: 0, y: 1000 });
    expect(one.variant.furniture[one.ids[0]].groupId).toBeUndefined();
    v = setGroup(v, items.map((x) => x.id), false);
    expect(groupMembers(v, items[0].id)).toEqual([items[0].id]);
  });
});

describe('привязка к окну', () => {
  it('стол-подоконник: по центру окна у внутренней грани, ширина = проём + 2 захода, высота = подоконник', () => {
    const { v, win } = roomWithWindow();
    const f = item('table.sill', 2100, 400);
    expect(nearestWindow(v, f)).toBe(win);
    const pose = windowPose(v, f, win, true)!;
    expect(pose.x).toBeCloseTo(2000, 3);
    expect(pose.y).toBeCloseTo(f.depth / 2, 3);
    expect(pose.rotation).toBeCloseTo(0, 3);
    expect(pose.width).toBe(1200); // заход за откосы по умолчанию 0
    expect(pose.height).toBe(v.openings[win].sill);
  });

  it('шторы: ширина — проём + заходы, до потолка; едут за окном; переставили вручную — привязка снимается', () => {
    const { v, win } = roomWithWindow();
    const c = item('curtain', 2000, 200);
    const placed = { ...c, ...windowPose(v, c, win, true), opening: { openingId: win } };
    expect(placed.width).toBe(1200 + 2 * 150);
    expect(placed.height).toBe(2700 - 10);
    const v1 = addFurniture(v, [placed]);
    // окно сдвинули на 500 — шторы за ним
    const moved = updateOpening(v1, win, { offset: v1.openings[win].offset + 500 });
    const v2 = syncWindowLinked(v1, moved);
    expect(Math.abs(v2.furniture[c.id].x - placed.x)).toBeCloseTo(500, 3);
    // шторы передвинули вручную — привязка снята, стоят где поставили
    const dragged = { ...v2, furniture: { ...v2.furniture, [c.id]: { ...v2.furniture[c.id], x: 100 } } };
    const v3 = syncWindowLinked(v2, dragged);
    expect(v3.furniture[c.id].opening).toBeUndefined();
    expect(v3.furniture[c.id].x).toBe(100);
    // окно удалили — привязка снята
    const { [win]: _w, ...openings } = v2.openings;
    void _w;
    expect(syncWindowLinked(v2, { ...v2, openings }).furniture[c.id].opening).toBeUndefined();
  });
});

describe('пассивный декор: ковёр и шторы не мешают', () => {
  it('ковёр под диваном — не пересечение и не препятствие', () => {
    const { v } = roomWithWindow();
    const sofa = item('sofa', 2000, 1500);
    const rug = item('rug', 2000, 1500);
    expect(isPassive(rug)).toBe(true);
    expect(isPassive(sofa)).toBe(false);
    const v1 = addFurniture(v, [sofa, rug]);
    const ws = checkPlan(v1, computeWallGeometry(v1), { comfort: 700, min: 600 });
    expect(ws.filter((w) => w.kind === 'overlap')).toEqual([]);
    expect(itemObstacles(v1, sofa, new Set([sofa.id])).length).toBe(itemObstacles(addFurniture(v, [sofa]), sofa, new Set([sofa.id])).length);
  });
});

describe('шкафы: новые типы и пресеты', () => {
  it('встроенный — без боковин, верха и задней стенки; гардеробная система — открытая, без задней', () => {
    const b = defaultCabinet(item('wardrobe.builtIn'));
    expect(b.panels?.left?.off && b.panels?.right?.off && b.panels?.top?.off).toBe(true);
    expect(b.backKind).toBe('none');
    expect(b.sections.every((s) => s.opening === 'sliding')).toBe(true);
    const w = defaultCabinet(item('wardrobe.walkIn'));
    expect(w.backKind).toBe('none');
    expect(w.sections.every((s) => s.front === 'open')).toBe(true);
    expect(w.sections.some((s) => s.rod) && w.sections.some((s) => (s.baskets?.length ?? 0) > 0)).toBe(true);
  });

  it('угловой шкаф — Г-образный на цоколе; угловая обувница — скошенный угол', () => {
    const c = defaultCabinet(item('wardrobe.corner'));
    expect(c.corner?.kind).toBe('L');
    expect(c.base.kind).toBe('plinth');
    expect(defaultCabinet(item('hall.cornerShoe')).shape?.kind).toBe('diagonal');
  });

  it('скос: все детали ниже линии скоса, у низкой стороны нет деталей выше low', () => {
    const f = item('wardrobe.slope');
    const c = cabinetOf(f)!;
    expect(c.slope).toBeTruthy();
    const parts = cabinetParts(f, c);
    for (const p of parts) {
      const xs = p.poly.map((q) => q.x);
      const top = Math.max(slopeTop(f, c, Math.min(...xs)), slopeTop(f, c, Math.max(...xs)));
      expect(p.z1, p.key).toBeLessThanOrEqual(top + 0.5);
    }
    expect(parts.some((p) => p.key === 'body:slope')).toBe(true);
  });

  it('купе с зеркалом — пресет ставит зеркальный материал фасадов; пеленальный комод — бортик сверху; подсветка', () => {
    const f = item('wardrobeSliding');
    const p = presetsFor(f.type).find((x) => x.id === 's3m')!;
    const r = applyPreset(f, cabinetOf(f), p);
    expect(r.cabinet!.facadeMaterial).toBe('mirror');
    expect(r.cabinet!.sections).toHaveLength(3);
    const ch = item('kids.changing');
    const parts = cabinetParts(ch, cabinetOf(ch)!);
    expect(parts.some((x) => x.key === 'topper:back')).toBe(true);
    expect(Math.max(...parts.filter((x) => !x.key.startsWith('topper')).map((x) => x.z1))).toBeLessThanOrEqual(ch.height - 100 + 0.5);
    const lit = cabinetParts(f, { ...cabinetOf(f)!, light: { kind: 'shelves' } });
    expect(lit.filter((x) => x.key.startsWith('light:')).length).toBeGreaterThan(2);
  });

  it('у всех видимых шкафов каталога строятся детали в габарите по высоте', () => {
    for (const e of CATALOG.filter((x) => !x.hidden)) {
      const f = furnitureFromCatalog(e, { x: 0, y: 0 });
      const c = cabinetOf(f);
      if (!c) continue;
      const parts = cabinetParts(f, c);
      // модуль под посудомойку 600 без хранения — только фасад на двери машины с ручкой (п. 40: корпуса нет)
      expect(parts.length, e.type).toBeGreaterThan(e.type === 'base.dishwasher' ? 1 : 2);
      for (const p of parts) expect(p.z1, `${e.type}:${p.key}`).toBeLessThanOrEqual(f.height + 0.5);
    }
  });
});

describe('сохранение, отмена, старые проекты', () => {
  beforeEach(() => loadProject(createProject()));

  it('параметры, группа и привязка к окну сохраняются в файле и читаются обратно', () => {
    const { v, win } = roomWithWindow();
    const sofa = { ...item('sofa'), param: withValue(paramOf(item('sofa'))!, 'seats', 4) };
    const c = { ...item('curtain'), opening: { openingId: win } };
    const kit = expandKit(item('hall.set', 1000, 2600))!;
    const p0 = createProject();
    const p = { ...p0, variants: p0.variants.map((x) => (x.id === p0.activeVariantId ? addFurniture(v, [sofa, c, ...kit]) : x)) };
    const back = getActiveVariant(parseProjectText(serializeProject(p)));
    expect(back.furniture[sofa.id].param).toEqual(sofa.param);
    expect(back.furniture[c.id].opening).toEqual({ openingId: win });
    expect(back.furniture[kit[0].id].groupId).toBe(kit[0].groupId);
  });

  it('правка параметра отменяется и повторяется', () => {
    const sofa = item('sofa');
    commitVariant('Диван', addFurniture(getActiveVariant(useEditor.getState().project), [sofa]));
    const cur = () => getActiveVariant(useEditor.getState().project).furniture[sofa.id];
    commitVariant('Мест', { ...getActiveVariant(useEditor.getState().project), furniture: { ...getActiveVariant(useEditor.getState().project).furniture, [sofa.id]: { ...cur(), param: withValue(paramOf(cur())!, 'seats', 4) } } });
    expect(paramOf(cur())!.v.seats).toBe(4);
    undo();
    expect(cur().param).toBeUndefined();
    redo();
    expect(paramOf(cur())!.v.seats).toBe(4);
  });

  it('старые предметы (bed160, sofa240, wardrobeSliding, crib) открываются и рисуются', () => {
    for (const t of ['bed160', 'bed90', 'sofa240', 'sofaSmall', 'table160', 'shower80', 'bath150', 'crib', 'wardrobe2', 'wardrobeSliding']) {
      const f = item(t);
      const ok = paramGeom(f) || cabinetOf(f) || t === 'crib';
      expect(ok, t).toBeTruthy();
    }
  });

  it('«Привязать к окну» из панели — одна команда с отменой', () => {
    const { v } = roomWithWindow();
    const t = item('table.sill', 1500, 900);
    commitVariant('Комната', addFurniture({ ...v, id: getActiveVariant(useEditor.getState().project).id }, [t]));
    setWindowLink(t.id, true);
    const cur = () => getActiveVariant(useEditor.getState().project).furniture[t.id];
    expect(cur().opening).toBeTruthy();
    expect(cur().x).toBeCloseTo(2000, 3);
    undo();
    expect(cur().opening).toBeUndefined();
  });
});

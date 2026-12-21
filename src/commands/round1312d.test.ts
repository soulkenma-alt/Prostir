// 13.12.2026, часть 3 замечаний: гардеробные системы комплектом (Г, П, две стороны), задняя стенка ДСП, проход в гардеробной,
// откосы окон (отделка, смета) и розетка в откосе.
import { beforeEach, describe, expect, it } from 'vitest';
import { catalogEntry } from '../model/catalog';
import { createProject, defaultOpening, getActiveVariant } from '../model/factory';
import { addFurniture, addOpening, furnitureFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { expandKit } from '../model/kits';
import { cabinetOf } from '../model/cabinet';
import { cabinetParts } from '../geometry/furniture/cabinetParts';
import { getWarnings } from '../geometry/derived';
import { allRevealPieces } from '../geometry/walls/openingTrim';
import { buildEstimate } from '../geometry/finish/estimate';
import { pointPos } from '../model/eng';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import type { FurnitureItem } from '../model/types';
import { revealSocket } from './revealActions';

const props: WallProps = { thickness: 300, kind: 'bearing', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const at = (type: string, x: number, y: number, rot = 0) => furnitureFromCatalog(catalogEntry(type)!, { x, y }, rot);
const rule = { comfort: 800, min: 600 };

beforeEach(() => {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2400 }).map((point) => ({ point })), true, props));
});

describe('гардеробные системы комплектом', () => {
  it('П-образная — три стороны спинками к трём стенам, группа', () => {
    const g = { ...at('walkIn.U', 1200, 900), width: 2400, depth: 1800 };
    const items = expandKit(g)!;
    expect(items).toHaveLength(3);
    expect(new Set(items.map((f) => f.groupId)).size).toBe(1);
    expect(items.map((f) => f.rotation).sort()).toEqual([0, 270, 90].sort());
    // задняя сторона — между боковыми
    expect(items.find((f) => f.rotation === 0)!.width).toBe(1400);
  });
  it('две стороны — лицом друг к другу, проход 800 мм', () => {
    const items = expandKit({ ...at('walkIn.parallel', 1000, 900), width: 2000, depth: 1800 })!;
    expect(items.map((f) => f.rotation).sort()).toEqual([0, 180]);
    const [a, b] = items;
    expect(Math.abs(a.y - b.y) - (a.depth + b.depth) / 2).toBe(800);
  });
  it('Г-образная — угол со стеллажом и две стороны', () => {
    const items = expandKit({ ...at('walkIn.L', 1000, 900), width: 2000, depth: 1800 })!;
    expect(items).toHaveLength(3);
    expect(items.every((f) => f.type === 'wardrobe.walkIn')).toBe(true);
  });
});

describe('проход в гардеробной', () => {
  const pair = (gap: number, drawers = false): FurnitureItem[] => {
    const a = { ...at('wardrobe.walkIn', 1500, 400), width: 1600, depth: 500 };
    const b0 = { ...at('wardrobe.walkIn', 1500, 400 + 500 + gap, 180), width: 1600, depth: 500 };
    const b = drawers ? { ...b0, cabinet: { ...cabinetOf(b0)!, sections: cabinetOf(b0)!.sections.map((s) => ({ ...s, front: 'drawers' as const })) } } : b0;
    return [a, b];
  };
  const aisle = (items: FurnitureItem[]) => getWarnings(addFurniture(v(), items), rule).filter((w) => w.key.startsWith('aisle-'));
  it('500 — критично, 700 — замечание, 850 — ок; с ящиками 850 — замечание', () => {
    expect(aisle(pair(500))[0]?.level).toBe('critical');
    expect(aisle(pair(700))[0]?.level).toBe('note');
    expect(aisle(pair(850))).toHaveLength(0);
    expect(aisle(pair(850, true))[0]?.level).toBe('note');
    expect(aisle(pair(700))).toHaveLength(1);
  });
});

describe('задняя стенка ДСП', () => {
  it('ДСП как корпус — толщина и цвет корпуса', () => {
    const f = at('wardrobe', 1000, 500);
    const c = { ...cabinetOf(f)!, backKind: 'overlay' as const, back: 16, backBoard: true, bodyColor: '#123456' };
    const back = cabinetParts(f, c).find((p) => p.key === 'body:back')!;
    expect(back.color).toBe('#123456');
  });
});

describe('откосы', () => {
  const win = (trim: object) => {
    const top = Object.values(v().walls).find((w) => v().nodes[w.startNodeId].y === 0 && v().nodes[w.endNodeId].y === 0)!;
    const r = addOpening(v(), { ...defaultOpening('window'), wallId: top.id, offset: 1500, trim });
    commitVariant('Окно', r.variant);
    return r.id;
  };
  it('ПВХ — три откоса, площадь в смете и уголок', () => {
    win({ reveal: 'pvc', revealDepth: 200 });
    const rv = allRevealPieces(v());
    expect(rv).toHaveLength(3);
    const e = buildEstimate(v(), useEditor.getState().project);
    const row = e.rows.find((r) => r.name.startsWith('Откосы'))!;
    const o = Object.values(v().openings)[0];
    const expected = (200 * o.height * 2 + 200 * o.width) / 1e6;
    expect(row.qty).toBeCloseTo(expected, 1);
    expect(e.rows.some((r) => r.name === 'Уголок ПВХ для откосов')).toBe(true);
  });
  it('без отделки — откосов нет', () => {
    win({});
    expect(allRevealPieces(v())).toHaveLength(0);
  });
  it('розетка в откосе — на торце проёма, внутри толщины стены, подоконник + 150', () => {
    const id = win({ revealDepth: 200 });
    const p = revealSocket(v(), id, 'start')!;
    const o = v().openings[id];
    expect(p.height).toBe(o.sill + 150);
    const pos = pointPos(v(), p);
    expect(pos.x).toBeCloseTo(1500 - o.width / 2, 3);
    // верхняя стена — тело 0…300, грань комнаты y = 300: точка в толще стены на половине глубины откоса
    expect(pos.y).toBeCloseTo(200, 3);
  });
});

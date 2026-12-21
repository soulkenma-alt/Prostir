// 13.12.2026, вторая часть замечаний: прибор в столешнице над шкафами, спинкой к стене под курсором, комплект у стены,
// обувница откидными секциями, ручки высоких шкафов на удобной высоте, проходы для пар предметов.
import { beforeEach, describe, expect, it } from 'vitest';
import { catalogEntry } from '../model/catalog';
import { cabinetOf } from '../model/cabinet';
import { createProject, getActiveVariant } from '../model/factory';
import { addFurniture, furnitureFromCatalog, manualFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { turnsBackToWall } from '../model/backToWall';
import { shoeFlaps } from '../model/cabinetPresets';
import { keepOverCabinets } from '../geometry/kitchen/counterSeat';
import { openingZones } from '../geometry/furniture/cabinetZones';
import { HANDLE_REACH, cabinetParts } from '../geometry/furniture/cabinetParts';
import { getWarnings } from '../geometry/derived';
import { groupFrame, placeItem } from '../tools/furniturePlace';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import type { FurnitureItem } from '../model/types';
import { countertopForItems } from './countertopActions';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const at = (type: string, x: number, y: number, rot = 0) => furnitureFromCatalog(catalogEntry(type)!, { x, y }, rot);
const opts = { snap: true, limits: true, backTurn: true, tol: 60, alignTol: 30, release: 90 };

beforeEach(() => {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })), true, props));
});

describe('прибор в столешнице', () => {
  it('варочная, выступающая вперёд за фасад шкафа, сдвигается назад', () => {
    const cab = { ...manualFromCatalog(catalogEntry('kitchen-base')!, { x: 500, y: 400 }, 0) };
    const hob: FurnitureItem = { ...at('hobInduction', 500, 400 + 300 - 260 + 80), elevation: cab.height };
    const vv = addFurniture(v(), [cab, hob]);
    const front = 400 + cab.depth / 2;
    const k = keepOverCabinets(vv, hob);
    expect(k.y + k.depth / 2).toBeLessThanOrEqual(front + 0.5);
  });
});

describe('прибор в столешнице у угла', () => {
  it('мойка над шкафом у угла — как шкаф (спинкой к стене за шкафом), не к боковой стене; не нависает над фасадом', () => {
    const b1 = manualFromCatalog(catalogEntry('kitchen-base')!, { x: 400, y: 400 }, 0);
    const b2 = manualFromCatalog(catalogEntry('kitchen-base')!, { x: 1000, y: 400 }, 0);
    commitVariant('Шкафы', addFurniture(v(), [b1, b2]));
    countertopForItems([b1.id, b2.id]);
    const sink = { ...at('plumbing.sink', 400, 560, 0), width: 500, depth: 500 };
    const r = placeItem(v(), sink, new Set(), opts);
    expect(Math.round(r.item.rotation) % 360).toBe(0);
    expect(r.item.y + r.item.depth / 2).toBeLessThanOrEqual(400 + b1.depth / 2 + 0.5);
  });
});

describe('спинкой к стене', () => {
  it('вся мебель со спинкой — да; столы, стулья, пуф, ковёр — нет', () => {
    for (const t of ['sofa', 'armchair', 'bed160', 'tvStand', 'nightstand', 'shelving', 'desk', 'washer', 'wardrobe']) expect(turnsBackToWall(at(t, 0, 0)), t).toBe(true);
    for (const t of ['table', 'tableRound', 'chair', 'pouf', 'coffeeTable']) expect(turnsBackToWall(at(t, 0, 0)), t).toBe(false);
  });

  it('в углу — к стене, у которой курсор (центр), а не к ближней грани предмета', () => {
    // угол (100, 100); тумба 400×400 — курсор у левой стены (x = 250), но предмет повёрнут к верхней
    const f = { ...at('nightstand', 250, 420, 0) };
    const r = placeItem(v(), f, new Set(), opts);
    // спинкой к левой стене: rotation 270 (фасад → +x)
    expect(Math.round(r.item.rotation)).toBe(270);
  });
});

describe('комплект прихожей', () => {
  it('габарит группы как один предмет, со спинкой', () => {
    const a = { ...at('hallWardrobe', 1000, 1000), groupId: 'g' };
    const b = { ...at('shoeCabinet', 1000 + a.width / 2 + 400, 1000 - a.depth / 2 + 150), groupId: 'g' };
    const vv = addFurniture(v(), [a, b]);
    const fr = groupFrame(vv, [a.id, b.id], a.id)!;
    expect(fr.back).toBe(true);
    expect(fr.item.width).toBeCloseTo(a.width + b.width);
  });
});

describe('обувница и ручки', () => {
  it('откидные секции обувницы — зона наклона ~0,47 высоты секции, а не во всю высоту', () => {
    const f0 = { ...at('shoeCabinet', 0, 0), height: 1250 };
    const c = { ...cabinetOf(f0)!, sections: [shoeFlaps(3)] };
    const f = { ...f0, cabinet: c };
    const zs = openingZones(f, c);
    expect(zs.length).toBe(3);
    const ys = zs[0].polys[0].map((p) => p.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(220);
  });

  it('ручка высокого шкафа — на удобной высоте', () => {
    const f = at('wardrobe', 0, 0);
    const hs = cabinetParts(f, cabinetOf(f)!).filter((p) => p.role === 'handle');
    expect(hs.length).toBeGreaterThan(0);
    for (const h of hs) expect(Math.abs((h.z0 + h.z1) / 2 + f.elevation - HANDLE_REACH)).toBeLessThan(1);
  });
});

describe('проходы для пар', () => {
  it('диван — журнальный столик 400 мм: не критично; 200 мм — критично', () => {
    const sofa = at('sofa', 1800, 100 + 450, 0);
    const front = sofa.y + sofa.depth / 2;
    const t = (gap: number) => ({ ...at('coffeeTable', 1800, front + gap + 300, 0), id: 'ct' });
    const crit = (gap: number) => {
      commitVariant('Мебель', addFurniture({ ...v(), furniture: {} }, [sofa, t(gap)]));
      return getWarnings(v(), { comfort: 800, min: 600 }).filter((w) => w.furnitureIds?.includes(sofa.id) && w.kind === 'passage' && w.level === 'critical');
    };
    expect(crit(400)).toEqual([]);
    expect(crit(200).length).toBe(1);
  });
});

import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { cabinetOf, newDrawer, section } from '../../model/cabinet';
import { createVariant } from '../../model/factory';
import { addFurniture, furnitureFromCatalog } from '../../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import type { FurnitureItem, Variant } from '../../model/types';
import { checkPlan } from './clearance';
import { openingZones } from './cabinetZones';
import { computeWallGeometry } from '../walls/joints';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const room = (): Variant => addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, bearing);
const put = (type: string, x: number, y: number, rot = 0, extra: Partial<FurnitureItem> = {}) => ({ ...furnitureFromCatalog(catalogEntry(type)!, { x, y }, rot), ...extra });
const warnings = (v: Variant) => checkPlan(v, computeWallGeometry(v), { comfort: 700, min: 700 });

describe('реальные зоны открывания', () => {
  it('слепой угол в Г-кухне: перпендикулярный ряд перед глухой частью — без предупреждений', () => {
    // ряд вдоль верхней стены: слепой угол 1200 в левом углу (глухая часть 640 — глубже бокового ряда), дальше модуль 600
    const blind = put('kitchen-corner-blind', 600, 300, 0, { width: 1200 });
    blind.cabinet = { ...cabinetOf(blind)!, sections: [section({ front: 'blind', width: 640 }), section({ doors: 1, opening: 'right' })] };
    const next = put('kitchen-cabinet', 1500, 300);
    // ряд вдоль левой стены перед глухой частью (фасадом вправо), с доборной планкой 100 мм у угла:
    // без неё дверь бокового модуля задевает ручку двери слепого угла — это реальный конфликт, проверка его ловит
    const side1 = put('kitchen-cabinet', 300, 1000, 270);
    const side2 = put('kitchen-cabinet', 300, 1600, 270);
    const v = addFurniture(room(), [blind, next, side1, side2]);
    const w = warnings(v).filter((x) => x.furnitureIds.includes(blind.id) && (x.kind === 'zone' || x.kind === 'passage'));
    expect(w.map((x) => x.message)).toEqual([]);
    // а если глухая часть уже бокового ряда — дверь реально упирается
    const narrow = { ...blind, cabinet: { ...blind.cabinet, sections: [section({ front: 'blind', width: 450 }), section({ doors: 1, opening: 'right' })] } };
    expect(warnings(addFurniture(room(), [narrow, next, side1, side2])).some((x) => x.kind === 'zone' && x.furnitureIds[0] === blind.id)).toBe(true);
    // без доборной планки — дверь бокового модуля задевает ручку слепого угла
    const tight = put('kitchen-cabinet', 300, 900, 270);
    expect(warnings(addFurniture(room(), [blind, next, tight])).some((x) => x.kind === 'zone' && x.message.includes('ручка'))).toBe(true);
    // у глухой панели нет зоны, у двери — есть
    const z = openingZones(blind);
    expect(z.length).toBe(1);
    expect(z[0].kind).toBe('door');
  });

  it('зона двери — сектор шириной двери, а не весь модуль; ручка у стены — предупреждение', () => {
    // модуль в углу, петли со стороны левой стены: открытая дверь прижимает ручку к стене
    const m = put('kitchen-cabinet', 300, 300);
    m.cabinet = { ...cabinetOf(m)!, sections: [section({ doors: 1, opening: 'left' })] };
    const zones = openingZones(m);
    const xs = zones[0].polys[0].map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(620); // ширина двери + толщина фасада
    const w = warnings(addFurniture(room(), [m]));
    expect(w.some((x) => x.kind === 'zone' && x.message.includes('стена'))).toBe(true);
    // петли справа (от стены) — открывается свободно
    const ok = { ...m, cabinet: { ...m.cabinet!, sections: [section({ doors: 1, opening: 'right' })] } };
    expect(warnings(addFurniture(room(), [ok])).some((x) => x.kind === 'zone')).toBe(false);
  });

  it('ящики: зона выдвижения на глубину короба, мешает остров перед кухней', () => {
    const d = put('kitchen-drawers', 1500, 300);
    d.cabinet = { ...cabinetOf(d)!, sections: [section({ front: 'drawers', drawerMode: 'manual', drawers: [newDrawer(200), newDrawer(250), newDrawer(350)] })] };
    const z = openingZones(d);
    expect(z.filter((x) => x.kind === 'drawer').length).toBe(3);
    const island = put('table', 1500, 1650); // остров в 650 мм от фасада, ящик выдвигается на ~530 + ручка
    const tooClose = put('chest', 1500, 1000); // комод в 175 мм от фасада
    expect(warnings(addFurniture(room(), [d, island])).some((x) => x.kind === 'zone' && x.furnitureIds[0] === d.id)).toBe(false);
    expect(warnings(addFurniture(room(), [d, tooClose])).some((x) => x.kind === 'zone' && x.furnitureIds[0] === d.id)).toBe(true);
  });

  it('верхние шкафы не мешают дверям нижних (разная высота)', () => {
    const low = put('kitchen-cabinet', 1500, 300);
    const up = put('kitchenUpper', 1500, 175);
    const w = warnings(addFurniture(room(), [low, up]));
    expect(w.some((x) => x.kind === 'zone')).toBe(false);
  });
});

describe('проход: 80 / 60 см', () => {
  const rule = { comfort: 800, min: 600 };
  const passage = (gap: number) => {
    // комод у верхней стены и стол напротив с зазором gap
    const chest = put('chest', 2000, 225);
    const table = put('table', 2000, 450 + gap + 400);
    const v = addFurniture(room(), [chest, table]);
    return checkPlan(v, computeWallGeometry(v), rule).filter((w) => w.key.startsWith('pass-') && w.furnitureIds[0] === chest.id);
  };
  it('от 80 см — без замечаний, 60–79 — мягкое, меньше 60 — тесно', () => {
    expect(passage(850)).toEqual([]);
    const soft = passage(700);
    expect(soft.length).toBe(1);
    expect(soft[0].level).toBe('note');
    const tight = passage(500);
    expect(tight.length).toBe(1);
    expect(tight[0].level).toBe('critical');
    expect(tight[0].message).toContain('тесный');
  });
});

describe('открытый фасад в проходе и рост', () => {
  const rule = { comfort: 800, min: 600, head: 1810, tallest: 1800 };
  // модуль у верхней стены (фасад на y = 600 или 350 у верхнего), стол напротив: верхний край стола на y = top
  const open = (items: FurnitureItem[], top: number) => {
    const table = put('table', 2000, top + 400);
    const v = addFurniture(room(), [...items, table]);
    return checkPlan(v, computeWallGeometry(v), rule).filter((w) => w.key.startsWith('open-'));
  };
  it('дверца нижнего модуля сужает проход меньше минимума — критично, подсвечена только дверца', () => {
    const low = put('kitchen-cabinet', 2000, 300);
    const w = open([low], 600 + 900);
    expect(w.length).toBe(1);
    expect(w[0].level).toBe('critical');
    expect(w[0].polygon).toBeDefined();
    expect(w[0].message).toContain('перекрывает проход');
    expect(open([low], 600 + 1300)).toEqual([]);
  });
  it('верхний шкаф: ниже головы — критично, выше в пределах 300 мм — замечание, ещё выше — ничего', () => {
    const up = (elevation: number) => put('kitchenUpper', 2000, 175, 0, { elevation });
    expect(open([up(1400)], 350 + 700)[0]?.level).toBe('critical');
    const high = open([up(1910)], 350 + 700);
    expect(high[0]?.level).toBe('note');
    expect(high[0]?.message).toContain('головой');
    expect(open([up(2200)], 350 + 700)).toEqual([]);
  });
  it('предмет напротив, задевший край полосы прохода (до 100 мм), проход не перекрывает; ближе к середине — перекрывает', () => {
    const low = put('kitchen-cabinet', 2000, 300);
    const half = low.width / 2;
    // стол напротив заходит в полосу перед модулем справа на over мм
    const side = (over: number) => {
      const t0 = put('table', 0, 0);
      const t = { ...t0, x: 2000 + half - over + t0.width / 2, y: 600 + 900 + t0.depth / 2 };
      const v = addFurniture(room(), [low, t]);
      return checkPlan(v, computeWallGeometry(v), rule).filter((w) => w.key.startsWith('open-'));
    };
    expect(side(60)).toEqual([]);
    expect(side(250).length).toBe(1);
  });
});

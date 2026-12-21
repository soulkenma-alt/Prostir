import { describe, expect, it } from 'vitest';
import { cabinetParts } from '../geometry/furniture/cabinetParts';
import { orientCorner } from '../tools/furniturePlace';
import {
  cornerSideOf,
  defaultCabinet,
  drawerHeights,
  fitCabinet,
  fitResize,
  frontZoneH,
  newDrawer,
  newShelf,
  section,
  sectionSpans,
  frameOf,
  setDrawerHeightFit,
  setSectionWidth,
  resizeDrawerList,
  shelfLevels,
  withCornerSide,
  type CabinetSpec,
} from './cabinet';
import { catalogEntry } from './catalog';
import { createVariant } from './factory';
import { furnitureFromCatalog } from './items';
import { addPolyline, rectangleCorners, type WallProps } from './ops';
import type { FurnitureItem } from './types';

const item = (type: string, p: Partial<FurnitureItem> = {}): FurnitureItem => ({ ...furnitureFromCatalog(catalogEntry(type)!, { x: 0, y: 0 }), ...p });
const withCab = (f: FurnitureItem, c: CabinetSpec): FurnitureItem => ({ ...f, cabinet: c });
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('шкаф: автопересчёт при смене размеров', () => {
  it('ящики «1 малый + 2 больших», заполнявшие фасад, следуют за высотой шкафа', () => {
    const f0 = item('kitchen-drawers');
    const base = defaultCabinet(f0);
    const room = frontZoneH(f0, base) - 2 * base.gap;
    const c = { ...base, sections: [section({ front: 'drawers', drawerMode: 'manual', drawers: [newDrawer(room / 5), newDrawer((room * 2) / 5), newDrawer((room * 2) / 5)] })] };
    const f = withCab(f0, c);
    const r = fitResize(f, { height: 720 });
    expect(r.notes.length).toBe(1);
    const c2 = r.patch.cabinet!;
    const hs = c2.sections[0].drawers.map((d) => d.height);
    // заполняют новый фасад точно, пропорции 1:2:2 сохранены
    expect(sum(hs)).toBeCloseTo(frontZoneH({ ...f, height: 720 }, c2) - 2 * c2.gap, 0);
    expect(hs[1] / hs[0]).toBeCloseTo(2, 1);
  });

  it('ящики «поровну» и полки «поровну» пересчитываются сами — конструкция не меняется', () => {
    const f = withCab(item('kitchen-drawers'), defaultCabinet(item('kitchen-drawers')));
    const r = fitResize(f, { height: 700 });
    expect(r.notes).toEqual([]);
    expect(r.patch.cabinet).toBeUndefined();
    const c = f.cabinet!;
    const h1 = drawerHeights(c.sections[0], frontZoneH(f, c), c.gap);
    const h2 = drawerHeights(c.sections[0], frontZoneH({ ...f, height: 700 }, c), c.gap);
    expect(h2[0]).toBeLessThan(h1[0]);
  });

  it('дверь + ящики снизу: ящики не помещаются в низкий шкаф — подгоняются пропорционально', () => {
    const f0 = item('kitchen-cabinet');
    const c = { ...defaultCabinet(f0), sections: [section({ doors: 1, drawers: [newDrawer(300), newDrawer(300)], drawerMode: 'manual' })] };
    const r = fitResize(withCab(f0, c), { height: 500 });
    const hs = r.patch.cabinet!.sections[0].drawers.map((d) => d.height);
    expect(r.notes[0]).toMatch(/ящики/);
    expect(hs[0]).toBe(hs[1]);
    expect(sum(hs) + 2 * c.gap + 100).toBeLessThanOrEqual(frontZoneH({ ...f0, height: 500 }, c) + 1);
  });

  it('пока помещаются — ручные ящики под дверью не трогаем', () => {
    const f0 = item('kitchen-cabinet');
    const c = { ...defaultCabinet(f0), sections: [section({ doors: 1, drawers: [newDrawer(180)], drawerMode: 'manual' })] };
    expect(fitResize(withCab(f0, c), { height: 800 }).patch.cabinet).toBeUndefined();
  });

  it('заданные ширины секций при смене ширины шкафа подгоняются и показываются числами', () => {
    const f0 = item('wardrobe', { width: 1000 });
    const base = defaultCabinet(f0);
    const inner = frameOf(f0, base).x1 - frameOf(f0, base).x0 - base.body;
    const c = { ...base, sections: [{ ...base.sections[0], width: 600 }, { ...base.sections[1], width: inner - 600 }] };
    const r = fitResize(withCab(f0, c), { width: 1200 });
    const ws = r.patch.cabinet!.sections.map((s) => s.width!);
    expect(sum(ws)).toBe(inner + 200);
    expect(ws[0] / ws[1]).toBeCloseTo(600 / (inner - 600), 1);
    expect(r.notes[0]).toMatch(/ширины секций/);
  });

  it('новая секция «авто» при заданных ширинах — заданные ужимаются, авто получает место', () => {
    const f = item('wardrobe', { width: 1000 });
    const base = defaultCabinet(f);
    const inner = frameOf(f, base).x1 - frameOf(f, base).x0 - base.body;
    const c = { ...base, sections: [{ ...base.sections[0], width: 500 }, { ...base.sections[1], width: inner - 500 }] };
    const three = { ...c, sections: [...c.sections, section({ shelves: [newShelf(0)] })] };
    const r = fitCabinet(f, three, { f, c });
    const spans = sectionSpans(r.cabinet, frameOf(f, r.cabinet));
    expect(spans[2].x1 - spans[2].x0).toBeGreaterThanOrEqual(100);
  });

  it('полки вручную выше нового корпуса — опускаются; равномерные — пересчитываются сами', () => {
    const f0 = item('wardrobe', { width: 600 });
    const base = defaultCabinet(f0);
    const c = { ...base, sections: [section({ shelfMode: 'manual', shelves: [newShelf(800), newShelf(1750)] })] };
    const r = fitResize(withCab(f0, c), { height: 1500 });
    const sh = r.patch.cabinet!.sections[0].shelves.map((s) => s.z);
    const fr = frameOf({ ...f0, height: 1500 }, c);
    expect(Math.max(...sh)).toBeLessThanOrEqual(fr.z1 - fr.z0);
    expect(sh[0]).toBeLessThan(800);
    const eq = section({ shelves: [newShelf(0), newShelf(0)] });
    expect(shelfLevels(eq, 1000, 16)[1]).toBeCloseTo(2 * ((1000 - 32) / 3) + 32);
  });

  it('ширина одной секции: остальные заданные досчитываются', () => {
    const f = item('wardrobe', { width: 1500 });
    const base = defaultCabinet(f);
    const inner = frameOf(f, base).x1 - frameOf(f, base).x0 - (base.sections.length - 1) * base.body;
    const fixed = { ...base, sections: base.sections.map((s) => ({ ...s, width: inner / base.sections.length })) };
    const c = setSectionWidth(f, fixed, fixed.sections[0].id, 300);
    expect(c.sections[0].width).toBe(300);
    expect(sum(c.sections.map((s) => s.width!))).toBeCloseTo(inner, 0);
    expect(fitCabinet(f, c, { f, c: fixed }).notes).toEqual([]);
  });

  it('высота одного ящика: остальные делят остаток', () => {
    const f = item('kitchen-drawers');
    const c = defaultCabinet(f);
    const s = c.sections[0];
    const next = setDrawerHeightFit(f, c, s.id, s.drawers[0].id, 150);
    const hs = next.sections[0].drawers.map((d) => d.height);
    expect(hs[0]).toBe(150);
    expect(sum(hs)).toBeCloseTo(frontZoneH(f, c) - c.gap * 2, 0);
    expect(hs[1]).toBe(hs[2]);
  });
});

describe('угловой модуль', () => {
  it('Г-образный и «слепой угол» разворачиваются к стене справа', () => {
    const l = defaultCabinet(item('kitchen-corner'));
    expect(cornerSideOf(l)).toBe('left');
    expect(withCornerSide(l, 'right').corner!.side).toBe('right');
    const b = defaultCabinet(item('kitchen-corner-blind'));
    expect(cornerSideOf(b)).toBe('left');
    const br = withCornerSide(b, 'right');
    expect(br.sections[1].front).toBe('blind');
    expect(br.sections[0].opening).toBe('left');
    expect(cornerSideOf(br)).toBe('right');
    // детали Г-модуля справа — зеркальны: торец бокового плеча справа
    const f = item('kitchen-corner');
    const side = cabinetParts(f, withCornerSide(l, 'right')).find((p) => p.key === 'body:left')!;
    const xs = side.poly.map((q) => q.x);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeGreaterThan(0);
  });

  it('поставленный в правый угол комнаты — стеной сбоку справа, в левый — слева', () => {
    const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
    const v = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, bearing);
    // фасад к +y, спинкой к стене y = 0
    const right = orientCorner(v, item('kitchen-corner', { x: 3550, y: 450, rotation: 0 }));
    const left = orientCorner(v, item('kitchen-corner', { x: 450, y: 450, rotation: 0 }));
    const mid = orientCorner(v, item('kitchen-corner', { x: 2000, y: 450, rotation: 0 }));
    expect(right.cabinet?.corner?.side).toBe('right');
    expect(left.cabinet).toBeUndefined(); // уже «слева» — как был
    expect(mid.cabinet).toBeUndefined();
    const blind = orientCorner(v, item('kitchen-corner-blind', { x: 3500, y: 300, rotation: 0 }));
    expect(cornerSideOf(blind.cabinet!)).toBe('right');
  });
});

describe('число ящиков под дверью / нишей', () => {
  it('пенал под духовку: 2 ящика → 1 — один ящик на ту же высоту, без новой двери под нишей', () => {
    const f = item('kitchenTallOven');
    const c = defaultCabinet(f);
    const s = c.sections[0];
    const one = { ...c, sections: [{ ...s, drawers: resizeDrawerList(s, 1, 180, c.gap) }] };
    expect(one.sections[0].drawers.map((d) => d.height)).toEqual([502]);
    const fronts = cabinetParts(f, one).filter((p) => p.role === 'door' || p.role === 'drawerFront');
    // дверь только над нишами (сверху), ни одной двери ниже духовки
    const ovenBottom = frameOf(f, one).b0 + one.gap / 2 + s.niches![0].bottom;
    expect(fronts.filter((p) => p.role === 'door' && p.z0 < ovenBottom)).toEqual([]);
    // и обратно 1 → 2: делят ту же высоту (секция с нишами)
    const two = resizeDrawerList(one.sections[0], 2, 180, c.gap);
    expect(two.map((d) => d.height)).toEqual([250, 250]);
  });

  it('обычный шкаф: добавленный ящик — своей высоты, дверь уменьшается', () => {
    const s = section({ doors: 1, drawers: [newDrawer(180)], drawerMode: 'manual' });
    expect(resizeDrawerList(s, 2, 180, 2).map((d) => d.height)).toEqual([180, 180]);
  });
});

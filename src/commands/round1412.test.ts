// 14.12.2026: удержание мебели в комнате, «На мебель», размеры вида в панели, наборы экспорта, швы между комнатами,
// смета мебели по деталям, плиты столешниц, сопутствующие отделки.
import { beforeEach, describe, expect, it } from 'vitest';
import { catalogEntry } from '../model/catalog';
import { createProject, getActiveVariant } from '../model/factory';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { getDerived } from '../geometry/derived';
import { placeItem } from '../tools/furniturePlace';
import { clampIntoRoom, RoomLock, roomContourAt } from '../tools/roomLock';
import { formConfigs, sizeVariants } from '../ui/furniture/pageModel';
import { isPlumbingItem, presetOptions } from '../render/exportPresets';
import { alignedOrigin, seamToLine } from '../geometry/finish/floorSeams';
import { cabinetBreakdown, nestSheets } from '../geometry/finish/estimateCabinet';
import { DEFAULT_ESTIMATE, DEFAULT_SLAB, hingesFor } from '../model/estimateSettings';
import { countertopSlabs } from '../geometry/kitchen/countertopSlabs';
import { makeCountertop } from '../geometry/kitchen/countertop';
import { pointInPolygon } from '../geometry/polygon';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const at = (type: string, x: number, y: number, rot = 0) => furnitureFromCatalog(catalogEntry(type)!, { x, y }, rot);
const opts = { snap: true, limits: true, tol: 30, alignTol: 10, release: 30 };

beforeEach(() => {
  loadProject(createProject());
  // две комнаты рядом: A 0..3000, B 3100..6000 (общая перегородка — две стены)
  commitVariant('A', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 3000 }).map((point) => ({ point })), true, props));
  commitVariant('B', addPolyline(v(), rectangleCorners({ x: 3100, y: 0 }, { x: 6000, y: 3000 }).map((point) => ({ point })), true, props));
});

describe('предмет держится своей комнаты', () => {
  it('две комнаты найдены', () => {
    expect(getDerived(v()).rooms.length).toBe(2);
  });
  it('курсор у стены соседней комнаты (меньше 300 мм) — остаёмся; глубже — переходим; Alt — свободно', () => {
    const lock = new RoomLock();
    lock.start(v(), { x: 1500, y: 1500 });
    const a = lock.update(v(), { x: 3200, y: 1500 }, false);
    expect(pointInPolygon({ x: 1500, y: 1500 }, a!)).toBe(true);
    const b = lock.update(v(), { x: 3600, y: 1500 }, false);
    expect(pointInPolygon({ x: 4500, y: 1500 }, b!)).toBe(true);
    expect(lock.update(v(), { x: 3200, y: 1500 }, true)).toBeNull();
  });
  it('расстановка с комнатой: центр за стеной возвращается внутрь, к соседям не прилипает', () => {
    const room = roomContourAt(v(), { x: 1500, y: 1500 })!;
    const f = at('dresser', 3250, 1500, 0);
    const r = placeItem(v(), f, new Set(), { ...opts, room }).item;
    expect(r.x).toBeLessThan(3000);
    expect(pointInPolygon({ x: r.x, y: r.y }, room)).toBe(true);
    const c = clampIntoRoom({ x: 3300, y: 1500 }, room, 200);
    expect(c.x).toBeCloseTo(Math.max(...room.map((p) => p.x)) - 200, 0);
  });
});

describe('«На мебель»', () => {
  it('телевизор над тумбой: садится на неё; выключено — на полу', () => {
    const stand = at('tvStand', 1500, 300, 0);
    useEditor.setState({});
    commitVariant('тумба', addFurniture(v(), [stand]));
    const tv = at('tech.tv', 1500, 300, 0);
    const on = placeItem(v(), tv, new Set(), { ...opts, snap: false }).item;
    expect(on.elevation).toBeGreaterThan(400);
    const off = placeItem(v(), tv, new Set(), { ...opts, snap: false, onTop: false }).item;
    expect(off.elevation ?? 0).toBe(0);
  });
});

describe('размеры вида — в панели', () => {
  it('телевизоры: в «Готовых» по одному на форму, размеры и крепление — виды одной формы', () => {
    const tv = catalogEntry('tech.tv')!;
    const forms = formConfigs(tv, 'tv55');
    expect(forms.length).toBeLessThan(8);
    expect(forms).toContain('tv55');
    const sizes = sizeVariants(tv, 'tv55');
    expect(sizes).toEqual(expect.arrayContaining(['tv32', 'tv75', 'tv55wall']));
  });
});

describe('экспорт: наборы', () => {
  it('обмерный — без мебели, белые комнаты, размеры и привязки; электрика — мебель бледно', () => {
    const m = presetOptions('measure');
    expect(m.layers.furniture).toBe(false);
    expect(m.layers.dimensions && m.layers.ties).toBe(true);
    expect(m.roomColors).toBe('white');
    expect(presetOptions('electric').fade).toBe('all');
    expect(presetOptions('plumbing').fade).toBe('nonPlumbing');
    expect(presetOptions('furniture').layers.ties).toBe(false);
  });
  it('сантехника отличается от прочей мебели', () => {
    expect(isPlumbingItem(at('toilet', 0, 0))).toBe(true);
    expect(isPlumbingItem(at('dresser', 0, 0))).toBe(false);
  });
});

describe('швы', () => {
  const grid = { L: 600, W: 300, joint: 0, pattern: 'straight', angle: 0, origin: { x: 0, y: 0 } };
  it('шов к шву: начало подгоняемого — на пересечении швов соседа у проёма', () => {
    expect(alignedOrigin({ ...grid, L: 450, origin: { x: 37, y: 11 } }, grid, { x: 1000, y: 500 })).toEqual({ x: 1200, y: 600 });
    expect(alignedOrigin({ ...grid, angle: 30 }, grid, { x: 0, y: 0 })).toBeNull();
  });
  it('шов сюда: по линии с отступом', () => {
    const o = seamToLine({ ...grid, origin: { x: 13, y: 7 } }, { x: 1000, y: 0 }, { x: 1000, y: 2000 }, 50);
    expect(o.x).toBeCloseTo(1050, 6);
    expect(o.y).toBeCloseTo(7, 6);
  });
});

describe('смета мебели по деталям', () => {
  it('нижний шкаф с дверью: петли, ДСП, кромка; ящики — направляющие парой', () => {
    const b = cabinetBreakdown(at('kitchen-cabinet', 0, 0), DEFAULT_ESTIMATE)!;
    expect(b.body.length).toBeGreaterThan(2);
    expect(b.edge).toBeGreaterThan(0);
    expect((b.hw.hinge ?? 0) + (b.hw.slide ?? 0)).toBeGreaterThan(0);
    expect(hingesFor(700)).toBe(2);
    expect(hingesFor(2100)).toBe(5);
  });
  it('раскрой: 10 деталей 600×560 — один лист 2800×2070', () => {
    const n = nestSheets(Array.from({ length: 10 }, () => ({ a: 600, b: 560, t: 16, name: '' })), DEFAULT_ESTIMATE.body);
    expect(n.sheets).toBe(1);
    expect(n.area).toBeCloseTo(3.36, 2);
  });
});

describe('столешница по плитам', () => {
  it('Г-образная 3000 + 2000: шов в углу, две плиты 3050', () => {
    const ct = makeCountertop(
      'c',
      [
        { x: 0, y: 0 },
        { x: 3000, y: 0 },
        { x: 3000, y: 600 },
        { x: 600, y: 600 },
        { x: 600, y: 2000 },
        { x: 0, y: 2000 },
      ],
    );
    const p = countertopSlabs(ct, DEFAULT_SLAB);
    expect(p.pieces).toHaveLength(2);
    expect(p.seams).toBe(1);
    expect(p.straightSeams).toBe(0);
    expect(p.slabs.reduce((s, x) => s + x.count, 0)).toBe(2);
  });
  it('прямая 5000: шов на прямом участке, цена за метр', () => {
    const ct = makeCountertop('c', [
      { x: 0, y: 0 },
      { x: 5000, y: 0 },
      { x: 5000, y: 600 },
      { x: 0, y: 600 },
    ]);
    const p = countertopSlabs(ct, { ...DEFAULT_SLAB, mode: 'm', perMetre: 1000 });
    expect(p.straightSeams).toBe(1);
    expect(p.cost).toBeCloseTo(5000, 0);
  });
});

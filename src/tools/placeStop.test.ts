// Перенос «с упором» (23.11): предмет не проскакивает сквозь выступающий угол / препятствие, а встаёт вплотную и скользит;
// техника упирается в открывание двери, полосу прохода и окно (остальная мебель — только предупреждения, как раньше).
import { beforeEach, describe, expect, it } from 'vitest';
import { catalogEntry } from '../model/catalog';
import { createProject, defaultOpening, getActiveVariant } from '../model/factory';
import { addOpening, furnitureFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { collides, footprint, pushOut, sweepTo } from '../geometry/furniture/furniture';
import type { FurnitureItem, Point, Variant } from '../model/types';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { isFloorAppliance, openingKeepOut, outerCornerLines, placeItem, STOP_RELEASE } from './furniturePlace';
import { FurnitureAligner } from '../geometry/furniture/furnitureAlign';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const sq = (x0: number, y0: number, x1: number, y1: number): Point[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const item = (type: string, x: number, y: number, rotation = 0): FurnitureItem => furnitureFromCatalog(catalogEntry(type)!, { x, y }, rotation);
const opts = { snap: false, limits: true, tol: 10, alignTol: 10, release: 30 };

describe('sweepTo — с упором', () => {
  const box = [sq(1000, 1000, 1600, 1600)];
  const f = { x: 0, y: 0, rotation: 0, width: 600, depth: 600 };
  it('глубоко за препятствие: выталкивание перебрасывает на другую сторону, упор — встаёт вплотную', () => {
    const to = { ...f, x: 1700, y: 1300 };
    expect(pushOut(to, box).x).toBeCloseTo(1900, 0);
    const s = sweepTo({ x: 500, y: 1300 }, to, box)!;
    expect(s.x).toBeCloseTo(700, 0);
    expect(s.y).toBe(1300);
  });
  it('у угла: скользит вдоль свободной оси и стоит по занятой', () => {
    const s = sweepTo({ x: 500, y: 500 }, { ...f, x: 900, y: 900 }, box)!;
    expect(s.x).toBeCloseTo(900, 0);
    expect(s.y).toBeCloseTo(700, 0);
    expect(collides(s, box)).toBe(false);
  });
  it('из занятого положения — null (дальше обычное выталкивание)', () => {
    expect(sweepTo({ x: 1300, y: 1300 }, { ...f, x: 1400, y: 1300 }, box)).toBeNull();
  });
});

describe('техника и проёмы', () => {
  let left: string;
  let top: string;
  beforeEach(() => {
    loadProject(createProject());
    let r: Variant = addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, props);
    const wall = (pred: (a: Point, b: Point) => boolean) => Object.values(r.walls).find((w) => pred(r.nodes[w.startNodeId], r.nodes[w.endNodeId]))!.id;
    left = wall((a, b) => a.x === 0 && b.x === 0);
    top = wall((a, b) => a.y === 0 && b.y === 0);
    r = addOpening(r, { ...defaultOpening('door'), wallId: left, offset: 1500 }).variant;
    r = addOpening(r, { ...defaultOpening('window'), wallId: top, offset: 2000 }).variant;
    commitVariant('Комната', r);
  });

  it('у двери — вся мебель; у окна — только техника; над дверью и ковёр — свободно', () => {
    expect(isFloorAppliance(item('dishwasher', 0, 0))).toBe(true);
    expect(isFloorAppliance(item('hobInduction', 0, 0))).toBe(false);
    expect(isFloorAppliance(item('kitchen-cabinet', 0, 0))).toBe(false);
    // шкаф: 2 полосы у двери + дуга; холодильник ещё 2 полосы у окна
    expect(openingKeepOut(v(), item('kitchen-cabinet', 0, 0))).toHaveLength(3);
    expect(openingKeepOut(v(), item('fridge', 0, 0))).toHaveLength(5);
    expect(openingKeepOut(v(), { ...item('kitchenUpper', 0, 0), elevation: 2100 })).toEqual([]);
  });

  it('край шкафа прилипает к откосу двери без наличников', () => {
    // шкаф спинкой к левой стене чуть ниже двери (проём y 1100…1900): край в 8 мм от откоса — встаёт вплотную
    const cab = item('kitchen-cabinet', 400, 1900 + 300 + 8, 90);
    const r = placeItem(v(), cab, new Set(), { ...opts, snap: true }).item;
    expect(r.y).toBeCloseTo(2200, 0);
  });

  it('внешний угол: край задерживается заподлицо с углом и отпускается дальше', () => {
    // колонна-выступ: стена-перегородка от верхней стены вниз до y 1500 по x 2000 — её конец выступает в комнату
    let r = v();
    r = addPolyline(r, [{ point: { x: 2000, y: 100 } }, { point: { x: 2000, y: 1500 } }], false, props);
    commitVariant('Выступ', r);
    const lines = outerCornerLines(v(), item('kitchen-cabinet', 2400, 1700));
    expect(lines.length).toBeGreaterThan(0);
    const al = new FurnitureAligner();
    const P = (y: number) => placeItem(v(), item('kitchen-cabinet', 2400, y, 90), new Set(), { ...opts, snap: true, aligner: al }).item;
    // шкаф (600 вдоль хода) едет вниз мимо конца выступа (y 1500): верхний край ловит угол — центр 1800
    P(1780);
    expect(P(1806).y).toBeCloseTo(1800, 0);
    // держится, пока курсор не ушёл дальше отпускания
    expect(P(1825).y).toBeCloseTo(1800, 0);
    expect(P(1880).y).toBeCloseTo(1880, 0);
  });

  it('холодильник не встаёт в открывание двери и перед окном; обычный шкаф там стоит (только ⚠)', () => {
    const zones = openingKeepOut(v(), item('fridge', 0, 0));
    expect(zones.length).toBeGreaterThanOrEqual(3);
    // у двери на левой стене
    const fr = placeItem(v(), item('fridge', 500, 1500, 90), new Set(), opts).item;
    expect(collides(fr, zones)).toBe(false);
    const cab = placeItem(v(), item('kitchen-cabinet', 500, 1500, 90), new Set(), opts).item;
    expect(collides(cab, zones.slice(0, 3))).toBe(false);
    // под окном: высокий холодильник выталкивается, низкая посудомойка (ниже подоконника) стоит
    const w = placeItem(v(), item('fridge', 2000, 440), new Set(), opts).item;
    expect(collides(w, zones)).toBe(false);
    // ниже подоконника (и его доски) — под окном можно
    const dw = { ...item('dishwasher', 2000, 440), height: 780 };
    expect(openingKeepOut(v(), dw)).toHaveLength(3); // только у двери: 2 полосы прохода + дуга
    expect(Math.abs(placeItem(v(), dw, new Set(), opts).item.y - 440)).toBeLessThan(1);
  });

  it('перенос к двери — встаёт у зоны и не перескакивает; курсор увели далеко в свободное — переходит', () => {
    const zones = openingKeepOut(v(), item('fridge', 0, 0));
    const from = { x: 500, y: 2550 };
    const r = placeItem(v(), item('fridge', 500, 1500, 90), new Set(), { ...opts, from }).item;
    expect(collides(r, zones)).toBe(false);
    // остановился у дуги двери (её край — y 1900), а не выброшен на другую сторону
    expect(r.y).toBeGreaterThan(2190);
    expect(r.x).toBeCloseTo(500, 0);
    // за дверью, далеко от упора и в свободном месте — переход
    const far = placeItem(v(), item('fridge', 500, 600, 90), new Set(), { ...opts, from: { x: r.x, y: r.y } }).item;
    expect(Math.hypot(far.y - r.y, far.x - r.x)).toBeGreaterThan(STOP_RELEASE);
    expect(collides(far, zones)).toBe(false);
    void footprint;
  });
});

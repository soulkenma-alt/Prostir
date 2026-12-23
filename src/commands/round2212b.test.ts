// Замечания 22.12.2026: ниша в общей стене, выравнивание светильников и розеток, коммуникации сантехники.
import { beforeEach, describe, expect, it } from 'vitest';
import { pointsOfItem, withFixturePoints } from '../geometry/eng/fixturePoints';
import { wallDistances } from '../geometry/eng/pointAlign';
import { itemSnapZ } from '../geometry/elevationSnap';
import type { ElevItem } from '../geometry/elevation';
import { pointInPolygon } from '../geometry/polygon';
import { buildScene } from '../geometry/solids';
import { openingGeom, wallPoint } from '../geometry/walls/openings';
import { getDerived } from '../geometry/derived';
import { catalogEntry } from '../model/catalog';
import { addPoints, makePoint, pointPos, wallHostAt } from '../model/eng';
import { createProject, defaultLayers, defaultNiche, defaultOpening, DEFAULT_SETTINGS, getActiveVariant } from '../model/factory';
import { addFurniture, addOpening, furnitureFromCatalog, updateFurniture } from '../model/items';
import { addPolyline, rectangleCorners } from '../model/ops';
import type { EngPoint, FurnitureItem, Point, Variant } from '../model/types';
import { commitVariant, setSelection, undo, useEditor } from '../store/editor';
import { EngDrag } from '../tools/engEdit';
import type { ToolPointer } from '../tools/types';
import { deleteSelection } from './actions';
import { alignFree, centerInRoom, sameHeight, setWallDistance, spreadPoints } from './pointAlignActions';

const rect = (v: Variant, a: Point, b: Point, thickness = 460) =>
  addPolyline(
    v,
    rectangleCorners(a, b).map((point) => ({ point })),
    true,
    { thickness, kind: 'bearing', alignment: 'right', height: 2700 },
  );
const cur = () => getActiveVariant(useEditor.getState().project);
const start = (make: (v: Variant) => Variant = (v) => v) => {
  const project = createProject();
  useEditor.setState({ project, previewBase: null, past: [], future: [], selection: { kind: 'none' }, workspace: 'design', dialog: null, freeMove: false });
  commitVariant('комната', make(rect(getActiveVariant(project), { x: 0, y: 0 }, { x: 4000, y: 3000 })));
};
const ptr = (world: Point, extra: Partial<ToolPointer> = {}): ToolPointer => ({ world, screen: world, pointerType: 'mouse', button: 0, shift: false, ctrl: false, alt: false, ...extra });
const wallPt = (type: string, id: string, at: Point, height = 300): EngPoint => {
  const h = wallHostAt(cur(), at, 100)!;
  return { ...makePoint(type, h.pos, 0, h.host, height, false), id };
};
const light = (id: string, x: number, y: number): EngPoint => ({ ...makePoint('lightCeiling', { x, y }, 0, null, 2700, false), id });
const put = (...pts: EngPoint[]) => commitVariant('точки', addPoints(cur(), pts));
const drag = (id: string, to: Point, extra: Partial<ToolPointer> = {}, ids = [id]) => {
  const d = new EngDrag();
  const from = pointPos(cur(), cur().points[id]);
  d.begin(cur(), { kind: 'point', id }, from, ids);
  d.move(ptr(to, extra));
  d.end('перенос');
};
beforeEach(() => {
  start();
  useEditor.setState((s) => ({ view: { ...s.view, scale: 0.1 } }));
});

describe('ниша в стене, на которой лежит стена соседней комнаты', () => {
  it('в 3D видна с обеих сторон пары', () => {
    // вторая комната за верхней стеной: её стена занимает то же место
    const v = rect(cur(), { x: 0, y: -3460 }, { x: 4000, y: -460 });
    const g = getDerived(v).geom;
    const pair = [...g.walls.values()].filter((w) => w.polygon.every((p) => p.y > -461 && p.y < 1));
    expect(pair).toHaveLength(2);
    for (const w of pair)
      for (const side of ['min', 'max'] as const) {
        const r = addOpening(v, { ...defaultNiche(), wallId: w.wall.id, offset: 2000, width: 1035, height: 600, sill: 0, cut: { kind: 'recess', side, depth: 85 } });
        const og = openingGeom(getDerived(r.variant).geom, r.variant.openings[r.id])!;
        const prisms = buildScene(r.variant, DEFAULT_SETTINGS, { layers: defaultLayers() }).prisms.filter((p) => p.kind === 'wall');
        const solid = (k: number, z: number) => {
          const q = wallPoint(og, (og.s0 + og.s1) / 2, side === 'max' ? og.oMax - k : og.oMin + k);
          return prisms.some((p) => p.z0 < z && p.z1 > z && pointInPolygon(q, p.polygon));
        };
        expect([solid(40, 300), solid(200, 300), solid(40, 900)]).toEqual([false, true, true]);
      }
  });
});

describe('выравнивание точек', () => {
  it('светильник ловит центр комнаты и другой светильник, Alt — свободно', () => {
    put(light('A', 1000, 800), light('B', 3200, 2200));
    drag('B', { x: 2040, y: 830 });
    expect(cur().points.B).toMatchObject({ x: 2000, y: 800 });
    drag('B', { x: 2043, y: 833 }, { alt: true });
    expect(cur().points.B).toMatchObject({ x: 2043, y: 833 });
  });
  it('без совпадений — ровное расстояние до стен', () => {
    put(light('A', 1000, 800));
    drag('A', { x: 1333, y: 1187 });
    expect(wallDistances(cur(), cur().points.A)!.left.d % 10).toBeCloseTo(0);
  });
  it('розетка — напротив другой и под светильником', () => {
    put(wallPt('socket', 'S1', { x: 1230, y: 5 }), wallPt('socketDouble', 'S2', { x: 3000, y: 2995 }), light('L', 2475, 1500));
    drag('S2', { x: 1260, y: 2995 });
    expect(pointPos(cur(), cur().points.S2).x).toBeCloseTo(1230);
    drag('S2', { x: 2500, y: 2995 });
    expect(pointPos(cur(), cur().points.S2).x).toBeCloseTo(2475);
  });
  it('несколько светильников переезжают вместе, не сбиваясь', () => {
    put(light('A', 700, 700), light('B', 1450, 910));
    drag('A', { x: 1100, y: 1100 }, {}, ['A', 'B']);
    const { A, B } = cur().points;
    expect([B.x - A.x, B.y - A.y]).toEqual([750, 210]);
  });
  it('кнопки: в ряд, равномерно, центр, высота, число', () => {
    put(light('A', 500, 700), light('B', 900, 760), light('C', 3500, 640));
    alignFree(['A', 'B', 'C'], 'y');
    spreadPoints(['A', 'B', 'C']);
    expect(['A', 'B', 'C'].map((k) => [cur().points[k].x, cur().points[k].y])).toEqual([
      [500, 700],
      [2000, 700],
      [3500, 700],
    ]);
    centerInRoom(['A', 'B', 'C']);
    expect(cur().points.B).toMatchObject({ x: 2000, y: 1500 });
    setWallDistance('A', 'right', 1000);
    expect(cur().points.A.x).toBeCloseTo(3000);
    put(wallPt('socket', 'S1', { x: 500, y: 5 }, 300), wallPt('socket', 'S2', { x: 700, y: 5 }, 450), wallPt('socket', 'S3', { x: 2500, y: 5 }, 300));
    sameHeight(['S1', 'S2']);
    spreadPoints(['S1', 'S2', 'S3']);
    expect(cur().points.S2.height).toBe(300);
    expect(pointPos(cur(), cur().points.S2).x).toBeCloseTo(1500);
  });
  it('на развёртке по высоте — низ к низу', () => {
    const it0 = { kind: 'point', x0: 0, x1: 80, z0: 330, z1: 410 } as ElevItem;
    const other = { kind: 'point', x0: 500, x1: 580, z0: 300, z1: 520 } as ElevItem;
    expect(itemSnapZ(it0, [other], -22, 20)).toBe(-30);
  });
});

const place = (type: string, at: Point, rotation = 0): FurnitureItem => {
  const c = catalogEntry(type)!;
  const f = furnitureFromCatalog(c, { x: at.x, y: at.y + c.depth / 2 }, rotation);
  const r = withFixturePoints(addFurniture(cur(), [f]), [f.id]);
  commitVariant('мебель', r.variant);
  return f;
};
const types = (id: string) =>
  pointsOfItem(cur(), id)
    .map((p) => p.type)
    .sort();

describe('коммуникации сантехники', () => {
  it('что подводится: ванна, раковина, унитаз, стиральная; прочей мебели — ничего', () => {
    expect(types(place('bath', { x: 1000, y: 0 }).id)).toEqual(['coldBath', 'drainBath', 'fan', 'hotBath']);
    expect(types(place('basin.overlay', { x: 2300, y: 0 }).id)).toEqual(['cold', 'drain50', 'hot']);
    const wc = place('toilet', { x: 2900, y: 0 });
    // вытяжной вентилятор — один на комнату: у ванны уже есть
    expect(types(wc.id)).toEqual(['coldToilet', 'drain110']);
    expect(types(place('washer', { x: 3600, y: 0 }).id)).toEqual(['coldWasher', 'drainWasher', 'outWasher']);
    expect(types(place('nightstand', { x: 2000, y: 1500 }).id)).toEqual([]);
    // настенные — на стене за спинкой
    const p = pointsOfItem(cur(), wc.id).find((x) => x.type === 'drain110')!;
    expect(p.host).not.toBeNull();
    expect(pointPos(cur(), p)).toMatchObject({ y: 0 });
    expect(pointPos(cur(), p).x).toBeCloseTo(2900);
  });
  it('за спинкой дверь — выводы не в проёме, а у самого прибора', () => {
    const wall = wallHostAt(cur(), { x: 1000, y: 5 }, 100)!.host;
    commitVariant('дверь', addOpening(cur(), { ...defaultOpening('door'), wallId: wall.wallId, offset: wall.offset, width: 900 }).variant);
    const f = place('toilet', { x: 1000, y: 100 });
    const pts = pointsOfItem(cur(), f.id).filter((p) => p.type !== 'fan');
    expect(pts.map((p) => p.host)).toEqual([null, null]);
    expect(pts.map((p) => Math.round(p.y))).toEqual([100, 100]);
  });
  it('едут за предметом; сдвинутая вручную остаётся', () => {
    const f = place('toilet', { x: 1000, y: 0 });
    const id = (t: string) => pointsOfItem(cur(), f.id).find((p) => p.type === t)!.id;
    const [drain, cold] = [id('drain110'), id('coldToilet')];
    commitVariant('перенос', updateFurniture(cur(), [f.id], { x: f.x + 500 }));
    expect(pointPos(cur(), cur().points[drain]).x).toBeCloseTo(1500);
    drag(cold, { x: 1900, y: 0 }, { alt: true });
    expect(cur().points[cold].serves?.own).toBe(true);
    commitVariant('перенос', updateFurniture(cur(), [f.id], { x: f.x }));
    expect(pointPos(cur(), cur().points[drain]).x).toBeCloseTo(1000);
    expect(pointPos(cur(), cur().points[cold]).x).toBeCloseTo(1900);
  });
  const answer = (label: string) => {
    const d = useEditor.getState().dialog;
    if (d?.kind !== 'choice') throw new Error('нет вопроса');
    d.options.find((o) => o.label === label)!.run();
  };
  it('удаление спрашивает: оставить, убрать, отмена', () => {
    const f = place('toilet', { x: 1000, y: 0 });
    setSelection({ kind: 'furniture', ids: [f.id] });
    deleteSelection();
    answer('Отмена');
    expect(cur().furniture[f.id]).toBeTruthy();
    deleteSelection();
    answer('Убрать всё');
    expect([Object.keys(cur().furniture).length, Object.keys(cur().points).length]).toEqual([0, 0]);
    undo();
    expect(pointsOfItem(cur(), f.id)).toHaveLength(3);
    setSelection({ kind: 'furniture', ids: [f.id] });
    deleteSelection();
    answer('Оставить выводы');
    const left = Object.values(cur().points);
    expect([left.length, left.some((p) => p.serves)]).toEqual([3, false]);
    // новый унитаз рядом берёт готовые выводы, а не ставит вторые
    const g = place('toilet.wall', { x: 1200, y: 0 });
    expect(Object.keys(cur().points)).toHaveLength(3);
    expect(pointsOfItem(cur(), g.id).map((p) => p.type)).toEqual(expect.arrayContaining(['drain110', 'coldToilet']));
  });
  it('мебель без коммуникаций удаляется без вопроса', () => {
    const f = place('nightstand', { x: 2000, y: 1500 });
    useEditor.setState({ dialog: null });
    setSelection({ kind: 'furniture', ids: [f.id] });
    deleteSelection();
    expect(useEditor.getState().dialog).toBeNull();
    expect(cur().furniture[f.id]).toBeUndefined();
  });
});

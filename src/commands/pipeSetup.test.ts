// Замечание 23.12.2026: розетка не за плитой; как вести трубы — путь, высота, общий стояк; трубы прибора в пол.
import { beforeEach, describe, expect, it } from 'vitest';
import { behindCooker, cookerIssues } from '../geometry/eng/cooker';
import { devicePorts, portsText } from '../geometry/eng/devicePorts';
import { routeLength } from '../geometry/eng/eng';
import { pointsOfItem, withFixturePoints } from '../geometry/eng/fixturePoints';
import { alongWalls, crossesOpening } from '../geometry/eng/pipePath';
import { blocksOpening, layPipes, pipeStatus } from '../geometry/eng/pipes';
import { getDerived, getWarnings } from '../geometry/derived';
import { toLocal } from '../geometry/furniture/furniture';
import { parseProjectText, serializeProject } from '../io/projectFile';
import { catalogEntry } from '../model/catalog';
import { addPoints, makePoint, pointPos, routeEnd, routePoints, wallHostAt } from '../model/eng';
import { createProject, createVariant, defaultOpening, DEFAULT_SETTINGS, getActiveVariant } from '../model/factory';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners } from '../model/ops';
import type { EngPoint, EngRoute, FurnitureItem, PipeSetup, Point, Variant } from '../model/types';
import { undo, useEditor } from '../store/editor';
import { moveFromCooker } from './fixtureActions';
import { acceptPipes, changePipeSetup, declinePipes, offerPipes, repathRoute } from './pipeActions';

const rect = (v: Variant, a: Point, b: Point) =>
  addPolyline(
    v,
    rectangleCorners(a, b).map((point) => ({ point })),
    true,
    { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 },
  );
const room = () => rect(createVariant(), { x: 0, y: 0 }, { x: 5000, y: 4000 });
const onWall = (v: Variant, id: string, type: string, x: number, height = 500, more: Partial<EngPoint> = {}): Variant => {
  const h = wallHostAt(v, { x, y: 0 }, 100)!;
  return addPoints(v, [{ ...makePoint(type, h.pos, 0, h.host, height, true), ...more, id }]);
};
const free = (v: Variant, id: string, type: string, x: number, y: number): Variant => addPoints(v, [{ ...makePoint(type, { x, y }, 0, null, 0, true), id }]);
const item = (type: string, id: string, x: number, extra: Partial<FurnitureItem> = {}): FurnitureItem => {
  const f = { ...furnitureFromCatalog(catalogEntry(type)!, { x, y: 0 }, 0), id, ...extra };
  return { ...f, y: extra.y ?? f.depth / 2 };
};
const load = (v: Variant) => {
  const p = createProject();
  useEditor.setState({ project: { ...p, variants: [{ ...v, id: p.variants[0].id }] }, pipeOffer: null, past: [], future: [] });
};
const cur = () => getActiveVariant(useEditor.getState().project);
const routes = (v: Variant, line?: 'return') => Object.values(v.routes).filter((r) => r.line === line);
const setup = (v: Variant, s: 'heat' | 'cold' | 'hot', q: PipeSetup): Variant => ({ ...v, pipeSetup: { [s]: q } });
beforeEach(() => useEditor.setState({ pipeOffer: null, fixtureOffer: null }));

describe('розетка плиты', () => {
  const local = (v: Variant, p: EngPoint) => toLocal(v.furniture.S, pointPos(v, p));
  it('встаёт в соседний шкаф, а не под мойку и не за плиту', () => {
    const base = addFurniture(room(), [item('kitchen-sink', 'M', 1900), item('stove', 'S', 2500), item('kitchen-lower', 'L', 3100)]);
    const v = withFixturePoints(base, ['S']).variant;
    const [p] = pointsOfItem(v, 'S');
    expect(p.type).toBe('socketPower');
    expect(local(v, p).x).toBeCloseTo(390);
    expect(cookerIssues(v)).toEqual([]);
  });
  it('плита в углу у мойки — под мойкой; соседей нет — на стене сбоку', () => {
    const corner = withFixturePoints(addFurniture(room(), [item('stove', 'S', 300), item('kitchen-sink', 'M', 900)]), ['S']).variant;
    expect(local(corner, pointsOfItem(corner, 'S')[0]).x).toBeCloseTo(390);
    const alone = withFixturePoints(addFurniture(room(), [item('stove', 'S', 4700)]), ['S']).variant;
    expect(local(alone, pointsOfItem(alone, 'S')[0]).x).toBeCloseTo(-390);
  });
  it('газовая: кран с одной стороны, розетка поджига — с другой', () => {
    const v = withFixturePoints(addFurniture(room(), [item('stove', 'S', 2500, { heatSource: 'gas' })]), ['S']).variant;
    const xs = pointsOfItem(v, 'S').map((p) => local(v, p).x);
    expect(xs).toHaveLength(2);
    expect(Math.abs(xs[0] - xs[1])).toBeGreaterThanOrEqual(500);
  });
  it('стоит за плитой — замечание и перенос; готовая за плитой не берётся', () => {
    const v = onWall(addFurniture(room(), [item('stove', 'S', 2500)]), 'P', 'socketPower', 2500, 600);
    expect(getWarnings(v, { comfort: 800, min: 600, head: 1810 }).find((w) => w.key === 'cook-P')?.fix?.kind).toBe('cooker');
    expect(withFixturePoints(v, ['S']).reused).toEqual([]);
    load(v);
    moveFromCooker('S', 'P');
    expect(behindCooker(cur(), cur().furniture.S, cur().points.P)).toBe(false);
    undo();
    expect(behindCooker(cur(), cur().furniture.S, cur().points.P)).toBe(true);
  });
  it('старый проект: поставленная программой переезжает, сдвинутая вручную остаётся', () => {
    const open = (own: boolean) => {
      const v = onWall(addFurniture(room(), [item('stove', 'S', 2500)]), 'P', 'socketPower', 2500, 600, { serves: { itemId: 'S', key: 'power', ...(own ? { own } : {}) } });
      const p = createProject();
      const raw = JSON.parse(serializeProject({ ...p, variants: [{ ...v, id: p.variants[0].id }] }));
      const back = getActiveVariant(parseProjectText(JSON.stringify({ ...raw, formatVersion: 8 })));
      return cookerIssues(back).length;
    };
    expect([open(false), open(true)]).toEqual([0, 1]);
  });
});

describe('путь труб', () => {
  const inWall = (v: Variant, path: Point[]) => path.every((p) => getDerived(v).rooms.some((r) => Math.min(...r.contour.map((c, i) => edgeDist(p, c, r.contour[(i + 1) % r.contour.length]))) < 260));
  const edgeDist = (p: Point, a: Point, b: Point) => {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
  };
  const samples = (path: Point[]) =>
    path.slice(1).flatMap((b, i) => Array.from({ length: 21 }, (_, k) => ({ x: path[i].x + ((b.x - path[i].x) * k) / 20, y: path[i].y + ((b.y - path[i].y) * k) / 20 })));
  it('обычно — вдоль стен, углом — через комнату, напрямик — две вершины', () => {
    const v = free(onWall(room(), 'c', 'cold', 4500), 'RC', 'riserCold', 150, 3850);
    const path = (q: PipeSetup) => {
      const x = layPipes(setup(v, 'cold', q), 'cold')!;
      return routePoints(x, routes(x)[0]);
    };
    expect(inWall(v, samples(path({})))).toBe(true);
    expect(path({ path: 'direct' })).toHaveLength(2);
    const [a, b] = [path({ path: 'corner' }), path({ path: 'flip' })];
    expect([a.length, b.length]).toEqual([3, 3]);
    expect(a[1]).not.toEqual(b[1]);
  });
  it('в соседнюю комнату — сквозь стену, поперёк', () => {
    const v = rect(room(), { x: 5200, y: 0 }, { x: 9000, y: 4000 });
    const [a, b] = [
      { x: 1000, y: 0 },
      { x: 8000, y: 0 },
    ];
    const path = [a, ...alongWalls(v, a, b, 60)!, b];
    expect(inWall(v, samples(path))).toBe(true);
    path.slice(1).forEach((p, i) => expect(Math.min(Math.abs(p.x - path[i].x), Math.abs(p.y - path[i].y))).toBeLessThan(1));
  });
  it('на высоте обходит дверь, в полу идёт под ней', () => {
    const base = room();
    const h = wallHostAt(base, { x: 2500, y: 0 }, 100)!.host;
    const v: Variant = { ...base, openings: { D: { ...defaultOpening('door'), id: 'D', wallId: h.wallId, offset: h.offset } as Variant['openings'][string] } };
    const [a, b] = [
      { x: 1000, y: 0 },
      { x: 4000, y: 0 },
    ];
    const path = (z: number | null) => [a, ...alongWalls(v, a, b, 60, z)!, b];
    expect(crossesOpening(v, path(null), 300)).toBe(true);
    expect(crossesOpening(v, path(300), 300)).toBe(false);
  });
});

describe('высота, стояк, схема', () => {
  const heat = () => free(free(onWall(onWall(room(), 'R1', 'radiator', 1500, 150), 'R2', 'radiator', 4000, 150), 'S1', 'riserHeat', 100, 100), 'S2', 'riserHeat', 4900, 100);
  const chains = (v: Variant) =>
    routes(v)
      .map((r) => r.attach.filter(Boolean).join('>'))
      .sort();
  it('без выбора — к каждому от ближайшего стояка, выбран общий — всё от него', () => {
    expect(chains(layPipes(heat(), 'heat')!)).toEqual(['S1>R1', 'S2>R2']);
    expect(chains(layPipes(setup(heat(), 'heat', { sourceId: 'S1' }), 'heat')!)).toEqual(['S1>R1>R2']);
    expect(chains(layPipes(setup(heat(), 'heat', { sourceId: 'S1', scheme: 'star' }), 'heat')!)).toEqual(['S1>R1', 'S1>R2']);
    // стояк удалили — снова ближайший
    expect(chains(layPipes(setup(heat(), 'heat', { sourceId: 'нет' }), 'heat')!)).toEqual(['S1>R1', 'S2>R2']);
  });
  it('на высоте выводов: труба идёт на своей высоте, подъёмов нет — и у стояка', () => {
    const v = layPipes(setup(heat(), 'heat', { level: 'port' }), 'heat')!;
    const [s] = routes(v);
    const [b] = routes(v, 'return');
    const z = (key: string) => {
      const p = v.points.R1;
      return Math.round(p.height + devicePorts(p).find((q) => q.key === key)!.z);
    };
    expect([s.levelHeight, b.levelHeight]).toEqual([z('supply'), z('return')]);
    expect(routeLength(v, s, DEFAULT_SETTINGS).vertical).toBeLessThan(1);
  });
  it('своя высота: обратка ниже подачи', () => {
    const v = layPipes(setup(heat(), 'heat', { level: 'custom', height: 400 }), 'heat')!;
    expect([routes(v)[0].levelHeight, routes(v, 'return')[0].levelHeight]).toEqual([400, 340]);
    expect(blocksOpening(v, routes(v)[0])).toBe(false);
  });
  it('меняется в предложении, записывается с «Проложить», одна отмена; «Не нужно» ничего не меняет', () => {
    load(heat());
    changePipeSetup('heat', { level: 'port' });
    changePipeSetup('heat', { path: 'corner' });
    expect(cur().pipeSetup).toBeUndefined();
    acceptPipes();
    expect(cur().pipeSetup?.heat).toEqual({ level: 'port', path: 'corner' });
    const n = Object.keys(cur().routes).length;
    changePipeSetup('heat', { path: undefined });
    declinePipes();
    expect(cur().pipeSetup?.heat).toEqual({ level: 'port', path: 'corner' });
    undo();
    expect([n, Object.keys(cur().routes).length]).toEqual([4, 0]);
    expect(cur().pipeSetup).toBeUndefined();
  });
  it('готовую трассу можно провести иначе; она остаётся, второй трубы туда нет', () => {
    load(free(onWall(room(), 'c', 'cold', 4500), 'RC', 'riserCold', 300, 3500));
    offerPipes();
    acceptPipes();
    const id = routes(cur())[0].id;
    repathRoute(id, 'direct');
    expect(cur().routes[id].points).toHaveLength(2);
    repathRoute(id, 'flip');
    const one = cur().routes[id].points[1];
    repathRoute(id, 'flip');
    expect(cur().routes[id].points[1]).not.toEqual(one);
    expect(cur().routes[id].attach.filter(Boolean)).toEqual(['RC', 'c']);
    expect(Object.keys(layPipes(cur(), 'cold')!.routes)).toEqual([id]);
    expect(pipeStatus(cur())[0].left).toBe(0);
  });
  it('настройки и «в пол» сохраняются в файле', () => {
    const p = createProject();
    const v = setup(onWall(room(), 'R', 'radiator', 2000, 150, { exit: 'floor' }), 'heat', { path: 'direct' });
    const back = getActiveVariant(parseProjectText(serializeProject({ ...p, variants: [{ ...v, id: p.variants[0].id }] })));
    expect([back.points.R.exit, back.pipeSetup]).toEqual(['floor', { heat: { path: 'direct' } }]);
  });
  it('трубы прибора в пол: обе до пола, рядом, перед стеной', () => {
    const v = onWall(room(), 'R', 'radiator', 2000, 150, { exit: 'floor' });
    const q = devicePorts(v.points.R);
    expect(q.map((k) => v.points.R.height + k.z)).toEqual([0, 0]);
    expect(Math.abs(q[0].x - q[1].x)).toBe(50);
    expect(portsText(v.points.R, String)).toBe('трубы в пол');
    const at = routeEnd(v, v.points.R, { system: 'heat' } as EngRoute, false);
    expect(at.y).toBeGreaterThan(30);
    expect(at.y).toBeLessThan(150);
  });
});

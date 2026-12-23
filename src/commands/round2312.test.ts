// Замечания 23.12.2026 (вечер): трубы радиатора — в бок ниши, отражение любых предметов, светильник не поверх окна, 3D — с того же места.
import { beforeEach, describe, expect, it } from 'vitest';
import { cabinetParts } from '../geometry/furniture/cabinetParts';
import { mirrorPatch, shapeSignature } from '../geometry/furniture/mirror';
import { getWarnings } from '../geometry/derived';
import { fixtureNeeds } from '../geometry/eng/fixtureNeeds';
import { openingUnder } from '../geometry/eng/openingClash';
import { paramGeom } from '../geometry/families';
import { cabinetOf } from '../model/cabinet';
import { CATALOG } from '../model/catalog';
import { addPoints, makePoint, routeEnd, wallHostAt } from '../model/eng';
import { createProject, createVariant, defaultNiche, defaultOpening, getActiveVariant } from '../model/factory';
import { addFurniture, addOpening, furnitureFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners } from '../model/ops';
import type { EngPoint, EngRoute, FurnitureItem, Variant } from '../model/types';
import { commitVariant, setSelection, useEditor } from '../store/editor';
import { placePoint } from '../tools/pointTool';
import { setViewMode } from '../ui/workspace';
import { canMirror, mirrorItems } from './cabinetActions';
import { movePointOffOpening } from './pointAlignActions';

const room = () =>
  addPolyline(
    createVariant(),
    rectangleCorners({ x: 0, y: 0 }, { x: 5000, y: 4000 }).map((point) => ({ point })),
    true,
    { thickness: 300, kind: 'bearing', alignment: 'right', height: 2700 },
  );
const load = (v: Variant) => {
  const p = createProject();
  useEditor.setState({ project: { ...p, variants: [{ ...v, id: p.variants[0].id }] }, pipeOffer: null, fixtureOffer: null, past: [], future: [], message: null, viewMode: '2d' });
};
const cur = () => getActiveVariant(useEditor.getState().project);
const hostAt = (v: Variant, x: number) => wallHostAt(v, { x, y: 0 }, 100)!;
beforeEach(() => useEditor.setState({ viewMode: '2d' }));

describe('радиатор в нише: трубы вбок', () => {
  const inNiche = (depth: number, exit: 'side' | 'open') => {
    const v0 = room();
    const { wallId, side, offset } = hostAt(v0, 2000).host;
    const v = addOpening(v0, { ...defaultNiche(), wallId, offset, width: 1200, height: 900, sill: 0, cut: { kind: 'recess', side, depth } }).variant;
    const h = hostAt(v, 2000);
    load(v);
    commitVariant('t', addPoints(cur(), [{ ...makePoint('radiator', h.pos, 0, h.host, 150, true), exit, id: 'R' }]));
    const p = cur().points.R;
    return { p, end: routeEnd(cur(), p, { system: 'heat' } as EngRoute, false) };
  };
  it('мелкая ниша — труба всё равно в её бок и внутри неё', () => {
    for (const depth of [50, 80, 100, 200]) {
      const { p, end } = inNiche(depth, 'side');
      expect(p.sideAt!.left + p.sideAt!.right).toBeCloseTo(1200);
      expect(end.y).toBeLessThan(-10);
      expect(end.y).toBeGreaterThan(-depth);
      expect(end.x).toBeCloseTo(2600);
    }
  });
  it('открыто к стояку — перед стеной, а не сквозь бок ниши', () => {
    for (const depth of [80, 200]) expect(inNiche(depth, 'open').end.y).toBeGreaterThan(10);
  });
});

describe('отражение', () => {
  const pieces = (f: FurnitureItem) => {
    const c = cabinetOf(f);
    // опоры радиусного торца — через две точки дуги, счёт от её начала: на вид то же
    return c ? cabinetParts(f, c).filter((p) => p.role !== 'leg') : (paramGeom(f)?.parts ?? []);
  };
  it('каждый предмет каталога отражается точно, дважды — как был', () => {
    const bad: string[] = [];
    let n = 0;
    for (const e of CATALOG) {
      const f = furnitureFromCatalog(e, { x: 0, y: 0 }, 0) as FurnitureItem;
      const patch = mirrorPatch(f);
      if (!patch || patch.sinkObj) continue;
      n++;
      const m = { ...f, ...patch };
      if (shapeSignature(pieces(m)) !== shapeSignature(pieces(f), true)) bad.push(`${e.type}: не зеркально`);
      const back = { ...m, ...mirrorPatch(m) };
      if (shapeSignature(pieces(back)) !== shapeSignature(pieces(f))) bad.push(`${e.type}: дважды`);
    }
    expect(n).toBeGreaterThan(20);
    expect(bad).toEqual([]);
  });
  it('стол с тумбой: тумба на другой стороне, место и поворот прежние; отмена возвращает', () => {
    const e = CATALOG.find((x) => {
      const f = furnitureFromCatalog(x, { x: 0, y: 0 }, 0) as FurnitureItem;
      return x.param?.family === 'table' && !!mirrorPatch(f);
    })!;
    expect(e).toBeTruthy();
    const f = { ...furnitureFromCatalog(e, { x: 2500, y: 2000 }, 90), id: 'T' } as FurnitureItem;
    load(addFurniture(room(), [f]));
    mirrorItems(['T']);
    const m = cur().furniture.T;
    expect([m.x, m.y, m.rotation]).toEqual([f.x, f.y, f.rotation]);
    expect(shapeSignature(pieces(m))).toBe(shapeSignature(pieces(f), true));
  });
  it('несколько предметов — вся расстановка зеркально', () => {
    const chair = CATALOG.find((x) => x.param?.family === 'chair')!;
    const mk = (id: string, x: number, r: number) => ({ ...furnitureFromCatalog(chair, { x, y: 2000 }, r), id }) as FurnitureItem;
    load(addFurniture(room(), [mk('a', 1000, 0), mk('b', 2000, 90)]));
    expect(canMirror(cur(), ['a', 'b'])).toBe(true);
    const [w, d] = [cur().furniture.a.width, cur().furniture.a.depth];
    mirrorItems(['a', 'b']);
    const { a, b } = cur().furniture;
    expect(a.x + 1000).toBeCloseTo(1000 - w / 2 + 2000 + d / 2);
    expect(b.x).toBeLessThan(a.x);
    expect(b.rotation).toBe(270);
  });
  it('ванна отражена — слив с другой стороны, горячая по-прежнему слева', () => {
    const e = CATALOG.find((x) => x.param?.family === 'bath')!;
    const f = furnitureFromCatalog(e, { x: 0, y: 0 }, 0) as FurnitureItem;
    const get = (g: FurnitureItem, k: string) => fixtureNeeds(g).find((n) => n.key === k)!.x;
    const m = { ...f, mirror: true as const };
    expect(get(m, 'drain')).toBe(-get(f, 'drain'));
    expect(get(m, 'hot')).toBeLessThan(get(m, 'cold'));
  });
});

describe('светильник у окна', () => {
  const withWindow = () => {
    const v = room();
    const { wallId, offset } = hostAt(v, 2500).host;
    return addOpening(v, { ...defaultOpening('window'), wallId, offset, width: 1200, height: 1400, sill: 850 }).variant;
  };
  it('новый — рядом с окном, а не поверх; Alt — где угодно', () => {
    load(withWindow());
    const e = { world: { x: 1920, y: 20 }, screen: { x: 0, y: 0 }, scale: 0.1, alt: false, shift: false, ctrl: false, touch: false, button: 0 } as never;
    const pl = placePoint(cur(), 'lightWall', e, null);
    const p = { ...makePoint('lightWall', pl.pos, 0, pl.host, 1800, true) } as EngPoint;
    expect(openingUnder(cur(), { ...p, host: p.host! })).toBeNull();
    expect(pl.pos.x).toBeLessThanOrEqual(1900 - 60);
    expect(placePoint(cur(), 'lightWall', { ...(e as object), alt: true } as never, null).pos.x).toBeCloseTo(1920);
  });
  it('стоит поверх края окна — замечание и «отодвинуть»; ниже подоконника — можно', () => {
    const v = withWindow();
    const h = hostAt(v, 1920);
    load(
      addPoints(v, [
        { ...makePoint('lightWall', h.pos, 0, h.host, 1800, true), id: 'L' },
        { ...makePoint('socket', h.pos, 0, h.host, 300, true), id: 'S' },
      ]),
    );
    const over = () => getWarnings(cur(), { comfort: 800, min: 600 }).filter((w) => w.key.startsWith('over-'));
    expect(over().map((w) => w.fix?.ids)).toEqual([['L']]);
    movePointOffOpening('L');
    expect(over()).toEqual([]);
  });
});

describe('3D — с того места, что на плане', () => {
  it('план сдвинули — новое место; не трогали — ракурс 3D прежний', () => {
    load(room());
    setSelection({ kind: 'none' });
    useEditor.setState({ view: { scale: 0.2, x: -100, y: -60 }, viewSize: { w: 1000, h: 800 } });
    setViewMode('3d');
    expect(useEditor.getState().view3d.from).toMatchObject({ x: 3000, y: 2300, h: 4000 });
    setViewMode('2d');
    setViewMode('3d');
    expect(useEditor.getState().view3d.from).toBeNull();
    setViewMode('2d');
    useEditor.setState({ view: { scale: 0.2, x: 0, y: -60 } });
    setViewMode('3d');
    expect(useEditor.getState().view3d.from?.x).toBe(2500);
  });
});

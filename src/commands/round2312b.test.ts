// Замечания 23.12.2026 (третий раунд): светильник сам уходит с окна, дверцы шкафов счётчиков, люк, экран ванны, петли холодильника.
import { describe, expect, it } from 'vitest';
import { buildScene, type Prism } from '../geometry/solids';
import { fridgeParts } from '../geometry/kitchen/fridgeSolid';
import { hasOpenStates } from '../geometry/furniture/openStates';
import { mirrorPatch } from '../geometry/furniture/mirror';
import { DEVICE_FORMS } from '../geometry/eng/deviceForms';
import { openingUnder } from '../geometry/eng/openingClash';
import { boxPolygon } from '../geometry/walls/boxes';
import { catalogEntry } from '../model/catalog';
import { POINT_CATALOG } from '../model/engCatalog';
import { addPoints, makePoint, wallHostAt } from '../model/eng';
import { createProject, createVariant, defaultLayers, defaultOpening, getActiveVariant } from '../model/factory';
import { fridgeHinge } from '../model/fridgeFit';
import { addFurniture, addOpening, furnitureFromCatalog, updateFurniture, updateOpening } from '../model/items';
import { addPolyline, rectangleCorners } from '../model/ops';
import { normalizeProject } from '../io/projectFile';
import type { DuctBox, EngPoint, FurnitureItem, Variant } from '../model/types';
import { commitVariant, useEditor } from '../store/editor';
import { placePoint } from '../tools/pointTool';
import { openable } from '../ui/view3dOpen';

const room = (thickness = 300) =>
  addPolyline(
    createVariant(),
    rectangleCorners({ x: 0, y: 0 }, { x: 5000, y: 4000 }).map((point) => ({ point })),
    true,
    { thickness, kind: 'bearing', alignment: 'right', height: 2700 },
  );
const load = (v: Variant) => {
  const p = createProject();
  useEditor.setState({ project: { ...p, variants: [{ ...v, id: p.variants[0].id }] }, pipeOffer: null, fixtureOffer: null, past: [], future: [], message: null, viewMode: '2d' });
};
const cur = () => getActiveVariant(useEditor.getState().project);
const hostAt = (v: Variant, x: number) => wallHostAt(v, { x, y: 0 }, 100)!;
const point = (v: Variant, type: string, x: number, height: number, extra: Partial<EngPoint> = {}): EngPoint => {
  const h = hostAt(v, x);
  return { ...makePoint(type, h.pos, 0, h.host, height, false), id: 'P', ...extra };
};
const layers = defaultLayers();
const scene = (v: Variant, deg = 0, ids?: string[], part?: 'rest' | 'furniture'): Prism[] =>
  buildScene(v, useEditor.getState().project.settings, {
    layers,
    ...(part ? { part } : {}),
    ...(deg ? { open: { doorAngle: deg, drawers: 1, hideFronts: false, ...(ids ? { ids: new Set(ids) } : {}) } } : {}),
  }).prisms;
const ofPoint = (ps: Prism[]) => ps.filter((q) => q.pick?.kind === 'points');
const reach = (ps: Prism[]) => Math.max(...ps.flatMap((q) => q.polygon.map((k) => k.y)));
const windowAt = (v: Variant, x: number) => {
  const { wallId, offset } = hostAt(v, x).host;
  return addOpening(v, { ...defaultOpening('window'), wallId, offset, width: 1200, height: 1400, sill: 800 }).variant;
};

describe('светильник поверх окна', () => {
  it('окно поставили на бра — бра встаёт рядом', () => {
    load(room());
    commitVariant('t', addPoints(cur(), [point(cur(), 'lightWall', 2300, 1500)]));
    commitVariant('окно', windowAt(cur(), 2000));
    const p = cur().points.P;
    expect(openingUnder(cur(), p as never)).toBeNull();
    expect(p.x).toBeGreaterThan(2600 + 59);
  });
  it('окно подвинули — тоже; поставленное поверх нарочно остаётся', () => {
    load(windowAt(room(), 1500));
    commitVariant('t', addPoints(cur(), [point(cur(), 'lightWall', 3000, 1500), { ...point(cur(), 'lightWall', 1500, 1500), id: 'A' }]));
    const o = Object.values(cur().openings)[0];
    expect(openingUnder(cur(), cur().points.A as never)).not.toBeNull();
    commitVariant('окно', updateOpening(cur(), o.id, { offset: o.offset + (hostAt(cur(), 2700).host.offset - hostAt(cur(), 1500).host.offset) }));
    expect(openingUnder(cur(), cur().points.P as never)).toBeNull();
  });
  it('проект прежней версии — при открытии, один раз', () => {
    load(room());
    const v = windowAt(cur(), 2000);
    const pr = { ...useEditor.getState().project, variants: [addPoints(v, [point(v, 'lightWall', 2580, 1500)])] };
    const over = (n: number) => {
      const x = getActiveVariant(normalizeProject({ ...pr, formatVersion: n } as never));
      return openingUnder(x, x.points.P as never);
    };
    expect(over(9)).toBeNull();
    expect(over(10)).not.toBeNull();
  });
});

describe('дверцы шкафов и щитов', () => {
  const boxes = ['panel', 'lvPanel', 'meterBox', 'waterBox', 'gasBox', 'hatch'];
  it('все виды открываются, внутри что-то есть; закрытый не выступает дальше рамки', () => {
    for (const type of boxes)
      for (const form of DEVICE_FORMS[type])
        for (const leaves of [1, 2] as const)
          for (const kind of ['handle', 'push', 'hidden'] as const) {
            load(room());
            commitVariant('t', addPoints(cur(), [point(cur(), type, 2500, 1200, { recess: 0, form: form.id, size: { ...form.size }, door: { leaves, kind } })]));
            const [shut, open] = [ofPoint(scene(cur())), ofPoint(scene(cur(), 90))];
            expect(reach(shut)).toBeLessThanOrEqual(kind === 'hidden' ? 5.01 : 21);
            expect(reach(open)).toBeGreaterThan((form.size.width / leaves) * 0.7);
            expect(open.length).toBeGreaterThan(shut.length);
            for (const q of open) {
              expect(q.z1).toBeGreaterThan(q.z0);
              expect(q.polygon.every((k) => Number.isFinite(k.x) && k.y > -290)).toBe(true);
            }
          }
  });
  it('стена под утопленным шкафом вырезана', () => {
    load(room());
    commitVariant('t', addPoints(cur(), [point(cur(), 'waterBox', 2500, 1200, { recess: 0 })]));
    const inWall = scene(cur()).filter(
      (q) => q.kind === 'wall' && q.z0 < 1200 && q.z1 > 1200 && q.polygon.some((k) => k.x < 2500) && q.polygon.some((k) => k.x > 2500) && q.polygon.every((k) => k.y < 1),
    );
    expect(inWall.length).toBeGreaterThan(0);
    expect(Math.max(...inWall.flatMap((q) => q.polygon.map((k) => k.y)))).toBeLessThan(-100);
  });
  it('кнопка: у выбранного шкафа; рисуется вместе с мебелью', () => {
    load(room());
    commitVariant('t', addPoints(cur(), [point(cur(), 'waterBox', 2500, 1200, { recess: 0 }), { ...point(cur(), 'lightWall', 1000, 1500), id: 'L' }]));
    expect(openable(cur(), ['P', 'L'])).toEqual(['P']);
    expect(reach(ofPoint(scene(cur(), 90, ['X'])).filter((q) => q.pick!.kind === 'points' && (q.pick as { id: string }).id === 'P'))).toBeLessThan(30);
    expect(ofPoint(scene(cur(), 0, undefined, 'rest')).every((q) => (q.pick as { id: string }).id === 'L')).toBe(true);
    expect(ofPoint(scene(cur(), 0, undefined, 'furniture')).every((q) => (q.pick as { id: string }).id === 'P')).toBe(true);
  });
});

describe('люк на коробе', () => {
  it('встаёт на сторону короба, едет за ним, короб прорезан', () => {
    const box = { id: 'B', name: 'Короб', shape: 'rect', x: 250, y: 3700, rotation: 0, width: 500, depth: 600, points: [], height: null } as DuctBox;
    load({ ...room(), boxes: { B: box } });
    expect(POINT_CATALOG.some((t) => t.type === 'hatch' && !t.hidden)).toBe(true);
    const pl = placePoint(cur(), 'hatch', { world: { x: 540, y: 3650 }, alt: false } as never, null);
    expect(pl.onBox?.id).toBe('B');
    commitVariant('t', addPoints(cur(), [{ ...makePoint('hatch', pl.pos, pl.rotation, null, 500, false), id: 'P', recess: 0, onBox: pl.onBox }]));
    expect(cur().points.P.x).toBeCloseTo(500);
    expect(cur().points.P.recess).toBe(100);
    const bodies = scene(cur()).filter((q) => q.kind === 'box');
    expect(bodies.length).toBe(3);
    expect(Math.max(...ofPoint(scene(cur(), 90)).flatMap((q) => q.polygon.map((k) => k.x)))).toBeGreaterThan(700);
    commitVariant('короб', { ...cur(), boxes: { B: { ...box, x: 350 } } });
    expect(cur().points.P.x).toBeCloseTo(600);
    expect(boxPolygon(cur().boxes.B).length).toBe(4);
  });
});

describe('экран ванны с люком', () => {
  const bath = (v: Record<string, string | number | boolean>): FurnitureItem => {
    const f = { ...furnitureFromCatalog(catalogEntry('bath')!, { x: 2500, y: 400 }, 0), id: 'F' };
    return { ...f, param: { ...(f.param ?? catalogEntry('bath')!.param!), v } } as FurnitureItem;
  };
  it('открывается от общей кнопки; без люка — нечего открывать', () => {
    expect(hasOpenStates(bath({}))).toBe(false);
    for (const hatch of ['one', 'two'])
      for (const hatchDoor of ['push', 'handle', 'hidden']) {
        const f = bath({ hatch, hatchDoor });
        const v = addFurniture(room(), [f]);
        load(v);
        expect(openable(cur(), ['F'])).toEqual(['F']);
        const front = f.y + f.depth / 2;
        const mine = (ps: Prism[]) => ps.filter((q) => q.pick?.kind === 'furniture');
        expect(reach(mine(scene(cur())))).toBeLessThan(front + 20);
        expect(reach(mine(scene(cur(), 90)))).toBeGreaterThan(front + 150);
      }
  });
});

describe('холодильник', () => {
  const fridge = () => ({ ...furnitureFromCatalog(catalogEntry('fridge')!, { x: 2500, y: 400 }, 0), id: 'F' });
  it('петли меняются и отражаются', () => {
    const f = fridge();
    expect(fridgeHinge(undefined, f)).toBe('right');
    expect(fridgeHinge(undefined, { ...f, doorHinge: 'left' })).toBe('left');
    expect(mirrorPatch(f)).toEqual({ doorHinge: 'left' });
    load(addFurniture(room(), [f]));
    const side = () => {
      const xs = scene(cur(), 90)
        .filter((q) => q.pick?.kind === 'furniture' && q.pick.part === 'fridge:door')
        .flatMap((q) => q.polygon.map((k) => k.x));
      return Math.sign((Math.min(...xs) + Math.max(...xs)) / 2 - 2500);
    };
    const was = side();
    commitVariant('t', updateFurniture(cur(), ['F'], { doorHinge: 'left' }));
    expect(side()).toBe(-was);
  });
  it('закрыт — в своём габарите, открыт — видны полки и ящики', () => {
    const f = fridge();
    for (const hinge of ['left', 'right'] as const) {
      const shut = fridgeParts(f, hinge, 0);
      expect(shut.some((p) => p.key === 'fridge:inside')).toBe(false);
      expect(Math.max(...shut.filter((p) => p.key !== 'fridge:handle').flatMap((p) => p.poly.map((q) => q.y)))).toBeCloseTo(f.depth / 2);
      expect(fridgeParts(f, hinge, 90).filter((p) => p.key === 'fridge:inside').length).toBeGreaterThan(10);
    }
  });
});

describe('дверцы техники', () => {
  it('открываются у всей техники с дверцей; закрытая — в своём габарите', () => {
    for (const type of ['washer', 'dryer', 'dishwasher', 'stove', 'ovenBuiltIn', 'oven', 'microwave', 'microwaveBuiltIn'].filter((t) => catalogEntry(t))) {
      const f = { ...furnitureFromCatalog(catalogEntry(type)!, { x: 2500, y: 400 }, 0), id: 'F' };
      load(addFurniture(room(), [f]));
      expect(openable(cur(), ['F']), type).toEqual(['F']);
      const front = f.y + f.depth / 2;
      const mine = (deg: number) => scene(cur(), deg).filter((q) => q.pick?.kind === 'furniture');
      expect(reach(mine(0)), type).toBeLessThan(front + 41);
      expect(reach(mine(90)), type).toBeGreaterThan(front + 200);
      for (const q of mine(90)) expect(q.z1, type).toBeGreaterThan(q.z0);
    }
  });
});

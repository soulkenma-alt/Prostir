// Трубы и подводки в 3D не проходят друг через друга; обратка — с синими кольцами; шнур — только у кого включили (23.12.2026).
import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { createProject, getActiveVariant } from '../../model/factory';
import { pointType, RETURN_RING, SYSTEM_COLORS } from '../../model/engCatalog';
import { addPoints, addRoute } from '../../model/eng';
import { addFurniture, furnitureFromCatalog } from '../../model/items';
import { addPolyline, rectangleCorners } from '../../model/ops';
import type { EngRoute, EngSystem, FurnitureItem, Point, Variant } from '../../model/types';
import { convexOverlap } from '../furniture/furniture';
import { buildScene, type Prism } from '../solids';
import { withFixturePoints } from './fixturePoints';
import { hookups } from './hookups';
import { routeLevels } from './pipeLevels';
import { layPipes, type PipeSystem } from './pipes';

const project = createProject();
const room = addPolyline(
  getActiveVariant(project),
  rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
  true,
  { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 },
);
const route = (id: string, system: EngSystem, points: Point[], more: Partial<EngRoute> = {}): EngRoute =>
  ({ id, system, points, attach: points.map(() => null), level: 'floor', auto: false, ...more }) as EngRoute;
const scene = (v: Variant) => buildScene(v, project.settings, { layers: project.layers, part: 'rest' }).prisms;
const meet = (a: Prism, b: Prism, eps = 0.5) => a.z0 < b.z1 - 0.5 && a.z1 > b.z0 + 0.5 && convexOverlap(a.polygon, b.polygon, eps);

/** Ванная: раковина, унитаз, ванна, машина; стояки в углу. */
function bathroom(): Variant {
  const item = (type: string, x: number, y = 0, rot = 0): FurnitureItem => {
    const f = furnitureFromCatalog(catalogEntry(type)!, { x, y: 0 }, rot);
    return { ...f, y: y || f.depth / 2 + 50 };
  };
  const items = [item('vanity', 900), item('toilet', 1900), item('washer', 2700)];
  let v = withFixturePoints(
    addFurniture(room, items),
    items.map((f) => f.id),
  ).variant;
  const at = (type: string, x: number, y: number) => ({ id: type, type, x, y, rotation: 0, height: pointType(type)!.height });
  v = addPoints(v, [at('riserCold', 150, 2850), at('riserHot', 260, 2850), at('riserDrain', 420, 2830)] as never);
  for (const s of ['drain', 'cold', 'hot'] as PipeSystem[]) v = layPipes(v, s) ?? v;
  return v;
}

describe('трубы не накладываются', () => {
  it('пересеклись на плане — одна над другой; не пересекаются — уровень прежний', () => {
    const cross = [
      route('c', 'cold', [
        { x: 500, y: 1000 },
        { x: 3000, y: 1000 },
      ]),
      route('h', 'hot', [
        { x: 1500, y: 300 },
        { x: 1500, y: 2500 },
      ]),
    ];
    const v = cross.reduce(addRoute, room);
    const z = routeLevels(v, project.settings);
    expect(z.get('c')).toBe(project.settings.routeFloorLevel);
    expect(z.get('h')! - z.get('c')!).toBeGreaterThanOrEqual(22);
    const apart = [
      cross[0],
      route('h', 'hot', [
        { x: 500, y: 1100 },
        { x: 3000, y: 1100 },
      ]),
    ].reduce(addRoute, room);
    expect(routeLevels(apart, project.settings).get('h')).toBe(project.settings.routeFloorLevel);
  });
  it('под потолком расходятся вниз, канализация — в самом низу', () => {
    const v = [
      route(
        'v',
        'cold',
        [
          { x: 500, y: 1000 },
          { x: 3000, y: 1000 },
        ],
        { level: 'ceiling' },
      ),
      route(
        'w',
        'hot',
        [
          { x: 1500, y: 300 },
          { x: 1500, y: 2500 },
        ],
        { level: 'ceiling' },
      ),
      route('d', 'drain', [
        { x: 500, y: 500 },
        { x: 3000, y: 500 },
      ]),
      route('c', 'cold', [
        { x: 800, y: 300 },
        { x: 800, y: 700 },
      ]),
    ].reduce(addRoute, room);
    const z = routeLevels(v, project.settings);
    expect(z.get('w')!).toBeLessThan(z.get('v')!);
    expect(z.get('c')!).toBeGreaterThan(z.get('d')! + 25);
  });
  it('ванная с проложенными трубами: трубы, сифон и шланги друг друга не пересекают', () => {
    const v = bathroom();
    expect(Object.keys(v.routes).length).toBeGreaterThanOrEqual(3);
    const pipes = scene(v).filter((p) => p.pick?.kind === 'route');
    const sys = (p: Prism) => v.routes[(p.pick as { id: string }).id].system;
    const bad = new Set<string>();
    for (const a of pipes) for (const b of pipes) if (sys(a) < sys(b) && meet(a, b)) bad.add(`${sys(a)} × ${sys(b)}`);
    const hs = hookups(v, project.settings).filter((h) => !h.cordOf);
    const solid = (h: (typeof hs)[number]) => h.parts.map((q) => ({ polygon: q.poly, z0: q.z0, z1: q.z1 }) as Prism);
    for (const h of hs) {
      for (const p of pipes) if (!v.routes[(p.pick as { id: string }).id].attach.includes(h.pointId!) && solid(h).some((q) => meet(q, p))) bad.add(`${h.system} подводка × труба ${sys(p)}`);
      for (const o of hs) if (o !== h && solid(h).some((q) => solid(o).some((w) => meet(q, w)))) bad.add(`${h.system} × ${o.system} подводки`);
    }
    expect([...bad]).toEqual([]);
  });
});

describe('обратка и шнуры', () => {
  it('обратка отопления: труба и стояк — цветом отопления с синими кольцами', () => {
    const v = addPoints(
      addRoute(
        room,
        route(
          'b',
          'heat',
          [
            { x: 500, y: 1000 },
            { x: 3000, y: 1000 },
          ],
          { line: 'return' },
        ),
      ),
      [{ id: 'r', type: 'riserHeatBack', x: 500, y: 2000, rotation: 0, height: 0 }] as never,
    );
    for (const kind of ['route', 'points']) {
      const colors = new Set(scene(v).flatMap((p) => (p.pick?.kind === kind ? [p.color] : [])));
      expect(colors, kind).toEqual(new Set([SYSTEM_COLORS.heat, RETURN_RING]));
    }
  });
  it('шнур питания по умолчанию скрыт, включается у прибора', () => {
    const v = bathroom();
    const washer = Object.values(v.furniture).find((f) => f.type === 'washer')!;
    const cords = (x: Variant) => scene(x).filter((p) => p.pick?.kind === 'furniture' && p.pick.cord).length;
    expect(cords(v)).toBe(0);
    expect(cords({ ...v, furniture: { ...v.furniture, [washer.id]: { ...washer, cord: true } } })).toBeGreaterThan(0);
  });
});

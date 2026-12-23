// Замечание 23.12.2026: трубы радиатора в боковую стену и открыто к стояку; «Показать, как провести трубы» всегда отвечает.
import { beforeEach, describe, expect, it } from 'vitest';
import { devicePorts } from '../geometry/eng/devicePorts';
import { routeZ } from '../geometry/eng/eng';
import { sideWalls } from '../geometry/eng/sideWall';
import { buildScene } from '../geometry/solids';
import { addPoints, makePoint, routeEnd, routePoints, wallHostAt } from '../model/eng';
import { createProject, createVariant, defaultNiche, DEFAULT_SETTINGS, getActiveVariant } from '../model/factory';
import { addBox, addOpening } from '../model/items';
import { addPolyline, moveNodes, rectangleCorners } from '../model/ops';
import { nicheOf } from '../model/pointNiche';
import { pointBox } from '../model/pointSize';
import type { EngPoint, EngRoute, Variant } from '../model/types';
import { commitVariant, useEditor } from '../store/editor';
import { acceptPipes, offerPipes, pipesOffered, repathRoute, setExit } from './pipeActions';

const room = () =>
  addPolyline(
    createVariant(),
    rectangleCorners({ x: 0, y: 0 }, { x: 5000, y: 4000 }).map((point) => ({ point })),
    true,
    { thickness: 300, kind: 'bearing', alignment: 'right', height: 2700 },
  );
const rad = (v: Variant, x: number, more: Partial<EngPoint> = {}): Variant => {
  const h = wallHostAt(v, { x, y: 0 }, 100)!;
  return addPoints(v, [{ ...makePoint('radiator', h.pos, 0, h.host, 150, true), ...more, id: 'R' }]);
};
const free = (v: Variant, id: string, type: string, x: number, y: number): Variant => addPoints(v, [{ ...makePoint(type, { x, y }, 0, null, 0, true), id }]);
const load = (v: Variant) => {
  const p = createProject();
  useEditor.setState({ project: { ...p, variants: [{ ...v, id: p.variants[0].id }] }, pipeOffer: null, past: [], future: [], message: null });
};
const cur = () => getActiveVariant(useEditor.getState().project);
const routes = () => Object.values(cur().routes);
beforeEach(() => useEditor.setState({ pipeOffer: null, fixtureOffer: null }));

describe('в боковую стену', () => {
  it('трубы доходят до боковой стены, сторона — по выводам', () => {
    load(rad(room(), 1000));
    setExit(cur().points.R, 'side');
    expect(cur().points.R.sideAt).toEqual({ left: 1000, right: 4000 });
    expect(devicePorts(cur().points.R).map((q) => q.x)).toEqual([4000, 4000]);
    commitVariant('t', { ...cur(), points: { R: { ...cur().points.R, portSide: 'left' } } });
    const p = cur().points.R;
    expect(devicePorts(p).map((q) => q.x)).toEqual([-1000, -1000]);
    const end = routeEnd(cur(), p, { system: 'heat' } as EngRoute, false);
    expect(end.x).toBeCloseTo(0);
    expect(end.y).toBeGreaterThan(30);
  });
  it('стену передвинули — расстояние пересчиталось; короб на пути — до короба', () => {
    load(rad(room(), 1000, { exit: 'side' }));
    const right = Object.values(cur().nodes).filter((n) => n.x === 5000);
    commitVariant('t', moveNodes(cur(), Object.fromEntries(right.map((n) => [n.id, { x: 4500, y: n.y }]))));
    expect(cur().points.R.sideAt?.right).toBe(3500);
    const v = addBox(cur(), { name: 'Короб', shape: 'rect', x: 4300, y: 200, rotation: 0, width: 400, depth: 400, points: [], height: null }).variant;
    expect(sideWalls(v, v.points.R)!.right).toBeCloseTo(3100);
  });
  it('в нише — до её бока', () => {
    const v0 = room();
    const { wallId, side, offset } = wallHostAt(v0, { x: 2000, y: 0 }, 100)!.host;
    const niche = addOpening(v0, { ...defaultNiche(), wallId, offset, width: 1200, height: 900, sill: 0, cut: { kind: 'recess', side, depth: 200 } }).variant;
    const v = rad(niche, 1900, { height: 400 });
    expect(nicheOf(v, v.points.R)).not.toBeNull();
    const s = sideWalls(v, v.points.R)!;
    expect(s.left + s.right).toBeCloseTo(1200);
    expect(s.left).toBeCloseTo(500);
  });
  it('дальняя труба идёт под прибором, а не сквозь него', () => {
    for (const connection of ['diagonal', 'saddle', 'bottom', 'center'] as const)
      for (const exit of ['side', 'open'] as const) {
        const p = rad(room(), 2000, { connection, exit, sideAt: { left: 2000, right: 3000 } }).points.R;
        const { w, lo } = pointBox(p);
        const [a, b] = devicePorts(p);
        for (const q of [a, b]) if (q.fx < w / 2) expect(q.z + 9).toBeLessThanOrEqual(lo);
        expect(Math.abs(a.z - b.z)).toBeGreaterThanOrEqual(20);
        expect(p.height + Math.min(a.z, b.z)).toBeGreaterThan(9);
      }
  });
});

describe('открыто к стояку', () => {
  it('выводы — со стороны стояка, трубы прямые, на высоте патрубков, сразу показаны', () => {
    load(free(free(rad(room(), 3000), 'S', 'riserHeat', 300, 80), 'B', 'riserHeatBack', 200, 80));
    setExit(cur().points.R, 'open');
    const p = cur().points.R;
    expect(p.portSide).toBe('left');
    expect(useEditor.getState().pipeOffer?.systems).toEqual(['heat']);
    acceptPipes();
    expect(routes()).toHaveLength(2);
    const ports = devicePorts(p);
    for (const r of routes()) {
      const q = ports[r.line ? 1 : 0];
      expect(routeZ(r, DEFAULT_SETTINGS)).toBe(Math.round(p.height + q.z));
      expect(r.attach.filter(Boolean)).toEqual([r.line ? 'B' : 'S', 'R']);
      const pts = routePoints(cur(), r);
      expect(pts.length).toBeLessThanOrEqual(3);
      // вдоль стены прибора
      expect(pts[pts.length - 2].y).toBeCloseTo(pts[pts.length - 1].y);
    }
  });
  it('стояк у другой стены — вдоль стен, а не посреди комнаты', () => {
    // проекция стояка — у самого радиатора: прямая прошла бы через всю комнату
    for (const [x, y] of [
      [80, 3900],
      [2400, 3900],
    ]) {
      load(free(rad(room(), 3000), 'S', 'riserHeat', x, y));
      setExit(cur().points.R, 'open');
      const { next, routes: list } = pipesOffered(cur(), useEditor.getState().pipeOffer)!;
      expect(list).toHaveLength(2);
      for (const r of list) {
        const pts = routePoints(next, r);
        const nearWall = (q: { x: number; y: number }) => Math.min(q.x, 5000 - q.x, q.y, 4000 - q.y) < 200;
        pts.slice(1).forEach((q, i) => expect(nearWall({ x: (q.x + pts[i].x) / 2, y: (q.y + pts[i].y) / 2 })).toBe(true));
      }
    }
  });
});

describe('«Показать, как провести трубы»', () => {
  it('трубы поправлены вручную — предлагает заменить, отказ ничего не меняет', () => {
    load(free(rad(room(), 3000), 'S', 'riserHeat', 80, 3900));
    offerPipes(['heat'], undefined, 'R');
    acceptPipes();
    const was = routes().map((r) => r.id);
    was.forEach((id) => repathRoute(id, 'direct'));
    offerPipes(['heat'], undefined, 'R');
    expect(useEditor.getState().pipeOffer?.replace).toBe(true);
    expect(routes().map((r) => r.id)).toEqual(was);
    acceptPipes();
    expect(routes()).toHaveLength(2);
    expect(routes().some((r) => was.includes(r.id))).toBe(false);
  });
  it('в 3D предложенные трубы есть в сцене', () => {
    load(free(rad(room(), 3000), 'S', 'riserHeat', 80, 3900));
    offerPipes(['heat'], undefined, 'R');
    const { next } = pipesOffered(cur(), useEditor.getState().pipeOffer)!;
    const count = (v: Variant) => buildScene(v, DEFAULT_SETTINGS, { layers: useEditor.getState().project.layers }).prisms.filter((q) => q.pick?.kind === 'route').length;
    expect([count(cur()), count(next) > 0]).toEqual([0, true]);
  });
});

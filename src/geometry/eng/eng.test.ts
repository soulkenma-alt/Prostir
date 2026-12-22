import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, createVariant } from '../../model/factory';
import { addPoints, makePoint, pointPos, wallHostAt } from '../../model/eng';
import { addCountertop } from '../../model/countertops';
import { addPolyline, deleteWalls, rectangleCorners, splitWallAt, translateWalls, type WallProps } from '../../model/ops';
import { normalizeProject } from '../../io/projectFile';
import type { EngRoute, Variant } from '../../model/types';
import { makeCountertop } from '../kitchen/countertop';
import { samplePath } from '../spline';
import { autoRoute, contextHeight, groupStats, pointTieDims, routeLength } from './eng';

const bearingIn: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };

function room(): Variant {
  return addPolyline(
    createVariant(),
    rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
    true,
    bearingIn,
  );
}
const topWall = (v: Variant) => Object.values(v.walls).find((w) => v.nodes[w.startNodeId].y === 0 && v.nodes[w.endNodeId].y === 0)!;

function socketOnTop(v: Variant, x: number) {
  const h = wallHostAt(v, { x, y: 50 }, 300)!;
  const p = makePoint('socket', h.pos, 0, h.host, 300, false);
  return { v: addPoints(v, [p]), p };
}

describe('инженерия', () => {
  it('розетка встаёт на внутреннюю грань стены и едет вместе со стеной', () => {
    const { v, p } = socketOnTop(room(), 1000);
    const pos = pointPos(v, p);
    expect(pos.y).toBeCloseTo(0);
    expect(pos.x).toBeCloseTo(1000);
    const moved = translateWalls(v, [topWall(v).id], { x: 0, y: -300 });
    expect(pointPos(moved, moved.points[p.id]).y).toBeCloseTo(-300);
  });

  it('при делении стены точка остаётся на месте, при удалении — становится свободной', () => {
    const { v, p } = socketOnTop(room(), 1000);
    const split = splitWallAt(v, topWall(v).id, { x: 2500, y: 0 }).variant;
    const q = split.points[p.id];
    expect(q.host).not.toBeNull();
    expect(pointPos(split, q).x).toBeCloseTo(1000);
    const del = deleteWalls(v, [topWall(v).id]);
    expect(del.points[p.id].host).toBeNull();
    expect(del.points[p.id].x).toBeCloseTo(1000);
  });

  it('привязка к углам: расстояния до концов грани', () => {
    const { v, p } = socketOnTop(room(), 1000);
    const td = pointTieDims(v, p)!;
    expect(td.toStart + td.toEnd).toBeCloseTo(4000);
    expect(Math.min(td.toStart, td.toEnd)).toBeCloseTo(1000);
  });

  it('длина трассы: план + спуски с потолка к точкам + запас', () => {
    const { v, p } = socketOnTop(room(), 1000);
    const panel = makePoint('panel', { x: 3000, y: 0 }, 0, wallHostAt(v, { x: 3000, y: 10 }, 300)!.host, 1700, false);
    const v2 = addPoints(v, [panel]);
    const r: EngRoute = { id: 'r', system: 'power', points: [pointPos(v2, panel), pointPos(v2, p)], attach: [panel.id, p.id], level: 'ceiling' };
    const s = { ...DEFAULT_SETTINGS, routeReserve: 10 };
    const L = routeLength(v2, r, s);
    expect(L.plan).toBeCloseTo(2000);
    // потолок 2700 − 150 = 2550: к щитку 850, к розетке 2250
    expect(L.vertical).toBeCloseTo(850 + 2250);
    expect(L.total).toBeCloseTo((2000 + 3100) * 1.1);
  });

  it('розетка над столешницей — 1100, иначе 300', () => {
    const v = addCountertop(room(), makeCountertop('c', rectangleCorners({ x: 0, y: 0 }, { x: 2000, y: 620 })));
    expect(contextHeight(v, 'socket', { x: 1000, y: 0 }, DEFAULT_SETTINGS).height).toBe(1100);
    expect(contextHeight(v, 'socket', { x: 3000, y: 0 }, DEFAULT_SETTINGS).height).toBe(300);
    expect(contextHeight(v, 'switch1', { x: 1000, y: 0 }, DEFAULT_SETTINGS).height).toBe(900);
  });

  it('автотрасса проходит через все точки и привязана к ним', () => {
    let v = room();
    const a = socketOnTop(v, 1000);
    v = a.v;
    const b = socketOnTop(v, 2500);
    v = b.v;
    const panel = makePoint('panel', { x: 3800, y: 2000 }, 0, null, 1700, false);
    v = addPoints(v, [panel]);
    const path = autoRoute(v, panel, [v.points[a.p.id], v.points[b.p.id]], true);
    expect(path.attach.filter(Boolean)).toEqual([panel.id, b.p.id, a.p.id]);
    for (let i = 0; i + 1 < path.points.length; i++) {
      const d = path.points[i + 1];
      const c = path.points[i];
      expect(Math.abs(d.x - c.x) < 1e-6 || Math.abs(d.y - c.y) < 1e-6).toBe(true);
    }
  });

  it('мощность группы и перегруз', () => {
    let v = room();
    v = { ...v, groups: { g: { id: 'g', name: 'Кухня', breaker: 16, curve: 'C', rcd: 30, cable: 2.5, color: '#000' } }, groupOrder: ['g'] };
    const p1 = { ...makePoint('socketPower', { x: 0, y: 0 }, 0, null, 600, false), groupId: 'g' };
    v = addPoints(v, [p1]);
    const st = groupStats(v, 'g', DEFAULT_SETTINGS);
    expect(st.power).toBe(7000);
    expect(st.overload).toBe(true);
  });

  it('файл версии 4 открывается без инженерии', () => {
    const p = normalizeProject({ formatVersion: 4, variants: [{ id: 'v', nodes: {}, walls: {} }] });
    expect(p.variants[0].points).toEqual({});
    expect(p.layers.electric.visible).toBe(true);
  });
});

describe('вид трассы', () => {
  it('автотрасса по умолчанию идёт напрямую от точки к точке, без изломов', () => {
    let v = room();
    const a = socketOnTop(v, 1000);
    v = a.v;
    const panel = makePoint('panel', { x: 3800, y: 2000 }, 0, null, 1700, false);
    v = addPoints(v, [panel]);
    const path = autoRoute(v, panel, [v.points[a.p.id]]);
    expect(path.points).toHaveLength(2);
    expect(path.attach).toEqual([panel.id, a.p.id]);
  });

  it('кривая проходит через вершины и длиннее ломаной ненамного', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1000 },
    ];
    const path = samplePath(pts, false, true);
    for (const p of pts) expect(path.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-6)).toBe(true);
    expect(path.length).toBeGreaterThan(pts.length);
    const v = createVariant();
    const line: EngRoute = { id: 'r', system: 'power', points: pts, attach: [null, null, null], level: 'floor' };
    const Ll = routeLength(v, line, DEFAULT_SETTINGS).plan;
    const Lc = routeLength(v, { ...line, shape: 'curve' }, DEFAULT_SETTINGS).plan;
    expect(Ll).toBeCloseTo(2000);
    expect(Lc).toBeGreaterThan(1500);
    expect(Lc).toBeLessThan(2200);
  });
});

describe('щиток: модули и список групп', () => {
  it('ввод 4 модуля, автомат — 1, дифавтомат — 2; бокс с запасом; таблица через «;»', async () => {
    const { addGroup, updateGroup } = await import('../../model/eng');
    const { groupRows, groupTableText, panelModules } = await import('./eng');
    let v = createVariant();
    const a = addGroup(v, 'Свет');
    v = a.variant;
    const b = addGroup(v, 'Розетки; кухня');
    v = updateGroup(b.variant, b.id, { rcd: 30 });
    const m = panelModules(v);
    expect(m).toEqual({ input: 4, groups: 3, total: 7, box: 9 });
    const rows = groupRows(v, DEFAULT_SETTINGS);
    expect(rows.map((r) => r.name)).toEqual(['Свет', 'Розетки; кухня']);
    const csv = groupTableText(rows, ';').split('\n');
    expect(csv.length).toBe(3);
    expect(csv[2]).toContain('"Розетки; кухня"');
    expect(csv[2]).toContain('30 мА');
  });
});

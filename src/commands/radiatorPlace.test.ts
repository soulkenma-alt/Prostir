// Радиатор под окном и в нише, счётчики и щиты, подписи приборов (22.12.2026).
import { describe, expect, it } from 'vitest';
import { getDerived } from '../geometry/derived';
import { frameClashes } from '../geometry/eng/frameClash';
import { planSpots } from '../geometry/eng/planSpots';
import { pointParts } from '../geometry/eng/pointSolids';
import { radiatorIssue, radiatorSpot } from '../geometry/eng/radiatorPlace';
import { checkPlan } from '../geometry/furniture/clearance';
import { pointType } from '../model/engCatalog';
import { addPoints, makePoint, pointPos } from '../model/eng';
import { createVariant, defaultNiche, defaultOpening } from '../model/factory';
import { addOpening } from '../model/items';
import { KEY_OFF, keyLines } from '../model/lightSwitch';
import { addPolyline, rectangleCorners } from '../model/ops';
import { nicheOf } from '../model/pointNiche';
import { pointFrame } from '../model/socketBlock';
import { pointBody } from '../model/pointLook';
import type { EngPoint, Variant } from '../model/types';
import { ENG_GROUPS } from '../ui/EngTree';
import { fitRadiator } from './radiatorActions';

/** Комната 4 × 3 м; в верхней стене окно (низ sill) и, если задано, ниша под ним высотой niche. */
function room(sill = 800, niche = 0) {
  let v = addPolyline(
    createVariant(),
    rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
    true,
    { thickness: 400, kind: 'bearing', alignment: 'right', height: 2700 },
  );
  const wallId = Object.values(v.walls).find((x) => v.nodes[x.startNodeId].y === 0 && v.nodes[x.endNodeId].y === 0)!.id;
  const side = (['min', 'max'] as const).find((s) => pointPos(v, { host: { wallId, side: s, offset: 2000 } } as EngPoint).rotation === 0)!;
  v = addOpening(v, { ...defaultOpening('window'), wallId, offset: 2000, width: 1400, sill }).variant;
  if (niche) v = addOpening(v, { ...defaultNiche(), wallId, offset: 2000, width: 1200, height: niche, sill: 0, cut: { kind: 'recess', side, depth: 150 } }).variant;
  const rad = (offset: number, height: number, h = 580): Variant =>
    addPoints(v, [{ ...makePoint('radiator', { x: 0, y: 0 }, 0, { wallId, side, offset }, height, false), id: 'R', size: { width: 600, height: h } }]);
  return { v, wallId, side, rad };
}

describe('радиатор под окном', () => {
  it('выше подоконника — критичное замечание с исправлением; встаёт по центру окна под подоконник', () => {
    const v = room().rad(1900, 300);
    const w = checkPlan(v, getDerived(v).geom, { comfort: 800, min: 600 }).find((x) => x.key === 'rad-R')!;
    expect(w.level).toBe('critical');
    expect(w.fix).toMatchObject({ kind: 'radiator', ids: ['R'] });
    const r = fitRadiator(v, 'R');
    if (!r || 'maxHeight' in r) throw new Error('должен встать');
    // низ подоконника 780: 100 мм снизу и 100 мм сверху
    expect([r.height, r.top]).toEqual([100, 680]);
    expect(r.v.points.R.host!.offset).toBeCloseTo(2000);
    expect(radiatorIssue(r.v, r.v.points.R)).toBeNull();
  });
  it('ниша ниже прибора — увеличивается до подоконника, прибор внутри неё', () => {
    const v = room(800, 550).rad(2000, 300);
    expect(radiatorIssue(v, v.points.R)).not.toBeNull();
    const r = fitRadiator(v, 'R');
    if (!r || 'maxHeight' in r) throw new Error('должен встать');
    expect(r.nicheGrown).toBe(true);
    const o = Object.values(r.v.openings).find((x) => x.kind === 'hole')!;
    expect(o.sill + o.height).toBe(780);
    expect(nicheOf(r.v, r.v.points.R)).toBeTruthy();
    expect(radiatorIssue(r.v, r.v.points.R)).toBeNull();
  });
  it('ниша подходит — не меняется', () => {
    const v = room(800, 780).rad(1900, 300);
    const r = fitRadiator(v, 'R');
    if (!r || 'maxHeight' in r) throw new Error('должен встать');
    expect(r.nicheGrown).toBe(false);
    expect(r.v.openings).toBe(v.openings);
    expect(nicheOf(r.v, r.v.points.R)).toBeTruthy();
  });
  it('не помещается под низким окном — сказана наибольшая высота', () => {
    for (const x of [room(500), room(500, 400)]) {
      const v = x.rad(2000, 100);
      expect(fitRadiator(v, 'R')).toEqual({ maxHeight: 370 });
    }
  });
  it('не под окном — замечаний нет, с другой стороны стены — тоже', () => {
    const r = room();
    const away = r.rad(500, 300);
    expect(radiatorSpot(away, away.points.R)).toBeNull();
    expect(fitRadiator(away, 'R')).toBeNull();
    const p = r.rad(2000, 300).points.R;
    const back = { ...p, host: { ...p.host!, side: r.side === 'min' ? ('max' as const) : ('min' as const) } };
    expect(radiatorSpot(r.v, back)).toBeNull();
  });
});

describe('счётчики и щиты', () => {
  it('электричество, вода и газ, и шкафы к ним — в одной группе, у каждого вид и место', () => {
    const g = ENG_GROUPS.find((x) => x.id === 'meters')!;
    for (const t of ['meterPower', 'meterBox', 'meterCold', 'meterHot', 'waterBox', 'gasMeter', 'gasBox', 'panel']) {
      expect(g.types, t).toContain(t);
      expect(pointParts(pointType(t)!).length, t).toBeGreaterThan(0);
    }
    expect(pointBody({ type: 'waterBox', size: { width: 600, height: 700 } })).toMatchObject({ w: 600, h: 700, z0: -350 });
  });
});

describe('рамки на одной стене', () => {
  it('налезают — предупреждение, вплотную или на другой высоте — нет', () => {
    const r = room();
    const p = (id: string, offset: number, height: number): EngPoint => ({ ...makePoint('socket', { x: 0, y: 0 }, 0, { wallId: r.wallId, side: r.side, offset }, height, false), id });
    const w = pointFrame(p('x', 0, 0))!;
    const keys = (...ps: EngPoint[]) => frameClashes(addPoints(r.v, ps)).map((c) => c.a.id + c.b.id);
    expect(keys(p('a', 500, 775), p('b', 500, 775 + w.height - 15))).toEqual(['ab']);
    expect(keys(p('a', 500, 775), p('b', 500 + w.width, 775))).toEqual([]);
    expect(keys(p('a', 500, 300), p('b', 500, 1100))).toEqual([]);
  });
});

describe('подписи на плане', () => {
  it('«Не подключена» на чертеже не пишется, в свойствах видна', () => {
    const sw = { ...makePoint('switch2', { x: 0, y: 0 }, 0, null, 900, false), keyLabels: { 1: KEY_OFF, 2: 'Свет в спальне' } };
    const v = addPoints(createVariant(), [sw]);
    expect(keyLines(v, sw)).toEqual(['2 — Свет в спальне']);
    expect(keyLines(v, sw, true)).toHaveLength(2);
  });
  it('приборы один над другим — нижний и верхний помечены, соседние — нет', () => {
    const r = room();
    const p = (id: string, offset: number, height: number): EngPoint => ({ ...makePoint('socket', { x: 0, y: 0 }, 0, { wallId: r.wallId, side: r.side, offset }, height, false), id });
    const list = [p('a', 500, 250), p('b', 500, 1045), p('c', 3200, 300), p('d', 3275, 1100)];
    const spots = planSpots(addPoints(r.v, list), list, 0.1);
    expect(list.map((x) => spots.get(x.id)!.level)).toEqual(['low', 'high', undefined, undefined]);
  });
});

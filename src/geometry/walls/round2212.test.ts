// Замечания 22.12.2026: ниша под окном, вторая дверь в проёме, стык балконной двери с окном, привязки ниши, розетки.
import { describe, expect, it } from 'vitest';
import { createProject, defaultLayers, defaultNiche, defaultOpening, DEFAULT_SETTINGS, getActiveVariant } from '../../model/factory';
import { addOpening } from '../../model/items';
import { addPoints, makePoint } from '../../model/eng';
import { addPolyline, rectangleCorners } from '../../model/ops';
import { POINT_CATALOG } from '../../model/engCatalog';
import type { Opening, Point, Variant } from '../../model/types';
import { placeOpening } from '../../tools/openingPlace';
import { getDerived } from '../derived';
import { pointParts } from '../eng/pointSolids';
import { hasLowVoltage, pointName, socketsOf, withSockets } from '../../model/socketBlock';
import { buildGoods } from '../finish/estimateGoods';
import { routeTargets } from '../eng/eng';
import { hitOpening } from '../hit';
import { pointInPolygon } from '../polygon';
import { buildScene, type Prism } from '../solids';
import { doorDrawing } from './doors';
import { openingGeom, wallPoint } from './openings';
import { secondDoor } from './secondDoor';

const room = (thickness = 460): Variant =>
  addPolyline(
    getActiveVariant(createProject()),
    rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
    true,
    { thickness, kind: 'bearing', alignment: 'right', height: 2700 },
  );
const W = (v: Variant) => getDerived(v).rooms[0].sides[0];
const put = (v: Variant, o: Partial<Opening>, base: Omit<Opening, 'id' | 'wallId' | 'offset'>) => {
  const r = addOpening(v, { ...base, wallId: W(v).wallId, offset: 2000, ...o });
  return { v: r.variant, id: r.id };
};
const scene = (v: Variant) => buildScene(v, DEFAULT_SETTINGS, { layers: defaultLayers() });
const area = (p: Point[]) => Math.abs(p.reduce((s, a, i) => s + a.x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * a.y, 0)) / 2;
const isBody = (v: Variant) => (p: Prism) => p.kind === 'wall' && p.pick?.kind === 'walls' && p.pick.id === W(v).wallId;
/** Есть ли тело стены в точке (s вдоль, t поперёк, z). */
function solidAt(v: Variant, id: string, s: number, t: number, z: number): boolean {
  const og = openingGeom(getDerived(v).geom, v.openings[id])!;
  const q = wallPoint(og, s, t);
  return scene(v).prisms.some((p) => isBody(v)(p) && p.z0 < z && p.z1 > z && pointInPolygon(q, p.polygon));
}

describe('ниша под окном в 3D', () => {
  const win = put(room(), { width: 1300, sill: 850, height: 1400 }, defaultOpening('window'));
  const side = W(win.v).side;
  const both = put(win.v, { width: 1450, height: 600, sill: 0, cut: { kind: 'recess', side, depth: 85 } }, defaultNiche());
  const og = openingGeom(getDerived(both.v).geom, both.v.openings[both.id])!;
  const deep = (k: number) => (side === 'max' ? og.oMax - k : og.oMin + k);

  it('окно остаётся открытым, ниша — только на свою глубину', () => {
    for (const s of [1400, 2000, 2600]) expect(solidAt(both.v, both.id, s, deep(200), 1500)).toBe(false);
    expect(solidAt(both.v, both.id, 2000, deep(40), 300)).toBe(false);
    expect(solidAt(both.v, both.id, 2000, deep(200), 300)).toBe(true);
    // между нишей и подоконником, над окном, сбоку от ниши — стена
    expect(solidAt(both.v, both.id, 2000, deep(40), 700)).toBe(true);
    expect(solidAt(both.v, both.id, 2000, deep(40), 2400)).toBe(true);
    expect(solidAt(both.v, both.id, 1200, deep(40), 300)).toBe(true);
  });

  it('ниша, которая заходит на окно по высоте, его не закрывает', () => {
    const v = { ...both.v, openings: { ...both.v.openings, [both.id]: { ...both.v.openings[both.id], height: 1200 } } };
    expect(solidAt(v, both.id, 2000, deep(200), 1000)).toBe(false);
    expect(solidAt(v, both.id, 2000, deep(200), 700)).toBe(true);
  });

  it('щелчок у грани — ниша, в толще стены — окно', () => {
    const g = getDerived(both.v).geom;
    expect(hitOpening(both.v, g, wallPoint(og, 2000, deep(40)), 5)).toBe(both.id);
    expect(hitOpening(both.v, g, wallPoint(og, 2000, deep(300)), 5)).toBe(win.id);
  });

  it('при переносе прилипает к центру окна, Alt — свободно', () => {
    const at = wallPoint(og, 2030, deep(0));
    const o = both.v.openings[both.id];
    const opts = { tol: 60, grid: true, step: 100, except: both.id };
    const p = placeOpening(both.v, at, o, { ...opts, snap: true })!;
    expect(p.offset).toBeCloseTo(2000, 3);
    expect(p.guide).toBeDefined();
    // ближе к совпадению краёв, но центр рядом — всё равно центр
    expect(placeOpening(both.v, wallPoint(og, 2050, deep(0)), o, { ...opts, tol: 120, snap: true })!.offset).toBeCloseTo(2000, 3);
    expect(placeOpening(both.v, wallPoint(og, 2230, deep(0)), o, { ...opts, grid: false })!.offset).toBeCloseTo(2230, 3);
  });
});

it('между балконной дверью и окном нет стенки нулевой толщины', () => {
  const { v } = put(room(), { width: 2000, glazing: { sashes: [{ type: 'door', hinge: 'start', width: 700, height: 2100 }, { type: 'fixed' }] } }, defaultOpening('window'));
  const body = scene(v).prisms.filter(isBody(v));
  expect(body.length).toBeGreaterThan(2);
  for (const p of body) expect(area(p.polygon)).toBeGreaterThan(100);
});

describe('вторая дверь в проёме', () => {
  const door = { entrance: true, width: 900, height: 2050, second: { hinge: 'start' as const } };
  it('у другой грани, открывается от первой; зоны и полотна — обе', () => {
    const { v, id } = put(room(460), door, defaultOpening('door'));
    const og = openingGeom(getDerived(v).geom, v.openings[id])!;
    const og2 = secondDoor(og)!;
    const first = (og.block![0] + og.block![1]) / 2;
    const second = (og2.block![0] + og2.block![1]) / 2;
    expect(Math.abs(first - second)).toBeGreaterThan(300);
    expect(og2.opening.swing).toBe(second > first ? 'max' : 'min');
    expect(doorDrawing(og, og.parts[0]).zones).toHaveLength(2);
    expect(scene(v).prisms.filter((p) => p.kind === 'leaf')).toHaveLength(2);
  });
  it('в тонкой стене не ставится, без галочки — одна', () => {
    const thin = put(room(200), door, defaultOpening('door'));
    expect(secondDoor(openingGeom(getDerived(thin.v).geom, thin.v.openings[thin.id])!)).toBeNull();
    const one = put(room(460), { ...door, second: undefined }, defaultOpening('door'));
    expect(scene(one.v).prisms.filter((p) => p.kind === 'leaf')).toHaveLength(1);
  });
});

describe('розетки', () => {
  it('тройная и с интернетом: посты в рамке, вид без вложенных граней', () => {
    expect(socketsOf({ type: 'socketTriple' })).toHaveLength(3);
    expect(socketsOf({ type: 'socketLan' })).toEqual(['power', 'lan']);
    for (const t of POINT_CATALOG) for (const q of pointParts(t)) expect(q.z1).toBeGreaterThan(q.z0);
    const w = pointParts(POINT_CATALOG.find((t) => t.type === 'socketTriple')!)[0].poly;
    expect(w[1].x - w[0].x).toBe(224);
  });
  it('свой состав: тип, мощность, название, значок, 3D', () => {
    const p = makePoint('socket', { x: 1000, y: 0 }, 0, null, 300, false);
    const four = { ...p, ...withSockets(p, ['power', 'power', 'power', 'power', 'usb', 'lan']) };
    expect(four).toMatchObject({ type: 'socketBlock', power: 1220 });
    expect(pointName(four)).toBe('Блок: 4 розетки + USB + интернет');
    expect(hasLowVoltage(four)).toBe(true);
    // совпал с готовой — её тип, без своих данных
    expect(withSockets(four, ['power', 'power'])).toMatchObject({ type: 'socketDouble', sockets: undefined, power: 600 });
    // только слаботочка — слаботочная точка; своя мощность не теряется
    expect(withSockets(four, ['lan', 'lan'])).toMatchObject({ type: 'lowBlock', power: undefined });
    expect('power' in withSockets({ ...four, power: 2000 }, ['power', 'usb'])).toBe(false);
    // столбиком — рамка вверх
    const col = { ...p, ...withSockets(p, ['power', 'power', 'power'], true) };
    const frame = pointParts(
      POINT_CATALOG.find((t) => t.type === col.type)!,
      col,
    )[0];
    expect([frame.poly[1].x - frame.poly[0].x, frame.z1 - frame.z0]).toEqual([82, 224]);
    // в смете разные блоки — разными строками
    const v = addPoints(room(), [four, { ...four, id: 'b' }, { ...col, id: 'c' }]);
    const rows = buildGoods(v, DEFAULT_SETTINGS).rows.filter((x) => x.target === 'point');
    expect(rows.map((x) => x.qty).sort()).toEqual([1, 2]);
  });

  it('к розетке с интернетом идёт и слаботочная трасса', () => {
    const v = addPoints(room(), [makePoint('socketLan', { x: 1000, y: 0 }, 0, null, 300, false), makePoint('socket', { x: 2000, y: 0 }, 0, null, 300, false)]);
    expect(routeTargets(v, 'lowvoltage').map((p) => p.type)).toEqual(['socketLan']);
    expect(routeTargets(v, 'power')).toHaveLength(2);
  });
});

// Замечание 22.12.2026: высота полотенцесушителя, выводы его и радиаторов, обновление старых проектов.
import { describe, expect, it } from 'vitest';
import { baseHeight } from '../geometry/eng/eng';
import { fixtureNeeds, pointsOfItem, withFixturePoints } from '../geometry/eng/fixturePoints';
import { pointParts } from '../geometry/eng/pointSolids';
import { parseProjectText, serializeProject } from '../io/projectFile';
import { catalogEntry } from '../model/catalog';
import { connectionOf, devicePorts, portsText, type PortPoint } from '../geometry/eng/devicePorts';
import { addPoints, makePoint, pointPos, updatePoints, wallHostAt } from '../model/eng';
import { pointType } from '../model/engCatalog';
import { createProject, createVariant, getActiveVariant } from '../model/factory';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners } from '../model/ops';
import { edgeRise, pointBox } from '../model/pointSize';
import type { Variant } from '../model/types';

const room = (): Variant =>
  addPolyline(
    createVariant(),
    rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
    true,
    { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 },
  );
const put = (v: Variant, id: string, type: string, height: number, auto = true, x = 2000): Variant => {
  const h = wallHostAt(v, { x, y: 0 }, 100)!;
  return addPoints(v, [{ ...makePoint(type, h.pos, 0, h.host, height, auto), id }]);
};
/** Записать как файл прежней версии и открыть. */
const reopen = (v: Variant, version: number): Variant => {
  const p = createProject();
  const raw = JSON.parse(serializeProject({ ...p, variants: [{ ...v, id: p.variants[0].id }] }));
  return getActiveVariant(parseProjectText(JSON.stringify({ ...raw, formatVersion: version })));
};
const rail: PortPoint = { type: 'towelRail', height: 1300 };
const rad: PortPoint = { type: 'radiator', height: 150 };

describe('выводы прибора', () => {
  it('полотенцесушитель: подача и обратка под стойками, на 50 мм ниже прибора', () => {
    const q = devicePorts(rail);
    expect(q.map((k) => k.name)).toEqual(['Подача', 'Обратка']);
    expect(q.map((k) => rail.height + k.z)).toEqual([850, 850]);
    expect(q[1].x - q[0].x).toBeCloseTo(pointBox(rail).w - 28, 5);
    expect(portsText(rail, String)).toBe('выводы h 850');
  });
  it('электрический — один вывод кабеля; сторона меняется', () => {
    const q = devicePorts({ ...rail, connection: 'electric' });
    expect(q.map((k) => k.name)).toEqual(['Кабель']);
    expect(devicePorts({ ...rail, connection: 'electric', portSide: 'left' })[0].x).toBeCloseTo(-q[0].x, 5);
  });
  it('радиатор: сбоку, снизу, по диагонали', () => {
    const { w, lo, hi } = pointBox(rad);
    const [a, b] = devicePorts(rad);
    expect(connectionOf(rad)).toBe('side');
    expect([a.x, b.x]).toEqual([w / 2 + 60, w / 2 + 60]);
    expect([a.z, b.z]).toEqual([hi - 30, lo + 30]);
    const [c, d] = devicePorts({ ...rad, connection: 'diagonal', portSide: 'left' });
    expect([c.x, d.x]).toEqual([-w / 2 - 60, w / 2 + 60]);
    const [e, f] = devicePorts({ ...rad, connection: 'bottom' });
    expect(Math.abs(e.x - f.x)).toBe(50);
    expect(rad.height + e.z).toBe(100);
  });
  it('низко над полом — вывод не под полом; у остальных приборов выводов нет', () => {
    for (const q of devicePorts({ ...rad, height: 60, connection: 'bottom' })) expect(60 + q.z).toBeGreaterThanOrEqual(30);
    expect(devicePorts({ type: 'cold', height: 500 })).toEqual([]);
  });
  it('в 3D трубы доходят до стены', () => {
    const v = put(room(), 'R', 'radiator', 150);
    const t = pointType('radiator')!;
    const blue = pointParts(t, v.points.R).filter((q) => q.color === '#a9b0b8');
    expect(Math.min(...blue.flatMap((q) => q.poly.map((k) => k.y)))).toBeCloseTo(0, 5);
  });
});

describe('старые проекты', () => {
  it('новый полотенцесушитель — низ на 900', () => {
    const v = createProject();
    expect(baseHeight('towelRail', v.settings) + edgeRise({ type: 'towelRail' }) + pointBox({ type: 'towelRail' }).lo).toBe(900);
  });
  it('старый на 500–1300 поднимается, шкаф счётчиков уходит в стену; высота, заданная вручную, — как была', () => {
    let v = put(room(), 'T', 'towelRail', 900);
    v = put(v, 'M', 'towelRail', 900, false, 800);
    v = put(v, 'W', 'waterBox', 1200, true, 3200);
    const next = reopen(v, 7);
    expect(next.points.T.height + pointBox(next.points.T).lo).toBe(900);
    expect(next.points.M.height).toBe(900);
    expect(next.points.W.recess).toBe(120);
  });
  it('второй раз не трогает: проект нынешнего формата — как есть', () => {
    const next = reopen(put(put(room(), 'T', 'towelRail', 900), 'W', 'waterBox', 1200, true, 3200), 8);
    expect(next.points.T.height).toBe(900);
    expect(next.points.W.recess).toBeUndefined();
  });
  const withItem = (type: string, x: number) => {
    const f = { ...furnitureFromCatalog(catalogEntry(type)!, { x: 0, y: 0 }), id: 'B' };
    return addFurniture(room(), [{ ...f, x: x || f.width / 2, y: f.depth / 2 }]);
  };
  it('ванна: вода переезжает к короткой стороне, сдвинутый вручную вывод — на месте', () => {
    let v = withFixturePoints(withItem('bath', 0), ['B']).variant;
    const h = wallHostAt(v, { x: 700, y: 0 }, 100)!;
    const pts = pointsOfItem(v, 'B');
    const hot = pts.find((p) => p.serves!.key === 'hot')!;
    const cold = pts.find((p) => p.serves!.key === 'cold')!;
    v = updatePoints(v, [hot.id], { host: h.host });
    v = updatePoints(v, [cold.id], { host: h.host, serves: { ...cold.serves!, own: true } });
    const next = reopen(v, 7);
    expect(pointPos(next, next.points[hot.id]).x).toBeCloseTo(0, 0);
    expect(pointPos(next, next.points[cold.id]).x).toBeCloseTo(700, 0);
  });
  it('полотенцесушитель из мебели получает подачу и обратку, электрический — кабель', () => {
    const next = reopen(withItem('towelRail', 2000), 7);
    expect(pointsOfItem(next, 'B').map((p) => p.label)).toEqual(['Подача', 'Обратка']);
    const f = furnitureFromCatalog(catalogEntry('towelRail')!, { x: 0, y: 0 });
    const n = fixtureNeeds({ ...f, param: { family: 'towelRail', config: 'electric', v: { electric: true } } });
    expect(n).toHaveLength(1);
    expect(pointType(n[0].type)).toBeTruthy();
  });
});

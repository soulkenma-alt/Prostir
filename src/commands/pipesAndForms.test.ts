// Замечание 23.12.2026: дверцы мебели в 3D, виды приборов и выводов, прокладка труб.
import { beforeEach, describe, expect, it } from 'vitest';
import { DEVICE_FORMS, deviceFront, formOf } from '../geometry/eng/deviceForms';
import { connectionsFor, devicePorts, routePort } from '../geometry/eng/devicePorts';
import { layPipes, pipeStatus } from '../geometry/eng/pipes';
import { pointParts } from '../geometry/eng/pointSolids';
import { buildScene } from '../geometry/solids';
import { parseProjectText, serializeProject } from '../io/projectFile';
import { addPoints, makePoint, routeEnd, routePoints, wallHostAt } from '../model/eng';
import { pointType } from '../model/engCatalog';
import { createProject, createVariant, DEFAULT_SETTINGS, defaultLayers, getActiveVariant } from '../model/factory';
import { catalogEntry } from '../model/catalog';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners } from '../model/ops';
import { pointBox } from '../model/pointSize';
import type { EngPoint, Variant } from '../model/types';
import { undo, useEditor } from '../store/editor';
import { isOn, openable, pressed } from '../ui/view3dOpen';
import { acceptPipes, formPatch, offerPipes, pipesFor, setDeviceForm, setPort } from './pipeActions';

const room = (): Variant =>
  addPolyline(
    createVariant(),
    rectangleCorners({ x: 0, y: 0 }, { x: 5000, y: 4000 }).map((point) => ({ point })),
    true,
    { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 },
  );
const onWall = (v: Variant, id: string, type: string, x: number, height = 500, more: Partial<EngPoint> = {}): Variant => {
  const h = wallHostAt(v, { x, y: 0 }, 100)!;
  return addPoints(v, [{ ...makePoint(type, h.pos, 0, h.host, height, true), ...more, id }]);
};
const free = (v: Variant, id: string, type: string, x: number, y: number): Variant => addPoints(v, [{ ...makePoint(type, { x, y }, 0, null, 0, true), id }]);
const load = (v: Variant) => {
  const p = createProject();
  useEditor.setState({ project: { ...p, variants: [{ ...v, id: p.variants[0].id }] }, pipeOffer: null });
};
const cur = () => getActiveVariant(useEditor.getState().project);
const chain = (v: Variant, system: string, line?: string) =>
  Object.values(v.routes)
    .filter((r) => r.system === system && r.line === line)
    .map((r) => r.attach.filter(Boolean).join('>'))
    .sort();

describe('«Открыть дверцы мебели»', () => {
  const v = () => {
    let x = room();
    for (const [id, type, at] of [
      ['A', 'kitchen-lower', 500],
      ['B', 'kitchen-lower', 1500],
      ['S', 'sofa240', 3500],
    ] as const)
      x = addFurniture(x, [{ ...furnitureFromCatalog(catalogEntry(type)!, { x: at, y: 1500 }), id }]);
    return x;
  };
  it('у дивана открывать нечего — кнопка действует на всю мебель', () => {
    expect(openable(v(), ['S'])).toEqual([]);
    expect(openable(v(), ['A', 'S'])).toEqual(['A']);
    expect(pressed({ on: false, for: null }, [])).toEqual({ on: true, for: null });
  });
  it('открытое не закрывается от выбора другого предмета; второй открывается вместе с первым', () => {
    const a = pressed({ on: false, for: null }, ['A']);
    expect(a).toEqual({ on: true, for: ['A'] });
    expect(isOn(a, ['B'])).toBe(false);
    const both = pressed(a, ['B']);
    expect(both.for).toEqual(['A', 'B']);
    expect(pressed(both, ['A'])).toEqual({ on: true, for: ['B'] });
    expect(pressed(both, [])).toEqual({ on: false, for: null });
  });
  it('в сцене поворачиваются двери только указанных предметов', () => {
    const key = (ids?: string[]) => (id: string) =>
      JSON.stringify(
        buildScene(v(), DEFAULT_SETTINGS, { layers: defaultLayers(), open: { doorAngle: 90, drawers: 1, hideFronts: false, ...(ids ? { ids: new Set(ids) } : {}) } }).prisms.filter(
          (p) => p.pick?.kind === 'furniture' && p.pick.id === id,
        ),
      );
    expect(key(['A'])('A')).toBe(key()('A'));
    expect(key(['A'])('B')).not.toBe(key()('B'));
  });
});

describe('виды приборов', () => {
  it('у каждого вида размер, выводы и рисунок — в пределах прибора', () => {
    for (const [type, list] of Object.entries(DEVICE_FORMS)) {
      const t = pointType(type)!;
      expect(t, type).toBeTruthy();
      expect(new Set(list.map((f) => f.id)).size).toBe(list.length);
      for (const f of list) {
        const p = { type, height: 1500, ...formPatch(type, f.id) };
        const b = pointBox(p);
        expect([b.w, b.hi - b.lo], `${type} ${f.id}`).toEqual([f.size.width, f.size.height]);
        for (const q of deviceFront(p, b.w, b.hi - b.lo)) {
          expect(q.x0).toBeGreaterThanOrEqual(-b.w / 2 - 0.01);
          expect(q.x1).toBeLessThanOrEqual(b.w / 2 + 0.01);
          expect(q.z0).toBeGreaterThanOrEqual(-0.01);
          expect(q.z1).toBeLessThanOrEqual(b.hi - b.lo + 0.01);
          expect(q.x1).toBeGreaterThan(q.x0);
          expect(q.z1).toBeGreaterThan(q.z0);
        }
        expect(pointParts(t, p).length, `${type} ${f.id}`).toBeGreaterThan(0);
        for (const c of [undefined, ...connectionsFor(type).map((x) => x.value)]) {
          const ports = devicePorts({ ...p, ...(c ? { connection: c } : {}) });
          expect(new Set(ports.map((q) => `${Math.round(q.x)}:${Math.round(q.z)}`)).size, `${type} ${f.id} ${c}`).toBe(ports.length);
          for (const q of ports) expect(Math.abs(q.fx), `${type} ${f.id} ${c}`).toBeLessThanOrEqual(b.w / 2 + 0.01);
        }
      }
    }
  });
  it('шкаф воды: ввод и выход; только холодная — два вывода; ввод снизу, выход сверху', () => {
    const p = { type: 'waterBox', height: 1000 };
    expect(devicePorts(p).map((q) => q.key)).toEqual(['coldIn', 'coldOut', 'hotIn', 'hotOut']);
    expect(devicePorts({ ...p, form: 'cold' }).length).toBe(2);
    const [a, b] = devicePorts({ ...p, connection: 'updown' });
    expect(a.z).toBeLessThan(0);
    expect(b.z).toBeGreaterThan(0);
  });
  it('смена вида: низ на месте; свое место вывода держится, смена вида его сбрасывает; отмена', () => {
    load(onWall(room(), 'T', 'towelRail', 2000, 1300));
    const low = () => cur().points.T.height + pointBox(cur().points.T).lo;
    const was = low();
    setPort(cur().points.T, 'supply', { x: -100 });
    expect(devicePorts(cur().points.T).find((q) => q.key === 'supply')!.x).toBe(-100);
    setDeviceForm(cur().points.T, 'm');
    expect(low()).toBeCloseTo(was);
    expect(formOf(cur().points.T)!.id).toBe('m');
    expect(cur().points.T.ports).toBeUndefined();
    undo();
    expect(cur().points.T.form).toBeUndefined();
  });
  it('вид и свои выводы сохраняются в файле', () => {
    const p = createProject();
    const v = onWall(room(), 'T', 'towelRail', 2000, 1300, { ...formPatch('towelRail', 'snake'), ports: { supply: { x: 10, z: -20 } } });
    const back = getActiveVariant(parseProjectText(serializeProject({ ...p, variants: [{ ...v, id: p.variants[0].id }] }))).points.T;
    expect([back.form, back.ports]).toEqual(['snake', { supply: { x: 10, z: -20 } }]);
  });
});

describe('трубы', () => {
  it('вода: стояк → счётчики → коллектор → приборы; бойлер питается холодной и сам даёт горячую', () => {
    let v = free(room(), 'RC', 'riserCold', 200, 200);
    v = onWall(v, 'W', 'waterBox', 700, 1000);
    v = onWall(v, 'M', 'manifold', 1400);
    v = onWall(v, 'B', 'boiler', 2200, 1500);
    v = onWall(v, 'c', 'cold', 3000);
    v = onWall(v, 'h', 'hot', 3200);
    const cold = layPipes(v, 'cold')!;
    expect(chain(cold, 'cold')).toEqual(['M>B>c', 'RC>W', 'W>M']);
    expect(chain(layPipes(v, 'hot')!, 'hot')).toEqual(['B>h']);
    // трубы приходят к своим выводам шкафа
    const into = Object.values(cold.routes).find((r) => r.attach[0] === 'RC')!;
    const port = routePort(v.points.W, into, false)!;
    expect(port.key).toBe('coldIn');
    expect(routePoints(cold, into).slice(-1)[0]).toEqual(routeEnd(v, v.points.W, into, false));
    // второй раз — без дублей
    expect(Object.keys(layPipes(cold, 'cold')!.routes).length).toBe(3);
  });
  it('отопление: подача и обратка от котла ко всем радиаторам, каждая к своему выводу', () => {
    let v = onWall(room(), 'K', 'heatBoiler', 500, 1400);
    v = onWall(v, 'R1', 'radiator', 2000, 150);
    v = onWall(v, 'R2', 'radiator', 4000, 150);
    const x = layPipes(v, 'heat')!;
    expect(chain(x, 'heat')).toEqual(['K>R1>R2']);
    expect(chain(x, 'heat', 'return')).toEqual(['K>R1>R2']);
    const [s, b] = ['supply', 'return'].map((k) => Object.values(x.routes).find((r) => (r.line ?? 'supply') === k)!);
    expect(routePort(v.points.R1, s, false)!.key).toBe('supply');
    expect(routePort(v.points.R1, b, false)!.key).toBe('return');
    expect(pipeStatus(x).find((r) => r.system === 'heat')!.left).toBe(0);
  });
  it('полотенцесушитель: от стояка — подача и обратка, от бойлера — только подача', () => {
    const v = onWall(room(), 'T', 'towelRail', 2000, 1300);
    const riser = layPipes(free(v, 'RH', 'riserHot', 300, 300), 'hot')!;
    expect([chain(riser, 'hot'), chain(riser, 'hot', 'return')]).toEqual([['RH>T'], ['RH>T']]);
    const tank = layPipes(onWall(v, 'B', 'boiler', 3500, 1500), 'hot')!;
    expect([chain(tank, 'hot'), chain(tank, 'hot', 'return')]).toEqual([['B>T'], []]);
    expect(pipeStatus(tank).find((r) => r.system === 'hot')!.left).toBe(0);
  });
  it('источника нет — ничего не прокладывается; сначала предложение, потом «Проложить», отмена одним шагом', () => {
    load(onWall(room(), 'R1', 'radiator', 2000, 150));
    offerPipes();
    expect(useEditor.getState().pipeOffer).toBeNull();
    load(free(onWall(room(), 'R1', 'radiator', 2000, 150), 'S', 'riserHeat', 300, 300));
    offerPipes();
    expect(useEditor.getState().pipeOffer!.systems).toEqual(['heat']);
    expect(Object.keys(cur().routes).length).toBe(0);
    acceptPipes();
    expect(Object.keys(cur().routes).length).toBe(2);
    undo();
    expect(Object.keys(cur().routes).length).toBe(0);
  });
  it('труба, проложенная вручную, остаётся', () => {
    let v = free(onWall(room(), 'c', 'cold', 3000), 'RC', 'riserCold', 200, 200);
    v = {
      ...v,
      routes: {
        own: {
          id: 'own',
          system: 'cold',
          points: [
            { x: 0, y: 0 },
            { x: 500, y: 0 },
          ],
          attach: [null, null],
          level: 'floor',
        },
      },
    };
    expect(layPipes(v, 'cold')!.routes.own).toBeTruthy();
  });
  it('у прибора видно, какие трубы нужны', () => {
    const p = (type: string, more = {}) => pipesFor({ ...makePoint(type, { x: 0, y: 0 }, 0, null, 1000, true), ...more });
    expect(p('radiator')).toEqual(['heat']);
    expect(p('towelRail')).toEqual(['hot']);
    expect(p('towelRail', { form: 'electric', connection: 'electric' })).toEqual([]);
    expect(p('heatBoiler')).toEqual(['cold', 'hot', 'heat', 'gas']);
  });
});

beforeEach(() => useEditor.setState({ pipeOffer: null, fixtureOffer: null }));

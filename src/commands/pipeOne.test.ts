// Замечание 23.12.2026: трубы — только к выбранному прибору, остальные не меняются; лишнее снимается галочкой.
import { beforeEach, describe, expect, it } from 'vitest';
import { layPipes } from '../geometry/eng/pipes';
import { addPoints, makePoint, wallHostAt } from '../model/eng';
import { createProject, createVariant, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners } from '../model/ops';
import type { EngPoint, EngRoute, Variant } from '../model/types';
import { undo, useEditor } from '../store/editor';
import { acceptPipes, changePipeSetup, declinePipes, offerPipes, pipesFor, pipesOffered, removePipes, removeSystemPipes, setExit, togglePipeTarget } from './pipeActions';

const wall = (v: Variant, id: string, type: string, x: number, more: Partial<EngPoint> = {}): Variant => {
  const h = wallHostAt(v, { x, y: 0 }, 100)!;
  return addPoints(v, [{ ...makePoint(type, h.pos, 0, h.host, 150, true), ...more, id }]);
};
const free = (v: Variant, id: string, type: string, x: number, y: number): Variant => addPoints(v, [{ ...makePoint(type, { x, y }, 0, null, 0, true), id }]);
/** Три радиатора и стояки. */
const base = () => {
  let v = addPolyline(
    createVariant(),
    rectangleCorners({ x: 0, y: 0 }, { x: 9000, y: 4000 }).map((point) => ({ point })),
    true,
    { thickness: 300, kind: 'bearing', alignment: 'right', height: 2700 },
  );
  for (const [id, x] of [
    ['A', 2000],
    ['B', 4500],
    ['C', 7000],
  ] as const)
    v = wall(v, id, 'radiator', x);
  return free(free(v, 'S', 'riserHeat', 80, 80), 'T', 'riserHeatBack', 80, 200);
};
const load = (v: Variant) => {
  const p = createProject();
  useEditor.setState({ project: { ...p, variants: [{ ...v, id: p.variants[0].id }] }, pipeOffer: null, fixtureOffer: null, past: [], future: [], message: null });
};
const cur = () => getActiveVariant(useEditor.getState().project);
const offer = () => useEditor.getState().pipeOffer;
const ends = (rs: EngRoute[]) => [...new Set(rs.flatMap((r) => r.attach.slice(1).filter(Boolean)))].sort();
const now = () => ends(Object.values(cur().routes));
beforeEach(() => load(base()));

describe('трубы одного прибора', () => {
  it('сменили подвод у одного — трубы только к нему', () => {
    setExit(cur().points.B, 'open');
    expect(ends(pipesOffered(cur(), offer())!.routes)).toEqual(['B']);
    acceptPipes();
    expect(now()).toEqual(['B']);
    expect(Object.keys(cur().routes)).toHaveLength(2);
  });
  it('кнопка у прибора — тоже только он; уже проложенное к другим не меняется', () => {
    offerPipes(['heat'], undefined, 'A');
    acceptPipes();
    const a = { ...cur().routes };
    offerPipes(['heat'], undefined, 'C');
    acceptPipes();
    expect(now()).toEqual(['A', 'C']);
    for (const id of Object.keys(a)) expect(cur().routes[id]).toEqual(a[id]);
  });
  it('общая труба на всех: свой подвод у среднего и у последнего — у прочих труба остаётся', () => {
    for (const id of ['B', 'C']) {
      load(layPipes(base(), 'heat')!);
      const was = Object.keys(cur().routes);
      setExit(cur().points[id], 'open');
      expect(offer()?.replace).toBe(true);
      acceptPipes();
      expect(now()).toEqual(['A', 'B', 'C']);
      const of = (p: string) => Object.values(cur().routes).filter((r) => r.attach.includes(p));
      expect(of(id).every((r) => !was.includes(r.id) && r.attach.filter(Boolean).length === 2)).toBe(true);
      expect(of('A').map((r) => r.id)).toEqual(was);
      for (const r of Object.values(cur().routes)) {
        expect(r.points).toHaveLength(r.attach.length);
        expect(r.attach[r.attach.length - 1]).toBeTruthy();
      }
    }
  });
  it('отказ ничего не меняет; убрать трубы прибора — у других остаются', () => {
    load(layPipes(base(), 'heat')!);
    const was = cur().routes;
    offerPipes(['heat'], undefined, 'B');
    declinePipes();
    expect(cur().routes).toBe(was);
    removePipes(cur().points.C);
    expect(now()).toEqual(['A', 'B']);
    undo();
    expect(cur().routes).toEqual(was);
    removeSystemPipes('heat');
    expect(Object.keys(cur().routes)).toEqual([]);
  });
  it('смена пути в предложении прибора — приборы те же', () => {
    offerPipes(['heat'], undefined, 'B');
    changePipeSetup('heat', { path: 'direct' });
    expect(ends(pipesOffered(cur(), offer())!.routes)).toEqual(['B']);
  });
});

describe('ко всем сразу', () => {
  it('только к тому, что ещё не подведено; лишнее снимается галочкой', () => {
    offerPipes(['heat'], undefined, 'A');
    acceptPipes();
    const a = { ...cur().routes };
    offerPipes();
    expect(offer()?.list.sort()).toEqual(['B', 'C']);
    togglePipeTarget('C');
    acceptPipes();
    expect(now()).toEqual(['A', 'B']);
    for (const id of Object.keys(a)) expect(cur().routes[id]).toEqual(a[id]);
  });
  it('сняты все — ставить нечего, галочку можно вернуть', () => {
    offerPipes();
    for (const id of ['A', 'B', 'C']) togglePipeTarget(id);
    expect(pipesOffered(cur(), offer())).toBeNull();
    togglePipeTarget('B');
    expect(ends(pipesOffered(cur(), offer())!.routes)).toEqual(['B']);
  });
  it('шкаф счётчиков: у него самого — труба от стояка, у раковины — от шкафа', () => {
    load(free(wall(wall(createRoom(), 'W', 'waterBox', 2000), 'c', 'cold', 5000), 'R', 'riserCold', 80, 80));
    expect(pipesFor(cur().points.W, cur())).toEqual(['cold', 'hot']);
    offerPipes(['cold'], undefined, 'c');
    expect(pipesOffered(cur(), offer())!.routes.map((r) => r.attach.filter(Boolean))).toEqual([['W', 'c']]);
    acceptPipes();
    offerPipes(['cold'], undefined, 'W');
    acceptPipes();
    expect(now()).toEqual(['W', 'c']);
    // повтор у шкафа меняет только ввод
    offerPipes(['cold'], undefined, 'W');
    acceptPipes();
    expect(Object.keys(cur().routes)).toHaveLength(2);
  });
});
function createRoom(): Variant {
  return { ...base(), points: {} };
}

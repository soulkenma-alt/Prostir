// Выключатель в общей рамке с розетками (22.12.2026): тип, клавиши, связь со светом при правке рамки, место от угла.
import { describe, expect, it } from 'vitest';
import { pointParts } from './pointSolids';
import { pointTieDims, tieSides } from './eng';
import { addPoints, makePoint, updatePoints, wallHostAt } from '../../model/eng';
import { POINT_CATALOG } from '../../model/engCatalog';
import { createProject, createVariant, getActiveVariant } from '../../model/factory';
import { frameForAll, setPointCornerDistance, setPointFrame, setPointHeight, updateBlockAction } from '../../commands/engActions';
import { commitVariant, loadProject, useEditor } from '../../store/editor';
import { followKeys, isSwitch, keyLines, keyName, lightLinkIssues, lightsOf, linkLights, switchKeys, targetsNear } from '../../model/lightSwitch';
import { addPolyline, rectangleCorners } from '../../model/ops';
import { keySlots, pointFrame, pointName, withSockets } from '../../model/socketBlock';
import { shownHeight } from '../../model/pointSize';
import type { EngPoint, SocketModule, Variant } from '../../model/types';

const room = (): Variant =>
  addPolyline(
    createVariant(),
    rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
    true,
    { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 },
  );
const block = (list: SocketModule[]): EngPoint => {
  const p = makePoint('socket', { x: 0, y: 0 }, 0, null, 300, false);
  return { ...p, id: 'B', ...withSockets(p, list) };
};
const lamp = (id: string): EngPoint => ({ ...makePoint('lightSpot', { x: 1000, y: 1000 }, 0, null, 2700, false), id });

describe('выключатель в рамке', () => {
  it('тип, название, значок', () => {
    const mixed = block(['switch2', 'power', 'power']);
    expect(mixed).toMatchObject({ type: 'socketBlock', power: 600 });
    expect(pointName(mixed)).toBe('Блок: 2 розетки + двухклавишный выключатель');
    expect(block(['switch1', 'switchPass'])).toMatchObject({ type: 'switchBlock', power: undefined });
    // один выключатель — обычная точка каталога
    expect(block(['switch2'])).toMatchObject({ type: 'switch2', sockets: undefined });
    expect([isSwitch(mixed), isSwitch(block(['power', 'lan'])), isSwitch({ type: 'switchPass' })]).toEqual([true, false, true]);
    for (const m of ['switch1', 'switch2', 'switchPass', 'dimmer'] as const) expect(pointParts(POINT_CATALOG.find((t) => t.type === m)!).length).toBeGreaterThan(1);
  });

  it('клавиши нумеруются по гнёздам', () => {
    const b = block(['power', 'switch2', 'switch1']);
    expect(switchKeys(b)).toBe(3);
    expect(keySlots(b).map((k) => k.post)).toEqual([1, 1, 2]);
    expect(keyName(b, 3)).toBe('клавиша 3 (гнездо 3)');
    expect(keyName({ type: 'switch2' }, 2)).toBe('клавиша 2');
  });

  it('гнездо добавили или убрали — свет остаётся за своей клавишей', () => {
    const b = block(['switch1', 'switch1', 'power']);
    let v = addPoints(room(), [b, lamp('L1'), lamp('L2')]);
    v = linkLights(linkLights(v, 'B', ['L1'], 1), 'B', ['L2'], 2);
    const change = (list: SocketModule[], from: (number | null)[]) => followKeys(updatePoints(v, ['B'], withSockets(b, list)), 'B', b, from);
    // новый выключатель первым: клавиши сдвинулись
    const added = change(['switch2', 'switch1', 'switch1', 'power'], [null, 0, 1, 2]);
    expect(lightsOf(added, 'B', 3).map((p) => p.id)).toEqual(['L1']);
    expect(lightsOf(added, 'B', 4).map((p) => p.id)).toEqual(['L2']);
    // убрали первый: его свет без связи, второй — клавиша 1
    const removed = change(['switch1', 'power'], [1, 2]);
    expect(removed.points.L1.control).toBeUndefined();
    expect(lightsOf(removed, 'B', 1).map((p) => p.id)).toEqual(['L2']);
    // сменили на розетку — связи этой клавиши нет
    expect(change(['power', 'switch1', 'power'], [0, 1, 2]).points.L1.control).toBeUndefined();
  });

  it('у каждой клавиши подписано, что она включает: светильники или свой текст; подпись едет за клавишей', () => {
    const b = { ...block(['switch2', 'switch1', 'power']), keyLabels: { 3: 'Вытяжка' } };
    let v = addPoints(room(), [b, lamp('L1'), lamp('L2'), { ...lamp('L3'), label: 'Люстра' }]);
    v = linkLights(linkLights(v, 'B', ['L1', 'L2'], 1), 'B', ['L3'], 2);
    expect(keyLines(v, v.points.B)).toEqual(['1 — Точечный светильник ×2', '2 — Люстра', '3 — Вытяжка']);
    const less = followKeys(updatePoints(v, ['B'], withSockets(b, ['switch1', 'power'])), 'B', b, [1, 2]);
    expect(keyLines(less, less.points.B)).toEqual(['Вытяжка']);
  });

  it('проходной в рамке требует пары', () => {
    const v = linkLights(addPoints(room(), [block(['power', 'switchPass']), lamp('L1')]), 'B', ['L1'], 1);
    expect(lightLinkIssues(v).map((x) => x.key)).toEqual(['light-pass-L1']);
  });
});

it('место на стене: углы называются по плану, расстояния — до центра и в сумме вся стена', () => {
  const v = room();
  const h = wallHostAt(v, { x: 500, y: 50 }, 300)!;
  const td = pointTieDims(v, makePoint('socketTriple', h.pos, 0, h.host, 300, false))!;
  const side = tieSides(td);
  expect(side.startFirst ? td.toStart : td.toEnd).toBeCloseTo(500, 3);
  expect(side.startFirst ? side.start : side.end).toBe('левого');
  expect(td.toStart + td.toEnd).toBeCloseTo(4000, 3);
  // рамка тройной розетки 224 — расстояния до её краёв, как у двери
  expect(td.half).toBe(112);
  // верхняя стена, лицом к ней: лево — то же, что на плане; нижняя — наоборот
  expect(tieSides(td, { x: 0, y: 1 }).startFirst).toBe(side.startFirst);
  expect(tieSides(td, { x: 0, y: -1 }).startFirst).toBe(!side.startFirst);
});

it('поле «от угла» ставит край рамки, рамка не заходит за угол', () => {
  loadProject(createProject());
  const v0 = getActiveVariant(useEditor.getState().project);
  const r = addPolyline(
    v0,
    rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
    true,
    { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 },
  );
  const h = wallHostAt(r, { x: 2000, y: 50 }, 300)!;
  commitVariant('t', addPoints(r, [{ ...makePoint('socketDouble', h.pos, 0, h.host, 300, false), id: 'P' }]));
  const now = () => {
    const v = getActiveVariant(useEditor.getState().project);
    return pointTieDims(v, v.points.P)!;
  };
  setPointCornerDistance('P', 'start', 500);
  expect(now().toStart - now().half).toBeCloseTo(500, 3);
  setPointCornerDistance('P', 'end', -100);
  expect(now().toEnd - now().half).toBeCloseTo(0, 3);
});

describe('высота и приборы (22.12.2026)', () => {
  const start = (extra: Partial<EngPoint> = {}) => {
    loadProject(createProject());
    commitVariant(
      't',
      addPoints({ ...room(), id: getActiveVariant(useEditor.getState().project).id }, [
        { ...block(['switch2', 'power', 'power']), ...extra },
        { ...makePoint('outHood', { x: 500, y: 0 }, 0, null, 2000, false), id: 'H' },
        { ...makePoint('lightStrip', { x: 700, y: 0 }, 0, null, 1400, false), id: 'S' },
      ]),
    );
  };
  const p = () => getActiveVariant(useEditor.getState().project).points.B;

  it('высота — до низа рамки; рамку поставили столбиком — низ на месте', () => {
    start();
    setPointHeight(['B', 'H'], 300);
    expect(shownHeight(p())).toBe(300);
    expect(p().height).toBe(341);
    expect(shownHeight(getActiveVariant(useEditor.getState().project).points.H)).toBe(300);
    updateBlockAction('B', withSockets(p(), ['switch2', 'power', 'power'], true), [0, 1, 2], 'x');
    expect(shownHeight(p())).toBe(300);
    expect(p().height).toBe(412);
  });

  it('клавиша включает прибор: вытяжку, подсветку; без связи — «не указано» у выбранного', () => {
    start();
    const v0 = getActiveVariant(useEditor.getState().project);
    expect(targetsNear(v0, v0.points.B).map((x) => x.p.id)).toEqual(['H', 'S']);
    const v = linkLights(v0, 'B', ['H'], 1);
    expect(keyLines(v, v.points.B)).toEqual(['1 — Вытяжка']);
    expect(keyLines(v, v.points.B, true)).toEqual(['1 — Вытяжка', '2 — не указано']);
    expect(keyLines(linkLights(v, 'B', ['S'], 2), v.points.B)).toEqual(['1 — Вытяжка', '2 — Подсветка']);
    // про непривязанный прибор не напоминаем — только про светильники
    expect(lightLinkIssues(v)).toEqual([]);
  });
});

describe('свой размер рамки (22.12.2026)', () => {
  it('ширина, высота и шаг: низ и центр на месте, за угол не заходит; у всех сразу и у новых', () => {
    loadProject(createProject());
    const r = { ...room(), id: getActiveVariant(useEditor.getState().project).id };
    const h = wallHostAt(r, { x: 200, y: 50 }, 300)!;
    commitVariant(
      't',
      addPoints(r, [
        { ...block(['power', 'power']), host: h.host, height: 341 },
        { ...makePoint('switch1', { x: 2000, y: 0 }, 0, null, 941, false), id: 'W' },
        { ...makePoint('socketPower', { x: 3000, y: 0 }, 0, null, 650, false), id: 'PW' },
      ]),
    );
    const pt = (id: string) => getActiveVariant(useEditor.getState().project).points[id];
    setPointFrame('B', { w: 120, h: 90, step: 80 });
    expect(pointFrame(pt('B'))).toEqual({ width: 200, height: 90 });
    expect(shownHeight(pt('B'))).toBe(300);
    // очень широкая — отодвинулась от угла
    setPointFrame('B', { w: 400, h: 90, step: 80 });
    const td = pointTieDims(getActiveVariant(useEditor.getState().project), pt('B'))!;
    expect(Math.min(td.toStart, td.toEnd) - td.half).toBeCloseTo(0, 3);
    frameForAll({ w: 90, h: 90, step: 71 });
    expect(pointFrame(pt('W'))).toEqual({ width: 90, height: 90 });
    expect(shownHeight(pt('W'))).toBe(900);
    expect(pt('PW').frame).toBeUndefined();
    expect(useEditor.getState().project.settings.engFrame).toEqual({ w: 90, h: 90, step: 71 });
    // обычный размер не хранится
    frameForAll({ w: 82, h: 82, step: 71 });
    expect(pt('W').frame).toBeUndefined();
    expect(useEditor.getState().project.settings.engFrame).toBeUndefined();
  });

  it('в 3D — тот же габарит', () => {
    const p = { ...block(['power', 'lan']), frame: { w: 120, h: 70, step: 60 } };
    const parts = pointParts(
      POINT_CATALOG.find((t) => t.type === p.type)!,
      p,
    );
    const xs = parts.flatMap((q) => q.poly.map((k) => k.x));
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(180, 3);
    expect(Math.max(...parts.map((q) => q.z1)) - Math.min(...parts.map((q) => q.z0))).toBeCloseTo(70, 3);
  });
});

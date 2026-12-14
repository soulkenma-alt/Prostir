// Связь светильников с выключателями: привязка по клавишам, отвязка, удаление выключателя, смена типа,
// проходной без пары, «свет комнаты».
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, createVariant, getActiveVariant } from './factory';
import { addPoints, deletePoints, makePoint, wallHostAt } from './eng';
import { addPolyline, rectangleCorners, type WallProps } from './ops';
import { cleanLightLinks, lightLinkIssues, lightsOf, linkLights, switchesNear, unlinkLight } from './lightSwitch';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { linkRoomLights, updatePointsAction } from '../commands/engActions';
import type { Variant } from './types';

const W: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const room = (base: Variant = createVariant()): Variant =>
  addPolyline(
    base,
    rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
    true,
    W,
  );

function setup(base?: Variant) {
  let v = room(base);
  const h = wallHostAt(v, { x: 500, y: 50 }, 300)!;
  const sw = makePoint('switch2', h.pos, 0, h.host, 900, false);
  const l1 = makePoint('lightCeiling', { x: 2000, y: 1500 }, 0, null, 2700, false);
  const l2 = makePoint('lightSpot', { x: 1000, y: 1000 }, 0, null, 2700, false);
  v = addPoints(v, [sw, l1, l2]);
  return { v, sw, l1, l2 };
}

describe('свет и выключатели', () => {
  it('привязка по клавишам и отвязка', () => {
    const { v, sw, l1, l2 } = setup();
    let x = linkLights(v, sw.id, [l1.id], 1);
    x = linkLights(x, sw.id, [l2.id], 2);
    expect(
      lightsOf(x, sw.id)
        .map((p) => p.id)
        .sort(),
    ).toEqual([l1.id, l2.id].sort());
    expect(lightsOf(x, sw.id, 2).map((p) => p.id)).toEqual([l2.id]);
    // клавиши сверх числа — последняя
    expect(linkLights(v, sw.id, [l1.id], 5).points[l1.id].control).toEqual([{ switchId: sw.id, key: 2 }]);
    // повторная привязка к тому же выключателю — замена, не дубль
    expect(linkLights(x, sw.id, [l1.id], 2).points[l1.id].control).toHaveLength(1);
    expect(unlinkLight(x, l1.id).points[l1.id].control).toBeUndefined();
    // не к выключателю — ничего
    expect(linkLights(v, l1.id, [l2.id])).toBe(v);
  });

  it('удаление выключателя снимает связи, смена типа подгоняет клавишу', () => {
    const { v, sw, l1 } = setup();
    const x = linkLights(v, sw.id, [l1.id], 2);
    expect(deletePoints(x, [sw.id]).points[l1.id].control).toBeUndefined();
    const one = { ...x, points: { ...x.points, [sw.id]: { ...x.points[sw.id], type: 'switch1' } } };
    expect(cleanLightLinks(one).points[l1.id].control).toEqual([{ switchId: sw.id, key: 1 }]);
  });

  it('проверки: свет без выключателя (когда связи начаты), проходной без пары', () => {
    const { v, sw, l1, l2 } = setup();
    expect(lightLinkIssues(v)).toEqual([]);
    const x = linkLights(v, sw.id, [l1.id]);
    expect(lightLinkIssues(x).map((i) => i.key)).toEqual([`light-free-${l2.id}`]);
    const pass = makePoint('switchPass', { x: 100, y: 100 }, 0, null, 900, false);
    const pass2 = makePoint('switchPass', { x: 3900, y: 100 }, 0, null, 900, false);
    let y = linkLights(addPoints(x, [pass, pass2]), pass.id, [l2.id]);
    expect(lightLinkIssues(y).some((i) => i.key === `light-pass-${l2.id}`)).toBe(true);
    y = linkLights(y, pass2.id, [l2.id]);
    expect(lightLinkIssues(y)).toEqual([]);
  });

  it('ближние выключатели — первыми', () => {
    const { v, l2 } = setup();
    const far = makePoint('switch1', { x: 3900, y: 2900 }, 0, null, 900, false);
    const near = switchesNear(addPoints(v, [far]), l2);
    expect(near[0].sw.type).toBe('switch2');
    expect(near[1].sw.id).toBe(far.id);
  });

  describe('команды', () => {
    beforeEach(() => loadProject(createProject()));
    const cur = () => getActiveVariant(useEditor.getState().project);

    it('«Привязать свет комнаты» — все светильники комнаты без выключателя', () => {
      const { v, sw, l1, l2 } = setup(cur());
      const other = makePoint('lightCeiling', { x: 9000, y: 9000 }, 0, null, 2700, false);
      commitVariant('t', addPoints(v, [other]));
      linkRoomLights(sw.id, 2);
      expect(cur().points[l1.id].control).toEqual([{ switchId: sw.id, key: 2 }]);
      expect(cur().points[l2.id].control).toEqual([{ switchId: sw.id, key: 2 }]);
      expect(cur().points[other.id].control).toBeUndefined();
      // смена на одноклавишный — клавиша 1
      updatePointsAction([sw.id], { type: 'switch1' }, 'Тип точки');
      expect(cur().points[l1.id].control).toEqual([{ switchId: sw.id, key: 1 }]);
    });
  });
});

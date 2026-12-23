// Подсказки клавиш по месту выключателя: своя комната, смежные, «Не подключена»; выбор света комнаты привязывает её светильники.
import { describe, expect, it } from 'vitest';
import { setKeyLabel } from '../../commands/engActions';
import { addPoints, makePoint, wallHostAt } from '../../model/eng';
import { createProject, defaultOpening, getActiveVariant } from '../../model/factory';
import { addOpening } from '../../model/items';
import { keyLines, lightsOf } from '../../model/lightSwitch';
import { addPolyline, rectangleCorners } from '../../model/ops';
import type { EngPoint, Variant } from '../../model/types';
import { commitVariant, loadProject, useEditor } from '../../store/editor';
import { getDerived } from '../derived';
import { KEY_OFF, keySuggestions, roomsNextTo } from './switchSuggest';

const now = () => getActiveVariant(useEditor.getState().project);
/** Коридор 0…2000, справа через дверь санузел, слева за стеной без двери кухня, ещё правее санузла — спальня (не смежная с коридором). */
function flat(): Variant {
  loadProject(createProject());
  let v = now();
  for (const [x0, x1] of [
    [0, 2000],
    [2100, 4000],
    [-3000, -100],
    [4100, 7000],
  ])
    v = addPolyline(
      v,
      rectangleCorners({ x: x0, y: 0 }, { x: x1, y: 3000 }).map((point) => ({ point })),
      true,
      { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 },
    );
  commitVariant('t', v);
  v = now();
  const names: [number, string, 'corridor' | 'bathroom' | 'kitchen' | 'bedroom'][] = [
    [1000, 'Коридор', 'corridor'],
    [3000, 'Санвузол', 'bathroom'],
    [-1500, 'Кухня', 'kitchen'],
    [5500, 'Спальня', 'bedroom'],
  ];
  const rooms = getDerived(v).rooms;
  const labels = { ...v.roomLabels };
  for (const [x, name, type] of names) {
    const r = rooms.find((q) => Math.min(...q.contour.map((p) => p.x)) < x && Math.max(...q.contour.map((p) => p.x)) > x)!;
    labels[r.labelId!] = { ...labels[r.labelId!], name, type };
  }
  v = { ...v, roomLabels: labels };
  const h = wallHostAt(v, { x: 1995, y: 1500 }, 60)!;
  v = addOpening(v, { ...defaultOpening('door'), wallId: h.host.wallId, offset: h.host.offset }).variant;
  const s = wallHostAt(v, { x: 1000, y: 10 }, 200)!;
  const lamp = (id: string, x: number): EngPoint => ({ ...makePoint('lightSpot', { x, y: 1500 }, 0, null, 2700, false), id });
  v = addPoints(v, [{ ...makePoint('switch2', s.pos, 0, s.host, 900, false), id: 'SW' }, lamp('C1', 800), lamp('C2', 1200), lamp('B1', 3000)]);
  commitVariant('t', v);
  return now();
}

describe('что включает клавиша — по месту выключателя', () => {
  it('своя комната, потом за дверью, потом за стеной; дальние не предлагаются', () => {
    const v = flat();
    const corridor = getDerived(v).rooms.find((r) => r.type === 'corridor')!;
    expect(roomsNextTo(v, corridor).map((r) => r.type)).toEqual(['bathroom', 'kitchen']);
    const list = keySuggestions(v, v.points.SW).map((x) => x.text);
    expect(list.slice(0, 3)).toEqual(['Свет в коридоре', 'Свет в санузле', 'Свет на кухне']);
    expect(list).toContain('Вентилятор в санузле');
    expect(list).toContain('Вытяжка на кухне');
    expect(list.some((t) => /спальн/.test(t))).toBe(false);
    expect(list[list.length - 1]).toBe(KEY_OFF);
  });

  it('выбран свет комнаты — её свободные светильники на этой клавише, одной записью истории', () => {
    flat();
    const past = useEditor.getState().past.length;
    setKeyLabel('SW', 1, 'Свет в коридоре');
    expect(useEditor.getState().past.length).toBe(past + 1);
    setKeyLabel('SW', 2, 'Свет в санузле');
    const v = now();
    expect(lightsOf(v, 'SW', 1).map((p) => p.id)).toEqual(['C1', 'C2']);
    expect(lightsOf(v, 'SW', 2).map((p) => p.id)).toEqual(['B1']);
    expect(keyLines(v, v.points.SW)).toEqual(['1 — Свет в коридоре', '2 — Свет в санузле']);
  });

  it('«Не подключена» снимает светильники с клавиши, свой текст — нет', () => {
    flat();
    setKeyLabel('SW', 1, 'Свет в коридоре');
    setKeyLabel('SW', 1, 'Ночной режим');
    expect(lightsOf(now(), 'SW', 1)).toHaveLength(2);
    setKeyLabel('SW', 1, KEY_OFF);
    expect(lightsOf(now(), 'SW', 1)).toHaveLength(0);
    expect(keyLines(now(), now().points.SW, true)[0]).toBe('1 — Не подключена');
    setKeyLabel('SW', 1, '');
    expect(now().points.SW.keyLabels).toBeUndefined();
  });
});

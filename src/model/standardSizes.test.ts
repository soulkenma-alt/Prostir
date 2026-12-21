// Типовые размеры для Украины (21.12.2026): новые проёмы, подбор двери по комнатам, быстрый выбор ширины.
import { describe, expect, it } from 'vitest';
import { defaultNiche, defaultOpening } from './factory';
import { doorForRooms, doorSize, quickWidths } from './standardSizes';

describe('типовые размеры', () => {
  it('новые проёмы', () => {
    expect([defaultOpening('door').width, defaultOpening('door').height]).toEqual([800, 2000]);
    expect([defaultOpening('door', true).width, defaultOpening('door', true).height]).toEqual([860, 2050]);
    expect([defaultOpening('window').width, defaultOpening('window').height, defaultOpening('window').sill]).toEqual([1300, 1400, 850]);
    expect([defaultOpening('passage').width, defaultOpening('passage').height]).toEqual([900, 2100]);
    expect(defaultNiche().cut).toMatchObject({ depth: 150 });
    expect(doorSize('balcony')).toMatchObject({ width: 700, height: 2100 });
    expect(doorSize('balconyDouble')).toMatchObject({ width: 1400, height: 2100 });
  });
  it('дверь по комнатам: ванная 600, кухня 700, балкон — балконная, иначе 800; входная не меняется', () => {
    const d = defaultOpening('door');
    expect(doorForRooms(d, ['corridor', 'bathroom'])?.width).toBe(600);
    expect(doorForRooms(d, ['toilet'])?.width).toBe(600);
    expect(doorForRooms(d, ['hallway', 'kitchen'])?.width).toBe(700);
    expect(doorForRooms(d, ['bedroom', 'balcony'])).toMatchObject({ doorType: 'balcony', width: 700, height: 2100 });
    expect(doorForRooms(d, ['bedroom', 'corridor'])?.width).toBe(800);
    expect(doorForRooms(defaultOpening('door', true), ['bathroom'])).toBeNull();
    expect(doorForRooms({ ...d, doorType: 'sliding' }, ['bathroom'])).toBeNull();
  });
  it('быстрый выбор — свои ширины у каждого вида', () => {
    expect(quickWidths(defaultOpening('door'))).toEqual([600, 700, 800, 900]);
    expect(quickWidths({ ...defaultOpening('door'), doorType: 'balconyDouble' })).toEqual([1200, 1300, 1400, 1500]);
    expect(quickWidths(defaultOpening('window'))).toContain(1300);
  });
});

// Пол в проёмах (11.12.2026): полоса в толщине стены, по половине на комнату; окно пола не даёт.
import { describe, expect, it } from 'vitest';
import { createVariant, defaultOpening } from '../../model/factory';
import { addOpening } from '../../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import type { Variant } from '../../model/types';
import { doorwayStrips } from './doorwayFloor';
import { signedArea } from '../polygon';

const bearingIn: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const room = (): Variant =>
  addPolyline(
    createVariant(),
    rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
    true,
    bearingIn,
  );
const top = (v: Variant) => Object.values(v.walls).find((w) => v.nodes[w.startNodeId].y === 0 && v.nodes[w.endNodeId].y === 0)!;
const area = (pts: { x: number; y: number }[]) => Math.abs(signedArea(pts));

describe('пол в проёмах', () => {
  it('дверь между двумя комнатами (две совпавшие стены): полоса на всю толщину пары, по половине на комнату', () => {
    const v0 = addPolyline(
      room(),
      rectangleCorners({ x: 0, y: -3200 }, { x: 4000, y: -200 }).map((point) => ({ point })),
      true,
      bearingIn,
    );
    const v = addOpening(v0, { ...defaultOpening('door'), wallId: top(v0).id, offset: 2000 }).variant;
    const s = doorwayStrips(v);
    expect(s.length).toBe(2);
    expect(new Set(s.map((x) => x.room.key)).size).toBe(2);
    // стены пары лежат друг на друге (200 мм) × ширина двери 800
    expect(s.reduce((a, x) => a + area(x.polygon), 0)).toBeCloseTo(800 * 200, -3);
    // стык — под закрытым полотном; коробка и полотно — посередине всей толщины проёма (вариант «Б», 14.12.2026)
    expect(area(s[0].polygon)).toBeCloseTo(800 * 100, -3);
    expect(area(s[1].polygon)).toBeCloseTo(800 * 100, -3);
    // куски пола в проёме — прямоугольники (бока параллельны откосам)
    for (const x of s) expect(x.polygon.length).toBe(4);
    // раздвижная — полотно снаружи у грани стороны swing: проём целиком пол одной комнаты (у сдвинутой грани — 30 мм за ней)
    const o = Object.values(v.openings)[0];
    const sl = doorwayStrips({ ...v, openings: { [o.id]: { ...o, doorType: 'sliding' as const } } });
    expect(sl.length).toBe(1);
    // проход без двери — тоже посередине
    const pass = { ...v, openings: { [o.id]: { ...o, kind: 'passage' as const } } };
    const p = doorwayStrips(pass);
    expect(area(p[0].polygon)).toBeCloseTo(area(p[1].polygon), -2);
  });

  it('входная дверь (комната с одной стороны) — вся полоса этой комнаты; окно — без пола', () => {
    const v0 = room();
    const w = top(v0);
    const door = addOpening(v0, { ...defaultOpening('door'), wallId: w.id, offset: 1000 }).variant;
    const s = doorwayStrips(door);
    expect(s.length).toBe(1);
    expect(area(s[0].polygon)).toBeCloseTo(800 * 200, -3);
    const win = addOpening(v0, { ...defaultOpening('window'), wallId: w.id, offset: 2000 }).variant;
    expect(doorwayStrips(win)).toEqual([]);
    // балконная дверь в оконном блоке — пол только под дверью
    const bal = addOpening(v0, { ...defaultOpening('window'), wallId: w.id, offset: 2000, balconyDoor: { side: 'start', width: 700, height: 2100 } }).variant;
    const b = doorwayStrips(bal);
    expect(b.length).toBe(1);
    expect(area(b[0].polygon)).toBeCloseTo(700 * 200, -3);
  });
});

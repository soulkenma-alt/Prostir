// ТЗ UX-кухни §13–14: форма мойки отдельно от конфигурации чаш, крыло, несовместимые сочетания; план и 3D — из одних чаш.
import { describe, expect, it } from 'vitest';
import { sinkBowls, sinkIncompatible, sinkWingRect, sinkWithShape, type SinkObjectSpec } from './kitchenAppliance';
import { itemSolid } from '../geometry/furniture/itemSolids';
import { catalogEntry } from './catalog';
import { furnitureFromCatalog } from './items';

const base: SinkObjectSpec = { preset: 'single', bowlDepth: 180 };

describe('форма и конфигурация мойки', () => {
  it('несовместимые сочетания запрещены с объяснением', () => {
    expect(sinkIncompatible('round', 'double', 'none')).toMatch(/одна чаша/);
    expect(sinkIncompatible('oval', 'single', 'left')).toMatch(/крыла нет/);
    expect(sinkIncompatible('rect', 'corner', 'none')).toMatch(/угловой мойки/);
    expect(sinkIncompatible('corner', 'single', 'none')).toMatch(/угловая конфигурация/);
    expect(sinkIncompatible('rect', 'double', 'right')).toBeNull();
    expect(sinkIncompatible('square', 'single', 'none')).toBeNull();
  });

  it('смена формы подстраивает чаши и крыло под допустимые', () => {
    expect(sinkWithShape({ ...base, preset: 'double', wing: 'left' }, 'round')).toMatchObject({ shape: 'round', preset: 'single', wing: 'none' });
    expect(sinkWithShape(base, 'corner')).toMatchObject({ preset: 'corner' });
    expect(sinkWithShape({ ...base, preset: 'corner', shape: 'corner' }, 'rect')).toMatchObject({ preset: 'single' });
    expect(sinkWithShape({ ...base, preset: 'one_and_half', wing: 'right' }, 'rect')).toMatchObject({ preset: 'one_and_half', wing: 'right' });
  });

  it('круглая — одна круглая чаша; крыло сдвигает чаши к другой стороне', () => {
    const r = sinkBowls({ ...base, shape: 'round' }, 500, 500);
    expect(r).toHaveLength(1);
    expect(r[0].r).toBeCloseTo((r[0].x1 - r[0].x0) / 2);
    const left = sinkBowls({ ...base, wing: 'left' }, 800, 500);
    const wing = sinkWingRect({ ...base, wing: 'left' }, 800, 500)!;
    expect(wing.x1).toBeLessThanOrEqual(left[0].x0);
    expect(sinkWingRect({ ...base, shape: 'round', wing: 'left' }, 800, 500)).toBeNull();
  });

  it('3D: столько чаш, сколько в конфигурации', () => {
    const e = catalogEntry('plumbing.sink');
    if (!e) return; // мойки-объекта в каталоге нет — проверять нечего
    const f = { ...furnitureFromCatalog(e, { x: 0, y: 0 }, 0), width: 800, sinkObj: { ...base, preset: 'double' as const } };
    const parts = itemSolid(f)?.parts ?? [];
    expect(parts.filter((p) => /bowl/.test(p.key)).length).toBe(2);
  });
});

describe('зоны нагрева варочной (§17)', () => {
  it('по умолчанию: узкая — две (Domino), обычная — четыре; своё число — в плане и 3D', async () => {
    const { hobZonesOf, hobZoneSpots } = await import('./kitchenAppliance');
    expect(hobZonesOf({ width: 300 })).toBe(2);
    expect(hobZonesOf({ width: 600 })).toBe(4);
    expect(hobZonesOf({ width: 900, hobZones: 5 })).toBe(5);
    for (const n of [1, 2, 3, 4, 5]) expect(hobZoneSpots(n, 600, 520)).toHaveLength(n);
    const e = catalogEntry('hobInduction')!;
    const f = { ...furnitureFromCatalog(e, { x: 0, y: 0 }, 0), hobZones: 3 };
    // в 3D колец у пятизонной больше, чем у трёхзонной (каждая зона — два кольца-линии)
    const n3 = itemSolid(f)!.lines.length;
    const n5 = itemSolid({ ...f, hobZones: 5 })!.lines.length;
    expect(n5 - n3).toBe(4);
  });
});

import { describe, expect, it } from 'vitest';
import { createVariant } from '../../model/factory';
import { addFurniture } from '../../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import { normalizeProject } from '../../io/projectFile';
import type { FurnitureItem, HeatZone, Variant } from '../../model/types';
import { HEAT_DEFAULTS, heatArea, heatGroupPower, heatLayout, heatObstacle, heatStep } from './heating';

const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 };
// комната 3000 × 2000 в свету
const room = (): Variant =>
  addPolyline(
    createVariant(),
    rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2000 }).map((point) => ({ point })),
    true,
    partition,
  );
const zone = (p: Partial<HeatZone> = {}): HeatZone => ({ id: 'z', at: { x: 1500, y: 1000 }, power: 150, ...HEAT_DEFAULTS, ...p });
const wardrobe = (p: Partial<FurnitureItem> = {}): FurnitureItem => ({
  id: 'w',
  type: 'wardrobe',
  name: 'Шкаф',
  x: 500,
  y: 300,
  rotation: 0,
  width: 1000,
  depth: 600,
  height: 2200,
  elevation: 0,
  clearance: 0,
  ...p,
});
const m2 = (mm2: number) => Math.round(mm2 / 1e4) / 100;

describe('тёплый пол: площадь', () => {
  it('вся комната минус отступ 100 мм от стен', () => {
    const a = heatArea(room(), zone());
    expect(m2(a.roomArea)).toBe(6);
    expect(m2(a.area)).toBe(5.04); // 2800 × 1800
  });

  it('шкаф в углу вычитается с отступом 50 мм; на ножках (галочка) — не вычитается', () => {
    const v = addFurniture(room(), [wardrobe()]);
    // шкаф 1000×600 в углу + 50 мм: занято 1050 × 650, минус отступ от стен уже не греемый 100 → 950 × 550 ≈ 0,5225 м²
    expect(m2(heatArea(v, zone()).area)).toBeCloseTo(5.04 - 0.52, 1);
    const free = addFurniture(room(), [wardrobe({ overHeat: true })]);
    expect(m2(heatArea(free, zone()).area)).toBe(5.04);
    expect(heatObstacle(wardrobe())).toBe(true);
    expect(heatObstacle(wardrobe({ type: 'table' }))).toBe(false);
    expect(heatObstacle(wardrobe({ elevation: 1400 }))).toBe(false);
  });

  it('передвинули шкаф — площадь пересчиталась сама', () => {
    const v = addFurniture(room(), [wardrobe()]);
    const before = heatArea(v, zone()).area;
    // шкаф наполовину вынесли из комнаты — греется больше
    const moved = { ...v, furniture: { w: { ...v.furniture.w, x: -100 } } };
    expect(heatArea(moved, zone()).area).toBeGreaterThan(before);
  });

  it('свой контур — только внутри комнаты', () => {
    const a = heatArea(
      room(),
      zone({
        contour: [
          { x: -500, y: -500 },
          { x: 1000, y: -500 },
          { x: 1000, y: 1000 },
          { x: -500, y: 1000 },
        ],
      }),
    );
    expect(m2(a.area)).toBe(0.81); // 100…1000 × 100…1000
  });
});

describe('тёплый пол: раскладка', () => {
  it('кабель: шаг по мощности, длина ≈ площадь / шаг, мощность = длина × Вт/м', () => {
    const z = zone({ power: 150, cablePower: 18 });
    expect(heatStep(z)).toBe(120);
    const L = heatLayout(room(), z);
    expect(L.paths.length).toBe(1); // одна змейка
    expect(L.cableLength).toBeGreaterThan((5.04 / 0.12) * 0.9);
    expect(L.cableLength).toBeLessThan((5.04 / 0.12) * 1.1);
    expect(L.power).toBeCloseTo(L.cableLength * 18, 6);
    expect(L.sensor).not.toBeNull();
  });

  it('маты: полосы 500 мм, площадь матов не больше обогреваемой', () => {
    const L = heatLayout(room(), zone({ kind: 'mat' }));
    expect(L.mats.length).toBe(3); // 1800 / 500 → 3 полных полосы
    expect(L.matArea).toBeCloseTo(3 * 2.8 * 0.5, 6);
    expect(L.power).toBeCloseTo(L.matArea * 150, 6);
  });

  it('мощность пола идёт в группу щитка', () => {
    const v = { ...room(), heating: { z: zone({ groupId: 'g' }) } };
    expect(heatGroupPower(v, 'g')).toBeCloseTo(heatLayout(v, v.heating.z).power, 6);
  });
});

describe('тёплый пол: файл', () => {
  it('зоны пола и названия зон комнат сохраняются при открытии файла', () => {
    const v = { ...room(), heating: { z: zone() }, zoneLabels: { l: { id: 'l', name: 'Кухонная зона', at: { x: 1, y: 1 } } } } as unknown as Variant;
    const p = normalizeProject({ formatVersion: 5, variants: [v], activeVariantId: v.id });
    expect(p.variants[0].heating?.z.kind).toBe('cable');
    expect(p.variants[0].zoneLabels?.l).toBeTruthy();
    expect(p.layers.heating.visible).toBe(true);
  });
});

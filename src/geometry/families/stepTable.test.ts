// Стол с понижением (13.12.2026): размеры из задания — верх 750, низ 712, панель 850, рама 40×20 в 40 от торца,
// подпятники 5 входят в высоту рамы, место для ног ≥ 980 × 712.
import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../model/catalog';
import { furnitureFromCatalog } from '../../model/items';
import type { FurnitureItem } from '../../model/types';
import { ctxOf, paramGeom, withValue } from './index';
import { stepTableLayout } from './tables';

const item = (): FurnitureItem => furnitureFromCatalog(CATALOG.find((c) => c.type === 'table.stepDown')!, { x: 0, y: 0 });
const notes = (f: FurnitureItem) => {
  const c = ctxOf(f)!;
  return c.fam.notes!(c);
};
const span = (f: FurnitureItem, key: string) => {
  const ps = paramGeom(f)!.parts.filter((p) => p.key === key);
  return { z0: Math.min(...ps.map((p) => p.z0)), z1: Math.max(...ps.map((p) => p.z1)), n: ps.length };
};

describe('стол с понижением', () => {
  it('по умолчанию: габарит 1138 × 650 × 850, верх стола 750, низ 712', () => {
    const f = item();
    expect([f.width, f.depth, f.height]).toEqual([1138, 650, 850]);
    expect(span(f, 'panel')).toMatchObject({ z0: 0, z1: 850, n: 1 });
    expect(span(f, 'top')).toMatchObject({ z0: 712, z1: 750 });
  });

  it('рама: стойки с подпятниками до низа столешницы, верх стола остаётся 750', () => {
    const f = item();
    expect(span(f, 'foot')).toMatchObject({ z0: 0, z1: 5, n: 2 });
    expect(span(f, 'leg').z0).toBe(5);
    expect(span(f, 'rail').z1).toBe(712);
    // рама — в 40 от дальнего торца, труба 40 вдоль стола
    const legs = paramGeom(f)!.parts.filter((p) => p.key === 'leg');
    expect(Math.max(...legs.flatMap((p) => p.poly.map((q) => q.x)))).toBe(1138 / 2 - 40);
    // по ширине — отступы 20 от боковых краёв
    expect(Math.min(...legs.flatMap((p) => p.poly.map((q) => q.y)))).toBe(-650 / 2 + 20);
  });

  it('место для ног 1020 × 712 — замечаний нет; короче — замечание', () => {
    const f = item();
    const L = stepTableLayout(ctxOf(f)!);
    expect(Math.round(L.legRoom)).toBe(1020);
    expect(L.knee).toBe(712);
    expect(notes(f)).toEqual([]);
    expect(notes({ ...f, width: 1050 }).map((n) => n.key)).toContain('legroom');
  });

  it('без панели — две рамы, верх стола = высота предмета', () => {
    const f0 = item();
    const f = { ...f0, height: 750, param: withValue(f0.param ?? { family: 'stepTable', config: 'panel', v: {} }, 'panel', false) };
    expect(span(f, 'panel').n).toBe(0);
    expect(span(f, 'top').z1).toBe(750);
    expect(span(f, 'foot').n).toBe(4);
  });

  it('перекладина у пола — внизу, под столешницей нет', () => {
    const f0 = item();
    const f = { ...f0, param: withValue({ family: 'stepTable', config: 'panel', v: {} }, 'rail', 'bottom') };
    expect(span(f, 'rail')).toMatchObject({ z0: 5, z1: 25 });
    expect(span(f, 'leg').z1).toBe(712);
  });
});

import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { cabinetOf, newDrawer, section } from '../../model/cabinet';
import { createVariant } from '../../model/factory';
import { addFurniture, furnitureFromCatalog } from '../../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import type { FurnitureItem, Variant } from '../../model/types';
import { checkPlan } from './clearance';
import { openingZones } from './cabinetZones';
import { computeWallGeometry } from '../walls/joints';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const room = (): Variant => addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, bearing);
const inner = (v: Variant) => checkPlan(v, computeWallGeometry(v), { comfort: 700, min: 700 }).filter((w) => w.key.startsWith('inner-'));

/** Шкаф 600 у верхней стены, дверь с петлями слева, за ней 2 внутренних ящика (или нет); gap — от левой стены. */
function cab(gap: number, inside = true): FurnitureItem {
  const f = furnitureFromCatalog(catalogEntry('kitchen-cabinet')!, { x: gap + 300, y: 300 }, 0);
  const c = cabinetOf(f)!;
  return { ...f, cabinet: { ...c, sections: [section({ doors: 1, opening: 'left', drawersInside: inside, drawers: inside ? [newDrawer(0), newDrawer(0)] : [] })] } };
}

describe('внутренние ящики за дверью (с учётом открывания двери)', () => {
  it('у внутренних ящиков своя зона выдвижения', () => {
    expect(openingZones(cab(500)).filter((x) => x.kind === 'drawer').length).toBe(2);
  });
  it('дверь у стены открывается на 90°, но не на 110° — замечание с причиной и что делать', () => {
    const w = inner(addFurniture(room(), [cab(60)]));
    expect(w.length).toBe(1);
    expect(w[0].level).toBe('note');
    expect(w[0].message).toContain('внутренние ящики за ней упрутся в полотно');
    expect(w[0].message).toContain('проставки');
  });
  it('места хватает — замечания нет; без внутренних ящиков — тоже', () => {
    expect(inner(addFurniture(room(), [cab(400)]))).toEqual([]);
    expect(inner(addFurniture(room(), [cab(60, false)]))).toEqual([]);
  });
});

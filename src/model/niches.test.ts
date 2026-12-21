import { describe, expect, it } from 'vitest';
import { cabinetParts } from '../geometry/furniture/cabinetParts';
import { checkPlan } from '../geometry/furniture/clearance';
import { computeWallGeometry } from '../geometry/walls/joints';
import { placeItem } from '../tools/furniturePlace';
import { catalogEntry } from './catalog';
import { cabinetOf, setSectionFor } from './cabinetTestUtil';
import { createVariant } from './factory';
import { addFurniture, furnitureFromCatalog, updateFurniture } from './items';
import { cabinetNiches, syncHosted } from './niches';

const put = (type: string, x: number, y: number) => furnitureFromCatalog(catalogEntry(type)!, { x, y });
const opts = { snap: true, limits: true, tol: 30, alignTol: 20, release: 60 };

describe('техника в нишах', () => {
  it('пенал под духовку и СВЧ: две ниши, фасад только на свободных участках', () => {
    const pen = put('kitchenTallOven', 1000, 300);
    const c = cabinetOf(pen)!;
    const ns = cabinetNiches(pen, c);
    expect(ns.map((n) => n.niche.kind)).toEqual(['oven', 'microwave']);
    const parts = cabinetParts(pen, c);
    expect(parts.filter((p) => p.role === 'drawerFront').length).toBe(2);
    const doors = parts.filter((p) => p.role === 'door' && !p.key.includes(':frame'));
    expect(doors.length).toBe(1); // только над СВЧ
    expect(doors[0].z0).toBeGreaterThan(ns[1].z1 - 1);
    expect(parts.filter((p) => p.role === 'niche').length).toBe(2);
  });

  it('духовка, перетащенная на пенал, встаёт в нишу по центру; СВЧ — во вторую', () => {
    const pen = put('kitchenTallOven', 1000, 300);
    let v = addFurniture(createVariant(), [pen]);
    const oven = put('oven', 1010, 320);
    const r = placeItem(v, oven, new Set(), opts);
    expect(r.item.host?.cabinetId).toBe(pen.id);
    const g = cabinetNiches(pen, cabinetOf(pen)!)[0];
    expect(r.item.elevation).toBeCloseTo(g.z0 + (600 - 595) / 2, 0);
    expect(r.item.x).toBeCloseTo(1000);
    v = addFurniture(v, [r.item]);
    const mw = placeItem(v, put('microwaveBuiltIn', 990, 300), new Set(), opts).item;
    expect(mw.host?.nicheId).toBe(cabinetNiches(pen, cabinetOf(pen)!)[1].niche.id);
    v = addFurniture(v, [mw]);
    // нет «пересечений» техники со своим шкафом
    expect(checkPlan(v, computeWallGeometry(v), { comfort: 800, min: 600 }).some((w) => w.kind === 'overlap')).toBe(false);
    // широкий холодильник в пенал не встаёт
    expect(placeItem(v, put('fridgeWide', 1000, 300), new Set(), opts).item.host).toBeUndefined();
  });

  it('техника едет за шкафом и меняет высоту вместе с нишей', () => {
    const pen = put('kitchenTallOven', 1000, 300);
    let v = addFurniture(createVariant(), [pen]);
    const oven = placeItem(v, put('oven', 1000, 300), new Set(), opts).item;
    v = addFurniture(v, [oven]);
    v = syncHosted(updateFurniture(v, [pen.id], { x: 1500, rotation: 90 }));
    expect(v.furniture[oven.id].x).toBeGreaterThan(1400);
    expect(v.furniture[oven.id].rotation).toBe(90);
    const z0 = v.furniture[oven.id].elevation;
    v = syncHosted(setSectionFor(v, pen.id, (s) => ({ niches: s.niches!.map((n, i) => (i === 0 ? { ...n, bottom: n.bottom + 200 } : n)) })));
    expect(v.furniture[oven.id].elevation).toBeCloseTo(z0 + 200);
  });
});

import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { createVariant, defaultOpening } from '../../model/factory';
import { addFurniture, addOpening, furnitureFromCatalog } from '../../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import type { FurnitureItem, Variant } from '../../model/types';
import { alignLines, placeItem } from '../../tools/furniturePlace';
import { checkPlan } from './clearance';
import { convexOverlap, footprint, pushOut } from './furniture';
import { FurnitureAligner } from './furnitureAlign';
import { computeWallGeometry } from '../walls/joints';

const bearingIn: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };

function room(): Variant {
  const pts = rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 });
  return addPolyline(createVariant(), pts.map((point) => ({ point })), true, bearingIn);
}

const item = (type: string, x: number, y: number, rotation = 0): FurnitureItem => furnitureFromCatalog(catalogEntry(type)!, { x, y }, rotation);

describe('мебель: выравнивание и препятствия', () => {
  it('выталкивает предмет из другого предмета', () => {
    const a = item('chest', 1000, 1000);
    const b = item('chest', 1500, 1000);
    const p = pushOut(b, [footprint(a)]);
    expect(convexOverlap(footprint(p), footprint(a), 0.5)).toBe(false);
    expect(p.x).toBeCloseTo(1800); // вплотную справа: 1000 + 400 + 400
  });

  it('центр предмета прилипает к центру предмета напротив', () => {
    const v0 = room();
    const sofa = item('sofa', 2000, 2500);
    const v = addFurniture(v0, [sofa]);
    const tv = item('tvStand', 1990, 300);
    const al = new FurnitureAligner();
    const lines = alignLines(v, tv, new Set());
    const r = al.apply(tv, { x: tv.x, y: tv.y }, lines, { u: true, v: false }, 30, 100);
    expect(r.x).toBeCloseTo(2000);
    expect(r.guides.length).toBe(1);
    // держится, пока курсор не уйдёт дальше release
    expect(al.apply(tv, { x: 2060, y: 300 }, lines, { u: true, v: false }, 30, 100).x).toBeCloseTo(2000);
    expect(al.apply({ ...tv, x: 2200 }, { x: 2200, y: 300 }, lines, { u: true, v: false }, 30, 100).x).toBeCloseTo(2200);
  });

  it('по центру комнаты', () => {
    const v = room();
    const t = item('table', 1990, 1490);
    const r = new FurnitureAligner().apply(t, { x: t.x, y: t.y }, alignLines(v, t, new Set()), { u: true, v: true }, 30, 100);
    expect(r.x).toBeCloseTo(2000);
    expect(r.y).toBeCloseTo(1500);
  });

  it('с ограничениями предмет не заходит в соседа', () => {
    const v = addFurniture(room(), [item('chest', 1000, 225)]);
    const raw = item('chest', 1500, 225);
    const opts = { snap: true, limits: true, tol: 30, alignTol: 20, release: 60 };
    const r = placeItem(v, raw, new Set(), opts);
    expect(convexOverlap(footprint(r.item), footprint(v.furniture[Object.keys(v.furniture)[0]]), 0.5)).toBe(false);
    const free = placeItem(v, raw, new Set(), { ...opts, limits: false });
    expect(free.item.x).toBeCloseTo(1500);
  });

  it('высокий шкаф у окна — предупреждение, низкий комод — нет (сценарий Ж: по объёму подоконника)', () => {
    const v0 = room();
    const top = Object.values(v0.walls).find((w) => v0.nodes[w.startNodeId].y === 0 && v0.nodes[w.endNodeId].y === 0)!;
    const a = v0.nodes[top.startNodeId];
    const v1 = addOpening(v0, { ...defaultOpening('window'), wallId: top.id, offset: Math.abs(2000 - a.x) }).variant;
    const tall = addFurniture(v1, [item('wardrobe', 2000, 300)]);
    expect(checkPlan(tall, computeWallGeometry(tall), { comfort: 700, min: 700 }).some((w) => w.kind === 'window')).toBe(true);
    // по реальным объёмам: низ подоконника 850 − 20 = 830 — комод 800 под ним проходит, 850 — упирается в подоконник
    const low = addFurniture(v1, [{ ...item('chest', 2000, 225), height: 800 }]);
    expect(checkPlan(low, computeWallGeometry(low), { comfort: 700, min: 700 }).some((w) => w.kind === 'window')).toBe(false);
    const same = addFurniture(v1, [item('chest', 2000, 225)]);
    const ws = checkPlan(same, computeWallGeometry(same), { comfort: 700, min: 700 }).filter((w) => w.kind === 'window');
    expect(ws.map((w) => w.message)).toEqual([expect.stringContaining('упирается в подоконник')]);
    // отодвинули от стены дальше выступа подоконника (50) — не мешает
    const off = addFurniture(v1, [item('chest', 2000, 225 + 60)]);
    expect(checkPlan(off, computeWallGeometry(off), { comfort: 700, min: 700 }).some((w) => w.kind === 'window')).toBe(false);
  });
});

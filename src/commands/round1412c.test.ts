// Замечания 14.12.2026 (третий раунд): телевизор на ножках у стены над тумбой — на её крышке, настенный — над крышкой,
// тумба ↔ телевизор центр к центру; телевизор на полу внутри тумбы при записи садится на неё.
import { beforeEach, describe, expect, it } from 'vitest';
import { catalogEntry } from '../model/catalog';
import { createProject, getActiveVariant } from '../model/factory';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { placeItem } from '../tools/furniturePlace';
import { roomContourAt } from '../tools/roomLock';
import { WALL_TV_GAP, isWallTv, syncMounted } from '../geometry/furniture/fixtureMount';
import type { FurnitureItem } from '../model/types';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const at = (type: string, x: number, y: number, rot = 0) => furnitureFromCatalog(catalogEntry(type)!, { x, y }, rot);
const tvOf = (config: string, x: number, y: number): FurnitureItem => {
  const t = at('tech.tv', x, y, 0);
  const wall = config.endsWith('wall');
  return { ...t, param: { family: 'gadget', config, v: wall ? { wall: true } : {} }, ...(wall ? { depth: 60, height: 710, elevation: 1000 } : {}) };
};
const opts = { snap: true, limits: true, tol: 300, alignTol: 10, release: 30, backTurn: true, onTop: true };
const place = (f: FurnitureItem) => placeItem(v(), f, new Set(), { ...opts, room: roomContourAt(v(), f) });

let stand: FurnitureItem;
beforeEach(() => {
  loadProject(createProject());
  commitVariant('A', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 3000 }).map((point) => ({ point })), true, props));
  // подвесная тумба спинкой к левой стене (как в проекте пользователя), центр y = 1500
  const s0 = { ...at('tvStand.wall', 175, 1500, 270), elevation: 450 };
  commitVariant('тумба', addFurniture(v(), [s0]));
  stand = Object.values(v().furniture)[0];
});

describe('телевизор и тумба', () => {
  it('на ножках: курсор перед тумбой, к стене притянуло — садится на крышку, по центру', () => {
    // перед тумбой (дальше её фасада), чуть ниже центра
    const r = place(tvOf('tv55', 500, 1420)).item;
    expect(r.mountOn).toBe(stand.id);
    expect(r.elevation).toBe(stand.elevation + stand.height);
    expect(r.y).toBeCloseTo(stand.y, 3);
  });

  it('настенный: у стены над тумбой, низ не ниже её крышки', () => {
    const tv = { ...tvOf('tv55wall', 300, 1450), elevation: 500 };
    expect(isWallTv(tv)).toBe(true);
    const r = place(tv).item;
    expect(r.mountOn).toBeUndefined();
    expect(r.elevation).toBe(stand.elevation + stand.height + WALL_TV_GAP);
    expect(r.y).toBeCloseTo(stand.y, 3);
    // спинкой к стене: x меньше центра тумбы
    expect(r.x).toBeLessThan(stand.x);
  });

  it('тумба под настенным телевизором — центр к центру', () => {
    const tv = place(tvOf('tv55wall', 300, 1500)).item;
    commitVariant('тв', addFurniture(v(), [tv]));
    const t = Object.values(v().furniture).find((f) => f.id !== stand.id)!;
    const s2 = { ...at('tvStand.wall', 400, t.y + 120, 270), elevation: 450 };
    const r = placeItem(v(), s2, new Set([stand.id]), { ...opts, room: roomContourAt(v(), s2) });
    expect(r.item.y).toBeCloseTo(t.y, 3);
    expect(r.alignGuides.length).toBe(1);
  });

  it('телевизор на полу внутри тумбы при записи садится на неё', () => {
    const tv = { ...tvOf('tv55', stand.x, stand.y), rotation: stand.rotation, elevation: 0 };
    const after = syncMounted({ ...v(), furniture: { ...v().furniture, [tv.id]: tv } }).furniture[tv.id];
    expect(after.mountOn).toBe(stand.id);
    expect(after.elevation).toBe(stand.elevation + stand.height);
  });
});

// Замечания после проверки 14.12.2026: телевизор на подвесной тумбе, плинтус в проёме пары стен, «Куплено» в смете.
import { beforeEach, describe, expect, it } from 'vitest';
import { catalogEntry } from '../model/catalog';
import { createProject, getActiveVariant } from '../model/factory';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { placeItem } from '../tools/furniturePlace';
import { roomContourAt } from '../tools/roomLock';
import { syncMounted } from '../geometry/furniture/fixtureMount';
import { buildGoods } from '../geometry/finish/estimateGoods';
import { setGoodsPrice } from './goodsActions';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const at = (type: string, x: number, y: number, rot = 0) => furnitureFromCatalog(catalogEntry(type)!, { x, y }, rot);
const opts = { snap: true, limits: true, tol: 30, alignTol: 10, release: 30, backTurn: true };

beforeEach(() => {
  loadProject(createProject());
  commitVariant('A', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 3000 }).map((point) => ({ point })), true, props));
});

describe('телевизор на подвесной тумбе у стены', () => {
  it('из каталога (0°) садится вдоль тумбы, на её верх, целиком на крышке', () => {
    // тумба спинкой к левой стене: повёрнута на 90°
    const stand = { ...at('tvStand.wall', 175, 1500, 90), elevation: 450 };
    commitVariant('тумба', addFurniture(v(), [stand]));
    const s = Object.values(v().furniture)[0];
    const tv = at('tech.tv', 175, 1900, 0);
    const room = roomContourAt(v(), tv);
    const r = placeItem(v(), tv, new Set(), { ...opts, room, onTop: true }).item;
    expect(r.mountOn).toBe(s.id);
    expect(r.rotation).toBe(s.rotation);
    expect(r.elevation).toBe(s.elevation + s.height);
    // по длине тумбы — не свисает
    expect(Math.abs(r.y - s.y) + r.width / 2).toBeLessThanOrEqual(s.width / 2 + 0.5);
    const after = syncMounted({ ...v(), furniture: { ...v().furniture, [r.id]: r } }).furniture[r.id];
    expect(after.x).toBeCloseTo(r.x, 3);
    expect(after.y).toBeCloseTo(r.y, 3);
  });
});

describe('«Куплено» — только смета', () => {
  it('отметка даёт сумму купленного, не трогая покупки мебели', () => {
    const a = at('dresser', 1000, 500);
    const b = at('dresser', 2000, 500);
    commitVariant('мебель', addFurniture(v(), [a, b]));
    const [x, y] = Object.values(v().furniture);
    setGoodsPrice('furniture', [x.id, y.id], { price: 1000 });
    setGoodsPrice('furniture', [x.id], { paid: true });
    expect(v().furniture[x.id].paid).toBe(true);
    expect(v().furniture[x.id].bought).toBeUndefined();
    const g = buildGoods(v(), useEditor.getState().project.settings);
    expect(g.total).toBe(2000);
    expect(g.paidTotal).toBe(1000);
    setGoodsPrice('furniture', [x.id], { paid: false });
    expect(v().furniture[x.id].paid).toBeUndefined();
  });
});

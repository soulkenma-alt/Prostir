// ТЗ «Умная кухня», этап 4: наличники, коробка, подоконник — одна геометрия для плана, 3D, привязок и проверок.
import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { DEFAULT_SETTINGS, createVariant, defaultLayers, defaultOpening } from '../../model/factory';
import { addFurniture, addOpening, furnitureFromCatalog } from '../../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import type { FurnitureItem, Opening, Variant } from '../../model/types';
import { placeItem } from '../../tools/furniturePlace';
import { checkPlan } from '../furniture/clearance';
import { computeWallGeometry } from './joints';
import { allTrimPieces, openingTrim } from './openingTrim';
import { buildScene } from '../solids';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const room = (): Variant => addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, bearing);
const item = (type: string, x: number, y: number, rotation = 0): FurnitureItem => furnitureFromCatalog(catalogEntry(type)!, { x, y }, rotation);
/** Проём в верхней стене (внутренняя грань y = 0) с центром в x. */
function withOpening(kind: Opening['kind'], x: number, extra: Partial<Opening> = {}): { v: Variant; o: Opening } {
  const v0 = room();
  const top = Object.values(v0.walls).find((w) => v0.nodes[w.startNodeId].y === 0 && v0.nodes[w.endNodeId].y === 0)!;
  const a = v0.nodes[top.startNodeId];
  const r = addOpening(v0, { ...defaultOpening(kind), ...extra, wallId: top.id, offset: Math.abs(x - a.x) });
  return { v: r.variant, o: Object.values(r.variant.openings)[0] };
}
const opts = { snap: true, limits: true, tol: 60, alignTol: 0, release: 0, backTurn: true };

describe('наличники и подоконник', () => {
  it('типовые размеры — с пометкой «требует уточнения»; у входной двери наличник только изнутри', () => {
    const t = openingTrim(defaultOpening('door'), 200);
    expect([t.casingWidth, t.casingThickness, t.casingSides, t.frameDepth]).toEqual([70, 10, 'both', 200]);
    expect(t.assumed.has('casingWidth')).toBe(true);
    expect(openingTrim({ ...defaultOpening('door', true), trim: { casingWidth: 90 } }, 200).assumed.has('casingWidth')).toBe(false);
    expect(openingTrim(defaultOpening('door', true), 200).casingSides).toBe('inside');
    const { v } = withOpening('door', 2000, { entrance: true });
    const pieces = allTrimPieces(v);
    expect(pieces.length).toBe(3); // два вертикальных наличника и верхний, с одной (внутренней) стороны
    expect(pieces.every((p) => p.poly.every((q) => q.y >= -0.5 && q.y <= 10.5))).toBe(true); // внутри комнаты: от грани y = 0 на 10
  });

  it('сценарий Е: шкаф у стены рядом с дверью прилипает к внешнему краю наличника, а не к линии проёма', () => {
    const { v } = withOpening('door', 2000); // проём 1600…2400, наличник 1530…1600
    // шкаф 600 подвели справа налево почти вплотную к наличнику (край на 1545 — залез в наличник на 15)
    const raw = { ...item('kitchen-cabinet', 1245, 320), rotation: 0 };
    const r = placeItem(v, raw, new Set(), opts);
    expect(r.item.x + r.item.width / 2).toBeCloseTo(1530, 0);
    // и пересечения с наличником нет
    expect(checkPlan(addFurniture(v, [r.item]), computeWallGeometry(v), { comfort: 700, min: 700 }).filter((w) => w.message.includes('наличник'))).toEqual([]);
  });

  it('Alt / «Свободно»: без привязки, разворота и выталкивания — предмет там, где отпустили; проверки остаются', () => {
    const { v } = withOpening('door', 2000);
    const raw = { ...item('kitchen-cabinet', 1255, 305), rotation: 0 }; // в 5 мм от стены (без привязки так и остаётся), край заходит на наличник
    const r = placeItem(v, raw, new Set(), { ...opts, free: true });
    expect([r.item.x, r.item.y, r.item.rotation]).toEqual([1255, 305, 0]);
    expect(r.guides).toEqual([]);
    const ws = checkPlan(addFurniture(v, [r.item]), computeWallGeometry(v), { comfort: 700, min: 700 });
    expect(ws.some((w) => w.message.includes('наличник'))).toBe(true);
  });

  it('шкаф, заехавший на наличник, — предупреждение (не критично)', () => {
    const { v } = withOpening('door', 2000);
    const f = item('kitchen-cabinet', 1300 - 30 + 0, 300); // край 1600 − 30 = 1570: на наличнике
    const ws = checkPlan(addFurniture(v, [f]), computeWallGeometry(v), { comfort: 700, min: 700 }).filter((w) => w.message.includes('наличник'));
    expect(ws.length).toBe(1);
    expect(ws[0].level).toBe('note');
  });

  it('сценарий Ж: подоконник — по высоте; высокий шкаф к нему прилипает, низкий проходит под ним', () => {
    const { v } = withOpening('window', 2000);
    // пенал 2100 у стены под окном: подоконник (выступ 50) выталкивает его вперёд
    const tall = placeItem(v, item('wardrobe', 2000, 330), new Set(), opts).item;
    expect(tall.y - tall.depth / 2).toBeGreaterThanOrEqual(49.5);
    // тумба 600 — под подоконником, у стены вплотную
    const low = placeItem(v, { ...item('chest', 2000, 240), height: 600 }, new Set(), opts).item;
    expect(low.y - low.depth / 2).toBeCloseTo(0, 0);
  });

  it('в 3D — те же детали, что на плане (подоконник и наличники с теми же размерами)', () => {
    const { v, o } = withOpening('window', 2000);
    const sc = buildScene(v, DEFAULT_SETTINGS, { layers: defaultLayers() });
    const trim = sc.prisms.filter((p) => p.pick?.kind === 'opening' && p.pick.id === o.id && p.kind === 'wall');
    const sill = allTrimPieces(v)[0];
    expect(sill.kind).toBe('sill');
    expect(trim.some((p) => p.z0 === 830 && p.z1 === 850 && JSON.stringify(p.polygon) === JSON.stringify(sill.poly))).toBe(true);
  });
});

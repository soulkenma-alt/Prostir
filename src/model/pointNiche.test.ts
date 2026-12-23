// Прибор в нише и высота до края прибора (22.12.2026).
import { describe, expect, it } from 'vitest';
import { pointTieDims } from '../geometry/eng/eng';
import { pointParts } from '../geometry/eng/pointSolids';
import { getDerived } from '../geometry/derived';
import { buildScene } from '../geometry/solids';
import { POINT_CATALOG } from './engCatalog';
import { addPoints, makePoint, pointPos } from './eng';
import { createVariant, DEFAULT_SETTINGS, defaultLayers, defaultNiche } from './factory';
import { addOpening } from './items';
import { addPolyline, rectangleCorners, type WallProps } from './ops';
import { devicesIntoNiches, nicheNear, nicheOf, pointPlace, seatInNiche } from './pointNiche';
import { pointBody } from './pointLook';
import { edgeRise, pointBox, shownHeight } from './pointSize';
import type { EngPoint, Variant } from './types';

const props: WallProps = { thickness: 300, kind: 'bearing', alignment: 'right', height: 2700 };
/** Комната 4000 × 3000, в верхней стене ниша 1500 × 800 от пола, глубина 150, середина — 2000. */
function room(w = 1500, h = 800, sill = 0) {
  const v0 = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, props);
  const wallId = Object.values(v0.walls).find((x) => v0.nodes[x.startNodeId].y === 0 && v0.nodes[x.endNodeId].y === 0)!.id;
  // сторона, смотрящая в комнату
  const side = (['min', 'max'] as const).find((s) => pointPos(v0, { host: { wallId, side: s, offset: 2000 } } as EngPoint).rotation === 0)!;
  const v = addOpening(v0, { ...defaultNiche(), wallId, offset: 2000, width: w, height: h, sill, cut: { kind: 'recess', side, depth: 150 } }).variant;
  return { v, wallId, side };
}
const put = (r: ReturnType<typeof room>, type: string, offset: number, height: number): { v: Variant; p: EngPoint } => {
  const p = { ...makePoint(type, { x: 0, y: 0 }, 0, { wallId: r.wallId, side: r.side, offset }, height, false), id: 'P' };
  return { v: addPoints(r.v, [p]), p };
};

describe('прибор в нише', () => {
  it('целиком внутри — стоит на дне ниши, расстояния — до её краёв', () => {
    const { v, p } = put(room(), 'radiator', 2000, 150);
    expect(nicheOf(v, p)).toBeTruthy();
    expect(pointPlace(v, p).y).toBeCloseTo(pointPos(v, p).y - 150);
    const td = pointTieDims(v, p)!;
    expect([td.toStart - td.half, td.toEnd - td.half]).toEqual([350, 350]);
    expect(td.niche).toBeTruthy();
    // и в 3D — в глубине стены
    const sc = buildScene(v, DEFAULT_SETTINGS, { layers: defaultLayers() });
    const ys = sc.prisms.filter((q) => q.pick?.kind === 'points').flatMap((q) => q.polygon.map((k) => k.y));
    expect(Math.min(...ys)).toBeLessThan(pointPos(v, p).y - 50);
  });
  it('вне ниши — на грани стены, расстояния — до углов комнаты', () => {
    const { v, p } = put(room(), 'radiator', 700, 150);
    expect(nicheOf(v, p)).toBeNull();
    expect(nicheNear(v, p)).toBeNull();
    expect(pointPlace(v, p)).toEqual(pointPos(v, p));
    expect(pointTieDims(v, p)!.niche).toBeNull();
  });
  it('торчит выше ниши и сбоку — встаёт внутрь, сдвигаясь ровно настолько, чтобы поместиться', () => {
    const { v, p } = put(room(), 'radiator', 2500, 325);
    const q = seatInNiche(v, p)!;
    expect(q.height).toBe(300);
    expect(q.host!.offset).toBeCloseTo(2350);
    expect(nicheOf(v, q)).toBeTruthy();
    // при открытии проекта — то же
    expect(devicesIntoNiches(v).points.P.height).toBe(300);
  });
  it('не помещается — остаётся на стене и об этом известно', () => {
    const { v, p } = put(room(600, 600, 100), 'radiator', 2000, 150);
    expect(seatInNiche(v, p)).toBeNull();
    expect(nicheNear(v, p)?.fits).toBe(false);
    expect(devicesIntoNiches(v)).toBe(v);
  });
  it('розетка над радиаторной нишей и точка с другой стороны стены — не в нише', () => {
    const r = room();
    const a = put(r, 'socket', 2000, 1200);
    expect(nicheOf(a.v, a.p)).toBeNull();
    const back = { ...a.p, height: 400, host: { ...a.p.host!, side: r.side === 'max' ? ('min' as const) : ('max' as const) } };
    expect(nicheOf(a.v, back)).toBeNull();
  });
  it('в круглой нише угол прибора не должен выходить за контур', () => {
    const r = room(600, 600, 900);
    const id = Object.keys(r.v.openings)[0];
    const v = { ...r.v, openings: { [id]: { ...r.v.openings[id], profile: { shape: 'circle' } } } } as Variant;
    expect(nicheOf(v, put({ ...r, v }, 'socket', 2000, 1200).p)).toBeTruthy();
    expect(nicheOf(v, put({ ...r, v }, 'socket', 1760, 950).p)).toBeNull();
  });
  it('комнаты и точки без ниш не меняются', () => {
    const v = createVariant();
    expect(devicesIntoNiches(v)).toBe(v);
    expect(getDerived(v).rooms).toHaveLength(0);
  });
});

describe('высота до края прибора', () => {
  it('размер прибора — тот же, что рисуется в 3D', () => {
    for (const t of POINT_CATALOG) {
      if (t.symbol === 'riser' || t.mount === 'floor') continue;
      const b = pointBox({ type: t.type });
      const parts = pointParts(t);
      const lo = Math.min(...parts.map((q) => q.z0));
      const hi = Math.max(...parts.map((q) => q.z1));
      // крышка, подводки снизу и розетка вокруг трубы — не в счёт
      const extra = ['boiler', 'water', 'mixer'].includes(t.symbol) ? 75 : pointBody({ type: t.type }) ? 21 : 1.5;
      // выводы полотенцесушителя, бойлера и котла — под прибором: 50 мм и накладка
      expect(Math.abs(b.lo - lo), `${t.type} низ`).toBeLessThanOrEqual(['towelRail', 'boiler', 'heatBoiler'].includes(t.type) ? 80 : extra);
      expect(Math.abs(b.hi - hi), `${t.type} верх`).toBeLessThanOrEqual(extra);
      expect(b.w, t.type).toBeGreaterThan(0);
    }
  });
  it('низ + размер = верх; поставили по низу или по верху — показывается то же число', () => {
    for (const t of POINT_CATALOG) {
      const b = pointBox({ type: t.type });
      for (const from of ['bottom', 'top'] as const) expect(shownHeight({ type: t.type, height: 500 + edgeRise({ type: t.type }, from) }, from)).toBeCloseTo(500);
      const p = { type: t.type, height: 1000 };
      expect(shownHeight(p, 'top') - shownHeight(p, 'bottom')).toBeCloseTo(b.hi - b.lo);
    }
  });
});

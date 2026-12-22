// Вид инженерии (22.12.2026): настоящие размеры приборов, подписи, раздвинутые значки, трубы в 3D.
import { hasPorts } from './devicePorts';
import { describe, expect, it } from 'vitest';
import { createVariant, DEFAULT_SETTINGS, defaultLayers } from '../../model/factory';
import { addPoints, makePoint, pointPos } from '../../model/eng';
import { POINT_CATALOG } from '../../model/engCatalog';
import { pointBody, pointCaption, pointShort } from '../../model/pointLook';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import type { EngPoint, Variant } from '../../model/types';
import { engLabels } from '../../render/engLabels3d';
import { fitLabels, iconPoly, labelPoly } from '../../render/engLabelFit';
import { convexOverlap } from '../furniture/furniture';
import { hitEng } from '../../tools/engEdit';
import { buildScene } from '../solids';
import { getDerived } from '../derived';
import { pointTieDims } from './eng';
import { planSpots } from './planSpots';
import { pipeParts, pointParts } from './pointSolids';

const props: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const room = (): Variant =>
  addPolyline(
    createVariant(),
    rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
    true,
    props,
  );
const wallOf = (v: Variant) => Object.values(v.walls).find((w) => v.nodes[w.startNodeId].y === 0 && v.nodes[w.endNodeId].y === 0)!.id;
const at = (v: Variant, id: string, type: string, offset: number, extra: Partial<EngPoint> = {}): EngPoint => {
  const wallId = wallOf(v);
  const side = getDerived(v).roomSides.get(wallId)?.max ? 'max' : 'min';
  const p = makePoint(type, { x: 0, y: 0 }, 0, { wallId, side, offset }, 500, false);
  const pos = pointPos(v, p);
  return { ...p, id, x: pos.x, y: pos.y, rotation: pos.rotation, ...extra };
};

describe('вид инженерии', () => {
  it('у каждой точки каталога есть свой вид в 3D', () => {
    for (const t of POINT_CATALOG) expect(pointParts(t).length, t.type).toBeGreaterThan(0);
  });
  it('крупный прибор в 3D не выходит за габарит на плане', () => {
    for (const t of POINT_CATALOG) {
      const b = pointBody({ type: t.type });
      if (!b) continue;
      const xs = pointParts(t).flatMap((q) => q.poly.map((k) => k.x));
      // патрубки радиатора и полотенцесушителя идут в стену сбоку от прибора — до 60 мм и накладка
      const pipes = hasPorts(t.type) ? 2 * 90 : 0;
      expect(Math.max(...xs) - Math.min(...xs), t.type).toBeLessThanOrEqual(b.w + pipes + 0.01);
    }
  });
  it('подпись говорит, что это: вода, слив с диаметром, радиатор с размером; розетка — только высота', () => {
    const p = (type: string, extra: Partial<EngPoint> = {}) => ({ id: 'a', x: 0, y: 0, rotation: 0, host: null, height: 500, type, ...extra }) as EngPoint;
    expect(pointCaption(p('cold', { height: 511 }), String)).toBe('Холодная h 500');
    expect(pointShort(p('drain50', { diameter: 40 }))).toBe('Слив Ø40');
    expect(pointCaption(p('radiator', { height: 150 }), String)).toBe('Радиатор 800, h 150');
    expect(pointCaption(p('floorDrain', { height: 0 }), String)).toBe('Трап');
    expect(pointCaption(p('lvPanel', { label: 'Мой щит', height: 730 }), String)).toBe('Мой щит h 500');
    expect(pointShort(p('socket'))).toBe('');
  });
  it('близкие выводы на плане расходятся, крупно — стоят на своих местах; щелчок попадает по значку', () => {
    let v = room();
    const ps = [at(v, 'h', 'hot', 1500), at(v, 'd', 'drain50', 1575), at(v, 'c', 'cold', 1650)];
    v = addPoints(v, ps);
    const small = planSpots(v, ps, 0.08);
    const d = (a: string, b: string) => Math.hypot(small.get(a)!.at.x - small.get(b)!.at.x, small.get(a)!.at.y - small.get(b)!.at.y) * 0.08;
    expect(d('h', 'd')).toBeGreaterThanOrEqual(14);
    expect(d('d', 'c')).toBeGreaterThanOrEqual(14);
    expect(small.get('d')!.dense).toBe(true);
    const big = planSpots(v, ps, 0.5);
    for (const p of ps) expect(big.get(p.id)!.moved).toBe(false);
    const layers = defaultLayers();
    const spots = planSpots(v, ps, 1); // масштаб вида в сторе по умолчанию проверяется самим hitEng
    for (const p of ps) expect(hitEng(v, spots.get(p.id)!.pos, 1, { kind: 'none' }, layers as never, 'top')).toBeTruthy();
  });
  it('место радиатора — до его краёв', () => {
    let v = room();
    const p = at(v, 'r', 'radiator', 2000);
    v = addPoints(v, [p]);
    expect(pointTieDims(v, p)!.half).toBe(400);
  });
  it('труба: спуск — вертикальный отрезок, по полу — брус; трасса в сцене есть', () => {
    const parts = pipeParts(
      [
        { x: 0, y: 0, z: 500 },
        { x: 0, y: 0, z: 50 },
        { x: 1000, y: 0, z: 50 },
      ],
      25,
    );
    expect(parts).toHaveLength(2);
    expect([parts[0].z0, parts[0].z1]).toEqual([50, 500]);
    const v = {
      ...room(),
      routes: {
        R: {
          id: 'R',
          system: 'drain',
          points: [
            { x: 500, y: 500 },
            { x: 1500, y: 500 },
          ],
          attach: [null, null],
          level: 'floor',
          auto: false,
          closed: false,
        },
      },
    } as unknown as Variant;
    const sc = buildScene(v, DEFAULT_SETTINGS, { layers: defaultLayers() });
    expect(sc.prisms.filter((q) => q.pick?.kind === 'route')).toHaveLength(1);
  });
  it('таблички 3D: соседние выводы — одной, розетка — без неё', () => {
    let v = room();
    const ps = [at(v, 'h', 'hot', 1500), at(v, 'c', 'cold', 1650), at(v, 's', 'socket', 2500), at(v, 'b', 'boiler', 3200)];
    v = addPoints(v, ps);
    const l = engLabels(v, ps);
    expect(l).toHaveLength(2);
    expect(l.flatMap((x) => x.lines.map((q) => q.text)).sort()).toEqual(['Бойлер', 'Горячая', 'Холодная']);
  });
});

describe('подписи без наложений', () => {
  const text = (p: EngPoint, full: boolean) => [pointCaption(p, String, full)];
  const crowd = () => {
    let v = room();
    const ps = ['hot', 'drain50', 'cold', 'coldToilet', 'boiler', 'hotShower', 'coldShower', 'meterCold'].map((t, i) => at(v, `p${i}`, t, 1000 + i * 90));
    ps.push({ ...at(v, 'mid', 'floorDrain', 1300), host: null, y: 500, height: 0 });
    v = addPoints(v, ps);
    return { v, ps };
  };
  it('показанные подписи не задевают ни друг друга, ни чужие значки — в любом масштабе', () => {
    const { v, ps } = crowd();
    for (const s of [0.05, 0.08, 0.15, 0.3]) {
      const spots = planSpots(v, ps, s);
      const { show } = fitLabels(ps, spots, s, text);
      const on = ps.filter((p) => show.get(p.id) !== 'none').map((p) => ({ p, q: labelPoly(p, spots.get(p.id)!, text(p, show.get(p.id) === 'full'), s) }));
      expect(on.length).toBeGreaterThan(0);
      for (const a of on) {
        for (const b of on) if (a !== b) expect(convexOverlap(a.q, b.q, 0.5 / s), `${a.p.id} ${b.p.id} ${s}`).toBe(false);
        for (const b of ps) if (a.p.id !== b.id) expect(convexOverlap(a.q, iconPoly(b, spots.get(b.id)!, s), 0.5 / s), `${a.p.id} значок ${b.id} ${s}`).toBe(false);
      }
    }
  });
  it('выбранная подписана всегда; крупно подписаны все', () => {
    const { v, ps } = crowd();
    for (const p of ps) expect(fitLabels(ps, planSpots(v, ps, 0.05), 0.05, text, (q) => q.id === p.id).show.get(p.id)).toBe('full');
    const far = ps.slice(0, 4);
    expect([...fitLabels(far, planSpots(v, far, 0.5), 0.5, text).show.values()]).toEqual(['full', 'full', 'full', 'full']);
  });
});

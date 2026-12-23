import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, createVariant, defaultLayers, defaultOpening } from '../model/factory';
import { addOpening } from '../model/items';
import { addPolyline, rectangleCorners, setWallLength, type WallProps } from '../model/ops';
import type { Variant } from '../model/types';
import { signedArea } from './polygon';
import { buildScene, sceneInRoom, type Prism } from './solids';
import { getDerived } from './derived';

const bearingIn: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const room = (): Variant => addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, bearingIn);
const top = (v: Variant) => Object.values(v.walls).find((w) => v.nodes[w.startNodeId].y === 0 && v.nodes[w.endNodeId].y === 0)!;
const vol = (p: Prism) => Math.abs(signedArea(p.polygon)) * (p.z1 - p.z0);
const opts = { layers: defaultLayers() };

describe('3D-модель из данных плана', () => {
  it('окно вырезает в стене ровно свой объём', () => {
    const v0 = room();
    const w = top(v0);
    const full = buildScene(v0, DEFAULT_SETTINGS, opts).prisms.filter((p) => p.kind === 'wall' && p.pick?.kind === 'walls' && p.pick.id === w.id);
    const v = addOpening(v0, { ...defaultOpening('window'), wallId: w.id, offset: 2000 }).variant;
    const s = buildScene(v, DEFAULT_SETTINGS, opts);
    const cut = s.prisms.filter((p) => p.kind === 'wall' && p.pick?.kind === 'walls' && p.pick.id === w.id);
    const before = full.reduce((a, p) => a + vol(p), 0);
    const after = cut.reduce((a, p) => a + vol(p), 0);
    expect(before - after).toBeCloseTo(1300 * 200 * 1400, -3); // типовое окно 1300 × 1400
    // слева и справа во всю высоту, под окном, над окном: в самом окне стены нет
    expect(cut.length).toBeGreaterThanOrEqual(4);
    expect(s.prisms.some((p) => p.kind === 'glass')).toBe(true);
  });

  it('пол комнаты и высота стен; изменение плана сразу меняет 3D', () => {
    const v = room();
    const s = buildScene(v, DEFAULT_SETTINGS, opts);
    const floor = s.prisms.find((p) => p.kind === 'floor')!;
    expect(Math.abs(signedArea(floor.polygon)) / 1e6).toBeCloseTo(12);
    expect(Math.max(...s.prisms.filter((p) => p.kind === 'wall').map((p) => p.z1))).toBe(2700);
    const v2 = setWallLength(v, top(v).id, 5000);
    const f2 = buildScene(v2, DEFAULT_SETTINGS, opts).prisms.find((p) => p.kind === 'floor')!;
    expect(Math.abs(signedArea(f2.polygon)) / 1e6).toBeCloseTo(13.5); // без фиксации углов двигается один конец — трапеция
  });

  it('короб: выдавливание контура от своей высоты от пола', () => {
    const v = {
      ...room(),
      boxes: {
        b: { id: 'b', name: 'Короб', shape: 'poly' as const, x: 0, y: 0, rotation: 0, width: 0, depth: 0, height: 1000, elevation: 1700, points: rectangleCorners({ x: 0, y: 0 }, { x: 300, y: 300 }) },
      },
    };
    const b = buildScene(v, DEFAULT_SETTINGS, opts).prisms.find((p) => p.kind === 'box')!;
    expect([b.z0, b.z1]).toEqual([1700, 2700]);
  });

  it('дверь на общей стене двух комнат прорезает обе совпавшие стены', () => {
    // комната B примыкает снизу: её внутренняя грань — по наружной грани стены A
    const a = room();
    const v0 = addPolyline(a, rectangleCorners({ x: 0, y: -3200 }, { x: 4000, y: -200 }).map((point) => ({ point })), true, bearingIn);
    const wa = top(v0);
    const wb = Object.values(v0.walls).find((w) => v0.nodes[w.startNodeId].y === -200 && v0.nodes[w.endNodeId].y === -200)!;
    const volOf = (v: Variant, id: string) => buildScene(v, DEFAULT_SETTINGS, opts).prisms.filter((p) => p.kind === 'wall' && p.pick?.kind === 'walls' && p.pick.id === id).reduce((x, p) => x + vol(p), 0);
    const v = addOpening(v0, { ...defaultOpening('door'), wallId: wa.id, offset: 2000 }).variant;
    const door = 800 * 200 * 2000;
    expect(volOf(v0, wa.id) - volOf(v, wa.id)).toBeCloseTo(door, -3);
    expect(volOf(v0, wb.id) - volOf(v, wb.id)).toBeCloseTo(door, -3);
    // полотно — одно (только в своей стене)
    expect(buildScene(v, DEFAULT_SETTINGS, opts).prisms.filter((p) => p.kind === 'leaf').length).toBe(1);
  });

  it('балконная дверь в оконном блоке — стекло; двустворчатая дверь — две створки', () => {
    const v0 = room();
    const w = top(v0);
    const bal = addOpening(v0, { ...defaultOpening('window'), wallId: w.id, offset: 2000, balconyDoor: { side: 'start', width: 700, height: 2100 } }).variant;
    const s = buildScene(bal, DEFAULT_SETTINGS, opts);
    expect(s.prisms.filter((p) => p.kind === 'glass').length).toBe(3); // две створки окна и балконная дверь — у каждой своё стекло
    expect(s.prisms.some((p) => p.kind === 'leaf')).toBe(false);
    const dbl = addOpening(v0, { ...defaultOpening('door'), width: 1200, doorType: 'double', wallId: w.id, offset: 2000 }).variant;
    expect(buildScene(dbl, DEFAULT_SETTINGS, opts).prisms.filter((p) => p.kind === 'leaf').length).toBe(2);
  });
});

describe('3D: выбранная комната', () => {
  it('показывает пол и стены комнаты, соседнюю комнату скрывает; проект не меняется', () => {
    // две комнаты рядом, между ними зазор 3 м
    const v = addPolyline(room(), rectangleCorners({ x: 7000, y: 0 }, { x: 10000, y: 3000 }).map((point) => ({ point })), true, bearingIn);
    const all = buildScene(v, DEFAULT_SETTINGS, opts);
    const rooms = getDerived(v).rooms;
    const left = rooms.find((r) => r.labelPoint.x < 5000)!;
    const only = sceneInRoom(all, left.contour);
    expect(only.prisms.filter((p) => p.kind === 'floor').length).toBe(1);
    expect(only.prisms.some((p) => p.polygon.some((q) => q.x > 6000))).toBe(false);
    expect(only.prisms.filter((p) => p.kind === 'wall').length).toBeGreaterThanOrEqual(4);
    expect(only.bounds.maxX).toBeLessThan(5000);
    expect(all.prisms.length).toBeGreaterThan(only.prisms.length);
  });
});

// Дифф «демонтаж / монтаж» относительно исходной планировки (ТЗ п. 16).
import { describe, expect, it } from 'vitest';
import { createProject, defaultOpening, getActiveVariant } from '../model/factory';
import { addOpening } from '../model/items';
import { addPolyline, addWall, deleteWalls, rectangleCorners, splitWallAt } from '../model/ops';
import type { Variant, WallKind } from '../model/types';
import { diffTotals, rebuildDiff } from './rebuildDiff';

const props = (kind: WallKind) => ({ thickness: kind === 'bearing' ? 200 : 100, kind, alignment: 'left' as const, height: 2700 });
const base = (): Variant => addPolyline(getActiveVariant(createProject()), rectangleCorners({ x: 0, y: 0 }, { x: 6000, y: 3000 }).map((point) => ({ point })), true, props('bearing'));
const withPart = (v: Variant, x: number) => addWall(v, { point: { x, y: 0 } }, { point: { x, y: 3000 } }, props('partition'));
const horiz = (v: Variant, y: number) => Object.values(v.walls).find((w) => w.kind === 'bearing' && v.nodes[w.startNodeId].y === y && v.nodes[w.endNodeId].y === y)!;
const part = (v: Variant) => Object.values(v.walls).find((w) => w.kind === 'partition')!;

describe('демонтаж / монтаж', () => {
  it('тот же вариант — пусто', () => {
    const b = withPart(base(), 2000);
    expect(rebuildDiff(b, b).empty).toBe(true);
  });

  it('разделение стены без изменения формы — пусто', () => {
    const b = base();
    const p = splitWallAt(b, horiz(b, 0).id, { x: 2500, y: 0 }).variant;
    expect(Object.keys(p.walls).length).toBeGreaterThan(Object.keys(b.walls).length);
    expect(rebuildDiff(b, p).empty).toBe(true);
  });

  it('новая перегородка — монтаж её длины, демонтажа нет', () => {
    const b = base();
    const d = rebuildDiff(b, withPart(b, 2000));
    expect(d.demolish).toHaveLength(0);
    expect(d.mount).toHaveLength(1);
    expect(d.mount[0].kind).toBe('partition');
    expect(d.mount[0].length).toBeGreaterThan(2500) // в свету между несущими (концы в их толще — не новая стена);
    expect(d.mount[0].length).toBeLessThan(3001);
    expect(d.bearingTouched).toBe(false);
  });

  it('перегородку перенесли — демонтаж старой и монтаж новой', () => {
    const b = withPart(base(), 2000);
    const p = withPart(deleteWalls(b, [part(b).id]), 4000);
    const d = rebuildDiff(b, p);
    expect(d.demolish).toHaveLength(1);
    expect(d.mount).toHaveLength(1);
    const t = diffTotals(d);
    expect(t.demolishLength).toBeCloseTo(t.mountLength, 1);
    // объём = площадь в плане × высота
    expect(t.mountVolume).toBeCloseTo(0.1 * 2.6 * 2.7, 2) // 100 мм × 2600 в свету × 2700;
  });

  it('новый проём в стене исходной — пробить; заложили проём — заделать', () => {
    const b = withPart(base(), 2000);
    const p = addOpening(b, { ...defaultOpening('passage'), wallId: part(b).id, offset: 1500 }).variant;
    const d = rebuildDiff(b, p);
    expect(d.demolish).toHaveLength(0);
    expect(d.cuts).toHaveLength(1);
    expect(d.cuts[0].reason).toBe('new');
    expect(d.cuts[0].bearing).toBe(false);
    const o = Object.values(p.openings)[0];
    expect(d.cuts[0].area).toBeCloseTo(o.width * o.height, 0);
    const back = rebuildDiff(p, b);
    expect(back.fills).toHaveLength(1);
    expect(back.fills[0].reason).toBe('removed');
  });

  it('проём расширили — пробить только прибавку', () => {
    const b0 = withPart(base(), 2000);
    const b = addOpening(b0, { ...defaultOpening('passage'), wallId: part(b0).id, offset: 1500, width: 800 }).variant;
    const o = Object.values(b.openings)[0];
    const p = { ...b, openings: { [o.id]: { ...o, width: 1200 } } };
    const d = rebuildDiff(b, p);
    expect(d.cuts).toHaveLength(1);
    expect(d.cuts[0].reason).toBe('resize');
    expect(d.cuts[0].area).toBeCloseTo(400 * o.height, 0);
    expect(d.fills).toHaveLength(0);
  });

  it('проём в несущей стене — пометка о согласовании', () => {
    const b = base();
    const p = addOpening(b, { ...defaultOpening('door'), wallId: horiz(b, 0).id, offset: 3000 }).variant;
    const d = rebuildDiff(b, p);
    expect(d.cuts).toHaveLength(1);
    expect(d.cuts[0].bearing).toBe(true);
    expect(d.bearingTouched).toBe(true);
  });

  it('снесли перегородку с дверью — объём без пустоты проёма, проём отдельно не заделывается', () => {
    const b0 = withPart(base(), 2000);
    const b = addOpening(b0, { ...defaultOpening('door'), wallId: part(b0).id, offset: 1500 }).variant;
    const p = deleteWalls(b, [part(b).id]);
    const d = rebuildDiff(b, p);
    expect(d.demolish).toHaveLength(1);
    expect(d.fills).toHaveLength(0);
    const full = d.demolish[0].area * 2700;
    expect(d.demolish[0].volume).toBeLessThan(full);
  });
});

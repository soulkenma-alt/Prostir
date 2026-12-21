import { describe, expect, it } from 'vitest';
import { getDerived } from '../geometry/derived';
import { wallPairs } from '../geometry/walls/pairs';
import { buildScene } from '../geometry/solids';
import { DEFAULT_SETTINGS, createVariant, defaultLayers } from './factory';
import { addPolyline, demolishWalls, rectangleCorners, restoreWalls, type WallProps } from './ops';
import type { Variant } from './types';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 };
const P = (x: number, y: number) => ({ point: { x, y } });
const areas = (v: Variant) => getDerived(v).rooms.map((r) => Math.round(r.area / 1e4) / 100).sort((a, b) => a - b);

describe('демонтаж', () => {
  it('перегородка под демонтаж: остаётся на плане, но комнаты объединяются; снять — снова две', () => {
    let v = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 6000, y: 3000 }).map((point) => ({ point })), true, bearing);
    v = addPolyline(v, [P(2000, 0), P(2000, 3000)], false, { ...partition, alignment: 'center' });
    expect(areas(v)).toEqual([5.85, 11.85]);
    const id = Object.values(v.walls).find((w) => w.kind === 'partition')!.id;
    const d = demolishWalls(v, [id]);
    expect(d.walls[id].demolish).toBe(true);
    // стена на плане есть, комната одна — вся площадь
    expect(getDerived(d).geom.walls.has(id)).toBe(true);
    expect(areas(d)).toEqual([18]);
    const back = restoreWalls(d, [id]);
    expect(areas(back)).toEqual([5.85, 11.85]);
  });

  it('у связанной пары сносится только участок наложения в обеих стенах', () => {
    // A 4000×3000 и B справа 3000×2000 — общий участок 2000 по высоте
    let v = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, bearing);
    v = addPolyline(v, rectangleCorners({ x: 4400, y: 0 }, { x: 7400, y: 2000 }).map((point) => ({ point })), true, bearing);
    const pairs = wallPairs(v);
    expect(pairs).toHaveLength(1);
    const d = demolishWalls(v, [pairs[0].a]);
    const gone = Object.values(d.walls).filter((w) => w.demolish);
    expect(gone).toHaveLength(2);
    for (const w of gone) {
      const a = d.nodes[w.startNodeId];
      const b = d.nodes[w.endNodeId];
      expect(Math.abs(a.y - b.y)).toBeCloseTo(2000, 3);
    }
    // одна комната вместо двух; часть стены A ниже 2000 стоит
    expect(getDerived(d).rooms).toHaveLength(1);
    expect(Object.values(d.walls).some((w) => !w.demolish && d.nodes[w.startNodeId].x === 4000 && d.nodes[w.endNodeId].x === 4000)).toBe(true);
  });

  it('в 3D стены под демонтаж нет', () => {
    let v = addPolyline(createVariant(), [P(0, 0), P(3000, 0)], false, partition);
    const id = Object.keys(v.walls)[0];
    const count = (x: Variant) => buildScene(x, DEFAULT_SETTINGS, { layers: defaultLayers() }).prisms.filter((p) => p.kind === 'wall').length;
    expect(count(v)).toBeGreaterThan(0);
    v = demolishWalls(v, [id]);
    expect(count(v)).toBe(0);
  });
});

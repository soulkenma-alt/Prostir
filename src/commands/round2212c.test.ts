// Замечания 22.12.2026: пол и рёбра у ниши, сдвиг мебели стрелками.
import { beforeEach, describe, expect, it } from 'vitest';
import { doorwayStrips } from '../geometry/finish/doorwayFloor';
import { buildScene } from '../geometry/solids';
import { catalogEntry } from '../model/catalog';
import { wallHostAt } from '../model/eng';
import { createProject, defaultLayers, defaultNiche, defaultOpening, DEFAULT_SETTINGS, getActiveVariant } from '../model/factory';
import { addFurniture, addOpening, furnitureFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners } from '../model/ops';
import type { FurnitureItem, Point, Variant } from '../model/types';
import { commitVariant, setSelection, undo, useEditor } from '../store/editor';
import { nudgeFurniture, nudgeVector } from './nudgeActions';

const cur = () => getActiveVariant(useEditor.getState().project);
beforeEach(() => {
  const project = createProject();
  useEditor.setState({ project, previewBase: null, past: [], future: [], selection: { kind: 'none' }, workspace: 'design', viewMode: '2d', tool: 'select', dialog: null, freeMove: false });
  const v = getActiveVariant(project);
  const pts = rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point }));
  commitVariant('комната', addPolyline(v, pts, true, { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 }));
});
const wall = () => wallHostAt(cur(), { x: 2000, y: 5 }, 100)!.host;
const niche = (v: Variant, offset: number, sill = 0) => {
  const h = wall();
  return addOpening(v, { ...defaultNiche(), wallId: h.wallId, offset, width: 1000, height: 600, sill, cut: { kind: 'recess', side: h.side, depth: 85 } });
};
const scene = (v: Variant) => buildScene(v, DEFAULT_SETTINGS, { layers: defaultLayers() });
/** Рёбра стены у грани комнаты (y ≈ 0): [x0, z0, x1, z1]. */
const faceEdges = (v: Variant) => {
  const out: number[][] = [];
  for (const p of scene(v).prisms)
    for (let i = 0; i + 1 < (p.edges?.length ?? 0); i += 2) {
      const [a, b] = [p.edges![i], p.edges![i + 1]];
      if (Math.abs(a.y) < 1 && Math.abs(b.y) < 1) out.push([a.x, a.z, b.x, b.z].map(Math.round));
    }
  return out;
};

describe('ниша от пола', () => {
  it('пол комнаты заходит в неё до задней стенки; поднятая ниша пола не трогает', () => {
    const r = niche(cur(), 2000);
    const s = doorwayStrips(r.variant);
    expect(s).toHaveLength(1);
    const ys = s[0].polygon.map((p) => p.y);
    expect([Math.min(...ys), Math.max(...ys)].map((y) => Math.round(y))).toEqual([-85, 0]);
    expect(doorwayStrips(niche(cur(), 2000, 300).variant)).toEqual([]);
  });
  it('на ровной стене нет швов: только контур ниши и края стены', () => {
    const e = faceEdges(niche(cur(), 2000).variant);
    // над нишей вертикальных линий нет
    expect(e.filter(([x0, z0, x1, z1]) => Math.abs(x0 - x1) < 1 && x0 > 10 && x0 < 3990 && Math.max(z0, z1) > 601)).toEqual([]);
    // бока и верх ниши есть, внизу линии нет
    expect(e.filter(([x0, , x1, z1]) => Math.abs(x0 - x1) < 1 && x0 > 10 && x0 < 3990 && z1 <= 601)).toHaveLength(2);
    expect(e.some(([x0, z0, x1, z1]) => z0 === 600 && z1 === 600 && Math.abs(x1 - x0) === 1000)).toBe(true);
    expect(e.some(([x0, z0, x1, z1]) => z0 === 0 && z1 === 0 && Math.min(x0, x1) < 2000 && Math.max(x0, x1) > 2000)).toBe(false);
  });
  it('вплотную к двери: у общего края линии нет', () => {
    const h = wall();
    const door = addOpening(cur(), { ...defaultOpening('door'), wallId: h.wallId, offset: 1050, width: 900 });
    const r = niche(door.variant, 2000);
    const near = scene(r.variant).lines.filter((l) => l.pick.kind === 'opening' && l.pick.id === r.id);
    const front = near.filter((l) => l.points.every((p) => p.y > -2));
    expect(front).toHaveLength(1);
    expect(front[0].closed).toBeUndefined();
    expect(front[0].points).toHaveLength(3);
  });
});

describe('мебель стрелками', () => {
  const put = (at: Point, rotation = 0, id = 'n'): FurnitureItem => {
    const f = { ...furnitureFromCatalog(catalogEntry('nightstand')!, at, rotation), id, x: at.x, y: at.y };
    commitVariant('мебель', addFurniture(cur(), [f]));
    setSelection({ kind: 'furniture', ids: [id] });
    return cur().furniture[id];
  };
  const at = (id = 'n') => [cur().furniture[id].x, cur().furniture[id].y].map((x) => Math.round(x * 10) / 10);

  it('по экрану, нажатия подряд — одна отмена', () => {
    put({ x: 2000, y: 1500 });
    expect(nudgeFurniture('right', 10)).toBe(true);
    nudgeFurniture('right', 10);
    nudgeFurniture('up', 100);
    nudgeFurniture('left', 1);
    expect(at()).toEqual([2019, 1400]);
    undo();
    expect(at()).toEqual([2000, 1500]);
  });
  it('упирается ровно вплотную; без «Ограничений» — проходит', () => {
    const f = put({ x: 3500, y: 1500 });
    for (let i = 0; i < 6; i++) nudgeFurniture('right', 100);
    expect(at()[0]).toBeCloseTo(4000 - f.width / 2, 0);
    const p = useEditor.getState().project;
    useEditor.setState({ project: { ...p, settings: { ...p.settings, furnitureLimits: false } } });
    nudgeFurniture('right', 100);
    expect(at()[0]).toBeCloseTo(4100 - f.width / 2, 0);
  });
  it('повёрнутый предмет едет по своим осям, направления — от взгляда камеры', () => {
    const up = nudgeVector('up', { x: 0, y: -1 }, [{ rotation: 30 }]);
    expect(Math.atan2(up.y, up.x) * (180 / Math.PI)).toBeCloseTo(-60, 5);
    const r = nudgeVector('right', { x: 0, y: -1 }, [{ rotation: 0 }, { rotation: 30 }]);
    expect([r.x, r.y].map((x) => Math.round(x) + 0)).toEqual([1, 0]);
    const w = nudgeVector('up', { x: -0.9, y: 0.2 }, [{ rotation: 0 }]);
    expect([w.x, w.y].map((x) => Math.round(x) + 0)).toEqual([-1, 0]);
  });
  it('выбрана не мебель или другой инструмент — клавиша свободна', () => {
    put({ x: 2000, y: 1500 });
    setSelection({ kind: 'none' });
    expect(nudgeFurniture('up', 10)).toBe(false);
  });
});

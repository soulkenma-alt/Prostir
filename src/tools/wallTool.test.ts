import { describe, expect, it } from 'vitest';
import { getDerived } from '../geometry/derived';
import { corners, lockedCorners } from '../geometry/walls/corners';
import { diagnose } from '../geometry/walls/diagnostics';
import { ontoNearFace } from '../geometry/snap';
import { followTees } from '../geometry/walls/tees';
import { roomAngleAt, setCornerAngle, setRoomAngleAt } from '../model/wallConstraints';
import type { Variant } from '../model/types';
import { createProject, createVariant, getActiveVariant } from '../model/factory';
import { addPolyline, addWall, rectangleCorners, setWallLengthChecked, type WallProps } from '../model/ops';
import { dist } from '../geometry/vec';
import { loadProject, useEditor } from '../store/editor';
import type { ToolPointer } from './types';
import { WallTool } from './wallTool';

const bearing: WallProps = { thickness: 500, kind: 'bearing', alignment: 'right', height: 2700 };
const at = (x: number, y: number): ToolPointer => ({ world: { x, y }, screen: { x: x / 10, y: y / 10 }, pointerType: 'mouse', button: 0, shift: false, ctrl: false, alt: false });
const click = (t: WallTool, x: number, y: number) => {
  const e = at(x, y);
  t.pointerMove(e);
  t.pointerDown(e);
  t.pointerUp(e);
};

describe('конец новой стены на грани толстой стены', () => {
  // комната 4000×3000 (толщина наружу) и внутри — отдельная стена 500 мм: опорная линия x=3000, тело — к x=2500
  const plan = () => {
    let v = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, { ...bearing, thickness: 200 });
    v = addWall(v, { point: { x: 3000, y: 3000 } }, { point: { x: 3000, y: 500 } }, bearing);
    return v;
  };

  const thick = (v: Variant) => Object.values(v.walls).find((w) => w.thickness === 500)!;

  it('подход под углом: конец — на ближайшей грани (даже из 2 мм рядом), толстая стена целая, комнат две', () => {
    const v = plan();
    const q = ontoNearFace(v, { x: 2498, y: 1500 }, { x: 0, y: 1000 });
    expect(q.x).toBeCloseTo(2500, 3);
    const v2 = addPolyline(v, [{ point: { x: 0, y: 1000 } }, { point: q }], false, { ...bearing, thickness: 100 });
    expect(getDerived(v2).rooms).toHaveLength(2);
    const h = thick(v2);
    expect([v2.nodes[h.startNodeId].y, v2.nodes[h.endNodeId].y].sort((x, y) => x - y)).toEqual([500, 3000]);
    // конец на грани — не висящий (висит только верх самой толстой стенки)
    expect(diagnose(v2).filter((d) => Math.abs(d.at.x - 2500) < 1)).toHaveLength(0);
  });

  it('стена вдоль грани (соседняя комната) не меняется', () => {
    const v = plan();
    const p = { x: 2500, y: 1500 };
    expect(ontoNearFace(v, p, { x: 2500, y: 2900 })).toBe(p);
  });

  it('толстая стена стала тоньше — конец едет за гранью; угол комнаты у стыка меняется', () => {
    const v = addPolyline(plan(), [{ point: { x: 0, y: 1500 } }, { point: { x: 2500, y: 1500 } }], false, { ...bearing, thickness: 100 });
    const h = thick(v);
    const thinner = { ...v, walls: { ...v.walls, [h.id]: { ...h, thickness: 300 } } };
    const after = followTees(v, thinner);
    const end = Object.values(after.nodes).find((n) => Math.abs(n.y - 1500) < 1 && n.x > 1000)!;
    expect(end.x).toBeCloseTo(2700, 3);
    const w = Object.values(v.walls).find((x) => x.thickness === 100)!;
    const far = v.nodes[w.startNodeId].x < 1 ? w.startNodeId : w.endNodeId;
    const r = setRoomAngleAt(v, w.id, far, 95, lockedCorners(v, true));
    expect(r.error).toBeUndefined();
    expect(getDerived(r.variant).rooms).toHaveLength(2);
  });
});

describe('угол примыкания к грани', () => {
  it('у конца на грани виден угол со стеной (не 180°) и меняется', () => {
    const base = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, { ...bearing, thickness: 200 });
    const v0 = addWall(base, { point: { x: 3000, y: 3000 } }, { point: { x: 3000, y: 500 } }, bearing);
    const v = addPolyline(v0, [{ point: { x: 0, y: 1500 } }, { point: { x: 2500, y: 1500 } }], false, { ...bearing, thickness: 100 });
    const w = Object.values(v.walls).find((x) => x.thickness === 100)!;
    const tee = v.nodes[w.startNodeId].x > 1 ? w.startNodeId : w.endNodeId;
    expect(roomAngleAt(v, w.id, tee)?.deg).toBeCloseTo(90, 3);
    const r = setRoomAngleAt(v, w.id, tee, 80, lockedCorners(v, true));
    expect(r.error).toBeUndefined();
    expect(roomAngleAt(r.variant, w.id, tee)?.deg).toBeCloseTo(80, 2);
    expect(r.variant.nodes[tee].x).toBeCloseTo(2500, 3);
    expect(getDerived(r.variant).rooms).toHaveLength(2);
  });

  it('примыкание — угол: 90° закреплён при фиксации, угол в узле меняется, конец на грани', () => {
    const base = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, { ...bearing, thickness: 200 });
    const v0 = addWall(base, { point: { x: 3000, y: 3000 } }, { point: { x: 3000, y: 500 } }, bearing);
    const v1 = addPolyline(v0, [{ point: { x: 0, y: 1500 } }, { point: { x: 2500, y: 1500 } }], false, { ...bearing, thickness: 100 });
    const w0 = Object.values(v1.walls).find((x) => x.thickness === 100)!;
    const v: Variant = v1;
    const tee = v.nodes[w0.startNodeId].x > 1 ? w0.startNodeId : w0.endNodeId;
    const c = corners(v, true).get(tee)!;
    expect(c.tee).toBe(true);
    expect(c.locked).toBe(true);
    const r = setCornerAngle(v, tee, 80, lockedCorners(v, true));
    expect(r.error).toBeUndefined();
    expect(corners(r.variant, true).get(tee)!.angleDeg).toBeCloseTo(80, 2);
    expect(r.variant.nodes[tee].x).toBeCloseTo(2500, 3);
  });
});

describe('длина стены, стоящей концом на грани', () => {
  it('конец скользит по грани, другой конец на месте, толстая стена целая', () => {
    let v = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, { ...bearing, thickness: 200 });
    v = addWall(v, { point: { x: 3000, y: 3000 } }, { point: { x: 3000, y: 500 } }, bearing);
    v = addPolyline(v, [{ point: { x: 0, y: 1000 } }, { point: { x: 2500, y: 1500 } }], false, { ...bearing, thickness: 100 });
    const w = Object.values(v.walls).find((x) => x.thickness === 100)!;
    for (const anchor of ['start', 'end'] as const) {
      const r = setWallLengthChecked(v, w.id, 2700, anchor, lockedCorners(v, true));
      expect(r.error).toBeUndefined();
      const ends = [r.variant.nodes[w.startNodeId], r.variant.nodes[w.endNodeId]];
      expect(dist(ends[0], ends[1])).toBeCloseTo(2700, 1);
      const onFace = ends.find((n) => n.x > 1000)!;
      expect(onFace.x).toBeCloseTo(2500, 1);
      expect(ends.find((n) => n.x < 1000)).toMatchObject({ x: 0, y: 1000 });
      expect(getDerived(r.variant).rooms).toHaveLength(2);
    }
  });
});

describe('инструмент «Стена»', () => {
  it('двойной щелчок с небольшим сдвигом у стены не создаёт стенку в 1–2 мм', () => {
    const p = createProject();
    const room = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, { ...bearing, thickness: 200 });
    loadProject({ ...p, settings: { ...p.settings, snapGrid: false, snapAngle: false, snapObjects: false }, variants: [{ ...room, id: p.variants[0].id, name: p.variants[0].name }] });
    useEditor.setState({ view: { ...useEditor.getState().view, scale: 0.1 } });
    const n0 = Object.keys(getActiveVariant(useEditor.getState().project).walls).length;
    const t = new WallTool();
    t.activate();
    click(t, 2000, 1000);
    click(t, 2000, 3000);
    click(t, 2001.4, 3000.7);
    t.finish();
    const walls = Object.values(getActiveVariant(useEditor.getState().project).walls);
    expect(walls.length - n0).toBe(2); // новая стена + нижняя разделилась
  });
});

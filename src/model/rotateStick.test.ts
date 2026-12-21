import { describe, expect, it } from 'vitest';
import { wallPairs } from '../geometry/walls/pairs';
import { createVariant } from './factory';
import { addPolyline, finishRoomMove, prepareRoomMove, rectangleCorners, stickRoomRotation, type WallProps } from './ops';
import type { Point } from './types';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const rot = (p: Point, c: Point, deg: number): Point => {
  const r = (deg * Math.PI) / 180;
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * Math.cos(r) - dy * Math.sin(r), y: c.y + dx * Math.sin(r) + dy * Math.cos(r) };
};

// A — 4000×3000; B — 2800×3000 справа, почти у наружной грани A (x = 4200), повёрнута на 2° и отодвинута на 60 мм
const scene = (deg: number, gap: number) => {
  let v = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, bearing);
  const c = { x: 5600 + gap, y: 1500 };
  const b = rectangleCorners({ x: 4200 + gap, y: 0 }, { x: 7000 + gap, y: 3000 }).map((p) => ({ point: rot(p, c, deg) }));
  v = addPolyline(v, b, true, bearing);
  return { v, c };
};

describe('поворот комнаты с прилипанием', () => {
  it('почти совпала со стеной соседа — после отпускания грани совпадают, стены — связанная пара', () => {
    const { v, c } = scene(2, 60);
    expect(wallPairs(v)).toHaveLength(0);
    const plan = prepareRoomMove(v, c)!;
    const t = { delta: { x: 0, y: 0 }, angle: 0 };
    const stuck = stickRoomRotation(plan, t);
    expect(stuck).not.toBeNull();
    expect(stuck!.transform.angle).toBeCloseTo(-2, 6);
    const next = finishRoomMove(plan, stuck!.transform);
    expect(wallPairs(next)).toHaveLength(1);
  });

  it('далеко или под большим углом — не прилипает', () => {
    const far = scene(2, 400);
    expect(stickRoomRotation(prepareRoomMove(far.v, far.c)!, { delta: { x: 0, y: 0 }, angle: 0 })).toBeNull();
    const steep = scene(5, 140);
    expect(stickRoomRotation(prepareRoomMove(steep.v, steep.c)!, { delta: { x: 0, y: 0 }, angle: 0 })).toBeNull();
  });
});

// Отделка стен и потолка в 3D: полосы на грани стены — та же площадь, что у отделки (проём вырезан), цвет материала;
// потолок — основной уровень на высоте комнаты, короб по периметру — ниже на свой drop. Полосы из многоугольника — wallBands.
import { describe, expect, it } from 'vitest';
import { createProject, defaultLayers, DEFAULT_SETTINGS, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import type { Opening } from '../model/types';
import { getDerived } from './derived';
import { buildScene } from './solids';
import { wallBands, wallPieces } from './finish/wallFinish';

const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 };

describe('полосы для 3D из контура стены', () => {
  it('прямоугольник с проёмом — точно; арка — ступеньками той же площади', () => {
    const outer = [
      { x: 0, y: 0 },
      { x: 3000, y: 0 },
      { x: 3000, y: 2700 },
      { x: 0, y: 2700 },
    ];
    const door = [
      { x: 1000, y: 0 },
      { x: 1800, y: 0 },
      { x: 1800, y: 2000 },
      { x: 1000, y: 2000 },
    ];
    const area = (b: ReturnType<typeof wallBands>) => b.reduce((s, q) => s + (q.x1 - q.x0) * (q.y1 - q.y0), 0);
    expect(area(wallBands([outer, door]))).toBeCloseTo(3000 * 2700 - 800 * 2000, 3);
    // треугольник 1000×1000 (наклонный край): площадь ступеньками ≈ 500 000
    const tri = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 0, y: 1000 },
    ];
    expect(Math.abs(area(wallBands([tri])) - 5e5) / 5e5).toBeLessThan(0.01);
  });
});

describe('отделка стен и потолка в сцене 3D', () => {
  it('полосы отделки стены — с площадью отделки, цветом материала; потолок и короб на своих высотах', async () => {
    const { loadProject, commitVariant, useEditor } = await import('../store/editor');
    const { applyToRoomWalls, addFrameZone, setCeiling } = await import('../commands/wallCeilingActions');
    loadProject(createProject());
    const V = () => getActiveVariant(useEditor.getState().project);
    let v = addPolyline(
      V(),
      rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2000 }).map((point) => ({ point })),
      true,
      partition,
    );
    const g = [...getDerived(v).geom.walls.values()].find((x) => Math.abs(x.a.y - x.b.y) < 1 && x.length > 2500)!;
    const door: Opening = {
      id: 'd1',
      kind: 'door',
      wallId: g.wall.id,
      offset: g.length / 2,
      width: 800,
      height: 2000,
      sill: 0,
      hinge: 'start',
      swing: 'max',
      entrance: false,
      sections: 1,
      balconyDoor: null,
    };
    v = { ...v, openings: { d1: door } };
    commitVariant('комната', v);
    const room = getDerived(V()).rooms[0];
    applyToRoomWalls(room, 'std-paint');
    setCeiling(room.labelId!, { materialId: 'std-ceilingPaint', color: '#fafaf0' });
    addFrameZone(getDerived(V()).rooms[0], 300, 100);
    const P = useEditor.getState().project;
    const sc = buildScene(V(), DEFAULT_SETTINGS, { layers: defaultLayers(), materials: { materials: P.materials } });
    // полосы отделки: тонкие (≤ 4 мм) призмы стены без рёбер
    const strips = sc.prisms.filter((p) => p.kind === 'wall' && p.noEdges);
    expect(strips.length).toBeGreaterThan(4);
    const len = (p: (typeof strips)[number]) => Math.hypot(p.polygon[1].x - p.polygon[0].x, p.polygon[1].y - p.polygon[0].y);
    const area3d = strips.reduce((s, p) => s + len(p) * (p.z1 - p.z0), 0);
    const area = [...wallPieces(V()).values()].reduce((s, p) => s + p.area, 0);
    expect(area3d / area).toBeCloseTo(1, 3);
    // потолок: основной уровень на 2700, короб по периметру — низ на 2600
    const ceil = sc.prisms.filter((p) => p.kind === 'ceiling');
    expect(ceil.some((p) => p.z1 === 2700 && p.z0 > 2600 && p.color === '#fafaf0')).toBe(true);
    expect(ceil.some((p) => p.z0 === 2600 && p.z1 === 2700)).toBe(true);
    // слой «Отделка» скрыт — ни полос, ни потолка
    const off = buildScene(V(), DEFAULT_SETTINGS, { layers: { ...defaultLayers(), finish: { visible: false } }, materials: { materials: P.materials } });
    expect(off.prisms.some((p) => p.kind === 'ceiling' || (p.kind === 'wall' && p.noEdges))).toBe(false);
  });
});

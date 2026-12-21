// Области отделки стены мышью на развёртке: ручки, пределы стороны, перенос, новая область протяжкой, отображение осей.
import { describe, expect, it } from 'vitest';
import type { WallRegion } from '../../model/finish';
import type { ElevWall } from '../elevation';
import type { SideFrame } from './wallFinish';
import { dragRegion, elevMap, regionBox, regionFromDrag, regionHandles, REGION_MIN } from './wallRegionEdit';

const f: SideFrame = { wallId: 'w', side: 'min', from: 100, to: 3100, height: 2700, a: { x: 0, y: 0 }, axis: { x: 1, y: 0 } };

describe('области отделки мышью', () => {
  it('ручки: полоса — верх/низ, участок — края, прямоугольник — все, вся сторона и свой контур — нет', () => {
    expect(regionHandles({ kind: 'band', from: 0, to: 1200 })).toEqual(['b', 't', 'move']);
    expect(regionHandles({ kind: 'column', from: 0, to: 1200 })).toEqual(['l', 'r', 'move']);
    expect(regionHandles({ kind: 'rect', x0: 0, x1: 1, y0: 0, y1: 1 })).toHaveLength(9);
    expect(regionHandles({ kind: 'full' })).toEqual([]);
    expect(regionHandles({ kind: 'poly', points: [] })).toEqual([]);
  });

  it('край тянется в пределах стороны и не мельче REGION_MIN', () => {
    const band: WallRegion = { kind: 'band', from: 850, to: 1450 };
    expect(dragRegion(band, f, 't', 0, 200)).toEqual({ kind: 'band', from: 850, to: 1650 });
    expect(dragRegion(band, f, 't', 0, 5000)).toEqual({ kind: 'band', from: 850, to: 2700 });
    expect(dragRegion(band, f, 'b', 0, 5000)).toEqual({ kind: 'band', from: 1450 - REGION_MIN, to: 1450 });
    // у полосы нет боковых ручек — ничего не меняется
    expect(dragRegion(band, f, 'l', 300, 0)).toBe(band);
    const rect: WallRegion = { kind: 'rect', x0: 300, x1: 1300, y0: 900, y1: 1900 };
    expect(dragRegion(rect, f, 'lb', -500, -2000)).toEqual({ kind: 'rect', x0: 100, x1: 1300, y0: 0, y1: 1900 });
  });

  it('перенос сохраняет размер и упирается в край стороны; полоса — только по высоте, участок — только вдоль', () => {
    const rect: WallRegion = { kind: 'rect', x0: 300, x1: 1300, y0: 900, y1: 1900 };
    expect(dragRegion(rect, f, 'move', 5000, 100)).toEqual({ kind: 'rect', x0: 2100, x1: 3100, y0: 1000, y1: 2000 });
    expect(dragRegion({ kind: 'band', from: 0, to: 600 }, f, 'move', 999, 300)).toEqual({ kind: 'band', from: 300, to: 900 });
    expect(dragRegion({ kind: 'column', from: 500, to: 1000 }, f, 'move', 200, 999)).toEqual({ kind: 'column', from: 700, to: 1200 });
  });

  it('новая область протяжкой: прямоугольник, во всю длину — полоса, во всю высоту — участок, мелкая — нет', () => {
    expect(regionFromDrag(f, { t: 500, y: 900 }, { t: 1500, y: 1800 })).toEqual({ kind: 'rect', x0: 500, x1: 1500, y0: 900, y1: 1800 });
    expect(regionFromDrag(f, { t: 0, y: 850 }, { t: 4000, y: 1450 })).toEqual({ kind: 'band', from: 850, to: 1450 });
    expect(regionFromDrag(f, { t: 500, y: -10 }, { t: 1500, y: 3000 })).toEqual({ kind: 'column', from: 500, to: 1500 });
    expect(regionFromDrag(f, { t: 500, y: 900 }, { t: 520, y: 1800 })).toBeNull();
    expect(regionBox({ kind: 'poly', points: [] }, f)).toBeNull();
  });

  it('оси: сторона, смотрящая против оси стены, на развёртке идёт справа налево', () => {
    const w = { a: { x: 3200, y: 0 }, u: { x: -1, y: 0 }, x0: 0 } as unknown as ElevWall;
    const m = elevMap(f, w);
    expect(m.k).toBe(-1);
    expect(m.toX(3100)).toBe(100);
    expect(m.toT(m.toX(1234))).toBe(1234);
  });
});

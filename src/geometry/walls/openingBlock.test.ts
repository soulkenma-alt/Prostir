// Место окна и двери в толстой стене (20.12.2026): план, 3D, откосы и стык пола — из одного расчёта.
import { describe, expect, it } from 'vitest';
import { createProject, defaultOpening, getActiveVariant } from '../../model/factory';
import { addOpening } from '../../model/items';
import { addPolyline, rectangleCorners } from '../../model/ops';
import type { Opening, OpeningTrimSpec } from '../../model/types';
import { getDerived } from '../derived';
import { doorDrawing } from './doors';
import { leafLine } from '../finish/doorwayFloor';
import { openingGeom } from './openings';
import { revealPieces } from './openingTrim';
import { buildScene, type SceneOptions } from '../solids';
import { dot, sub } from '../vec';

function plan(kind: 'window' | 'door', thickness: number, trim?: OpeningTrimSpec, extra: Partial<Opening> = {}) {
  const p = createProject();
  const v0 = addPolyline(getActiveVariant(p), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, { thickness, kind: 'bearing', alignment: 'right', height: 2700 });
  const wallId = getDerived(v0).rooms[0].sides[0].wallId;
  const r = addOpening(v0, { ...(defaultOpening(kind) as Omit<Opening, 'id'>), wallId, offset: 1500, trim, ...extra });
  const v = r.variant;
  const og = openingGeom(getDerived(v).geom, v.openings[r.id])!;
  return { p: { ...p, variants: [v] }, v, og, o: v.openings[r.id], id: r.id };
}
/** Расстояния от грани комнаты: рама с ближней и дальней стороны. */
const fromRoom = (og: ReturnType<typeof plan>['og']) => (og.inside === 'max' ? [og.oMax - og.block![1], og.oMax - og.block![0]] : [og.block![0] - og.oMin, og.block![1] - og.oMin]);

describe('место блока в толще стены', () => {
  it('толстая стена (21.12.2026): межкомнатная — коробка 70 у грани, куда открывается; входная — 80 у грани квартиры; балконная — как окно', () => {
    for (const swing of ['max', 'min'] as const) {
      const { og } = plan('door', 500, undefined, { swing });
      expect(og.block![1] - og.block![0]).toBe(70);
      expect(swing === 'max' ? og.block![1] : og.block![0]).toBe(swing === 'max' ? og.oMax : og.oMin);
    }
    const ent = plan('door', 500, undefined, { entrance: true, swing: 'max' }).og;
    expect(ent.block![1] - ent.block![0]).toBe(80);
    expect(fromRoom(ent)[0]).toBe(0);
    const bal = plan('door', 500, undefined, { doorType: 'balcony' }).og;
    expect(fromRoom(bal)).toEqual(fromRoom(plan('window', 500).og));
    // раздвижная висит на стене — без места в толще
    expect(plan('door', 500, undefined, { doorType: 'sliding' }).og.block).toBeNull();
  });
  it('обычная стена без заданного места — как раньше; толстая — рама 70 у наружной трети', () => {
    expect(plan('window', 200).og.block).toBeNull();
    expect(plan('door', 200).og.block).toBeNull();
    const [a, b] = fromRoom(plan('window', 500).og);
    expect(a).toBe(263);
    expect(b - a).toBe(70);
  });
  it('расстояние от грани комнаты и глубина рамы; глубже стены не уходит', () => {
    expect(fromRoom(plan('window', 500, { revealDepth: 300, frameDepth: 80 }).og)).toEqual([300, 380]);
    expect(fromRoom(plan('window', 500, { revealDepth: 490 }).og)).toEqual([430, 500]);
  });
  it('отсчёт от другой грани (revealSide) — то же место с другой стороны', () => {
    const base = plan('window', 500, { revealDepth: 0 });
    const far = base.og.inside === 'max' ? 'min' : 'max';
    expect(fromRoom(plan('window', 500, { revealDepth: 0, revealSide: far }).og)).toEqual([430, 500]);
  });
  it('откосы — ровно до рамы', () => {
    const { og } = plan('window', 500, { revealDepth: 300, reveal: 'plaster' });
    const side = revealPieces(og, og.inside).find((r) => r.at === 'start')!;
    const ts = side.poly.map((q) => dot(sub(q, og.wall.a), og.n));
    expect(Math.max(...ts) - Math.min(...ts)).toBeCloseTo(300, 5);
  });
  it('дверь распахивается от грани коробки; стык пола — под коробкой', () => {
    const { og } = plan('door', 500, { revealDepth: 0 });
    const toMax = og.opening.swing === 'max';
    const hinge = doorDrawing(og, og.parts[0]).strokes[0].pts[0];
    expect(dot(sub(hinge, og.wall.a), og.n)).toBeCloseTo(og.block![toMax ? 1 : 0], 5);
    expect(leafLine(og, 'door')).toBeCloseTo((og.block![0] + og.block![1]) / 2, 5);
  });
  it('3D: стекло окна — внутри рамы', () => {
    const { p, og } = plan('window', 500, { revealDepth: 300 });
    const glass = buildScene(p.variants[0], p.settings, { layers: p.layers } as SceneOptions).prisms.filter((x) => x.kind === 'glass');
    expect(glass.length).toBeGreaterThan(0);
    for (const g of glass)
      for (const q of g.polygon) {
        const t = dot(sub(q, og.wall.a), og.n);
        expect(t).toBeGreaterThanOrEqual(og.block![0] - 0.01);
        expect(t).toBeLessThanOrEqual(og.block![1] + 0.01);
      }
  });
});

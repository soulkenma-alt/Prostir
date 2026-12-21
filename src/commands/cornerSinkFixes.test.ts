// 13.12.2026: петли дверей Г-углового (у торца / у угла по плечам) и мойка-объект поверх двух тумб под мойку по 450
// (крышка и царги под чашей вырезаны в 3D, чаша над стыком боковин — ⚠ SINK_BOWL_HITS_PANEL).
import { beforeEach, describe, expect, it } from 'vitest';
import { catalogEntry } from '../model/catalog';
import { cabinetOf, type CabinetSpec } from '../model/cabinet';
import { cornerHingeAtEnd, withCornerHinge } from '../model/cornerLegs';
import { createProject, defaultLayers, DEFAULT_SETTINGS, getActiveVariant } from '../model/factory';
import { addFurniture, manualFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { cabinetParts } from '../geometry/furniture/cabinetParts';
import { kitchenIssues } from '../geometry/kitchen/kitchenChecks';
import { buildScene } from '../geometry/solids';
import { bowlsInto } from '../geometry/kitchen/sinkObjectFit';
import { pointInPolygon } from '../geometry/polygon';
import { toWorld } from '../geometry/furniture/furniture';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { countertopForItems } from './countertopActions';
import { centerSinkOnCabinets } from './kitchenApplianceActions';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);

beforeEach(() => {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })), true, props));
});

describe('Г-угловой: петли дверей по плечам', () => {
  const corner = () => manualFromCatalog(catalogEntry('kitchen-corner')!, { x: 450, y: 450 });

  it('по умолчанию — петли у торца; «у угла» — двери отдельные, плечи разделены, дверь на петлях у угла', () => {
    const f = corner();
    const c0 = cabinetOf(f)!;
    expect(cornerHingeAtEnd(c0, 0)).toBe(true);
    const c1 = withCornerHinge(f, c0, 1, false);
    expect(c1.sections.length).toBe(2);
    expect(c1.corner!.door).toBe('separate');
    expect(cornerHingeAtEnd(c1, 1)).toBe(false);
    expect(cornerHingeAtEnd(c1, 0)).toBe(true);
    expect(cabinetParts(f, c1).some((p) => p.role === 'door' && p.name.includes('боковое'))).toBe(true);
    // назад — у торца
    expect(cornerHingeAtEnd(withCornerHinge(f, c1, 1, true), 1)).toBe(true);
  });

  it('при открытой двери створка поворачивается вокруг другой оси', () => {
    const f = corner();
    const c0: CabinetSpec = { ...cabinetOf(f)!, corner: { ...cabinetOf(f)!.corner!, door: 'separate' } };
    const c1 = withCornerHinge(f, c0, 0, false);
    const open = { doorAngle: 90, drawers: 0, hideFronts: false } as never;
    const doorA = (c: CabinetSpec) => cabinetParts(f, c, open).find((p) => p.role === 'door' && p.name.includes('вдоль стены'))!;
    const cx = (p: { poly: { x: number }[] }) => p.poly.reduce((s, q) => s + q.x, 0) / p.poly.length;
    expect(Math.abs(cx(doorA(c0)) - cx(doorA(c1)))).toBeGreaterThan(100);
  });
});

describe('мойка-объект на двух тумбах по 450', () => {
  const setup = () => {
    const e = catalogEntry('kitchen-sink')!;
    const a = { ...manualFromCatalog(e, { x: 1225, y: 400 }), width: 450 };
    const b = { ...manualFromCatalog(e, { x: 1675, y: 400 }), width: 450 };
    commitVariant('Тумбы', addFurniture(v(), [a, b]));
    countertopForItems([a.id, b.id]);
    const s = manualFromCatalog(catalogEntry('plumbing.sink')!, { x: 1380, y: 330 });
    commitVariant('Мойка', addFurniture(v(), [s]));
    return { a, b, s: v().furniture[s.id] };
  };

  it('чаша уходит в обе тумбы; царги под чашей вырезаны в 3D', () => {
    const { a, s } = setup();
    expect(s.elevation).toBeLessThan(850);
    expect(bowlsInto(v(), v().furniture[a.id]).length).toBeGreaterThan(0);
    const rails = buildScene(v(), DEFAULT_SETTINGS, { layers: defaultLayers() }).prisms.filter((p) => p.pick?.kind === 'furniture' && p.pick.id === a.id && String(p.pick.part).startsWith('body:rail'));
    const mid = { x: 1450 - 60, y: 170 };
    // точка задней царги внутри чаши: над дном чаши её нет
    const above = rails.filter((p) => p.z1 > s.elevation + 1 && pointInPolygon(mid, p.polygon) && !(p.holes ?? []).some((h) => pointInPolygon(mid, h)));
    // без выреза эта точка — на задней царге
    const raw = cabinetParts(a, cabinetOf(a)!).find((p) => p.key === 'body:railBack')!;
    expect(pointInPolygon(mid, raw.poly.map((q) => toWorld(a, q)))).toBe(true);
    expect(rails.length).toBeGreaterThan(0);
    expect(above).toEqual([]);
  });

  it('одна чаша над стыком боковин — ⚠ SINK_BOWL_HITS_PANEL', () => {
    setup();
    const w = kitchenIssues(v()).filter((x) => x.key.startsWith('kit-SINK_BOWL_HITS_PANEL'));
    expect(w.length).toBeGreaterThan(0);
  });

  it('«По центру шкафов под ней»: центр мойки — середина двух тумб; боковины в чаше не видны', () => {
    const { a, s } = setup();
    centerSinkOnCabinets(s.id);
    expect(v().furniture[s.id].x).toBeCloseTo(1450, 0);
    const sides = buildScene(v(), DEFAULT_SETTINGS, { layers: defaultLayers() }).prisms.filter((p) => p.pick?.kind === 'furniture' && p.pick.id === a.id && String(p.pick.part).startsWith('body:right'));
    const z = v().furniture[s.id].elevation;
    const inBowl = { x: 1445, y: 330 };
    expect(sides.some((p) => p.z1 > z + 1 && pointInPolygon(inBowl, p.polygon) && !(p.holes ?? []).some((h) => pointInPolygon(inBowl, h)))).toBe(false);
  });
});

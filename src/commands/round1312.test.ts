// 13.12.2026, замечания по проекту: столешница не заходит в стены и короба и не дублируется, варочная спиной к стене,
// мойка и вырез — по центру шкафа, «по модулям» без отдельно стоящей стиралки, ⚠ столешниц одна на другой.
import { beforeEach, describe, expect, it } from 'vitest';
import { catalogEntry } from '../model/catalog';
import { createProject, getActiveVariant } from '../model/factory';
import { addFurniture, manualFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { clipToRoom, ctRoom, overlap } from '../geometry/kitchen/countertopBuild';
import { kitchenIssues } from '../geometry/kitchen/kitchenChecks';
import { counterItemFacing } from '../tools/furniturePlace';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { centerCutoutOnCabinet, countertopForItems, countertopFromModules } from './countertopActions';
import { centerSinkOnCabinets } from './kitchenApplianceActions';
import { addCountertop } from '../model/countertops';
import type { DuctBox } from '../model/types';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const cts = () => Object.values(v().countertops ?? {});

beforeEach(() => {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })), true, props));
});

const base = (x: number, y = 300, w = 600) => ({ ...manualFromCatalog(catalogEntry('kitchen-base')!, { x, y }), width: w });

describe('столешница', () => {
  it('контур не заходит в короб у стены (обрезка по коробам ниже верха)', () => {
    const box: DuctBox = { id: 'b1', shape: 'rect', x: 300, y: 150, width: 600, depth: 300, rotation: 0, points: [], elevation: 0 } as unknown as DuctBox;
    const room = ctRoom({ ...v(), boxes: { b1: box } })!;
    const pts = [
      { x: 0, y: 0 },
      { x: 1200, y: 0 },
      { x: 1200, y: 620 },
      { x: 0, y: 620 },
    ];
    const cut = clipToRoom(pts, 850, room);
    expect(overlap(cut, room.boxes[0].poly)).toBeLessThan(1);
    // короб под потолком не мешает
    const high = ctRoom({ ...v(), boxes: { b1: { ...box, elevation: 2400 } } })!;
    const area = (q: { x: number; y: number }[]) => Math.abs(q.reduce((acc, p0, i) => { const p1 = q[(i + 1) % q.length]; return acc + p0.x * p1.y - p1.x * p0.y; }, 0) / 2);
    expect(area(clipToRoom(pts, 850, high))).toBeGreaterThan(area(cut) + 1000);
  });

  it('повторное «по модулям» не кладёт вторую столешницу поверх; ⚠ если две уже лежат одна на другой', () => {
    const a = base(400);
    commitVariant('Шкаф', addFurniture(v(), [a]));
    countertopForItems([a.id]);
    countertopForItems([a.id]);
    expect(cts().length).toBe(1);
    const c = cts()[0];
    commitVariant('Дубль', addCountertop(v(), { ...c, id: 'dup', name: 'Столешница 2' }));
    expect(kitchenIssues(v()).some((w) => w.key.includes('COUNTERTOP_OVERLAP'))).toBe(true);
  });

  it('«по модулям» без выбора не берёт стиралку, стоящую отдельно от шкафов', () => {
    const a = base(400);
    const w = manualFromCatalog(catalogEntry('washer')!, { x: 3000, y: 2400 });
    commitVariant('Мебель', addFurniture(v(), [a, w]));
    countertopFromModules(20);
    expect(cts().length).toBe(1);
    expect(cts()[0].source?.items).toEqual([a.id]);
  });
});

describe('техника в столешнице и центровка', () => {
  it('варочная на столешнице у стены — спиной к стене', () => {
    const a = base(400);
    commitVariant('Шкаф', addFurniture(v(), [a]));
    countertopForItems([a.id]);
    const hob = { ...manualFromCatalog(catalogEntry('hobInduction')!, { x: 400, y: 320 }), rotation: 90 };
    const r = counterItemFacing(v(), hob);
    expect(r).toBe(0); // стена сверху (y = 0) → фасад вниз, rotation 0
  });

  it('мойка 500 у края соседнего шкафа — по центру своего шкафа', () => {
    const a = base(400);
    const b = base(1000);
    commitVariant('Шкафы', addFurniture(v(), [a, b]));
    countertopForItems([a.id, b.id]);
    const s = { ...manualFromCatalog(catalogEntry('plumbing.sink')!, { x: 520, y: 330 }), width: 500, depth: 500 };
    commitVariant('Мойка', addFurniture(v(), [s]));
    centerSinkOnCabinets(s.id);
    expect(v().furniture[s.id].x).toBeCloseTo(400, 0);
  });

  it('вырез — по центру шкафа под ним', () => {
    const a = base(400);
    commitVariant('Шкаф', addFurniture(v(), [a]));
    countertopForItems([a.id]);
    const c = cts()[0];
    const cut = { id: 'cut1', kind: 'sink' as const, shape: 'rect' as const, width: 400, depth: 400, edge: 0, along: 200, inset: 80 };
    commitVariant('Вырез', { ...v(), countertops: { ...v().countertops, [c.id]: { ...c, cutouts: [cut] } } });
    centerCutoutOnCabinet(c.id, 'cut1');
    const x = cts()[0].cutouts[0];
    expect(x.along).not.toBe(200);
    centerCutoutOnCabinet(c.id, 'cut1');
    expect(cts()[0].cutouts[0].along).toBe(x.along); // второй раз — уже по центру
  });
});

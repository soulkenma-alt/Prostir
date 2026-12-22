// Балка и контуры (замечания 20.12.2026): край по углу стены / колонны, не внутри стены, нестандартная форма, ровный перепад.
import { beforeEach, describe, expect, it } from 'vitest';
import { addLevelZone, squareLevelZone } from '../../commands/levelActions';
import { createProject, getActiveVariant } from '../../model/factory';
import { addPolyline, type WallProps } from '../../model/ops';
import type { DuctBox, Point } from '../../model/types';
import { commitVariant, useEditor } from '../../store/editor';
import { AlignSnapper } from '../../tools/align';
import { BoxTool, snapBox } from '../../tools/boxTool';
import { snapContourPoint } from '../../tools/contourSnap';
import type { ToolPointer } from '../../tools/types';
import { boxPolygon } from './boxes';
import { alignEdges, beamFit, contourAxis, outsideWalls, squareContour, unionBoxes, wallPolygons } from './contourSnap';
import { getDerived } from '../derived';
import { pointInPolygon } from '../polygon';
import { levelPieces } from './levels';

const wall: WallProps = { thickness: 200, kind: 'bearing', alignment: 'center', height: 2700 };
const P = (x: number, y: number): Point => ({ x, y });
const v = () => getActiveVariant(useEditor.getState().project);
const col = (id: string, x: number, y: number, width: number, depth: number, extra: Partial<DuctBox> = {}): DuctBox => ({
  id,
  name: 'Колонна',
  role: 'column',
  shape: 'rect',
  x,
  y,
  rotation: 0,
  width,
  depth,
  points: [],
  height: null,
  ...extra,
});
const at = (x: number, y: number, extra: Partial<ToolPointer> = {}): ToolPointer => ({ world: P(x, y), screen: P(x, y), pointerType: 'mouse', button: 0, shift: false, ctrl: false, alt: false, ...extra }) as ToolPointer;

// комната 4000×3000 в свету (грани: 0…4000, 0…3000), от верхней стены вниз — обрубок стены x 1000…1200, y 0…900
beforeEach(() => {
  useEditor.setState({ project: createProject('t') });
  let x = addPolyline(v(), [P(-100, -100), P(4100, -100), P(4100, 3100), P(-100, 3100)].map((point) => ({ point })), true, wall);
  x = addPolyline(x, [P(1100, -100), P(1100, 900)].map((point) => ({ point })), false, wall);
  // колонна 560 напротив, у нижней стены: x 1180…1740, y 2000…3000
  commitVariant('к', { ...x, boxes: { c: col('c', 1460, 2500, 560, 1000) } });
  useEditor.setState({ view: { ...useEditor.getState().view, scale: 0.2 } });
});

const box = (g: ReturnType<typeof beamFit>) => boxPolygon({ ...col('b', 0, 0, 0, 0), ...g! });
const xs = (p: Point[]) => [Math.min(...p.map((q) => q.x)), Math.max(...p.map((q) => q.x))];
const ys = (p: Point[]) => [Math.min(...p.map((q) => q.y)), Math.max(...p.map((q) => q.y))];

describe('балка между двумя точками', () => {
  it('от торца стены к колонне: ширина стены — вровень с обеими гранями', () => {
    const p = box(beamFit(v(), P(1110, 900), P(1110, 2000), 200, 60));
    expect(xs(p)[0]).toBeCloseTo(1000, 0);
    expect(xs(p)[1]).toBeCloseTo(1200, 0);
    expect(ys(p)).toEqual([expect.closeTo(900, 0), expect.closeTo(2000, 0)]);
  });
  it('щелчок по углу стены — край балки по этому углу, а не её середина', () => {
    const p = box(beamFit(v(), P(1200, 900), P(1200, 2000), 150, 60));
    expect(xs(p).some((x) => Math.abs(x - 1200) < 1)).toBe(true);
    expect(xs(p)[0]).toBeCloseTo(1050, 0); // опирается на торец стены
  });
  it('углы чуть не напротив — балка всё равно ровная; Alt — по точкам', () => {
    const g = beamFit(v(), P(1100, 900), P(1180, 2000), 200, 60)!;
    expect(g.rotation).toBeCloseTo(90, 6);
    expect(xs(box(g))).toEqual([expect.closeTo(1000, 0), expect.closeTo(1200, 0)]);
    expect(beamFit(v(), P(1100, 900), P(1180, 2000), 200, 60, true)!.rotation).toBeLessThan(89);
  });
  it('концы внутри стены обрезаются по грани', () => {
    const p = box(beamFit(v(), P(2500, -80), P(2500, 3090), 200, 60));
    expect(ys(p)).toEqual([expect.closeTo(0, 0), expect.closeTo(3000, 0)]);
  });
  it('вдоль стены — целиком в комнате, даже если линия проведена по толщине стены', () => {
    const p = box(beamFit(v(), P(1300, 0), P(3900, 0), 200, 60));
    expect(ys(p)).toEqual([expect.closeTo(0, 0), expect.closeTo(200, 0)]);
  });
  it('посреди комнаты — по щелчкам', () => {
    expect(beamFit(v(), P(2500, 1300), P(3500, 1300), 200, 40)!.y).toBeCloseTo(1300, 3);
  });
});

describe('перенос короба', () => {
  it('край — вровень с углом стены; прижатый к стене от неё не отходит', () => {
    const b = alignEdges(v(), col('b', 1120, 1120, 200, 400), new Set(['b']), 50);
    expect(b.x).toBeCloseTo(1100, 3);
    const s = snapBox(v(), col('b', 2600, 160, 300, 300), new Set(['b']), 60);
    expect(s.y - 150).toBeCloseTo(0, 1);
  });
});

describe('нестандартная балка', () => {
  const L = [P(1000, 900), P(1200, 900), P(1200, 1600), P(1740, 1600), P(1740, 2000), P(1000, 2000)];
  it('по контуру — одной формой, низ от перекрытия', () => {
    useEditor.setState({ boxTemplate: { role: 'beam', shape: 'poly', width: 200, depth: 300, height: null } as never });
    const t = new BoxTool();
    t.activate();
    for (const p of [...L, L[0]]) {
      t.pointerDown(at(p.x, p.y));
      t.pointerUp(at(p.x, p.y));
    }
    const b = Object.values(v().boxes).find((x) => x.role === 'beam')!;
    expect(b.shape).toBe('poly');
    expect(b.points).toHaveLength(6);
    expect(b.elevation).toBe(2400);
  });
  it('две нарисованные балки объединяются в одну; разной высоты — нет', () => {
    const a = col('a', 1100, 1250, 200, 700, { role: 'beam', elevation: 2400 });
    const b = col('b', 1370, 1800, 740, 400, { role: 'beam', elevation: 2400 });
    expect(unionBoxes([a, b])).toHaveLength(6);
    expect(unionBoxes([a, { ...b, elevation: 2300 }])).toBeNull();
    expect(unionBoxes([a, { ...b, x: 3000 }])).toBeNull();
  });
  it('часть контура внутри стены отрезается', () => {
    const q = outsideWalls(v(), [P(1050, 800), P(1600, 800), P(1600, 1200), P(1050, 1200)]);
    expect(wallPolygons(v()).some((w) => pointInPolygon(P(1150, 850), w))).toBe(true);
    expect(pointInPolygon(P(1150, 850), q)).toBe(false);
    expect(pointInPolygon(P(1150, 950), q)).toBe(true);
  });
});

describe('перепад ровный', () => {
  it('точка контура встаёт напротив угла стены — и на свободном месте, и на стене', () => {
    const al = new AlignSnapper();
    const r = snapContourPoint(at(2237, 925), v(), [], al);
    expect(r.snap.point.y).toBeCloseTo(900, 3);
    expect(r.aligned?.guides.length).toBeGreaterThan(0);
    const w = snapContourPoint(at(1030, 2995), v(), [], new AlignSnapper());
    expect(w.snap.point.y).toBeCloseTo(3000, 0);
    expect(w.snap.point.x).toBeCloseTo(1000, 0);
  });
  it('почти ровная сторона становится ровной, вершина на углу стены стоит; косая остаётся косой', () => {
    const c = [P(1200, 900)];
    const q = squareContour([P(1200, 900), P(2000, 912), P(2010, 2000), P(1190, 2004)], c);
    expect(q[0]).toEqual({ x: expect.closeTo(1200, 6), y: expect.closeTo(900, 6) });
    expect(q[1].y).toBeCloseTo(900, 6);
    expect(q[1].x).toBeCloseTo(q[2].x, 6);
    expect(q[2].y).toBeCloseTo(q[3].y, 6);
    expect(q[3].x).toBeCloseTo(1200, 6);
    const d = squareContour([P(0, 0), P(1000, 0), P(1500, 800), P(0, 800)], []);
    expect(d[2].x).toBeCloseTo(1500, 6);
  });
  it('в повёрнутой комнате — по её стенам', () => {
    const r = (p: Point) => P(p.x * Math.cos(0.3) - p.y * Math.sin(0.3), p.x * Math.sin(0.3) + p.y * Math.cos(0.3));
    const room = [P(0, 0), P(4000, 0), P(4000, 3000), P(0, 3000)].map(r);
    expect(contourAxis(room)).toBeCloseTo(0.3, 6);
    const q = squareContour([P(100, 100), P(1100, 110), P(1100, 900), P(100, 900)].map(r), [], contourAxis(room));
    const d = { x: q[1].x - q[0].x, y: q[1].y - q[0].y };
    expect(Math.atan2(d.y, d.x)).toBeCloseTo(0.3, 6);
  });
  it('«Выровнять стороны» у готового перепада — одна запись в истории', () => {
    const room = getDerived(v()).rooms[0];
    addLevelZone('ceiling', [P(2000, 1000), P(3000, 1040), P(3000, 1800), P(2000, 1800)]);
    const z = levelPieces(v())[0].zone;
    squareLevelZone(z.id, room.contour);
    const c = v().levelZones![z.id].contour;
    expect(c[0].y).toBeCloseTo(c[1].y, 6);
  });
});

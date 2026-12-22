// Колонны, балки и уровни пола/потолка (20.12.2026): контур круглой колонны, балка вдоль стены, отметки комнаты и перепадов,
// мебель на подиуме в 3D, предупреждения о ступеньке и о шкафе выше потолка, сохранение и перенос.
import { beforeEach, describe, expect, it } from 'vitest';
import { setRoomCeiling, setRoomFloorBase, addLevelZone, updateLevelZone } from '../../commands/levelActions';
import { addFloorFinish } from '../../commands/floorActions';
import { catalogEntry } from '../../model/catalog';
import { createProject, defaultLayers, getActiveVariant } from '../../model/factory';
import { furnitureFromCatalog } from '../../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import { normalizeProject } from '../../io/projectFile';
import type { DuctBox, Point } from '../../model/types';
import { commitVariant, useEditor } from '../../store/editor';
import { boxArea, boxPolygon } from './boxes';
import { getDerived } from '../derived';
import { pieceAt } from '../finish/floorFinish';
import { beamFit } from './contourSnap';
import { clearHeightAt, floorBaseAt, heightIssues, levelPieces, roomLevelText } from './levels';
import { buildScene } from '../solids';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const room = () => getDerived(v()).rooms[0];
const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const scene = () => buildScene(v(), useEditor.getState().project.settings, { layers: defaultLayers() });

beforeEach(() => {
  const p = createProject('t');
  useEditor.setState({ project: p });
  commitVariant('комната', addPolyline(getActiveVariant(p), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, bearing));
});

describe('колонна и балка', () => {
  const col: DuctBox = { id: 'c', name: 'Колонна', role: 'column', round: true, shape: 'rect', x: 2000, y: 1500, rotation: 0, width: 400, depth: 400, points: [], height: null };
  it('круглая колонна — круг по диаметру и вычитается из площади', () => {
    expect(Math.max(...boxPolygon(col).map((p) => p.x))).toBeCloseTo(2200, 3);
    expect(boxArea(col) / (Math.PI * 200 * 200)).toBeGreaterThan(0.99);
    const before = room().area;
    commitVariant('к', { ...v(), boxes: { c: col } });
    expect(before - room().area).toBeCloseTo(boxArea(col), 0);
  });
  it('балка вдоль стены — вплотную к грани, посреди комнаты — по оси', () => {
    const c = room().contour;
    const top = Math.min(...c.map((p) => p.y));
    const a = beamFit(v(), { x: 500, y: top }, { x: 3500, y: top }, 200, 50)!;
    expect(a.y).toBeCloseTo(top + 100, 3);
    expect(a.width).toBeCloseTo(3000, 3);
    expect(beamFit(v(), { x: 500, y: 1500 }, { x: 3500, y: 1500 }, 200, 50)!.y).toBeCloseTo(1500, 3);
  });
  it('балка в 3D — от своего низа до перекрытия; из площади не вычитается', () => {
    const before = room().area;
    commitVariant('б', { ...v(), boxes: { b: { ...col, id: 'b', role: 'beam', round: false, width: 3000, depth: 200, elevation: 2400 } } });
    const s = scene().prisms.find((p) => p.kind === 'box')!;
    expect([s.z0, s.z1]).toEqual([2400, 2700]);
    expect(room().area).toBeCloseTo(before, 3);
  });
});

describe('уровни', () => {
  it('отметка комнаты и подиум: точка, подпись, файл', () => {
    const id = room().labelId!;
    setRoomFloorBase(id, 50);
    setRoomCeiling(id, 2650);
    const z = addLevelZone('floor', rect(0, 0, 1500, 3000));
    updateLevelZone(z, { delta: 150 });
    expect(floorBaseAt(v(), { x: 700, y: 1500 })).toBe(200);
    expect(floorBaseAt(v(), { x: 3000, y: 1500 })).toBe(50);
    expect(roomLevelText(v(), room()).replace(/\u00a0/g, ' ')).toBe('пол +50 · потолок 2650');
    const p2 = normalizeProject(JSON.parse(JSON.stringify(useEditor.getState().project)));
    const v2 = getActiveVariant(p2);
    expect(levelPieces(v2)).toHaveLength(1);
    expect(v2.roomLabels[id].floorBase).toBe(50);
  });
  it('покрытие комнаты берёт её отметку, на подиуме — выше', () => {
    const id = room().labelId!;
    addFloorFinish({ kind: 'room', labelId: id }, 'laminate');
    const before = pieceAt(v(), { x: 3000, y: 1500 })!.level;
    setRoomFloorBase(id, 40);
    addLevelZone('floor', rect(0, 0, 1500, 3000));
    expect(pieceAt(v(), { x: 3000, y: 1500 })!.level).toBeCloseTo(before + 40, 3);
    expect(pieceAt(v(), { x: 700, y: 1500 })!.level).toBeCloseTo(before + 190, 3);
  });
  it('3D: мебель стоит на подиуме, пол и потолок — на своих отметках', () => {
    const f = { ...furnitureFromCatalog(catalogEntry('wardrobe')!, { x: 700, y: 1500 }), id: 'f', height: 2100 };
    commitVariant('м', { ...v(), furniture: { f } });
    addLevelZone('floor', rect(0, 0, 1500, 3000));
    addLevelZone('ceiling', rect(2000, 0, 4000, 3000));
    const s = scene();
    expect(Math.min(...s.prisms.filter((p) => p.pick?.kind === 'furniture').map((p) => p.z0))).toBeCloseTo(150, 3);
    expect([...new Set(s.prisms.filter((p) => p.kind === 'floor' && p.pick?.kind === 'room').map((p) => p.z1))].sort((a, b) => a - b)).toEqual([0, 150]);
    expect(s.prisms.filter((p) => p.kind === 'ceiling').some((p) => Math.abs(p.z0 - 2600) < 20)).toBe(true);
  });
  it('без уровней 3D прежнее: пол на нуле, потолок не рисуется', () => {
    const s = scene();
    expect(s.prisms.filter((p) => p.kind === 'floor').every((p) => p.z1 === 0)).toBe(true);
    expect(s.prisms.some((p) => p.kind === 'ceiling')).toBe(false);
  });
  it('шкаф выше потолка — ⚠, без заданных уровней проверки нет', () => {
    const f = { ...furnitureFromCatalog(catalogEntry('wardrobe')!, { x: 3000, y: 1500 }), id: 'f', height: 2400 };
    commitVariant('м', { ...v(), furniture: { f } });
    expect(clearHeightAt(v(), f)).toBeNull();
    setRoomCeiling(room().labelId!, 2300);
    expect(heightIssues(v())).toHaveLength(1);
  });
});

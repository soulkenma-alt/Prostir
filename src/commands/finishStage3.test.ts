// Разбор «Отделки», этап 3: рисунки раскладки по покрытию, плинтус по контуру с разрывом в проёме, зоны отделки одним списком,
// цель кнопки «Нанести на …», «Частичный итог» сметы, предпросмотр работ по площадям.
import { beforeEach, describe, expect, it } from 'vitest';
import { getDerived } from '../geometry/derived';
import { patternsFor, defaultLayout } from '../geometry/finish/floorLayout';
import { skirtingRuns } from '../geometry/finish/skirting';
import { createProject, getActiveVariant } from '../model/factory';
import { STD_MATERIALS } from '../model/finishCatalog';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { finishZoneRows } from '../ui/finishZones';
import { totalNote } from '../ui/EstimateDialog';
import { lookTarget } from './brushActions';
import { addAreaWorks, areaWorksToAdd } from './estimateActions';
import { floorForRooms } from './floorActions';
import { addWallFinish } from './wallCeilingActions';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const rooms = () => getDerived(v()).rooms.filter((r) => r.labelId);
const std = (id: string) => STD_MATERIALS.find((m) => m.id === id)!;

describe('отделка, этап 3', () => {
  beforeEach(() => {
    loadProject(createProject());
    commitVariant('R', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, bearing));
  });

  it('рисунки раскладки подходят покрытию', () => {
    const vinyl = patternsFor(std('std-vinyl')).patterns;
    expect(vinyl).toContain('offset');
    expect(vinyl).not.toContain('modular');
    expect(vinyl).not.toContain('checker');
    expect(patternsFor(std('std-parquet')).patterns[0]).toBe('herringbone');
    const tile = patternsFor(std('std-floorTile'));
    expect(tile.patterns).toContain('checker');
    expect(tile.modular).toEqual(['squareHalf']);
    expect(patternsFor(std('std-floorTile')).patterns).not.toContain('herringbone');
    expect(defaultLayout(std('std-laminate')).pattern).toBe('offset');
    expect(defaultLayout(std('std-floorTile')).pattern).toBe('straight');
  });

  it('плинтус: участки по контуру пола, по умолчанию включён', () => {
    const r = rooms()[0];
    floorForRooms([{ labelId: r.labelId!, type: r.type }], 'std-laminate', false);
    const f = Object.values(v().finishes.floors)[0];
    const runs = skirtingRuns(v(), f);
    expect(runs.length).toBe(4);
    const len = runs.reduce((s, x) => s + Math.hypot(x.b.x - x.a.x, x.b.y - x.a.y), 0);
    expect(len).toBeCloseTo(14000, -1);
  });

  it('зоны отделки: фартук — строкой с комнатой и площадью; цель «Нанести на стену со стороны …»', () => {
    const r = rooms()[0];
    const side = r.sides[0];
    addWallFinish(side.wallId, side.side, { kind: 'band', from: 850, to: 1450 }, 'std-wallTile', { apron: true });
    const rows = finishZoneRows(v());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ surface: 'walls', label: 'Фартук', roomKey: r.key });
    expect(rows[0].area).toBeGreaterThan(0);
    expect(lookTarget({ kind: 'walls', ids: [side.wallId] }, side.side)).toBe(`стену со стороны «${r.displayName}»`);
    expect(lookTarget({ kind: 'none' })).toBeNull();
  });

  it('итог сметы: «Частичный итог · N позиций без цены», «Нет цен»', () => {
    expect(totalNote(100, 0, 3)).toEqual({ text: '100,00 ₴', partial: false });
    expect(totalNote(100, 4, 9).text).toBe('Частичный итог · 4 позиции без цены');
    expect(totalNote(0, 3, 3).text).toBe('Нет цен');
  });

  it('работы по площадям: предпросмотр недостающих, повтор ничего не добавляет', () => {
    expect(areaWorksToAdd().map((x) => x.name)).toEqual(['Укладка пола', 'Отделка стен', 'Отделка потолка', 'Монтаж плинтуса']);
    addAreaWorks();
    expect(areaWorksToAdd()).toEqual([]);
    expect(v().finishes.extras).toHaveLength(4);
  });
});

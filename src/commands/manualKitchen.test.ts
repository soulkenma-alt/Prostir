// Кухня, расставленная вручную (23.11): тумба под мойку сразу с мойкой, ⚠ «без столешницы» и «разная высота в ряду» с исправлением.
import { beforeEach, describe, expect, it } from 'vitest';
import { catalogEntry } from '../model/catalog';
import { cabinetOf } from '../model/cabinet';
import { createProject, getActiveVariant } from '../model/factory';
import { addFurniture, furnitureFromCatalog, manualFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { kitchenIssues } from '../geometry/kitchen/kitchenChecks';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { alignRowHeightAction } from './actions';
import { countertopForItems } from './countertopActions';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
// +100: внутренняя грань стен комнаты — на 100 (столешница по модулям не заходит в стену, 13.12.2026)
const put = (type: string, x: number, extra: Record<string, unknown> = {}) => ({ ...furnitureFromCatalog(catalogEntry(type)!, { x: x + 100, y: 400 }, 0), ...extra });
const issues = (code: string) => kitchenIssues(v()).filter((w) => w.key.startsWith(`kit-${code}`));

beforeEach(() => {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })), true, props));
});

describe('ручная расстановка кухни', () => {
  it('тумба под мойку из каталога — сразу с мойкой', () => {
    const s = put('kitchen-sink', 1000);
    expect(cabinetOf(s)!.sink).toBeTruthy();
  });

  it('тумба под мойку, поставленная вручную, — без своей мойки; две по 450 — столешница без вырезов', () => {
    const mk = (x: number) => ({ ...manualFromCatalog(catalogEntry('kitchen-sink')!, { x, y: 300 }, 0), width: 450 });
    const a = mk(400);
    const b = mk(850);
    expect(cabinetOf(a)!.sink).toBeUndefined();
    expect(cabinetOf(a)!.sinkOff).toBe(true);
    commitVariant('Модули', addFurniture(v(), [a, b]));
    countertopForItems(issues('COUNTERTOP_MISSING')[0].fix!.ids);
    const cts = Object.values(v().countertops);
    expect(cts.length).toBe(1);
    expect(cts[0].cutouts).toEqual([]);
    expect(cabinetOf(v().furniture[a.id])!.sink).toBeUndefined();
  });

  it('нижние без столешницы — замечание с кнопкой; столешница по модулям — с вырезом мойки, замечание уходит', () => {
    const sink = put('kitchen-sink', 400);
    const cab = put('kitchen-cabinet', 400 + sink.width / 2 + 300);
    commitVariant('Модули', addFurniture(v(), [sink, cab]));
    const w = issues('COUNTERTOP_MISSING');
    expect(w.length).toBe(1);
    expect(w[0].fix?.kind).toBe('countertop');
    countertopForItems(w[0].fix!.ids);
    const cts = Object.values(v().countertops);
    expect(cts.length).toBe(1);
    expect(cts[0].cutouts.some((c) => c.kind === 'sink')).toBe(true);
    expect(cabinetOf(v().furniture[sink.id])!.sink!.link).toBeTruthy();
    expect(issues('COUNTERTOP_MISSING')).toEqual([]);
  });

  it('разная высота в ряду — замечание; «Выровнять» — одна высота, замечание уходит', () => {
    const a = put('kitchen-cabinet', 400, { height: 820 });
    const b = put('kitchen-cabinet', 1000, { height: 850 });
    commitVariant('Модули', addFurniture(v(), [a, b]));
    const w = issues('ROW_HEIGHT_MISMATCH');
    expect(w.length).toBe(1);
    expect(w[0].message).toContain('820');
    alignRowHeightAction(w[0].fix!.ids);
    expect(v().furniture[a.id].height).toBe(v().furniture[b.id].height);
    expect(issues('ROW_HEIGHT_MISMATCH')).toEqual([]);
  });

  it('шкафы порознь (не вплотную) — разные ряды, высоту не сравниваем', () => {
    commitVariant('Модули', addFurniture(v(), [put('kitchen-cabinet', 400, { height: 820 }), put('kitchen-cabinet', 2000, { height: 850 })]));
    expect(issues('ROW_HEIGHT_MISMATCH')).toEqual([]);
    expect(issues('COUNTERTOP_MISSING').length).toBe(2);
  });
});

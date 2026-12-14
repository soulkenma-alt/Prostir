// Варианты отделки (п. 55): переключение, копия, удаление, геометрия общая, потерянные ссылки, перенос отделки стен при разделении.
import { beforeEach, describe, expect, it } from 'vitest';
import { addFinish, allLost, compareFinishes, deleteFinish, dropLostRefs, finishList, switchFinish } from '../commands/finishOptionActions';
import { normalizeProject } from '../io/projectFile';
import { commitVariant, loadProject, undo, useEditor } from '../store/editor';
import { cabinetOf } from './cabinet';
import { catalogEntry } from './catalog';
import { createProject, createVariant, getActiveVariant } from './factory';
import { rehostWallFinishes } from './finishOptions';
import { addFurniture, furnitureFromCatalog } from './items';
import { addPolyline, rectangleCorners, splitWallAt, type WallProps } from './ops';
import type { WallFinish } from './finish';

const v = () => getActiveVariant(useEditor.getState().project);
const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
let fid = '';

beforeEach(() => {
  loadProject(createProject());
  const f = furnitureFromCatalog(catalogEntry('wardrobe')!, { x: 1000, y: 1000 }, 0);
  fid = f.id;
  const c = cabinetOf(f)!;
  commitVariant('шкаф', addFurniture(v(), [{ ...f, cabinet: { ...c, facadeColor: '#ffffff' } }]));
});

const facade = () => cabinetOf(v().furniture[fid])!.facadeColor;

describe('варианты отделки', () => {
  it('новая копия: правка цвета в ней не трогает «Отделку 1»; переключение возвращает вид; геометрия общая', () => {
    expect(finishList().list.map((x) => x.name)).toEqual(['Отделка 1']);
    addFinish('copy');
    expect(finishList().list.map((x) => x.name)).toEqual(['Отделка 1', 'Отделка 2']);
    const cur = v();
    commitVariant('цвет', { ...cur, furniture: { ...cur.furniture, [fid]: { ...cur.furniture[fid], cabinet: { ...cabinetOf(cur.furniture[fid])!, facadeColor: '#333333' } } } });
    // перенос шкафа в «Отделке 2» — геометрия одна на все варианты отделки
    const moved = v();
    commitVariant('перенос', { ...moved, furniture: { ...moved.furniture, [fid]: { ...moved.furniture[fid], x: 2500 } } });
    const first = finishList().list[0].id;
    switchFinish(first);
    expect(facade()).toBe('#ffffff');
    expect(v().furniture[fid].x).toBe(2500);
    switchFinish(finishList().list[1].id);
    expect(facade()).toBe('#333333');
    // переключение — одна отмена
    undo();
    expect(facade()).toBe('#ffffff');
  });

  it('пустая — без отделки пола; удаление действующей включает соседнюю; последнюю не удалить', () => {
    const cur = v();
    commitVariant('пол', { ...cur, finishes: { ...cur.finishes, floors: { a: { id: 'a', target: { kind: 'area', contour: [] }, materialId: 'std-laminate', layers: [] } } } });
    addFinish('empty');
    expect(Object.keys(v().finishes.floors)).toHaveLength(0);
    const second = finishList().active;
    // окно подтверждения — сразу подтвердить
    deleteFinish(second);
    const d = useEditor.getState().dialog as { kind: string; onConfirm?: () => void; options?: { run: () => void; primary?: boolean }[] };
    (d.onConfirm ?? d.options?.find((o) => o.primary)?.run)?.();
    expect(finishList().list).toHaveLength(1);
    expect(Object.keys(v().finishes.floors)).toEqual(['a']);
  });

  it('потерянные ссылки: удалённый предмет и пол удалённой комнаты отмечаются и убираются', () => {
    addFinish('copy');
    const cur = v();
    const { [fid]: _gone, ...rest } = cur.furniture;
    commitVariant('удалить', {
      ...cur,
      furniture: rest,
      finishes: { ...cur.finishes, floors: { z: { id: 'z', target: { kind: 'room', labelId: 'нет' }, materialId: 'std-laminate', layers: [] } } },
    });
    const lost = allLost();
    expect(lost[1].lost.map((x) => x.kind)).toContain('floor');
    expect(lost[0].lost.map((x) => x.kind)).toContain('furniture');
    expect(compareFinishes().map((r) => r.lost > 0)).toEqual([true, true]);
    dropLostRefs();
    expect(allLost().every((x) => x.lost.length === 0)).toBe(true);
  });

  it('файл: варианты отделки сохраняются и читаются', () => {
    addFinish('copy');
    const back = normalizeProject(JSON.parse(JSON.stringify(useEditor.getState().project)));
    expect(getActiveVariant(back).finishOptions?.list).toHaveLength(2);
  });
});

describe('отделка стен при разделении стены', () => {
  it('вся сторона → на оба участка; область через место раздела — делится; многоугольник — на больший участок с пометкой', () => {
    const before = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, bearing);
    const wall = Object.values(before.walls).find((w) => {
      const a = before.nodes[w.startNodeId];
      const b = before.nodes[w.endNodeId];
      return Math.abs(a.y - b.y) < 1 && Math.abs(a.x - b.x) > 3500;
    })!;
    const a = before.nodes[wall.startNodeId];
    const after = splitWallAt(before, wall.id, { x: 1000, y: a.y }).variant;
    const fin: Record<string, WallFinish> = {
      f: { id: 'f', wallId: wall.id, side: 'min', region: { kind: 'full' }, order: 0 },
      r: { id: 'r', wallId: wall.id, side: 'min', region: { kind: 'rect', x0: 500, x1: 2000, y0: 0, y1: 1000 }, order: 1 },
      p: { id: 'p', wallId: wall.id, side: 'min', region: { kind: 'poly', points: [{ x: 600, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 900 }] }, order: 2 },
    };
    let n = 0;
    const out = Object.values(rehostWallFinishes(before, after, fin, () => `n${n++}`));
    const full = out.filter((x) => x.order === 0);
    expect(full).toHaveLength(2);
    expect(new Set(full.map((x) => x.wallId)).size).toBe(2);
    const rect = out.filter((x) => x.order === 1);
    expect(rect).toHaveLength(2);
    const widths = rect.map((x) => (x.region.kind === 'rect' ? x.region.x1 - x.region.x0 : 0)).sort((p, q) => p - q);
    expect(widths[0] + widths[1]).toBeCloseTo(1500, 0);
    const poly = out.filter((x) => x.order === 2);
    expect(poly).toHaveLength(1);
    expect(poly[0].review).toBeTruthy();
    // все — на стенах после разделения
    expect(out.every((x) => after.walls[x.wallId])).toBe(true);
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { createSurround, setFridgeFit } from '../commands/fridgeFitActions';
import { placeItem } from '../tools/furniturePlace';
import { updateFurnitureAction } from '../commands/actions';
import { fridgeDoorCheck } from '../geometry/kitchen/fridgeDoor';
import { kitchenChecks } from '../geometry/kitchen/kitchenChecks';
import { cabinetOf, frameOf } from './cabinet';
import { catalogEntry } from './catalog';
import { createProject, getActiveVariant } from './factory';
import { fridgeGaps, maxPanelDepth, surroundTarget } from './fridgeFit';
import { addFurniture, furnitureFromCatalog } from './items';
import { cabinetNiches } from './niches';
import { addPolyline, rectangleCorners, type WallProps } from './ops';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import type { FurnitureItem } from './types';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const fridgeAt = (x: number, y: number, rot = 180) => furnitureFromCatalog(catalogEntry('fridge')!, { x, y }, rot);

beforeEach(() => {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, props));
});

/** Обрамление у стены y = 0 (спинкой к ней) и холодильник в его нише. */
function surroundWithFridge(fr: FurnitureItem): { sid: string; fid: string } {
  const s = furnitureFromCatalog(catalogEntry('tall.fridge.freestanding')!, { x: 2000, y: 400 }, 0);
  const c = cabinetOf(s)!;
  const n = cabinetNiches(s, c)[0];
  commitVariant('Обрамление', addFurniture(v(), [{ ...s, cabinet: c }, { ...fr, host: { cabinetId: s.id, sectionId: n.section.id, nicheId: n.niche.id } }]));
  return { sid: s.id, fid: fr.id };
}

describe('зазоры: предварительные, из данных модели, свои', () => {
  it('без данных — предварительные 25 / 40 / 40; у модели свои — её; ручные — главнее', () => {
    const fr = fridgeAt(0, 0);
    expect(fridgeGaps(undefined, fr)).toMatchObject({ side: 25, top: 40, rear: 40, source: { side: 'preliminary' } });
    const withData = { ...fr, install: { applianceId: 'x', category: 'fridge-freezer' as const, installation: 'freestanding' as const, evidence: 'verified-manual' as const, clearance: { left: 10, right: 10, top: 50 } } };
    expect(fridgeGaps(undefined, withData)).toMatchObject({ side: 10, top: 50, rear: 40, source: { side: 'appliance', top: 'appliance', rear: 'preliminary' } });
    expect(fridgeGaps({ gapsMode: 'manual', gaps: { side: 30 } }, withData)).toMatchObject({ side: 30, source: { side: 'manual' } });
  });
  it('глубина боковин: дверь до 90° — боковина до оси петли; для 115° — ещё короче', () => {
    const fr = { width: 600, depth: 650 };
    expect(maxPanelDepth(fr, 25, 40, 90)).toBe(40 + 650 - 60);
    expect(maxPanelDepth(fr, 25, 40, 115)).toBeLessThan(630);
    // широкий зазор (больше толщины двери) — дверь боковину не достаёт
    expect(maxPanelDepth(fr, 80, 40, 115)).toBe(690);
  });
});

describe('обрамление подстраивается под холодильник', () => {
  it('холодильник 600×650×2000 в нише: размеры по зазорам, ниша во всю высоту, холодильник внутри боковин', () => {
    const { sid, fid } = surroundWithFridge(fridgeAt(2000, 400, 0));
    const s = v().furniture[sid];
    const fr = v().furniture[fid];
    const c = cabinetOf(s)!;
    const t = surroundTarget(s, c, fr);
    expect(s.width).toBe(600 + 2 * 25 + 32);
    expect(s.height).toBe(2000 + 40 + 16);
    expect(s.depth).toBe(t.depth);
    const fm = frameOf(s, c);
    expect(fm.x1 - fm.x0 - fr.width).toBe(50);
    expect(cabinetNiches(s, c)[0].niche.height).toBeGreaterThanOrEqual(fr.height + 40 - 1);
    // спинка обрамления осталась у стены (грань y = 100), центр сдвинут на половину изменения глубины
    expect(Math.abs(s.y - s.depth / 2 - 100)).toBeLessThan(0.5);
    // холодильник: сзади зазор 40 от задней кромки
    expect(Math.abs(fr.y - fr.depth / 2 - (s.y - s.depth / 2) - 40)).toBeLessThan(0.5);
    expect(fr.elevation).toBe(0);
  });
  it('замена холодильника (другая ширина) — обрамление пересчитано; ручная ширина закрепляется', () => {
    const { sid, fid } = surroundWithFridge(fridgeAt(2000, 400, 0));
    updateFurnitureAction([fid], { width: 700 }, 'Размер');
    expect(v().furniture[sid].width).toBe(700 + 50 + 32);
    updateFurnitureAction([sid], { width: 800 }, 'Размер');
    expect(v().furniture[sid].fridgeFit?.locks).toContain('width');
    updateFurnitureAction([fid], { width: 600 }, 'Размер');
    expect(v().furniture[sid].width).toBe(800); // закреплено
    expect(v().furniture[sid].height).toBe(2056); // остальное — по-прежнему по холодильнику
  });
  it('ручной режим — размеры не меняются; одна правка — один шаг отмены', () => {
    const { sid, fid } = surroundWithFridge(fridgeAt(2000, 400, 0));
    setFridgeFit(sid, { auto: false }, 'Ручные размеры');
    const steps = useEditor.getState().past.length;
    updateFurnitureAction([fid], { width: 700 }, 'Размер');
    expect(v().furniture[sid].width).toBe(682);
    expect(useEditor.getState().past.length).toBe(steps + 1);
  });
});

describe('«Создать обрамление» и дверь', () => {
  it('у стоящего холодильника: обрамление вокруг, холодильник в нише, у стены отодвинут на зазор', () => {
    // холодильник спинкой к стене (её внутренняя грань — y = 100)
    const fr = fridgeAt(2000, 100 + 325, 0);
    commitVariant('Холодильник', addFurniture(v(), [fr]));
    createSurround(fr.id);
    const all = Object.values(v().furniture);
    const s = all.find((x) => x.type === 'tall.fridge.freestanding')!;
    const f2 = v().furniture[fr.id];
    expect(f2.host?.cabinetId).toBe(s.id);
    expect(s.width).toBe(682);
    expect(Math.abs(s.y - s.depth / 2 - 100)).toBeLessThan(0.5); // спинка обрамления у стены
    expect(Math.abs(f2.y - f2.depth / 2 - 140)).toBeLessThan(0.5); // холодильник отодвинут на зазор 40
    expect(useEditor.getState().selection).toMatchObject({ kind: 'furniture', ids: [s.id] });
  });
  it('дверь в обрамлении по подгонке открывается полностью; стена у петель — мешает', () => {
    const { sid, fid } = surroundWithFridge(fridgeAt(2000, 400, 0));
    const ok = fridgeDoorCheck(v(), v().furniture[fid], v().furniture[sid]);
    expect(ok.status).toBe('ok');
    expect(ok.max).toBeGreaterThanOrEqual(115);
    // обрамление вплотную к стене (грань x = 3900) со стороны петель (справа = +x)
    const s = v().furniture[sid];
    updateFurnitureAction([sid], { x: 3900 - s.width / 2 }, 'Перенос');
    const bad = fridgeDoorCheck(v(), v().furniture[fid], v().furniture[sid]);
    expect(bad.hinge).toBe('right');
    expect(bad.max).toBeLessThan(115);
    expect(bad.blocker).toBeTruthy();
    // в ⚠ — причина и что можно сделать: с другой стороны свободно — перевесить дверь
    const w = kitchenChecks(v()).find((i) => i.code === 'FRIDGE_DOOR_BLOCKED' || i.code === 'FRIDGE_DRAWERS_BLOCKED');
    expect(w?.text).toContain('Что можно: перевесьте дверь петлями слева');
  });
});

describe('обрамление поставили поверх стоящего холодильника', () => {
  it('холодильник сам встаёт в нишу, обрамление подгоняется — пересечения нет', () => {
    const fr = fridgeAt(2000, 400, 0);
    commitVariant('Холодильник', addFurniture(v(), [fr]));
    // обрамление обычного размера чуть сдвинуто — как поставили мышью
    const s = furnitureFromCatalog(catalogEntry('tall.fridge.freestanding')!, { x: 2030, y: 380 }, 0);
    commitVariant('Обрамление', addFurniture(v(), [{ ...s, cabinet: cabinetOf(s)! }]));
    const f2 = v().furniture[fr.id];
    const s2 = v().furniture[s.id];
    expect(f2.host?.cabinetId).toBe(s.id);
    expect(s2.width).toBe(600 + 2 * 25 + 32);
    // холодильник между боковинами: центры по ширине совпадают
    expect(Math.abs(f2.x - s2.x)).toBeLessThan(0.5);
  });
  it('обрамление рядом, едва задевает холодильник — не захватывает', () => {
    const fr = fridgeAt(2000, 400, 0);
    commitVariant('Холодильник', addFurniture(v(), [fr]));
    const s = furnitureFromCatalog(catalogEntry('tall.fridge.freestanding')!, { x: 2600, y: 400 }, 0);
    commitVariant('Обрамление', addFurniture(v(), [{ ...s, cabinet: cabinetOf(s)! }]));
    expect(v().furniture[fr.id].host).toBeUndefined();
  });
  it('расстановка: обрамление над холодильником встаёт вокруг него, «Ограничения» не выталкивают', () => {
    const fr = fridgeAt(2000, 700, 0);
    commitVariant('Холодильник', addFurniture(v(), [fr]));
    const raw = furnitureFromCatalog(catalogEntry('tall.fridge.freestanding')!, { x: 2100, y: 900 }, 90);
    const r = placeItem(v(), { ...raw, cabinet: cabinetOf(raw)! }, new Set([raw.id]), { snap: true, limits: true, tol: 100, alignTol: 50, release: 80 });
    expect(r.niche).toMatch(/Вокруг/);
    expect(r.item.rotation).toBe(0);
    commitVariant('Обрамление', addFurniture(v(), [r.item]));
    expect(v().furniture[fr.id].host?.cabinetId).toBe(raw.id);
    expect(Math.abs(v().furniture[fr.id].x - v().furniture[raw.id].x)).toBeLessThan(0.5);
  });
});

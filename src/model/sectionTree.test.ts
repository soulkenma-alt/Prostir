// ТЗ «Мебель → Кухня» v1.1, этап 3: дерево секций (F01–F08) и обязательный тест §16.3 (пенал «духовка + СВЧ»).
import { describe, expect, it } from 'vitest';
import { cabinetOf, frontZoneH, type CabinetSpec, type ZoneSpec } from './cabinet';
import { ensureZones, sectionStack, syncCabinet, zonesError } from './cabinetStack';
import { planZones, type LayoutCandidate, type LayoutResult } from './cabinetSolver';
import { CATALOG } from './catalog';
import { furnitureFromCatalog } from './items';
import { resolveProfile } from './sizeProfiles';
import {
  SECTION_OVERFLOW,
  addColumn,
  colLayout,
  findZone,
  insertInColumn,
  removeInTree,
  sectionFrontW,
  setColWidth,
  setColZoneHeight,
  splitHorizontal,
  splitVertical,
  treeError,
  treeZones,
  unsplit,
} from './sectionTree';
import { cabinetParts } from '../geometry/furniture/cabinetParts';
import { buildScene } from '../geometry/solids';
import { DEFAULT_SETTINGS, createProject, defaultLayers, getActiveVariant } from './factory';
import { addFurniture } from './items';
import { parseProjectText, serializeProject } from '../io/projectFile';
import type { FurnitureItem, Project } from './types';
import { openingOf, openingPatch } from '../ui/furniture/ZoneTreeUI';

const SCENE_OPTS = { layers: defaultLayers() };
let n = 0;
const nid = () => `n${++n}`;
const card = (t: string) => CATALOG.find((c) => c.type === t)!;
const make = (t: string, p: Partial<FurnitureItem> = {}): FurnitureItem => ({ ...furnitureFromCatalog(card(t), { x: 0, y: 0 }, 0, resolveProfile('ukraine')), id: 'f', ...p });
const zoned = (f: FurnitureItem) => {
  const c0 = cabinetOf(f)!;
  const s = ensureZones(f, c0, c0.sections[0]);
  if ('error' in s) throw new Error(s.error);
  return syncCabinet(f, { ...c0, sections: [s] });
};
const pick = (r: LayoutResult, id: string): LayoutCandidate => {
  if (!r.ok) throw new Error(r.reason);
  const cd = r.candidates.find((x) => x.id === id || x.id.startsWith(id));
  if (!cd) throw new Error(`нет варианта ${id}: ${r.candidates.map((x) => x.id).join(', ')}`);
  return cd;
};
const withZones = (c: CabinetSpec, zones: ZoneSpec[]): CabinetSpec => ({ ...c, sections: [{ ...c.sections[0], zones }] });
const ok = <T,>(r: T | { error: string }): T => {
  if (r && typeof r === 'object' && 'error' in (r as object)) throw new Error((r as { error: string }).error);
  return r as T;
};
const fronts = (f: FurnitureItem, c: CabinetSpec) => cabinetParts(f, c).filter((p) => p.role === 'door' || p.role === 'drawerFront' || p.role === 'flap');

describe('§16.3: пенал «духовка + СВЧ», два нижних ящика', () => {
  it('ящик 400, удаление верхнего ящика, лоток под духовкой, сохранение', () => {
    // 1. tall.oven.mw Ш600: два нижних ящика, духовка, СВЧ, верхняя дверь
    const f = make('kitchenTallOven', { width: 600 });
    let c = zoned(f);
    const sid = c.sections[0].id;
    const zs = () => c.sections[0].zones!;
    expect(zs().map((z) => z.kind)).toEqual(['drawer', 'drawer', 'niche', 'niche', 'door']);
    const [d1, d2] = zs();
    const ids0 = zs().map((z) => z.id);

    // 2. нижнему ящику — 400 с фиксацией; если места нет — SECTION_OVERFLOW (не скрытая подгонка)
    const lowBlock = sectionStack(f, c, c.sections[0])!.boxes[1].z1; // нижний блок под духовкой
    const r400 = planZones(f, c, { kind: 'resize', sectionId: sid, zoneId: d1.id, height: 400 });
    const c400 = pick(r400, '').cabinet;
    const b400 = sectionStack(f, c400, c400.sections[0])!.boxes;
    expect(Math.round(b400[0].z1 - b400[0].z0)).toBe(400);
    expect(b400[1].zone.kind).toBe('drawer'); // второй ящик остаётся ящиком, получает остаток блока
    expect(Math.round(b400[1].z1)).toBe(Math.round(lowBlock));
    // места недостаточно (второму ящику остаётся меньше минимума) — SECTION_OVERFLOW, без скрытой подгонки
    // верхняя дверь закреплена — духовку и СВЧ двигать некуда
    const topDoor = zs()[4];
    const cLocked = pick(planZones(f, c, { kind: 'lock', sectionId: sid, zoneId: topDoor.id, lock: true }), 'lock').cabinet;
    const over = planZones(f, cLocked, { kind: 'resize', sectionId: sid, zoneId: d1.id, height: Math.round(lowBlock) - 20 });
    expect(over.ok ? over.code : over.code).toBe(SECTION_OVERFLOW);

    // 3. удалить верхний из двух нижних ящиков
    c = pick(planZones(f, c, { kind: 'remove', sectionId: sid, zoneId: d2.id }), 'empty').cabinet;
    // 4. нижний остаётся выдвижным
    expect(zs().find((z) => z.id === d1.id)!.kind).toBe('drawer');
    expect(fronts(f, c).filter((p) => p.role === 'door')).toHaveLength(1); // только верхняя дверь
    // теперь 400 помещается; фиксация
    c = pick(planZones(f, c, { kind: 'resize', sectionId: sid, zoneId: d1.id, height: 400 }), '').cabinet;
    c = pick(planZones(f, c, { kind: 'lock', sectionId: sid, zoneId: d1.id, lock: true }), 'lock').cabinet;
    const box = sectionStack(f, c, c.sections[0])!.boxes.find((b) => b.zone.id === d1.id)!;
    expect(Math.round(box.z1 - box.z0)).toBe(400);

    // 5. лоток для противней между ящиком и духовкой; остальные фасады сохраняют id и тип
    const before = zs().map((z) => [z.id, z.kind]);
    c = (planZones(f, c, { kind: 'insert', sectionId: sid, at: 1, zone: { kind: 'drawer', height: 80 } }) as { candidates: LayoutCandidate[] }).candidates[0].cabinet;
    expect(zs()).toHaveLength(before.length + 1);
    expect(zs()[1].kind).toBe('drawer');
    for (const [id, kind] of before) expect(zs().find((z) => z.id === id)?.kind).toBe(kind);
    expect(zs()[0].id).toBe(d1.id);
    expect(zs()[0].lock).toBe(true);
    expect(ids0.filter((id) => id !== d2.id).every((id) => zs().some((z) => z.id === id))).toBe(true);
    expect(zonesError(f, c)).toBeNull();

    // 6. сохранить, открыть: то же дерево секций и та же 3D
    const p0 = createProject();
    const v0 = getActiveVariant(p0);
    const item = { ...f, cabinet: c };
    const p1: Project = { ...p0, variants: p0.variants.map((v) => (v.id === v0.id ? addFurniture(v, [item]) : v)) };
    const p2 = parseProjectText(serializeProject(p1));
    const back = getActiveVariant(p2).furniture['f'];
    expect(back.cabinet).toEqual(c);
    const scene = (p: Project) => JSON.stringify(buildScene(getActiveVariant(p), DEFAULT_SETTINGS, SCENE_OPTS).prisms.filter((x) => x.kind === 'furniture'));
    expect(scene(p2)).toBe(scene(p1));
  });
});

describe('дерево секций (F01–F08)', () => {
  const base = () => {
    const f = make('kitchen-cabinet', { width: 800 });
    const c0 = cabinetOf(f)!;
    const s = ensureZones(f, { ...c0, sections: [{ ...c0.sections[0] }] }, c0.sections[0]);
    if ('error' in s) throw new Error(s.error);
    return { f, c: syncCabinet(f, { ...c0, sections: [s] }) };
  };

  it('F05: деление по вертикали и по горизонтали в одном шкафу; детали строятся', () => {
    const { f, c } = base();
    const top = c.sections[0].zones![0];
    let zones = ok(splitVertical(c.sections[0].zones!, top.id, 2, nid));
    const split = zones.find((z) => z.kind === 'split')!;
    expect(split.cols).toHaveLength(2);
    // исходная зона (её id и фасад) — в первой колонке
    expect(split.cols![0].zones[0].id).toBe(top.id);
    // левую колонку — по горизонтали: дверь + ящик
    zones = ok(insertInColumn(zones, split.cols![0].id, 1, 'drawer', 150, nid));
    // правую — ещё раз по вертикали (вложенное дерево)
    const rightZ = split.cols![1].zones[0].id;
    zones = ok(splitVertical(zones, rightZ, 2, nid));
    const cab = withZones(c, zones);
    expect(treeError(zones, frontZoneH(f, cab), sectionFrontW(f, cab, 0), cab.gap)).toBeNull();
    const fr = fronts(f, syncCabinet(f, cab));
    expect(fr.length).toBe(treeZones(zones).filter((z) => z.kind === 'door' || z.kind === 'drawer').length);
    // фасады не пересекаются в закрытом состоянии
    const rects = fr.map((p) => ({ x0: Math.min(...p.poly.map((q) => q.x)), x1: Math.max(...p.poly.map((q) => q.x)), z0: p.z0, z1: p.z1 }));
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        const overlap = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.5 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 0.5;
        expect(overlap, `${i}/${j}`).toBe(false);
      }
    // стойки между колонками
    expect(cabinetParts(f, cab).filter((p) => p.key.includes(':col:')).length).toBe(2);
  });

  it('F01/F02: правка и удаление ящика в колонке не меняют соседей и не делают из ящика дверь', () => {
    const { c } = base();
    const top = c.sections[0].zones![0];
    let zones = ok(splitVertical(c.sections[0].zones!, top.id, 2, nid));
    const col = zones.find((z) => z.kind === 'split')!.cols![1];
    zones = ok(insertInColumn(zones, col.id, 0, 'drawer', 150, nid));
    zones = ok(insertInColumn(zones, col.id, 0, 'drawer', 150, nid));
    const cz = () => findZone(zones, col.zones[0].id)!.list;
    const [a, b] = cz();
    const others = treeZones(zones).filter((z) => z.id !== a.id).map((z) => JSON.stringify({ ...z, height: undefined, cols: undefined }));
    zones = setColZoneHeight(zones, a.id, 200);
    expect(treeZones(zones).filter((z) => z.id !== a.id).map((z) => JSON.stringify({ ...z, height: undefined, cols: undefined }))).toEqual(others);
    zones = ok(removeInTree(zones, b.id));
    expect(cz().map((z) => z.kind)).toEqual(['drawer', 'door']);
    expect(cz()[0].id).toBe(a.id);
  });

  it('F04: фиксация 400 сохраняется при правке соседа; переполнение — SECTION_OVERFLOW', () => {
    const { f, c } = base();
    const top = c.sections[0].zones![0];
    let zones = ok(splitVertical(c.sections[0].zones!, top.id, 2, nid));
    const col = zones.find((z) => z.kind === 'split')!.cols![0];
    zones = ok(insertInColumn(zones, col.id, 0, 'drawer', null, nid));
    const lower = findZone(zones, col.zones[0].id)!.list[0];
    zones = setColZoneHeight(zones, lower.id, 400, true);
    const H = frontZoneH(f, c);
    const W = sectionFrontW(f, c, 0);
    expect(treeError(zones, H, W, c.gap)).toBeNull();
    // сосед правится — 400 на месте
    const upper = findZone(zones, lower.id)!.list[1];
    zones = setColZoneHeight(zones, upper.id, 200, false);
    expect(findZone(zones, lower.id)!.zone.height).toBe(400);
    expect(findZone(zones, lower.id)!.zone.lock).toBe(true);
    // слишком много — ошибка с кодом
    const bad = setColZoneHeight(zones, upper.id, H, true);
    expect(treeError(bad, H, W, c.gap)).toContain(SECTION_OVERFLOW);
    // ширина колонки больше секции — ошибка с кодом
    const wide = setColWidth(zones, col.id, W + 100, true);
    expect(treeError(wide, H, W, c.gap)).toContain(SECTION_OVERFLOW);
  });

  it('F03: колонки — добавить слева/справа, снять деление; id прежних зон сохраняются', () => {
    const { c } = base();
    const top = c.sections[0].zones![0];
    let zones = ok(splitVertical(c.sections[0].zones!, top.id, 2, nid));
    const s = zones.find((z) => z.kind === 'split')!;
    zones = ok(addColumn(zones, s.cols![0].id, 'left', 'drawer', nid));
    expect(findZone(zones, top.id)!.split!.cols!.map((x) => x.zones[0].kind)).toEqual(['drawer', 'door', 'door']);
    expect(colLayout(findZone(zones, top.id)!.split!.cols!, 800, 2).boxes).toHaveLength(3);
    zones = unsplit(zones, s.id);
    expect(zones.some((z) => z.kind === 'split')).toBe(false);
    // по горизонтали в колонке
    zones = ok(splitVertical(zones, zones[zones.length - 1].id, 2, nid));
    const z0 = zones.find((z) => z.kind === 'split')!.cols![0].zones[0];
    zones = ok(splitHorizontal(zones, z0.id, nid));
    expect(findZone(zones, z0.id)!.list).toHaveLength(2);
  });

  it('F06: тип открывания — кнопками; выбор задаёт тип и створки', () => {
    expect(openingPatch('two')).toEqual({ kind: 'door', patch: { doors: 2, opening: 'left' } });
    expect(openingPatch('down').kind).toBe('flap');
    expect(openingPatch('none').kind).toBe('open');
    expect(openingOf({ id: 'a', kind: 'door', height: null, doors: 1, opening: 'right' })).toBe('right');
    expect(openingOf({ id: 'a', kind: 'flap', height: null, opening: 'up' })).toBe('up');
  });

  it('F07: «без фасадов» — та же модель: корпус и полки те же, фасадов нет', () => {
    const { f, c } = base();
    const all = cabinetParts(f, c);
    const inside = cabinetParts(f, c, { doorAngle: 0, drawers: 0, hideFronts: true } as Parameters<typeof cabinetParts>[2]);
    const body = (ps: typeof all) => ps.filter((p) => p.role !== 'door' && p.role !== 'flap' && p.role !== 'handle').map((p) => p.key).sort();
    expect(body(inside)).toEqual(body(all).filter((k) => inside.some((p) => p.key === k)));
    expect(inside.some((p) => p.role === 'door')).toBe(false);
  });

  it('F08: внутренние ящики — наполнение (корпус в цвет корпуса), не внешние фасады', () => {
    const f = make('kitchen-cabinet', { width: 600 });
    const c0 = cabinetOf(f)!;
    const c = { ...c0, sections: [{ ...c0.sections[0], front: 'doors' as const, doors: 1 as const, drawersInside: true, drawers: [{ id: 'i1', height: 150, fill: 'none' as const }] }] };
    const parts = cabinetParts(f, c);
    const inner = parts.find((p) => p.key.endsWith(':drawer:i1'))!;
    expect(inner.name).toMatch(/Внутренний/);
    expect(inner.color).toBe(c.bodyColor);
    expect(parts.filter((p) => p.role === 'door')).toHaveLength(1);
  });
});

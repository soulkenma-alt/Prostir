// Стили интерьера (ТЗ §10б, 15.12.2026): пол по типу комнаты со слоями по шаблону, стены и потолок, вид мебели,
// «уже заданное — оставить», новый вариант отделки, «Выровнять пол» стяжкой, свой стиль из текущей отделки.
import { beforeEach, describe, expect, it } from 'vitest';
import { getDerived } from '../geometry/derived';
import { floorPieces } from '../geometry/finish/floorFinish';
import { cabinetOf } from '../model/cabinet';
import { catalogEntry } from '../model/catalog';
import { createProject, getActiveVariant, replaceActiveVariant } from '../model/factory';
import { floorBuild } from '../model/finish';
import { finishOptionsOf } from '../model/finishOptions';
import { INTERIOR_STYLES, readOwnStyle, STYLE_AREAS, STYLE_MATERIALS, styleFinishIds, styleMaterial, tonesOf, withTone } from '../model/styles/interiorStyles';
import { getMaterial } from '../model/finishCatalog';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import { materialColor, materialDef, MATERIALS } from '../model/materials';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import type { Opening, Variant } from '../model/types';
import { commitProject, commitVariant, loadProject, useEditor } from '../store/editor';
import { STYLE_MOODS, STYLE_TONES } from '../model/styles/styleTones';
import { floorForRooms } from './floorActions';
import { applyStyle, leveled, levelGroups, missingMaterials, setInScope, styleColors, styleFromVariant, styleScope, type StylePart } from './styleActions';

const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const p = () => useEditor.getState().project;
const ALL: StylePart[] = ['floor', 'walls', 'ceiling', 'furniture', 'countertops', 'doors', 'construction'];
const ALL_TONES = INTERIOR_STYLES.flatMap((s) => tonesOf(s).map((t) => withTone(s, t.id)));
const style = (id: string) => INTERIOR_STYLES.find((s) => s.id === id)!;

/** Комната 3×2 м и ванная 3×2 м через перегородку x = 3000…3100, дверь в ней; в комнате — кухонный шкаф и диван. */
function setup(): { living: string; bath: string } {
  loadProject(createProject());
  let nv = addPolyline(
    v(),
    rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2000 }).map((point) => ({ point })),
    true,
    partition,
  );
  nv = addPolyline(
    nv,
    rectangleCorners({ x: 3100, y: 0 }, { x: 6000, y: 2000 }).map((point) => ({ point })),
    true,
    partition,
  );
  commitVariant('R', nv);
  const rooms = getDerived(v()).rooms;
  const living = rooms.find((r) => r.labelPoint.x < 3000)!.labelId!;
  const bath = rooms.find((r) => r.labelPoint.x > 3000)!.labelId!;
  const g = [...getDerived(v()).geom.walls.values()].find((x) => Math.abs(x.a.x - 3000) < 1 && Math.abs(x.b.x - 3000) < 1)!;
  const o: Opening = {
    id: 'door1',
    kind: 'door',
    wallId: g.wall.id,
    offset: Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) / 2,
    width: 800,
    height: 2000,
    sill: 0,
    hinge: 'start',
    swing: 'max',
    entrance: false,
    sections: 1,
    balconyDoor: null,
  };
  const cab = furnitureFromCatalog(catalogEntry('kitchen-cabinet')!, { x: 400, y: 400 });
  const sofa = furnitureFromCatalog(catalogEntry('sofa')!, { x: 1500, y: 1400 });
  let w: Variant = addFurniture({ ...v(), openings: { ...v().openings, door1: o } }, [cab, sofa]);
  w = { ...w, roomLabels: { ...w.roomLabels, [bath]: { ...w.roomLabels[bath], name: 'Ванна', type: 'bathroom' } } };
  commitVariant('setup', w);
  return { living, bath };
}

const floorOf = (vv: Variant, labelId: string) => Object.values(vv.finishes.floors).find((f) => f.target.kind === 'room' && f.target.labelId === labelId);

describe('стили интерьера', () => {
  let ids: { living: string; bath: string };
  beforeEach(() => {
    ids = setup();
  });

  it('у всех стилей материалы существуют (отделка — стандартные или материалы стилей, мебель — каталог мебели)', () => {
    expect(INTERIOR_STYLES.length).toBeGreaterThanOrEqual(18);
    expect(new Set(STYLE_MATERIALS.map((m) => m.id)).size).toBe(STYLE_MATERIALS.length);
    expect(new Set(MATERIALS.map((m) => m.id)).size).toBe(MATERIALS.length);
    const known = new Set(STYLE_MATERIALS.map((m) => m.id));
    for (const s of ALL_TONES) {
      for (const id of styleFinishIds(s)) expect(id.startsWith('std-') || known.has(id), `${s.name}: ${id}`).toBe(true);
      const f = s.furniture;
      for (const id of [f.body, f.facade, f.facadeLower, f.countertop, f.handleColor, f.soft, f.wood, f.metal, f.door].filter((x): x is string => !!x))
        expect(materialDef(id), `${s.name}: ${id}`).toBeTruthy();
    }
  });

  it('пол по типу комнаты: жилая — доска с подложкой, ванная — плитка с гидроизоляцией; материалы стиля попадают в проект', () => {
    const s = style('scandi');
    expect(missingMaterials(p(), s).map((m) => m.id)).toContain('style-eng-oakLight');
    const r = applyStyle(p(), v(), s, [ids.living, ids.bath], ALL);
    expect(r.materials['style-eng-oakLight']?.color).toBe('#d6bd96');
    const a = floorOf(r.variant, ids.living)!;
    const b = floorOf(r.variant, ids.bath)!;
    expect(a.materialId).toBe('style-eng-oakLight');
    expect(a.layers.map((l) => l.kind)).toEqual(['screed', 'underlay', 'finish']);
    expect(a.layout?.pattern).toBeTruthy();
    expect(b.materialId).toBe('style-tile-light');
    expect(b.layers.map((l) => l.kind)).toEqual(['screed', 'waterproof', 'adhesive', 'finish']);
    expect(r.floorIds).toHaveLength(2);
  });

  it('стены: краска своего цвета в жилой, плитка в ванной; потолок и декор; мокрая — без декора', () => {
    const r = applyStyle(p(), v(), style('classic'), [ids.living, ids.bath], ALL);
    const sc = styleScope(r.variant, [ids.living]);
    expect(sc.walls.length).toBeGreaterThan(0);
    expect(sc.walls.every((w) => w.materialId === 'std-paint' && w.color === '#e6dccb')).toBe(true);
    expect(styleScope(r.variant, [ids.bath]).walls.every((w) => w.materialId === 'style-wtile-marble')).toBe(true);
    const ceil = (id: string) => Object.values(r.variant.finishes.ceilings).find((c) => c.labelId === id)!;
    expect(ceil(ids.living).decor?.map((d) => d.kind)).toEqual(['cornice']);
    expect(ceil(ids.bath).decor).toBeUndefined();
    // смена стиля убирает прежний декор по периметру
    const r2 = applyStyle({ ...p(), materials: r.materials }, r.variant, style('minimal'), [ids.living], ['ceiling']);
    expect(
      Object.values(r2.variant.finishes.ceilings)
        .find((c) => c.labelId === ids.living)!
        .decor?.map((d) => d.kind),
    ).toEqual(['lightLine']);
  });

  it('мебель: корпус, фасады (нижний — свой), ручки; обивка дивана; дверь; конструкция — по галочке', () => {
    const s = style('scandi');
    const r = applyStyle(p(), v(), s, [ids.living, ids.bath], ALL);
    const cab = Object.values(r.variant.furniture).find((f) => f.type.startsWith('kitchen'))!;
    const c = cabinetOf(cab)!;
    expect(c.bodyMaterial).toBe('white-matte');
    expect(c.facadeMaterial).toBe('oak-light'); // нижний шкаф — facadeLower
    expect(c.handle.color).toBe(materialColor('metal-black', ''));
    expect(c.handle.kind).toBe('bar');
    const sofa = Object.values(r.variant.furniture).find((f) => f.type === 'sofa')!;
    expect(Object.values(sofa.param?.v ?? {})).toContain('fabric-grey');
    expect(r.variant.openings.door1.leafMaterial).toBe('white-matte');
    // без галочки «вид ручек» вид ручки прежний
    const before = cabinetOf(Object.values(v().furniture).find((f) => f.type.startsWith('kitchen'))!)!.handle.kind;
    const r2 = applyStyle(p(), v(), style('minimal'), [ids.living], ['furniture']);
    expect(cabinetOf(Object.values(r2.variant.furniture).find((f) => f.type.startsWith('kitchen'))!)!.handle.kind).toBe(before);
  });

  it('уже заданное: список по частям; «оставить» — стиль заполняет только пустое', () => {
    floorForRooms([{ labelId: ids.living, type: 'living' }], 'std-laminate', false);
    const set = setInScope(p(), styleScope(v(), [ids.living, ids.bath]), ALL);
    expect(set.map((x) => x.part)).toEqual(['floor']);
    expect(set[0].text).toContain('Ламинат');
    const r = applyStyle(p(), v(), style('loft'), [ids.living, ids.bath], ['floor'], ['floor']);
    expect(floorOf(r.variant, ids.living)!.materialId).toBe('std-laminate');
    expect(floorOf(r.variant, ids.bath)!.materialId).toBe('style-tile-concrete');
  });

  it('гаммы: у каждого стиля четыре, все разные; у каждого настроения есть из чего выбрать', () => {
    expect(Object.keys(STYLE_TONES).sort()).toEqual(INTERIOR_STYLES.map((s) => s.id).sort());
    for (const s of INTERIOR_STYLES) {
      const ts = tonesOf(s);
      expect(ts, s.name).toHaveLength(4);
      expect(ts[0].id).toBe('base');
      expect(withTone(s, 'base')).toBe(s);
    }
    const look = ALL_TONES.map((s) => JSON.stringify(styleColors({ materials: {} }, s)));
    expect(new Set(look).size).toBe(look.length);
    for (const m of STYLE_MOODS) expect(INTERIOR_STYLES.filter((s) => tonesOf(s).some((t) => t.mood === m.id)).length, m.name).toBeGreaterThanOrEqual(9);
  });

  it('в мокрых комнатах пол — плитка; обивка, дерево и металл — своих групп; фасад отличим от столешницы', () => {
    for (const s of ALL_TONES) {
      const fin = (id: string) => styleMaterial(id) ?? getMaterial({ materials: {} }, id)!;
      expect(['porcelain', 'ceramic'], s.name).toContain(fin(s.floor.wet).category);
      for (const a of STYLE_AREAS) expect(fin(s.floor[a]).color, s.name).toBeTruthy();
      expect(['Ткань', 'Кожа'], s.name).toContain(materialDef(s.furniture.soft)!.group);
      expect(materialDef(s.furniture.wood)!.group, s.name).toBe('Дерево');
      expect([materialDef(s.furniture.metal)!.group, materialDef(s.furniture.handleColor)!.group], s.name).toEqual(['Металл', 'Металл']);
    }
  });

  it('гамма применяется: краска, фасад и обивка — её; название варианта — с гаммой', () => {
    const s = withTone(style('scandi'), 'forest');
    expect(s.name).toBe('Скандинавский, хвойный');
    const r = applyStyle(p(), v(), s, [ids.living, ids.bath], ALL);
    const cab = cabinetOf(Object.values(r.variant.furniture).find((f) => f.type.startsWith('kitchen'))!)!;
    expect(cab.facadeMaterial).toBe('green-deep');
    expect(cab.bodyMaterial).toBe('white-matte');
    expect(Object.values(Object.values(r.variant.furniture).find((f) => f.type === 'sofa')!.param?.v ?? {})).toContain('fabric-green');
    expect(styleScope(r.variant, [ids.bath]).walls.every((w) => w.materialId === 'style-wtile-green')).toBe(true);
  });

  it('только отмеченные комнаты', () => {
    const r = applyStyle(p(), v(), style('japandi'), [ids.bath], ALL);
    expect(floorOf(r.variant, ids.living)).toBeUndefined();
    expect(floorOf(r.variant, ids.bath)!.materialId).toBe('style-tile-stone');
    // мебель в другой комнате не меняется
    expect(Object.values(r.variant.furniture).every((f) => f === v().furniture[f.id])).toBe(true);
  });

  it('пол разошёлся у двери — выравнивание стяжкой по самому высокому и по самому низкому', () => {
    const r = applyStyle(p(), v(), style('minimal'), [ids.living, ids.bath], ['floor']);
    const groups = levelGroups(r.variant, r.floorIds);
    expect(groups).toHaveLength(1);
    const lv = (vv: Variant) =>
      floorPieces(vv)
        .map((pc) => pc.level)
        .sort();
    // кварцвинил 4 + стяжка 50 = 54; керамогранит 9 + клей 5 + гидро 2 + стяжка 50 = 66
    expect(lv(r.variant)).toEqual([54, 66]);
    expect(groups[0].pairs[0]).toMatch(/мм$/);
    const hi = leveled(r.variant, groups, 'max');
    expect(hi.failed).toEqual([]);
    expect(lv(hi.variant)).toEqual([66, 66]);
    const lo = leveled(r.variant, groups, 'min');
    expect(lv(lo.variant)).toEqual([54, 54]);
    // покрытие не меняется — только стяжка
    const f = floorOf(lo.variant, ids.living)!;
    expect(f.materialId).toBe('style-vinyl-light');
    expect(floorBuild(f).level).toBe(54);
    expect(floorOf(lo.variant, ids.bath)!.materialId).toBe('style-porc-light');
    expect(levelGroups(hi.variant, r.floorIds)).toEqual([]);
  });

  it('новый вариант отделки: прежний остаётся, у нового — стиль', async () => {
    const { addFinishOption } = await import('../model/finishOptions');
    const nv = addFinishOption(v(), 'fo2', 'Отделка 2 — Лофт', 'copy');
    const r = applyStyle(p(), nv, style('loft'), [ids.living], ['floor']);
    commitProject('Стиль', replaceActiveVariant({ ...p(), materials: r.materials }, r.variant));
    const o = finishOptionsOf(v());
    expect(o.list.map((x) => x.name)).toEqual(['Отделка 1', 'Отделка 2 — Лофт']);
    expect(o.list[0].finishes.floors).toEqual({});
    expect(floorOf(v(), ids.living)!.materialId).toBe('style-eng-walnut');
    expect(p().materials['style-eng-walnut']).toBeTruthy();
  });

  it('свой стиль из текущей отделки: самое частое, свои материалы — копиями; читается обратно', () => {
    const r = applyStyle(p(), v(), style('provence'), [ids.living, ids.bath], ALL);
    commitProject('Стиль', replaceActiveVariant({ ...p(), materials: r.materials }, r.variant));
    const own = styleFromVariant(p(), v(), 'Мой');
    expect(own.floor.living).toBe('style-pboard-oakLight');
    expect(own.floor.wet).toBe('style-ceramic-warm');
    expect(own.walls.living).toEqual({ material: 'std-paint', color: '#f1ebdf' });
    expect(own.furniture.soft).toBe('fabric-beige');
    expect(own.materials?.map((m) => m.id)).toContain('style-pboard-oakLight');
    const back = readOwnStyle(JSON.parse(JSON.stringify(own)));
    expect(back?.name).toBe('Мой');
    expect(readOwnStyle({ id: 'x', name: 'y' })).toBeNull();
  });
});

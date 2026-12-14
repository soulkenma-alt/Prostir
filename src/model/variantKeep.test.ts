// «Новый вариант…» (11.12.2026): что оставить из текущего — мебель и столешницы, инженерия, тёплый пол, отделка.
// Планировка берётся всегда; исходный вариант не меняется; ссылок на то, чего в новом варианте нет, не остаётся.
import { describe, expect, it } from 'vitest';
import { catalogEntry } from './catalog';
import { createProject, getActiveVariant } from './factory';
import { addFurniture, furnitureFromCatalog } from './items';
import { addPolyline, rectangleCorners } from './ops';
import type { Project, Variant } from './types';
import { KEEP_ALL, KEEP_NOTHING, newVariant, type VariantKeep } from './variants';
import { cabinetOf } from './cabinet';
import { plainLook } from './finishOptions';
import { isCustomized, withKitchenSig, withoutPurchases } from './ownership';

const props = { thickness: 100, kind: 'partition' as const, alignment: 'left' as const, height: 2700 };

/** Вариант, где есть всё: мебель, столешница, кухня, не размещённая мебель, точки, трасса, группа, тёплый пол, отделка, варианты отделки. */
function fullProject(linkedHeat = true): { p: Project; v: Variant } {
  let p = createProject();
  let v = addPolyline(
    getActiveVariant(p),
    rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
    true,
    props,
  );
  v = addFurniture(v, [furnitureFromCatalog(catalogEntry('sofa')!, { x: 2000, y: 1500 })]);
  const fid = Object.keys(v.furniture)[0];
  const g = { id: 'g1', name: 'Тёплый пол', breaker: 16, curve: 'C', rcd: true, cable: 2.5 } as unknown as Variant['groups'][string];
  const t = { id: 't1', type: 'thermostat', x: 100, y: 100, height: 900, groupId: 'g1' } as unknown as Variant['points'][string];
  const r = {
    id: 'r1',
    system: 'electric',
    pts: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ],
    attach: [null, null],
    groupId: 'g1',
  } as unknown as Variant['routes'][string];
  const hz = { id: 'h1', at: { x: 2000, y: 1500 }, kind: 'cable', power: 120, cablePower: 18, matWidth: 500, wallGap: 100, objGap: 50, ...(linkedHeat ? { thermostatId: 't1', groupId: 'g1' } : {}) };
  const ct = { id: 'c1', contour: [], cutouts: [] } as unknown as Variant['countertops'][string];
  const floor = { id: 'fl1', target: { kind: 'room' }, layers: [] } as unknown as Variant['finishes']['floors'][string];
  v = {
    ...v,
    countertops: { c1: ct },
    kitchens: { k1: { id: 'k1' } as unknown as NonNullable<Variant['kitchens']>[string] },
    unplaced: { u1: { ...v.furniture[fid], id: 'u1' } },
    points: { t1: t },
    routes: { r1: r },
    groups: { g1: g },
    groupOrder: ['g1'],
    heating: { h1: hz as NonNullable<Variant['heating']>[string] },
    finishes: { floors: { fl1: floor }, walls: {}, ceilings: {} },
    finishOptions: {
      active: 'o1',
      list: [{ id: 'o1', name: 'Отделка 1', finishes: { floors: { fl1: floor }, walls: {}, ceilings: {} }, furniture: { [fid]: {} }, countertops: { c1: { color: '#ffffff' } }, doors: {} }],
    },
  };
  p = { ...p, variants: p.variants.map((x) => (x.id === v.id ? v : x)) };
  return { p, v };
}

const n = (o: object | undefined) => Object.keys(o ?? {}).length;

/** Все 16 сочетаний четырёх галочек. */
const combos: VariantKeep[] = Array.from({ length: 16 }, (_, i) => ({ furniture: !!(i & 1), eng: !!(i & 2), heating: !!(i & 4), finish: !!(i & 8) }));

describe('новый вариант с выбранным содержимым', () => {
  it.each(
    combos.map(
      (k) =>
        [
          Object.entries(k)
            .filter(([, x]) => x)
            .map(([id]) => id)
            .join('+') || 'только планировка',
          k,
        ] as const,
    ),
  )('%s', (_name, keep) => {
    const { p, v } = fullProject(false);
    const before = JSON.stringify(v);
    const nv = newVariant(p, 'Вариант 2', v, keep);
    // исходный вариант не изменился, новый — с другим id
    expect(JSON.stringify(v)).toBe(before);
    expect(nv.id).not.toBe(v.id);
    // планировка — всегда та же
    expect(nv.walls).toBe(v.walls);
    expect(nv.nodes).toBe(v.nodes);
    expect(nv.openings).toBe(v.openings);
    expect(nv.roomLabels).toBe(v.roomLabels);
    // мебель и столешницы (с кухнями и не размещённой мебелью)
    expect(n(nv.furniture)).toBe(keep.furniture ? 1 : 0);
    expect(n(nv.countertops)).toBe(keep.furniture ? 1 : 0);
    expect(n(nv.kitchens)).toBe(keep.furniture ? 1 : 0);
    expect(n(nv.unplaced)).toBe(keep.furniture ? 1 : 0);
    // инженерия
    expect(n(nv.points)).toBe(keep.eng ? 1 : 0);
    expect(n(nv.routes)).toBe(keep.eng ? 1 : 0);
    expect(n(nv.groups)).toBe(keep.eng ? 1 : 0);
    expect(nv.groupOrder).toHaveLength(keep.eng ? 1 : 0);
    // тёплый пол
    expect(n(nv.heating)).toBe(keep.heating ? 1 : 0);
    // отделка и варианты отделки; без мебели — без записей о виде мебели и столешниц
    expect(n(nv.finishes.floors)).toBe(keep.finish ? 1 : 0);
    expect(!!nv.finishOptions).toBe(keep.finish);
    if (nv.finishOptions) {
      expect(n(nv.finishOptions.list[0].furniture)).toBe(keep.furniture ? 1 : 0);
      expect(n(nv.finishOptions.list[0].countertops)).toBe(keep.furniture ? 1 : 0);
      expect(n(nv.finishOptions.list[0].finishes.floors)).toBe(1);
    }
    // ссылок на группы и точки, которых нет, не остаётся
    const orphans = [
      ...Object.values(nv.heating ?? {}).flatMap((z) => [z.groupId && !nv.groups[z.groupId], z.thermostatId && !nv.points[z.thermostatId]]),
      ...Object.values(nv.points).map((q) => q.groupId && !nv.groups[q.groupId]),
    ].filter(Boolean);
    expect(orphans).toHaveLength(0);
  });

  it('прежние команды: «Новый пустой» — только планировка, «Копия текущего» — всё', () => {
    const { p, v } = fullProject();
    const empty = newVariant(p, 'Вариант 2');
    const copy = newVariant(p, 'Копия', v);
    expect(JSON.stringify({ ...empty, id: 0 })).toBe(JSON.stringify({ ...newVariant(p, 'Вариант 2', v, KEEP_NOTHING), id: 0 }));
    expect(JSON.stringify({ ...copy, id: 0 })).toBe(JSON.stringify({ ...newVariant(p, 'Копия', v, KEEP_ALL), id: 0 }));
    expect(n(copy.heating)).toBe(1);
    expect(n(empty.furniture) + n(empty.points) + n(empty.heating) + n(empty.finishes.floors)).toBe(0);
  });

  // решение 11.12.2026: тёплый пол без инженерии — зоны переносятся без связей (назначить заново)
  it('тёплый пол без инженерии: зоны есть, связи с терморегулятором и группой сняты; с инженерией — сохранены', () => {
    const { p, v } = fullProject(true);
    const noEng = newVariant(p, 'В2', v, { ...KEEP_NOTHING, heating: true });
    const z = noEng.heating!.h1;
    expect(z).toBeDefined();
    expect(z.thermostatId).toBeUndefined();
    expect(z.groupId).toBeUndefined();
    expect(z.power).toBe(120);
    const withEng = newVariant(p, 'В3', v, { ...KEEP_NOTHING, heating: true, eng: true });
    expect(withEng.heating!.h1.thermostatId).toBe('t1');
    expect(withEng.heating!.h1.groupId).toBe('g1');
    expect(v.heating!.h1.thermostatId).toBe('t1'); // исходный не изменился
  });

  // решение 11.12.2026: мебель без отделки — в стандартном виде (купленная мебель выключена — сбрасывается тоже)
  it('мебель без отделки: цвета и материалы шкафа и столешницы — стандартные, конструкция та же; с отделкой — как было', () => {
    let { p, v } = fullProject(false);
    const entry = catalogEntry('wardrobe') ?? catalogEntry('kitchen-base')!;
    const plain = furnitureFromCatalog(entry, { x: 1000, y: 500 });
    const c = cabinetOf(plain)!;
    const painted = {
      ...plain,
      cabinet: {
        ...c,
        bodyColor: '#123456',
        facadeColor: '#654321',
        handle: { ...c.handle, color: '#ff0000' },
        sections: c.sections.map((s, i) => (i === 0 ? { ...s, facades: { 'door:0': { color: '#00ff00', style: 'glass' as const } } } : s)),
      },
    };
    const bought = { ...painted, id: 'bought1', bought: true };
    v = addFurniture(v, [painted]);
    v = { ...v, furniture: { ...v.furniture, bought1: bought }, countertops: { c1: { ...v.countertops.c1, material: 'std-stone', color: '#000000' } } };
    p = { ...p, variants: p.variants.map((x) => (x.id === v.id ? v : x)) };
    const pid = Object.keys(v.furniture).find((id) => v.furniture[id].cabinet?.bodyColor === '#123456' && id !== 'bought1')!;

    const nv = newVariant(p, 'В2', v, { ...KEEP_NOTHING, furniture: true });
    const f = nv.furniture[pid];
    const d = cabinetOf(plain)!;
    expect(f.cabinet!.bodyColor).toBe(d.bodyColor);
    expect(f.cabinet!.facadeColor).toBe(d.facadeColor);
    expect(f.cabinet!.handle.color).toBe(d.handle.color);
    // свой цвет фасада снят, вид фасада (стекло) — это конструкция, остался
    expect(f.cabinet!.sections[0].facades?.['door:0']).toEqual({ style: 'glass' });
    expect(f.cabinet!.sections.length).toBe(painted.cabinet.sections.length);
    expect([f.width, f.depth, f.height]).toEqual([painted.width, painted.depth, painted.height]);
    expect(nv.countertops.c1.material).toBeUndefined();
    expect(nv.countertops.c1.color).toBeUndefined();
    // купленная мебель выключена — отметка ни на что не влияет, вид сбрасывается тоже
    expect(nv.furniture.bought1.cabinet!.bodyColor).toBe(d.bodyColor);
    // с отделкой — всё как было; исходный не изменился
    const withFinish = newVariant(p, 'В3', v, { ...KEEP_NOTHING, furniture: true, finish: true });
    expect(withFinish.furniture[pid].cabinet!.bodyColor).toBe('#123456');
    expect(withFinish.countertops.c1.color).toBe('#000000');
    expect(v.furniture[pid].cabinet!.bodyColor).toBe('#123456');
  });

  it('стандартный вид не помечает модуль кухни «изменён вручную», если он не был изменён', () => {
    const entry = catalogEntry('wardrobe') ?? catalogEntry('kitchen-base')!;
    const f0 = furnitureFromCatalog(entry, { x: 0, y: 0 });
    const c = cabinetOf(f0)!;
    const f = withKitchenSig({ ...f0, cabinet: { ...c, facadeColor: '#abcdef' } });
    const out = plainLook(f);
    expect(isCustomized(out)).toBe(false);
    expect(out.cabinet!.facadeColor).toBe(c.facadeColor);
  });

  it('при открытии проекта отметки покупки снимаются, не размещённая купленная мебель удаляется', () => {
    const { v } = fullProject(false);
    const entry = catalogEntry('kitchen-base')!;
    const item = { ...furnitureFromCatalog(entry, { x: 1000, y: 500 }), id: 'b1', bought: true, assembly: 'installed' as const, intent: 'use' as const };
    const marked: Variant = { ...v, furniture: { ...v.furniture, b1: item }, unplaced: { u1: { ...item, id: 'u1' } } };
    const clean = withoutPurchases(marked);
    expect(clean.unplaced).toBeUndefined();
    expect(clean.furniture.b1).toBeDefined();
    expect([clean.furniture.b1.bought, clean.furniture.b1.assembly, clean.furniture.b1.intent]).toEqual([undefined, undefined, undefined]);
    expect(withoutPurchases(clean)).toBe(clean); // без отметок — тот же объект
  });
});

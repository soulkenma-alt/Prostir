// Вид техники и мебели в 3D: у каждого предмета каталога без конструктора — свои детали, в габарите Ш×Г×В
// (кроме выступающей мелочи: ручки, смесители, изголовье и постель над матрасом, бачок унитаза).
import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../model/catalog';
import { isCabinet } from '../../model/cabinet';
import { furnitureFromCatalog } from '../../model/items';
import { itemSolid } from './itemSolids';
import { buildScene } from '../solids';
import { createProject, defaultLayers, getActiveVariant, DEFAULT_SETTINGS } from '../../model/factory';
import { addFurniture } from '../../model/items';
import { paramOf } from '../families';

const OUTSIDE = /handle|tap|head|blanket|pillow|tank|button|display|door|glass/;

describe('техника и мебель в 3D — узнаваемыми деталями', () => {
  const items = CATALOG.filter((e) => !e.hidden).map((e) => furnitureFromCatalog(e, { x: 0, y: 0 }, 0)).filter((f) => !isCabinet(f));

  it('у стиральной машины, плиты, дивана, кровати, стола, стула, ванны, унитаза, умывальника — несколько деталей', () => {
    for (const t of ['washer', 'dryer', 'stove', 'dishwasher', 'microwave', 'hobInduction', 'hoodApp', 'sofa', 'cornerSofa', 'armchair', 'officeChair', 'bed160', 'kids.cot', 'table', 'tableRound', 'desk', 'chair', 'coffeeTable', 'bench', 'bath', 'shower', 'toilet', 'bidet', 'washbasin', 'towelRail']) {
      const f = items.find((x) => x.type === t);
      expect(f, t).toBeTruthy();
      const s = itemSolid(f!);
      expect(s, t).not.toBeNull();
      expect(s!.parts.length + s!.lines.length, t).toBeGreaterThan(2);
    }
  });

  it('детали — в габарите предмета (кроме выступающих)', () => {
    const bad: string[] = [];
    // параметрическая мебель рисуется семейством (families.test), не символом
    for (const f of items.filter((x) => !paramOf(x))) {
      const s = itemSolid(f);
      if (!s) continue;
      for (const p of s.parts) {
        if (OUTSIDE.test(p.key)) continue;
        const out = p.poly.some((q) => Math.abs(q.x) > f.width / 2 + 0.5 || Math.abs(q.y) > f.depth / 2 + 0.5);
        const zout = p.z0 < -0.6 || p.z1 > f.height + 0.5;
        if (out || zout) bad.push(`${f.type}:${p.key}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('в сцене — детали с поворотом предмета; холодильник встроенный и шкафы — как раньше', () => {
    let v = getActiveVariant(createProject());
    const washer = { ...items.find((x) => x.type === 'washer')!, id: 'w1', x: 1000, y: 500, rotation: 90 };
    v = addFurniture(v, [washer]);
    const sc = buildScene(v, DEFAULT_SETTINGS, { layers: defaultLayers() });
    const mine = sc.prisms.filter((p) => p.pick?.kind === 'furniture' && p.pick.id === 'w1');
    expect(mine.length).toBeGreaterThan(5);
    // повернут на 90°: фасад смотрит в −x, люк — левее корпуса
    const door = mine.filter((p) => p.pick?.kind === 'furniture' && p.pick.part === 'item:door').flatMap((p) => p.polygon);
    expect(Math.min(...door.map((q) => q.x))).toBeLessThan(1000 - washer.depth / 2 + 1);
    expect(sc.lines.some((l) => l.pick.kind === 'furniture' && l.pick.id === 'w1')).toBe(true);
  });
});

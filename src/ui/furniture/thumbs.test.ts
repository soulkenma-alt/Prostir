// У каждого видимого предмета каталога — своя миниатюра (не заглушка) и детали в 3D (не одна коробка).
import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../model/catalog';
import { furnitureFromCatalog, addFurniture } from '../../model/items';
import { cabinetOf } from '../../model/cabinet';
import { createProject, defaultLayers, DEFAULT_SETTINGS, getActiveVariant } from '../../model/factory';
import { buildScene } from '../../geometry/solids';
import { isoShapes, thumbParts } from './ParamThumb';
import { applianceKind } from './ApplianceThumb';

const visible = CATALOG.filter((e) => !e.hidden).map((e, i) => furnitureFromCatalog(e, { x: (i % 12) * 3000, y: Math.floor(i / 12) * 3000 }));
// простые по устройству (ковёр, картина, добор — одна панель) — 1–2 детали; комплект в 3D не бывает (ставится своими предметами)
const SIMPLE = new Set([
  'rug',
  // гардеробные комплектом — на план ставятся сторонами (expandKit), сам призрак — габарит
  'walkIn.L',
  'walkIn.Lrod',
  'walkIn.U',
  'walkIn.parallel',
  'picture',
  'mirror',
  'mirror.lit',
  'mirror.overSink',
  'shower',
  'table.wallFold',
  'balcony.table',
  'hobInduction',
  'hobElectric',
  'oven',
  'microwaveBuiltIn',
  'plumbing.sink',
  'hall.set',
  'kitchen-filler',
  'kitchen-filler-upper',
  'base.dishwasher',
  'filler.panel',
  'filler.plinth',
  'shelf.wall',
  'screen.bath',
  'screen.shower',
  'screen.curtain',
  'toilet.urinal',
]); // модуль под посудомойку 600 — только фасад (машина — отдельный предмет)

describe('миниатюры и 3D всей мебели каталога', () => {
  it('миниатюра — из деталей предмета (не прямоугольник-заглушка)', () => {
    const bad: string[] = [];
    for (const f of visible) {
      if (cabinetOf(f) || applianceKind(f)) continue;
      const parts = thumbParts(f);
      const sh = isoShapes(parts);
      if (!sh || parts.length < (SIMPLE.has(f.type) ? 1 : 3)) bad.push(f.type);
    }
    expect(bad).toEqual([]);
  });

  it('в 3D — несколько деталей', () => {
    const v = addFurniture(getActiveVariant(createProject()), visible);
    const sc = buildScene(v, DEFAULT_SETTINGS, { layers: defaultLayers() });
    const cnt = new Map<string, number>();
    for (const p of sc.prisms) if (p.pick?.kind === 'furniture') cnt.set(p.pick.id, (cnt.get(p.pick.id) ?? 0) + 1);
    const bad = visible.filter((f) => (cnt.get(f.id) ?? 0) < (SIMPLE.has(f.type) ? 1 : 3)).map((f) => `${f.type}:${cnt.get(f.id) ?? 0}`);
    expect(bad).toEqual([]);
  });
});

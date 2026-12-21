// Г-образный угловой: дверь-книжка — одна дверь из двух створок, соединённых петлёй в углу (23.11.2026).
import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { cabinetOf, type CabinetSpec } from '../../model/cabinet';
import { furnitureFromCatalog } from '../../model/items';
import { cabinetParts } from './cabinetParts';
import { openingZones } from './cabinetZones';
import { checkPlan } from './clearance';
import { getDerived } from '../derived';
import { createProject, getActiveVariant } from '../../model/factory';

const f = furnitureFromCatalog(catalogEntry('kitchen-corner')!, { x: 0, y: 0 });
const c = cabinetOf(f)!;
const doors = (cab: CabinetSpec, angle: number) => cabinetParts(f, cab, { doorAngle: angle, drawers: 0, hideFronts: false }).filter((p) => p.role === 'door');
const box = (p: { x: number; y: number }[]) => ({ dx: Math.max(...p.map((q) => q.x)) - Math.min(...p.map((q) => q.x)), dy: Math.max(...p.map((q) => q.y)) - Math.min(...p.map((q) => q.y)) });

describe('дверь-книжка Г-образного углового', () => {
  it('по умолчанию книжка: две створки, ручка только на свободной, у свободной — ось в углу', () => {
    const d = doors(c, 0);
    expect(d).toHaveLength(2);
    expect(d.every((p) => p.name.startsWith('Дверь-книжка'))).toBe(true);
    const free = d.find((p) => p.pivot)!;
    expect(free.name).toContain('с ручкой');
    const handles = cabinetParts(f, c).filter((p) => p.role === 'handle');
    expect(handles).toHaveLength(1);
    expect(handles[0].key.startsWith(free.key)).toBe(true);
  });

  it('открыта на 90°: свободная створка сложена на первую, обе стоят поперёк плеча у торца', () => {
    const d = doors(c, 90);
    const [a, b] = d.map((p) => box(p.poly));
    // обе створки параллельны (тонкие по одной оси и длинные по другой — одной и той же)
    const thinX = (q: { dx: number; dy: number }) => q.dx < 60 && q.dy > 200;
    const thinY = (q: { dx: number; dy: number }) => q.dy < 60 && q.dx > 200;
    expect((thinX(a) && thinX(b)) || (thinY(a) && thinY(b))).toBe(true);
  });

  it('зоны: створка на петлях — сектор у торца, свободная — четверть круга у угла; петли на боковом — зеркально', () => {
    const z = openingZones(f, c);
    expect(z.filter((x) => x.kind === 'door')).toHaveLength(2);
    const zb = openingZones(f, { ...c, corner: { ...c.corner!, foldHinge: 'B' } });
    expect(zb).toHaveLength(2);
    expect(JSON.stringify(zb)).not.toBe(JSON.stringify(z));
  });

  it('«две отдельные двери» — как раньше: у каждой своя ручка и петли', () => {
    const sep = { ...c, corner: { ...c.corner!, door: 'separate' as const } };
    const d = doors(sep, 0);
    expect(d.every((p) => !p.pivot && !p.name.startsWith('Дверь-книжка'))).toBe(true);
    expect(cabinetParts(f, sep).filter((p) => p.role === 'handle')).toHaveLength(2);
  });

  it('сложенная книжка у торца не «перекрывает проход»: шкаф в 573 мм перед угловым — без красного', () => {
    const v0 = getActiveVariant(createProject());
    for (const side of ['left', 'right'] as const)
      for (const foldHinge of ['A', 'B'] as const) {
        const corner = { ...f, cabinet: { ...c, corner: { ...c.corner!, side, foldHinge } } };
        const other = { ...furnitureFromCatalog(catalogEntry('kitchen-cabinet')!, { x: 0, y: 450 + 573 + 300 }), id: 'other' };
        const v = { ...v0, furniture: { [corner.id]: corner, other } };
        const ws = checkPlan(v, getDerived(v).geom, { comfort: 800, min: 600, head: 1810 });
        expect(ws.filter((w) => w.furnitureIds.includes(corner.id) && w.level === 'critical')).toEqual([]);
      }
  });
});

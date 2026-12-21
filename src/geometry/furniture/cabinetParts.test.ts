import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { cabinetOf, newDrawer, newShelf, section, type CabinetSpec } from '../../model/cabinet';
import { furnitureFromCatalog } from '../../model/items';
import type { FurnitureItem } from '../../model/types';
import { HANDLE_REACH, cabinetParts, CLOSED } from './cabinetParts';

const xs = (poly: { x: number }[]) => [Math.min(...poly.map((p) => p.x)), Math.max(...poly.map((p) => p.x))];
const ys = (poly: { y: number }[]) => [Math.min(...poly.map((p) => p.y)), Math.max(...poly.map((p) => p.y))];

function wardrobe(w = 800): { f: FurnitureItem; c: CabinetSpec } {
  const f = { ...furnitureFromCatalog(catalogEntry('wardrobe')!, { x: 0, y: 0 }), width: w, height: 2200, depth: 600 };
  const c: CabinetSpec = { ...cabinetOf(f)!, sections: [section({ doors: 2, shelves: [newShelf(0), newShelf(0), newShelf(0), newShelf(0)] })] };
  return { f, c };
}

describe('конструктор мебели', () => {
  it('сценарий 3: шкаф 800×2200×600 → ширина 900 — корпус реально меняется', () => {
    const { f, c } = wardrobe(800);
    const p8 = cabinetParts(f, c);
    expect(xs(p8.find((p) => p.key === 'body:right')!.poly)[1]).toBeCloseTo(400);
    const p9 = cabinetParts({ ...f, width: 900 }, c);
    expect(xs(p9.find((p) => p.key === 'body:right')!.poly)[1]).toBeCloseTo(450);
    const shelf = p9.find((p) => p.role === 'shelf')!;
    expect(xs(shelf.poly)[1] - xs(shelf.poly)[0]).toBeCloseTo(900 - 2 * 16);
    // двери тоже стали шире
    const door = p9.find((p) => p.key.endsWith(':door:1'))!;
    expect(xs(door.poly)[1]).toBeCloseTo(450 - 1);
  });

  it('сценарий 4: 4 полки поровну, сдвиг одной — остальные на месте', () => {
    const { f, c } = wardrobe();
    const lv = (cc: CabinetSpec) => cabinetParts(f, cc).filter((p) => p.role === 'shelf').map((p) => Math.round(p.z1));
    const eq = lv(c);
    expect(eq.length).toBe(4);
    const gaps = eq.map((z, i) => z - (i ? eq[i - 1] : 0));
    expect(Math.max(...gaps.slice(1)) - Math.min(...gaps.slice(1))).toBeLessThan(2);
    // фиксируем расстановку (manual) и поднимаем вторую полку на 100
    const sec = c.sections[0];
    const base = eq.map((z) => z - (cabinetParts(f, c).find((p) => p.key === 'body:bottom')!.z1));
    const manual: CabinetSpec = { ...c, sections: [{ ...sec, shelfMode: 'manual', shelves: sec.shelves.map((s, i) => ({ ...s, z: base[i] + (i === 1 ? 100 : 0) })) }] };
    const m = lv(manual);
    expect(m[0]).toBe(eq[0]);
    expect(m[1]).toBe(eq[1] + 100);
    expect(m[2]).toBe(eq[2]);
    expect(m[3]).toBe(eq[3]);
  });

  it('сценарий 5: две дверцы открываются наружу вокруг петель', () => {
    const { f, c } = wardrobe();
    const closed = cabinetParts(f, c);
    const opened = cabinetParts(f, c, { ...CLOSED, doorAngle: 90 });
    const d0 = opened.find((p) => p.key.endsWith(':door:0'))!;
    // левая дверь повернулась: теперь она идёт от фасада вперёд (по y), а не вдоль (по x)
    expect(ys(d0.poly)[1] - ys(d0.poly)[0]).toBeGreaterThan(300);
    expect(xs(d0.poly)[0]).toBeCloseTo(xs(closed.find((p) => p.key.endsWith(':door:0'))!.poly)[0] - 18, 0);
    // без фасадов видно наполнение: полки есть, дверей нет
    const inside = cabinetParts(f, c, { ...CLOSED, hideFronts: true });
    expect(inside.some((p) => p.role === 'door')).toBe(false);
    expect(inside.filter((p) => p.role === 'shelf').length).toBe(4);
  });

  it('сценарий 6: ручка-скоба с отступами, затем профиль Gola', () => {
    const { f, c } = wardrobe();
    const withBar: CabinetSpec = { ...c, handle: { ...c.handle, kind: 'bar', orientation: 'vertical', place: 'top', offsetEdge: 50, offsetY: 100, length: 160 } };
    const h = cabinetParts(f, withBar).filter((p) => p.role === 'handle');
    expect(h.length).toBe(2);
    const door0 = cabinetParts(f, withBar).find((p) => p.key.endsWith(':door:0'))!;
    // высокая дверь: ручка «сверху» опускается на удобную высоту (13.12.2026)
    expect((h[0].z0 + h[0].z1) / 2).toBeCloseTo(HANDLE_REACH - (f.elevation ?? 0));
    expect(door0.z1).toBeGreaterThan(1300);
    expect((xs(h[0].poly)[0] + xs(h[0].poly)[1]) / 2).toBeCloseTo(xs(door0.poly)[1] - 50);
    const gola: CabinetSpec = { ...withBar, handle: { ...withBar.handle, kind: 'gola' } };
    const g = cabinetParts(f, gola);
    expect(g.some((p) => p.role === 'handle')).toBe(false);
    expect(g.some((p) => p.role === 'gola')).toBe(true);
    expect(g.find((p) => p.key.endsWith(':door:0'))!.z1).toBeCloseTo(door0.z1 - 30);
  });

  it('сценарий 7: три ящика разной высоты, выдвижение', () => {
    const f = { ...furnitureFromCatalog(catalogEntry('chest')!, { x: 0, y: 0 }) };
    const c: CabinetSpec = { ...cabinetOf(f)!, sections: [section({ front: 'drawers', drawerMode: 'manual', drawers: [newDrawer(150), newDrawer(250), newDrawer(300)] })] };
    const fr = cabinetParts(f, c).filter((p) => p.role === 'drawerFront');
    expect(fr.map((p) => Math.round(p.z1 - p.z0))).toEqual([150, 250, 300]);
    expect(fr[1].z0).toBeCloseTo(fr[0].z1 + c.gap);
    const out = cabinetParts(f, c, { ...CLOSED, drawers: 1 }).filter((p) => p.role === 'drawerFront');
    expect(ys(out[0].poly)[0]).toBeGreaterThan(ys(fr[0].poly)[0] + 200);
  });

  it('у старых файлов конструкция появляется по умолчанию', () => {
    const k = furnitureFromCatalog(catalogEntry('kitchen-cabinet')!, { x: 0, y: 0 });
    const c = cabinetOf(k)!;
    expect(c.base.kind).toBe('legs');
    expect(cabinetParts(k, c).some((p) => p.role === 'door')).toBe(true);
    expect(cabinetOf(furnitureFromCatalog(catalogEntry('sofa')!, { x: 0, y: 0 }))).toBeNull();
  });
});

describe('конструкция по умолчанию', () => {
  it('стабильна: одинаковые id при каждом чтении (команды находят секции и полки)', () => {
    const f = furnitureFromCatalog(catalogEntry('wardrobe')!, { x: 0, y: 0 });
    const a = cabinetOf(f)!;
    const b = cabinetOf(f)!;
    expect(a.sections.map((s) => s.id)).toEqual(b.sections.map((s) => s.id));
    expect(a.sections[1].shelves.map((s) => s.id)).toEqual(b.sections[1].shelves.map((s) => s.id));
    // новые секции/полки при правке получают уникальные id
    expect(section().id).not.toBe(section().id);
  });
});

describe('доработки конструктора', () => {
  const area = (poly: { x: number; y: number }[]) => Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;

  it('Г-образный угловой: дно — Г, две двери на внутренних гранях, зеркально для стены справа', () => {
    const f = furnitureFromCatalog(catalogEntry('kitchen-corner')!, { x: 0, y: 0 });
    const c = cabinetOf(f)!;
    expect(c.corner?.kind).toBe('L');
    const p = cabinetParts(f, c);
    const bottom = p.find((x) => x.key === 'body:bottom')!;
    expect(bottom.poly.length).toBe(6);
    expect(area(bottom.poly)).toBeLessThan(900 * 900 * 0.95);
    const doors = p.filter((x) => x.role === 'door');
    expect(doors.length).toBe(2);
    expect(p.filter((x) => x.role === 'shelf')[0].poly.length).toBe(6);
    const right = cabinetParts(f, { ...c, corner: { ...c.corner!, side: 'right' } });
    expect(xs(right.find((x) => x.key === 'body:right')!.poly)[0]).toBeCloseTo(-450);
    // двери открываются
    const opened = cabinetParts(f, c, { ...CLOSED, doorAngle: 90 });
    expect(opened.filter((x) => x.role === 'door').map((d) => xs(d.poly))).not.toEqual(doors.map((d) => xs(d.poly)));
  });

  it('слепой угол: глухая панель без ручки и дверь', () => {
    const f = furnitureFromCatalog(catalogEntry('kitchen-corner-blind')!, { x: 0, y: 0 });
    const p = cabinetParts(f, cabinetOf(f)!);
    expect(p.some((x) => x.key.endsWith(':blind'))).toBe(true);
    expect(p.filter((x) => x.role === 'door').length).toBe(1);
    expect(p.filter((x) => x.role === 'handle').length).toBe(1);
  });

  it('внутренние ящики за дверью: щиток в цвет корпуса, дверь на всю высоту', () => {
    const { f, c } = wardrobe();
    const sec = { ...c.sections[0], drawersInside: true, drawerMode: 'manual' as const, drawers: [newDrawer(200), newDrawer(200)] };
    const cc: CabinetSpec = { ...c, sections: [sec] };
    const p = cabinetParts(f, cc);
    const fronts = p.filter((x) => x.role === 'drawerFront');
    expect(fronts.length).toBe(2);
    expect(fronts.every((x) => x.color === cc.bodyColor)).toBe(true);
    const door = p.find((x) => x.key.endsWith(':door:0'))!;
    const closedDoor = cabinetParts(f, c).find((x) => x.key.endsWith(':door:0'))!;
    expect(door.z0).toBeCloseTo(closedDoor.z0);
    // ящик за дверью — глубже фасада
    expect(ys(fronts[0].poly)[1]).toBeLessThan(ys(door.poly)[0]);
  });

  it('своя ручка у секции', () => {
    const { f, c } = wardrobe();
    const cc: CabinetSpec = { ...c, handle: { ...c.handle, kind: 'bar' }, sections: [{ ...c.sections[0], doors: 1 }, section({ handle: { kind: 'knob' } })] };
    const h = cabinetParts(f, cc).filter((x) => x.role === 'handle');
    expect(h.map((x) => x.name)).toEqual(['Ручка', 'Ручка-кнопка']);
  });
});

describe('фасады, материалы, формы', () => {
  it('ряды дверей, ширина левой двери, комби и свой материал фасада', () => {
    const { f, c } = wardrobe();
    const sec = { ...c.sections[0], doors: 2 as const, doorSplit: 0.3, rows: [450], facades: { 'door:r1:0': { material: 'walnut' }, 'door:0': { style: 'combo' as const } } };
    const p = cabinetParts(f, { ...c, sections: [sec] });
    const doors = p.filter((x) => x.role === 'door' && !x.key.includes(':frame'));
    expect(doors.length).toBe(4); // 2 внизу + 2 в ряду сверху
    const d0 = doors.find((x) => x.key.endsWith(':door:0'))!;
    const d1 = doors.find((x) => x.key.endsWith(':door:1'))!;
    expect(xs(d0.poly)[1] - xs(d0.poly)[0]).toBeLessThan(xs(d1.poly)[1] - xs(d1.poly)[0]);
    const top = doors.find((x) => x.key.endsWith(':door:r1:0'))!;
    expect(top.material).toBe('walnut');
    expect(top.z1 - top.z0).toBeCloseTo(450);
    expect(p.some((x) => x.key.endsWith(':door:0:glass'))).toBe(true);
  });

  it('материал корпуса уходит в детали корпуса', () => {
    const { f, c } = wardrobe();
    const p = cabinetParts(f, { ...c, bodyMaterial: 'oak-light' });
    expect(p.find((x) => x.key === 'body:left')!.material).toBe('oak-light');
    expect(p.find((x) => x.role === 'shelf')!.material).toBe('oak-light');
  });

  it('трапеция, скошенный угол, радиусный торец: контур, зеркало, дверь на скосе', () => {
    for (const type of ['kitchen-end-trapezoid', 'kitchen-upper-diagonal', 'kitchen-tall-corner', 'kitchen-end-radius']) {
      const f = furnitureFromCatalog(catalogEntry(type)!, { x: 0, y: 0 });
      const c = cabinetOf(f)!;
      expect(c.shape).toBeTruthy();
      const p = cabinetParts(f, c);
      expect(p.find((x) => x.key === 'body:bottom')!.poly.length).toBeGreaterThanOrEqual(4);
      const hasDoor = p.some((x) => x.role === 'door');
      expect(hasDoor).toBe(c.shape!.kind !== 'radius');
      const left = cabinetParts(f, { ...c, shape: { ...c.shape!, side: 'left' } });
      const bx = (pp: typeof p) => xs(pp.find((x) => x.key === 'body:bottom')!.poly);
      expect(bx(left)[0]).toBeCloseTo(-bx(p)[1]);
      if (hasDoor) {
        const opened = cabinetParts(f, c, { ...CLOSED, doorAngle: 90 }).find((x) => x.role === 'door')!;
        expect(JSON.stringify(opened.poly)).not.toBe(JSON.stringify(p.find((x) => x.role === 'door')!.poly));
      }
    }
  });

  it('свой модуль ставится с той же конструкцией', async () => {
    const { myModuleTemplate } = await import('../../commands/myModuleActions');
    const { f, c } = wardrobe();
    const t = myModuleTemplate({ id: 'm', name: 'Мой шкаф', type: f.type, width: 900, depth: 600, height: 2200, elevation: 0, clearance: 500, cabinet: { ...c, facadeMaterial: 'walnut' } });
    const placed = furnitureFromCatalog(t, { x: 0, y: 0 });
    expect(placed.width).toBe(900);
    expect(placed.cabinet?.facadeMaterial).toBe('walnut');
    expect(placed.cabinet).not.toBe(t.cabinet); // копия, не общая ссылка
  }, 30000); // первый импорт команд тянет все инструменты — холодная компиляция дольше 5 с
});

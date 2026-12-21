// ТЗ 04, этап C: независимые плечи Г-образного модуля, миграция corner.leg, фасады и ряды по плечам, диагональный,
// реальный Г-контур для выбора и столкновений, копия с новыми id.
import { describe, expect, it } from 'vitest';
import { cabinetParts, shapeOutline, type CabinetPart } from '../geometry/furniture/cabinetParts';
import { furniturePieces, inFurniture } from '../geometry/furniture/furnitureShape';
import { checkPlan } from '../geometry/furniture/clearance';
import { computeWallGeometry } from '../geometry/walls/joints';
import { migrate } from '../io/migrations';
import { catalogEntry } from './catalog';
import { cabinetOf, cornerDepths, cornerLegSections, migrateCornerLeg, type CabinetSpec } from './cabinet';
import { cloneSection, ensureZones, syncCabinet } from './cabinetStack';
import { planZones } from './cabinetSolver';
import { cornerAnchor, cornerLegPatch } from './cornerLegs';
import { createVariant } from './factory';
import { addFurniture, furnitureFromCatalog } from './items';
import type { FurnitureItem } from './types';

const put = (type: string, x = 1000, y = 1000) => furnitureFromCatalog(catalogEntry(type)!, { x, y });
const geom = (parts: CabinetPart[]) =>
  parts
    .map((p) => `${p.role}|${p.z0.toFixed(1)}|${p.z1.toFixed(1)}|${p.poly.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(';')}`)
    .sort();
const area = (poly: { x: number; y: number }[]) => poly.reduce((s, p, i) => s + p.x * poly[(i + 1) % poly.length].y - poly[(i + 1) % poly.length].x * p.y, 0) / 2;

/** Прежний угловой шкаф: corner.leg, одна секция, свои цвета дверей «door:0» / «door:1». */
function oldCorner(w: number, d: number, leg: number, side: 'left' | 'right' = 'left'): FurnitureItem {
  const f = { ...put('kitchen-corner'), width: w, depth: d };
  const c = cabinetOf(f)!;
  const s0 = { ...c.sections[0], facades: { 'door:0': { color: '#aa0000' }, 'door:1': { color: '#00aa00' } } };
  const cab: CabinetSpec = { ...c, corner: { kind: 'L', side, leg }, sections: [s0] };
  return { ...f, cabinet: cab };
}

describe('миграция corner.leg → независимые глубины (тот же контур)', () => {
  for (const [w, d, leg, side] of [
    [900, 900, 600, 'left'],
    [1000, 700, 650, 'left'], // leg ограничен меньшим плечом — после миграции то же ограничение
    [1200, 900, 560, 'right'],
  ] as const) {
    it(`${w}×${d}, leg ${leg}, стена ${side}: детали до и после совпадают`, () => {
      const f = oldCorner(w, d, leg, side);
      const before = geom(cabinetParts(f, f.cabinet!));
      const m = migrateCornerLeg(f, f.cabinet!);
      expect(m.corner!.depthBack).toBe(m.corner!.depthSide);
      expect(geom(cabinetParts(f, m))).toEqual(before);
      // через файл: версия 6 → текущая
      const raw = { formatVersion: 6, variants: [{ id: 'v', furniture: { [f.id]: f } }] };
      const out = migrate(raw) as { variants: { furniture: Record<string, FurnitureItem> }[] };
      const g = out.variants[0].furniture[f.id];
      expect(g.cabinet!.corner!.leg).toBe(leg); // прежнее поле не теряется
      expect(geom(cabinetParts(g, g.cabinet!))).toEqual(before);
      // повторная миграция ничего не меняет
      expect(migrateCornerLeg(g, g.cabinet!)).toBe(g.cabinet);
    });
  }

  it('разделение фасадов по плечам: вид тот же, цвета дверей у своих плеч, ящики и материалы не теряются', () => {
    const f = oldCorner(900, 900, 600);
    const c = f.cabinet!;
    const split = cornerLegSections(c);
    expect(split.sections.map((s) => s.id)).toEqual([c.sections[0].id, `${c.sections[0].id}-b`]);
    expect(geom(cabinetParts(f, split))).toEqual(geom(cabinetParts(f, c)));
    const doors = cabinetParts(f, split).filter((p) => p.role === 'door');
    expect(doors.map((p) => p.color).sort()).toEqual(['#00aa00', '#aa0000']);
    // и в зонах — тоже без изменения вида
    const z = syncCabinet(f, { ...split, sections: split.sections.map((s) => ensureZones(f, split, s) as never) });
    expect(z.sections.every((s) => s.zones?.length === 1)).toBe(true);
    expect(geom(cabinetParts(f, z)).filter((g) => !g.startsWith('door'))).toEqual(geom(cabinetParts(f, c)).filter((g) => !g.startsWith('door')));
    expect(cabinetParts(f, z).filter((p) => p.role === 'door').map((p) => p.color).sort()).toEqual(['#00aa00', '#aa0000']);
  });
});

describe('независимые плечи', () => {
  it('длина только плеча вдоль стены и глубина только бокового: угол стен на месте, остальное не меняется', () => {
    const f0 = oldCorner(900, 900, 600);
    const c = migrateCornerLeg(f0, f0.cabinet!);
    const f = { ...f0, rotation: 90, cabinet: c };
    const anchor = cornerAnchor(f, c);
    const p = cornerLegPatch(f, c, 'back', 1100);
    const f2 = { ...f, ...p };
    expect(f2.width).toBe(1100);
    expect(f2.depth).toBe(900);
    const a2 = cornerAnchor(f2, c);
    expect(a2.x).toBeCloseTo(anchor.x);
    expect(a2.y).toBeCloseTo(anchor.y);
    const c3 = { ...c, corner: { ...c.corner!, depthSide: 500 } };
    expect(cornerDepths(f2, c3)).toEqual({ back: 600, side: 500 });
    // торец бокового плеча стал уже, торец плеча вдоль стены — как был
    const side = (cc: CabinetSpec) => cabinetParts(f2, cc).find((x) => x.key === 'body:left')!.poly;
    const backEnd = (cc: CabinetSpec) => cabinetParts(f2, cc).find((x) => x.key === 'body:right')!.poly;
    expect(Math.max(...side(c3).map((q) => q.x)) - Math.min(...side(c3).map((q) => q.x))).toBeCloseTo(500 - c.facade);
    expect(backEnd(c3)).toEqual(backEnd(c));
  });

  it('боковое плечо: длина от угла стен (с правой стеной — тоже)', () => {
    const f0 = oldCorner(900, 900, 600, 'right');
    const c = migrateCornerLeg(f0, f0.cabinet!);
    for (const leg of ['back', 'side'] as const) {
      const f2 = { ...f0, cabinet: c, ...cornerLegPatch(f0, c, leg, 1300) };
      const a = cornerAnchor(f2, c);
      const a0 = cornerAnchor(f0, c);
      expect(a.x).toBeCloseTo(a0.x);
      expect(a.y).toBeCloseTo(a0.y);
    }
  });
});

describe('фасады и ряды по плечам', () => {
  const setup = () => {
    const f = oldCorner(900, 900, 600);
    let c = cornerLegSections(migrateCornerLeg(f, f.cabinet!));
    c = { ...c, sections: c.sections.map((s) => ensureZones(f, c, s) as never) };
    const sc = syncCabinet(f, c);
    return { f, c: { ...sc, corner: { ...sc.corner!, door: 'separate' as const } } };
  };

  it('антресоль только в боковом плече: другое плечо не меняется', () => {
    const { f, c } = setup();
    const B = c.sections[1];
    const r = planZones(f, c, { kind: 'insert', sectionId: B.id, at: 1, zone: { kind: 'door', height: 300, opening: 'right' } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const next = syncCabinet(f, r.candidates[0].cabinet);
    expect(next.sections[0]).toEqual(c.sections[0]);
    expect(next.sections[1].zones!.map((z) => z.kind)).toEqual(['door', 'door']);
    const doors = cabinetParts(f, next).filter((p) => p.role === 'door');
    expect(doors.filter((p) => p.sectionId === B.id)).toHaveLength(2);
    expect(doors.filter((p) => p.sectionId === c.sections[0].id)).toHaveLength(1);
    // плечо A — те же детали, что и до вставки
    const legA = (cc: CabinetSpec) => geom(cabinetParts(f, cc).filter((p) => p.sectionId === c.sections[0].id));
    expect(legA(next)).toEqual(legA(c));
  });

  it('две двери с разными параметрами: открывание и цвет одной не меняют другую; петли у угла — дверь открывается от угла', () => {
    const { f, c } = setup();
    const [A, B] = c.sections;
    const za = A.zones![0];
    const next: CabinetSpec = {
      ...c,
      sections: [{ ...A, zones: [{ ...za, opening: 'left' }], facades: { [`door@${za.id}:0`]: { color: '#123456' } } }, B],
    };
    const closed = cabinetParts(f, next).filter((p) => p.role === 'door');
    const dA = closed.find((p) => p.sectionId === A.id)!;
    const dB = closed.find((p) => p.sectionId === B.id)!;
    expect(dA.color).toBe('#123456');
    expect(dB.color).not.toBe('#123456');
    const open = cabinetParts(f, next, { doorAngle: 90, drawers: 0, hideFronts: false }).filter((p) => p.role === 'door');
    const oA = open.find((p) => p.key === dA.key)!;
    // петли у угла: неподвижная вершина — у внутреннего угла (у бокового плеча, а не у торца x = 449)
    const fixedA = dA.poly.find((q) => oA.poly.some((r) => Math.hypot(r.x - q.x, r.y - q.y) < 0.5))!;
    expect(fixedA.x).toBeLessThan(200);
    // плечо B — как было (петли у торца)
    const oB = open.find((p) => p.key === dB.key)!;
    expect(geom([oB])).toEqual(geom(cabinetParts(f, c, { doorAngle: 90, drawers: 0, hideFronts: false }).filter((p) => p.key === dB.key)));
  });

  it('копия углового: новые id секций и зон, ключи фасадов переназначены', () => {
    const { c } = setup();
    let n = 0;
    const copies = c.sections.map((s) => cloneSection(s, () => `new${n++}`).sec);
    const oldIds = new Set(c.sections.flatMap((s) => [s.id, ...(s.zones ?? []).map((z) => z.id)]));
    for (const s of copies) {
      expect(oldIds.has(s.id)).toBe(false);
      for (const z of s.zones ?? []) expect(oldIds.has(z.id)).toBe(false);
    }
  });
});

describe('диагональный: размеры по двум стенам', () => {
  it('контур замкнут, площадь положительная, без самопересечений при разных глубинах плеч', () => {
    const f = { ...put('kitchen-tall-corner'), width: 1000, depth: 800 };
    const c = cabinetOf(f)!;
    for (const [a, b] of [
      [300, 600],
      [600, 300],
      [700, 900],
      [150, 150],
    ]) {
      const cc = { ...c, shape: { ...c.shape!, size: a, size2: b } };
      const { poly } = shapeOutline(f, cc);
      expect(poly.length).toBe(5);
      expect(Math.abs(area(poly))).toBeGreaterThan(1000);
      // выпуклый (все повороты одного знака) — значит без самопересечений
      const turns = poly.map((p, i) => {
        const q = poly[(i + 1) % poly.length];
        const r = poly[(i + 2) % poly.length];
        return Math.sign((q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x));
      });
      expect(new Set(turns.filter((t) => t !== 0)).size).toBe(1);
    }
    // прежний формат (без size2) — тот же контур, что раньше
    const legacy = shapeOutline(f, c).poly;
    const leg = Math.min(Math.max(150, c.shape!.size), f.width - 50, f.depth - 50);
    expect(legacy[2].y).toBeCloseTo(-f.depth / 2 + leg);
  });
});

describe('реальный Г-контур', () => {
  it('выбор и пересечения — по плечам, а не по габариту: предмет во внутреннем углу Г не пересекается', () => {
    const f0 = oldCorner(1200, 1200, 600);
    const f = { ...f0, x: 0, y: 0 };
    expect(furniturePieces(f)).toHaveLength(2);
    // точка в пустом квадрате у внутреннего угла (перед плечами) — не шкаф
    expect(inFurniture(f, { x: 300, y: 300 })).toBe(false);
    expect(inFurniture(f, { x: 300, y: -500 })).toBe(true);
    const stool = { ...put('chair'), x: 300, y: 300, width: 300, depth: 300 };
    const v = addFurniture(createVariant(), [f, stool]);
    expect(checkPlan(v, computeWallGeometry(v), { comfort: 800, min: 600 }).some((w) => w.kind === 'overlap')).toBe(false);
    const bad = { ...stool, x: 300, y: -400 };
    const v2 = addFurniture(createVariant(), [f, bad]);
    expect(checkPlan(v2, computeWallGeometry(v2), { comfort: 800, min: 600 }).some((w) => w.kind === 'overlap')).toBe(true);
  });
});

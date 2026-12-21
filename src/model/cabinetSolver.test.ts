// Этап C: решатель зон. Сценарий из ТЗ: два нижних ящика → удалить один → 400 мм с замком → вставить малый ящик
// между духовкой и ним; нехватка места; замки; техника в нише.
import { describe, expect, it } from 'vitest';
import { cabinetOf, type CabinetSpec } from './cabinet';
import { ensureZones, sectionStack, stackError } from './cabinetStack';
import { growCabinet, planZones, type LayoutCandidate, type LayoutResult } from './cabinetSolver';
import { sectionWidthError } from './cabinet';
import { zonesError } from './cabinetStack';
import { cabinetParts } from '../geometry/furniture/cabinetParts';
import { CATALOG } from './catalog';
import { cabinetNiches } from './niches';
import type { FurnitureItem } from './types';

const item = (type: string, p: Partial<FurnitureItem> = {}): FurnitureItem => {
  const e = CATALOG.find((x) => x.type === type)!;
  return { id: 'f', type, name: e.name, x: 0, y: 0, rotation: 0, width: e.width, depth: e.depth, height: e.height, elevation: e.elevation, tier: e.tier ?? 'lower', clearance: 0, ...p } as FurnitureItem;
};

/** Пенал под духовку: 2 ящика по 250 снизу, ниша духовки 600, ниша СВЧ 380, дверь сверху — в зонах. */
function tall() {
  const f = item('kitchenTallOven');
  const c0 = cabinetOf(f)!;
  const s = ensureZones(f, c0, c0.sections[0]);
  if ('error' in s) throw new Error(s.error);
  const c: CabinetSpec = { ...c0, sections: [s] };
  return { f, c, sid: s.id };
}
const zonesOf = (c: CabinetSpec) => c.sections[0].zones!;
const boxes = (f: FurnitureItem, c: CabinetSpec) => sectionStack(f, c, c.sections[0])!.boxes.map((b) => ({ id: b.zone.id, kind: b.zone.kind, z0: Math.round(b.z0), h: Math.round(b.z1 - b.z0), lock: !!b.zone.lock }));
const pick = (r: LayoutResult, id: string): LayoutCandidate => {
  if (!r.ok) throw new Error(r.reason);
  const cd = r.candidates.find((x) => x.id === id || x.id.startsWith(id));
  if (!cd) throw new Error(`нет варианта ${id}: ${r.candidates.map((x) => x.id).join(', ')}`);
  return cd;
};

describe('«Умная кухня», сценарий Г: пенал с духовкой, СВЧ и двумя ящиками', () => {
  it('меняется один ящик — второй ящик, духовка и СВЧ не трогаются (или варианты до применения)', () => {
    const { f, c, sid } = tall();
    const [d1, d2] = zonesOf(c);
    const niches0 = cabinetNiches(f, c).map((n) => n.z0);
    const r = planZones(f, c, { kind: 'resize', sectionId: sid, zoneId: d1.id, height: 200 });
    if (!r.ok) throw new Error(r.reason);
    // либо применяется сразу без сдвигов, либо варианты — и среди них есть «остальное на месте»
    const still = r.candidates.find((cd) => {
      const zs = zonesOf(cd.cabinet);
      return zs.find((z) => z.id === d2.id)?.kind === 'drawer' && cabinetNiches(f, cd.cabinet).every((n, i) => Math.abs(n.z0 - niches0[i]) < 0.5 && zs.find((z) => z.id === d2.id)!.height === d2.height);
    });
    expect(still).toBeTruthy();
    if (!r.direct) expect(r.candidates.length).toBeGreaterThan(1);
    // второй ящик и ниши — те же id и тип; новых дверей не появилось
    expect(zonesOf(still!.cabinet).filter((z) => z.kind === 'door').length).toBe(zonesOf(c).filter((z) => z.kind === 'door').length);
  });
});

describe('сценарий ТЗ C01–C05: ящик 400 с замком и малый ящик под духовкой', () => {
  it('C01: удалить один из двух ящиков — исчезает только он; место не растягивает ящик молча (предпросмотр)', () => {
    const { f, c, sid } = tall();
    const [d1, d2] = zonesOf(c);
    const oven = cabinetNiches(f, c)[0];
    const r = planZones(f, c, { kind: 'remove', sectionId: sid, zoneId: d2.id });
    if (!r.ok) throw new Error(r.reason);
    expect(r.direct).toBe(false); // духовка сдвинулась бы — спросить
    const titles = r.candidates.map((x) => x.id);
    expect(titles).toEqual(expect.arrayContaining(['auto', 'empty', `to:${d1.id}`]));
    const keep = pick(r, 'empty');
    const zs = zonesOf(keep.cabinet);
    expect(zs.find((z) => z.id === d2.id)).toBeUndefined();
    expect(zs[0]).toEqual(d1); // соседний ящик — тот же id и параметры
    expect(keep.changes).toEqual([]); // никто не сдвинулся
    expect(cabinetNiches(f, keep.cabinet)[0].z0).toBe(oven.z0);
    // «авто» — честно показывает, что духовка уедет вниз
    expect(pick(r, 'auto').changes.some((ch) => ch.name.startsWith('Ниша') && (ch.moved ?? 0) < 0)).toBe(true);
  });

  it('C02–C04: 400 мм с замком, затем вставка 100 мм между ящиком и духовкой — за счёт свободной части, 400 и духовка на месте', () => {
    const { f, c, sid } = tall();
    const [d1, d2] = zonesOf(c);
    const oven0 = cabinetNiches(f, c)[0];
    let cab = pick(planZones(f, c, { kind: 'remove', sectionId: sid, zoneId: d2.id }), 'empty').cabinet;
    // фасад 400: место — из свободной части сразу (она пустая, ниши не двигаются)
    const r2 = planZones(f, cab, { kind: 'resize', sectionId: sid, zoneId: d1.id, height: 400 });
    if (!r2.ok) throw new Error(r2.reason);
    expect(r2.direct).toBe(true);
    cab = r2.candidates[0].cabinet;
    cab = pick(planZones(f, cab, { kind: 'lock', sectionId: sid, zoneId: d1.id, lock: true }), 'lock').cabinet;
    expect(boxes(f, cab)[0]).toMatchObject({ id: d1.id, h: 400, lock: true });
    // вставка над нижним ящиком (между ним и духовкой)
    const r3 = planZones(f, cab, { kind: 'insert', sectionId: sid, at: 1, zone: { kind: 'drawer', height: 100 } });
    if (!r3.ok) throw new Error(r3.reason);
    expect(r3.direct).toBe(true);
    cab = r3.candidates[0].cabinet;
    const b = boxes(f, cab);
    expect(b.map((x) => x.kind)).toEqual(['drawer', 'drawer', 'niche', 'niche', 'door']);
    expect(b[0]).toMatchObject({ id: d1.id, z0: 0, h: 400, lock: true });
    expect(b[1]).toMatchObject({ z0: 402, h: 100 });
    expect(cabinetNiches(f, cab)[0].z0).toBe(oven0.z0); // духовка на месте
    expect(stackError(sectionStack(f, cab, cab.sections[0])!)).toBeNull();
    // зеркало для остального кода: ящики секции
    expect(cab.sections[0].drawers.map((d) => d.height)).toEqual([400, 100]);
  });

  it('ТЗ v2 §9: размеры закреплены — удаление ящика сразу освобождает место, второй ящик 250 и духовка на месте', () => {
    const { f, c, sid } = tall();
    const [d1, d2] = zonesOf(c);
    const oven0 = cabinetNiches(f, c)[0];
    const cab = pick(planZones(f, c, { kind: 'lock', sectionId: sid, zoneId: d1.id, lock: true }), 'lock').cabinet;
    const r = planZones(f, cab, { kind: 'remove', sectionId: sid, zoneId: d2.id });
    if (!r.ok) throw new Error(r.reason);
    expect(r.direct).toBe(true);
    const zs = zonesOf(r.candidates[0].cabinet);
    expect(zs.find((z) => z.id === d2.id)).toBeUndefined();
    expect(zs.find((z) => z.id === d1.id)).toMatchObject({ kind: 'drawer', height: d1.height, lock: true }); // не стал дверцей
    expect(cabinetNiches(f, r.candidates[0].cabinet)[0].z0).toBe(oven0.z0);
    // свободное место — явная пустая зона, туда снова можно вставить ящик
    const r2 = planZones(f, r.candidates[0].cabinet, { kind: 'insert', sectionId: sid, at: 1, zone: { kind: 'drawer', height: 100 } });
    expect(r2.ok).toBe(true);
  });

  it('C05: места не хватает — варианты (за счёт «авто» с предупреждением о сдвиге, увеличить шкаф); замок держится', () => {
    const { f, c, sid } = tall();
    const [d1, d2] = zonesOf(c);
    let cab = pick(planZones(f, c, { kind: 'remove', sectionId: sid, zoneId: d2.id }), 'empty').cabinet;
    cab = (planZones(f, cab, { kind: 'resize', sectionId: sid, zoneId: d1.id, height: 400 }) as { candidates: LayoutCandidate[] }).candidates[0].cabinet;
    cab = pick(planZones(f, cab, { kind: 'lock', sectionId: sid, zoneId: d1.id, lock: true }), 'lock').cabinet;
    const r = planZones(f, cab, { kind: 'insert', sectionId: sid, at: 1, zone: { kind: 'drawer', height: 150 } });
    if (!r.ok) throw new Error(r.reason);
    expect(r.direct).toBe(false);
    for (const cd of r.candidates) expect(boxes(f, cd.cabinet).find((x) => x.id === d1.id)).toMatchObject({ h: 400, lock: true });
    expect(r.candidates.map((x) => x.id)).toContain('grow');
    // верхняя дверь тоже закреплена — остаётся только увеличить шкаф, нехватка в мм
    const top = zonesOf(cab)[zonesOf(cab).length - 1];
    const cab2 = pick(planZones(f, cab, { kind: 'lock', sectionId: sid, zoneId: top.id, lock: true }), 'lock').cabinet;
    const r2 = planZones(f, cab2, { kind: 'insert', sectionId: sid, at: 1, zone: { kind: 'drawer', height: 150 } });
    if (!r2.ok) throw new Error(r2.reason);
    expect(r2.candidates.map((x) => x.id)).toEqual(['grow']);
    expect(r2.shortage).toBe(152 - 102);
    expect(r2.candidates[0].heightDelta).toBe(r2.shortage);
  });

  it('C15: заданные высоты превышают секцию — не искажаются, нехватка указана', () => {
    const { f, c, sid } = tall();
    let cab = c;
    for (const z of zonesOf(c)) cab = pick(planZones(f, cab, { kind: 'lock', sectionId: sid, zoneId: z.id, lock: true }), 'lock').cabinet;
    const d1 = zonesOf(cab)[0];
    const r = planZones(f, cab, { kind: 'resize', sectionId: sid, zoneId: d1.id, height: 330 });
    if (!r.ok) throw new Error(r.reason);
    expect(r.shortage).toBe(80);
    expect(r.candidates.map((x) => x.id)).toEqual(['grow']);
    // проект не меняется до выбора: исходный шкаф тот же
    expect(boxes(f, cab)[0].h).toBe(250);
  });

  it('минимальная высота и последняя зона — отказ с объяснением', () => {
    const { f, c, sid } = tall();
    const r = planZones(f, c, { kind: 'insert', sectionId: sid, at: 1, zone: { kind: 'drawer', height: 30 } });
    expect(r.ok).toBe(false);
    const one: CabinetSpec = { ...c, sections: [{ ...c.sections[0], zones: [{ id: 'z', kind: 'door', height: null }] }] };
    expect(planZones(f, one, { kind: 'remove', sectionId: sid, zoneId: 'z' }).ok).toBe(false);
  });

  it('низкий ящик — замечание «проверьте по фурнитуре»', () => {
    const { f, c, sid } = tall();
    const r = planZones(f, c, { kind: 'insert', sectionId: sid, at: 2, zone: { kind: 'drawer', height: 80 } });
    if (!r.ok) throw new Error(r.reason);
    expect(r.candidates[0].warnings.some((w) => w.includes('фурнитуре'))).toBe(true);
  });
});

describe('C08/C07: смена типа и правка одной зоны', () => {
  it('тип одной зоны меняется, остальные — нет; своё оформление переезжает', () => {
    const f = item('kitchen-drawers');
    const c0 = cabinetOf(f)!;
    const s = ensureZones(f, c0, c0.sections[0]);
    if ('error' in s) throw new Error(s.error);
    const mid = s.zones![1];
    const c: CabinetSpec = { ...c0, sections: [{ ...s, facades: { [`drawer:${mid.id}`]: { color: '#ff0000' } } }] };
    const r = planZones(f, c, { kind: 'changeType', sectionId: s.id, zoneId: mid.id, next: 'door' });
    if (!r.ok) throw new Error(r.reason);
    const zs = zonesOf(r.candidates[0].cabinet);
    expect(zs.map((z) => z.kind)).toEqual(['drawer', 'door', 'drawer']);
    expect(zs[0]).toEqual(s.zones![0]);
    expect(zs[2]).toEqual(s.zones![2]);
    expect(r.candidates[0].cabinet.sections[0].facades).toEqual({ [`door@${mid.id}:0`]: { color: '#ff0000' } });
  });
});

describe('C10/C17: ниша с техникой', () => {
  it('сузили нишу — техника «не помещается», удалили — останется без привязки (предупреждение)', () => {
    const { f, c, sid } = tall();
    const ovenZone = zonesOf(c).find((z) => z.kind === 'niche')!;
    const hosted = new Map([[ovenZone.nicheId!, { type: 'oven', width: 595, height: 595, depth: 550, name: 'Духовка' }]]);
    const r = planZones(f, c, { kind: 'resize', sectionId: sid, zoneId: ovenZone.id, height: 500 }, hosted);
    if (!r.ok) throw new Error(r.reason);
    for (const cd of r.candidates) expect(cd.warnings.some((w) => w.includes('не помещается'))).toBe(true);
    const r2 = planZones(f, c, { kind: 'remove', sectionId: sid, zoneId: ovenZone.id }, hosted);
    if (!r2.ok) throw new Error(r2.reason);
    for (const cd of r2.candidates) expect(cd.warnings.some((w) => w.includes('без привязки'))).toBe(true);
    // смена типа ниши с техникой — отказ
    expect(planZones(f, c, { kind: 'changeType', sectionId: sid, zoneId: ovenZone.id, next: 'drawer' }, hosted).ok).toBe(false);
  });
});

describe('«Увеличить шкаф» (grow): все секции и зависимости остаются верными', () => {
  it('пенал: рост на нехватку — закреплённые зоны прежние, новая на месте, конструкция без ошибок', () => {
    const { f, c, sid } = tall();
    let cab = c;
    for (const z of zonesOf(c)) cab = pick(planZones(f, cab, { kind: 'lock', sectionId: sid, zoneId: z.id, lock: true }), 'lock').cabinet;
    const r = planZones(f, cab, { kind: 'insert', sectionId: sid, at: 1, zone: { kind: 'drawer', height: 150 } });
    if (!r.ok) throw new Error(r.reason);
    const g = growCabinet(f, cab, pick(r, 'grow'));
    if ('error' in g) throw new Error(g.error);
    expect(g.height).toBe(f.height + r.shortage!);
    const nf = { ...f, height: g.height };
    expect(zonesError(nf, g.cabinet)).toBeNull();
    const before = boxes(f, cab).filter((b) => b.lock);
    const after = boxes(nf, g.cabinet);
    for (const b of before) expect(after.find((x) => x.id === b.id)?.h).toBe(b.h);
    expect(after.filter((x) => x.kind === 'drawer' && !x.lock).map((x) => x.h)).toContain(150);
  });

  it('тумба под ТВ из трёх секций: рост из-за одной — в остальных ящики и откидные в пределах корпуса', () => {
    const f = item('tvStand');
    const c0 = cabinetOf(f)!;
    const s0 = ensureZones(f, c0, c0.sections[0]);
    if ('error' in s0) throw new Error(s0.error);
    let cab: CabinetSpec = { ...c0, sections: [s0, ...c0.sections.slice(1)] };
    for (const z of s0.zones!) cab = pick(planZones(f, cab, { kind: 'lock', sectionId: s0.id, zoneId: z.id, lock: true }), 'lock').cabinet;
    const r = planZones(f, cab, { kind: 'insert', sectionId: s0.id, at: 0, zone: { kind: 'drawer', height: 120 } });
    if (!r.ok) throw new Error(r.reason);
    const cd = pick(r, 'grow');
    const g = growCabinet(f, cab, cd);
    if ('error' in g) throw new Error(g.error);
    const nf = { ...f, height: g.height };
    expect(g.height).toBeGreaterThan(f.height);
    expect(zonesError(nf, g.cabinet)).toBeNull();
    expect(sectionWidthError(nf, g.cabinet)).toBeNull();
    // каждая секция — фасады в пределах корпуса
    const parts = cabinetParts({ ...nf, id: 'f', type: f.type } as FurnitureItem, g.cabinet);
    for (const p of parts) expect(p.z1).toBeLessThanOrEqual(g.height + 1);
    expect(g.cabinet.sections.map((s) => s.id)).toEqual(cab.sections.map((s) => s.id));
  });
});

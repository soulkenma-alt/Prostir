// Этап B: зоны секции. Перевод старой раскладки без потерь, раскладка, копии с новыми id.
import { describe, expect, it } from 'vitest';
import { cabinetParts, type CabinetPart } from '../geometry/furniture/cabinetParts';
import { cabinetOf, defaultCabinet, isCabinet, type CabinetSpec } from './cabinet';
import { applyPreset, presetsFor } from './cabinetPresets';
import { cloneSection, ensureZones, legacyToZones, stackLayout, syncCabinet } from './cabinetStack';
import { CATALOG } from './catalog';
import { cabinetNiches } from './niches';
import type { FurnitureItem } from './types';

const item = (type: string, p: Partial<FurnitureItem> = {}): FurnitureItem => {
  const e = CATALOG.find((x) => x.type === type)!;
  return { id: 'f', type, name: e.name, x: 0, y: 0, rotation: 0, width: e.width, depth: e.depth, height: e.height, elevation: e.elevation, tier: e.tier ?? 'lower', clearance: 0, ...p } as FurnitureItem;
};

/** Все секции — в зоны (как при первой правке). */
function converted(f: FurnitureItem, c: CabinetSpec): CabinetSpec | null {
  const sections = [];
  for (const s of c.sections) {
    const r = ensureZones(f, c, s);
    if ('error' in r) return null;
    sections.push(r);
  }
  return syncCabinet(f, { ...c, sections });
}

const FRONT = new Set(['door', 'drawerFront', 'flap', 'niche']);
const fronts = (ps: CabinetPart[]) =>
  ps
    .filter((p) => FRONT.has(p.role) && !p.key.includes(':frame') && !p.key.includes(':glass') && !p.key.includes(':handle') && !p.key.includes(':box'))
    .map((p) => ({ role: p.role, x0: Math.min(...p.poly.map((q) => q.x)), z0: p.z0, z1: p.z1, color: p.color }))
    .sort((a, b) => a.role.localeCompare(b.role) || a.z0 - b.z0 || a.x0 - b.x0);

/** Сравнить детали фасадов старой раскладки и зон: те же фасады, ящики и ниши — точно, двери у ниш — до 1 мм с каждой стороны. */
function sameFronts(f: FurnitureItem, c: CabinetSpec) {
  const z = converted(f, c);
  if (!z) return 'не переводится';
  const a = fronts(cabinetParts(f, c));
  const b = fronts(cabinetParts(f, z));
  expect(b.length, `${f.type}: число фасадов`).toBe(a.length);
  a.forEach((p, i) => {
    const q = b[i];
    expect(q.role).toBe(p.role);
    expect(q.color).toBe(p.color);
    const tol = p.role === 'door' ? 1.01 : 0.01;
    expect(Math.abs(q.z0 - p.z0), `${f.type} ${p.role} низ`).toBeLessThanOrEqual(tol);
    expect(Math.abs(q.z1 - p.z1), `${f.type} ${p.role} верх`).toBeLessThanOrEqual(tol);
  });
  // ниши — на тех же местах (техника не сдвигается)
  const n0 = cabinetNiches(f, c);
  const n1 = cabinetNiches(f, z);
  expect(n1.map((g) => [g.niche.id, g.z0, g.z1])).toEqual(n0.map((g) => [g.niche.id, g.z0, g.z1]));
  return 'ok';
}

describe('C12: перевод старой секции в зоны без потерь', () => {
  const cabinets = CATALOG.filter((e) => isCabinet({ type: e.type }));
  it.each(cabinets.map((e) => e.type))('%s — те же фасады и ниши', (type) => {
    const f = item(type);
    const c = cabinetOf(f)!;
    const r = sameFronts(f, c);
    if (c.corner || c.shape) expect(r).toBe('не переводится');
    else expect(r).toBe('ok');
  });
  it.each(cabinets.flatMap((e) => presetsFor(e.type).map((p) => [e.type, p.id] as const)))('пресет %s / %s', (type, pid) => {
    const f0 = item(type);
    const p = presetsFor(type).find((x) => x.id === pid)!;
    const patch = applyPreset(f0, cabinetOf(f0), p);
    const f = { ...f0, ...patch } as FurnitureItem;
    const r = sameFronts(f, f.cabinet!);
    // внутренние ящики за дверью остаются по-старому
    expect(['ok', 'не переводится']).toContain(r);
    if (!f.cabinet!.sections.some((s) => s.drawersInside)) expect(r).toBe('ok');
  });
  it('свои цвета фасадов переезжают на ключи зон', () => {
    const f = item('kitchenUpper', { width: 800 });
    const c0 = defaultCabinet(f);
    const c: CabinetSpec = { ...c0, sections: [{ ...c0.sections[0], rows: [300], facades: { 'door:1': { color: '#ff0000' }, 'door:r1:0': { color: '#00ff00' } } }] };
    expect(sameFronts(f, c)).toBe('ok');
  });
  it('секция с внутренними ящиками не переводится — с объяснением', () => {
    const f = item('kitchen-cabinet');
    const c0 = defaultCabinet(f);
    const c = { ...c0, sections: [{ ...c0.sections[0], drawersInside: true, drawers: [{ id: 'i1', height: 150, fill: 'none' as const }] }] };
    const r = legacyToZones(f, c, c.sections[0]);
    expect(r.ok).toBe(false);
  });
});

describe('раскладка зон', () => {
  it('заданные — как есть, «авто» делят остаток; свободное и нехватка видны', () => {
    const L = stackLayout(
      [
        { id: 'a', kind: 'drawer', height: 400 },
        { id: 'b', kind: 'door', height: null },
      ],
      748,
      2,
    );
    expect(L.boxes.map((b) => [b.z0, b.z1])).toEqual([
      [0, 400],
      [402, 748],
    ]);
    expect(L.free).toBe(0);
    expect(stackLayout([{ id: 'a', kind: 'drawer', height: 400 }], 748, 2).free).toBe(348);
    expect(stackLayout([{ id: 'a', kind: 'drawer', height: 800 }], 748, 2).free).toBe(-52);
  });
});

describe('C11: копия секции — новые id, ссылки перекодированы', () => {
  it('ниши, ящики, зоны и ключи фасадов — новые; оригинал не меняется', () => {
    const f = item('kitchenTallOven');
    const c = cabinetOf(f)!;
    const s = ensureZones(f, c, c.sections[0]);
    if ('error' in s) throw new Error(s.error);
    const withFacade = { ...s, facades: { [`drawer:${s.drawers[0].id}`]: { color: '#123456' } } };
    const before = JSON.stringify(withFacade);
    const { sec: copy, ids } = cloneSection(withFacade);
    expect(JSON.stringify(withFacade)).toBe(before);
    const oldIds = new Set([withFacade.id, ...withFacade.zones!.map((z) => z.id), ...withFacade.drawers.map((d) => d.id), ...(withFacade.niches ?? []).map((n) => n.id)]);
    const newIds = [copy.id, ...copy.zones!.map((z) => z.id), ...copy.drawers.map((d) => d.id), ...(copy.niches ?? []).map((n) => n.id)];
    for (const id of newIds) expect(oldIds.has(id)).toBe(false);
    // ссылки зон на ниши — на новые ниши
    for (const z of copy.zones!) if (z.nicheId) expect(copy.niches!.some((n) => n.id === z.nicheId)).toBe(true);
    expect(Object.keys(copy.facades!)).toEqual([`drawer:${ids.get(s.drawers[0].id)}`]);
  });
});

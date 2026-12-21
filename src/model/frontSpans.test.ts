// Общий фасад на несколько секций (ТЗ v2 §9): фасады секций под ним снимаются, наполнение остаётся,
// дверь/две двери/откидной во всю ширину, открывание, проверки соседства, чистка при удалении секции.
import { describe, expect, it } from 'vitest';
import { cabinetOf, type CabinetSpec } from './cabinet';
import { CATALOG } from './catalog';
import { addSpan, patchSpan, pruneSpans, removeSpan, spanError } from './frontSpans';
import { cabinetParts, CLOSED } from '../geometry/furniture/cabinetParts';
import { cabinetProblems } from '../geometry/furniture/cabinetChecks';
import { openingZones } from '../geometry/furniture/cabinetZones';
import type { FurnitureItem } from './types';

const item = (type: string, p: Partial<FurnitureItem> = {}): FurnitureItem => {
  const e = CATALOG.find((x) => x.type === type)!;
  return {
    id: 'f',
    type,
    name: e.name,
    x: 0,
    y: 0,
    rotation: 0,
    width: e.width,
    depth: e.depth,
    height: e.height,
    elevation: e.elevation,
    tier: e.tier ?? 'lower',
    clearance: 0,
    ...p,
  } as FurnitureItem;
};

/** Шкаф из трёх одинаковых секций с дверями. */
function three(): { f: FurnitureItem; c: CabinetSpec } {
  const f = item('kitchen-cabinet', { width: 1200 });
  const c0 = cabinetOf(f)!;
  const s = { ...c0.sections[0], width: null, front: 'doors' as const, doors: 1 as const, zones: undefined };
  const c: CabinetSpec = { ...c0, sections: [s, { ...s, id: 'b' }, { ...s, id: 'c' }] };
  return { f: { ...f, cabinet: c }, c };
}

const xr = (p: { poly: { x: number }[] }) => [Math.min(...p.poly.map((q) => q.x)), Math.max(...p.poly.map((q) => q.x))];

describe('общий фасад на несколько секций', () => {
  it('одна дверь на две секции заменяет их двери, третья секция — своя', () => {
    const { f, c } = three();
    const ids = c.sections.map((s) => s.id);
    const before = cabinetParts(f, c).filter((p) => p.role === 'door');
    expect(before).toHaveLength(3);
    const cs = addSpan(c, [ids[0], ids[1]], 'door', 'sp');
    const doors = cabinetParts(f, cs).filter((p) => p.role === 'door');
    expect(doors.map((p) => p.key).sort()).toEqual([`sec:${ids[2]}:door:0`, 'span:sp:door:0'].sort());
    const [a0, a1] = xr(before[0]);
    const [, b1] = xr(before[1]);
    const [s0, s1] = xr(doors.find((p) => p.key === 'span:sp:door:0')!);
    expect(s0).toBeCloseTo(a0);
    expect(s1).toBeCloseTo(b1);
    expect(s1 - s0).toBeGreaterThan(a1 - a0 + 300);
    // ручка — одна у общего фасада, у закрытых секций своих нет
    const handles = cabinetParts(f, cs).filter((p) => p.role === 'handle');
    expect(handles.map((h) => h.key).sort()).toEqual([`sec:${ids[2]}:door:0:handle`, 'span:sp:door:0:handle'].sort());
  });

  it('полки и корпус остаются; без фасадов — общего нет', () => {
    const { f, c } = three();
    const ids = c.sections.map((s) => s.id);
    const cs = addSpan(c, ids, 'doors', 'sp');
    const shelves = (x: CabinetSpec) => cabinetParts(f, x).filter((p) => p.role === 'shelf').length;
    expect(shelves(cs)).toBe(shelves(c));
    const hidden = cabinetParts(f, cs, { ...CLOSED, hideFronts: true });
    expect(hidden.some((p) => p.key.startsWith('span:'))).toBe(false);
    expect(hidden.some((p) => p.role === 'door')).toBe(false);
  });

  it('две двери и открывание: петли у краёв, зоны открывания строятся', () => {
    const { f, c } = three();
    const cs = addSpan(
      c,
      c.sections.map((s) => s.id),
      'doors',
      'sp',
    );
    const open = cabinetParts(f, cs, { doorAngle: 90, drawers: 0, hideFronts: false }).filter((p) => p.key === 'span:sp:door:0' || p.key === 'span:sp:door:1');
    expect(open).toHaveLength(2);
    // открытые створки стоят поперёк — вылет вперёд
    for (const d of open) expect(Math.max(...d.poly.map((q) => q.y))).toBeGreaterThan(f.depth / 2 + 300);
    const zones = openingZones(f, cs);
    expect(zones.some((z) => z.key?.includes('span:sp'))).toBe(true);
  });

  it('откидной вверх: при открытии лежит над фасадом', () => {
    const { f, c } = three();
    const ids = c.sections.map((s) => s.id);
    const cs = addSpan(c, [ids[1], ids[2]], 'flap', 'sp');
    const closed = cabinetParts(f, cs).find((p) => p.key === 'span:sp:flap')!;
    expect(closed.opening).toBe('up');
    const opened = cabinetParts(f, cs, { doorAngle: 90, drawers: 0, hideFronts: false }).find((p) => p.key === 'span:sp:flap')!;
    expect(opened.z0).toBeCloseTo(closed.z1);
  });

  it('высота: только фасады в пределах низа и верха', () => {
    const { f, c } = three();
    const ids = c.sections.map((s) => s.id);
    // секции с ящиком сверху и дверью снизу: общий фасад только на уровне дверей
    const withDrawer = { ...c, sections: c.sections.map((s) => ({ ...s, drawersOnTop: true, drawers: [{ id: 'd', height: 150 }] })) } as CabinetSpec;
    const cs = patchSpan(addSpan(withDrawer, [ids[0], ids[1]], 'door', 'sp'), 'sp', { z1: 500 });
    const parts = cabinetParts(f, cs);
    const span = parts.find((p) => p.key === 'span:sp:door:0');
    expect(span).toBeDefined();
    expect(span!.z1).toBeLessThan(700);
    // ящики над ним остались свои
    expect(parts.filter((p) => p.role === 'drawerFront' && (p.sectionId === ids[0] || p.sectionId === ids[1])).length).toBeGreaterThan(0);
  });

  it('проверки: не соседние секции, перекрытие, широкая дверь', () => {
    const { f, c } = three();
    const ids = c.sections.map((s) => s.id);
    expect(spanError(c, { id: 'x', sections: [ids[0], ids[2]], kind: 'door', opening: 'left' })).toMatch(/рядом/);
    expect(spanError(c, { id: 'x', sections: [ids[0]], kind: 'door', opening: 'left' })).toMatch(/две секции/);
    const two = addSpan(addSpan(c, [ids[0], ids[1]], 'door', 'a'), [ids[1], ids[2]], 'door', 'b');
    expect(spanError(two, two.spans![1])).toMatch(/другим общим/);
    const wide = addSpan(c, [ids[0], ids[1]], 'door', 'sp');
    const probs = cabinetProblems({ ...f, cabinet: wide });
    expect(probs.some((p) => p.key.startsWith('cab-span-wide') && p.level === 'note')).toBe(true);
    const bad = cabinetProblems({ ...f, cabinet: { ...c, spans: [{ id: 'x', sections: [ids[0], ids[2]], kind: 'door', opening: 'left' }] } });
    expect(bad.some((p) => p.key.startsWith('cab-span-') && p.level === 'critical')).toBe(true);
  });

  it('удаление секции и общего фасада', () => {
    const { c } = three();
    const ids = c.sections.map((s) => s.id);
    const cs = addSpan(c, [ids[0], ids[1]], 'door', 'sp');
    expect(pruneSpans({ ...cs, sections: cs.sections.filter((s) => s.id !== ids[1]) }).spans).toBeUndefined();
    const withLook = { ...cs, sections: cs.sections.map((s, i) => (i === 0 ? { ...s, facades: { 'span:sp': { color: '#ff0000' } } } : s)) };
    const r = removeSpan(withLook, 'sp');
    expect(r.spans).toBeUndefined();
    expect(r.sections[0].facades?.['span:sp']).toBeUndefined();
  });
});

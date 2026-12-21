// Этап D1 (единое ТЗ D–G): ящики в плечах углового Г, перестановка зон, свои полки плеч, конфликты хода,
// слепой угол, зеркало. Приёмочные D01–D06, D09.
import { describe, expect, it } from 'vitest';
import { cabinetParts, cornerOutline, cornerUnfold, type CabinetPart } from '../geometry/furniture/cabinetParts';
import { cornerConflicts } from '../geometry/kitchen/cornerAccess';
import { cabinetProblems } from '../geometry/furniture/cabinetChecks';
import { catalogEntry } from './catalog';
import { cabinetOf, cornerLegSections, migrateCornerLeg, setCornerShelves, withCornerSide, type CabinetSpec } from './cabinet';
import { ensureZones, syncCabinet } from './cabinetStack';
import { planZones, type ZoneRequest } from './cabinetSolver';
import { furnitureFromCatalog } from './items';
import type { FurnitureItem } from './types';

const put = (type: string) => furnitureFromCatalog(catalogEntry(type)!, { x: 1000, y: 1000 });
const geom = (parts: CabinetPart[]) =>
  parts
    .map((p) => `${p.key}|${p.role}|${p.z0.toFixed(1)}|${p.z1.toFixed(1)}|${p.poly.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(';')}`)
    .sort();

/** Угловой Г 900×900 (глубины плеч 600), плечи разделены, зоны включены. */
function setup(side: 'left' | 'right' = 'left'): { f: FurnitureItem; c: CabinetSpec } {
  const f0 = put('kitchen-corner');
  let c = cornerLegSections(migrateCornerLeg(f0, { ...cabinetOf(f0)!, corner: { kind: 'L', side, leg: 600 } }));
  c = { ...c, sections: c.sections.map((s) => ensureZones(f0, c, s) as never) };
  c = syncCabinet(f0, c);
  // плечи с разными фасадами — две отдельные двери (книжка — только у двух одинарных дверей)
  c = { ...c, corner: { ...c.corner!, door: 'separate' } };
  return { f: { ...f0, cabinet: c }, c };
}

/** Применить единственный/первый вариант решателя. */
function apply(f: FurnitureItem, c: CabinetSpec, req: ZoneRequest, pick = 0): CabinetSpec {
  const r = planZones(f, c, req);
  if (!r.ok) throw new Error(r.reason);
  return syncCabinet(f, r.candidates[pick].cabinet);
}

const legParts = (f: FurnitureItem, c: CabinetSpec, sid: string, open = false) =>
  geom(cabinetParts(f, c, open ? { doorAngle: 0, drawers: 1, hideFronts: false } : undefined).filter((p) => p.sectionId === sid));

describe('D01: ящик только в одном плече', () => {
  it('нижний ящик в плече вдоль стены: боковое плечо не меняется, ящик строится и выдвигается поперёк грани', () => {
    const { f, c } = setup();
    const [A, B] = c.sections;
    const next = apply(f, c, { kind: 'insert', sectionId: A.id, at: 0, zone: { kind: 'drawer', height: 150 } });
    expect(next.sections[1]).toEqual(B);
    expect(legParts(f, next, B.id)).toEqual(legParts(f, c, B.id));
    const zA = next.sections[0].zones!;
    expect(zA.map((z) => z.kind)).toEqual(['drawer', 'door']);
    const parts = cabinetParts(f, next);
    const front = parts.find((p) => p.role === 'drawerFront' && p.key === `sec:${A.id}:drawer:${zA[0].id}`)!;
    expect(front).toBeTruthy();
    expect(front.name).toContain('вдоль стены');
    // выдвижение — по +y (поперёк грани плеча вдоль стены), x не меняется
    const opened = cabinetParts(f, next, { doorAngle: 0, drawers: 1, hideFronts: false }).find((p) => p.key === front.key)!;
    const dy = Math.min(...opened.poly.map((q) => q.y)) - Math.min(...front.poly.map((q) => q.y));
    const dx = Math.min(...opened.poly.map((q) => q.x)) - Math.min(...front.poly.map((q) => q.x));
    expect(dy).toBeGreaterThan(300);
    expect(Math.abs(dx)).toBeLessThan(0.01);
    // короб — внутри плеча, не в угловом квадрате (x правее стыка плеч)
    const xB = -f.width / 2 + 600 - c.facade;
    for (const p of parts.filter((q) => q.role === 'drawerBox')) expect(Math.min(...p.poly.map((q) => q.x))).toBeGreaterThan(xB);
    expect(cornerConflicts(f, next).filter((k) => k.level === 'critical')).toEqual([]);
  });

  it('ящик в боковом плече выдвигается по +x; фасад — за плоскостью соседнего фасада, щель — планка', () => {
    const { f, c } = setup();
    const B = c.sections[1];
    const next = apply(f, c, { kind: 'insert', sectionId: B.id, at: 0, zone: { kind: 'drawer', height: 150 } });
    const z = next.sections[1].zones![0];
    const key = `sec:${B.id}:drawer:${z.id}`;
    const closed = cabinetParts(f, next).find((p) => p.key === key)!;
    const opened = cabinetParts(f, next, { doorAngle: 0, drawers: 1, hideFronts: false }).find((p) => p.key === key)!;
    expect(Math.min(...opened.poly.map((q) => q.x)) - Math.min(...closed.poly.map((q) => q.x))).toBeGreaterThan(300);
    expect(Math.min(...opened.poly.map((q) => q.y))).toBeCloseTo(Math.min(...closed.poly.map((q) => q.y)), 3);
    const yA = -f.depth / 2 + 600 - c.facade;
    expect(Math.min(...closed.poly.map((q) => q.y))).toBeGreaterThan(yA + c.facade);
    expect(cabinetParts(f, next).some((p) => p.key === `sec:${B.id}:filler:${z.id}`)).toBe(true);
    expect(next.sections[0]).toEqual(c.sections[0]);
  });
});

describe('D02: закреплённый ящик 400 и второй над ним', () => {
  it('400 мм закреплён, второй ящик над ним — 400 и замок сохраняются, боковое плечо не тронуто', () => {
    const { f, c } = setup();
    const A = c.sections[0];
    let x = apply(f, c, { kind: 'insert', sectionId: A.id, at: 0, zone: { kind: 'drawer', height: 150 } });
    const did = x.sections[0].zones![0].id;
    x = apply(f, x, { kind: 'resize', sectionId: A.id, zoneId: did, height: 400 });
    x = apply(f, x, { kind: 'lock', sectionId: A.id, zoneId: did, lock: true });
    const before = x.sections[1];
    const r = planZones(f, x, { kind: 'insert', sectionId: A.id, at: 1, zone: { kind: 'drawer', height: 150 } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const cd of r.candidates) {
      const s2 = syncCabinet(f, cd.cabinet);
      const z = s2.sections[0].zones!.find((q) => q.id === did)!;
      expect(z.height).toBe(400);
      expect(z.lock).toBe(true);
      expect(s2.sections[1]).toEqual(before);
    }
  });

  it('короб высокого ящика упирается в Г-полку — отказ с причиной; со своими полками плеч (без полки в этом плече) — можно', () => {
    const { f, c } = setup();
    const A = c.sections[0];
    const r = planZones(f, c, { kind: 'insert', sectionId: A.id, at: 0, zone: { kind: 'drawer', height: 500 } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/полка/);
    let x = setCornerShelves(c, 'legs', () => 'q1');
    x = { ...x, sections: x.sections.map((sec, i) => (i === 0 ? { ...sec, shelves: [] } : sec)) };
    expect(planZones(f, x, { kind: 'insert', sectionId: A.id, at: 0, zone: { kind: 'drawer', height: 500 } }).ok).toBe(true);
  });

  it('нет места — только «увеличить шкаф» (через предпросмотр), закреплённые не трогаются', () => {
    const { f, c } = setup();
    const A = c.sections[0];
    let x = apply(f, c, { kind: 'insert', sectionId: A.id, at: 0, zone: { kind: 'drawer', height: 400 } });
    for (const z of x.sections[0].zones!) x = apply(f, x, { kind: 'lock', sectionId: A.id, zoneId: z.id, lock: true });
    const r = planZones(f, x, { kind: 'insert', sectionId: A.id, at: 1, zone: { kind: 'drawer', height: 150 } });
    if (r.ok) {
      expect(r.candidates.map((cd) => cd.id)).toEqual(['grow']);
      expect(r.direct).toBe(false);
    } else expect(r.reason.length).toBeGreaterThan(10);
  });
});

describe('D03: перестановка зон', () => {
  it('ящик выше: меняется только порядок выбранной пары, id и высоты прежние, другое плечо не тронуто', () => {
    const { f, c } = setup();
    const [A, B] = c.sections;
    let x = apply(f, c, { kind: 'insert', sectionId: A.id, at: 0, zone: { kind: 'drawer', height: 150 } });
    x = apply(f, x, { kind: 'insert', sectionId: A.id, at: 1, zone: { kind: 'drawer', height: 200 } });
    const [d1, d2, door] = x.sections[0].zones!;
    const r = planZones(f, x, { kind: 'move', sectionId: A.id, zoneId: d1.id, dir: 1 });
    expect(r.ok && r.direct).toBe(true);
    x = apply(f, x, { kind: 'move', sectionId: A.id, zoneId: d1.id, dir: 1 });
    const zs = x.sections[0].zones!;
    expect(zs.map((z) => z.id)).toEqual([d2.id, d1.id, door.id]);
    expect(zs.map((z) => z.height)).toEqual([d2.height, d1.height, door.height]);
    expect(x.sections[1]).toEqual(B);
    // нижнюю — ниже нельзя: честный отказ
    expect(planZones(f, x, { kind: 'move', sectionId: A.id, zoneId: d2.id, dir: -1 }).ok).toBe(false);
  });

  it('ящик на высоту ручки двери соседнего плеча — перестановка отклоняется с причиной', () => {
    const { f, c } = setup();
    const A = c.sections[0];
    const x = apply(f, c, { kind: 'insert', sectionId: A.id, at: 0, zone: { kind: 'drawer', height: 150 } });
    const r = planZones(f, x, { kind: 'move', sectionId: A.id, zoneId: x.sections[0].zones![0].id, dir: 1 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/ручку/);
  });

  it('у обычного шкафа перестановка с закреплённой соседней зоной — через предпросмотр', () => {
    const f = put('kitchen-drawers');
    const c0 = cabinetOf(f)!;
    const sec = ensureZones(f, c0, c0.sections[0]) as never as CabinetSpec['sections'][number];
    let c: CabinetSpec = syncCabinet(f, { ...c0, sections: [sec] });
    const [z0, z1] = c.sections[0].zones!;
    c = apply(f, c, { kind: 'lock', sectionId: sec.id, zoneId: z1.id, lock: true });
    const r = planZones(f, c, { kind: 'move', sectionId: sec.id, zoneId: z0.id, dir: 1 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.direct).toBe(false);
  });
});

describe('D04: ящики двух плеч', () => {
  it('на одной высоте без планки — упирается в ручку соседнего: не ставится; с планкой 100 — ставится, «оба сразу» — замечание', () => {
    const { f, c } = setup();
    const [A, B] = c.sections;
    let x = apply(f, c, { kind: 'insert', sectionId: A.id, at: 0, zone: { kind: 'drawer', height: 150 } });
    const r = planZones(f, x, { kind: 'insert', sectionId: B.id, at: 0, zone: { kind: 'drawer', height: 150 } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/упирается/);
    x = { ...x, corner: { ...x.corner!, filler: 100 } };
    x = apply(f, x, { kind: 'insert', sectionId: B.id, at: 0, zone: { kind: 'drawer', height: 150 } });
    const k = cornerConflicts(f, x);
    expect(k.filter((q) => q.level === 'critical')).toEqual([]);
    expect(k.some((q) => q.kind === 'both-open')).toBe(true);
    const probs = cabinetProblems({ ...f, cabinet: x });
    expect(probs.some((p) => /одновременно/.test(p.message))).toBe(true);
  });

  it('планка у угла: неподвижные панели у угла, фасады плеч начинаются дальше', () => {
    const { f, c } = setup();
    const x: CabinetSpec = { ...c, corner: { ...c.corner!, filler: 80 } };
    expect(cabinetParts(f, x).filter((p) => p.name === 'Планка у угла')).toHaveLength(2);
    const doorA = (cc: CabinetSpec) => cabinetParts(f, cc).find((p) => p.role === 'door' && p.sectionId === c.sections[0].id)!;
    expect(Math.min(...doorA(x).poly.map((q) => q.x)) - Math.min(...doorA(c).poly.map((q) => q.x))).toBeCloseTo(80, 3);
  });
});

describe('D05: слепой угол', () => {
  it('в глухую часть ящик/дверь не вставляются — понятное сообщение; в открытой секции — можно', () => {
    const f = put('kitchen-corner-blind');
    const c = cabinetOf(f)!;
    const blind = c.sections[0];
    const r = planZones(f, c, { kind: 'insert', sectionId: blind.id, at: 0, zone: { kind: 'drawer', height: 150 } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/слепая часть/);
    const s = ensureZones(f, c, blind);
    if (!('error' in s)) {
      const r2 = planZones(f, c, { kind: 'changeType', sectionId: blind.id, zoneId: s.zones![0].id, next: 'door' });
      expect(r2.ok).toBe(false);
    }
    const open = c.sections[1];
    expect(planZones(f, c, { kind: 'insert', sectionId: open.id, at: 0, zone: { kind: 'drawer', height: 150 } }).ok).toBe(true);
    // развёрнутый к правой стене — глухая часть справа, правило то же
    const cr = withCornerSide(c, 'right');
    const br = cr.sections[cr.sections.length - 1];
    expect(planZones(f, cr, { kind: 'insert', sectionId: br.id, at: 0, zone: { kind: 'drawer', height: 150 } }).ok).toBe(false);
  });
});

describe('D06: Г-полка → свои полки плеч', () => {
  it('габарит, контур и фасады те же; полки по плечам; правка одного плеча другое не меняет', () => {
    const { f, c } = setup();
    const ids = (() => {
      let n = 0;
      return () => `n${n++}`;
    })();
    const L = setCornerShelves(c, 'legs', ids);
    expect(cornerOutline(f, L)).toEqual(cornerOutline(f, c));
    const fronts = (cc: CabinetSpec) => geom(cabinetParts(f, cc).filter((p) => p.role !== 'shelf'));
    expect(fronts(L)).toEqual(fronts(c));
    const [A, B] = L.sections;
    expect(B.shelves.length).toBe(A.shelves.length);
    expect(new Set(B.shelves.map((s) => s.id)).size).toBe(B.shelves.length);
    expect(B.shelves.some((s) => A.shelves.some((a) => a.id === s.id))).toBe(false);
    const shelves = cabinetParts(f, L).filter((p) => p.role === 'shelf');
    expect(shelves.filter((p) => p.sectionId === A.id)).toHaveLength(A.shelves.length);
    expect(shelves.filter((p) => p.sectionId === B.id)).toHaveLength(B.shelves.length);
    for (const p of shelves) expect(p.poly).toHaveLength(4);
    // убрали полку бокового плеча — полки плеча вдоль стены те же
    const L2: CabinetSpec = { ...L, sections: [A, { ...B, shelves: [] }] };
    expect(legParts(f, L2, A.id)).toEqual(legParts(f, L, A.id));
    // обратно — Г-полка, как было
    const back = setCornerShelves(L, 'L', ids);
    expect(geom(cabinetParts(f, back))).toEqual(geom(cabinetParts(f, c)));
  });
});

describe('D09: левая ↔ правая', () => {
  it('геометрия зеркальна, зоны, замки и фасады сохраняются', () => {
    const { f, c } = setup();
    const A = c.sections[0];
    let x = apply(f, c, { kind: 'insert', sectionId: A.id, at: 0, zone: { kind: 'drawer', height: 150 } });
    x = apply(f, x, { kind: 'lock', sectionId: A.id, zoneId: x.sections[0].zones![0].id, lock: true });
    x = { ...x, sections: x.sections.map((s, i) => (i === 1 ? { ...s, facades: { ...(s.facades ?? {}), [`door@${s.zones![0].id}:0`]: { color: '#123456' } } } : s)) };
    const r = withCornerSide(x, 'right');
    expect(r.sections).toEqual(x.sections);
    const mirror = (ps: CabinetPart[]) => geom(ps.map((p) => ({ ...p, poly: p.poly.map((q) => ({ x: -q.x, y: q.y })).reverse() })));
    expect(geom(cabinetParts(f, r))).toEqual(mirror(cabinetParts(f, x)));
    // обратно — то же, что было
    expect(withCornerSide(r, 'left')).toEqual(x);
    // развёртка схемы: боковое плечо — с правой стороны
    const u = cornerUnfold(f, r);
    expect(u.legBEnd).toBeGreaterThan(u.xB);
    expect(cornerUnfold(f, x).legBEnd).toBeLessThan(cornerUnfold(f, x).xB);
  });
});

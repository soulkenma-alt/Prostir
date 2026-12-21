// Этап D2 (единое ТЗ D–G): шкаф под мойку — назначение, связь с вырезом, защищённые объёмы, ящик с П-выемкой,
// проверка хода, пересчёт после сдвига выреза / смены чаши. Приёмочные D07, D08.
import { describe, expect, it } from 'vitest';
import { cabinetParts } from '../geometry/furniture/cabinetParts';
import { notchAround, sinkCutoutsOver, sinkIssues, sinkPlace, sinkVolumes } from '../geometry/kitchen/sink';
import { catalogEntry } from './catalog';
import { cabinetOf, frameOf, frontZoneH, type CabinetSpec } from './cabinet';
import { ensureZones, stackLayout, syncCabinet } from './cabinetStack';
import { planZones } from './cabinetSolver';
import { createVariant } from './factory';
import { furnitureFromCatalog } from './items';
import { canHostSink, defaultSink } from './sink';
import type { Countertop, EngPoint, FurnitureItem, Variant } from './types';

/** Шкаф под мойку 800×600 в (1000, 1000), спинка к y = 700; столешница над ним с вырезом «мойка» по центру. */
function setup(): { v: Variant; f: FurnitureItem; c: CabinetSpec; ct: Countertop } {
  const f0 = furnitureFromCatalog(catalogEntry('kitchen-sink')!, { x: 1000, y: 1000 });
  let c: CabinetSpec = { ...cabinetOf(f0)!, topKind: 'rails' };
  c = { ...c, sections: c.sections.map((s) => ensureZones(f0, c, s) as never) };
  c = syncCabinet(f0, c);
  const ct: Countertop = {
    id: 'ct1',
    name: 'Столешница',
    points: [
      { x: 600, y: 700 },
      { x: 1400, y: 700 },
      { x: 1400, y: 1300 },
      { x: 600, y: 1300 },
    ],
    thickness: 38,
    elevation: f0.height,
    edgeLocks: [{}, {}, {}, {}],
    cornerLocks: [null, null, null, null],
    cutouts: [{ id: 'cut1', kind: 'sink', shape: 'rect', edge: 0, along: 400, inset: 80, width: 500, depth: 450 }],
  };
  const v = { ...createVariant(), countertops: { ct1: ct } } as Variant;
  const link = sinkCutoutsOver(v, f0);
  c = { ...c, sink: { ...defaultSink(f0.width), link: link[0] } };
  const f = { ...f0, cabinet: c };
  v.furniture = { [f.id]: f };
  return { v, f, c, ct };
}

const withCab = (v: Variant, f: FurnitureItem, c: CabinetSpec) => {
  const g = { ...f, cabinet: c };
  return { v: { ...v, furniture: { ...v.furniture, [f.id]: g } }, f: g };
};
const crit = (v: Variant, f: FurnitureItem) => sinkIssues(v, f).filter((x) => x.level === 'critical');

/** Ящик высотой h внизу секции (на высоте сифона, ниже чаши), дверь над ним, через решатель. */
function drawerOnTop(f: FurnitureItem, c: CabinetSpec, h: number): CabinetSpec {
  const sec = c.sections[0];
  const r = planZones(f, c, { kind: 'insert', sectionId: sec.id, at: 0, zone: { kind: 'drawer', height: h } });
  if (!r.ok) throw new Error(r.reason);
  return syncCabinet(f, r.candidates[0].cabinet);
}

/** «По сифону»: выемка по объёмам на высоте короба (как в setDrawerNotch). */
function autoNotch(v: Variant, f: FurnitureItem, c: CabinetSpec): CabinetSpec {
  const sec = c.sections[0];
  const dz = sec.zones!.find((z) => z.kind === 'drawer')!;
  const box = stackLayout(sec.zones!, frontZoneH(f, c), c.gap).boxes.find((b) => b.zone.id === dz.id)!;
  const fr = frameOf(f, c);
  const zTop = fr.b0 + c.gap / 2 + box.z1 - 40;
  const zBottom = Math.max(fr.z0, fr.b0 + c.gap / 2 + box.z0 + 15);
  const n = notchAround(v, f, c, zBottom, zTop)!;
  expect(n).toBeTruthy();
  return { ...c, sections: c.sections.map((s) => (s.id !== sec.id ? s : { ...s, zones: s.zones!.map((z) => (z.id === dz.id ? { ...z, notch: n } : z)) })) };
}

describe('Назначение и связь с вырезом', () => {
  it('мойка по вырезу: центр и размер в осях шкафа, верх — по столешнице', () => {
    const { v, f, c } = setup();
    const pl = sinkPlace(v, f, c.sink!);
    expect(pl.link).toBe('ok');
    expect(Math.round(pl.x)).toBe(0);
    expect(Math.round(pl.width)).toBe(500);
    expect(Math.round(pl.depth)).toBe(450);
    expect(Math.round(pl.top)).toBe(f.height + 38);
  });
  it('угловой, верхний и высокий шкаф под мойку назначить нельзя', () => {
    const corner = furnitureFromCatalog(catalogEntry('kitchen-corner')!, { x: 0, y: 0 });
    expect(canHostSink(cabinetOf(corner)!, corner.tier)).toBe(false);
    expect(canHostSink({}, 'upper')).toBe(false);
    expect(canHostSink({}, 'tall')).toBe(false);
    expect(canHostSink({}, 'lower')).toBe(true);
  });
  it('вырез удалили — мойка по своим размерам и замечание, не ошибка', () => {
    const { v, f } = setup();
    const v2 = { ...v, countertops: { ct1: { ...v.countertops!.ct1, cutouts: [] } } } as Variant;
    const pl = sinkPlace(v2, f, cabinetOf(f)!.sink!);
    expect(pl.link).toBe('missing');
    expect(sinkIssues(v2, f).some((x) => x.key === 'link' && x.level === 'note')).toBe(true);
  });
  it('без точек сантехники — «коммуникации не указаны»; не сверено — «монтаж не проверен»', () => {
    const { v, f, c } = setup();
    const keys = sinkIssues(v, f).map((x) => x.key);
    expect(keys).toContain('no-pipes');
    expect(keys).toContain('unverified');
    const g = withCab(v, f, { ...c, sink: { ...c.sink!, verified: true } });
    expect(sinkIssues(g.v, g.f).map((x) => x.key)).not.toContain('unverified');
  });
  it('точка канализации у стены за шкафом — объём трубы, замечания про коммуникации нет', () => {
    const { v, f } = setup();
    const p: EngPoint = { id: 'p1', type: 'drain50', x: 1000, y: 700, rotation: 0, host: null, height: 500 };
    const v2 = { ...v, points: { p1: p } } as Variant;
    const pipes = sinkVolumes(v2, f, cabinetOf(f)!).filter((x) => x.kind === 'pipe');
    expect(pipes).toHaveLength(1);
    expect(pipes[0].box.z0).toBe(440);
    expect(sinkIssues(v2, f).map((x) => x.key)).not.toContain('no-pipes');
  });
  it('шкаф с крышкой: чаша задевает крышку — критично', () => {
    const { v, f, c } = setup();
    const g = withCab(v, f, syncCabinet(f, { ...c, topKind: 'full' }));
    expect(crit(g.v, g.f).some((x) => x.key.startsWith('bowl-body'))).toBe(true);
  });
});

describe('D07: сифон и ящик с П-выемкой', () => {
  it('царги под мойкой — на ребро, чаша их не задевает', () => {
    const { v, f } = setup();
    expect(crit(v, f)).toEqual([]);
    const rails = cabinetParts(f, cabinetOf(f)!).filter((p) => p.role === 'rail');
    expect(rails.map((p) => p.z1 - p.z0)).toEqual([100, 100]);
  });
  it('ящик под чашей задевает сифон; «по сифону» — выемка, пересечений нет ни закрытым, ни на всём ходе', () => {
    const { v, f, c } = setup();
    const c1 = drawerOnTop(f, c, 400);
    const a = withCab(v, f, c1);
    const before = crit(a.v, a.f);
    expect(before.some((x) => x.key.startsWith('drawer-') && x.text.includes('сифон'))).toBe(true);
    const c2 = autoNotch(a.v, a.f, c1);
    const b = withCab(v, f, c2);
    expect(crit(b.v, b.f)).toEqual([]);
    // выемка реально строится: П-образное дно, без дна посередине
    const parts = cabinetParts(b.f, c2);
    expect(parts.some((p) => p.name.startsWith('П-выемка') || p.key.includes(':bottom2'))).toBe(true);
    // мойка, вырез и чаша — не изменились
    expect(b.v.countertops).toBe(v.countertops);
  });
  it('нижний ящик ниже сифона — без выемки, без конфликта', () => {
    const { v, f, c } = setup();
    const sec = c.sections[0];
    const r = planZones(f, c, { kind: 'insert', sectionId: sec.id, at: 0, zone: { kind: 'drawer', height: 150 } });
    expect(r.ok).toBe(true);
    const a = withCab(v, f, syncCabinet(f, r.ok ? r.candidates[0].cabinet : c));
    expect(crit(a.v, a.f).filter((x) => x.key.startsWith('drawer-'))).toEqual([]);
  });
  it('полка через сифон — критично', () => {
    const { v, f, c } = setup();
    const sl = sinkVolumes(v, f, c).find((x) => x.kind === 'siphon')!;
    const fr = frameOf(f, c);
    const shelfAt = Math.round((sl.box.z0 + sl.box.z1) / 2 - fr.z0);
    const c1 = syncCabinet(f, { ...c, sections: c.sections.map((s) => ({ ...s, zones: undefined, shelves: [{ id: 'sh1', z: shelfAt, depth: null, thickness: null }], shelfMode: 'manual' as const })) });
    const a = withCab(v, f, c1);
    expect(crit(a.v, a.f).some((x) => x.key.startsWith('shelf-'))).toBe(true);
  });
});

describe('D08: сдвиг выреза и смена чаши — пересчёт, сантехника на месте', () => {
  it('вырез сдвинут вбок — мойка и сифон следуют; за край шкафа — критично; точки и вырез не двигаются', () => {
    const { v, f, c } = setup();
    const p: EngPoint = { id: 'p1', type: 'drain50', x: 1000, y: 700, rotation: 0, host: null, height: 500 };
    const base = { ...v, points: { p1: p } } as Variant;
    const s0 = sinkVolumes(base, f, c).find((x) => x.kind === 'siphon')!;
    const moved = (along: number) => ({ ...base, countertops: { ct1: { ...base.countertops!.ct1, cutouts: [{ ...base.countertops!.ct1.cutouts[0], along }] } } }) as Variant;
    const v1 = moved(500);
    const s1 = sinkVolumes(v1, f, c).find((x) => x.kind === 'siphon')!;
    expect(Math.round(s1.box.x0 - s0.box.x0)).toBe(100);
    expect(v1.points).toEqual(base.points);
    const pipe0 = sinkVolumes(base, f, c).find((x) => x.kind === 'pipe')!;
    const pipe1 = sinkVolumes(v1, f, c).find((x) => x.kind === 'pipe')!;
    expect(pipe1.box).toEqual(pipe0.box);
    expect(crit(v1, f).some((x) => x.key === 'outside')).toBe(false);
    const v2 = moved(700);
    expect(crit(v2, f).some((x) => x.key === 'outside')).toBe(true);
  });
  it('чаша глубже — сифон ниже, ящик с прежней выемкой снова задевает; выемку пересчитать — снова чисто', () => {
    const { v, f, c } = setup();
    const c1 = autoNotch(v, f, drawerOnTop(f, c, 400));
    const a = withCab(v, f, c1);
    expect(crit(a.v, a.f)).toEqual([]);
    const deeper = { ...c1, sink: { ...c1.sink!, bowlDepth: 300 } };
    const b = withCab(v, f, deeper);
    const issues = crit(b.v, b.f);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.some((x) => x.key.startsWith('bowl-') || x.key.startsWith('drawer-'))).toBe(true);
    // вырез столешницы при этом тот же
    expect(b.v.countertops!.ct1.cutouts[0]).toEqual(v.countertops!.ct1.cutouts[0]);
  });
  it('отвязать: своё положение = текущее по вырезу, сдвиг выреза мойку уже не двигает', () => {
    const { v, f, c } = setup();
    const pl = sinkPlace(v, f, c.sink!);
    const own = { ...c, sink: { ...c.sink!, link: undefined, x: Math.round(pl.x), width: Math.round(pl.width), depth: Math.round(pl.depth) } };
    const a = withCab(v, f, own);
    const moved = { ...a.v, countertops: { ct1: { ...a.v.countertops!.ct1, cutouts: [{ ...a.v.countertops!.ct1.cutouts[0], along: 500 }] } } } as Variant;
    expect(Math.round(sinkPlace(moved, a.f, own.sink!).x)).toBe(Math.round(pl.x));
  });
});

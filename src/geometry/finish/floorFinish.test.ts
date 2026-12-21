import { describe, expect, it } from 'vitest';
import { defaultFloorTemplate, screedFor } from '../../commands/floorActions';
import { createVariant } from '../../model/factory';
import { floorBuild, type FloorFinish } from '../../model/finish';
import { FLOOR_TEMPLATES, getMaterial, STD_MATERIALS } from '../../model/finishCatalog';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import type { Opening, Point, Variant } from '../../model/types';
import { getDerived } from '../derived';
import { doorSteps, floorIssues, floorPieces, resistanceAbove } from './floorFinish';

const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 };
const poly = (v: Variant, pts: Point[]) => addPolyline(v, pts.map((point) => ({ point })), true, partition);
const area = (x0: number, y0: number, x1: number, y1: number) => rectangleCorners({ x: x0, y: y0 }, { x: x1, y: y1 });

function withFloors(v: Variant, list: FloorFinish[]): Variant {
  return { ...v, finishes: { ...v.finishes, floors: Object.fromEntries(list.map((f) => [f.id, f])) } };
}
const finish = (id: string, contour: Point[], template: keyof typeof FLOOR_TEMPLATES, base?: number): FloorFinish => ({
  id,
  target: { kind: 'area', contour },
  materialId: FLOOR_TEMPLATES[template].finish,
  layers: FLOOR_TEMPLATES[template].make(),
  ...(base !== undefined ? { base } : {}),
});

/** Две комнаты 3×2 м через общую стену x = 3000…3100, дверь в ней. */
function twoRooms(): Variant {
  let v = poly(createVariant(), area(0, 0, 3000, 2000));
  v = poly(v, area(3100, 0, 6000, 2000));
  const { geom } = getDerived(v);
  const g = [...geom.walls.values()].find((x) => Math.abs(x.a.x - 3000) < 1 && Math.abs(x.b.x - 3000) < 1)!;
  const len = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y);
  const o: Opening = {
    id: 'door1',
    kind: 'door',
    wallId: g.wall.id,
    offset: len / 2,
    width: 800,
    height: 2000,
    sill: 0,
    hinge: 'start',
    swing: 'max',
    entrance: false,
    sections: 1,
    balconyDoor: null,
  };
  return { ...v, openings: { ...v.openings, [o.id]: o } };
}

describe('отделка пола: участки', () => {
  it('участок вырезается из покрытия всей комнаты; сумма = площадь комнаты', () => {
    let v = poly(createVariant(), area(0, 0, 3000, 2000));
    v = withFloors(v, [finish('all', area(-500, -500, 3500, 2500), 'laminate'), finish('rug', area(0, 0, 1000, 1000), 'tile')]);
    // оба — участки; приоритет у первого по порядку сортировки одинаковый, поэтому сделаем «all» комнатой
    const room = getDerived(v).rooms[0];
    v = withFloors(v, [{ ...v.finishes.floors.all, target: { kind: 'room', labelId: 'L' } }, v.finishes.floors.rug]);
    v = { ...v, roomLabels: { L: { id: 'L', name: 'Кімната', anchor: room.labelPoint } } as Variant['roomLabels'] };
    const pcs = floorPieces(v);
    const rug = pcs.find((p) => p.finishId === 'rug')!;
    const all = pcs.find((p) => p.finishId === 'all')!;
    expect(Math.round(rug.area / 1e4)).toBe(100); // 1 м²
    expect(Math.round(all.area / 1e4)).toBe(500); // 6 − 1 = 5 м²
    expect(Math.round((rug.area + all.area) / 1e4)).toBe(Math.round(getDerived(v).rooms[0].area / 1e4));
  });

  it('участок за пределами комнаты обрезается по ней', () => {
    let v = poly(createVariant(), area(0, 0, 3000, 2000));
    v = withFloors(v, [finish('a', area(2000, 1000, 4000, 3000), 'tile')]);
    expect(Math.round(floorPieces(v)[0].area / 1e4)).toBe(100);
  });
});

describe('отделка пола: перепады у дверей', () => {
  it('ламинат 61 и плитка 64 — перепад 3 мм в проёме, замечание', () => {
    let v = twoRooms();
    v = withFloors(v, [finish('a', area(0, 0, 3000, 2000), 'laminate'), finish('b', area(3100, 0, 6000, 2000), 'tile')]);
    const s = doorSteps(v);
    expect(s).toHaveLength(1);
    expect(Math.abs(s[0].delta)).toBe(3);
    const issues = floorIssues(v, { materials: {} });
    expect(issues.find((i) => i.key === 'step-door1')?.level).toBe('note');
  });

  it('ванная ниже на 30 мм — критично, но ничего не исправляется само', () => {
    let v = twoRooms();
    v = withFloors(v, [finish('a', area(0, 0, 3000, 2000), 'tile'), finish('b', area(3100, 0, 6000, 2000), 'bathTile', -32)]);
    const s = doorSteps(v)[0];
    expect(Math.abs(s.delta)).toBe(30);
    expect(floorIssues(v, { materials: {} })[0].level).toBe('critical');
    expect(floorBuild(v.finishes.floors.b).level).toBe(34);
  });

  it('вровень — без предупреждения', () => {
    let v = twoRooms();
    v = withFloors(v, [finish('a', area(0, 0, 3000, 2000), 'laminate'), finish('b', area(3100, 0, 6000, 2000), 'laminate')]);
    expect(floorIssues(v, { materials: {} })).toHaveLength(0);
  });
});

describe('отделка пола: выравнивание стяжкой', () => {
  it('меняется только стяжка, покрытие той же толщины', () => {
    const f = finish('a', area(0, 0, 1000, 1000), 'laminate');
    const r = screedFor(f, 64);
    expect('error' in r).toBe(false);
    if ('error' in r) return;
    expect(r.layer.kind).toBe('screed');
    expect(r.thickness).toBe(53);
  });

  it('нельзя тоньше минимума и без слоя стяжки', () => {
    const f = finish('a', area(0, 0, 1000, 1000), 'laminate');
    expect('error' in screedFor(f, 15)).toBe(true);
    expect('error' in screedFor({ ...f, layers: f.layers.filter((l) => l.kind !== 'screed') }, 61)).toBe(true);
  });

  it('шаблон по типу комнаты', () => {
    expect(defaultFloorTemplate('bathroom')).toBe('bathTile');
    expect(defaultFloorTemplate('corridor')).toBe('tile');
    expect(defaultFloorTemplate('bedroom')).toBe('laminate');
  });
});

describe('отделка пола: тёплый пол', () => {
  it('сопротивление считается над стяжкой, клей не учитывается', () => {
    const f = finish('a', area(0, 0, 1000, 1000), 'laminate');
    const mats = Object.fromEntries(STD_MATERIALS.map((m) => [m.id, { ...m, thermalR: 0.05 }]));
    const r = resistanceAbove(f, (id) => getMaterial({ materials: mats }, id));
    expect(r.r).toBeCloseTo(0.1); // подложка + ламинат
  });

  it('материал «не для тёплого пола» над зоной нагрева — критично', () => {
    let v = poly(createVariant(), area(0, 0, 3000, 2000));
    v = withFloors(v, [finish('a', area(0, 0, 3000, 2000), 'laminate')]);
    v = { ...v, heating: { h: { id: 'h', at: { x: 1500, y: 1000 } } as never } };
    const lam = getMaterial({ materials: {} }, 'std-laminate')!;
    const issues = floorIssues(v, { materials: { 'std-laminate': { ...lam, heat: { ok: false } } } });
    expect(issues.some((i) => i.level === 'critical' && i.message.includes('не для тёплого пола'))).toBe(true);
  });
});

describe('отделка пола: площадь покрытия всей комнаты', () => {
  it('покрытие на комнату = её площадь (контур замыкается)', () => {
    let v = poly(createVariant(), [
      { x: 0, y: 0 },
      { x: 3000, y: 0 },
      { x: 3000, y: 1000 },
      { x: 2000, y: 2000 },
      { x: 0, y: 2000 },
    ]);
    const room = getDerived(v).rooms[0];
    v = { ...v, roomLabels: { L: { id: 'L', name: 'Кімната', anchor: room.labelPoint } } as Variant['roomLabels'] };
    v = withFloors(v, [{ id: 'f', target: { kind: 'room', labelId: 'L' }, layers: FLOOR_TEMPLATES.laminate.make() }]);
    const pc = floorPieces(v)[0];
    expect(Math.round(pc.area / 1e4)).toBe(Math.round(room.area / 1e4));
    expect(pc.polys[0][0]).toHaveLength(5);
  });
});

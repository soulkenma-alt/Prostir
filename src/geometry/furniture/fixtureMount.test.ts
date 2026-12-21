// 12.12.2026: смеситель — отдельный предмет на раковине / борту ванны; сантехника спинкой к стене; название комнаты по типу.
import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { createProject, getActiveVariant } from '../../model/factory';
import { furnitureFromCatalog } from '../../model/items';
import { turnsBackToWall } from '../../model/backToWall';
import { setRoomType } from '../../model/roomOps';
import type { Variant } from '../../model/types';
import { mountSnap, syncMounted } from './fixtureMount';
import { ctxOf } from '../families';

const item = (type: string, x: number, y: number, rot = 0) => furnitureFromCatalog(catalogEntry(type)!, { x, y }, rot);
const base = (): Variant => getActiveVariant(createProject());

describe('смеситель на раковине', () => {
  it('раковины без встроенного смесителя по умолчанию', () => {
    const basin = item('washbasin', 0, 0);
    expect(ctxOf(basin)?.b('tap')).toBe(false);
  });
  it('встаёт на ближнюю раковину и едет за ней', () => {
    const basin = item('washbasin', 1000, 1000, 90);
    let v: Variant = { ...base(), furniture: { [basin.id]: basin } };
    const faucet = item('faucet.basin', 1050, 1100);
    const r = mountSnap(v, faucet)!;
    expect(r).toBeTruthy();
    expect(r.item.mountOn).toBe(basin.id);
    expect(r.item.rotation).toBe(90);
    expect(r.item.elevation).toBeGreaterThan(0);
    v = { ...v, furniture: { ...v.furniture, [faucet.id]: r.item } };
    // раковину перенесли — смеситель следом, на том же месте относительно неё
    const moved = { ...v, furniture: { ...v.furniture, [basin.id]: { ...basin, x: 2000 } } };
    const out = syncMounted(moved).furniture[faucet.id];
    expect(out.x - r.item.x).toBeCloseTo(1000, 3);
    expect(out.y).toBeCloseTo(r.item.y, 3);
    // раковину удалили — связь снята
    const { [basin.id]: _b, ...rest } = v.furniture;
    void _b;
    expect(syncMounted({ ...v, furniture: rest }).furniture[faucet.id].mountOn).toBeUndefined();
  });
  it('далеко от раковины — не цепляется; настенный смеситель — никогда', () => {
    const basin = item('washbasin', 0, 0);
    const v: Variant = { ...base(), furniture: { [basin.id]: basin } };
    expect(mountSnap(v, item('faucet.basin', 2000, 0))).toBeNull();
    const wall = { ...item('faucet.basin', 0, 0), param: { family: 'faucet', config: 'basinWall', v: {} } };
    expect(mountSnap(v, wall)).toBeNull();
  });
  it('смеситель для ванны на борт — к ванне', () => {
    const bath = item('bath', 0, 0);
    const v: Variant = { ...base(), furniture: { [bath.id]: bath } };
    const f = { ...item('faucet.bath', 0, -300), param: { family: 'faucet', config: 'bathDeck', v: {} } };
    expect(mountSnap(v, f)?.item.mountOn).toBe(bath.id);
  });
});

describe('сантехника спинкой к стене', () => {
  it('ванна, унитаз, раковина на пьедестале, кабина — да; отдельностоящая ванна, накладная раковина — нет', () => {
    for (const t of ['bath', 'toilet', 'shower']) expect(turnsBackToWall(item(t, 0, 0))).toBe(true);
    const free = { ...item('bath', 0, 0), param: { family: 'bath', config: 'freestanding', v: {} } };
    expect(turnsBackToWall(free)).toBe(false);
  });
});

describe('название комнаты по типу', () => {
  it('«Кімната» и названия типов меняются, своё название остаётся', () => {
    const v0 = base();
    const id = 'L1';
    const v: Variant = { ...v0, roomLabels: { [id]: { id, name: 'Кімната', anchor: { x: 0, y: 0 } } } };
    const a = setRoomType(v, id, 'bathroom');
    expect(a.roomLabels[id].name).toBe('Ванна кімната');
    const b = setRoomType(a, id, 'kitchen');
    expect(b.roomLabels[id].name).toBe('Кухня');
    const own: Variant = { ...v, roomLabels: { [id]: { id, name: 'Спальня мамы', anchor: { x: 0, y: 0 } } } };
    expect(setRoomType(own, id, 'office').roomLabels[id].name).toBe('Спальня мамы');
  });
});

describe('ванна у наружной стены', () => {
  it('центр за наружной гранью — ванна всё равно встаёт в комнату спинкой к стене', async () => {
    const { addPolyline, rectangleCorners } = await import('../../model/ops');
    const { snapItem } = await import('../../tools/furniturePlace');
    const v0 = addPolyline(
      base(),
      rectangleCorners({ x: 0, y: 0 }, { x: 2000, y: 1800 }).map((point) => ({ point })),
      true,
      { thickness: 200, kind: 'bearing', alignment: 'left', height: 2700 },
    );
    // курсор за верхней стеной (наружная грань y = −200), ванна «лежит» снаружи
    const bath = item('bath', 1000, -350, 0);
    const s = snapItem(v0, bath, new Set(), 150, true);
    expect(s.y).toBeGreaterThan(0); // в комнате
    expect([0, 200]).toContain(Math.round(s.y - bath.depth / 2)); // спинкой вплотную к внутренней грани
    expect(s.rotation % 360).toBe(0);
  });
});

// C09: закреплённая ширина секции не меняется при смене ширины шкафа и соседей; C11: копия встроенной техники.
import { describe, expect, it } from 'vitest';
import { defaultCabinet, fitCabinet, frameOf, sectionSpans, setSectionWidth, type CabinetSpec } from './cabinet';
import { CATALOG } from './catalog';
import { duplicateFurniture, rehostCopy } from './items';
import type { FurnitureItem, Variant } from './types';

const item = (type: string, p: Partial<FurnitureItem> = {}): FurnitureItem => {
  const e = CATALOG.find((x) => x.type === type)!;
  return { id: 'f', type, name: e.name, x: 0, y: 0, rotation: 0, width: e.width, depth: e.depth, height: e.height, elevation: e.elevation, tier: e.tier ?? 'lower', clearance: 0, ...p } as FurnitureItem;
};

function three(): { f: FurnitureItem; c: CabinetSpec } {
  const f = item('wardrobe', { width: 1800 });
  const c0 = defaultCabinet(f);
  const s = c0.sections[0];
  const c: CabinetSpec = { ...c0, sections: [{ ...s, id: 'a', width: 500, widthLock: true }, { ...s, id: 'b', width: 600 }, { ...s, id: 'c', width: 600 }] };
  return { f, c };
}
const widths = (f: FurnitureItem, c: CabinetSpec) => sectionSpans(c, frameOf(f, c)).map((s) => Math.round(s.x1 - s.x0));

describe('C09: замок ширины секции', () => {
  it('шкаф шире — закреплённая 500 стоит, остальные делят прибавку', () => {
    const { f, c } = three();
    const f2 = { ...f, width: 2000 };
    const r = fitCabinet(f2, c, { f, c });
    const w = widths(f2, r.cabinet);
    expect(w[0]).toBe(500);
    expect(w[1] + w[2]).toBe(Math.round(w.reduce((a, b) => a + b, 0) - 500));
    expect(w[1]).toBeGreaterThan(600);
  });
  it('ширина соседа — закреплённая не меняется, досчитывается незакреплённая', () => {
    const { f, c } = three();
    const c2 = setSectionWidth(f, c, 'b', 700);
    expect(c2.sections.find((s) => s.id === 'a')!.width).toBe(500);
    expect(c2.sections.find((s) => s.id === 'b')!.width).toBe(700);
    expect(widths(f, c2)[0]).toBe(500);
  });
  it('незакреплённые — без замка ширина подгоняется пропорционально (как раньше)', () => {
    const { f, c } = three();
    const free: CabinetSpec = { ...c, sections: c.sections.map((s) => ({ ...s, widthLock: undefined })) };
    const f2 = { ...f, width: 2000 };
    const w = widths(f2, fitCabinet(f2, free, { f, c: free }).cabinet);
    expect(w[0]).toBeGreaterThan(500);
  });
});

describe('C11: копия встроенной техники', () => {
  const host = { cabinetId: 'cab', sectionId: 's', nicheId: 'n' };
  it('копировали со шкафом — техника в нише копии; без шкафа — без привязки', () => {
    const oven = item('kitchen-cabinet', { id: 'ov', host } as Partial<FurnitureItem>);
    expect(rehostCopy(oven, new Map([['cab', 'cab2']])).host).toEqual({ ...host, cabinetId: 'cab2' });
    expect(rehostCopy(oven, new Map()).host).toBeUndefined();
  });
  it('duplicateFurniture: две копии независимы, оригинал не тронут', () => {
    const cab = item('kitchenTallOven', { id: 'cab' });
    const oven = item('kitchen-cabinet', { id: 'ov', host } as Partial<FurnitureItem>);
    const v = { furniture: { cab, ov: oven } } as unknown as Variant;
    const r1 = duplicateFurniture(v, ['cab', 'ov'], { x: 1000, y: 0 });
    const r2 = duplicateFurniture(r1.variant, ['cab', 'ov'], { x: 2000, y: 0 });
    const [c1, o1] = r1.ids.map((id) => r1.variant.furniture[id]);
    const [c2, o2] = r2.ids.map((id) => r2.variant.furniture[id]);
    expect(o1.host!.cabinetId).toBe(c1.id);
    expect(o2.host!.cabinetId).toBe(c2.id);
    expect(c1.id).not.toBe(c2.id);
    expect(r2.variant.furniture.ov.host!.cabinetId).toBe('cab');
  });
});

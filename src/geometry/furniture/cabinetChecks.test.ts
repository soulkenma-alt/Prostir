// C16/C10: проверки конструкции шкафа — без ложных срабатываний на шаблонах; полка в ящике, техника в узкой нише.
import { describe, expect, it } from 'vitest';
import { cabinetOf, isCabinet, type CabinetSpec } from '../../model/cabinet';
import { applyPreset, presetsFor } from '../../model/cabinetPresets';
import { ensureZones } from '../../model/cabinetStack';
import { CATALOG } from '../../model/catalog';
import type { FurnitureItem } from '../../model/types';
import { cabinetProblems } from './cabinetChecks';

const item = (type: string, p: Partial<FurnitureItem> = {}): FurnitureItem => {
  const e = CATALOG.find((x) => x.type === type)!;
  return { id: 'f', type, name: e.name, x: 0, y: 0, rotation: 0, width: e.width, depth: e.depth, height: e.height, elevation: e.elevation, tier: e.tier ?? 'lower', clearance: 0, ...p } as FurnitureItem;
};

describe('проверки конструкции шкафа', () => {
  const types = CATALOG.filter((e) => isCabinet({ type: e.type })).map((e) => e.type);
  it.each(types)('%s и его пресеты — без замечаний', (type) => {
    const f = item(type);
    expect(cabinetProblems(f)).toEqual([]);
    for (const p of presetsFor(type)) {
      const g = { ...f, ...applyPreset(f, cabinetOf(f), p) } as FurnitureItem;
      expect(cabinetProblems(g), `${type} / ${p.id}`).toEqual([]);
    }
  });

  it('C16: полка на высоте ящика — критично', () => {
    const f = item('kitchen-cabinet');
    const c0 = cabinetOf(f)!;
    const s = c0.sections[0];
    const c: CabinetSpec = { ...c0, sections: [{ ...s, drawers: [{ id: 'd', height: 300, fill: 'none' }], drawerMode: 'manual', shelves: [{ id: 'sh', z: 150, depth: null, thickness: null }], shelfMode: 'manual' }] };
    const pr = cabinetProblems({ ...f, cabinet: c });
    expect(pr.some((x) => x.message.includes('пересекает ящик') && x.level === 'critical')).toBe(true);
  });

  it('C10: техника выше ниши — «не помещается»; ниши нет — без привязки', () => {
    const f = item('kitchenTallOven', { id: 'cab' });
    const c0 = cabinetOf(f)!;
    const s = ensureZones(f, c0, c0.sections[0]);
    if ('error' in s) throw new Error(s.error);
    const cab = { ...f, cabinet: { ...c0, sections: [s] } };
    const n = s.niches![0];
    const oven = item('oven', { id: 'ov', host: { cabinetId: 'cab', sectionId: s.id, nicheId: n.id }, height: n.height + 50 } as Partial<FurnitureItem>);
    expect(cabinetProblems(cab, [oven]).some((x) => x.message.includes('не помещается'))).toBe(true);
    const gone = { ...oven, host: { ...oven.host!, nicheId: 'нет' } };
    expect(cabinetProblems(cab, [gone]).some((x) => x.message.includes('без привязки'))).toBe(true);
  });
});

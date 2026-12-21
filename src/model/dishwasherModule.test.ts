// Модуль под посудомойку (ТЗ 29.11.2026, п. 39–42): пять конфигураций, ниша через общий механизм ниш, ширина хранения по конструкции,
// общий фасад, проверки совместимости и порядка открывания.
import { describe, expect, it } from 'vitest';
import { catalogEntry } from './catalog';
import { cabinetOf, defaultCabinet, type CabinetSpec } from './cabinet';
import { applyPreset, presetsFor, presetState } from './cabinetPresets';
import { DW_PRESETS, DW_TYPE, dwLayout, dwMetrics, dwPatch, dwSections, type DishwasherModuleSpec } from './dishwasherModule';
import { createProject, getActiveVariant } from './factory';
import { addFurniture, furnitureFromCatalog } from './items';
import { withHostedAppliance } from './kits';
import { moduleTypeOf, MODULE_ALIASES } from './moduleRegistry';
import { cabinetNiches, nicheFit, syncHosted } from './niches';
import type { FurnitureItem, Variant } from './types';
import { cabinetParts, CLOSED } from '../geometry/furniture/cabinetParts';
import { openingZones } from '../geometry/furniture/cabinetZones';
import { dishwasherChecks } from '../geometry/kitchen/dishwasherChecks';

const module = (presetId: string, patch: Partial<DishwasherModuleSpec> = {}): FurnitureItem => {
  const f0 = furnitureFromCatalog(catalogEntry(DW_TYPE)!, { x: 0, y: 0 }, 0);
  const p = DW_PRESETS.find((x) => x.id === presetId)!;
  const spec = { ...p.spec, ...patch };
  const f = { ...f0, width: p.width };
  const c: CabinetSpec = { ...(cabinetOf(f) as CabinetSpec), ...dwPatch(spec), sections: dwSections(spec, f) };
  return { ...f, cabinet: c };
};
const variantWith = (items: FurnitureItem[]): Variant => addFurniture(getActiveVariant(createProject()), items);
const xs = (poly: { x: number }[]) => [Math.min(...poly.map((q) => q.x)), Math.max(...poly.map((q) => q.x))];

describe('модуль под посудомойку: каталог и пресеты', () => {
  it('мебельный модуль base.dishwasher отдельно от прибора; старые типы посудомоек — как были', () => {
    expect(moduleTypeOf({ type: DW_TYPE })).toBe('base.dishwasher');
    expect(MODULE_ALIASES['kitchen-dishwasher'].moduleTypeId).toBe('appliance.dishwasher');
    expect(MODULE_ALIASES.dishwasherBuiltIn.moduleTypeId).toBe('appliance.dishwasher');
    expect(presetsFor(DW_TYPE).map((p) => p.id)).toEqual(['dw600', 'dw450', 'dw450-left', 'dw450-right', 'dw450-common']);
  });

  it('пресет задаёт ширину модуля и конструкцию, шкаф помнит пресет', () => {
    const f = furnitureFromCatalog(catalogEntry(DW_TYPE)!, { x: 0, y: 0 }, 0);
    for (const p of presetsFor(DW_TYPE)) {
      const r = applyPreset(f, cabinetOf(f), p);
      const g = { ...f, ...r } as FurnitureItem;
      expect(g.width).toBe(DW_PRESETS.find((x) => x.id === p.id)!.width);
      expect(presetState(DW_TYPE, g.cabinet!)?.preset.id).toBe(p.id);
      expect(cabinetNiches(g, g.cabinet!).filter((n) => n.niche.kind === 'dishwasher')).toHaveLength(1);
    }
  });

  it('конструкция по умолчанию устойчива (одни и те же id) — ссылка машины на нишу не теряется', () => {
    const f = { type: DW_TYPE, width: 600, height: 850, tier: 'lower' as const };
    expect(JSON.stringify(defaultCabinet(f))).toBe(JSON.stringify(defaultCabinet(f)));
  });
});

describe('модуль под посудомойку: ниша и хранение', () => {
  it('600 без хранения: только фасад — без боковин, дна, верха, задней стенки и опор; ниша от пола на всю ширину', () => {
    const f = module('dw600');
    const c = f.cabinet!;
    const parts = cabinetParts(f, c, CLOSED);
    expect(parts.filter((p) => ['side', 'bottom', 'top', 'rail', 'back', 'leg'].includes(p.role))).toHaveLength(0);
    expect(parts.filter((p) => p.role === 'flap')).toHaveLength(1);
    const [g] = cabinetNiches(f, c);
    expect(g.z0).toBe(0);
    expect(g.x1 - g.x0).toBeCloseTo(600, 0);
  });

  it('450 + хранение справа: ширина хранения по конструкции = 600 − 450 − перегородка − боковина (не номинальные 150)', () => {
    const f = module('dw450-right');
    const m = dwMetrics(f, f.cabinet!)!;
    expect(m.nicheWidth).toBeCloseTo(450, 0);
    expect(m.storageNominal).toBe(150);
    expect(m.storageWidth).toBeCloseTo(600 - 450 - 16 - 16, 0);
    // карго — минус направляющие
    expect(dwMetrics(module('dw450-right', { storageKind: 'cargo' }), module('dw450-right', { storageKind: 'cargo' }).cabinet!)!.storageWidth).toBeCloseTo(118 - 26, 0);
  });

  it('с хранением: дно, царги и задняя стенка — только у хранения, над и под машиной корпуса нет', () => {
    const f = module('dw450-right');
    const L = dwLayout(f, f.cabinet!)!;
    const parts = cabinetParts(f, f.cabinet!, CLOSED);
    for (const p of parts.filter((x) => ['bottom', 'rail', 'back', 'leg'].includes(x.role))) {
      const [a] = xs(p.poly);
      expect(a, p.key).toBeGreaterThanOrEqual(L.zone[1] - 0.5);
    }
    expect(parts.some((p) => p.key === 'body:right')).toBe(true);
    expect(parts.some((p) => p.key === 'body:left')).toBe(false);
  });

  it('встраиваемая 450 из каталога — в нише модуля на полу; отдельностоящая за фасадом — нельзя', () => {
    const [cab, dw] = withHostedAppliance(module('dw450-left'))!;
    expect(dw.host?.cabinetId).toBe(cab.id);
    expect(dw.elevation).toBe(0);
    const g = cabinetNiches(cab, cab.cabinet!).find((n) => n.niche.kind === 'dishwasher')!;
    expect(nicheFit(dw, g)?.status).not.toBe('invalid');
    const free = { ...furnitureFromCatalog(catalogEntry('dishwasher45')!, { x: 0, y: 0 }, 0) };
    expect(nicheFit(free, g)?.status).toBe('invalid');
    // машина 600 в нишу 450 — нельзя (номинал не подгоняется)
    expect(nicheFit({ ...dw, width: 598 }, g)?.status).toBe('invalid');
    // перенос модуля — машина едет с ним
    const v = syncHosted(variantWith([{ ...cab, x: 1000 }, dw]));
    expect(v.furniture[dw.id].x).toBeCloseTo(1000 + (g.x0 + g.x1) / 2, 0);
  });
});

describe('модуль под посудомойку: фасады (п. 42)', () => {
  it('отдельно: фасад на двери машины (откидной, ручка сверху) + своя дверца хранения', () => {
    const f = module('dw450-right');
    const parts = cabinetParts(f, f.cabinet!, CLOSED);
    const flap = parts.find((p) => p.role === 'flap')!;
    const [a, b] = xs(flap.poly);
    expect(b - a).toBeLessThan(500);
    expect(parts.filter((p) => p.role === 'door')).toHaveLength(1);
    const h = parts.find((p) => p.key === `${flap.key}:handle`)!;
    expect(h.z0).toBeGreaterThan((flap.z0 + flap.z1) / 2);
  });

  it('общий откидной: один фасад во всю ширину на двери машины, своих фасадов у секций нет; открыт — лежит перед модулем', () => {
    const f = module('dw450-common');
    const parts = cabinetParts(f, f.cabinet!, CLOSED);
    const fronts = parts.filter((p) => (p.role === 'door' || p.role === 'flap') && !p.key.includes(':'.concat('handle')));
    expect(fronts).toHaveLength(1);
    const [a, b] = xs(fronts[0].poly);
    expect(b - a).toBeCloseTo(600 - 2, 0);
    const z = openingZones(f, f.cabinet!);
    expect(z.map((x) => x.kind)).toEqual(['flap']);
  });

  it('общая распашная: дверь во всю ширину, петли со стороны хранения; зона — сектор двери', () => {
    const f = module('dw450-common', { front: 'common-door' });
    const parts = cabinetParts(f, f.cabinet!, { doorAngle: 90, drawers: 0, hideFronts: false });
    const door = parts.find((p) => p.role === 'door' && p.key.endsWith(':common'))!;
    // хранение справа → петли справа: открытая дверь стоит у правой кромки
    expect(Math.min(...door.poly.map((q) => q.x))).toBeGreaterThan(250);
    expect(openingZones(f, f.cabinet!).map((x) => x.kind)).toEqual(['door']);
  });
});

describe('модуль под посудомойку: проверки', () => {
  it('нет машины — подсказка; машина по примеру редактора — «Совместимость не подтверждена»', () => {
    const f = module('dw450-right');
    expect(dishwasherChecks(variantWith([f])).map((i) => i.code)).toEqual(['DW_NO_APPLIANCE']);
    const v = variantWith(withHostedAppliance(f)!);
    const t = dishwasherChecks(v).find((i) => i.code === 'DW_UNVERIFIED')!;
    expect(t.text).toContain('Требуется техническая проверка: совместимость не подтверждена');
  });

  it('общий откидной фасад 600 на двери 450 — предупреждение всегда (не универсальное решение)', () => {
    const v = variantWith(withHostedAppliance(module('dw450-common'))!);
    expect(dishwasherChecks(v).some((i) => i.code === 'DW_COMMON_FLAP' && i.level === 'warning')).toBe(true);
  });

  it('общая дверь на 90° с петлями у машины — дверь машины не откинуть (порядок открывания)', () => {
    const bad = module('dw450-common', { front: 'common-door', hinge: 'left', hingeAngle: 90 });
    expect(dishwasherChecks(variantWith([bad])).some((i) => i.code === 'DW_DOOR_ORDER' && i.level === 'error')).toBe(true);
    const ok = module('dw450-common', { front: 'common-door', hinge: 'left', hingeAngle: 110 });
    expect(dishwasherChecks(variantWith([ok])).some((i) => i.code === 'DW_DOOR_ORDER')).toBe(false);
  });

  it('модуль уже машины с перегородкой — хранения нет (ошибка)', () => {
    const f = module('dw450-right');
    const narrow = { ...f, width: 500 };
    expect(dishwasherChecks(variantWith([narrow])).some((i) => i.code === 'DW_STORAGE_NONE')).toBe(true);
  });
});

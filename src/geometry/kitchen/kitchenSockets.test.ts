import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { checkFit, installSpecOf } from '../../model/appliance';
import { createVariant } from '../../model/factory';
import { addPoints, makePoint } from '../../model/eng';
import { addFurniture, furnitureFromCatalog } from '../../model/items';
import type { FurnitureItem, Variant } from '../../model/types';
import { kitchenChecks } from './kitchenChecks';

const put = (type: string, x: number, y: number, extra: Partial<FurnitureItem> = {}) => ({ ...furnitureFromCatalog(catalogEntry(type)!, { x, y }, 0), ...extra });
const noSocket = (v: Variant) => kitchenChecks(v).filter((i) => i.code === 'APPLIANCE_NO_SOCKET');

describe('розетка у работающей техники', () => {
  it('без электрики в проекте — не проверяется', () => {
    expect(noSocket(addFurniture(createVariant(), [put('dishwasher', 1000, 300)]))).toEqual([]);
  });

  it('есть электрика: розетка дальше 1 м — замечание; ближе — нет; «только хранение» — нет', () => {
    const dish = put('dishwasher', 1000, 300);
    const far = addPoints(addFurniture(createVariant(), [dish]), [makePoint('socket', { x: 3000, y: 0 }, 0, null, 300, false)]);
    const w = noSocket(far);
    expect(w.length).toBe(1);
    expect(w[0].level).toBe('info');
    expect(w[0].text).toContain('нет розетки в пределах 1 м');
    // выключатель — не розетка
    const sw = addPoints(addFurniture(createVariant(), [dish]), [makePoint('switch1', { x: 1000, y: 0 }, 0, null, 900, false)]);
    expect(noSocket(sw).length).toBe(1);
    const near = addPoints(addFurniture(createVariant(), [dish]), [makePoint('socket', { x: 1800, y: 0 }, 0, null, 300, false)]);
    expect(noSocket(near)).toEqual([]);
    const stored = addPoints(addFurniture(createVariant(), [{ ...dish, storageOnly: true }]), [makePoint('socket', { x: 3000, y: 0 }, 0, null, 300, false)]);
    expect(noSocket(stored)).toEqual([]);
  });

  it('«только хранение» в нише: вентиляция и зазоры не нужны, габарит — нужен', () => {
    const fridge = put('fridge', 0, 0);
    const s = installSpecOf(fridge)!;
    const niche = { kind: 'fridgeFree' as const, covered: false, width: fridge.width + 2, height: fridge.height + 5, depth: 1e6 };
    const work = checkFit(s, fridge, niche);
    expect(work.unverified.some((t) => /вентиляц|зазоры/.test(t))).toBe(true);
    const store = checkFit(s, fridge, niche, { storage: true });
    expect(store.unverified.some((t) => /вентиляц|зазоры/.test(t))).toBe(false);
    expect(checkFit(s, fridge, { ...niche, width: fridge.width - 10 }, { storage: true }).status).toBe('invalid');
  });
});

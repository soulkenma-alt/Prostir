import { describe, expect, it } from 'vitest';
import { CATALOG } from '../model/catalog';
import { getActiveVariant } from '../model/factory';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import { sampleProject } from '../model/sampleProject';
import { buildScene, mergeScenes, type Scene3 } from './solids';

/** 3D строится двумя частями (квартира и мебель) — вместе они дают ту же сцену, что и целиком (14.12.2026). */
describe('сцена по частям', () => {
  const p = sampleProject();
  const cat = (type: string, x: number) => furnitureFromCatalog(CATALOG.find((c) => c.type === type)!, { x, y: 1000 });
  // пенал и шкаф с дверцами — у них есть что открывать
  const v = addFurniture(getActiveVariant(p), [cat('kitchenTallOven', 800), cat('wardrobe', 1800)]);
  const base = { layers: p.layers, materials: { materials: p.materials } };
  const sig = (s: Scene3) =>
    s.prisms
      .map((x) => `${x.kind}|${JSON.stringify(x.pick)}|${x.z0}|${x.z1}|${x.polygon.map((q) => `${Math.round(q.x)},${Math.round(q.y)}`).join(' ')}`)
      .sort();

  it('квартира + мебель = вся сцена, габарит тот же', () => {
    for (const opts of [{}, { openings: true, open: { doorAngle: 90, drawers: 1, hideFronts: false } }]) {
      const whole = buildScene(v, p.settings, { ...base, ...opts });
      const rest = buildScene(v, p.settings, { ...base, ...opts, part: 'rest' });
      const furn = buildScene(v, p.settings, { ...base, ...opts, part: 'furniture' });
      const both = mergeScenes(rest, furn, p.settings.defaultHeight);
      expect(sig(both)).toEqual(sig(whole));
      expect(both.lines.length).toBe(whole.lines.length);
      expect(both.bounds).toEqual(whole.bounds);
    }
  });

  it('мебель — только мебель и столешницы; квартира — без мебели', () => {
    const rest = buildScene(v, p.settings, { ...base, part: 'rest' });
    const furn = buildScene(v, p.settings, { ...base, part: 'furniture' });
    expect(furn.prisms.length).toBeGreaterThan(0);
    expect(furn.prisms.every((x) => x.kind === 'furniture' || x.kind === 'countertop')).toBe(true);
    expect(rest.prisms.some((x) => x.kind === 'furniture')).toBe(false);
  });

  it('двери квартиры не меняют часть мебели, дверцы мебели — часть квартиры', () => {
    const furnA = buildScene(v, p.settings, { ...base, part: 'furniture' });
    const furnB = buildScene(v, p.settings, { ...base, openings: true, part: 'furniture' });
    expect(sig(furnB)).toEqual(sig(furnA));
    const restA = buildScene(v, p.settings, { ...base, part: 'rest' });
    const restB = buildScene(v, p.settings, { ...base, open: { doorAngle: 90, drawers: 1, hideFronts: false }, part: 'rest' });
    expect(sig(restB)).toEqual(sig(restA));
  });
});

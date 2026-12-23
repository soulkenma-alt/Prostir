// Подключение приборов в 3D (23.12.2026): сифон есть всегда, шланги идут от прибора к его выводам, вентилятор — один на комнату.
import { describe, expect, it } from 'vitest';
import { CATALOG, catalogEntry } from '../../model/catalog';
import { createProject, getActiveVariant } from '../../model/factory';
import { addFurniture, furnitureFromCatalog } from '../../model/items';
import { addPolyline, rectangleCorners } from '../../model/ops';
import type { FurnitureItem, Variant } from '../../model/types';
import { buildScene } from '../solids';
import { withFixturePoints } from './fixturePoints';
import { hookups } from './hookups';

const project = createProject();
const room = addPolyline(
  getActiveVariant(project),
  rectangleCorners({ x: 0, y: 0 }, { x: 6000, y: 4000 }).map((point) => ({ point })),
  true,
  { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 },
);
const item = (type: string, x = 3000, gap = 0): FurnitureItem => {
  const f = furnitureFromCatalog(catalogEntry(type)!, { x, y: 0 }, 0);
  return { ...f, y: f.depth / 2 + gap };
};
const put = (points: boolean, ...items: FurnitureItem[]): Variant => {
  const v = addFurniture(room, items);
  return points
    ? withFixturePoints(
        v,
        items.map((f) => f.id),
      ).variant
    : v;
};
const kinds = (v: Variant) => hookups(v).map((h) => h.system);

describe('подключение в 3D', () => {
  it('сифон под мойкой и раковиной есть и без выводов; с выводами — ещё и подводки', () => {
    for (const t of ['kitchen-sink', 'vanity', 'basin.overlay']) {
      expect(kinds(put(false, item(t))), t).toEqual(['drain']);
      expect(kinds(put(true, item(t, 3000, 50))).sort(), t).toEqual(['cold', 'drain', 'hot']);
    }
  });
  it('у каждого вывода техники и сантехники есть подводка, кроме скрытых в стене и полу', () => {
    const bare: string[] = [];
    for (const c of CATALOG.filter((q) => !q.hidden && /Бытовая техника|Техника|сантехника/.test(q.category))) {
      const v = put(true, item(c.type, 3000, 50));
      const done = new Set(hookups(v).map((h) => h.pointId));
      for (const p of Object.values(v.points)) if (!done.has(p.id)) bare.push(`${c.type}: ${p.serves!.key}`);
      for (const h of hookups(v)) for (const q of h.parts) expect(Number.isFinite(q.z0 + q.z1 + q.poly[0].x + q.poly[0].y) && q.z1 > q.z0, c.type).toBe(true);
    }
    // в стене и под поддоном — не видно; у вентилятора воздуховод прокладывают отдельно; у пьедестала сифон внутри
    const hidden = /^(bath|bath\.free|bathCorner|faucet\.bath|shower[\w.]*|installation|washbasin): |: fan$|^toilet\.wall: cold$/;
    expect(bare.filter((b) => !hidden.test(b))).toEqual([]);
  });
  it('видны на плане вместе со слоем', () => {
    const v = put(true, item('washer', 3000, 50));
    const n = (visible: boolean) =>
      buildScene(v, project.settings, { layers: { ...project.layers, plumbing: { ...project.layers.plumbing, visible } }, part: 'rest' }).prisms.filter(
        (p) => p.pick?.kind === 'points' && v.points[(p.pick as { id: string }).id].type === 'drainWasher',
      ).length;
    expect(n(true)).toBeGreaterThan(3);
    expect(n(false)).toBe(0);
  });
  it('вентилятор предлагается один на комнату', () => {
    const v = put(true, item('toilet', 1000), item('bath', 3000));
    expect(Object.values(v.points).filter((p) => p.type === 'fan')).toHaveLength(1);
  });
  it('машина вплотную к стене: краны не за ней', () => {
    const v = put(true, item('washer'));
    for (const p of Object.values(v.points)) expect(p.height, p.type).toBeGreaterThan(850);
  });
});

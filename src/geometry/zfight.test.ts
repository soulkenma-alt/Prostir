// ТЗ UX-кухни §12 (P0): мерцание мойки и варочной в 3D. Мерцание (z-fighting) — две непрозрачные грани разных деталей в одной
// плоскости и перекрываются в плане (материалы двусторонние — видна и нижняя грань). Тест ищет такие пары в сцене кухни,
// собранной вручную (шкафы → столешница по модулям с вырезами → мойка и варочная панель как предметы) и мастером.
import { beforeEach, describe, expect, it } from 'vitest';
import polygonClipping from 'polygon-clipping';
import { createProject, defaultLayers, getActiveVariant, DEFAULT_SETTINGS } from '../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { catalogEntry } from '../model/catalog';
import { addFurniture, furnitureFromCatalog, updateFurniture } from '../model/items';
import { updateCountertop } from '../model/countertops';
import { HOB_GLASS, SEAT_GAP, SINK_RIM } from './kitchen/counterSeat';
import type { FurnitureItem, Variant } from '../model/types';
import { loadProject, commitVariant, useEditor } from '../store/editor';
import { countertopForItems } from '../commands/countertopActions';
import { applyVariant, openKitchenWizard, proposeVariants, setNeeds } from '../commands/kitchenWizardActions';
import { buildScene, type Prism } from './solids';
import { cabinetOf } from '../model/cabinet';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);

const ring = (p: { x: number; y: number }[]) => p.map((q) => [q.x, q.y] as [number, number]);
const area = (mp: polygonClipping.MultiPolygon) => {
  let s = 0;
  for (const pg of mp)
    pg.forEach((r, i) => {
      let a = 0;
      for (let k = 0; k < r.length; k++) {
        const [x0, y0] = r[k];
        const [x1, y1] = r[(k + 1) % r.length];
        a += x0 * y1 - x1 * y0;
      }
      s += (i === 0 ? 1 : -1) * Math.abs(a / 2);
    });
  return s;
};
const shape = (p: Prism): polygonClipping.Polygon => [ring(p.polygon), ...(p.holes ?? []).map(ring)];
const label = (p: Prism) => `${p.kind}:${p.pick && 'id' in p.pick ? p.pick.id : ''}:${p.pick && 'part' in p.pick ? (p.pick.part ?? '') : ''}`;

/** Пары непрозрачных деталей с совпадающей горизонтальной гранью, перекрытие в плане > 100 мм². */
export function coplanarPairs(vv: Variant): string[] {
  const sc = buildScene(vv, DEFAULT_SETTINGS, { layers: defaultLayers() });
  const ps = sc.prisms.filter((p) => (p.opacity ?? 1) >= 1 && p.kind !== 'floor' && p.kind !== 'wall');
  const out: string[] = [];
  const counterIds = new Set(Object.values(vv.furniture).filter((f) => /^(hob|plumbing\.sink|stove)/.test(f.type)).map((f) => f.id));
  for (let i = 0; i < ps.length; i++)
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i];
      const b = ps[j];
      // грани в одну сторону в одной плоскости: верх = верх или низ = низ (касание «верх = низ» закрыто телами — не мерцает)
      const z = Math.abs(a.z1 - b.z1) < 0.3 ? a.z1 : Math.abs(a.z0 - b.z0) < 0.3 ? a.z0 : undefined;
      if (z === undefined) continue;
      // только то, что касается столешницы, мойки и варочной (стыки корпусов соседних шкафов — отдельная тема)
      const near = (p: Prism) => p.kind === 'countertop' || (p.pick && 'part' in p.pick && /^item:/.test(p.pick.part ?? '') && counterIds.has((p.pick as { id: string }).id));
      if (!near(a) && !near(b)) continue;
      let o = 0;
      try {
        o = area(polygonClipping.intersection(shape(a), shape(b)));
      } catch {
        continue;
      }
      if (o > 100) out.push(`${label(a)} × ${label(b)} @${z}`);
    }
  return out;
}

beforeEach(() => {
  loadProject(createProject());
  const r = addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })), true, props);
  commitVariant('Комната', r);
});

function place(type: string, x: number): FurnitureItem {
  const e = catalogEntry(type)!;
  const f = furnitureFromCatalog(e, { x, y: e.depth / 2 }, 180);
  commitVariant(type, addFurniture(v(), [f]));
  return f;
}

describe('мойка и варочная в 3D без совпадающих граней (мерцание)', () => {
  for (const profile of ['program', 'ukraine'] as const)
    it(`ручная кухня (${profile}): столешница по модулям, мойка и варочная; толщина, перенос, монтаж`, () => {
      useEditor.setState({ project: { ...useEditor.getState().project, settings: { ...useEditor.getState().project.settings, kitchenProfile: profile } } });
      const a = place('kitchen-cabinet', 300);
      const s = place('kitchen-sink', 900);
      const h = place('kitchen-hob', 1500);
      const d = place('kitchen-drawers', 2100);
      countertopForItems([a.id, s.id, h.id, d.id]);
      // варочная панель и мойка-объект — как их ставит пользователь из каталога над шкафами
      const hob = furnitureFromCatalog(catalogEntry('hobInduction')!, { x: 1500, y: 300 }, 180);
      const sink = { ...furnitureFromCatalog(catalogEntry('plumbing.sink')!, { x: 900, y: 300 }, 180), width: 560 };
      commitVariant('техника', addFurniture(v(), [hob, sink]));
      expect(coplanarPairs(v())).toEqual([]);
      const ct = Object.values(v().countertops)[0];
      const top = ct.elevation + ct.thickness;
      // стекло панели лежит на столешнице, бортик мойки — на столешнице
      expect(v().furniture[hob.id].elevation + v().furniture[hob.id].height).toBeCloseTo(top + SEAT_GAP + HOB_GLASS, 0);
      expect(v().furniture[sink.id].elevation + v().furniture[sink.id].height).toBeCloseTo(top + SEAT_GAP + SINK_RIM, 0);
      // другая толщина столешницы — техника следует
      for (const t of [20, 28, 38, 40]) {
        commitVariant('толщина', updateCountertop(v(), ct.id, { thickness: t }));
        expect(coplanarPairs(v()), `толщина ${t}`).toEqual([]);
        expect(v().furniture[hob.id].elevation + v().furniture[hob.id].height).toBeCloseTo(ct.elevation + t + SEAT_GAP + HOB_GLASS, 0);
      }
      // перенос варочной вдоль столешницы и подстольная мойка
      commitVariant('перенос', updateFurniture(v(), [hob.id], { x: 2100 }));
      commitVariant('монтаж', updateFurniture(v(), [sink.id], { sinkObj: { preset: 'single', bowlDepth: 180, installationType: 'undermount' } }));
      expect(coplanarPairs(v())).toEqual([]);
      expect(v().furniture[sink.id].elevation + v().furniture[sink.id].height).toBeCloseTo(ct.elevation - SEAT_GAP, 0);
    });

  it('кухня мастера', () => {
    openKitchenWizard(null);
    proposeVariants();
    applyVariant(0);
    expect(coplanarPairs(v())).toEqual([]);
  });

  it('мойка шкафа — непрозрачные бортик и чаша; сифон и шланги — только у выбранного шкафа (прозрачные объёмы мерцали)', () => {
    openKitchenWizard(null);
    setNeeds({ shape: 'straight' });
    proposeVariants();
    applyVariant(0);
    const vv = v();
    const cab = Object.values(vv.furniture).find((f) => cabinetOf(f)?.sink)!;
    const ct = Object.values(vv.countertops)[0];
    const top = ct.elevation + ct.thickness;
    const mine = (service?: Set<string>) => buildScene(vv, DEFAULT_SETTINGS, { layers: defaultLayers(), ...(service ? { service } : {}) }).prisms.filter((p) => p.pick?.kind === 'furniture' && p.pick.id === cab.id && (p.pick.part ?? '').startsWith('sink:'));
    const plain = mine();
    expect(plain.every((p) => (p.opacity ?? 1) >= 1)).toBe(true);
    const rim = plain.find((p) => p.pick?.kind === 'furniture' && p.pick.part === 'sink:rim')!;
    expect(rim.z0).toBeGreaterThan(top); // бортик на столешнице, не в её плоскости
    expect(plain.some((p) => p.pick?.kind === 'furniture' && /^sink:bowl:0:wall/.test(p.pick.part ?? ''))).toBe(true);
    const sel = mine(new Set([cab.id]));
    expect(sel.some((p) => (p.opacity ?? 1) < 1)).toBe(true);
  });
});

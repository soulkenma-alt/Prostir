// Окна по створкам, витраж на всю стену, угловое остекление (21.12.2026).
import { describe, expect, it } from 'vitest';
import { createProject, defaultOpening, getActiveVariant } from '../../model/factory';
import { addFurniture, addOpening, furnitureFromCatalog } from '../../model/items';
import { addPolyline, rectangleCorners } from '../../model/ops';
import { CATALOG } from '../../model/catalog';
import type { Opening, Variant, WindowGlazing } from '../../model/types';
import { glazingCounts, glazingParts, partZ, sashWidths, windowCells } from '../../model/windowLayout';
import { getDerived } from '../derived';
import { openingGeom } from './openings';
import { fitFullWall } from './windowCorner';
import { buildScene } from '../solids';
import { checkPlan } from '../furniture/clearance';
import { buildGoods } from '../finish/estimateGoods';
import { DEFAULT_SETTINGS, defaultLayers } from '../../model/factory';

function room(thickness = 200): Variant {
  const p = createProject();
  return addPolyline(
    getActiveVariant(p),
    rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
    true,
    { thickness, kind: 'bearing', alignment: 'right', height: 2700 },
  );
}
const side = (v: Variant, i: number) => getDerived(v).rooms[0].sides[i].wallId;
function put(v: Variant, wallId: string, extra: Partial<Opening> = {}, offset = 2000) {
  const r = addOpening(v, { ...(defaultOpening('window') as Omit<Opening, 'id'>), wallId, offset, ...extra });
  return { v: r.variant, id: r.id };
}

describe('створки окна', () => {
  it('старое окно с балконной дверью сбоку — те же части и ширины', () => {
    const o = { ...defaultOpening('window'), width: 1200, balconyDoor: { side: 'start' as const, width: 700, height: 2100 } };
    expect(glazingParts(o)).toEqual([
      { kind: 'door', x0: 0, x1: 700, hinge: 'start' },
      { kind: 'window', x0: 700, x1: 1900 },
    ]);
    expect(partZ(o, 'door')).toEqual([0, 2100]);
  });
  it('дверь в середине ряда — своя часть с петлями; фрамуга и нижняя часть — свои ряды', () => {
    const glazing: WindowGlazing = {
      sashes: [{ type: 'fixed' }, { type: 'door', hinge: 'end', width: 800 }, { type: 'tiltTurn', hinge: 'end' }],
      top: { height: 400, sashes: [{ type: 'fixed' }, { type: 'tilt' }] },
      bottom: { height: 500, sashes: [] },
    };
    const o = { ...defaultOpening('window'), width: 2800, sill: 0, height: 2600, glazing };
    expect(glazingParts(o).map((p) => [p.kind, p.x0, p.x1])).toEqual([
      ['window', 0, 1000],
      ['door', 1000, 1800],
      ['window', 1800, 2800],
    ]);
    const cells = windowCells(o);
    const door = cells.find((c) => c.sash.type === 'door')!;
    expect([door.z0, door.z1]).toEqual([0, 2200]); // до верха среднего ряда, над ним — фрамуга
    expect(cells.filter((c) => c.row === 'bottom').length).toBe(2); // под окнами, не под дверью
    expect(cells.filter((c) => c.row === 'top').map((c) => [c.x0, c.x1])).toEqual([
      [0, 1400],
      [1400, 2800],
    ]);
    expect(glazingCounts(o)).toEqual({ fixed: 4, opening: 2, doors: 1 });
  });
  it('ширины: свои — как заданы, остальные поровну; не помещаются — пропорционально', () => {
    expect(sashWidths([{ type: 'fixed', width: 500 }, { type: 'fixed' }, { type: 'fixed' }], 1500)).toEqual([500, 500, 500]);
    expect(
      sashWidths(
        [
          { type: 'fixed', width: 1000 },
          { type: 'fixed', width: 1000 },
        ],
        1000,
      ),
    ).toEqual([500, 500]);
  });
  it('3D: у глухой — только стекло, у открывающейся — своя рама и ручка; дверь в ряду режет стену до пола', () => {
    const v0 = room();
    const glazing: WindowGlazing = { sashes: [{ type: 'fixed' }, { type: 'door', hinge: 'start', width: 700 }] };
    const { v, id } = put(v0, side(v0, 0), { width: 1700, glazing });
    const opts = { layers: defaultLayers() };
    const s = buildScene(v, DEFAULT_SETTINGS, opts);
    const mine = s.prisms.filter((p) => p.pick?.kind === 'opening' && p.pick.id === id);
    expect(mine.filter((p) => p.kind === 'glass').length).toBe(2);
    expect(Math.min(...mine.map((p) => p.z0))).toBe(0);
  });
});

describe('проверки и смета', () => {
  const wardrobeAt = (v: Variant, x: number) =>
    addFurniture(v, [
      {
        ...furnitureFromCatalog(
          CATALOG.find((c) => c.type === 'wardrobe')!,
          { x, y: 400 },
          0,
        ),
        width: 600,
      },
    ]);
  it('шкаф у глухой створки — можно; у поворотно-откидной — «Створка не откроется»', () => {
    const v0 = room();
    const wall = getDerived(v0).geom.walls.get(side(v0, 0))!;
    expect(Math.abs(wall.a.y - wall.b.y)).toBeLessThan(1); // верхняя стена y = 0
    const glazing: WindowGlazing = { sashes: [{ type: 'fixed' }, { type: 'tiltTurn', hinge: 'end' }] };
    const { v } = put(v0, wall.wall.id, { width: 2000, glazing });
    const og = openingGeom(getDerived(v).geom, v.openings[Object.keys(v.openings)[0]])!;
    const along = (s: number) => wall.a.x + (wall.b.x - wall.a.x) * (s / wall.length);
    const atFixed = wardrobeAt(v, along(og.s0 + 500));
    const atOpen = wardrobeAt(v, along(og.s1 - 500));
    const win = (x: Variant) => checkPlan(x, getDerived(x).geom, { comfort: 700, min: 700 }).filter((w) => w.kind === 'window');
    expect(win(atFixed)).toEqual([]);
    expect(win(atOpen).map((w) => w.message)).toEqual([expect.stringContaining('Створка окна не откроется')]);
  });
  it('смета: окна одной строкой с числом глухих и открывающихся', () => {
    const v0 = room();
    let v = put(v0, side(v0, 0)).v;
    v = put(v, side(v, 2)).v;
    const rows = buildGoods(v, DEFAULT_SETTINGS).rows.filter((r) => r.section === 'openings');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.reduce((a, r) => a + r.qty, 0)).toBe(2);
    expect(rows[0].detail).toContain('глухих 1 · открывающихся 1');
  });
});

describe('витраж и угловое остекление', () => {
  const full: WindowGlazing = { sashes: [{ type: 'fixed' }, { type: 'tiltTurn', hinge: 'end' }], fullWall: true };
  it('на всю стену — ширина по грани комнаты, следует за стеной', () => {
    const v0 = room();
    const { v, id } = put(v0, side(v0, 0), { width: 1000, sill: 0, height: 2700, glazing: full });
    const fit = fitFullWall(v, getDerived(v).geom);
    const og = openingGeom(getDerived(fit).geom, fit.openings[id])!;
    const len = getDerived(fit).rooms[0].sides[0];
    expect(fit.openings[id].width).toBeGreaterThan(2900);
    expect(og.s1 - og.s0).toBeCloseTo(fit.openings[id].width, 0);
    expect(len).toBeTruthy();
  });
  it('два витража в углу — без простенка: угол вырезан, стойка в углу', () => {
    const v0 = room(300);
    const a = put(v0, side(v0, 0), { sill: 0, height: 2400, glazing: full });
    const b = put(a.v, side(a.v, 1), { sill: 0, height: 2400, glazing: full });
    const v = fitFullWall(b.v, getDerived(b.v).geom);
    const g = getDerived(v).geom;
    const ca = g.windowCorners?.get(a.id);
    const cb = g.windowCorners?.get(b.id);
    expect(ca && Object.keys(ca).length).toBe(1);
    expect(cb && Object.keys(cb).length).toBe(1);
    const jA = ca!.start ?? ca!.end!;
    const jB = cb!.start ?? cb!.end!;
    // одна стойка на угол, в одной точке
    expect(jA.lead !== jB.lead).toBe(true);
    expect(Math.hypot(jA.post.x - jB.post.x, jA.post.y - jB.post.y)).toBeLessThan(0.5);
    const ogA = openingGeom(g, v.openings[a.id])!;
    // вырез стены шире проёма (до наружного угла), стекло — до стойки
    expect(ogA.wallCut).not.toEqual(ogA.cut);
    const opts = { layers: defaultLayers() };
    const s = buildScene(v, DEFAULT_SETTINGS, opts);
    // у стойки на высоте окна нет стены
    const inside = (poly: { x: number; y: number }[], p: { x: number; y: number }) => {
      let c = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [pi, pj] = [poly[i], poly[j]];
        if (pi.y > p.y !== pj.y > p.y && p.x < ((pj.x - pi.x) * (p.y - pi.y)) / (pj.y - pi.y) + pi.x) c = !c;
      }
      return c;
    };
    const walls = s.prisms.filter((p) => p.kind === 'wall' && p.pick?.kind === 'walls' && p.z0 < 1200 && p.z1 > 1200);
    expect(walls.some((p) => inside(p.polygon, jA.post))).toBe(false);
    const posts = s.prisms.filter((p) => p.pick?.kind === 'opening' && inside(p.polygon, jA.post) && p.z1 - p.z0 > 2000);
    expect(posts.length).toBeGreaterThan(0);
  });
});

describe('заполнить стены окнами', () => {
  it('ряд по середине, простенки, по очереди открывающееся и глухое; дверь обходится', async () => {
    const { fillSpans, fillWallsWithWindows, DEFAULT_FILL } = await import('./windowFill');
    const v0 = room();
    const id = side(v0, 0);
    const spans = fillSpans(v0, id, DEFAULT_FILL);
    expect(spans.length).toBeGreaterThan(1);
    spans.slice(1).forEach((s, i) => expect(Math.round(s[0] - spans[i][1])).toBe(400));
    const r = fillWallsWithWindows(v0, [id, side(v0, 2)], DEFAULT_FILL);
    const wins = Object.values(r.variant.openings);
    expect(wins.length).toBe(r.count);
    const kinds = wins.map((o) => (o.glazing!.sashes.some((s) => s.type !== 'fixed') ? 'open' : 'fixed'));
    expect(kinds.slice(0, 3)).toEqual(['open', 'fixed', 'open']);
    // вплотную: ширина подгоняется, края — по отступу от углов
    const tight = fillSpans(v0, id, { ...DEFAULT_FILL, gap: 0 });
    tight.slice(1).forEach((s, i) => expect(s[0]).toBeCloseTo(tight[i][1]));
    // дверь посередине — окна вокруг неё
    const d = addOpening(v0, { ...(defaultOpening('door') as Omit<Opening, 'id'>), wallId: id, offset: 2000 }).variant;
    const og = openingGeom(getDerived(d).geom, Object.values(d.openings)[0])!;
    expect(fillSpans(d, id, DEFAULT_FILL).every(([a, b]) => b <= og.s0 - 100 + 0.5 || a >= og.s1 + 100 - 0.5)).toBe(true);
  });
});

describe('сплошное остекление', () => {
  it('на стену — одно окно от угла до угла, створки около заданной, через одну открываются, до потолка', async () => {
    const { fillWallsWithWindows, SOLID_FILL, fillCount } = await import('./windowFill');
    const v0 = room();
    const ids = [side(v0, 0), side(v0, 1)];
    const n = fillCount(v0, ids, SOLID_FILL);
    expect(n.windows).toBe(2);
    const r = fillWallsWithWindows(v0, ids, SOLID_FILL, 2700);
    const wins = Object.values(r.variant.openings);
    expect(wins.length).toBe(2);
    for (const o of wins) {
      expect(o.height).toBe(2700 - SOLID_FILL.sill);
      const ss = o.glazing!.sashes;
      expect(ss.length).toBeGreaterThan(2);
      expect(ss.filter((s) => s.type === 'tiltTurn').length).toBeGreaterThan(0);
      expect(ss.filter((s) => s.type === 'fixed').length).toBeGreaterThan(0);
    }
    // в углу окна сходятся (угловое остекление)
    const g = getDerived(r.variant).geom;
    expect(wins.some((o) => openingGeom(g, o)?.corner)).toBe(true);
  });
});

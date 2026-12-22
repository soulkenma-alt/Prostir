// Отверстия и ниши (ТЗ 29.11.2026, п. 21): один контур для 3D, развёртки, сечения плана и дифа; ниша не становится сквозной.
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, createProject, defaultLayers, defaultNiche, defaultOpening, getActiveVariant } from '../../model/factory';
import { addOpening } from '../../model/items';
import { addPolyline, rectangleCorners } from '../../model/ops';
import type { Opening, Variant } from '../../model/types';
import { getDerived, getWarnings } from '../derived';
import { buildElevation } from '../elevation';
import { crossesCut, holeIssues, openingOutline, polygonPatch, polygonProblem, polyArea, spansAt } from './openingProfile';
import { openingGeom } from './openings';
import { rebuildDiff } from '../rebuildDiff';
import { buildScene } from '../solids';
import { planCutPolys, wallPlanCuts } from './wallCuts';
import { checkPlan } from '../furniture/clearance';
import { doorSteps } from '../finish/floorFinish';

const room = (): Variant =>
  addPolyline(getActiveVariant(createProject()), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, {
    thickness: 200,
    kind: 'bearing',
    alignment: 'left',
    height: 2700,
  });
/** Стена вдоль y = 0 (длина 4000). */
const longWall = (v: Variant) => Object.values(v.walls).find((w) => v.nodes[w.startNodeId].y === 0 && v.nodes[w.endNodeId].y === 0)!;
const put = (v: Variant, o: Omit<Opening, 'id' | 'wallId' | 'offset'>, offset = 2000) => addOpening(v, { ...o, wallId: longWall(v).id, offset });
const hole = (patch: Partial<Opening> = {}) => ({ ...defaultOpening('hole'), ...patch });

/** Объём тела стены по призмам 3D, мм³. */
const wallVolume = (v: Variant, id: string) =>
  buildScene(v, DEFAULT_SETTINGS, { layers: defaultLayers() })
    .prisms.filter((p) => p.kind === 'wall' && p.pick?.kind === 'walls' && p.pick.id === id)
    .reduce((s, p) => s + polyArea(p.polygon) * (p.z1 - p.z0), 0);

describe('контур отверстия', () => {
  it('круг: площадь πr², срез по центру — диаметр, ниже низа — пусто', () => {
    const o = { ...hole({ profile: { shape: 'circle' }, width: 400, height: 400, sill: 1000 }), id: 'x', wallId: 'w', offset: 0 };
    const out = openingOutline(o);
    expect(polyArea(out)).toBeCloseTo(Math.PI * 200 * 200, -3);
    const [[a, b]] = spansAt(out, 1200);
    expect(b - a).toBeCloseTo(400, 0);
    expect(spansAt(out, 990)).toHaveLength(0);
    expect(crossesCut(o, 1000)).toBe(false); // касается сечения только точкой снизу
    expect(crossesCut(o, 1100)).toBe(true);
  });

  it('арка: верх — дуга заданного подъёма', () => {
    const o = { ...hole({ profile: { shape: 'arch', rise: 300 }, width: 600, height: 1000, sill: 500 }), id: 'x', wallId: 'w', offset: 0 };
    const out = openingOutline(o);
    expect(Math.max(...out.map((p) => p.y))).toBeCloseTo(1500, 3);
    // на высоте пяты (1200) — полная ширина, у вершины — уже
    expect(spansAt(out, 1199)[0][1] - spansAt(out, 1199)[0][0]).toBeCloseTo(600, 0);
    expect(spansAt(out, 1480)[0][1] - spansAt(out, 1480)[0][0]).toBeLessThan(300);
  });

  it('произвольный контур: проверка замкнутости, самопересечения, площади', () => {
    expect(polygonProblem([{ x: 0, y: 0 }, { x: 100, y: 0 }])).toMatch(/трёх/);
    expect(polygonProblem([{ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 100, y: 0 }, { x: 0, y: 100 }])).toMatch(/пересекает/);
    expect(polygonProblem([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }])).toMatch(/Площадь/);
    expect(polygonProblem([{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 200 }, { x: 100, y: 300 }])).toBeNull();
  });

  it('контур произвольной формы: габарит, центр и низ — по точкам', () => {
    const p = polygonPatch(
      [
        { x: 1000, y: 1200 },
        { x: 1400, y: 1200 },
        { x: 1300, y: 1600 },
      ],
      { left: 0, bottom: 0 },
    );
    expect(p.width).toBe(400);
    expect(p.height).toBe(400);
    expect(p.sill).toBe(1200);
    expect(p.offset).toBe(1200);
    expect(p.profile).toEqual({ shape: 'polygon', points: [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 300, y: 400 }] });
  });
});

describe('отверстия и ниши в модели', () => {
  it('сквозное круглое отверстие: из стены в 3D вынут объём πr²·толщина', () => {
    const v0 = room();
    const id = longWall(v0).id;
    const before = wallVolume(v0, id);
    const v = put(v0, hole({ profile: { shape: 'circle' }, width: 400, height: 400, sill: 1200 })).variant;
    const removed = before - wallVolume(v, id);
    expect(removed / (Math.PI * 200 * 200 * 200)).toBeGreaterThan(0.97);
    expect(removed / (Math.PI * 200 * 200 * 200)).toBeLessThan(1.03);
  });

  it('ниша: вынута только своя глубина, стена за ней остаётся (не сквозная)', () => {
    const v0 = room();
    const id = longWall(v0).id;
    const before = wallVolume(v0, id);
    const n = { ...defaultNiche(), width: 600, height: 800, sill: 900, cut: { kind: 'recess' as const, side: 'max' as const, depth: 80 } };
    const v = put(v0, n).variant;
    expect(before - wallVolume(v, id)).toBeCloseTo(600 * 800 * 80, -4);
    // за нишей — тело стены на всю её площадь
    const og = openingGeom(getDerived(v).geom, v.openings[Object.keys(v.openings)[0]])!;
    const z = 1300;
    const rest = buildScene(v, DEFAULT_SETTINGS, { layers: defaultLayers() }).prisms.filter((p) => p.pick?.kind === 'walls' && p.pick.id === id && p.z0 <= z && p.z1 >= z);
    const t = og.oMin + 20; // ближе к противоположной грани
    const c = { x: og.wall.a.x + og.dir.x * 2000 + og.n.x * t, y: og.wall.a.y + og.dir.y * 2000 + og.n.y * t };
    expect(rest.some((p) => inside(c, p.polygon))).toBe(true);
    expect(holeIssues(v)).toHaveLength(0);
  });

  it('ниша глубже стены, выход за высоту, пересечение с окном — в проверках', () => {
    let v = room();
    v = put(v, { ...defaultNiche(), cut: { kind: 'recess', side: 'max', depth: 195 } }, 800).variant;
    v = put(v, hole({ sill: 2400, height: 600 }), 2000).variant;
    v = put(v, defaultOpening('window'), 3300).variant;
    v = put(v, hole({ sill: 1000, height: 400, width: 400 }), 3300).variant;
    const msgs = holeIssues(v).map((i) => i.message);
    expect(msgs.some((m) => /Ниша глубже стены/.test(m))).toBe(true);
    expect(msgs.some((m) => /за высоту стены/.test(m))).toBe(true);
    expect(msgs.some((m) => /пересекается/.test(m))).toBe(true);
    expect(getWarnings(v, { comfort: 800, min: 600, head: 1810 }).filter((w) => w.key.startsWith('hole-')).length).toBe(3);
  });

  it('план: отверстие выше сечения стену не режет (пунктир), пересекающее — режет по срезу; ниша — только свою глубину', () => {
    let v = room();
    const r1 = put(v, hole({ sill: 1500, height: 300 }), 1000);
    const r2 = addOpening(r1.variant, { ...hole({ profile: { shape: 'circle' }, width: 400, height: 400, sill: 800 }), wallId: longWall(v).id, offset: 2500 });
    const r3 = addOpening(r2.variant, { ...defaultNiche(), wallId: longWall(v).id, offset: 3400, width: 400, cut: { kind: 'recess', side: 'max', depth: 60 } });
    v = r3.variant;
    const g = getDerived(v).geom;
    const high = openingGeom(g, v.openings[r1.id])!;
    const circ = openingGeom(g, v.openings[r2.id])!;
    const niche = openingGeom(g, v.openings[r3.id])!;
    expect(planCutPolys(high, 1000)).toHaveLength(0);
    const [c] = planCutPolys(circ, 1000);
    const along = (p: { x: number; y: number }) => (p.x - circ.wall.a.x) * circ.dir.x + (p.y - circ.wall.a.y) * circ.dir.y;
    expect(Math.abs(along(c[1]) - along(c[0]))).toBeCloseTo(400, -1); // сечение через центр — диаметр
    const across = (p: { x: number; y: number }) => (p.x - niche.wall.a.x) * niche.n.x + (p.y - niche.wall.a.y) * niche.n.y;
    const [nc] = planCutPolys(niche, 1000);
    const ts = nc.map(across);
    expect(Math.max(...ts) - Math.min(...ts)).toBeCloseTo(61, 0); // глубина + 1 мм запаса за гранью
    expect(wallPlanCuts(v, g, 1000).get(longWall(v).id)).toHaveLength(2);
  });

  it('отверстие — не проход: нет «Проём загорожен» и перепада пола у двери', () => {
    const v = put(room(), hole({ sill: 0, height: 900, width: 800 })).variant;
    expect(checkPlan(v, getDerived(v).geom, { comfort: 800, min: 600, head: 1810 }).some((w) => w.kind === 'doorway')).toBe(false);
    expect(doorSteps(v)).toHaveLength(0);
  });

  it('демонтаж / монтаж: новая ниша — пробить на свою глубину, по площади контура', () => {
    const b = room();
    const p = put(b, { ...defaultNiche(), width: 500, height: 600, sill: 1000, cut: { kind: 'recess', side: 'max', depth: 100 } }).variant;
    const d = rebuildDiff(b, p);
    expect(d.cuts).toHaveLength(1);
    expect(d.cuts[0].label).toBe('Ниша');
    expect(d.cuts[0].area).toBeCloseTo(500 * 600, -2);
    expect(d.cuts[0].volume).toBeCloseTo(500 * 600 * 100, -4);
    const circ = put(b, hole({ profile: { shape: 'circle' }, width: 300, height: 300, sill: 1200 })).variant;
    expect(rebuildDiff(b, circ).cuts[0].area).toBeCloseTo(Math.PI * 150 * 150, -3);
  });

  it('развёртка: контур отверстия; ниша открыта со своей стороны и пунктиром с другой', () => {
    const v = put(room(), { ...defaultNiche(), cut: { kind: 'recess', side: 'max', depth: 80 } }).variant;
    const w = longWall(v);
    const d = getDerived(v);
    const room0 = d.rooms[0];
    const side = d.roomSides.get(w.id)!.max ? 'max' : 'min';
    const e = buildElevation(v, { roomLabel: room0.labelId, roomPoint: room0.labelPoint, wallId: w.id, side, all: false })!;
    const it = e.items.find((i) => i.kind === 'opening')!;
    expect(it.outline?.length).toBe(4);
    expect(it.niche).toBe(side === 'max' ? 'open' : 'behind');
  });
});

function inside(p: { x: number; y: number }, poly: { x: number; y: number }[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

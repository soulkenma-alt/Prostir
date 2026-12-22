// Этап E2: столешница по нижним модулям. Приёмочные E08–E12 (Г, П, разрыв, правки при перепланировке, разные уровни).
import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { createVariant } from '../../model/factory';
import { addFurniture, furnitureFromCatalog } from '../../model/items';
import { addPolyline, rectangleCorners } from '../../model/ops';
import type { KitchenBuildSpec, KitchenWallRef } from '../../model/kitchenLayout';
import type { Countertop, FurnitureItem, Point, Variant } from '../../model/types';
import { parseProjectText, serializeProject } from '../../io/projectFile';
import { createProject } from '../../model/factory';
import { ctEdge, cutoutPolygon } from './countertop';
import {
  anchorCutouts,
  concaveVertices,
  counterContours,
  countertopIssues,
  countertopsFromPieces,
  ctState,
  rebuildCountertop,
  seamLine,
  selfIntersects,
  underCounter,
} from './countertopBuild';
import { getDerived } from '../derived';
import { footprint } from '../furniture/furniture';
import { planKitchen } from './kitchenPlan';
import { signedArea } from '../polygon';

const props = { thickness: 100, kind: 'partition' as const, alignment: 'left' as const, height: 2700 };
const room = (pts: Point[]): Variant => addPolyline(createVariant(), pts.map((point) => ({ point })), true, props);

function wallAt(v: Variant, p: Point, c: Point): KitchenWallRef {
  const g = getDerived(v).geom;
  let best: { id: string; d: number } | null = null;
  for (const gw of g.walls.values()) {
    const ab = { x: gw.b.x - gw.a.x, y: gw.b.y - gw.a.y };
    const t = Math.max(0, Math.min(1, ((p.x - gw.a.x) * ab.x + (p.y - gw.a.y) * ab.y) / (ab.x * ab.x + ab.y * ab.y)));
    const d = Math.hypot(gw.a.x + ab.x * t - p.x, gw.a.y + ab.y * t - p.y);
    if (!best || d < best.d) best = { id: gw.wall.id, d };
  }
  const gw = g.walls.get(best!.id)!;
  const n = { x: -(gw.b.y - gw.a.y), y: gw.b.x - gw.a.x };
  return { wallId: best!.id, side: (c.x - gw.a.x) * n.x + (c.y - gw.a.y) * n.y > 0 ? 'max' : 'min' };
}

const C = { x: 1500, y: 1250 };
const spec = (shape: KitchenBuildSpec['shape'], walls: KitchenWallRef[]): KitchenBuildSpec => ({ shape, walls, corner: 'L', lower: true, upper: false, choices: {}, slots: {} });

/** Кухня по плану, мебель — в варианте. */
function kitchen(shape: 'L' | 'U'): { v: Variant; items: FurnitureItem[] } {
  const v0 = room(rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2500 }));
  const walls = shape === 'L' ? [wallAt(v0, { x: 0, y: 1250 }, C), wallAt(v0, { x: 1500, y: 0 }, C)] : [wallAt(v0, { x: 0, y: 1250 }, C), wallAt(v0, { x: 1500, y: 0 }, C), wallAt(v0, { x: 3000, y: 1250 }, C)];
  const plan = planKitchen(v0, spec(shape, walls));
  expect(plan.error).toBeUndefined();
  expect(plan.ok).toBe(true);
  return { v: addFurniture(v0, plan.items), items: plan.items };
}

const area = (p: Point[]) => Math.abs(signedArea(p));
let n = 0;
const ids = () => `ct${n++}`;

function lower(at: Point, width = 600, rotation = 0): FurnitureItem {
  return { ...furnitureFromCatalog(catalogEntry('kitchen-cabinet')!, at, rotation), width };
}

describe('E08: Г-кухня — одна столешница одним контуром', () => {
  it('один многоугольник, 6 вершин, один внутренний угол, без самопересечений и двойного угла', () => {
    const { items } = kitchen('L');
    const b = counterContours(items, 20);
    expect(b.error).toBeUndefined();
    expect(b.pieces).toHaveLength(1);
    const p = b.pieces[0].points;
    expect(p).toHaveLength(6);
    expect(concaveVertices({ points: p })).toHaveLength(1);
    expect(selfIntersects(p)).toBe(false);
    // площадь не больше суммы контуров модулей + свес по фасаду (угол не посчитан дважды)
    const under = items.filter(underCounter);
    const sum = under.reduce((s, f) => s + area(footprint(f)), 0);
    expect(area(p)).toBeLessThan(sum + 20 * 6000);
    expect(b.pieces[0].top).toBe(under[0].elevation + under[0].height);
  });
  it('свес — только у фасадов: задние стороны остаются на гранях стен', () => {
    const { items } = kitchen('L');
    const p = counterContours(items, 20).pieces[0].points;
    const xs = p.map((q) => q.x);
    const ys = p.map((q) => q.y);
    const fp = items.filter(underCounter).flatMap((f) => footprint(f));
    expect(Math.min(...xs)).toBeCloseTo(Math.min(...fp.map((q) => q.x)), 0);
    expect(Math.min(...ys)).toBeCloseTo(Math.min(...fp.map((q) => q.y)), 0);
    expect(Math.max(...xs)).toBeCloseTo(Math.max(...fp.map((q) => q.x)), 0);
  });
});

describe('E09: П-кухня — два угла, без самопересечений', () => {
  it('один контур, 8 вершин, 2 внутренних угла', () => {
    const { items } = kitchen('U');
    const b = counterContours(items, 20);
    expect(b.pieces).toHaveLength(1);
    const p = b.pieces[0].points;
    expect(p).toHaveLength(8);
    expect(concaveVertices({ points: p })).toHaveLength(2);
    expect(selfIntersects(p)).toBe(false);
  });
});

describe('E10: разрыв ряда — без мостика', () => {
  it('промежуток 400 мм — две столешницы и объяснение; зазор 10 мм — одна', () => {
    const a = lower({ x: 400, y: 350 });
    const far = lower({ x: 1400, y: 350 });
    const b = counterContours([a, far], 20);
    expect(b.pieces).toHaveLength(2);
    expect(b.notes.join(' ')).toMatch(/разорван/);
    const near = lower({ x: 1010, y: 350 });
    const c = counterContours([a, near], 20);
    expect(c.pieces).toHaveLength(1);
    expect(c.pieces[0].points).toHaveLength(4);
  });
  it('повёрнутые не по осям модули — тоже одна столешница', () => {
    const r = 30;
    const a = lower({ x: 0, y: 0 }, 600, r);
    const dx = Math.cos((r * Math.PI) / 180) * 600;
    const dy = Math.sin((r * Math.PI) / 180) * 600;
    const b = lower({ x: dx, y: dy }, 600, r);
    const res = counterContours([a, b], 20);
    expect(res.pieces).toHaveLength(1);
    expect(res.pieces[0].points).toHaveLength(4);
    expect(area(res.pieces[0].points)).toBeCloseTo(1200 * (a.depth + 20), -2);
  });
});

describe('E11: вырезы, закрепления и швы переживают перепланировку; ручные правки — не молча', () => {
  function setup() {
    const { v, items } = kitchen('L');
    const b = counterContours(items, 20);
    let ct: Countertop = countertopsFromPieces(b.pieces, 20, ids)[0];
    // вырез «мойка» над вторым модулем ряда вдоль y = 0 (северная стена)
    const host = items.filter(underCounter).filter((f) => f.y < 500 && f.x > 1200)[0];
    const k = ct.points.findIndex((p, i) => {
      const e = ctEdge(ct, i);
      return Math.abs(e.d.y) < 1e-6 && e.out.y > 0 && p.y > 400;
    });
    expect(k).toBeGreaterThanOrEqual(0);
    const e = ctEdge(ct, k);
    const along = (host.x - e.a.x) * e.d.x;
    ct = { ...ct, cutouts: [{ id: 'cut1', kind: 'sink', shape: 'rect', edge: k, along, inset: 60, width: 500, depth: 400 }] };
    ct = anchorCutouts(v, ct);
    // закрепить заднюю сторону (на стене)
    const back = ct.points.findIndex((_p, i) => ctEdge(ct, i).out.y < -0.9);
    ct.edgeLocks[back] = { pos: true };
    const vv: Variant = { ...v, countertops: { [ct.id]: ct } };
    return { v: vv, ct, host };
  }
  it('модуль сдвинули — ⚠ «модули изменились»; пересчёт: вырез едет за модулем, закрепление на месте, состояние «авто»', () => {
    const { v, ct, host } = setup();
    expect(ctState(ct)).toBe('auto');
    expect(countertopIssues(v)).toHaveLength(0);
    const before = cutoutPolygon(ct, ct.cutouts[0]);
    // модуль под мойкой стал на 100 мм уже (ряд короче) и сдвинут
    const moved: Variant = { ...v, furniture: { ...v.furniture, [host.id]: { ...host, x: host.x - 50, width: host.width - 100 } } };
    expect(countertopIssues(moved).map((i) => i.key)).toContain(`ct-stale-${ct.id}`);
    const r = rebuildCountertop(moved, ct, ids);
    expect(r.error).toBeUndefined();
    expect(r.same).toBe(false);
    expect(r.changes.length).toBeGreaterThan(0);
    const next = r.next[0];
    expect(next.id).toBe(ct.id);
    expect(next.cutouts).toHaveLength(1);
    const after = cutoutPolygon(next, next.cutouts[0]);
    const cx = (p: Point[]) => p.reduce((s, q) => s + q.x, 0) / p.length;
    expect(cx(after) - cx(before)).toBeCloseTo(-50, 0);
    expect(next.edgeLocks.some((l) => l.pos)).toBe(true);
    expect(ctState(next)).toBe('auto');
    expect(r.losses).toHaveLength(0);
  });
  it('контур правили вручную — состояние «правлена», пересчёт сообщает о потере правок (не молча)', () => {
    const { v, ct } = setup();
    const edited: Countertop = { ...ct, points: ct.points.map((p, i) => (i === 0 ? { x: p.x + 37, y: p.y + 41 } : p)) };
    expect(ctState(edited)).toBe('edited');
    const r = rebuildCountertop(v, edited, ids);
    expect(r.losses.join(' ')).toMatch(/вручную/);
  });
  it('стык у внутреннего угла — линия через всю глубину; после сохранения и загрузки — тот же стык и источник', () => {
    const { ct } = setup();
    const i = concaveVertices(ct)[0];
    const seamed: Countertop = { ...ct, seams: [{ id: 's1', kind: 'joint', at: { vertex: i, dir: 0 } }] };
    const ln = seamLine(seamed, seamed.seams![0])!;
    expect(ln).not.toBeNull();
    const L = Math.hypot(ln.b.x - ln.a.x, ln.b.y - ln.a.y);
    expect(L).toBeGreaterThan(550);
    expect(L).toBeLessThan(700);
    const p = createProject();
    const vid = p.activeVariantId;
    const proj = { ...p, variants: p.variants.map((x) => (x.id === vid ? { ...x, countertops: { [ct.id]: seamed } } : x)) };
    const back = parseProjectText(serializeProject(proj));
    const c2 = back.variants.find((x) => x.id === vid)!.countertops[ct.id];
    expect(c2.seams).toEqual(seamed.seams);
    expect(c2.source).toEqual(seamed.source);
  });
});

describe('E12: разные уровни — предупреждение, без усреднения', () => {
  it('один модуль выше на 20 мм — ⚠ разноуровневая; новое построение — по уровню на столешницу и пояснение', () => {
    const { v, items } = kitchen('L');
    const ct = countertopsFromPieces(counterContours(items, 20).pieces, 20, ids)[0];
    const f = items.filter(underCounter).find((x) => !x.cabinet?.corner && x.type !== 'kitchen-corner')!;
    const raised: Variant = { ...v, countertops: { [ct.id]: ct }, furniture: { ...v.furniture, [f.id]: { ...f, height: f.height + 20 } } };
    const issues = countertopIssues(raised);
    expect(issues.some((i) => i.key === `ct-level-${ct.id}` && /Разноуровневая/.test(i.text))).toBe(true);
    const b = counterContours(Object.values(raised.furniture), 20);
    expect(b.notes.join(' ')).toMatch(/Разные уровни/);
    expect(new Set(b.pieces.map((p) => p.top)).size).toBe(2);
  });
});

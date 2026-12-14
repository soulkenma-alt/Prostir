// Варианты планировки (29.11.2026): несущие стены и короба — общая основа; перегородки, границы и проёмы — свои у варианта;
// исходная планировка защищена.
import { describe, expect, it } from 'vitest';
import { createProject, defaultOpening, getActiveVariant } from './factory';
import { addOpening } from './items';
import { addPolyline, addWall, moveNodes, rectangleCorners, splitWallAt } from './ops';
import { normalizeProject, serializeProject } from '../io/projectFile';
import type { Project, Variant, WallKind } from './types';
import { baseChanged, newVariant, ownGeometryChange, shareGeometry } from './variants';

const props = (kind: WallKind) => ({ thickness: kind === 'bearing' ? 200 : 100, kind, alignment: 'left' as const, height: 2700 });
const room = (v: Variant, x0: number, x1: number) => addPolyline(v, rectangleCorners({ x: x0, y: 0 }, { x: x1, y: 3000 }).map((point) => ({ point })), true, props('bearing'));
const withV = (p: Project, v: Variant): Project => ({ ...p, variants: p.variants.map((x) => (x.id === v.id ? v : x)) });
const kinds = (v: Variant, k: WallKind) => Object.values(v.walls).filter((w) => w.kind === k).length;
const horiz = (v: Variant, y: number) => Object.values(v.walls).find((w) => w.kind === 'bearing' && v.nodes[w.startNodeId].y === y && v.nodes[w.endNodeId].y === y)!;
const vert = (v: Variant, x: number) => Object.values(v.walls).find((w) => w.kind === 'bearing' && v.nodes[w.startNodeId].x === x && v.nodes[w.endNodeId].x === x)!;
const shiftWall = (v: Variant, id: string, dx: number, dy: number) => {
  const w = v.walls[id];
  const m = (n: string) => ({ x: v.nodes[n].x + dx, y: v.nodes[n].y + dy });
  return moveNodes(v, { [w.startNodeId]: m(w.startNodeId), [w.endNodeId]: m(w.endNodeId) });
};
const openingAt = (v: Variant) => {
  const o = Object.values(v.openings)[0];
  const w = v.walls[o.wallId];
  const s = v.nodes[w.startNodeId];
  const e = v.nodes[w.endNodeId];
  const L = Math.hypot(e.x - s.x, e.y - s.y);
  return { x: s.x + ((e.x - s.x) / L) * o.offset, y: s.y + ((e.y - s.y) / L) * o.offset };
};

function twoVariants() {
  let p = createProject();
  const a = room(getActiveVariant(p), 0, 6000);
  p = withV(p, a);
  const b = newVariant(p, 'Вариант 2');
  p = { ...p, variants: [...p.variants, b] };
  return { p, a, b };
}

describe('несущие — общая основа, перегородки и проёмы — свои', () => {
  it('перегородка в варианте A не появляется в B; B не пересобирается', () => {
    const { p, a, b } = twoVariants();
    const a2 = addWall(a, { point: { x: 3000, y: 0 } }, { point: { x: 3000, y: 3000 } }, props('partition'));
    const out = shareGeometry(withV(p, a2), a.id, a);
    const b2 = out.variants.find((x) => x.id === b.id)!;
    expect(kinds(a2, 'partition')).toBe(1);
    expect(kinds(b2, 'partition')).toBe(0);
    // примыкание делит несущие стены — форма основы та же: тот же контур, тот же периметр
    const perim = (v: Variant) => Object.values(v.walls).filter((w) => w.kind === 'bearing').reduce((s, w) => s + Math.hypot(v.nodes[w.endNodeId].x - v.nodes[w.startNodeId].x, v.nodes[w.endNodeId].y - v.nodes[w.startNodeId].y), 0);
    expect(perim(b2)).toBeCloseTo(perim(b), 6);
  });

  it('правка, не затрагивающая основу (переименование, мебель, перегородки без примыкания), не трогает другие варианты', () => {
    const { p, a, b } = twoVariants();
    const a2 = { ...a, name: 'Другое имя' };
    const pa = withV(p, a2);
    expect(shareGeometry(pa, a.id, a)).toBe(pa);
    const free = addWall(a, { point: { x: 1000, y: 1000 } }, { point: { x: 2000, y: 1000 } }, props('partition'));
    expect(baseChanged(a, free)).toBe(false);
    expect(shareGeometry(withV(p, free), a.id, a).variants.find((x) => x.id === b.id)).toBe(b);
  });

  it('проём в несущей стене варианта A — только в A', () => {
    const { p, a, b } = twoVariants();
    const a2 = addOpening(a, { ...defaultOpening('passage'), wallId: horiz(a, 0).id, offset: 1500 }).variant;
    const out = shareGeometry(withV(p, a2), a.id, a);
    expect(Object.keys(a2.openings)).toHaveLength(1);
    expect(Object.keys(out.variants.find((x) => x.id === b.id)!.openings)).toHaveLength(0);
  });

  it('перенос несущей стены в A переходит в B; перегородка и окно B остаются', () => {
    let { p, a, b } = twoVariants();
    let bb = addWall(b, { point: { x: 2000, y: 0 } }, { point: { x: 2000, y: 3000 } }, props('partition'));
    bb = addOpening(bb, { ...defaultOpening('window'), wallId: vert(bb, 0).id, offset: 1500 }).variant;
    p = shareGeometry({ ...withV(p, bb), activeVariantId: bb.id }, bb.id, b);
    a = p.variants.find((x) => x.id === a.id)!;
    expect(kinds(a, 'partition')).toBe(0);
    expect(Object.keys(a.openings)).toHaveLength(0);
    // в A сдвигаем правую несущую стену на 500 вправо
    const a2 = shiftWall(a, vert(a, 6000).id, 500, 0);
    expect(baseChanged(a, a2)).toBe(true);
    const out = shareGeometry({ ...withV(p, a2), activeVariantId: a2.id }, a2.id, a);
    const b2 = out.variants.find((x) => x.id === bb.id)!;
    const xs = Object.values(b2.walls).filter((w) => w.kind === 'bearing').flatMap((w) => [b2.nodes[w.startNodeId].x, b2.nodes[w.endNodeId].x]);
    expect(Math.max(...xs)).toBe(6500);
    expect(kinds(b2, 'partition')).toBe(1);
    expect(Object.keys(b2.openings)).toHaveLength(1);
  });

  it('несущую стену разделили в A — окно B на ней не теряется и стоит на том же месте', () => {
    let { p, a, b } = twoVariants();
    const bb = addOpening(b, { ...defaultOpening('window'), wallId: horiz(b, 0).id, offset: 4500 }).variant;
    p = withV(p, bb);
    const before = openingAt(bb);
    const a2 = splitWallAt(a, horiz(a, 0).id, { x: 2000, y: 0 }).variant;
    const out = shareGeometry(withV(p, a2), a.id, a);
    const b2 = out.variants.find((x) => x.id === b.id)!;
    expect(Object.keys(b2.openings)).toHaveLength(1);
    expect(b2.walls[Object.values(b2.openings)[0].wallId]).toBeDefined();
    const after = openingAt(b2);
    expect(after.x).toBeCloseTo(before.x, 3);
    expect(after.y).toBeCloseTo(before.y, 3);
  });
});

describe('защита исходной планировки', () => {
  it('ownGeometryChange: несущие — можно, перегородка и проём — нельзя', () => {
    const { a } = twoVariants();
    expect(ownGeometryChange(a, shiftWall(a, vert(a, 6000).id, 400, 0))).toBeNull();
    expect(ownGeometryChange(a, addWall(a, { point: { x: 3000, y: 0 } }, { point: { x: 3000, y: 3000 } }, props('partition')))).toBe('перегородки и границы');
    const withDoor = addOpening(a, { ...defaultOpening('door'), wallId: horiz(a, 0).id, offset: 1000 }).variant;
    expect(ownGeometryChange(a, withDoor)).toBe('проёмы');
    // проём едет вместе с несущей стеной — это не правка проёма
    expect(ownGeometryChange(withDoor, shiftWall(withDoor, horiz(withDoor, 0).id, 0, -100))).toBeNull();
    const o = Object.values(withDoor.openings)[0];
    expect(ownGeometryChange(withDoor, { ...withDoor, openings: { [o.id]: { ...o, offset: 1500 } } })).toBe('проёмы');
  });

  it('перегородка, примкнувшая к грани несущей, едет за ней — это не правка перегородки', () => {
    const { a } = twoVariants();
    // перегородка от верхней стены вниз до середины комнаты, нижний конец свободный
    const withPart = addWall(a, { point: { x: 3000, y: 0 } }, { point: { x: 3000, y: 1500 } }, props('partition'));
    expect(kinds(withPart, 'partition')).toBe(1);
    expect(ownGeometryChange(withPart, shiftWall(withPart, vert(withPart, 6000).id, 300, 0))).toBeNull();
  });

  it('отметка исходной сохраняется в файле; ссылка на несуществующий вариант отбрасывается', () => {
    const { p, a } = twoVariants();
    expect(normalizeProject(JSON.parse(serializeProject({ ...p, baselineVariantId: a.id }))).baselineVariantId).toBe(a.id);
    expect(normalizeProject(JSON.parse(serializeProject({ ...p, baselineVariantId: 'нет-такого' }))).baselineVariantId).toBeUndefined();
    expect(normalizeProject(JSON.parse(serializeProject(p))).baselineVariantId).toBeUndefined();
  });
});

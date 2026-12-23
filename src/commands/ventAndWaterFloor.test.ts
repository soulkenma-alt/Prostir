// Замечание 23.12.2026 «не хватает труб»: вытяжка и вентилятор — к вентканалу, кондиционер — к наружному блоку и сливу, водяной тёплый пол.
import { describe, expect, it } from 'vitest';
import { heatGroupPower, heatLabel, heatLayout } from '../geometry/eng/heating';
import { layPipes, pipeStatus } from '../geometry/eng/pipes';
import { buildGoods } from '../geometry/finish/estimateGoods';
import { addPoints, makePoint, wallHostAt } from '../model/eng';
import { createProject, createVariant, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners } from '../model/ops';
import type { HeatZone, Variant } from '../model/types';
import { useEditor } from '../store/editor';
import { setHeatKind } from './heatActions';
import { pipesFor } from './pipeActions';

const wall = (v: Variant, id: string, type: string, x: number, h: number): Variant => {
  const at = wallHostAt(v, { x, y: 0 }, 100)!;
  return addPoints(v, [{ ...makePoint(type, at.pos, 0, at.host, h, false), id }]);
};
const free = (v: Variant, id: string, type: string, x: number, y: number): Variant => addPoints(v, [{ ...makePoint(type, { x, y }, 0, null, 0, true), id }]);
const room = () =>
  addPolyline(
    createVariant(),
    rectangleCorners({ x: 0, y: 0 }, { x: 6000, y: 4000 }).map((point) => ({ point })),
    true,
    { thickness: 300, kind: 'bearing', alignment: 'right', height: 2700 },
  );
const zone = (more: Partial<HeatZone> = {}): HeatZone => ({ id: 'Z', at: { x: 3000, y: 2000 }, kind: 'water', power: 80, cablePower: 18, matWidth: 500, wallGap: 100, objGap: 50, ...more });
const settings = createProject().settings;

describe('вентиляция', () => {
  const v = wall(wall(wall(room(), 'H', 'ventHood', 1500, 2200), 'F', 'fan', 3000, 2300), 'D', 'ventDuct', 5500, 2400);
  it('вытяжка и вентилятор ведутся к вентканалу под потолком', () => {
    const next = layPipes(v, 'vent')!;
    const rs = Object.values(next.routes);
    expect(rs.length).toBeGreaterThan(0);
    expect(rs.every((r) => r.system === 'vent' && r.level === 'ceiling')).toBe(true);
    const ends = new Set(rs.flatMap((r) => r.attach));
    for (const id of ['H', 'F', 'D']) expect(ends.has(id)).toBe(true);
    expect(pipeStatus(next).find((r) => r.system === 'vent')!.left).toBe(0);
  });
  it('у простого вывода есть своя кнопка труб', () => {
    expect(pipesFor(v.points.H, v)).toEqual(['vent']);
  });
});

describe('кондиционер', () => {
  const v = free(wall(wall(room(), 'A', 'ac', 1500, 2300), 'O', 'acOutdoor', 5000, 1500), 'K', 'riserDrain', 5800, 3800);
  it('медная трасса — к наружному блоку, конденсат — в канализацию', () => {
    expect([...pipesFor(v.points.A, v)].sort()).toEqual(['drain', 'freon']);
    const f = Object.values(layPipes(v, 'freon')!.routes);
    expect(f).toHaveLength(1);
    expect(f[0].attach).toEqual(expect.arrayContaining(['A', 'O']));
    expect(Object.values(layPipes(v, 'drain')!.routes)[0].attach).toEqual(expect.arrayContaining(['A', 'K']));
  });
  it('каждому внутреннему блоку — своя трасса', () => {
    expect(Object.values(layPipes(wall(v, 'B', 'ac', 3500, 2300), 'freon')!.routes)).toHaveLength(2);
  });
});

describe('водяной тёплый пол', () => {
  it('трубы доходят до коллектора; без него — труб к нему нет', () => {
    const v = { ...free(room(), 'M', 'heatManifold', 5800, 200), heating: { Z: zone() } };
    const L = heatLayout(v, v.heating.Z);
    expect(L.source?.id).toBe('M');
    expect(L.leads).toHaveLength(2);
    expect(L.step).toBe(150);
    expect(heatLabel(v, v.heating.Z)).toContain('труба');
    const alone = heatLayout({ ...room(), heating: { Z: zone() } }, zone());
    expect(alone.source ?? null).toBeNull();
    expect(alone.leads).toHaveLength(0);
    expect(L.cableLength).toBeGreaterThan(alone.cableLength);
  });
  it('электричество не тратит, в смете — труба метрами, маты — м²', () => {
    const v = { ...room(), groups: {}, heating: { Z: zone({ groupId: 'G' }) } };
    expect(heatGroupPower(v, 'G')).toBe(0);
    expect(heatGroupPower({ ...v, heating: { Z: zone({ groupId: 'G', kind: 'cable', power: 120 }) } }, 'G')).toBeGreaterThan(0);
    const row = buildGoods(v, settings).rows.find((r) => r.target === 'heat')!;
    expect(row.unit).toBe('м');
    expect(buildGoods({ ...v, heating: { Z: zone({ kind: 'mat' }) } }, settings).rows.find((r) => r.target === 'heat')!.unit).toBe('м²');
    expect(row.section).toBe('plumbing');
  });
  it('смена вида: вода и обратно — мощность подходящая', () => {
    const p = createProject();
    useEditor.setState({ project: { ...p, variants: [{ ...room(), id: p.variants[0].id, heating: { Z: zone({ kind: 'mat', power: 120 }) } }] }, past: [], future: [] });
    const z = () => getActiveVariant(useEditor.getState().project).heating!.Z;
    setHeatKind('Z', 'water');
    expect([z().kind, z().power]).toEqual(['water', 80]);
    setHeatKind('Z', 'mat');
    expect(z().power).toBeGreaterThanOrEqual(120);
  });
});

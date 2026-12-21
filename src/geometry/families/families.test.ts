import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../model/catalog';
import { furnitureFromCatalog } from '../../model/items';
import type { FurnitureItem, Point } from '../../model/types';
import { furniturePieces } from '../furniture/furnitureShape';
import { allFamilies, applyConfig, configLoses, configModified, ctxOf, paramGeom, paramOf, withState, withValue } from './index';

const convex = (poly: Point[]) => {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const c = poly[(i + 2) % poly.length];
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cr) < 1e-6) continue;
    if (sign === 0) sign = Math.sign(cr);
    else if (Math.sign(cr) !== sign) return false;
  }
  return true;
};

const paramCards = CATALOG.filter((c) => c.param);
const itemOf = (type: string): FurnitureItem => furnitureFromCatalog(CATALOG.find((c) => c.type === type)!, { x: 0, y: 0 });

describe('параметрическая мебель: каждая карточка и конфигурация строится', () => {
  it('у карточек каталога семейство зарегистрировано', () => {
    for (const c of paramCards) expect(paramOf({ type: c.type }), c.type).not.toBeNull();
  });
  for (const fam of allFamilies()) {
    for (const cfg of fam.configs) {
      it(`${fam.name}: ${cfg.name}`, () => {
        const base: FurnitureItem = { id: 't', type: 'x', name: fam.name, x: 0, y: 0, rotation: 0, width: 1000, depth: 1000, height: 1000, elevation: 0, clearance: 0, param: { family: fam.id, config: cfg.id, v: {} } };
        const f = { ...base, ...applyConfig(base.param!, cfg) } as FurnitureItem;
        const g = paramGeom(f)!;
        expect(g).not.toBeNull();
        expect(g.parts.length).toBeGreaterThan(0);
        expect(g.outline.length).toBeGreaterThan(0);
        for (const o of g.outline) expect(convex(o), `${fam.id}/${cfg.id} контур выпуклый`).toBe(true);
        for (const p of g.parts) {
          expect(p.z1).toBeGreaterThan(p.z0);
          expect(Number.isFinite(p.poly[0].x)).toBe(true);
        }
        // детали в габарите Ш×Г×В (кроме выдвинутого/разложенного и ниши за спинкой)
        const out = g.parts.filter((p) => !/niche|tap|spout|flush|led|wheel|ladder|rung|step|handle|pillow|blanket|^bar$/.test(p.key) && (p.poly.some((q) => Math.abs(q.x) > f.width / 2 + 1 || Math.abs(q.y) > f.depth / 2 + 1) || p.z0 < -1 || p.z1 > f.height + 1)).map((p) => `${p.key} x${Math.round(Math.max(...p.poly.map((q) => Math.abs(q.x))) - f.width / 2)} y${Math.round(Math.max(...p.poly.map((q) => Math.abs(q.y))) - f.depth / 2)} z${Math.round(p.z0)}..${Math.round(p.z1 - f.height)}`);
        expect(out, `${fam.id}/${cfg.id}`).toEqual([]);
        // все состояния механизмов строятся
        for (const st of fam.states ?? []) for (const o of st.options) expect(paramGeom({ ...f, param: withState(f.param!, st.key, o.id) })).not.toBeNull();
      });
    }
  }
});

describe('параметры, конфигурации, элементы', () => {
  it('значение, равное конфигурации, не хранится; своё — «изменено вручную»', () => {
    const f = itemOf('sofa');
    const spec = paramOf(f)!;
    expect(configModified(spec)).toBe(false);
    const s2 = withValue(spec, 'arms', 'left');
    expect(s2.v.arms).toBe('left');
    expect(configModified(s2)).toBe(true);
    expect(withValue(s2, 'arms', 'both').v.arms).toBeUndefined();
  });
  it('смена конфигурации сохраняет материалы и спрашивает о потере своих значений', () => {
    const f = itemOf('sofa');
    let spec = withValue(paramOf(f)!, 'cover', 'velvet-terra');
    spec = withValue(spec, 'shape', 'radius');
    const corner = ctxOf(f)!.fam.configs.find((c) => c.id === 'corner')!;
    expect(configLoses(spec, corner)).toContain('shape');
    const patch = applyConfig(spec, corner);
    expect(patch.param!.v.cover).toBe('velvet-terra');
    expect(patch.param!.config).toBe('corner');
    expect(patch.width).toBe(2600);
  });
  it('материал отдельной подушки не меняет остальные', () => {
    const f = itemOf('sofa');
    const spec = withValue(paramOf(f)!, 'cushionLook', '#ff0000', 'seat:1');
    const g = paramGeom({ ...f, param: spec })!;
    const seats = g.parts.filter((p) => p.key.startsWith('seat:'));
    expect(seats.find((p) => p.key === 'seat:1')!.color).toBe('#ff0000');
    expect(seats.filter((p) => p.color === '#ff0000')).toHaveLength(1);
  });
  it('кровать: матрас считается из габарита, выбор матраса меняет ширину', () => {
    const f = itemOf('bed160');
    const c = ctxOf(f)!;
    expect(c.n('mattressW')).toBe(1600);
    expect(c.n('mattressL')).toBe(2000);
    expect(c.fam.sizeFor!(c, 'mattressW', 1400)).toEqual({ width: 1500, depth: 2110 });
  });
  it('старые карточки (bed160, sofa240, cornerSofa) — та же модель, габарит прежний', () => {
    for (const t of ['bed160', 'bed90', 'sofa240', 'sofaSmall', 'cornerSofa']) {
      const f = itemOf(t);
      expect(paramOf(f), t).not.toBeNull();
      const pcs = furniturePieces(f);
      const xs = pcs.flat().map((p) => p.x);
      const ys = pcs.flat().map((p) => p.y);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(f.width, 0);
      expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(f.depth, 0);
    }
  });
});

describe('состояния и зоны трансформации', () => {
  it('диван-кровать: сложен — зона разложения отдельно, разложен — контур длиннее', () => {
    const f = itemOf('sofa.bed');
    const g = paramGeom(f)!;
    const z = g.motion.find((m) => m.kind === 'unfold')!;
    expect(z.active).toBe(false);
    const open = { ...f, param: withState(paramOf(f)!, 'unfold', 'unfolded') };
    const go = paramGeom(open)!;
    const maxY = (gg: typeof g) => Math.max(...gg.outline.flat().map((p) => p.y));
    expect(maxY(go)).toBeGreaterThan(maxY(g) + 300);
  });
  it('кровать с ящиками: выдвинутые ящики входят в контур', () => {
    const f = itemOf('bed.drawers');
    const closed = paramGeom(f)!;
    expect(closed.motion.filter((m) => m.kind === 'drawer').length).toBeGreaterThan(0);
    const open = paramGeom({ ...f, param: withState(paramOf(f)!, 'drawers', 'open') })!;
    expect(open.outline.length).toBeGreaterThan(closed.outline.length);
  });
  it('Г-образный диван: контур из двух частей, угол справа — зеркально', () => {
    const f = itemOf('cornerSofa');
    const l = paramGeom(f)!.outline;
    expect(l).toHaveLength(2);
    const r = paramGeom({ ...f, param: withValue(paramOf(f)!, 'cornerSide', 'right') })!.outline;
    const minX = (o: Point[][]) => Math.min(...o[1].map((p) => p.x));
    expect(minX(l)).toBeCloseTo(-f.width / 2, 0);
    expect(minX(r)).toBeGreaterThan(0);
  });
  it('радиусный диван: контур — дуга, середина спереди свободна', () => {
    const f = itemOf('sofa.radius');
    const pcs = furniturePieces(f);
    const inside = (p: Point) => pcs.some((poly) => poly.every((a, i) => {
      const b = poly[(i + 1) % poly.length];
      return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= -1e-6;
    }) || poly.every((a, i) => {
      const b = poly[(i + 1) % poly.length];
      return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) <= 1e-6;
    }));
    expect(inside({ x: 0, y: f.depth / 2 - 50 })).toBe(false);
    expect(inside({ x: 0, y: -f.depth / 2 + 100 })).toBe(true);
  });
});

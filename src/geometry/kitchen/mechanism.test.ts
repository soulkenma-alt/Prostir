// Этап F: угловые механизмы — совместимость, ось/траектория, сторона доступа, паспорт и статус, ход против соседей,
// замена механизма без изменения размеров и с одной командой истории.
import { beforeEach, describe, expect, it } from 'vitest';
import { cabinetOf, withCornerSide, type CabinetSpec } from '../../model/cabinet';
import { CATALOG } from '../../model/catalog';
import { mechanismCompat, mechanismStatus, type CornerMechanism } from '../../model/cornerMechanism';
import { createProject, getActiveVariant } from '../../model/factory';
import type { FurnitureItem } from '../../model/types';
import { parseProjectText, serializeProject } from '../../io/projectFile';
import { commitVariant, loadProject, redo, undo, useEditor } from '../../store/editor';
import { setAccessSide, setMechanism, updatePassport } from '../../commands/mechanismActions';
import { cabinetParts, CLOSED } from '../furniture/cabinetParts';
import { furniturePieces } from '../furniture/furnitureShape';
import { accessSide, mechanismGeom, mechanismMoving } from './mechanism';
import { mechanismItemIssues } from './mechanismChecks';
import { signedArea } from '../polygon';
import polygonClipping, { type Polygon } from 'polygon-clipping';

const item = (type: string, p: Partial<FurnitureItem> = {}): FurnitureItem => {
  const e = CATALOG.find((x) => x.type === type)!;
  return { id: 'f', type, name: e.name, x: 0, y: 0, rotation: 0, width: e.width, depth: e.depth, height: e.height, elevation: e.elevation, tier: e.tier ?? 'lower', clearance: 0, ...p } as FurnitureItem;
};
const withMech = (f: FurnitureItem, m: CornerMechanism): FurnitureItem => ({ ...f, cabinet: { ...cabinetOf(f)!, mechanism: m } });

describe('F01: карусель в Г-образном угловом', () => {
  const f = withMech(item('kitchen-corner'), { kind: 'carousel', levels: 2 });
  it('ось у внутреннего угла, радиус в пределах корпуса, полки 3/4 круга вместо Г-полок', () => {
    const c = f.cabinet!;
    const g = mechanismGeom(f, c)!;
    expect(g.conflicts).toEqual([]);
    expect(g.radius!).toBeGreaterThan(150);
    // ось — у вершины выемки (передний внутренний угол корпуса)
    const body = cabinetParts(f, { ...c, mechanism: undefined }).find((p) => p.key === 'body:bottom')!;
    expect(body.poly.some((q) => Math.hypot(q.x - g.axis!.x, q.y - g.axis!.y) < 1)).toBe(true);
    const parts = cabinetParts(f, c);
    expect(parts.some((p) => p.role === 'shelf')).toBe(false);
    const shelves = parts.filter((p) => p.key.startsWith('mech:shelf'));
    expect(shelves).toHaveLength(2);
    // закрыто: полка целиком в контуре корпуса (по дну, с допуском)
    const ring = (p: { x: number; y: number }[]): Polygon => [[...p.map((q) => [q.x, q.y] as [number, number]), [p[0].x, p[0].y]]];
    const outside = polygonClipping.difference(ring(shelves[0].poly), ring(body.poly));
    const area = outside.reduce((s2, poly) => s2 + Math.abs(signedArea(poly[0].slice(0, -1).map(([x, y]) => ({ x, y })))), 0);
    expect(area).toBeLessThan(10);
    // открыто: полка повёрнута (вырез переместился)
    const open = cabinetParts(f, c, { ...CLOSED, doorAngle: 90 }).find((p) => p.key === 'mech:shelf0')!;
    expect(open.poly).not.toEqual(shelves[0].poly);
  });
  it('в «слепой угол» карусель не ставится — с причиной; в Г-образный LeMans не ставится', () => {
    expect(mechanismCompat('carousel', cabinetOf(item('kitchen-corner-blind'))!)).toMatch(/LeMans|Magic/);
    expect(mechanismCompat('lemans', cabinetOf(item('kitchen-corner'))!)).toMatch(/слепой угол/);
    expect(mechanismCompat('carousel', cabinetOf(item('kitchen-cabinet'))!)).toMatch(/не угловой/);
  });
  it('диагональный: полный круг внутри контура', () => {
    const d = withMech(item('kitchen-tall-corner'), { kind: 'carousel', levels: 4 });
    const g = mechanismGeom(d, d.cabinet!)!;
    expect(g.conflicts).toEqual([]);
    expect(g.quarter).toBe(false);
    expect(g.radius!).toBeGreaterThan(200);
  });
});

describe('F02: LeMans — сторона доступа', () => {
  it('проём и задние полки меняются вместе со стороной; дверь перевешивается', () => {
    const f = withMech(item('kitchen-corner-blind'), { kind: 'lemans', levels: 2 });
    const c = f.cabinet!;
    expect(accessSide(c)).toBe('right');
    const g = mechanismGeom(f, c)!;
    expect(g.opening!.x0).toBeGreaterThan(0);
    expect(g.blind!.x1).toBeLessThan(g.opening!.x0);
    const c2: CabinetSpec = withCornerSide(c, 'right');
    expect(accessSide(c2)).toBe('left');
    const g2 = mechanismGeom(f, c2)!;
    expect(g2.opening!.x1).toBeLessThan(0);
    expect(c2.mechanism).toEqual(c.mechanism);
    // задние полки к концу хода приезжают в проём своей стороны
    const back = mechanismMoving(g2, 1).find((p) => p.key === 'mech:back0')!;
    expect(Math.max(...back.poly.map((q) => q.x))).toBeLessThanOrEqual(g2.opening!.x1 + 0.5);
    const door = c2.sections.find((s) => s.front === 'doors')!;
    expect(door.opening).toBe('left');
  });
});

describe('F03: Magic Corner в узком проёме', () => {
  it('паспорт требует проём шире — конфликт, механизм не рисуется, полки на месте', () => {
    const f = withMech(item('kitchen-corner-blind'), { kind: 'magic', levels: 2, passport: { openingMin: 600 } });
    const g = mechanismGeom(f, f.cabinet!)!;
    expect(g.conflicts.join(' ')).toMatch(/Ширина проёма .* меньше нужного по паспорту \(600 мм\)/);
    const parts = cabinetParts(f, f.cabinet!);
    expect(parts.some((p) => p.key.startsWith('mech:'))).toBe(false);
    expect(parts.some((p) => p.role === 'shelf')).toBe(true);
    const iss = mechanismItemIssues(f, []);
    expect(iss.some((x) => x.level === 'critical' && /не работает и не показан/.test(x.text))).toBe(true);
  });
});

describe('F04: без паспорта — «монтаж не подтверждён»', () => {
  it('статус и замечание; сверенный паспорт — без замечания', () => {
    const f = withMech(item('kitchen-corner'), { kind: 'carousel', levels: 2 });
    expect(mechanismStatus(f.cabinet!.mechanism!)).toBe('unconfirmed');
    expect(mechanismItemIssues(f, []).map((x) => x.text).join(' ')).toMatch(/монтаж не подтверждён/);
    const ok = withMech(item('kitchen-corner'), { kind: 'carousel', levels: 2, passport: { diameter: 500, confirmed: true } });
    expect(mechanismStatus(ok.cabinet!.mechanism!)).toBe('confirmed');
    expect(mechanismItemIssues(ok, [])).toEqual([]);
    // не сверено — отдельный статус
    const half = withMech(item('kitchen-corner'), { kind: 'carousel', levels: 2, passport: { diameter: 500 } });
    expect(mechanismStatus(half.cabinet!.mechanism!)).toBe('passport');
  });
});

describe('F05: ход механизма против соседнего шкафа', () => {
  it('сосед перед проёмом — конфликт на ходе, не в закрытом положении', () => {
    const f = withMech(item('kitchen-corner-blind', { x: 0, y: 0 }), { kind: 'lemans', levels: 2, passport: { travel: 400 } });
    const g = mechanismGeom(f, f.cabinet!)!;
    const cx = (g.opening!.x0 + g.opening!.x1) / 2;
    // соседний шкаф стоит перед проёмом на расстоянии 200 мм от фасада
    const n = item('kitchen-cabinet', { id: 'n', x: cx, y: f.depth / 2 + 200 + 300, rotation: 180, width: 400, depth: 600 });
    const obstacles = furniturePieces(n).map((poly) => ({ poly, z0: n.elevation, z1: n.elevation + n.height, name: `«${n.name}»`, id: n.id }));
    const iss = mechanismItemIssues(f, obstacles);
    const hit = iss.find((x) => x.key.startsWith('mech-hit'))!;
    expect(hit.level).toBe('critical');
    expect(hit.text).toMatch(/на половине хода|при полном открывании/);
    expect(hit.ids).toContain('n');
    // сосед дальше вылета — конфликта нет
    const far = { ...n, y: f.depth / 2 + 600 + 300 };
    const iss2 = mechanismItemIssues(f, furniturePieces(far).map((poly) => ({ poly, z0: 0, z1: 900, name: 'сосед', id: 'n' })));
    expect(iss2.some((x) => x.key.startsWith('mech-hit'))).toBe(false);
  });
});

describe('F06: замена механизма командой', () => {
  const v = () => getActiveVariant(useEditor.getState().project);
  beforeEach(() => {
    loadProject(createProject());
    const blind = item('kitchen-corner-blind', { id: 'b', x: 1000, y: 1000 });
    const corner = item('kitchen-corner', { id: 'l', x: 3000, y: 1000 });
    const cb = cabinetOf(blind)!;
    const locked: FurnitureItem = { ...blind, cabinet: { ...cb, sections: cb.sections.map((s) => ({ ...s, widthLock: true })) } };
    commitVariant('шкафы', { ...v(), furniture: { b: locked, l: { ...corner, cabinet: cabinetOf(corner)! } } });
  });
  it('совместимый ставится одной командой, размеры и замки те же; Ctrl+Z / Ctrl+Y; сохранение', () => {
    const before = v().furniture.b;
    setMechanism('b', 'magic');
    const after = v().furniture.b;
    expect(after.cabinet!.mechanism?.kind).toBe('magic');
    expect([after.width, after.depth, after.height]).toEqual([before.width, before.depth, before.height]);
    expect(after.cabinet!.sections.map((s) => [s.width, s.widthLock, s.front])).toEqual(before.cabinet!.sections.map((s) => [s.width, s.widthLock, s.front]));
    updatePassport('b', { maker: 'Пример', openingMin: 400 });
    setAccessSide('b', 'left');
    expect(accessSide(v().furniture.b.cabinet!)).toBe('left');
    const text = serializeProject(useEditor.getState().project);
    const loaded = getActiveVariant(parseProjectText(text)).furniture.b.cabinet!;
    expect(loaded.mechanism).toEqual({ kind: 'magic', levels: 2, passport: { maker: 'Пример', openingMin: 400 } });
    undo();
    undo();
    undo();
    expect(v().furniture.b.cabinet!.mechanism).toBeUndefined();
    redo();
    expect(v().furniture.b.cabinet!.mechanism?.kind).toBe('magic');
  });
  it('несовместимый не применяется, шкаф не меняется, сообщение с причиной', () => {
    const before = v().furniture.l;
    setMechanism('l', 'magic');
    expect(v().furniture.l).toBe(before);
    expect(useEditor.getState().message?.text ?? '').toMatch(/Нельзя поставить .*слепой угол/);
  });
});

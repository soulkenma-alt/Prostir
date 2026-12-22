import { describe, expect, it } from 'vitest';
import { createVariant } from '../../model/factory';
import { addPolyline, addWall, fixDiagnostic, rectangleCorners, type WallProps } from '../../model/ops';
import type { Variant } from '../../model/types';
import { getDerived } from '../derived';
import { diagnose } from './diagnostics';

const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 };
const P = (x: number, y: number) => ({ point: { x, y } });
// П-образная ломаная и отдельная стена, конец которой не дотянут до угла на gap мм
const open = (gap: number): Variant => {
  const v = addPolyline(createVariant(), [P(0, 3000), P(0, 0), P(4000, 0), P(4000, 3000)], false, partition);
  return addWall(v, P(4000, 3000), P(gap, 3000), partition);
};

describe('диагностика стен', () => {
  it('замкнутая комната — без замечаний', () => {
    const v = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, partition);
    expect(diagnose(v)).toEqual([]);
  });

  it('микрозазор 12 мм: «Соединить» — комната замкнулась', () => {
    const v = open(12);
    expect(getDerived(v).rooms).toHaveLength(0);
    const d = diagnose(v);
    expect(d.map((x) => x.kind)).toEqual(['gap']);
    const fixed = fixDiagnostic(v, d[0]);
    expect(diagnose(fixed)).toEqual([]);
    expect(getDerived(fixed).rooms).toHaveLength(1);
  });

  it('разрыв 150 мм — «разрыв», 1000 мм — висящие концы', () => {
    expect(diagnose(open(150)).map((x) => x.kind)).toContain('break');
    const far = diagnose(open(1000));
    expect(far.every((x) => x.kind === 'dangling')).toBe(true);
  });

  it('висящий конец: «Довести до стены» делает Т-стык', () => {
    let v = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, partition);
    v = addWall(v, P(2000, 0), P(2000, 2000), { ...partition, alignment: 'center' });
    const d = diagnose(v);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ kind: 'dangling', fix: 'Довести до стены' });
    const fixed = fixDiagnostic(v, d[0]);
    expect(getDerived(fixed).rooms).toHaveLength(2);
    expect(diagnose(fixed)).toEqual([]);
  });

  it('стена нарисована дважды — «Удалить лишнюю»', () => {
    let v = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, partition);
    // поверх верхней стены — её кусок, с той же стороной толщины, без общих узлов
    const top = Object.values(v.walls).find((w) => v.nodes[w.startNodeId].y === 0 && v.nodes[w.endNodeId].y === 0)!;
    const ids = Object.keys(v.walls);
    v = { ...v, nodes: { ...v.nodes, x1: { id: 'x1', x: 1000, y: 0 }, x2: { id: 'x2', x: 2500, y: 0 } }, walls: { ...v.walls, dup: { ...top, id: 'dup', startNodeId: 'x1', endNodeId: 'x2' } } };
    const d = diagnose(v).filter((x) => x.kind === 'duplicate');
    expect(d).toHaveLength(1);
    expect(d[0].removeWallId).toBe('dup');
    const fixed = fixDiagnostic(v, d[0]);
    expect(Object.keys(fixed.walls).sort()).toEqual(ids.sort());
  });
});

describe('крошечная стена', () => {
  it('стена короче 5 мм — «Удалить», висящими её концы не считаются', () => {
    const base = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, partition);
    // обрывок в 1 мм (так получается после правок; инструмент такую стену не нарисует)
    const v: Variant = {
      ...base,
      nodes: { ...base.nodes, t1: { id: 't1', x: 2000, y: 1000 }, t2: { id: 't2', x: 2001, y: 1000 } },
      walls: { ...base.walls, tw: { id: 'tw', startNodeId: 't1', endNodeId: 't2', ...partition } },
    };
    const d = diagnose(v);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ kind: 'tiny', fix: 'Удалить' });
    expect(diagnose(fixDiagnostic(v, d[0]))).toHaveLength(0);
  });
});

describe('сдвинутые стены соседних комнат', () => {
  it('налезают со сдвигом 20 мм — не пара, «Совместить» делает общую стену', async () => {
    const { wallPairs } = await import('./pairs');
    const { alignShiftedChecked } = await import('../../model/ops');
    const { lockedCorners } = await import('./corners');
    const rect = (v: Variant, x0: number, x1: number) => addPolyline(v, rectangleCorners({ x: x0, y: 0 }, { x: x1, y: 3000 }).map((point) => ({ point })), true, partition);
    // правая стена первой комнаты (тело 4000…4100) и левая второй (тело 3980…4080)
    const v = rect(rect(createVariant(), 0, 4000), 4080, 8000);
    const d = diagnose(v).filter((x) => x.kind === 'shifted');
    expect(d.length).toBe(1);
    expect(d[0].message).toMatch(/20 мм/);
    expect(wallPairs(v).length).toBe(0);
    const r = alignShiftedChecked(v, d[0], lockedCorners(v, true));
    expect(r.error).toBeUndefined();
    expect(diagnose(r.variant).filter((x) => x.kind === 'shifted')).toEqual([]);
    expect(wallPairs(r.variant).length).toBe(1);
  });
});

// ТЗ v2 §14: локальный треугольник предупреждения — в центре проблемной области, попадание кликом.
import { describe, expect, it } from 'vitest';
import { hitMark, hitWarningMark, warningAnchor, warningMarks, type PlanWarning } from './clearance';

const w = (key: string, level: 'critical' | 'note', polygon?: { x: number; y: number }[]): PlanWarning => ({ key, kind: 'cabinet', message: key, furnitureIds: [], level, polygon });

describe('локальные треугольники предупреждений', () => {
  it('якорь — центр области; нет места — нет треугольника', () => {
    expect(
      warningAnchor(
        w('a', 'note', [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 50 },
          { x: 0, y: 50 },
        ]),
      ),
    ).toEqual({ x: 50, y: 25 });
    expect(
      warningAnchor({
        line: [
          { x: 0, y: 0 },
          { x: 0, y: 200 },
        ],
      }),
    ).toEqual({ x: 0, y: 100 });
    expect(warningAnchor(w('b', 'note'))).toBeNull();
  });

  it('клик рядом с треугольником находит его, далеко — нет; при равенстве — критичное', () => {
    const sq = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    const list = [w('note', 'note', sq), w('crit', 'critical', sq)];
    expect(hitWarningMark(list, { x: 52, y: 50 }, 20)?.key).toBe('crit');
    expect(hitWarningMark(list, { x: 500, y: 500 }, 20)).toBeNull();
  });

  it('на плане: критичные всегда, замечания — только у выбранного или выбранного в списке; рядом — один значок с числом', () => {
    const at = (x: number, y: number) => [
      { x, y },
      { x: x + 10, y },
      { x: x + 10, y: y + 10 },
      { x, y: y + 10 },
    ];
    const list: PlanWarning[] = [
      { ...w('c1', 'critical', at(0, 0)), furnitureIds: ['a'] },
      { ...w('n1', 'note', at(5, 0)), furnitureIds: ['a'] },
      { ...w('n2', 'note', at(1000, 0)), furnitureIds: ['b'] },
      { ...w('n3', 'note', at(2000, 0)), furnitureIds: ['c'] },
    ];
    // ничего не выбрано — одно критичное
    expect(warningMarks(list, { merge: 50 }).map((m) => m.keys)).toEqual([['c1']]);
    // выбран a — критичное и замечание рядом сливаются (критичное первым)
    const ma = warningMarks(list, { selected: ['a'], merge: 50 });
    expect(ma).toHaveLength(1);
    expect(ma[0].keys).toEqual(['c1', 'n1']);
    expect(ma[0].level).toBe('critical');
    // выбран пункт в списке — его значок отдельно
    expect(warningMarks(list, { focus: 'n3', merge: 50 }).map((m) => m.keys)).toEqual([['c1'], ['n3']]);
    expect(hitMark(warningMarks(list, { focus: 'n3', merge: 50 }), { x: 2005, y: 5 }, 20)?.keys).toEqual(['n3']);
  });
});

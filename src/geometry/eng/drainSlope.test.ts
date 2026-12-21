// Уклон канализации: стояк у начала/конца трассы, высота трубы у сливов, рекомендуемый уклон по диаметру, проверки в ⚠.
import { describe, expect, it } from 'vitest';
import { createVariant, DEFAULT_SETTINGS } from '../../model/factory';
import { addPoints, addRoute, makePoint } from '../../model/eng';
import type { EngRoute, Variant } from '../../model/types';
import { drainIssues, drainProfile, slopeRule } from './drainSlope';
import { getWarnings, passageRule } from '../derived';

const S = DEFAULT_SETTINGS;

function setup(sinkHeight: number, riserAtEnd = false, slope?: number) {
  const riser = makePoint('riserDrain', { x: 0, y: 0 }, 0, null, 0, false);
  const sink = makePoint('drain50', { x: 3000, y: 0 }, 0, null, sinkHeight, false);
  const pts = [
    { x: 0, y: 0 },
    { x: 2000, y: 0 },
    { x: 3000, y: 0 },
  ];
  const attach = [riser.id, null, sink.id];
  const r: EngRoute = {
    id: 'r',
    system: 'drain',
    points: riserAtEnd ? [...pts].reverse() : pts,
    attach: riserAtEnd ? [...attach].reverse() : attach,
    level: 'floor',
    slope,
  };
  let v: Variant = addPoints(createVariant(), [riser, sink]);
  v = addRoute(v, r);
  return { v, r, sink };
}

describe('уклон канализации', () => {
  it('рекомендуемый уклон по диаметру', () => {
    expect(slopeRule(50)).toEqual({ normal: 3, min: 2.5 });
    expect(slopeRule(110)).toEqual({ normal: 2, min: 1.2 });
  });

  it('высота трубы у слива: врезка + уклон × расстояние; стояк у конца — так же', () => {
    for (const end of [false, true]) {
      const { v, r, sink } = setup(500, end);
      const pr = drainProfile(v, r, S)!;
      expect(pr.riser).toBe(end ? 'end' : 'start');
      expect(pr.slope).toBe(3);
      expect(pr.inlet).toBe(S.routeFloorLevel);
      expect(pr.length).toBeCloseTo(3000);
      expect(pr.drop).toBeCloseTo(90);
      const q = pr.points.find((x) => x.id === sink.id)!;
      expect(q.need).toBeCloseTo(S.routeFloorLevel + 90);
      expect(q.ok).toBe(true);
    }
  });

  it('слив ниже трубы — критично; уклон меньше нормы — замечание', () => {
    const low = setup(100);
    const iss = drainIssues(low.v, S);
    expect(iss.find((i) => i.key.startsWith('drain-low'))?.level).toBe('critical');
    const flat = setup(500, false, 1);
    expect(drainIssues(flat.v, S).some((i) => i.key.startsWith('drain-slope') && i.level === 'note')).toBe(true);
    const steep = setup(900, false, 20);
    expect(drainIssues(steep.v, S).some((i) => i.key.startsWith('drain-steep'))).toBe(true);
  });

  it('в списке ⚠ — при настройках трасс в правиле', () => {
    const low = setup(100);
    expect(getWarnings(low.v, passageRule(S)).some((w) => w.key.startsWith('drain-low') && w.line)).toBe(true);
    // не канализация — без профиля
    expect(drainProfile(low.v, { ...low.r, system: 'cold' }, S)).toBeNull();
  });
});

// Мастер кухни: несколько форм сразу (13.12.2026) — подбираются только отмеченные; пустой список — любые.
import { describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import { getDerived } from '../derived';
import { shapeCandidates } from './kitchenSmart';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };

function room() {
  const v = addPolyline(
    getActiveVariant(createProject()),
    rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })),
    true,
    props,
  );
  return { v, r: getDerived(v).rooms[0] };
}

describe('формы кухни', () => {
  it('отмечены Г и П — прямых нет; пусто — все три', () => {
    const { v, r } = room();
    const kinds = (x: Parameters<typeof shapeCandidates>[2]) => new Set(shapeCandidates(v, r, x).map((c) => c.shape));
    expect([...kinds(['L', 'U'])].sort()).toEqual(['L', 'U']);
    expect([...kinds([])].sort()).toEqual(['L', 'U', 'straight']);
    expect([...kinds('straight')]).toEqual(['straight']);
  });
});

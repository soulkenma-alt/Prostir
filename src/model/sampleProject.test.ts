import { describe, expect, it } from 'vitest';
import { getDerived } from '../geometry/derived';
import { getActiveVariant } from './factory';
import { isSampleProject, sampleProject } from './sampleProject';

describe('учебный проект «Кухня + коридор»', () => {
  it('две комнаты с названиями, дверь между ними, окно, входная дверь', () => {
    const p = sampleProject();
    expect(isSampleProject(p)).toBe(true);
    const v = getActiveVariant(p);
    const names = getDerived(v).rooms.map((r) => r.displayName);
    expect(names.some((n) => n.includes('Кухня'))).toBe(true);
    expect(names.some((n) => n.includes('Коридор'))).toBe(true);
    expect(getDerived(v).rooms).toHaveLength(2);
    const ops = Object.values(v.openings);
    expect(ops.filter((o) => o.kind === 'window')).toHaveLength(1);
    expect(ops.filter((o) => o.kind === 'door')).toHaveLength(2);
    expect(ops.every((o) => v.walls[o.wallId])).toBe(true);
  });
});

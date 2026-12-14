import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners } from '../model/ops';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { matches, TOOL_HELP } from './help';
import { LESSONS, snap } from './lessons';

describe('уроки и справка', () => {
  beforeEach(() => loadProject(createProject()));

  it('шаг «нарисовать комнату» засчитывается, когда комната появилась', () => {
    const step = LESSONS.find((l) => l.id === 'room')!.steps[2];
    const base = snap(useEditor.getState());
    expect(step.done!(useEditor.getState(), base)).toBe(false);
    const v = getActiveVariant(useEditor.getState().project);
    commitVariant(
      't',
      addPolyline(
        v,
        rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 4200 }).map((point) => ({ point })),
        true,
        { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 },
      ),
    );
    expect(step.done!(useEditor.getState(), base)).toBe(true);
  });

  it('у каждого инструмента есть справка; поиск без учёта регистра и ё', () => {
    for (const h of Object.values(TOOL_HELP)) expect(h.what.length).toBeGreaterThan(10);
    expect(matches('ЁЛКА стена', 'елка у стены')).toBe(true);
    expect(matches('дверь', 'Окно')).toBe(false);
  });

  it('у уроков уникальные id и есть шаги', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    for (const l of LESSONS) expect(l.steps.length).toBeGreaterThan(0);
  });
});

import { describe, expect, it } from 'vitest';
import { createProject, replaceActiveVariant, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners } from '../model/ops';
import { normalizeProject, parseProjectText, serializeProject } from './projectFile';

describe('файл проекта', () => {
  it('сохранение и открытие дают тот же проект', () => {
    let p = createProject('Тест');
    const pts = rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 4000 });
    const v = addPolyline(
      getActiveVariant(p),
      pts.map((point) => ({ point })),
      true,
      { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 },
    );
    p = replaceActiveVariant(p, v);
    const back = parseProjectText(serializeProject(p));
    expect(back).toEqual(p);
  });

  it('недостающие настройки заполняются по умолчанию', () => {
    const p = createProject();
    const raw = JSON.parse(serializeProject(p));
    delete raw.settings.gridStep;
    delete raw.layers;
    const back = normalizeProject(raw);
    expect(back.settings.gridStep).toBe(100);
    expect(back.layers.walls.visible).toBe(true);
  });

  it('файл более новой версии не открывается', () => {
    const raw = JSON.parse(serializeProject(createProject()));
    raw.formatVersion = 999;
    expect(() => normalizeProject(raw)).toThrow(/более новой/);
  });

  it('чужой JSON не открывается', () => {
    expect(() => parseProjectText('{"foo": 1}')).toThrow();
    expect(() => parseProjectText('не json')).toThrow();
  });
});

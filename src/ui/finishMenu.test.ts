// Боковое меню «Отделки»: 10 разделов с иконками Lucide (без эмодзи), сторона стены по ближней грани, кисть на стене, рамка.
import { describe, expect, it } from 'vitest';
import { FINISH_MENU } from './FinishMenu';
import { WORKSPACE_CATALOGS } from './workspace';

describe('боковое меню «Отделка»', () => {
  it('11 разделов по порядку (с 15.12.2026 — и «Стили»), у каждого иконка-компонент Lucide и описание; каталоги есть в пространстве «Отделка»', () => {
    expect(FINISH_MENU.map((m) => m.label)).toEqual(['Выбор', 'Цвет', 'Шаблоны', 'Стили', 'Материалы', 'Пол', 'Стены', 'Потолок', 'Зоны отделки', 'Раскладка', 'Смета']);
    for (const m of FINISH_MENU) {
      expect(typeof m.icon === 'function' || typeof m.icon === 'object', m.label).toBe(true);
      expect(m.description.length).toBeGreaterThan(10);
      if (m.catalog) expect(WORKSPACE_CATALOGS.finish).toContain(m.catalog);
      else expect(m.action).toBeTypeOf('function');
    }
  });

  it('сторона стены — по ближней грани; цвет кистью ложится на эту сторону; рамка выбирает стены', async () => {
    const { loadProject, commitVariant, useEditor } = await import('../store/editor');
    const { createProject, getActiveVariant } = await import('../model/factory');
    const { addPolyline, rectangleCorners } = await import('../model/ops');
    const { wallSideAt } = await import('../geometry/finish/wallFinish');
    const { getDerived } = await import('../geometry/derived');
    const { applyLookAt } = await import('../commands/brushActions');
    const { marqueePick } = await import('../tools/marqueeTool');
    loadProject(createProject());
    const V = () => getActiveVariant(useEditor.getState().project);
    commitVariant(
      'комната',
      addPolyline(
        V(),
        rectangleCorners({ x: 0, y: 0 }, { x: 3000, y: 2000 }).map((point) => ({ point })),
        true,
        { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 },
      ),
    );
    const g = [...getDerived(V()).geom.walls.values()].find((w) => Math.abs(w.a.y) < 1 && Math.abs(w.b.y) < 1)!;
    const inner = g.minFace[0].y > -50 && g.minFace[0].y < 50 && Math.abs(g.minFace[0].y) < Math.abs(g.maxFace[0].y) ? 'min' : 'max';
    // клик в толщине стены у внутренней грани (y = −10) и у наружной (y = −90)
    const mid = (g.a.x + g.b.x) / 2;
    const innerY = (inner === 'min' ? g.minFace : g.maxFace)[0].y;
    const outerY = (inner === 'min' ? g.maxFace : g.minFace)[0].y;
    expect(wallSideAt(V(), g.wall.id, { x: mid, y: innerY + (outerY - innerY) * 0.2 })!.side).toBe(inner);
    expect(wallSideAt(V(), g.wall.id, { x: mid, y: innerY + (outerY - innerY) * 0.8 })!.side).not.toBe(inner);
    const r = applyLookAt({ kind: 'walls', ids: [g.wall.id] }, { color: '#7d8f6a' }, inner);
    expect(r.ok).toBe(true);
    const fins = Object.values(V().finishes.walls).filter((w) => w.wallId === g.wall.id);
    expect(fins.map((w) => [w.side, w.color])).toEqual([[inner, '#7d8f6a']]);
    // без стороны — сторона, обращённая в комнату
    const g2 = [...getDerived(V()).geom.walls.values()].find((w) => w.wall.id !== g.wall.id)!;
    applyLookAt({ kind: 'walls', ids: [g2.wall.id] }, { color: '#ffffff' });
    expect(Object.values(V().finishes.walls).filter((w) => w.wallId === g2.wall.id)).toHaveLength(1);
    // рамка вокруг всей комнаты — все 4 стены (мебели нет)
    const pick = marqueePick(V(), useEditor.getState().project.layers, { x: -500, y: -500 }, { x: 3500, y: 2500 });
    expect(pick).toEqual({ kind: 'walls', ids: expect.any(Array) });
    expect(pick!.ids).toHaveLength(4);
  });
});

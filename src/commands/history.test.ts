import { beforeEach, describe, expect, it } from 'vitest';
import { getDerived } from '../geometry/derived';
import { createProject, getActiveVariant } from '../model/factory';
import { addPolyline, addWall, rectangleCorners, setRoomName, type WallProps } from '../model/ops';
import { calibrateUnderlay } from '../model/underlay';
import type { Underlay } from '../model/types';
import { commitUnderlay, commitVariant, loadProject, redo, setSettings, undo, useEditor } from '../store/editor';

const props: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);

function room() {
  const pts = rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 });
  commitVariant('Комната', addPolyline(v(), pts.map((point) => ({ point })), true, props));
}

describe('история undo/redo', () => {
  beforeEach(() => loadProject(createProject()));

  it('отмена и повтор добавления стен', () => {
    room();
    expect(Object.keys(v().walls)).toHaveLength(4);
    undo();
    expect(Object.keys(v().walls)).toHaveLength(0);
    redo();
    expect(Object.keys(v().walls)).toHaveLength(4);
  });

  it('новое действие очищает redo', () => {
    room();
    undo();
    commitVariant('Стена', addWall(v(), { point: { x: 0, y: 0 } }, { point: { x: 1000, y: 0 } }, props));
    expect(useEditor.getState().future).toHaveLength(0);
  });

  it('настройки не откатываются вместе с моделью', () => {
    room();
    setSettings({ unit: 'cm' });
    undo();
    expect(useEditor.getState().project.settings.unit).toBe('cm');
  });

  it('название комнаты сохраняется при сдвиге стены', () => {
    room();
    const r = getDerived(v()).rooms[0];
    commitVariant('Название', setRoomName(v(), r.labelId, r.labelPoint, 'Спальня'));
    // сдвигаем правую стену на 2 м вправо несколькими шагами
    for (let i = 0; i < 4; i++) {
      const cur = v();
      const right = Object.values(cur.nodes).filter((n) => n.x === Math.max(...Object.values(cur.nodes).map((m) => m.x)));
      const moved = { ...cur, nodes: { ...cur.nodes } };
      for (const n of right) moved.nodes[n.id] = { ...n, x: n.x + 500 };
      commitVariant('Сдвиг', moved);
    }
    const rooms = getDerived(v()).rooms;
    expect(rooms[0].name).toBe('Спальня');
    expect(rooms[0].area / 1e6).toBeCloseTo(18, 6);
  });
});

describe('подложка', () => {
  beforeEach(() => loadProject(createProject()));

  const u: Underlay = { imageId: 'img', dataUrl: 'data:', widthPx: 1000, heightPx: 800, x: 0, y: 0, scale: 10, opacity: 0.5 };

  it('калибровка по двум точкам', () => {
    // 100 пикселей картинки = 1000 мм сейчас, а в реальности 3450 мм
    const c = calibrateUnderlay(u, { x: 0, y: 0 }, { x: 1000, y: 0 }, 3450);
    expect(c.scale).toBeCloseTo(34.5, 9);
    expect(c.x).toBe(0);
  });

  it('частые изменения прозрачности склеиваются в одну команду', () => {
    commitUnderlay('Подложка', u);
    commitUnderlay('Прозрачность', { ...u, opacity: 0.4 }, 'opacity');
    commitUnderlay('Прозрачность', { ...u, opacity: 0.3 }, 'opacity');
    expect(useEditor.getState().past).toHaveLength(2);
    undo();
    expect(useEditor.getState().project.underlay?.opacity).toBe(0.5);
  });
});

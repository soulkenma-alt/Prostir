// «Отделка» → «Выбор» → «Выбор поверхности»: клик у грани стены — эта сторона стены (панель открывается на ней),
// клик внутри комнаты — её пол, Shift — потолок. Объекты не двигаются (как и везде в «Отделке»).
import { getDerived, type NamedRoom } from '../geometry/derived';
import { hitWall } from '../geometry/hit';
import { roomAt } from '../geometry/walls/rooms';
import { wallSideAt } from '../geometry/finish/wallFinish';
import type { Point } from '../model/types';
import { useEditor } from '../store/editor';
import { setOverlay, setStatus, tolerance, variant } from './helpers';
import type { Tool, ToolPointer } from './types';

type Pick = { kind: 'wall'; wallId: string; side: 'min' | 'max'; face: [Point, Point] } | { kind: 'room'; room: NamedRoom } | null;

export class SurfaceTool implements Tool {
  id = 'surface' as const;
  private hover: Pick = null;

  activate(): void {
    this.hover = null;
    this.update(false);
  }

  deactivate(): void {
    setOverlay({});
  }

  private pick(e: ToolPointer): Pick {
    const v = variant();
    const d = getDerived(v);
    const id = hitWall(d.geom, e.world, tolerance(e, 10));
    if (id && v.walls[id]?.kind !== 'virtual') {
      const s = wallSideAt(v, id, e.world);
      if (s) return { kind: 'wall', wallId: id, side: s.side, face: s.face };
    }
    const room = roomAt(d.rooms, e.world) as NamedRoom | null;
    return room ? { kind: 'room', room } : null;
  }

  pointerDown(e: ToolPointer): void {
    if (e.button !== 0) return;
    const p = this.pick(e);
    if (!p) {
      useEditor.setState({ selection: { kind: 'none' }, wallSide: null });
      return;
    }
    if (p.kind === 'wall') useEditor.setState({ selection: { kind: 'walls', ids: [p.wallId] }, wallSide: { wallId: p.wallId, side: p.side } });
    else useEditor.setState({ selection: { kind: 'room', point: p.room.labelPoint }, finishSection: e.shift ? 'ceiling' : 'floor' });
  }

  pointerMove(e: ToolPointer): void {
    this.hover = this.pick(e);
    this.update(e.shift);
  }

  pointerUp(): void {}
  abortGesture(): void {}

  cancel(): boolean {
    return false;
  }

  private update(shift: boolean): void {
    const h = this.hover;
    if (h?.kind === 'wall') setOverlay({ guides: [{ from: h.face[0], to: h.face[1] }] });
    else if (h?.kind === 'room') setOverlay({ outline: h.room.contour });
    else setOverlay({});
    setStatus({
      hint:
        h?.kind === 'wall'
          ? 'Клик — эта сторона стены (её отделка в панели справа)'
          : h?.kind === 'room'
            ? `Клик — ${shift ? 'потолок' : 'пол'} комнаты «${h.room.displayName}»; Shift — ${shift ? 'пол' : 'потолок'}`
            : 'Наведите на грань стены или внутрь комнаты: клик — сторона стены или пол; Shift — потолок',
      acceptsLength: false,
    });
  }
}

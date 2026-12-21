import { contextHeight, switchSpots } from '../geometry/eng/eng';
import { getDerived } from '../geometry/derived';
import { roomAt } from '../geometry/walls/rooms';
import { dist } from '../geometry/vec';
import { pointType, systemLayer } from '../model/engCatalog';
import { addPoints, makePoint, pointPos, wallHostAt } from '../model/eng';
import { formatLength } from '../model/units';
import type { EngPoint, Point, Variant, WallHost } from '../model/types';
import { commitVariant, flash, setSelection, useEditor } from '../store/editor';
import { AlignSnapper } from './align';
import { setOverlay, setStatus, tolerance, variant } from './helpers';
import type { Tool, ToolPointer } from './types';

export interface PointPlacement {
  pos: Point;
  rotation: number;
  host: WallHost | null;
  height: number;
  reason: string;
  guides?: { from: Point; to: Point }[];
  targets?: Point[];
}

const SWITCHES = new Set(['switch1', 'switch2', 'switchPass', 'dimmer', 'thermostat']);

/**
 * Где встанет точка: настенная — на ближайшую грань стены (выключатель — прилипает к месту у двери со стороны ручки),
 * потолочная/напольная — свободно, с выравниванием по другим точкам и центру комнаты.
 */
export function placePoint(v: Variant, type: string, e: ToolPointer, align: AlignSnapper | null, keepHeight?: number): PointPlacement {
  const st = useEditor.getState().project.settings;
  const t = pointType(type);
  const h = (at: Point) => (keepHeight !== undefined ? { height: keepHeight, reason: '' } : contextHeight(v, type, at, st));
  if (t?.mount === 'wall') {
    if (SWITCHES.has(type) && st.snapObjects) {
      const tol = tolerance(e, 14);
      const spot = switchSpots(v).find((s) => dist(s.pos, e.world) < tol);
      if (spot) {
        const host = { wallId: spot.wallId, side: spot.side, offset: spot.offset };
        const tmp = pointPos(v, { ...makePoint(type, spot.pos, 0, host, 0, false) });
        return { pos: spot.pos, rotation: tmp.rotation, host, ...h(spot.pos), reason: 'у двери, со стороны ручки' };
      }
    }
    // при переносе (keepHeight) настенная точка не отрывается от стен — едет по ближайшей грани
    const hit = wallHostAt(v, e.world, keepHeight !== undefined ? 3000 : Math.max(tolerance(e, 30), 600));
    if (hit) {
      let host = hit.host;
      if (st.snapGrid) {
        // шаг вдоль стены — 10 мм (точно, но без дрожания)
        host = { ...host, offset: Math.round(host.offset / 10) * 10 };
      }
      const pp = pointPos(v, makePoint(type, hit.pos, 0, host, 0, false));
      const at = { x: pp.x, y: pp.y };
      return { pos: at, rotation: pp.rotation, host, ...h(at) };
    }
  }
  // свободная точка: выравнивание по другим свободным точкам и центру комнаты
  let pos = e.world;
  let guides: { from: Point; to: Point }[] | undefined;
  let targets: Point[] | undefined;
  if (align && st.snapObjects) {
    const pts: Point[] = Object.values(v.points)
      .filter((p) => !p.host)
      .map((p) => ({ x: p.x, y: p.y }));
    const room = roomAt(getDerived(v).rooms, e.world);
    if (room) {
      const xs = room.contour.map((p) => p.x);
      const ys = room.contour.map((p) => p.y);
      pts.push({ x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 });
    }
    const base = st.snapGrid ? { x: Math.round(pos.x / 50) * 50, y: Math.round(pos.y / 50) * 50 } : pos;
    const r = align.apply(e.world, base, pts, tolerance(e, 10), tolerance(e, 32));
    pos = r.point;
    guides = r.guides;
    targets = r.targets;
  }
  return { pos, rotation: 0, host: null, ...h(pos), guides, targets };
}

/** Расстановка инженерных точек: тип — из библиотеки, клики ставят точки одну за другой. */
export class PointTool implements Tool {
  id = 'point' as const;
  private ghost: EngPoint | null = null;
  private pressed = false;
  private align = new AlignSnapper();

  activate(): void {
    this.ghost = null;
    this.align.reset();
    this.update(null);
  }

  deactivate(): void {
    this.ghost = null;
    setOverlay({});
  }

  private track(e: ToolPointer): PointPlacement | null {
    const type = useEditor.getState().pointTemplate;
    if (!type) return null;
    const v = variant();
    const pl = placePoint(v, type, e, this.align);
    this.ghost = { ...makePoint(type, pl.pos, pl.rotation, pl.host, pl.height, true), id: 'ghost' };
    this.update(pl);
    return pl;
  }

  pointerDown(e: ToolPointer): void {
    if (e.button === 0) this.pressed = true;
  }

  pointerMove(e: ToolPointer): void {
    this.track(e);
  }

  pointerUp(e: ToolPointer): void {
    if (!this.pressed) return;
    this.pressed = false;
    const type = useEditor.getState().pointTemplate;
    if (!type) {
      flash('Выберите точку в библиотеке инженерии');
      return;
    }
    const pl = this.track(e);
    if (!pl) return;
    const layer = useEditor.getState().project.layers[systemLayer(pointType(type)?.system ?? 'power')];
    if (layer.locked || !layer.visible) {
      flash('Слой скрыт или заблокирован');
      return;
    }
    const p = makePoint(type, pl.pos, pl.rotation, pl.host, pl.height, true);
    commitVariant(`Точка: ${pointType(type)?.name ?? ''}`, addPoints(variant(), [p]));
    setSelection({ kind: 'points', ids: [p.id] });
  }

  abortGesture(): void {
    this.pressed = false;
  }

  cancel(): boolean {
    return false;
  }

  private update(pl: PointPlacement | null): void {
    const type = useEditor.getState().pointTemplate;
    const t = type ? pointType(type) : undefined;
    const unit = useEditor.getState().project.settings.unit;
    setOverlay(
      this.ghost && pl
        ? {
            previewPoints: [this.ghost],
            labels: [{ at: { x: pl.pos.x, y: pl.pos.y }, text: `h ${formatLength(pl.height, unit)}${pl.reason ? ` — ${pl.reason}` : ''}` }],
            alignGuides: pl.guides,
            alignTargets: pl.targets,
          }
        : {},
    );
    setStatus({
      hint: t
        ? `${t.name}: ${t.mount === 'wall' ? 'кликните у стены — точка встанет на грань' : 'кликните, где поставить'}. Высота подбирается по месту, меняется в панели. Esc — закончить.`
        : 'Выберите точку в библиотеке инженерии (кнопка «Точки»).',
      acceptsLength: false,
    });
  }
}

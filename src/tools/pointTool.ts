import { contextHeight, pointTieDims, switchSpots } from '../geometry/eng/eng';
import { radiatorSpot } from '../geometry/eng/radiatorPlace';
import { freeDims, freeTargets, pointSnapLines, snapGuide, wallDistances } from '../geometry/eng/pointAlign';
import { snapToLines } from '../geometry/walls/openingSnap';
import { dist } from '../geometry/vec';
import { pointType, systemLayer } from '../model/engCatalog';
import { addPoints, hostOnWall, makePoint, pointPos, wallHostAt } from '../model/eng';
import { nicheOf, seatInNiche } from '../model/pointNiche';
import { recessedByDefault } from '../model/recess';
import { nearBoxSide } from '../geometry/eng/boxHost';
import { edgeName, edgeRise, pointBox, type SizedPoint } from '../model/pointSize';
import { cleanFrame, pointName, socketsOf } from '../model/socketBlock';
import { formatLength } from '../model/units';
import type { EngPoint, Id, Point, Variant, WallHost } from '../model/types';
import { commitVariant, flash, setSelection, useEditor } from '../store/editor';
import { besideOpening } from '../geometry/eng/openingClash';
import { AlignSnapper } from './align';
import { setOverlay, setStatus, tolerance, variant } from './helpers';
import type { Tool, ToolPointer } from './types';

export interface PointPlacement {
  pos: Point;
  rotation: number;
  host: WallHost | null;
  height: number;
  onBox?: EngPoint['onBox'];
  reason: string;
  guides?: { from: Point; to: Point }[];
  targets?: Point[];
}

const NONE: Set<Id> = new Set();
const SWITCHES = new Set(['switch1', 'switch2', 'switchPass', 'dimmer', 'switchMaster', 'thermostat', 'switchBlock']);

/**
 * Где встанет точка: настенная — на ближайшую грань стены (выключатель — прилипает к месту у двери со стороны ручки),
 * потолочная/напольная — свободно, с выравниванием по другим точкам и центру комнаты.
 */
export function placePoint(v: Variant, type: string, e: ToolPointer, align: AlignSnapper | null, keepHeight?: number, shape?: SizedPoint, except: Set<Id> = NONE): PointPlacement {
  const st = useEditor.getState().project.settings;
  const t = pointType(type);
  const free = e.alt || useEditor.getState().freeMove;
  const h = (at: Point) => (keepHeight !== undefined ? { height: keepHeight, reason: '' } : contextHeight(v, type, at, st));
  if (type === 'hatch') {
    // люк ставят и на зашитый короб — смотря что ближе, стена или короб
    const tol = keepHeight !== undefined ? 3000 : Math.max(tolerance(e, 30), 600);
    const side = nearBoxSide(v, e.world, pointBox({ type, ...shape }).w, tol);
    const wall = side && wallHostAt(v, e.world, tol);
    if (side && (!wall || side.d <= wall.d)) return { pos: side.pos, rotation: side.rotation, host: null, onBox: side.onBox, ...h(side.pos), reason: 'на коробе' };
  }
  if (t?.mount === 'wall') {
    if (SWITCHES.has(type) && st.snapObjects && !free) {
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
      // высота самой точки: у новой — по месту, до края прибора; у переносимой — её же
      const rise = keepHeight === undefined ? edgeRise({ type, ...shape }, st.heightFrom) : 0;
      let tall = h(hit.pos).height + rise;
      let inNiche = false;
      if (!free) {
        // у ниши — сразу в неё: место и расстояния дальше считаются по нише
        const q = { ...makePoint(type, hit.pos, 0, host, tall, false), ...shape, host, height: tall };
        const seat = nicheOf(v, q) ? q : seatInNiche(v, q);
        if (seat?.host) {
          host = seat.host;
          tall = seat.height;
          inNiche = true;
        }
      }
      // радиатор под окном — сразу ниже подоконника
      const under = keepHeight === undefined && !free ? radiatorSpot(v, { type, ...shape, host, height: tall })?.height : null;
      if (under != null) tall = under + edgeRise({ type, ...shape });
      let guide: { from: Point; to: Point } | null = null;
      let target: Point | null = null;
      const td = pointTieDims(v, { ...makePoint(type, hit.pos, 0, host, tall, false), ...shape, host, height: tall });
      if (td) {
        // как проём: край рамки — шагом 10 мм от ближнего угла и не за угол, у середины стены — ровно по центру
        const [s, e2] = [td.toStart - td.half, td.toEnd - td.half];
        let d = 0;
        // вровень с другими розетками, проёмами, мебелью (центр к центру, край к краю); середина стены — тоже линия; Alt — свободно
        const mid = { s: host.offset + (e2 - s) / 2, kind: 'center' as const, ref: { x: (td.a.x + td.b.x) / 2, y: (td.a.y + td.b.y) / 2 } };
        const near = st.snapObjects && !free ? snapToLines(host.offset - td.half, 2 * td.half, [mid, ...pointSnapLines(v, host, except)], tolerance(e, 8)) : null;
        const nd = near ? near.s0 - (host.offset - td.half) : 0;
        if (free) d = Math.min(Math.max(0, -s), Math.max(-s, e2));
        else if (near && s + nd >= -0.5 && e2 - nd >= -0.5) {
          d = nd;
          guide = snapGuide(v, host, near.line, near.at);
          target = near.line.ref;
        } else if (Math.abs(s - e2) / 2 < tolerance(e, 8) && st.snapObjects) d = (e2 - s) / 2;
        else if (s <= e2) d = Math.max(0, st.snapGrid ? Math.round(s / 10) * 10 : s) - s;
        else d = e2 - Math.max(0, st.snapGrid ? Math.round(e2 / 10) * 10 : e2);
        host = hostOnWall(v, { ...host, offset: host.offset + d });
      }
      // не поверх окна или двери — рядом с ними (Alt — где угодно)
      const aside =
        free || inNiche ? null : besideOpening(v, { ...shape, type, host, height: tall }, pointTieDims(v, { ...makePoint(type, hit.pos, 0, host, tall, false), ...shape, host, height: tall }));
      if (aside) [host, guide, target] = [aside, null, null];
      const pp = pointPos(v, makePoint(type, hit.pos, 0, host, 0, false));
      const at = { x: pp.x, y: pp.y };
      const by = h(at);
      return {
        pos: at,
        rotation: pp.rotation,
        host,
        ...(inNiche ? { height: tall - rise, reason: 'в нише' } : under != null ? { height: tall - rise, reason: 'под подоконником' } : by),
        ...(guide && target ? { guides: [guide], targets: [target] } : {}),
      };
    }
  }
  // свободная точка: выравнивание по другим свободным точкам и центру комнаты
  let pos = e.world;
  let guides: { from: Point; to: Point }[] | undefined;
  let targets: Point[] | undefined;
  if (align && st.snapObjects && !free) {
    // другие точки, мебель, проёмы и центр комнаты; иначе — ровное расстояние до стен (шаг 10 мм)
    const pts = freeTargets(v, e.world, except);
    const wd = st.snapGrid ? wallDistances(v, pos) : null;
    const to10 = (x: number) => Math.round(x / 10) * 10;
    const base = wd ? { x: pos.x - wd.left.d + to10(wd.left.d), y: pos.y - wd.top.d + to10(wd.top.d) } : st.snapGrid ? { x: Math.round(pos.x / 50) * 50, y: Math.round(pos.y / 50) * 50 } : pos;
    const r = align.apply(e.world, base, pts, tolerance(e, 10), tolerance(e, 32));
    pos = r.point;
    guides = r.guides;
    targets = r.targets;
  }
  return { pos, rotation: 0, host: null, ...h(pos), guides, targets };
}

/** Состав и рамка новой точки: собранные в панели инструмента, иначе рамка — как задана для всех. */
function newShape(type: string): Partial<EngPoint> {
  const st = useEditor.getState();
  const all = st.project.settings.engFrame;
  const frame = all && type !== 'socketPower' && socketsOf({ type }) ? cleanFrame(type, all) : undefined;
  return { ...(frame ? { frame } : {}), ...st.socketTemplate[type] };
}

/** Точка из каталога; «Свой блок розеток» — с составом, собранным в панели инструмента. */
const newPoint = (type: string, pl: PointPlacement): EngPoint => {
  const p = { ...makePoint(type, pl.pos, pl.rotation, pl.host, pl.height, true), ...newShape(type), ...(recessedByDefault(type) ? { recess: 0 } : {}), ...(pl.onBox ? { onBox: pl.onBox } : {}) };
  // высота по месту — до низа или верха прибора (настройка)
  return { ...p, height: pl.height + edgeRise(p, useEditor.getState().project.settings.heightFrom) };
};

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
    const pl = placePoint(v, type, e, this.align, undefined, { type, ...newShape(type) });
    this.ghost = { ...newPoint(type, pl), id: 'ghost' };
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
    const p = newPoint(type, pl);
    commitVariant(`Точка: ${pointName(p)}`, addPoints(variant(), [p]));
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
            labels: [
              {
                at: { x: pl.pos.x, y: pl.pos.y },
                text: `${formatLength(pl.height, unit)} до ${edgeName(this.ghost, useEditor.getState().project.settings.heightFrom)}${pl.reason ? ` — ${pl.reason}` : ''}`,
              },
            ],
            alignGuides: pl.guides,
            alignTargets: pl.targets,
            dims: pl.host ? undefined : freeDims(variant(), pl.pos, unit),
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

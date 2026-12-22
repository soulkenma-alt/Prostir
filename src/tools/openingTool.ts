import { addOpening, openingTotalWidth, openingName } from '../model/items';
import { formatLength } from '../model/units';
import { flipOpeningSide } from '../commands/actions';
import { commitVariant, flash, setSelection, useEditor } from '../store/editor';
import { parseExactInput } from './exactInput';
import { setOverlay, setStatus, tolerance, variant, wallsEditable } from './helpers';
import { placeOpening, placementGuide, placementLabels, type OpeningPlacement } from './openingPlace';
import type { Tool, ToolPointer } from './types';
import { getDerived } from '../geometry/derived';
import { wallOffsets } from '../geometry/walls/joints';
import { NICHE_MIN_BACK } from '../geometry/walls/openingProfile';
import { dot, normalize, perp, sub } from '../geometry/vec';
import type { Opening, Point, Variant } from '../model/types';
import { doorForRooms } from '../model/standardSizes';
import { roomAt } from '../geometry/walls/rooms';
import type { RoomTypeId } from '../model/roomTypes';


type Tmpl = Omit<Opening, 'id' | 'wallId' | 'offset'>;

/**
 * Новая дверь, размер которой не меняли вручную: подбор по комнатам с обеих сторон стены (ванная / туалет 600, кухня 700,
 * балкон — балконная 700 × 2100, иначе 800) — 21.12.2026.
 */
export function doorByRooms(v: Variant, tmpl: Tmpl, wallId: string, offset: number): Tmpl {
  if (tmpl.kind !== 'door' || !useEditor.getState().openingAuto) return tmpl;
  const d = getDerived(v);
  const g = d.geom.walls.get(wallId);
  if (!g) return tmpl;
  const dir = normalize(sub(g.b, g.a));
  const n = perp(dir);
  const [o0, o1] = wallOffsets(g.wall);
  const types: RoomTypeId[] = [];
  for (const [t, sg] of [[o0, -1], [o1, 1]] as const)
    for (let k = 30; k <= 630; k += 100) {
      const p = { x: g.a.x + dir.x * offset + n.x * (t + sg * k), y: g.a.y + dir.y * offset + n.y * (t + sg * k) };
      const room = roomAt(d.rooms, p) as { type?: RoomTypeId } | null;
      if (room) {
        if (room.type) types.push(room.type);
        break;
      }
    }
  const patch = doorForRooms(tmpl, types);
  return patch ? { ...tmpl, ...patch } : tmpl;
}

/** Ниша — на той стороне стены, где курсор; глубина не больше толщины стены за вычетом остатка. */
export function nicheOnWall(v: Variant, tmpl: Tmpl, wallId: string, at: Point): Tmpl {
  if (tmpl.cut?.kind !== 'recess') return tmpl;
  const g = getDerived(v).geom.walls.get(wallId);
  if (!g) return tmpl;
  const n = perp(normalize(sub(g.b, g.a)));
  const [o0, o1] = wallOffsets(g.wall);
  const side = dot(sub(at, g.a), n) >= (o0 + o1) / 2 ? 'max' : 'min';
  const depth = Math.max(10, Math.min(tmpl.cut.depth, g.wall.thickness - NICHE_MIN_BACK));
  return { ...tmpl, cut: { kind: 'recess', side, depth } };
}

/** Дверь / окно / проём: навести на стену и кликнуть. Шаблон — в useEditor.openingTemplate. */
export class OpeningTool implements Tool {
  id = 'opening' as const;
  private place: OpeningPlacement | null = null;
  private pressed = false;
  private lastWorld = { x: 0, y: 0 };
  private lastPointer = 'mouse';
  private free = false;

  activate(): void {
    this.place = null;
    this.update();
  }

  deactivate(): void {
    this.place = null;
    setOverlay({});
  }

  private track(e: ToolPointer): void {
    this.lastWorld = e.world;
    this.lastPointer = e.pointerType;
    this.free = e.alt;
    this.recompute();
  }

  /** Пересчитать положение (после движения или смены шаблона). */
  recompute(): void {
    const st = useEditor.getState();
    const tmpl = st.openingTemplate;
    this.place = placeOpening(variant(), this.lastWorld, tmpl, {
      tol: tolerance({ pointerType: this.lastPointer }, 12),
      grid: st.project.settings.snapGrid && !this.free,
      snap: st.project.settings.snapObjects && !this.free,
      step: st.project.settings.gridStep,
    });
    this.update();
  }

  pointerDown(e: ToolPointer): void {
    if (e.button !== 0) return;
    this.pressed = true;
    this.track(e);
  }

  pointerMove(e: ToolPointer): void {
    this.track(e);
  }

  pointerUp(e: ToolPointer): void {
    if (!this.pressed) return;
    this.pressed = false;
    this.track(e);
    if (!this.place) return;
    if (!wallsEditable()) {
      flash('Слой «Стены» скрыт или заблокирован');
      return;
    }
    const tmpl = useEditor.getState().openingTemplate;
    if (this.place.w1 - this.place.w0 < openingTotalWidth(tmpl) - 1) {
      flash('Проём шире участка стены');
      return;
    }
    const r = addOpening(variant(), { ...nicheOnWall(variant(), doorByRooms(variant(), tmpl, this.place.wallId, this.place.offset), this.place.wallId, this.lastWorld), wallId: this.place.wallId, offset: this.place.offset });
    commitVariant(openingName(tmpl), r.variant);
    setSelection({ kind: 'opening', id: r.id });
  }

  abortGesture(): void {
    this.pressed = false;
  }

  cancel(): boolean {
    return false;
  }

  keyDown(e: KeyboardEvent): boolean {
    if (e.code === 'KeyF') {
      const t = useEditor.getState().openingTemplate;
      useEditor.setState({ openingTemplate: flipOpeningSide(t, e.shiftKey ? 'hinge' : 'swing') });
      this.recompute();
      return true;
    }
    return false;
  }

  /** Точный ввод: расстояние от ближнего угла до края проёма. */
  applyLength(text: string): boolean {
    const p = this.place;
    if (!p) return false;
    const st = useEditor.getState();
    const parsed = parseExactInput(text, st.project.settings.unit);
    if (!parsed) return false;
    const tmpl = st.openingTemplate;
    const total = openingTotalWidth(tmpl);
    const fromStart = p.s0 - p.f0 <= p.f1 - p.s1;
    const s0 = fromStart ? p.f0 + parsed.values[0] : p.f1 - parsed.values[0] - total;
    if (s0 < p.w0 - 0.5 || s0 + total > p.w1 + 0.5) {
      flash('Проём не помещается на этом участке стены');
      return true;
    }
    const r = addOpening(variant(), { ...nicheOnWall(variant(), doorByRooms(variant(), tmpl, p.wallId, s0 + total / 2), p.wallId, this.lastWorld), wallId: p.wallId, offset: s0 + total / 2 });
    commitVariant(openingName(tmpl), r.variant);
    setSelection({ kind: 'opening', id: r.id });
    return true;
  }

  private update(): void {
    const st = useEditor.getState();
    const tmpl = st.openingTemplate;
    const p = this.place;
    setOverlay(
      p
        ? {
            previewOpenings: [{ ...nicheOnWall(variant(), doorByRooms(variant(), tmpl, p.wallId, p.offset), p.wallId, this.lastWorld), id: 'preview', wallId: p.wallId, offset: p.offset }],
            labels: placementLabels(variant(), p, st.project.settings.unit),
            ...placementGuide(p),
          }
        : {},
    );
    setStatus({
      hint:
        tmpl.kind === 'hole'
          ? `${openingName(tmpl)}: наведите на стену и кликните${tmpl.cut?.kind === 'recess' ? ' с той стороны, где нужна ниша' : ''}. Высота от пола и форма — в панели или на развёртке. Можно ввести расстояние от угла.`
          : `${openingName(tmpl)}: наведите на стену и кликните. Край встаёт по сетке от угла, у середины — по центру. F — сторона открывания, Shift+F — петли. Можно ввести расстояние от угла.`,
      acceptsLength: !!p,
      lengthPrompt: 'Расстояние от ближнего угла до края',
      lengthInitial: p ? formatLength(Math.min(p.s0 - p.f0, p.f1 - p.s1), st.project.settings.unit) : undefined,
    });
  }
}

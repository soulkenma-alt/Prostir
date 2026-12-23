// Правка на развёртке стены (ТЗ 29.11, п. 61): перенос вдоль стены и по высоте → общая модель, одна запись истории.
import { updateOpeningAction } from './actions';
import { updatePointsAction } from './engActions';
import { getDerived } from '../geometry/derived';
import type { ElevItem, ElevationView, ElevWall } from '../geometry/elevation';
import { NICHE_MIN_BACK, polygonPatch, polygonProblem } from '../geometry/walls/openingProfile';
import { openingGeom } from '../geometry/walls/openings';
import { add, dot, normalize, scale, sub } from '../geometry/vec';
import { hostOnWall } from '../model/eng';
import { nicheOf, seatInNiche } from '../model/pointNiche';
import { besideOpening } from '../geometry/eng/openingClash';
import { pointTieDims } from '../geometry/eng/eng';
import { addOpening, openingName, updateFurniture, updateOpening } from '../model/items';
import { defaultNiche, defaultOpening } from '../model/factory';
import type { Id, Opening, Variant } from '../model/types';
import { commitVariant, flash, setSelection, useEditor } from '../store/editor';

/** Перенос на развёртке → общая модель (одна запись истории). */
export function applyMove(v: Variant, ev: ElevationView, it: ElevItem, dx: number, dz: number): void {
  const w = ev.walls[it.wall];
  if (it.kind === 'furniture') {
    const f = v.furniture[it.id];
    if (!f) return;
    commitVariant('Перенос на развёртке', updateFurniture(v, [f.id], { x: f.x + w.u.x * dx, y: f.y + w.u.y * dx, elevation: Math.max(0, f.elevation + dz) }));
    return;
  }
  if (it.kind === 'point') {
    const p = v.points[it.id];
    if (!p) return;
    const patch: Parameters<typeof updatePointsAction>[1] = dz ? { height: Math.max(0, p.height + dz), heightAuto: false } : {};
    if (dx) {
      if (p.host) {
        const hw = v.walls[p.host.wallId];
        const a = hw && v.nodes[hw.startNodeId];
        const b = hw && v.nodes[hw.endNodeId];
        if (a && b) {
          const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          const k = dot(w.u, { x: (b.x - a.x) / L, y: (b.y - a.y) / L });
          patch.host = hostOnWall(v, { ...p.host, offset: p.host.offset + dx * k });
          // сюда попадало окно или дверь — встаёт рядом, как на плане
          const q = { ...p, ...patch, host: patch.host };
          patch.host = (nicheOf(v, q) || seatInNiche(v, q) ? null : besideOpening(v, q, pointTieDims(v, q))) ?? patch.host;
        }
      } else Object.assign(patch, { x: p.x + w.u.x * dx, y: p.y + w.u.y * dx });
    }
    // отпустили у ниши — встаёт в неё
    const seat = seatInNiche(v, { ...p, ...patch });
    if (seat) Object.assign(patch, { host: seat.host, height: seat.height });
    updatePointsAction([p.id], patch, dz && !dx ? 'Высота точки' : 'Перенос точки на развёртке');
    return;
  }
  if (it.kind === 'opening') {
    const o = v.openings[it.id];
    const og = o ? openingGeom(getDerived(v).geom, o) : null;
    if (!o || !og) return;
    const k = dot(w.u, og.dir);
    updateOpeningAction(o.id, { offset: o.offset + dx * k, ...(dz ? { sill: Math.max(0, o.sill + dz) } : {}) }, dz && !dx ? (o.kind === 'hole' ? 'Высота отверстия' : 'Подоконник') : 'Перенос проёма');
  }
}


/** Точка оси развёртки → стена и положение вдоль её опорной линии (s от начала a). */
export function elevToWall(v: Variant, w: ElevWall, x: number): { wallId: Id; s: number; dir: number } | null {
  const id = w.surface.wallId;
  const g = id ? getDerived(v).geom.walls.get(id) : undefined;
  if (!id || !g) return null;
  const d = normalize(sub(g.b, g.a));
  const p = add(w.a, scale(w.u, x - w.x0));
  return { wallId: id, s: dot(sub(p, g.a), d), dir: dot(w.u, d) >= 0 ? 1 : -1 };
}

/** Шаблон отверстия / ниши для развёртки: из инструмента, если он того же вида, иначе по умолчанию. */
function holeTemplate(niche: boolean): Omit<Opening, 'id' | 'wallId' | 'offset'> {
  const t = useEditor.getState().openingTemplate;
  if (t.kind === 'hole' && (t.cut?.kind === 'recess') === niche) return t;
  return niche ? defaultNiche() : defaultOpening('hole');
}

/** Ниша — с той стороны стены, на которую смотрим; не глубже стены. */
function nicheFor(t: Omit<Opening, 'id' | 'wallId' | 'offset'>, w: ElevWall, thickness: number): Opening['cut'] {
  if (t.cut?.kind !== 'recess' || !w.surface.side) return t.cut;
  return { kind: 'recess', side: w.surface.side, depth: Math.max(10, Math.min(t.cut.depth, thickness - NICHE_MIN_BACK)) };
}

/** Поставить отверстие / нишу на развёртке: центр — в точке клика (x по оси, z — высота). */
export function placeHoleAt(v: Variant, w: ElevWall, x: number, z: number, niche: boolean): Id | null {
  const at = elevToWall(v, w, x);
  if (!at) return flash('Здесь нет стены'), null;
  const wall = v.walls[at.wallId];
  const t = holeTemplate(niche);
  const o = { ...t, wallId: at.wallId, offset: at.s, sill: Math.max(0, Math.round(z - t.height / 2)), cut: nicheFor(t, w, wall.thickness) };
  const r = addOpening(v, o);
  commitVariant(openingName(o), r.variant);
  setSelection({ kind: 'opening', id: r.id });
  return r.id;
}

/**
 * Контур, нарисованный на развёртке (точки оси развёртки: x, z) → отверстие произвольной формы: новое (ниша — если просили)
 * или новый контур у существующего. Контур проверяется (замкнут, без самопересечений, площадь > 0).
 */
export function holeFromOutline(v: Variant, w: ElevWall, pts: { x: number; z: number }[], opts: { openingId?: Id; niche?: boolean }): Id | null {
  const at = pts.map((p) => elevToWall(v, w, p.x));
  if (at.some((a) => !a)) return flash('Контур — только на одной стене'), null;
  const local = pts.map((p, i) => ({ x: at[i]!.s, y: Math.max(0, p.z) }));
  const why = polygonProblem(local);
  if (why) return flash(`Контур не построен: ${why.toLowerCase()}`), null;
  const patch = polygonPatch(local, { left: 0, bottom: 0 });
  const wallId = at[0]!.wallId;
  const old = opts.openingId ? v.openings[opts.openingId] : undefined;
  if (old) {
    if (old.wallId !== wallId) return flash('Контур нарисован на другой стене'), null;
    commitVariant('Контур отверстия', updateOpening(v, old.id, patch));
    setSelection({ kind: 'opening', id: old.id });
    return old.id;
  }
  const t = holeTemplate(!!opts.niche);
  const o = { ...t, ...patch, wallId, offset: patch.offset!, cut: nicheFor(t, w, v.walls[wallId].thickness) };
  const r = addOpening(v, o);
  commitVariant(openingName(o), r.variant);
  setSelection({ kind: 'opening', id: r.id });
  return r.id;
}

// Откосы (13.12.2026): розетка в откосе окна / проёма. Точка — обычная розетка с host.reveal (model/eng.ts pointPos):
// едет с проёмом и стеной; высота по умолчанию — подоконник + 150 (у проёма без подоконника — 300).
import { makePoint, addPoints, pointPos } from '../model/eng';
import { getActiveVariant } from '../model/factory';
import type { Id, Variant } from '../model/types';
import { commitVariant, flash, setSelection, useEditor } from '../store/editor';
import { getDerived } from '../geometry/derived';
import { openingGeom } from '../geometry/walls/openings';
import { insideSide, openingTrim, revealDepthAt } from '../geometry/walls/openingTrim';

export const REVEAL_SOCKET_ABOVE_SILL = 150;

/** Розетка в откосе проёма: null — проём не найден или откоса нет (дверь с коробкой во всю стену). */
export function revealSocket(v: Variant, openingId: Id, end: 'start' | 'end') {
  const o = v.openings[openingId];
  const w = o ? v.walls[o.wallId] : undefined;
  if (!o || !w) return null;
  const d = getDerived(v);
  const side = insideSide(o, d.roomSides.get(o.wallId));
  const og = openingGeom(d.geom, o);
  const assumed = openingTrim(o, w.thickness).revealDepth;
  const revealDepth = og ? revealDepthAt(og, side, assumed) : assumed;
  if (revealDepth < 40) return null;
  const host = { wallId: w.id, side, offset: o.offset, reveal: { openingId, end, depth: Math.round(revealDepth / 2) } };
  const height = o.kind === 'window' ? o.sill + REVEAL_SOCKET_ABOVE_SILL : 300;
  const p0 = makePoint('socket', { x: 0, y: 0 }, 0, host, height, false);
  const pos = pointPos(v, p0);
  return { ...p0, ...pos, label: 'в откосе' };
}

export function addRevealSocket(openingId: Id, end: 'start' | 'end'): void {
  const st = useEditor.getState();
  const layer = st.project.layers.electric;
  if (layer.locked || !layer.visible) {
    flash('Слой «Электрика» скрыт или заблокирован');
    return;
  }
  const v = getActiveVariant(st.project);
  const p = revealSocket(v, openingId, end);
  if (!p) {
    flash('У этого проёма нет откоса (коробка во всю толщину стены)');
    return;
  }
  commitVariant('Розетка в откосе', addPoints(v, [p]));
  setSelection({ kind: 'points', ids: [p.id] });
}

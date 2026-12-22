// Мебель, привязанная к окну (FurnitureItem.opening): стол-подоконник и шторы.
// Стоят у внутренней грани стены по центру окна, ширина — проём + заходы; едут вместе с окном и стеной.
import type { FurnitureItem, Id, Variant } from '../../model/types';
import { getDerived } from '../derived';
import { ctxOf, paramOf } from '../families';
import { openingGeom, wallPoint, type OpeningGeom } from './openings';
import { insideSide } from './openingTrim';
import { dot, sub } from '../vec';

/** Привязывается ли предмет к окну: шторы и стол-подоконник. */
export function linksToWindow(f: Pick<FurnitureItem, 'type' | 'param'>): 'curtain' | 'sill' | null {
  const p = paramOf(f);
  if (!p) return null;
  if (p.family === 'curtain') return 'curtain';
  if (p.family === 'table' && p.config === 'sill') return 'sill';
  return null;
}

/** Окно (или его оконная часть у балконного блока): участок вдоль стены и внутренняя грань. */
function windowFrame(v: Variant, og: OpeningGeom) {
  const side = insideSide(og.opening, getDerived(v).roomSides.get(og.opening.wallId));
  const sgn = side === 'max' ? 1 : -1;
  const t = side === 'max' ? og.oMax : og.oMin;
  const win = og.parts.find((p) => p.kind === 'window') ?? { s0: og.s0, s1: og.s1 };
  return { sgn, t, win };
}

/**
 * Положение и размеры предмета у окна. whole — при первой привязке (и высота штор: до потолка / по проёму);
 * при следовании — только место, поворот, ширина (и высота стола — по подоконнику).
 */
export function windowPose(v: Variant, f: FurnitureItem, openingId: Id, whole = false): Partial<FurnitureItem> | null {
  const kind = linksToWindow(f);
  const o = v.openings[openingId];
  if (!kind || !o || o.kind !== 'window') return null;
  const og = openingGeom(getDerived(v).geom, o);
  if (!og) return null;
  const { sgn, t, win } = windowFrame(v, og);
  const c = ctxOf(f);
  // шторы прямые/тюль — на весь блок (с балконной дверью), римские/рулонные и стол — на оконную часть
  const inside = kind === 'curtain' && (c?.s('kind') === 'roman' || c?.s('kind') === 'roller');
  const span = kind === 'curtain' && !inside ? { s0: og.s0, s1: og.s1 } : win;
  const over = kind === 'curtain' ? (c?.n('overlap') ?? 150) : (c?.n('overhang') ?? 0);
  const width = Math.round(span.s1 - span.s0 + 2 * over);
  const sMid = (span.s0 + span.s1) / 2;
  const n = { x: og.n.x * sgn, y: og.n.y * sgn };
  const centre = wallPoint(og, sMid, t + sgn * (f.depth / 2));
  // передняя ось предмета (uy = (−sin, cos)) — в комнату
  const rotation = Math.round(((Math.atan2(-n.x, n.y) * 180) / Math.PI + 360) % 360 * 1000) / 1000;
  const out: Partial<FurnitureItem> = { x: centre.x, y: centre.y, rotation, width };
  if (kind === 'sill') Object.assign(out, { elevation: 0, height: Math.round(o.sill) });
  if (kind === 'curtain' && whole) {
    if (inside) Object.assign(out, { elevation: Math.round(o.sill), height: Math.round(o.height) });
    else Object.assign(out, { elevation: 0, height: Math.round(og.wall.wall.height - 10) });
  }
  return out;
}

/** Ближайшее окно к точке предмета (до maxDist от внутренней грани, в пределах окна с запасом). */
export function nearestWindow(v: Variant, f: FurnitureItem, maxDist = 900): Id | null {
  const g = getDerived(v).geom;
  let best: { id: Id; d: number } | null = null;
  for (const o of Object.values(v.openings)) {
    if (o.kind !== 'window') continue;
    const og = openingGeom(g, o);
    if (!og) continue;
    const { sgn, t } = windowFrame(v, og);
    const rel = sub({ x: f.x, y: f.y }, og.wall.a);
    const s = dot(rel, og.dir);
    const d = (dot(rel, og.n) - t) * sgn; // > 0 — в комнате
    if (s < og.s0 - 600 || s > og.s1 + 600 || d < -200 || d > maxDist) continue;
    const dist = Math.abs(d) + Math.max(0, og.s0 - s, s - og.s1);
    if (!best || dist < best.d) best = { id: o.id, d: dist };
  }
  return best?.id ?? null;
}

const same = (a: FurnitureItem, b: FurnitureItem) => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.rotation - b.rotation) < 0.001;

/**
 * Следование за окном при записи: предмет передвинули вручную — привязка снимается; окно удалили — тоже;
 * иначе — место, поворот и ширина по окну (окно сдвинули, стену перенесли, ширину проёма или заход поменяли).
 */
export function syncWindowLinked(prev: Variant, next: Variant): Variant {
  let furniture: Variant['furniture'] | null = null;
  for (const f of Object.values(next.furniture)) {
    if (!f.opening) continue;
    const before = prev.furniture[f.id];
    const moved = before && before.opening && !same(before, f);
    const pose = moved ? null : windowPose(next, f, f.opening.openingId);
    if (!pose) {
      const { opening: _o, ...rest } = f;
      void _o;
      (furniture ??= { ...next.furniture })[f.id] = rest;
      continue;
    }
    const changed = (Object.keys(pose) as (keyof FurnitureItem)[]).some((k) => {
      const a = pose[k] as number;
      const b = f[k] as number;
      return Math.abs(a - b) > 0.01;
    });
    if (changed) (furniture ??= { ...next.furniture })[f.id] = { ...f, ...pose };
  }
  return furniture ? { ...next, furniture } : next;
}

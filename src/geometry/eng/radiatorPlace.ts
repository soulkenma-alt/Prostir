// Где стоять радиатору (22.12.2026): под окном — ниже подоконника, в нише — внутри неё, с воздухом снизу и сверху.
// Наименьшие зазоры — по СНиП 3.05.01-85, п. 3.20: 60 мм от пола и 50 мм до низа подоконной доски; свободнее — лучше греет.
import { getDerived } from '../derived';
import { dot, sub } from '../vec';
import { allOpenings, wallPoint } from '../walls/openings';
import { insideSide, openingTrim } from '../walls/openingTrim';
import { pointType } from '../../model/engCatalog';
import { pointPos } from '../../model/eng';
import { nicheBehind, nicheOf, type NicheSeat } from '../../model/pointNiche';
import { pointBox, type SizedPoint } from '../../model/pointSize';
import type { EngPoint, Id, Variant } from '../../model/types';

export const RAD_FLOOR = 60;
export const RAD_SILL = 50;
/** Удобные зазоры, когда места хватает. */
const FLOOR_GOOD = 150;
const SILL_GOOD = 100;

type Rad = SizedPoint & Pick<EngPoint, 'host' | 'height'>;
export const isRadiator = (p: Pick<EngPoint, 'type'>): boolean => pointType(p.type)?.symbol === 'radiator';

export interface UnderWindow {
  openingId: Id;
  /** Низ подоконника (без подоконника — низ окна). */
  top: number;
  /** На сколько сдвинуть вдоль стены (по направлению окна), чтобы встать под середину окна. */
  toCenter: number;
  dir: { x: number; y: number };
}

/** Окно, под которым висит прибор: заходит под него не меньше чем на половину своей ширины. */
export function windowOver(v: Variant, p: Rad): UnderWindow | null {
  if (!p.host || !v.walls[p.host.wallId]) return null;
  const pp = pointPos(v, p as EngPoint);
  const d = getDerived(v);
  const half = pointBox(p).w / 2;
  for (const og of allOpenings(v, d.geom)) {
    const o = og.opening;
    if (o.kind !== 'window') continue;
    const side = insideSide(o, d.roomSides.get(o.wallId));
    const at = sub(pp, wallPoint(og, 0, side === 'max' ? og.oMax : og.oMin));
    if (Math.abs(dot(at, og.n)) > 60) continue;
    const s = dot(at, og.dir);
    for (const w of og.parts) {
      if (w.kind !== 'window' || Math.min(w.s1, s + half) - Math.max(w.s0, s - half) < Math.min(half, (w.s1 - w.s0) / 2)) continue;
      const tr = openingTrim(o, og.oMax - og.oMin);
      return { openingId: o.id, top: o.sill - (tr.sillDepth > 0 ? tr.sillThickness : 0), toCenter: (w.s0 + w.s1) / 2 - s, dir: og.dir };
    }
  }
  return null;
}

export interface RadiatorSpot {
  window: UnderWindow | null;
  niche: NicheSeat | null;
  /** Нижняя и верхняя границы места по высоте. */
  z0: number;
  z1: number;
  /** Высота низа прибора; null — не помещается с наименьшими зазорами. */
  height: number | null;
  /** Самый высокий прибор, который сюда встанет. */
  maxHeight: number;
}

const seatIn = (z0: number, z1: number, h: number): number | null => {
  const room = z1 - z0 - h;
  if (room < RAD_FLOOR + RAD_SILL - 0.5) return null;
  return Math.round(z0 + Math.max(RAD_FLOOR, Math.min(FLOOR_GOOD, room - SILL_GOOD)));
};

/** Место радиатора под окном и (или) в нише; null — ни окна, ни ниши рядом нет. `ignoreNiche` — как будто нишу подгонят. */
export function radiatorSpot(v: Variant, p: Rad, ignoreNiche = false): RadiatorSpot | null {
  if (!isRadiator(p)) return null;
  const window = windowOver(v, p);
  const niche = nicheBehind(v, p);
  if (!window && !niche) return null;
  const inNiche = niche && !ignoreNiche;
  const z0 = inNiche ? niche.z0 : 0;
  const z1 = Math.min(window?.top ?? Infinity, niche && (inNiche || !window) ? niche.z1 : Infinity);
  const b = pointBox(p);
  return { window, niche, z0, z1, height: seatIn(z0, z1, b.hi - b.lo), maxHeight: Math.max(0, Math.floor((z1 - z0 - RAD_FLOOR - RAD_SILL) / 10) * 10) };
}

const mm = (x: number) => Math.round(x);

/** Что не так с местом радиатора; critical — закрывает окно или пересекает подоконник. */
export function radiatorIssue(v: Variant, p: EngPoint): { message: string; level: 'critical' | 'note' } | null {
  const spot = radiatorSpot(v, p);
  if (!spot) return null;
  const b = pointBox(p);
  const [lo, hi] = [p.height + b.lo, p.height + b.hi];
  const w = spot.window;
  if (w && lo < w.top && hi > w.top + 0.5) return { level: 'critical', message: `Радиатор выше подоконника: верх ${mm(hi)} мм, низ подоконника ${mm(w.top)} мм — закрывает окно` };
  if (spot.niche && !nicheOf(v, p) && lo < spot.niche.z1 && hi > spot.niche.z0) {
    const n = spot.niche;
    return { level: 'note', message: `Радиатор ${mm(b.w)} × ${mm(b.hi - b.lo)} висит перед нишей ${mm(n.s1 - n.s0)} × ${mm(n.z1 - n.z0)}, а не в ней` };
  }
  if (w && hi <= w.top + 0.5 && w.top - hi < RAD_SILL - 0.5) return { level: 'note', message: `Радиатор вплотную к подоконнику: ${mm(w.top - hi)} мм, нужно от ${RAD_SILL}` };
  const floor = nicheOf(v, p) ? spot.z0 : 0;
  if (lo - floor < RAD_FLOOR - 0.5) return { level: 'note', message: `Радиатор низко: от ${floor > 0 ? 'дна ниши' : 'пола'} ${mm(lo - floor)} мм, нужно от ${RAD_FLOOR}` };
  return null;
}

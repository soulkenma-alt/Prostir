// Уклон канализации (ТЗ v2 §11: «канализация — диаметр, высота, уклон при поддержке»).
// Труба идёт от стояка (врезка на высоте прокладки трассы) к сливам и поднимается на уклон × расстояние по трассе.
// Слив прибора должен быть не ниже трубы в своём месте — иначе вода не уйдёт самотёком.
// Рекомендуемый уклон: Ø до 50 — 3 % (не меньше 2,5 %), Ø 110 — 2 % (не меньше 1,2 %); больше 15 % — слишком круто.
import { pointType } from '../../model/engCatalog';
import type { EngPoint, EngRoute, Id, ProjectSettings, Variant } from '../../model/types';
import { routePoints } from '../../model/eng';
import { routeZ } from './eng';
import { dist } from '../vec';

type S = Pick<ProjectSettings, 'defaultHeight' | 'routeCeilingGap' | 'routeFloorLevel'>;

export const SLOPE_MAX = 15;

/** Рекомендуемый и наименьший уклон, % — по диаметру трубы. */
export function slopeRule(diameter: number): { normal: number; min: number } {
  return diameter >= 100 ? { normal: 2, min: 1.2 } : { normal: 3, min: 2.5 };
}

const pointDiameter = (p: EngPoint) => p.diameter ?? pointType(p.type)?.diameter ?? (p.type === 'riserDrain' ? 110 : 50);

export interface DrainPoint {
  id: Id;
  /** Расстояние по трассе от стояка, мм. */
  dist: number;
  /** Высота трубы в этом месте (центр), мм от пола. */
  need: number;
  /** Высота слива прибора, мм. */
  height: number;
  ok: boolean;
}

export interface DrainProfile {
  /** Уклон, % (свой у трассы или рекомендуемый). */
  slope: number;
  slopeAuto: boolean;
  /** Диаметр трубы — наибольший из привязанных сливов, мм. */
  diameter: number;
  rule: { normal: number; min: number };
  /** Где стояк: у начала / у конца трассы; 'assumed' — не привязан, считаем от начала. */
  riser: 'start' | 'end' | 'assumed';
  /** Высота врезки в стояк, мм. */
  inlet: number;
  /** Длина по плану от стояка до дальнего конца, мм, и перепад на ней. */
  length: number;
  drop: number;
  points: DrainPoint[];
}

/** Профиль канализационной трассы; не канализация или зона — null. */
export function drainProfile(v: Variant, r: EngRoute, s: S): DrainProfile | null {
  if (r.system !== 'drain' || r.zone || r.points.length < 2) return null;
  const pts = routePoints(v, r);
  const n = pts.length;
  const isRiser = (id: Id | null) => !!id && v.points[id]?.type === 'riserDrain';
  const riser: DrainProfile['riser'] = isRiser(r.attach[0]) ? 'start' : isRiser(r.attach[n - 1]) ? 'end' : 'assumed';
  const order = riser === 'end' ? [...pts.keys()].reverse() : [...pts.keys()];
  // расстояние по трассе от стояка до каждой вершины (по вершинам; у кривой — приближённо)
  const along = new Array<number>(n).fill(0);
  for (let k = 1; k < order.length; k++) along[order[k]] = along[order[k - 1]] + dist(pts[order[k - 1]], pts[order[k]]);
  const length = along[order[order.length - 1]];
  const fixtures = r.attach.map((id, i) => ({ id, i, p: id ? v.points[id] : undefined })).filter((x): x is { id: Id; i: number; p: EngPoint } => !!x.p && x.p.type !== 'riserDrain');
  const diameter = Math.max(50, ...fixtures.map((x) => pointDiameter(x.p)));
  const rule = slopeRule(diameter);
  const slope = r.slope ?? rule.normal;
  const inlet = routeZ(r, s);
  const points = fixtures.map(({ id, i, p }) => {
    const need = inlet + (slope / 100) * along[i];
    return { id, dist: along[i], need, height: p.height, ok: p.height + 0.5 >= need };
  });
  return { slope, slopeAuto: r.slope === undefined, diameter, rule, riser, inlet, length, drop: (slope / 100) * length, points };
}

/** Замечания по уклону: слив ниже трубы — критично; уклон меньше нормы или круче 15 % — замечание. */
export function drainIssues(v: Variant, s: S): { key: string; message: string; level: 'critical' | 'note'; ids: Id[] }[] {
  const out: { key: string; message: string; level: 'critical' | 'note'; ids: Id[] }[] = [];
  for (const r of Object.values(v.routes ?? {})) {
    const pr = drainProfile(v, r, s);
    if (!pr) continue;
    const name = r.label ? `Канализация «${r.label}»` : 'Канализация';
    if (pr.slope < pr.rule.min)
      out.push({ key: `drain-slope-${r.id}`, message: `${name}: уклон ${fmt(pr.slope)} % меньше наименьшего ${fmt(pr.rule.min)} % для Ø${pr.diameter}`, level: 'note', ids: [] });
    if (pr.slope > SLOPE_MAX) out.push({ key: `drain-steep-${r.id}`, message: `${name}: уклон ${fmt(pr.slope)} % круче ${SLOPE_MAX} % — вода уходит быстрее стоков, засоры`, level: 'note', ids: [] });
    for (const q of pr.points) {
      if (q.ok) continue;
      const p = v.points[q.id];
      const what = p.appliance || p.label || pointType(p.type)?.name || 'Слив';
      out.push({
        key: `drain-low-${r.id}-${q.id}`,
        message: `${what}: низ слива на высоте ${Math.round(q.height - pr.diameter / 2)} мм — ниже трубы с уклоном ${fmt(pr.slope)} % (нужно не ниже ${Math.ceil(q.need - pr.diameter / 2)} мм) — поднимите слив, опустите врезку в стояк или укоротите трассу`,
        level: 'critical',
        ids: [q.id],
      });
    }
  }
  return out;
}

const fmt = (x: number) => (Math.round(x * 10) / 10).toString().replace('.', ',');

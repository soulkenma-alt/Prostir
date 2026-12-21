// Плинтусы и пороги (ТЗ 29.11.2026, п. 51, 57): длина плинтуса по контуру покрытия пола (с коробами и колоннами) минус
// дверные проёмы и проходы на этом контуре; пороги — в проёмах между помещениями с разным покрытием или перепадом пола.
// Без React/Konva.
import type { FloorFinish } from '../../model/finish';
import { getMaterial } from '../../model/finishCatalog';
import { openingCenter } from '../../model/ops';
import type { Id, Point, Project, Variant } from '../../model/types';
import { doorSteps, floorPieces } from './floorFinish';
import { dist, dot, normalize, sub } from '../vec';
import { pointInPolygon } from '../polygon';
import { getDerived } from '../derived';
import type { Opening } from '../../model/types';
import { hasBalconyDoor } from '../../model/windowLayout';

/**
 * Насколько далеко от центра проёма (поперёк стены) он режет плинтус, мм (14.12.2026): на всю толщину стены и совпавших с ней
 * стен соседней комнаты (пара стен) — иначе плинтус соседа шёл сплошь через дверь.
 */
export function openingReach(v: Variant, o: Opening, c: Point): number {
  const { geom } = getDerived(v);
  const g = geom.walls.get(o.wallId);
  const t = v.walls[o.wallId]?.thickness ?? 0;
  if (!g) return t / 2 + 30;
  const d = normalize(sub(g.b, g.a));
  let reach = t / 2;
  for (const w of geom.walls.values()) {
    const wd = normalize(sub(w.b, w.a));
    if (Math.abs(d.x * wd.y - d.y * wd.x) > 0.02) continue;
    // центр проёма — в пределах длины стены
    const L = dist(w.a, w.b);
    const along = dot(sub(c, w.a), wd);
    if (along < -1 || along > L + 1) continue;
    const faces = [w.minFace, w.maxFace].map(([a, b]) => segDist(c, a, b));
    const near = Math.min(...faces);
    // стена касается или накладывается на стену проёма
    if (w.wall.id !== o.wallId && near > reach + 5) continue;
    reach = Math.max(reach, ...faces);
  }
  return reach + 30;
}

export interface SkirtingInfo {
  /** Контур покрытия, мм. */
  perimeter: number;
  /** Вычтено на проёмы, мм, и сколько их. */
  openings: number;
  openingCount: number;
  /** Длина плинтуса, мм. */
  length: number;
  /** Штук (по длине планки материала, с запасом) — если у материала задана длина. */
  pieces?: number;
  materialId?: Id;
}

function segDist(p: Point, a: Point, b: Point): number {
  const d = sub(b, a);
  const L = Math.hypot(d.x, d.y);
  if (L < 1e-9) return dist(p, a);
  const t = Math.max(0, Math.min(L, dot(sub(p, a), normalize(d))));
  const n = normalize(d);
  return dist(p, { x: a.x + n.x * t, y: a.y + n.y * t });
}

/** Плинтус покрытия: нет — у покрытия выключен (skirting.off) или нет участков. */
export function skirtingOf(v: Variant, p: Pick<Project, 'materials'>, f: FloorFinish): SkirtingInfo | null {
  if (f.skirting?.off) return null;
  const rings = floorPieces(v)
    .filter((x) => x.finishId === f.id)
    .flatMap((x) => x.polys.flat());
  if (!rings.length) return null;
  const segs = rings.flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length]] as [Point, Point]));
  const perimeter = segs.reduce((s, [a, b]) => s + dist(a, b), 0);
  let openings = 0;
  let openingCount = 0;
  for (const o of Object.values(v.openings)) {
    if (o.kind === 'window' && !hasBalconyDoor(o)) continue;
    if (o.kind === 'hole' && o.cut) continue; // ниша — плинтус идёт по ней
    const c = openingCenter(v, o);
    const w = v.walls[o.wallId];
    if (!c || !w) continue;
    // проём на контуре этого покрытия: центр в пределах толщины стены (и пары стен) от стороны контура
    const reach = openingReach(v, o, c);
    if (segs.some(([a, b]) => segDist(c, a, b) <= reach)) {
      openings += o.width;
      openingCount++;
    }
  }
  const length = Math.max(0, perimeter - openings);
  const m = getMaterial(p, f.skirting?.materialId);
  const pieces = m?.length ? Math.ceil((length * (1 + (m.waste ?? 5) / 100)) / m.length - 1e-9) : undefined;
  return { perimeter, openings, openingCount, length, ...(pieces !== undefined ? { pieces } : {}), ...(f.skirting?.materialId ? { materialId: f.skirting.materialId } : {}) };
}

export interface ThresholdInfo {
  openingId: Id;
  width: number;
  /** Перепад, мм (по модулю). */
  step: number;
  why: string;
  rooms: [string, string];
  materialId?: Id;
}

/** Пороги: проём между помещениями, где разное покрытие или перепад ≥ 0,5 мм. Материал — у любой из сторон (первый заданный). */
export function thresholdsOf(v: Variant): ThresholdInfo[] {
  const out: ThresholdInfo[] = [];
  for (const s of doorSteps(v)) {
    const fa = v.finishes.floors[s.a.finishId];
    const fb = v.finishes.floors[s.b.finishId];
    const step = Math.abs(s.delta);
    const diffMat = fa?.materialId !== fb?.materialId;
    if (!diffMat && step < 0.5) continue;
    const o = v.openings[s.openingId];
    out.push({
      openingId: s.openingId,
      width: o?.width ?? 0,
      step,
      why: [diffMat ? 'разные покрытия' : '', step >= 0.5 ? `перепад ${Math.round(step)} мм` : ''].filter(Boolean).join(', '),
      rooms: [s.a.room.displayName, s.b.room.displayName],
      ...((fa?.thresholdMaterialId ?? fb?.thresholdMaterialId) ? { materialId: fa?.thresholdMaterialId ?? fb?.thresholdMaterialId } : {}),
    });
  }
  return out;
}

/** Высота и толщина плинтуса по умолчанию, мм (у материала — ширина = высота планки, толщина — своя). */
export const SKIRTING_H = 60;
export const SKIRTING_T = 15;

export interface SkirtingRun {
  a: Point;
  b: Point;
  /** Внутрь помещения (единичный). */
  inward: Point;
}

/** Где лежит плинтус: участки контура покрытия без проёмов (дверь, балконная дверь, проход) — для плана и 3D. */
export function skirtingRuns(v: Variant, f: FloorFinish): SkirtingRun[] {
  if (f.skirting?.off) return [];
  const pcs = floorPieces(v).filter((x) => x.finishId === f.id);
  const out: SkirtingRun[] = [];
  const inside = (q: Point) => pcs.some((pc) => pc.polys.some(([outer, ...holes]) => pointInPolygon(q, outer) && !holes.some((h) => pointInPolygon(q, h))));
  const cuts = Object.values(v.openings)
    .filter((o) => !(o.kind === 'window' && !hasBalconyDoor(o)) && !(o.kind === 'hole' && o.cut))
    .map((o) => {
      const c = openingCenter(v, o);
      return { c, half: o.width / 2, reach: c ? openingReach(v, o, c) : 0 };
    })
    .filter((x): x is { c: Point; half: number; reach: number } => !!x.c);
  for (const pc of pcs)
    for (const r of pc.polys.flat())
      r.forEach((a, i) => {
        const b = r[(i + 1) % r.length];
        const L = dist(a, b);
        if (L < 1) return;
        const d = normalize(sub(b, a));
        let n = { x: -d.y, y: d.x };
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (!inside({ x: mid.x + n.x * 5, y: mid.y + n.y * 5 })) n = { x: -n.x, y: -n.y };
        // интервалы проёмов на этой стороне
        const gaps = cuts
          .filter((x) => segDist(x.c, a, b) <= x.reach)
          .map((x) => {
            const t = dot(sub(x.c, a), d);
            return [t - x.half, t + x.half] as [number, number];
          })
          .sort((p, q) => p[0] - q[0]);
        let t0 = 0;
        for (const [g0, g1] of [...gaps, [L, L] as [number, number]]) {
          const e = Math.min(L, Math.max(t0, g0));
          if (e - t0 > 20) out.push({ a: { x: a.x + d.x * t0, y: a.y + d.y * t0 }, b: { x: a.x + d.x * e, y: a.y + d.y * e }, inward: n });
          t0 = Math.max(t0, Math.min(L, g1));
        }
      });
  return out;
}

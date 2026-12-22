// Проверки углового механизма в плане: статус паспорта (F04), конфликты с паспортом и корпусом (F03), совместимость
// с устройством корпуса, ход механизма (закрыт / половина / открыт) против стен, коробов, соседней мебели и её ручек (F05).
// Ничего не исправляет — только сообщает.
import polygonClipping, { type Polygon } from 'polygon-clipping';
import { cabinetOf } from '../../model/cabinet';
import { MECH_NAMES, STATUS_TEXT, mechanismCompat } from '../../model/cornerMechanism';
import { isSolidWall } from '../../model/wallKind';
import type { FurnitureItem, Id, Point, Variant } from '../../model/types';
import { boxObstacles } from '../walls/boxes';
import { cabinetParts } from '../furniture/cabinetParts';
import type { PlanWarning } from '../furniture/clearance';
import { footprint, toWorld } from '../furniture/furniture';
import { furniturePieces } from '../furniture/furnitureShape';
import type { WallGeometry } from '../walls/joints';
import { mechanismGeom, mechanismSweep } from './mechanism';
import { signedArea } from '../polygon';

const ring = (p: Point[]): Polygon => [[...p.map((q) => [q.x, q.y] as [number, number]), [p[0].x, p[0].y]]];

function overlap(a: Point[], b: Point[]): number {
  const bx = (p: Point[]) => [Math.min(...p.map((q) => q.x)), Math.max(...p.map((q) => q.x)), Math.min(...p.map((q) => q.y)), Math.max(...p.map((q) => q.y))];
  const [ax0, ax1, ay0, ay1] = bx(a);
  const [bx0, bx1, by0, by1] = bx(b);
  if (ax1 <= bx0 + 0.5 || bx1 <= ax0 + 0.5 || ay1 <= by0 + 0.5 || by1 <= ay0 + 0.5) return 0;
  let s = 0;
  for (const poly of polygonClipping.intersection(ring(a), ring(b)))
    for (const [k, r] of poly.entries()) {
      const area = Math.abs(signedArea(r.slice(0, -1).map(([x, y]) => ({ x, y }))));
      s += k === 0 ? area : -area;
    }
  return s;
}

type Obstacle = { poly: Point[]; z0: number; z1: number; name: string; id?: Id };
const STEP = ['в закрытом положении', 'на половине хода', 'при полном открывании'];

export interface MechIssue {
  key: string;
  text: string;
  level: 'critical' | 'note';
  ids: Id[];
}

/** Замечания по механизмам одного предмета (obstacles — всё вокруг, в мировых координатах). */
export function mechanismItemIssues(f: FurnitureItem, obstacles: Obstacle[], hostedIds: Set<Id> = new Set()): MechIssue[] {
  const c = cabinetOf(f);
  const m = c?.mechanism;
  if (!c || !m) return [];
  const name = `«${f.name}», ${MECH_NAMES[m.kind]}`;
  const out: MechIssue[] = [];
  const bad = mechanismCompat(m.kind, c);
  if (bad) {
    out.push({ key: `mech-compat-${f.id}`, text: `${name}: не подходит к корпусу — ${bad}`, level: 'critical', ids: [f.id] });
    return out;
  }
  const g = mechanismGeom(f, c);
  if (!g) return out;
  if (g.status !== 'confirmed') out.push({ key: `mech-status-${f.id}`, text: `${name}: ${STATUS_TEXT[g.status].toLowerCase()}`, level: 'note', ids: [f.id] });
  for (const [i, t] of g.conflicts.entries()) out.push({ key: `mech-conf-${f.id}-${i}`, text: `${name}: ${t} — механизм в этом корпусе не работает и не показан`, level: 'critical', ids: [f.id] });
  if (g.conflicts.length) return out;
  const seen = new Set<string>();
  for (const { p, parts } of mechanismSweep(f, c)) {
    const step = STEP[p === 0 ? 0 : p < 1 ? 1 : 2];
    for (const part of parts) {
      const poly = part.poly.map((q) => toWorld(f, q));
      const z0 = f.elevation + part.z0;
      const z1 = f.elevation + part.z1;
      for (const o of obstacles) {
        if (o.id === f.id || (o.id && hostedIds.has(o.id))) continue;
        if (Math.min(z1, o.z1) - Math.max(z0, o.z0) <= 1) continue;
        if (overlap(poly, o.poly) <= 25) continue;
        const k = `${o.name}`;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({
          key: `mech-hit-${f.id}-${o.id ?? o.name}`,
          text: `${name}: ${part.name.toLowerCase()} ${step} задевает ${o.name}${g.travelApprox ? ' (ход приблизительный, без паспорта)' : ''}`,
          level: 'critical',
          ids: o.id ? [f.id, o.id] : [f.id],
        });
      }
    }
  }
  return out;
}

/** Препятствия плана для хода механизмов: стены, короба, мебель (реальный контур) и ручки корпусной мебели. */
export function mechanismObstacles(v: Variant, g: WallGeometry): Obstacle[] {
  const items = Object.values(v.furniture);
  return [
    ...[...g.walls.values()].filter((w) => isSolidWall(w.wall)).map((w) => ({ poly: w.polygon, z0: 0, z1: 1e4, name: 'стену' })),
    ...Object.values(v.boxes ?? {}).flatMap((b) => boxObstacles([b]).map((poly) => ({ poly, z0: b.elevation ?? 0, z1: b.height === null ? 1e4 : (b.elevation ?? 0) + b.height, name: 'короб' }))),
    ...items.flatMap((o) => furniturePieces(o).map((poly) => ({ poly, z0: o.elevation, z1: o.elevation + o.height, name: `«${o.name}»`, id: o.id }))),
    ...items.flatMap((o) => {
      const c = cabinetOf(o);
      if (!c) return [];
      return cabinetParts(o, c)
        .filter((p) => p.role === 'handle')
        .map((p) => ({ poly: p.poly.map((q) => toWorld(o, q)), z0: o.elevation + p.z0, z1: o.elevation + p.z1, name: `ручку «${o.name}»`, id: o.id }));
    }),
  ];
}

export function mechanismIssues(v: Variant, g: WallGeometry): PlanWarning[] {
  const items = Object.values(v.furniture).filter((f) => f.cabinet?.mechanism);
  if (!items.length) return [];
  const obstacles = mechanismObstacles(v, g);
  const out: PlanWarning[] = [];
  for (const f of items) {
    const hosted = new Set(Object.values(v.furniture).filter((a) => a.host?.cabinetId === f.id).map((a) => a.id));
    for (const k of mechanismItemIssues(f, obstacles, hosted)) out.push({ key: k.key, kind: 'cabinet', message: k.text, level: k.level, furnitureIds: k.ids, polygon: footprint(f) });
  }
  return out;
}

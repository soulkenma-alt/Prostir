// Щит или шкаф, утопленный в стену (22.12.2026): корпус внутри стены, наружу выступает только рамка с дверцей.
// `EngPoint.recess` — на сколько вошёл, мм: считается по толщине стены при каждой правке (в тонкой стене шкаф выступает на остаток).
import { isBox, pointBody } from './pointLook';
import { nicheOf } from './pointNiche';
import { boxPolygon } from '../geometry/walls/boxes';
import type { EngPoint, Point, Variant } from './types';

/** Сколько стены остаётся за шкафом, мм. */
export const RECESS_BACK = 20;
/** Шкафы счётчиков ставятся сразу в стену; электрощит и слаботочный — на стену, меняется в свойствах. */
export const recessedByDefault = (type: string): boolean => ['meterBox', 'waterBox', 'gasBox', 'hatch'].includes(type);

/** Глубина короба за его стороной, мм. */
function sideDepth(poly: Point[], edge: number): number {
  const [a, b] = [poly[edge % poly.length], poly[(edge + 1) % poly.length]];
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return Math.max(...poly.map((q) => Math.abs((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) / l));
}

/** На сколько шкаф войдёт в свою стену, мм. */
export function recessFor(v: Variant, p: EngPoint): number {
  const wall = p.host ? v.walls[p.host.wallId] : undefined;
  const body = isBox(p.type) ? pointBody({ type: p.type, size: p.size }) : null;
  const box = p.onBox && body ? v.boxes?.[p.onBox.id] : undefined;
  if (box && body) return Math.max(0, Math.min(body.d, Math.round(sideDepth(boxPolygon(box), p.onBox!.edge)) - RECESS_BACK));
  return wall && body ? Math.max(0, Math.min(body.d, wall.thickness - RECESS_BACK - (nicheOf(v, p)?.deep ?? 0))) : 0;
}

/** Правка плана: глубина утопленных шкафов — по их нынешней стене (0 — утопить некуда: стены нет или она тонкая). */
export function syncRecess(v: Variant): Variant {
  let points = v.points;
  for (const p of Object.values(v.points ?? {})) {
    if (p.recess === undefined) continue;
    const recess = isBox(p.type) ? recessFor(v, p) : undefined;
    if (recess !== p.recess) points = { ...points, [p.id]: { ...p, recess } };
  }
  return points === v.points ? v : { ...v, points };
}

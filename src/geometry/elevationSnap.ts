// Выравнивание на развёртке (22.12.2026): вдоль стены — центры и края остального на ней, по высоте — низ, центр и верх.
import type { ElevItem } from './elevation';

const near = (tos: number[], d: number, tol: number) => tos.filter((to) => Math.abs(to - d) < tol).sort((x, y) => Math.abs(x - d) - Math.abs(y - d))[0] ?? null;
const cx = (x: ElevItem) => (x.x0 + x.x1) / 2;
const cz = (x: ElevItem) => (x.z0 + x.z1) / 2;

export function itemSnap(it: ElevItem, others: ElevItem[], dx: number, tol: number): number | null {
  return (
    near(
      others.map((o) => cx(o) - cx(it)),
      dx,
      tol,
    ) ??
    near(
      others.flatMap((o) => [o.x0, o.x1].flatMap((x) => [x - it.x0, x - it.x1])),
      dx,
      tol,
    )
  );
}

/** Точка по высоте: сначала низ к низу (так меряют рамки), потом центр и верх других точек, потом края проёмов и мебели. */
export function itemSnapZ(it: ElevItem, others: ElevItem[], dz: number, tol: number): number | null {
  const pts = others.filter((o) => o.kind === 'point');
  const rest = others.filter((o) => o.kind !== 'point');
  return (
    near(
      pts.map((o) => o.z0 - it.z0),
      dz,
      tol,
    ) ??
    near(
      pts.flatMap((o) => [cz(o) - cz(it), o.z1 - it.z1]),
      dz,
      tol,
    ) ??
    near(
      rest.flatMap((o) => [o.z0, o.z1].filter((z) => z > 1).flatMap((z) => [z - it.z0, z - it.z1])),
      dz,
      tol,
    )
  );
}

/** Направляющие: с чем совпал предмет, сдвинутый на dx, dz. */
export function snapGuides(it: ElevItem, others: ElevItem[], dx: number, dz: number): { x?: number; z?: number; a: number; b: number }[] {
  const out: { x?: number; z?: number; a: number; b: number }[] = [];
  const eq = (p: number, q: number) => Math.abs(p - q) < 0.6;
  const vert = others.find((o) => eq(cx(o), cx(it) + dx)) ?? others.find((o) => [o.x0, o.x1].some((x) => eq(x, it.x0 + dx) || eq(x, it.x1 + dx)));
  if (vert) {
    const x = eq(cx(vert), cx(it) + dx) ? cx(vert) : [vert.x0, vert.x1].find((q) => eq(q, it.x0 + dx) || eq(q, it.x1 + dx))!;
    out.push({ x, a: Math.min(vert.z0, it.z0 + dz), b: Math.max(vert.z1, it.z1 + dz) });
  }
  if (it.kind === 'point') {
    const pairs = (o: ElevItem): [number, number][] =>
      o.kind === 'point'
        ? [
            [o.z0, it.z0],
            [cz(o), cz(it)],
            [o.z1, it.z1],
          ]
        : [o.z0, o.z1].filter((z) => z > 1).flatMap((z) => [[z, it.z0] as [number, number], [z, it.z1] as [number, number]]);
    for (const o of [...others].sort((p, q) => Number(q.kind === 'point') - Number(p.kind === 'point'))) {
      const m = pairs(o).find(([z, own]) => eq(z, own + dz));
      if (!m) continue;
      out.push({ z: m[0], a: Math.min(o.x0, it.x0 + dx), b: Math.max(o.x1, it.x1 + dx) });
      break;
    }
  }
  return out;
}

// Две рамки (розетки, выключатели) на одной грани стены налезают друг на друга (22.12.2026): так не поставить.
import { pointPos } from '../../model/eng';
import { pointBox } from '../../model/pointSize';
import { pointFrame } from '../../model/socketBlock';
import type { EngPoint, Point, Variant } from '../../model/types';

/** Рамки вплотную — нормально; налезли больше этого — ошибка, мм. */
const TOL = 5;

export function frameClashes(v: Variant): { a: EngPoint; b: EngPoint; at: Point }[] {
  const list = Object.values(v.points ?? {})
    .filter((p) => p.host && v.walls[p.host.wallId] && pointFrame(p))
    .map((p) => {
      const pos = pointPos(v, p);
      const r = (pos.rotation * Math.PI) / 180;
      return { p, pos, u: { x: Math.cos(r), y: Math.sin(r) }, box: pointBox(p) };
    });
  const out: { a: EngPoint; b: EngPoint; at: Point }[] = [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      if (a.u.x * b.u.x + a.u.y * b.u.y < 0.999) continue;
      const [dx, dy] = [b.pos.x - a.pos.x, b.pos.y - a.pos.y];
      if (Math.abs(-dx * a.u.y + dy * a.u.x) > 60) continue;
      const along = (a.box.w + b.box.w) / 2 - Math.abs(dx * a.u.x + dy * a.u.y);
      const up = Math.min(a.p.height + a.box.hi, b.p.height + b.box.hi) - Math.max(a.p.height + a.box.lo, b.p.height + b.box.lo);
      if (along > TOL && up > TOL) out.push({ a: a.p, b: b.p, at: { x: (a.pos.x + b.pos.x) / 2, y: (a.pos.y + b.pos.y) / 2 } });
    }
  return out;
}

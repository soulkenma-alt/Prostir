// Светильник, розетка или прибор поверх окна, двери или прохода (23.12.2026): так не закрепить — место рядом с проёмом.
import { hostOnWall, pointPos } from '../../model/eng';
import { pointBox, type SizedPoint } from '../../model/pointSize';
import type { EngPoint, Id, Opening, Variant, WallHost } from '../../model/types';
import { hasBalconyDoor } from '../../model/windowLayout';
import { getDerived } from '../derived';
import { dot, sub } from '../vec';
import { openingGeom, wallPoint } from '../walls/openings';
import { pointTieDims } from './eng';

/** Зазор от края проёма, мм. */
const GAP = 50;
type Placed = SizedPoint & Pick<EngPoint, 'height'> & { host: WallHost };

/** Проёмы на высоте прибора в этой стене (и в наложенной стене соседней комнаты): края вдоль стены от середины прибора. */
function openingsAt(v: Variant, p: Placed): { o: Opening; a: number; b: number }[] {
  const { geom } = getDerived(v);
  const wall = v.walls[p.host.wallId];
  if (!wall) return [];
  const at = pointPos(v, { host: p.host, x: 0, y: 0, rotation: 0 } as EngPoint);
  const box = pointBox(p);
  const [A, B] = [v.nodes[wall.startNodeId], v.nodes[wall.endNodeId]];
  const along = sub(B, A);
  return Object.values(v.openings).flatMap((o) => {
    if (o.cut?.kind === 'recess') return [];
    const og = openingGeom(geom, o);
    if (!og) return [];
    const z0 = o.kind === 'door' || hasBalconyDoor(o) ? 0 : o.sill;
    if (p.height + box.lo >= z0 + o.height + (z0 === o.sill ? 0 : o.sill) - 1 || p.height + box.hi <= z0 + 1) return [];
    const q = sub(at, wallPoint(og, og.s0, 0));
    const t = dot(q, og.n);
    if (Math.abs(dot(og.n, along)) > 0.02 * Math.hypot(along.x, along.y) || t < og.oMin - 5 || t > og.oMax + 5) return [];
    const s = dot(q, og.dir);
    const [a, b] = [-s, og.s1 - og.s0 - s];
    return [dot(og.dir, along) > 0 ? { o, a, b } : { o, a: -b, b: -a }];
  });
}

/** Проём, на который налезает прибор. */
export function openingUnder(v: Variant, p: Placed): Opening | null {
  if (p.host.reveal) return null;
  const half = pointBox(p).w / 2;
  return openingsAt(v, p).find((x) => x.a < half - 1 && x.b > 1 - half)?.o ?? null;
}

/** Ближайшее место рядом с проёмом, где прибор помещается целиком; null — и так не мешает или места нет. */
export function besideOpening(v: Variant, p: Placed, room: { toStart: number; toEnd: number } | null): WallHost | null {
  if (!openingUnder(v, p)) return null;
  const half = pointBox(p).w / 2;
  const list = openingsAt(v, p);
  const spots = [GAP, 0].flatMap((g) =>
    list
      .flatMap((x) => [x.a - half - g, x.b + half + g])
      .filter((d) => list.every((x) => d + half <= x.a + 0.5 || d - half >= x.b - 0.5) && (!room || (d - half >= -room.toStart - 0.5 && d + half <= room.toEnd + 0.5)))
      .sort((a, b) => Math.abs(a) - Math.abs(b))
      .slice(0, 1),
  );
  return spots.length ? hostOnWall(v, { ...p.host, offset: p.host.offset + spots[0] }) : null;
}

/** Все точки поверх проёмов. */
export function pointsOverOpenings(v: Variant): { id: Id; opening: Opening }[] {
  return Object.values(v.points ?? {}).flatMap((p) => {
    const o = p.host && v.walls[p.host.wallId] ? openingUnder(v, p as Placed) : null;
    return o ? [{ id: p.id, opening: o }] : [];
  });
}

/**
 * Приборы, оказавшиеся поверх проёма, — рядом с ним (23.12.2026). prev — план до правки: сдвигаются только те, кого накрыл новый или
 * передвинутый проём; без prev — все (проект прежней версии при открытии). Поставленное поверх нарочно (Alt) правки не трогают.
 */
export function offOpenings(v: Variant, prev?: Variant): Variant {
  if (prev && prev.openings === v.openings) return v;
  let points = v.points;
  for (const { id } of pointsOverOpenings(v)) {
    const p = v.points[id];
    const was = prev?.points[id];
    if (prev && (!was?.host || !prev.walls[was.host.wallId] || openingUnder(prev, was as Placed) || (was.host !== p.host && (was.host.wallId !== p.host!.wallId || Math.abs(was.host.offset - p.host!.offset) > 1)))) continue;
    const host = besideOpening(v, p as Placed, pointTieDims(v, p));
    if (host) points = { ...points, [id]: { ...p, host, ...pointAt(v, { ...p, host }) } };
  }
  return points === v.points ? v : { ...v, points };
}
const pointAt = (v: Variant, p: EngPoint) => {
  const { x, y, rotation } = pointPos(v, p);
  return { x, y, rotation };
};

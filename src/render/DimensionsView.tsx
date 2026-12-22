import { Group, Text } from 'react-konva';
import type { Derived } from '../geometry/derived';
import { simplifyPolygon } from '../geometry/polygon';
import { wallOffsets } from '../geometry/walls/joints';
import { add, angleOf, dist, midpoint, normalize, perp, scale as vscale, sub } from '../geometry/vec';
import { formatLength } from '../model/units';
import type { DuctBox, LengthUnit, Point } from '../model/types';
import { boxOnFloor, freeSegments } from '../geometry/walls/boxes';
import { COLORS, FONT, readableAngleDeg } from './style';

interface Props {
  /** Короба: стена у короба подписывается только свободной частью. */
  boxes: DuctBox[];
  derived: Derived;
  scale: number;
  unit: LengthUnit;
  showOuter: boolean;
  /** Значки инженерии у стен: подпись длины отодвигается вдоль стены, чтобы не лечь на них. */
  avoid?: { at: Point; back: number; fwd: number }[];
}

interface Dim {
  key: string;
  at: Point;
  angle: number;
  text: string;
  len: number;
}

/** Отрезок a→b, подпись смещена в сторону side (единичный вектор) на offsetPx. */
function dimFor(key: string, a: Point, b: Point, side: Point, offsetMm: number, unit: LengthUnit): Dim {
  return {
    key,
    at: add(midpoint(a, b), vscale(side, offsetMm)),
    angle: angleOf(sub(b, a)),
    text: formatLength(dist(a, b), unit),
    len: dist(a, b),
  };
}

export function DimensionsView({ boxes, derived, scale, unit, showOuter, avoid = [] }: Props) {
  const fontSize = 11 / scale;
  const minLen = 28 / scale;
  const pad = 9 / scale;
  const dims: Dim[] = [];

  // Внутренние размеры — по чистовому контуру каждой комнаты.
  for (const r of derived.rooms) {
    // почти прямое продолжение (разные стены, грани расходятся до 3 мм) — одна длина
    const poly = simplifyPolygon(r.contour, 3);
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length];
      const inward = normalize(perp(sub(b, a)));
      // у стены с коробом подписываем только свободную часть
      freeSegments(a, b, boxes.filter(boxOnFloor)).forEach(([p, q], j) => {
        if (dist(p, q) < minLen) return;
        dims.push(dimFor(`${r.key}-${i}-${j}`, p, q, inward, pad, unit));
      });
    });
  }

  for (const g of derived.geom.walls.values()) {
    const sides = derived.roomSides.get(g.wall.id);
    const n = normalize(perp(sub(g.b, g.a)));
    if (!sides) {
      // стена вне комнат — длина по опорной линии
      if (g.length < minLen) continue;
      const [oMin, oMax] = wallOffsets(g.wall);
      const off = Math.abs(oMax) >= Math.abs(oMin) ? -pad : pad;
      dims.push(dimFor(`w-${g.wall.id}`, g.a, g.b, n, off, unit));
    } else if (showOuter && sides.min !== sides.max) {
      // наружный размер — по грани, не обращённой в комнату
      const face = sides.max ? g.minFace : g.maxFace;
      const out = sides.max ? vscale(n, -1) : n;
      if (dist(face[0], face[1]) < minLen) continue;
      dims.push(dimFor(`o-${g.wall.id}`, face[0], face[1], out, pad, unit));
    }
  }

  if (avoid.length)
    for (const d of dims) {
      // вдоль стены — вправо или вниз, как у подписей точек
      const c = { x: Math.cos(d.angle), y: Math.sin(d.angle) };
      const u = (Math.abs(c.x) > 0.7 ? c.x : c.y) < 0 ? vscale(c, -1) : c;
      const own = 20 / scale;
      const near = avoid.map((q) => ({ ...q, s: (q.at.x - d.at.x) * u.x + (q.at.y - d.at.y) * u.y, t: Math.abs((q.at.y - d.at.y) * u.x - (q.at.x - d.at.x) * u.y) })).filter((q) => q.t * scale < 24);
      const free = (k: number) => near.every((q) => k + own < q.s - q.back || k - own > q.s + q.fwd);
      const max = d.len / 2 - own;
      const spot = [0, ...near.flatMap((q) => [q.s - q.back - own - 1 / scale, q.s + q.fwd + own + 1 / scale])]
        .filter((k) => Math.abs(k) <= max && free(k))
        .sort((x, y) => Math.abs(x) - Math.abs(y))[0];
      if (spot) d.at = add(d.at, vscale(u, spot));
    }

  const boxW = 120 / scale;
  return (
    <Group listening={false}>
      {dims.map((d) => (
        <Text
          key={d.key}
          x={d.at.x}
          y={d.at.y}
          width={boxW}
          offsetX={boxW / 2}
          offsetY={fontSize / 2}
          rotation={readableAngleDeg(d.angle)}
          align="center"
          text={d.text}
          fontSize={fontSize}
          fontFamily={FONT}
          fill={COLORS.dimText}
        />
      ))}
    </Group>
  );
}

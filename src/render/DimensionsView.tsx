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
}

interface Dim {
  key: string;
  at: Point;
  angle: number;
  text: string;
}

/** Отрезок a→b, подпись смещена в сторону side (единичный вектор) на offsetPx. */
function dimFor(key: string, a: Point, b: Point, side: Point, offsetMm: number, unit: LengthUnit): Dim {
  return {
    key,
    at: add(midpoint(a, b), vscale(side, offsetMm)),
    angle: angleOf(sub(b, a)),
    text: formatLength(dist(a, b), unit),
  };
}

export function DimensionsView({ boxes, derived, scale, unit, showOuter }: Props) {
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

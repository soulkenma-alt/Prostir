import { openingSpan } from '../geometry/walls/roomSpan';
import { Group, Line, Text } from 'react-konva';
import type { Derived } from '../geometry/derived';
import { openingDimSide, openingGeom, wallPoint } from '../geometry/walls/openings';
import { formatLength } from '../model/units';
import type { LengthUnit, Opening, Point } from '../model/types';
import { COLORS, FONT, flat, readableAngleDeg } from './style';

interface Props {
  openings: Opening[];
  derived: Derived;
  scale: number;
  unit: LengthUnit;
}

/**
 * Привязочные размеры проёмов: цепочка «угол — проём — угол» вдоль грани стены
 * со стороны комнаты (у дверей — со стороны открывания).
 */
export function OpeningDims({ openings, derived, scale, unit }: Props) {
  // дальше подписей размеров комнаты (они в 9 px от грани)
  const pad = 30 / scale;
  const tick = 4 / scale;
  const fontSize = 10 / scale;
  return (
    <Group listening={false}>
      {openings.map((o) => {
        const og = openingGeom(derived.geom, o);
        if (!og) return null;
        const side = openingDimSide(o, derived.roomSides.get(o.wallId));
        const [f0, f1] = openingSpan(derived, og, side);
        const t = side === 'max' ? og.oMax + pad : og.oMin - pad;
        const stops = [f0, og.s0, ...og.parts.slice(1).map((p) => p.s0), og.s1, f1].filter(
          (s, i, arr) => i === 0 || s - arr[i - 1] > 0.5,
        );
        const pt = (s: number): Point => wallPoint(og, s, t);
        const angle = readableAngleDeg(Math.atan2(og.dir.y, og.dir.x));
        // засечки под 45° — как на строительных чертежах
        const serif = { x: (og.dir.x + og.n.x) * tick * 0.7, y: (og.dir.y + og.n.y) * tick * 0.7 };
        const textShift = side === 'max' ? fontSize * 0.9 : -fontSize * 0.9;
        return (
          <Group key={o.id}>
            <Line points={flat([pt(stops[0]), pt(stops[stops.length - 1])])} stroke={COLORS.dimText} strokeWidth={0.7} strokeScaleEnabled={false} />
            {stops.map((s, i) => {
              const p = pt(s);
              return (
                <Line
                  key={`t${i}`}
                  points={[p.x - serif.x, p.y - serif.y, p.x + serif.x, p.y + serif.y]}
                  stroke={COLORS.dimText}
                  strokeWidth={1}
                  strokeScaleEnabled={false}
                />
              );
            })}
            {stops.slice(1).map((s, i) => {
              const a = stops[i];
              const len = s - a;
              if (len * scale < 14) return null;
              const mid = wallPoint(og, (a + s) / 2, t + textShift);
              const w = 80 / scale;
              return (
                <Text
                  key={`l${i}`}
                  x={mid.x}
                  y={mid.y}
                  width={w}
                  offsetX={w / 2}
                  offsetY={fontSize / 2}
                  rotation={angle}
                  align="center"
                  text={formatLength(len, unit)}
                  fontSize={fontSize}
                  fontFamily={FONT}
                  fill={a >= og.s0 - 0.5 && s <= og.s1 + 0.5 ? COLORS.selection : COLORS.dimText}
                />
              );
            })}
          </Group>
        );
      })}
    </Group>
  );
}

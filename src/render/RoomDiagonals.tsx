// Диагонали выбранной комнаты на плане (20.12.2026): пунктир с длиной и буквы углов — те же, что в окне «Обмер».
import { Fragment, useMemo } from 'react';
import { Group, Line, Text } from 'react-konva';
import type { NamedRoom } from '../geometry/derived';
import { cornerName, suggestDiagonals } from '../geometry/walls/measureSolve';
import { add, angleOf, dist, lerp, normalize, scale as mul, sub } from '../geometry/vec';
import { roomCorners } from '../model/roomMeasure';
import type { LengthUnit } from '../model/types';
import { formatLength } from '../model/units';
import { COLORS, flat, FONT, readableAngleDeg } from './style';

export function RoomDiagonals({ room, scale, unit }: { room: NamedRoom; scale: number; unit: LengthUnit }) {
  const { poly, lines } = useMemo(() => {
    const p = roomCorners(room);
    const s = suggestDiagonals(p);
    return { poly: p, lines: [...s.need, ...s.check] };
  }, [room]);
  const font = 12 / scale;
  const w = 90 / scale;
  return (
    <Group listening={false}>
      {lines.map(([i, j]) => {
        // подпись — на трети: у крест-накрест диагоналей середина общая
        const at = lerp(poly[i], poly[j], 0.3);
        return (
          <Fragment key={`${i}-${j}`}>
            <Line points={flat([poly[i], poly[j]])} stroke={COLORS.selection} strokeWidth={1} dash={[8, 5]} strokeScaleEnabled={false} />
            <Text
              x={at.x}
              y={at.y}
              width={w}
              offsetX={w / 2}
              offsetY={font * 1.15}
              rotation={readableAngleDeg(angleOf(sub(poly[j], poly[i])))}
              align="center"
              text={formatLength(dist(poly[i], poly[j]), unit)}
              fontSize={font}
              fontFamily={FONT}
              fontStyle="bold"
              fill={COLORS.selection}
            />
          </Fragment>
        );
      })}
      {poly.map((p, i) => {
        const q = add(p, mul(normalize(sub(room.labelPoint, p)), 22 / scale));
        return <Text key={i} x={q.x} y={q.y} offsetX={w / 2} offsetY={font / 2} width={w} align="center" text={cornerName(i)} fontSize={font} fontStyle="bold" fontFamily={FONT} fill={COLORS.selection} />;
      })}
    </Group>
  );
}

import { Group, Label, Line, Tag, Text } from 'react-konva';
import type { Point } from '../model/types';
import { COLORS, FONT, readableAngleDeg } from './style';

interface Props {
  from: Point;
  to: Point;
  text: string;
  scale: number;
  color?: string;
}

/** Размерная линия с засечками и подписью посередине. */
export function DimLine({ from, to, text, scale, color = COLORS.selection }: Props) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const tick = 5 / scale;
  // засечки под 45°
  const ux = len > 1e-9 ? dx / len : 1;
  const uy = len > 1e-9 ? dy / len : 0;
  const sx = (ux - uy) * tick * 0.7;
  const sy = (uy + ux) * tick * 0.7;
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const size = 11 / scale;
  // подпись — по центру линии (ширина — по числу знаков)
  const half = (text.length * size * 0.56) / 2 + 2 / scale;
  return (
    <Group listening={false}>
      <Line points={[from.x, from.y, to.x, to.y]} stroke={color} strokeWidth={1} strokeScaleEnabled={false} />
      {[from, to].map((p, i) => (
        <Line key={i} points={[p.x - sx, p.y - sy, p.x + sx, p.y + sy]} stroke={color} strokeWidth={1.4} strokeScaleEnabled={false} />
      ))}
      <Label x={mid.x} y={mid.y} offsetX={half} offsetY={size * 0.5 + 2 / scale} rotation={readableAngleDeg(Math.atan2(dy, dx))}>
        <Tag fill="rgba(255,255,255,0.92)" cornerRadius={2 / scale} pointerDirection="none" />
        <Text text={text} fontSize={size} padding={2 / scale} fontFamily={FONT} fill={color} fontStyle="600" />
      </Label>
    </Group>
  );
}

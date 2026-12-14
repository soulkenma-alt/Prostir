// Начальная точка раскладки и направление рядов на плане (разбор «Отделки», этап 3): кружок в начале сетки и стрелка вдоль рядов.
import { Arrow, Circle, Group } from 'react-konva';
import type { Point } from '../model/types';

export function LayoutOriginMark({ origin, angle, scale }: { origin: Point; angle: number; scale: number }) {
  const a = (angle * Math.PI) / 180;
  const L = 70 / scale;
  const end = { x: origin.x + Math.cos(a) * L, y: origin.y + Math.sin(a) * L };
  const col = '#2f7cf6';
  return (
    <Group listening={false}>
      <Circle x={origin.x} y={origin.y} radius={6 / scale} fill="#ffffff" stroke={col} strokeWidth={2 / scale} />
      <Circle x={origin.x} y={origin.y} radius={2 / scale} fill={col} />
      <Arrow points={[origin.x, origin.y, end.x, end.y]} stroke={col} fill={col} strokeWidth={2 / scale} pointerLength={8 / scale} pointerWidth={8 / scale} />
    </Group>
  );
}

// Клин-зазор у выбранной мебели: грань почти у стены, но стена не под прямым углом — показываем клин и его размеры
// (закрыть добором вручную). Только отрисовка; расчёт — geometry/furnitureRotate.ts.
import { Group, Line, Text } from 'react-konva';
import type { WallGap } from '../geometry/furniture/furnitureRotate';
import { COLORS, FONT, readableAngleDeg } from './style';

export function FurnitureGapsView({ gaps, scale }: { gaps: WallGap[]; scale: number }) {
  return (
    <Group listening={false}>
      {gaps.map((g, i) => {
        const pts = [g.p0, g.p1, g.q1, g.q0];
        const mid = { x: (g.q0.x + g.q1.x + g.p0.x + g.p1.x) / 4, y: (g.q0.y + g.q1.y + g.p0.y + g.p1.y) / 4 };
        const rot = readableAngleDeg(Math.atan2(g.p1.y - g.p0.y, g.p1.x - g.p0.x));
        const text = `${Math.round(g.min)}–${Math.round(g.max)} мм`;
        const fs = 11 / scale;
        return (
          <Group key={i}>
            <Line points={pts.flatMap((p) => [p.x, p.y])} closed fill={COLORS.warnFill} stroke={COLORS.warn} strokeWidth={1} dash={[4, 3]} strokeScaleEnabled={false} />
            <Text
              x={mid.x}
              y={mid.y}
              text={text}
              fontSize={fs}
              fontFamily={FONT}
              fill={COLORS.warn}
              rotation={rot}
              offsetX={(text.length * fs * 0.55) / 2}
              offsetY={fs * 1.6}
            />
          </Group>
        );
      })}
    </Group>
  );
}

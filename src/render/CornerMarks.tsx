import { Group, Line, Text } from 'react-konva';
import { wallMarkPoint } from '../model/wallConstraints';
import { corners } from '../geometry/walls/corners';
import { add, scale as vscale } from '../geometry/vec';
import type { Variant } from '../model/types';
import { COLORS, FONT } from './style';

/** Значок ∟ у закреплённых углов (закреплённые вручную — синим); у стен — 🔒 длина, ∥ / ⊥ — закреплена к другой стене. */
export function CornerMarks({ variant, scale, lock90 }: { variant: Variant; scale: number; lock90: boolean }) {
  const s = 8 / scale;
  return (
    <Group listening={false}>
      {[...corners(variant, lock90).values()]
        .filter((c) => c.locked)
        .map((c) => {
          const n = variant.nodes[c.nodeId];
          const u1 = vscale(c.dirs[0], s);
          const u2 = vscale(c.dirs[1], s);
          const a = add(n, u1);
          const b = add(add(n, u1), u2);
          const d = add(n, u2);
          return (
            <Line
              key={c.nodeId}
              points={[a.x, a.y, b.x, b.y, d.x, d.y]}
              stroke={n.lock === 'on' ? COLORS.selection : COLORS.boundary}
              strokeWidth={1.2}
              strokeScaleEnabled={false}
            />
          );
        })}
      {Object.values(variant.walls)
        .filter((w) => w.kind !== 'virtual' && (w.lockLength || w.rel) && variant.nodes[w.startNodeId] && variant.nodes[w.endNodeId])
        .map((w) => {
          const text = `${w.lockLength ? '🔒' : ''}${w.rel ? (w.rel.kind === 'parallel' ? '∥' : '⊥') : ''}`;
          const fs = 12 / scale;
          const p = wallMarkPoint(variant, w, w.thickness + 14 / scale);
          return (
            <Text
              key={`m-${w.id}`}
              x={p.x}
              y={p.y}
              text={text}
              fontSize={fs}
              fontFamily={FONT}
              fill={COLORS.selection}
              width={4 * fs}
              offsetX={2 * fs}
              offsetY={fs / 2}
              align="center"
            />
          );
        })}
    </Group>
  );
}

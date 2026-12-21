import { Circle, Group, Line } from 'react-konva';
import type { Blockers } from '../geometry/walls/constraints';
import type { Variant } from '../model/types';
import { COLORS } from './style';

/** Что мешает отклонённой правке: закреплённые углы — красные кружки, стены с закреплённой длиной или связью — красная линия. */
export function BlockersView({ blockers, variant, scale }: { blockers: Blockers; variant: Variant; scale: number }) {
  const walls = [...new Set([...blockers.lengths, ...blockers.relations])];
  return (
    <Group listening={false}>
      {walls.map((id) => {
        const w = variant.walls[id];
        const a = w && variant.nodes[w.startNodeId];
        const b = w && variant.nodes[w.endNodeId];
        if (!a || !b) return null;
        return <Line key={id} points={[a.x, a.y, b.x, b.y]} stroke={COLORS.warn} strokeWidth={5} opacity={0.75} lineCap="round" strokeScaleEnabled={false} />;
      })}
      {blockers.nodes.map((id) => {
        const p = variant.nodes[id];
        if (!p) return null;
        return <Circle key={id} x={p.x} y={p.y} radius={11 / scale} stroke={COLORS.warn} strokeWidth={2.5} fill="rgba(220, 40, 40, 0.15)" strokeScaleEnabled={false} />;
      })}
    </Group>
  );
}

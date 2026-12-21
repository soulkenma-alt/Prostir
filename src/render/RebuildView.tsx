import { Arrow, Group, Line, Shape } from 'react-konva';
import { footprint } from '../geometry/furniture/furniture';
import { furnitureDiff, type FurnStatus } from '../model/furnitureStatus';
import { rebuildDiff } from '../geometry/rebuildDiff';
import type { Point, Variant } from '../model/types';
import { COLORS, flat } from './style';

/**
 * План перепланировки относительно исходной: демонтаж — красный пунктир с заливкой (стены, которых больше нет),
 * монтаж — зелёный (новые стены), проёмы: пробить — красный крест, заделать — зелёная заливка.
 */
const cross = (pts: Point[]) => (pts.length === 4 ? [pts[0].x, pts[0].y, pts[2].x, pts[2].y, pts[1].x, pts[1].y, pts[3].x, pts[3].y] : []);

export function RebuildView({ base, plan }: { base: Variant; plan: Variant }) {
  const d = rebuildDiff(base, plan);
  if (d.empty) return null;
  const rings = (polys: Point[][][], style: { fill: string; stroke: string; dash?: number[] }) =>
    polys.map((poly, i) => (
      <Shape
        key={i}
        {...style}
        strokeWidth={1.5}
        strokeScaleEnabled={false}
        sceneFunc={(ctx, shape) => {
          ctx.beginPath();
          for (const r of poly) {
            r.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
            ctx.closePath();
          }
          ctx.fillStrokeShape(shape);
        }}
        fillRule="evenodd"
      />
    ));
  return (
    <Group listening={false}>
      {d.demolish.map((p, i) => (
        <Group key={`d${i}`}>{rings(p.polys, { fill: COLORS.warnFill, stroke: COLORS.warn, dash: [6, 4] })}</Group>
      ))}
      {d.mount.map((p, i) => (
        <Group key={`m${i}`}>{rings(p.polys, { fill: COLORS.mountFill, stroke: COLORS.mount })}</Group>
      ))}
      {d.cuts.map((c, i) => (
        <Group key={`c${i}`}>
          <Line points={flat(c.plan)} closed fill={COLORS.warnFill} stroke={COLORS.warn} strokeWidth={2} strokeScaleEnabled={false} />
          <Line points={cross(c.plan).slice(0, 4)} stroke={COLORS.warn} strokeWidth={1.5} strokeScaleEnabled={false} />
          <Line points={cross(c.plan).slice(4)} stroke={COLORS.warn} strokeWidth={1.5} strokeScaleEnabled={false} />
        </Group>
      ))}
      {d.fills.map((c, i) => (
        <Line key={`f${i}`} points={flat(c.plan)} closed fill={COLORS.mountFill} stroke={COLORS.mount} strokeWidth={2} strokeScaleEnabled={false} />
      ))}
    </Group>
  );
}

/**
 * Мебель относительно исходной планировки (п. 17) — отдельно от стен: удаляемая — красный пунктир с крестом, перенесённая —
 * серый пунктир на прежнем месте и линия к новому, новая — зелёный контур. Остающаяся — без пометок. Фильтр — `show`.
 */
export function RebuildFurnitureView({ base, plan, show }: { base: Variant; plan: Variant; show: Record<FurnStatus, boolean> }) {
  const d = furnitureDiff(base, plan);
  const GREY = '#7d8798';
  return (
    <Group listening={false}>
      {show.remove &&
        d.removed.map((f) => {
          const fp = footprint(f);
          return (
            <Group key={`r${f.id}`}>
              <Line points={flat(fp)} closed fill={COLORS.warnFill} stroke={COLORS.warn} dash={[6, 4]} strokeWidth={1.5} strokeScaleEnabled={false} />
              <Line points={cross(fp).slice(0, 4)} stroke={COLORS.warn} strokeWidth={1} strokeScaleEnabled={false} />
              <Line points={cross(fp).slice(4)} stroke={COLORS.warn} strokeWidth={1} strokeScaleEnabled={false} />
            </Group>
          );
        })}
      {show.move &&
        Object.entries(d.from).map(([id, b]) => {
          const f = plan.furniture[id];
          return (
            <Group key={`m${id}`}>
              <Line points={flat(footprint(b))} closed stroke={GREY} dash={[5, 4]} strokeWidth={1.5} strokeScaleEnabled={false} />
              <Arrow points={[b.x, b.y, f.x, f.y]} stroke={GREY} fill={GREY} strokeWidth={1.5} strokeScaleEnabled={false} pointerLength={60} pointerWidth={50} dash={[8, 5]} />
            </Group>
          );
        })}
      {show.new &&
        Object.entries(d.status)
          .filter(([, s]) => s === 'new')
          .map(([id]) => <Line key={`n${id}`} points={flat(footprint(plan.furniture[id]))} closed stroke={COLORS.mount} strokeWidth={2.5} strokeScaleEnabled={false} />)}
    </Group>
  );
}

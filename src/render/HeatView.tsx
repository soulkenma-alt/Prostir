import { Fragment } from 'react';
import { Circle, Group, Line, Rect, Shape, Text } from 'react-konva';
import { heatLabel, heatLabelPoint, heatLayout } from '../geometry/eng/heating';
import { SYSTEM_COLORS, RETURN_RING } from '../model/engCatalog';
import { pointPos } from '../model/eng';
import type { Id, Point, Variant } from '../model/types';
import { COLORS, FONT, flat } from './style';

const HEAT = '#e8590c';
const HEAT_FILL = 'rgba(255, 120, 40, 0.10)';
const MAT_FILL = 'rgba(255, 120, 40, 0.20)';

/** Площадь с вырезами (мебель, колонны) — одной фигурой, чётно-нечётно. */
function Area({ polys, stroke, width, dash }: { polys: Point[][][]; stroke: string; width: number; dash?: number[] }) {
  return (
    <Shape
      sceneFunc={(ctx, shape) => {
        ctx.beginPath();
        for (const poly of polys)
          for (const r of poly) {
            r.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
            ctx.closePath();
          }
        ctx.fillStrokeShape(shape);
      }}
      fill={HEAT_FILL}
      fillRule="evenodd"
      stroke={stroke}
      strokeWidth={width}
      dash={dash}
      strokeScaleEnabled={false}
    />
  );
}

/**
 * Тёплый пол на плане: обогреваемая площадь (вырезы под мебелью), змейка кабеля или полосы матов,
 * начало укладки и линия к терморегулятору, датчик пола (пунктир — гофротрубка), подпись с площадью и мощностью.
 */
export function HeatView({ variant, scale, selectedId, hoverId }: { variant: Variant; scale: number; selectedId: Id | null; hoverId?: Id | null }) {
  const zones = Object.values(variant.heating ?? {});
  if (!zones.length) return null;
  const fs = 12 / scale;
  return (
    <Group listening={false}>
      {zones.map((z) => {
        const L = heatLayout(variant, z);
        const sel = z.id === selectedId;
        const th = z.thermostatId ? variant.points[z.thermostatId] : undefined;
        const tp = th ? pointPos(variant, th) : null;
        const c = heatLabelPoint(variant, z, scale);
        const text = heatLabel(variant, z);
        const tw = text.length * 6.5;
        return (
          <Group key={z.id}>
            <Area polys={L.area.polys} stroke={sel ? COLORS.selection : z.id === hoverId ? COLORS.hover : HEAT} width={sel ? 2 : 1} dash={sel ? undefined : [6, 4]} />
            {L.leads.map((l, i) => (
              <Fragment key={`l${i}`}>
                <Line points={flat(l.points)} stroke={SYSTEM_COLORS.heat} strokeWidth={1.6} dash={l.line === 'return' ? [8, 8] : [8, 4]} strokeScaleEnabled={false} lineJoin="round" />
                {l.line === 'return' && <Line points={flat(l.points)} stroke={RETURN_RING} strokeWidth={1.6} dash={[8, 8]} dashOffset={8} strokeScaleEnabled={false} lineJoin="round" />}
              </Fragment>
            ))}
            {L.paths.map((p, i) => (
              <Line key={i} points={flat(p)} stroke={z.kind === 'water' ? SYSTEM_COLORS.heat : HEAT} strokeWidth={1} opacity={0.85} strokeScaleEnabled={false} lineJoin="round" />
            ))}
            {L.mats.map((m, i) => (
              <Line key={`m${i}`} points={flat(m)} closed fill={MAT_FILL} stroke={HEAT} strokeWidth={1} strokeScaleEnabled={false} />
            ))}
            {L.start && tp && z.kind !== 'water' && <Line points={[L.start.x, L.start.y, tp.x, tp.y]} stroke={HEAT} strokeWidth={1.5} dash={[8, 4]} strokeScaleEnabled={false} />}
            {L.sensor && tp && <Line points={[L.sensor.x, L.sensor.y, tp.x, tp.y]} stroke={COLORS.dimText} strokeWidth={1} dash={[2, 3]} strokeScaleEnabled={false} />}
            {L.start && <Circle x={L.start.x} y={L.start.y} radius={3.5 / scale} fill={HEAT} />}
            {L.sensor && (
              <Group x={L.sensor.x} y={L.sensor.y}>
                <Circle radius={6 / scale} fill="#ffffff" stroke={COLORS.dimText} strokeWidth={1} strokeScaleEnabled={false} />
                <Text x={-6 / scale} y={-4.5 / scale} width={12 / scale} align="center" text="Д" fontSize={9 / scale} fontFamily={FONT} fill={COLORS.dimText} />
              </Group>
            )}
            <Group x={c.x} y={c.y}>
              <Rect
                x={-tw / 2 / scale - 3 / scale}
                y={-9 / scale}
                width={tw / scale + 6 / scale}
                height={18 / scale}
                fill="#ffffff"
                opacity={0.85}
                cornerRadius={4 / scale}
                stroke={sel ? COLORS.selection : undefined}
                strokeWidth={1}
                strokeScaleEnabled={false}
              />
              <Text x={-tw / 2 / scale} y={-fs / 2} width={tw / scale} align="center" text={text} fontSize={fs} fontFamily={FONT} fill={HEAT} fontStyle="bold" />
            </Group>
          </Group>
        );
      })}
    </Group>
  );
}

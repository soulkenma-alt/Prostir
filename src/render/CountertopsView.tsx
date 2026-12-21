import { Fragment } from 'react';
import { Circle, Group, Line, Rect, Text } from 'react-konva';
import { ctAppearance, ctCornerLocked, ctEdge, ctPoint, cutoutPolygon } from '../geometry/kitchen/countertop';
import { seamLine } from '../geometry/kitchen/countertopBuild';
import { add, angleOf, midpoint, normalize, scale as vscale, sub } from '../geometry/vec';
import { formatLength } from '../model/units';
import type { Countertop, Id, LengthUnit } from '../model/types';
import { COLORS, FONT, flat, readableAngleDeg } from './style';

export type CountertopPart = { kind: 'vertex' | 'edge'; index: number } | { kind: 'cutout'; id: Id } | null;

interface Props {
  items: Countertop[];
  scale: number;
  selectedId: Id | null;
  part?: CountertopPart;
  hoverId?: Id | null;
  /** Подписи длин сторон (выбранная — всегда, остальные — со слоем «Размеры»). */
  dims?: boolean;
  unit?: LengthUnit;
  lock90?: boolean;
  preview?: boolean;
  /** Значки закреплений (на экспорте не нужны). */
  marks?: boolean;
}

export const CT_STROKE = '#7a6340';

/** Столешницы: полупрозрачная заливка поверх нижних шкафов, вырезы (мойка, варочная), закрепления. */
export function CountertopsView({ items, scale, selectedId, part, hoverId, dims, unit = 'mm', lock90 = true, preview, marks = true }: Props) {
  const fs = 10 / scale;
  return (
    <Group listening={false} opacity={preview ? 0.8 : 1}>
      {items.map((c) => {
        const selected = c.id === selectedId;
        const stroke = preview || selected ? COLORS.selection : c.id === hoverId ? COLORS.hover : CT_STROKE;
        const n = c.points.length;
        return (
          <Group key={c.id}>
            {/* цвет материала / свой цвет; полупрозрачно — шкафы под столешницей видны */}
            <Line points={flat(c.points)} closed fill={preview ? 'rgba(37, 99, 235, 0.18)' : ctAppearance(c).color} opacity={preview ? 1 : 0.72} stroke={stroke} strokeWidth={preview ? 2.5 : selected ? 2 : 1.4} dash={preview ? [8, 5] : undefined} strokeScaleEnabled={false} />
            {c.cutouts.map((x) => {
              const poly = cutoutPolygon(c, x);
              const sel = selected && part?.kind === 'cutout' && part.id === x.id;
              const center = vscale(
                poly.reduce((s, p) => add(s, p), { x: 0, y: 0 }),
                1 / poly.length,
              );
              return (
                <Fragment key={x.id}>
                  <Line points={flat(poly)} closed fill="#ffffff" stroke={sel ? COLORS.selection : CT_STROKE} strokeWidth={sel ? 2 : 1} strokeScaleEnabled={false} />
                  {x.kind === 'sink' && <Circle x={center.x} y={center.y} radius={Math.min(x.width, x.depth) * 0.08} stroke={CT_STROKE} strokeWidth={1} strokeScaleEnabled={false} />}
                  {x.kind === 'hob' &&
                    [
                      [-0.25, -0.25],
                      [0.25, -0.25],
                      [-0.25, 0.25],
                      [0.25, 0.25],
                    ].map(([u, w], i) => {
                      const e = ctEdge(c, x.edge);
                      const p = add(add(center, vscale(e.d, u * x.width)), vscale(e.out, -w * x.depth));
                      return <Circle key={i} x={p.x} y={p.y} radius={Math.min(x.width, x.depth) * 0.16} stroke={CT_STROKE} strokeWidth={1} strokeScaleEnabled={false} />;
                    })}
                </Fragment>
              );
            })}
            {/* стык плит — сплошная тёмная линия, декоративный шов — пунктир */}
            {(c.seams ?? []).map((s) => {
              const ln = seamLine(c, s);
              return ln ? <Line key={s.id} points={flat([ln.a, ln.b])} stroke={CT_STROKE} strokeWidth={s.kind === 'joint' ? 2 : 1} dash={s.kind === 'joint' ? undefined : [6, 4]} strokeScaleEnabled={false} /> : null;
            })}
            {/* закреплённые стороны — толстой синей линией, закреплённая длина — значком */}
            {c.edgeLocks.map((l, k) => {
              if (!marks || (!l?.pos && !l?.len)) return null;
              const e = ctEdge(c, k);
              return (
                <Fragment key={`l${k}`}>
                  {l.pos && <Line points={flat([e.a, e.b])} stroke={COLORS.selection} strokeWidth={4} opacity={0.7} strokeScaleEnabled={false} />}
                </Fragment>
              );
            })}
            {Array.from({ length: n }, (_, i) => {
              if (!marks || !ctCornerLocked(c, i, lock90)) return null;
              const p = ctPoint(c, i);
              const s = 8 / scale;
              const u1 = vscale(normalize(sub(ctPoint(c, i - 1), p)), s);
              const u2 = vscale(normalize(sub(ctPoint(c, i + 1), p)), s);
              const pts = [add(p, u1), add(add(p, u1), u2), add(p, u2)];
              return <Line key={`c${i}`} points={flat(pts)} stroke={c.cornerLocks[i] === 'on' ? COLORS.selection : COLORS.boundary} strokeWidth={1.2} strokeScaleEnabled={false} />;
            })}
            {(dims || selected) &&
              Array.from({ length: n }, (_, k) => {
                const e = ctEdge(c, k);
                if (e.length * scale < 28) return null;
                const at = add(midpoint(e.a, e.b), vscale(e.out, -fs * 0.9));
                const w = 90 / scale;
                const lk = c.edgeLocks[k];
                const mark = marks && lk?.len ? ' 🔒' : '';
                const hl = selected && part?.kind === 'edge' && part.index === k;
                return (
                  <Text
                    key={`d${k}`}
                    x={at.x}
                    y={at.y}
                    width={w}
                    offsetX={w / 2}
                    offsetY={fs / 2}
                    rotation={readableAngleDeg(angleOf(sub(e.b, e.a)))}
                    align="center"
                    text={`${formatLength(e.length, unit)}${mark}`}
                    fontSize={fs}
                    fontStyle={hl ? 'bold' : 'normal'}
                    fontFamily={FONT}
                    fill={hl ? COLORS.selection : COLORS.dimText}
                  />
                );
              })}
            {selected &&
              part?.kind === 'edge' && (
                <Line points={flat([ctEdge(c, part.index).a, ctEdge(c, part.index).b])} stroke={COLORS.selection} strokeWidth={3} strokeScaleEnabled={false} />
              )}
            {selected &&
              c.points.map((p, i) => {
                const s = (part?.kind === 'vertex' && part.index === i ? 9 : 7) / scale;
                return (
                  <Rect
                    key={`v${i}`}
                    x={p.x - s / 2}
                    y={p.y - s / 2}
                    width={s}
                    height={s}
                    fill={part?.kind === 'vertex' && part.index === i ? COLORS.selection : '#ffffff'}
                    stroke={COLORS.selection}
                    strokeWidth={1.2}
                    strokeScaleEnabled={false}
                  />
                );
              })}
          </Group>
        );
      })}
    </Group>
  );
}

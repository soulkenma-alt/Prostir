import { Group, Line, Rect, Shape, Text } from 'react-konva';
import { boxOnFloor, boxPolygon } from '../geometry/walls/boxes';
import { angleOf, dist, midpoint, normalize, perp, scale as vscale, sub, add } from '../geometry/vec';
import { signedArea } from '../geometry/polygon';
import { formatLength } from '../model/units';
import type { DuctBox, Id, LengthUnit } from '../model/types';
import { COLORS, FONT, flat, readableAngleDeg } from './style';

interface Props {
  boxes: DuctBox[];
  scale: number;
  selectedIds: Set<Id>;
  hoverId?: Id | null;
  preview?: boolean;
  /** Ручки формы у одного выбранного короба: вершины, выбранная вершина/сторона. */
  handles?: { id: Id; vertex?: number; edge?: number } | null;
}

/** Короба: заливка с диагональной штриховкой (как сечение конструкции на чертеже). */
export function BoxesView({ boxes, scale, selectedIds, hoverId, preview, handles }: Props) {
  const step = 7 / scale;
  return (
    <Group listening={false} opacity={preview ? 0.75 : 1}>
      {boxes.map((b) => {
        const poly = boxPolygon(b);
        const selected = selectedIds.has(b.id);
        const stroke = preview || selected ? COLORS.selection : b.id === hoverId ? COLORS.hover : COLORS.box;
        return (
          <Shape
            key={b.id}
            sceneFunc={(ctx, shape) => {
              const c = ctx._context;
              const path = () => {
                c.beginPath();
                poly.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
                c.closePath();
              };
              c.save();
              path();
              c.fillStyle = COLORS.boxFill;
              c.fill();
              c.clip();
              // штриховка под 45°
              const xs = poly.map((p) => p.x);
              const ys = poly.map((p) => p.y);
              const minX = Math.min(...xs);
              const maxX = Math.max(...xs);
              const minY = Math.min(...ys);
              const maxY = Math.max(...ys);
              c.beginPath();
              for (let t = minX - (maxY - minY); t <= maxX; t += step) {
                c.moveTo(t, maxY);
                c.lineTo(t + (maxY - minY), minY);
              }
              c.lineWidth = 1 / scale;
              c.strokeStyle = COLORS.box;
              c.stroke();
              c.restore();
              path();
              ctx.strokeShape(shape);
            }}
            stroke={stroke}
            strokeWidth={selected ? 2.5 : 1.4}
            // короб над полом (под потолком) — пунктиром и бледнее, как всё, что выше секущей плоскости
            dash={boxOnFloor(b) ? undefined : [8, 5]}
            opacity={boxOnFloor(b) ? 1 : 0.6}
            strokeScaleEnabled={false}
          />
        );
      })}
      {handles &&
        (() => {
          const b = boxes.find((x) => x.id === handles.id);
          if (!b || b.round) return null;
          const poly = boxPolygon(b);
          return (
            <>
              {handles.edge !== undefined && (
                <Line points={flat([poly[handles.edge % poly.length], poly[(handles.edge + 1) % poly.length]])} stroke={COLORS.selection} strokeWidth={4} strokeScaleEnabled={false} />
              )}
              {poly.map((p, i) => {
                const s = (handles.vertex === i ? 9 : 7) / scale;
                return (
                  <Rect key={i} x={p.x - s / 2} y={p.y - s / 2} width={s} height={s} fill={handles.vertex === i ? COLORS.selection : '#fff'} stroke={COLORS.selection} strokeWidth={1.2} strokeScaleEnabled={false} />
                );
              })}
            </>
          );
        })()}
    </Group>
  );
}

/** Размеры коробов: длины сторон внутри контура. */
export function BoxDims({ boxes, scale, unit }: { boxes: DuctBox[]; scale: number; unit: LengthUnit }) {
  const fontSize = 10 / scale;
  const w = 80 / scale;
  return (
    <Group listening={false}>
      {boxes.flatMap((b) => {
        const poly = boxPolygon(b);
        const inward = signedArea(poly) > 0 ? 1 : -1;
        if (b.round) {
          if (b.width * scale < 26) return null;
          return <Text key={b.id} x={b.x} y={b.y} width={w} offsetX={w / 2} offsetY={fontSize / 2} align="center" text={`⌀${formatLength(b.width, unit)}`} fontSize={fontSize} fontFamily={FONT} fill={COLORS.dimText} />;
        }
        return poly.map((a, i) => {
          // у прямоугольного — одна ширина (сторона 0) и одна глубина (сторона 1), без повторов
          if (b.shape === 'rect' && i > 1) return null;
          const c = poly[(i + 1) % poly.length];
          const len = dist(a, c);
          if (len * scale < 26) return null;
          const n = vscale(normalize(perp(sub(c, a))), inward * fontSize * 0.9);
          const at = add(midpoint(a, c), n);
          return (
            <Text
              key={`${b.id}-${i}`}
              x={at.x}
              y={at.y}
              width={w}
              offsetX={w / 2}
              offsetY={fontSize / 2}
              rotation={readableAngleDeg(angleOf(sub(c, a)))}
              align="center"
              text={formatLength(len, unit)}
              fontSize={fontSize}
              fontFamily={FONT}
              fill={COLORS.dimText}
            />
          );
        });
      })}
    </Group>
  );
}

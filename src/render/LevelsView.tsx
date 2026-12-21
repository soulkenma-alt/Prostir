// Перепады пола и потолка на плане (20.12.2026): контур части комнаты и её отметка. Пол — сплошная тонкая линия, потолок — штрихпунктир.
import { Fragment } from 'react';
import { Group, Rect, Shape, Text } from 'react-konva';
import { levelPieces, levelPieceText } from '../geometry/walls/levels';
import { interiorPoint } from '../geometry/polygon';
import type { Point, Variant } from '../model/types';
import { FONT } from './style';

const COLOR = { floor: '#8a5a1c', ceiling: '#5b5f97' } as const;

/** Место подписей перепадов на плане — название комнаты их обходит. */
export function levelLabelBoxes(variant: Variant, scale: number): Point[][] {
  const fs = 11 / scale;
  return levelPieces(variant).map((x) => {
    const at = interiorPoint(x.polys[0][0]);
    const w = (levelPieceText(variant, x).length * fs * 0.6) / 2;
    const y = at.y + (x.zone.surface === 'ceiling' ? fs * 0.2 : -fs * 1.2);
    return [
      { x: at.x - w, y },
      { x: at.x + w, y },
      { x: at.x + w, y: y + fs },
      { x: at.x - w, y: y + fs },
    ];
  });
}

export function LevelsView({ variant, scale, editRoom }: { variant: Variant; scale: number; editRoom?: string | null }) {
  const fs = 11 / scale;
  return (
    <Group listening={false}>
      {levelPieces(variant).map((x) => {
        const s = x.zone.surface;
        const at = interiorPoint(x.polys[0][0]);
        const w = 160 / scale;
        return (
          <Fragment key={x.zone.id}>
            <Shape
              sceneFunc={(ctx, shape) => {
                ctx.beginPath();
                for (const poly of x.polys)
                  for (const r of poly) {
                    r.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
                    ctx.closePath();
                  }
                ctx.fillStrokeShape(shape);
              }}
              fill={s === 'floor' ? 'rgba(138, 90, 28, 0.1)' : undefined}
              fillRule="evenodd"
              stroke={COLOR[s]}
              strokeWidth={1.4}
              dash={s === 'ceiling' ? [12, 4, 2, 4] : undefined}
              strokeScaleEnabled={false}
            />
            <Text
              x={at.x - w / 2}
              y={at.y + (s === 'ceiling' ? fs * 0.2 : -fs * 1.2)}
              width={w}
              align="center"
              text={levelPieceText(variant, x)}
              fontSize={fs}
              fontFamily={FONT}
              fontStyle="600"
              fill={COLOR[s]}
            />
            {/* ручки вершин у выбранной комнаты: контур тянется мышью */}
            {editRoom === x.room.key &&
              x.zone.contour.map((p, i) => (
                <Rect
                  key={i}
                  x={p.x}
                  y={p.y}
                  width={9 / scale}
                  height={9 / scale}
                  offsetX={4.5 / scale}
                  offsetY={4.5 / scale}
                  fill="#fff"
                  stroke={COLOR[s]}
                  strokeWidth={1.6}
                  strokeScaleEnabled={false}
                />
              ))}
          </Fragment>
        );
      })}
    </Group>
  );
}

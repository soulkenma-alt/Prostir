import { Shape } from 'react-konva';
import type { View } from '../store/editor';
import { COLORS } from './style';

interface Props {
  view: View;
  width: number;
  height: number;
  step: number;
  /** Плотность пикселей экрана — линии ставим ровно по физическим пикселям. */
  dpr: number;
}

/** Сетка рисуется в экранных координатах только для видимой области. */
export function GridShape({ view, width, height, step, dpr }: Props) {
  return (
    <Shape
      listening={false}
      sceneFunc={(ctx) => {
        const c = ctx._context;
        const { scale, x, y } = view;
        const x0 = -x / scale;
        const x1 = (width - x) / scale;
        const y0 = -y / scale;
        const y1 = (height - y) / scale;
        // толщина — целое число физических пикселей, координата — по центру пикселя
        const devW = Math.max(1, Math.round(dpr));
        const lw = devW / dpr;
        const crisp = (v: number) => (Math.round(v * dpr - devW / 2) + devW / 2) / dpr;

        const drawLines = (s: number, color: string) => {
          c.beginPath();
          for (let gx = Math.ceil(x0 / s) * s; gx <= x1; gx += s) {
            const sx = crisp(gx * scale + x);
            c.moveTo(sx, 0);
            c.lineTo(sx, height);
          }
          for (let gy = Math.ceil(y0 / s) * s; gy <= y1; gy += s) {
            const sy = crisp(gy * scale + y);
            c.moveTo(0, sy);
            c.lineTo(width, sy);
          }
          c.strokeStyle = color;
          c.lineWidth = lw;
          c.stroke();
        };

        if (step * scale >= 6) drawLines(step, COLORS.gridMinor);
        let major = step * 10;
        while (major * scale < 24) major *= 10;
        drawLines(major, COLORS.gridMajor);
      }}
    />
  );
}

// Детали инженерных приборов для 3D — общие для pointSolids и boxSolids. Призмы только вертикальные, поэтому круглое сбоку — ступеньками.
export interface PointPart {
  poly: { x: number; y: number }[];
  z0: number;
  z1: number;
  color: string;
  noEdges?: boolean;
  /** Скрытая дверца: цвет и рисунок — как у стены вокруг. */
  wall?: boolean;
}

export const WHITE = '#f7f7f5';
export const INSERT = '#e6e8ea';
export const CUP = '#cfd3d7';
export const HOLE = '#2b2f36';
export const METAL = '#a9b0b8';

const rect = (x0: number, x1: number, y0: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
/** Полуширина круга радиуса r в полосе k из n. */
const chord = (r: number, k: number, n: number) => {
  const m = -r + (2 * r * (k + 0.5)) / n;
  return Math.sqrt(Math.max(0, r * r - m * m));
};

export class Parts {
  out: PointPart[] = [];
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: string, noEdges = false) {
    this.out.push({ poly: rect(x0, x1, y0, y1), z0, z1, color, ...(noEdges ? { noEdges } : {}) });
  }
  /** Круг на лицевой стороне — полосами. */
  disc(cx: number, cz: number, r: number, y0: number, y1: number, color: string, n = 16) {
    for (let k = 0; k < n; k++) {
      const h = chord(r, k, n);
      this.box(cx - h, cx + h, y0, y1, cz - r + (2 * r * k) / n, cz - r + (2 * r * (k + 1)) / n, color, true);
    }
  }
  /** Круглая деталь под потолком или на полу; середина — (cx, cy). */
  round(r: number, z0: number, z1: number, color: string, cx = 0, cy = 0) {
    this.out.push({ poly: Array.from({ length: 24 }, (_, i) => ({ x: cx + r * Math.cos((i * Math.PI) / 12), y: cy + r * Math.sin((i * Math.PI) / 12) })), z0, z1, color });
  }
  /** Труба вдоль стены от x0 до x1: круглая, середина — (cy, cz). */
  tube(x0: number, x1: number, cy: number, cz: number, r: number, color: string, n = 7) {
    if (Math.abs(x1 - x0) < 0.5) return;
    for (let k = 0; k < n; k++) {
      const h = chord(r, k, n);
      this.box(Math.min(x0, x1), Math.max(x0, x1), cy - h, cy + h, cz - r + (2 * r * k) / n, cz - r + (2 * r * (k + 1)) / n, color, true);
    }
  }
  /** Труба вверх от z0 до z1. */
  pipe(cx: number, cy: number, z0: number, z1: number, r: number, color: string) {
    if (Math.abs(z1 - z0) > 0.5)
      this.out.push({
        poly: Array.from({ length: 14 }, (_, i) => ({ x: cx + r * Math.cos((i * Math.PI) / 7), y: cy + r * Math.sin((i * Math.PI) / 7) })),
        z0: Math.min(z0, z1),
        z1: Math.max(z0, z1),
        color,
        noEdges: true,
      });
  }
  /** Колено: шар на изломе трубы. */
  joint(cx: number, cy: number, cz: number, r: number, color: string) {
    for (let k = 0; k < 6; k++) this.pipe(cx, cy, cz - r + (r * k) / 3, cz - r + (r * (k + 1)) / 3, Math.max(1, chord(r, k, 6)), color);
  }
}

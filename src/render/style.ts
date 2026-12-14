// Цвета и размеры отрисовки (в экранных пикселях).
export const COLORS = {
  background: '#ffffff',
  gridMinor: '#eef0f3',
  gridMajor: '#d9dde3',
  bearing: '#5f646c',
  partition: '#b8bdc5',
  wallEdge: '#2b2e33',
  selection: '#1e6fff',
  selectionFill: 'rgba(30, 111, 255, 0.18)',
  preview: 'rgba(30, 111, 255, 0.35)',
  roomFills: ['#fff6e0', '#e9f5ec', '#e8f1fb', '#fbeef3', '#f1edfa', '#eef7f7'],
  roomText: '#30343a',
  dimText: '#4a5059',
  snap: '#ff7a00',
  warn: '#e0322b',
  boundary: '#8a8f98',
  align: '#ff2d8a',
  hover: 'rgba(30, 111, 255, 0.55)',
  hoverFill: 'rgba(30, 111, 255, 0.08)',
  selectedRoomFill: 'rgba(30, 111, 255, 0.14)',
  box: '#7d828a',
  boxFill: '#eceae6',
  warnFill: 'rgba(224, 50, 43, 0.16)',
  /** Монтаж на плане перепланировки (демонтаж — warn). Только для этого слоя, интерфейс не меняет. */
  mount: '#1f8f4e',
  mountFill: 'rgba(31, 143, 78, 0.22)',
  furniture: '#3a3f47',
  furnitureFill: '#ffffff',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Угол текста так, чтобы он не был вверх ногами (радианы → градусы). */
export function readableAngleDeg(rad: number): number {
  let a = rad;
  if (a > Math.PI / 2) a -= Math.PI;
  if (a <= -Math.PI / 2) a += Math.PI;
  return (a * 180) / Math.PI;
}

export const flat = (pts: { x: number; y: number }[]): number[] => pts.flatMap((p) => [p.x, p.y]);

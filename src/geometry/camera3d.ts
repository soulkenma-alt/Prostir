// Ракурсы 3D-камеры без three: направления «откуда смотреть» в мире 3D (x — план x, y — высота, z — план y).
// Перспектива — свободное вращение (вертикальный угол ограничен: не под пол и не через макушку),
// изометрия — постоянный наклон сверху (классические 35,26°), поворот вокруг вертикали — любой.
import type { Point } from '../model/types';

export type Vec3 = [number, number, number];

/** Наклон изометрии над горизонтом: atan(1/√2) ≈ 35,26° (камера по диагонали куба). */
export const ISO_ELEVATION = Math.atan(1 / Math.SQRT2);
/** Тот же наклон как полярный угол OrbitControls (от вертикали): acos(1/√3) ≈ 54,74°. */
export const ISO_POLAR = Math.PI / 2 - ISO_ELEVATION;
/** Перспектива: полярный угол от почти «сверху» до почти горизонта (камера не уходит под пол и не переворачивается). */
export const PERSP_POLAR_MIN = 0.02;
export const PERSP_POLAR_MAX = Math.PI / 2 - 0.02;

const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Направление изометрии по азимуту (угол в горизонтальной плоскости, 0 — по +z, «спереди»): наклон всегда ISO_ELEVATION. */
export function isoDir(azimuth: number): Vec3 {
  const c = Math.cos(ISO_ELEVATION);
  return [Math.sin(azimuth) * c, Math.sin(ISO_ELEVATION), Math.cos(azimuth) * c];
}

/** Азимут направления (от цели к камере) — для перехода из перспективы в изометрию с той же стороны. */
export function azimuthOf(d: Vec3): number {
  return Math.atan2(d[0], d[2]);
}

/** Стандартная изометрия: слева-спереди (как раньше), наклон 35,26°. */
export const ISO_DEFAULT_AZIMUTH = -Math.PI / 4;

/** Стандартная перспектива: сверху под углом, слева-спереди. */
export const PERSP_DEFAULT: Vec3 = norm([-0.55, 0.75, 1]);

/** Глобальные ортогональные виды (относительно осей квартиры). */
export const SIDE_DIRS = {
  top: [0, 1, 0.0001] as Vec3,
  front: [0, 0, 1] as Vec3,
  back: [0, 0, -1] as Vec3,
  left: [-1, 0, 0] as Vec3,
  right: [1, 0, 0] as Vec3,
};

/**
 * Направление вида относительно предмета, повёрнутого на rotation° (на плане): «спереди» — со стороны фасада
 * (локальная ось y предмета), «слева/справа» — с его боков, «сзади» — со спинки. Глобальное направление
 * поворачивается вокруг вертикали вместе с предметом.
 */
export function relativeDir(d: Vec3, rotationDeg: number): Vec3 {
  const r = (rotationDeg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [d[0] * c - d[2] * s, d[1], d[2] * c + d[0] * s];
}

/**
 * Вид прямо на стену: центр — середина стены (на плане), направление — по нормали к стене в ту сторону,
 * где сейчас камера (side = знак), горизонтально. width — длина стены.
 */
export function wallView(a: Point, b: Point, side: number): { center: Point; dir: Vec3; width: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  // нормаль на плане (−dy, dx); план y → мир z
  const s = side < 0 ? -1 : 1;
  return { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dir: [(-dy / len) * s, 0, (dx / len) * s], width: len };
}

/** С какой стороны стены точка (камера) — знак для wallView. */
export function wallSide(a: Point, b: Point, p: Point): number {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0 ? 1 : -1;
}

/** Высота кадра перспективы на расстоянии dist (м) — чтобы изометрия при переходе показала примерно то же. */
export function perspFrameHeight(dist: number, fovDeg: number): number {
  return 2 * dist * Math.tan(((fovDeg * Math.PI) / 180) / 2);
}

/** Локальные оси комнаты: u — «вправо», w — «к зрителю» (как x и y плана при угле 0); пределы контура в этих осях. */
export interface RoomFrame {
  /** Поворот осей комнаты относительно плана, рад (−45°…45°). */
  angle: number;
  u: Point;
  w: Point;
  uMin: number;
  uMax: number;
  wMin: number;
  wMax: number;
}

/** Оси комнаты по её стенам: преобладающее направление сторон (взвешенное по длине, по модулю 90°). */
export function roomFrame(contour: Point[]): RoomFrame {
  let cx = 0;
  let sx = 0;
  contour.forEach((a, i) => {
    const b = contour[(i + 1) % contour.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const t = Math.atan2(b.y - a.y, b.x - a.x);
    cx += len * Math.cos(4 * t);
    sx += len * Math.sin(4 * t);
  });
  const angle = Math.abs(cx) + Math.abs(sx) < 1e-9 ? 0 : Math.atan2(sx, cx) / 4;
  const u = { x: Math.cos(angle), y: Math.sin(angle) };
  const w = { x: -Math.sin(angle), y: Math.cos(angle) };
  const us = contour.map((q) => q.x * u.x + q.y * u.y);
  const ws = contour.map((q) => q.x * w.x + q.y * w.y);
  return { angle, u, w, uMin: Math.min(...us), uMax: Math.max(...us), wMin: Math.min(...ws), wMax: Math.max(...ws) };
}

export type RoomSide = 'front' | 'back' | 'left' | 'right';

/**
 * Вид изнутри на стену (на плане): target — середина стены, look — куда смотрит камера, depth — от стены до противоположной
 * стороны комнаты (камера стоит там, внутри), width — ширина кадра вдоль стены. Всё в мм.
 */
export interface InnerLook {
  target: Point;
  look: Point;
  depth: number;
  width: number;
}

/**
 * Вид на стену комнаты по её осям — как будто стоишь в комнате лицом «вверх по плану»: спереди — дальняя стена,
 * сзади — ближняя, слева / справа — боковые.
 */
export function roomSideLook(f: RoomFrame, side: RoomSide): InnerLook {
  const at = (uu: number, ww: number): Point => ({ x: f.u.x * uu + f.w.x * ww, y: f.u.y * uu + f.w.y * ww });
  const uc = (f.uMin + f.uMax) / 2;
  const wc = (f.wMin + f.wMax) / 2;
  const du = f.uMax - f.uMin;
  const dw = f.wMax - f.wMin;
  switch (side) {
    case 'front':
      return { target: at(uc, f.wMin), look: { x: -f.w.x, y: -f.w.y }, depth: dw, width: du };
    case 'back':
      return { target: at(uc, f.wMax), look: { x: f.w.x, y: f.w.y }, depth: dw, width: du };
    case 'left':
      return { target: at(f.uMin, wc), look: { x: -f.u.x, y: -f.u.y }, depth: du, width: dw };
    case 'right':
      return { target: at(f.uMax, wc), look: { x: f.u.x, y: f.u.y }, depth: du, width: dw };
  }
}

/**
 * Вид прямо на выбранную стену. В комнате — изнутри неё (камера у противоположной стороны контура);
 * без комнаты — с той стороны, где сейчас камера, с 1,5 м перед стеной.
 */
export function wallLook(a: Point, b: Point, contour: Point[] | null, camera: Point, inside: (p: Point) => boolean): InnerLook {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  let n = { x: -dy / len, y: dx / len };
  if (contour) {
    // нормаль внутрь комнаты: точка чуть в сторону от середины стены лежит в контуре
    if (!inside({ x: mid.x + n.x * 300, y: mid.y + n.y * 300 })) n = { x: -n.x, y: -n.y };
  } else if ((camera.x - mid.x) * n.x + (camera.y - mid.y) * n.y < 0) n = { x: -n.x, y: -n.y };
  const depth = contour ? Math.max(200, ...contour.map((q) => (q.x - mid.x) * n.x + (q.y - mid.y) * n.y)) : 1500;
  return { target: mid, look: { x: -n.x, y: -n.y }, depth, width: len };
}

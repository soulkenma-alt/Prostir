// Открытые дверцы техники в 3D (23.12.2026): люк стиральной и сушильной, духовка плиты и встроенная, СВЧ — кнопка «Открыть дверцы мебели».
// Оси предмета: x — ширина, y — к фасаду, z — от низа. Призмы только вертикальные, круг на фасаде — ступеньками.
import { rectPts, type Builder } from './itemSolids';

const STEEL = '#c4c8cd';
const DARK = '#2a2d31';
const GLASS = '#1d2025';
const INNER = '#4b5057';

/** Камера духовки или СВЧ: коробка без передней стенки и решётки внутри. */
function cavity(b: Builder, key: string, x: [number, number], y: [number, number], z: [number, number], color: string, inner: string, racks: number) {
  const T = 25;
  b.box(key, x[0], x[0] + T, y[0], y[1], z[0], z[1], color);
  b.box(key, x[1] - T, x[1], y[0], y[1], z[0], z[1], color);
  b.box(key, x[0] + T, x[1] - T, y[0], y[0] + T, z[0], z[1], color);
  b.box(key, x[0] + T, x[1] - T, y[0] + T, y[1], z[0], z[0] + T, color);
  b.box(key, x[0] + T, x[1] - T, y[0] + T, y[1], z[1] - T, z[1], color);
  b.box('inside', x[0] + T, x[1] - T, y[0] + T, y[0] + T + 3, z[0] + T, z[1] - T, inner);
  for (let i = 1; i <= racks; i++) {
    const h = z[0] + T + ((z[1] - z[0] - 2 * T) * i) / (racks + 1);
    const [y0, y1] = [y[0] + T + 15, y[1] - 15];
    b.poly('rack', rectPts(x[0] + T, x[1] - T, y0, y1), h, h + 5, STEEL, [rectPts(x[0] + T + 8, x[1] - T - 8, y0 + 8, y1 - 8)]);
    for (let q = x[0] + T + 45; q < x[1] - T - 20; q += 45) b.box('rack', q, q + 4, y0 + 8, y1 - 8, h, h + 4, STEEL);
  }
}

/** Круглый люк машины; открыт — дверца на петлях слева, в проёме виден барабан. */
export function porthole(b: Builder, r: number, cz: number, yF: number, glass: number, open: boolean) {
  if (!open) {
    b.discFront('door', 0, cz, r, yF, yF + 25, '#cdd1d6');
    b.discFront('glass', 0, cz, r * glass, yF + 25, yF + 30, '#3c4652');
    b.circleFront(0, cz, r, yF + 25.5, '#9aa0a6');
    return;
  }
  b.discFront('ring', 0, cz, r * 0.88, yF, yF + 5, '#9aa0a6');
  b.discFront('drum', 0, cz, r * 0.76, yF + 5, yF + 7, '#565c64');
  b.discFront('drum', 0, cz, r * 0.5, yF + 7, yF + 8, '#7b828a');
  // дверца стоит поперёк фасада: круг в плоскости x
  const side = (key: string, rr: number, x0: number, x1: number, color: string) => {
    for (let z = cz - rr; z < cz + rr - 0.5; z += 6) {
      const zm = Math.min(z + 6, cz + rr);
      const half = Math.sqrt(Math.max(0, rr * rr - ((z + zm) / 2 - cz) ** 2));
      if (half > 0.5) b.parts.push({ key, poly: rectPts(x0, x1, yF + 12 + r - half, yF + 12 + r + half), z0: z, z1: zm, color, noEdges: true });
    }
  };
  side('door', r, -r - 25, -r, '#cdd1d6');
  side('glass', r * glass, -r, -r + 28, '#3c4652');
  b.box('hinge', -r - 20, -r - 5, yF, yF + 25, cz - 40, cz + 40, '#9aa0a6');
}

/** Духовка плиты: дверца откинута вниз. x, z — проём, y1 — плоскость корпуса. */
export function openStoveOven(b: Builder, xL: number, xR: number, yB: number, y1: number, z0: number, z1: number) {
  b.box('body', xL, xR, yB, y1, z0, z0 + 40, '#f3f4f2');
  cavity(b, 'body', [xL, xR], [yB, y1], [z0 + 40, z1], '#f3f4f2', INNER, 2);
  dropped(b, xL, xR, y1, z0 + 20, z1 - z0, '#f3f4f2');
}

/** Дверца, откинутая вниз: лежит перед прибором внутренней стороной вверх. */
function dropped(b: Builder, xL: number, xR: number, y: number, z: number, L: number, color: string) {
  b.box('door', xL, xR, y, y + L, z, z + 20, color);
  b.box('glass', xL + 45, xR - 45, y + 45, y + L - 60, z + 20, z + 22, GLASS);
  b.box('handle', xL + 70, xR - 70, y + L - 45, y + L - 30, z - 30, z, STEEL);
}

/** СВЧ на столе: дверца на петлях слева. */
export function openMicrowave(b: Builder, W: number, H: number, yB: number, yF: number) {
  const [xL, xR] = [-W / 2, W / 2];
  const xD = xL + W * 0.72;
  const y = yF - 10;
  b.box('body', xD, xR, yB, yF - 1, 0, H, '#f3f4f2');
  b.box('panel', xD + 10, xR - 20, y, yF, 35, H - 35, '#d6d9de');
  cavity(b, 'body', [xL, xD], [yB, y], [0, H], '#f3f4f2', '#d9dde1', 0);
  b.box('door', xL, xL + 12, y, y + (xD - xL), 0, H, '#f3f4f2');
  b.box('glass', xL + 12, xL + 14, y + 30, y + (xD - xL) - 30, 35, H - 35, GLASS);
}

/**
 * Встроенная духовка / СВЧ: лицевая панель (стекло, полоса управления, ручка) и корпус по нише. panel — толщина лицевой панели,
 * body — корпус за ней (ширина, высота, глубина), открыта — видна камера.
 */
export function builtInOven(b: Builder, f: { width: number; depth: number; height: number }, body: { w: number; h: number; d: number }, panel: number, micro: boolean, open: boolean) {
  const { width: W, height: H } = f;
  const yF = f.depth / 2;
  const [xL, xR] = [-W / 2, W / 2];
  const y = yF - panel;
  const bar = Math.min(110, H * 0.2);
  const [z0, z1] = [(H - body.h) / 2, (H + body.h) / 2];
  // СВЧ: управление справа, духовка: сверху
  const xD = micro ? xL + W * 0.78 : xR;
  const zD = micro ? H : H - bar;
  if (micro) b.box('front', xD, xR, y, yF, 0, H, DARK);
  else b.box('front', xL, xR, y, yF, zD, H, DARK);
  if (micro) b.box('display', xD + 15, xR - 15, yF, yF + 1, H - 95, H - 60, '#8fa3b0');
  else {
    b.box('display', -55, 55, yF, yF + 1, H - bar * 0.7, H - bar * 0.35, '#8fa3b0');
    for (const s of [-1, 1]) b.box('handle', s * W * 0.33 - 18, s * W * 0.33 + 18, yF, yF + 16, H - bar * 0.7, H - bar * 0.7 + 36, STEEL);
  }
  if (!open) {
    b.box('body', -body.w / 2, body.w / 2, y - body.d, y, z0, z1, '#8d939b');
    b.box('front', xL, xD, y, yF, 0, zD, GLASS);
    if (micro) b.box('handle', xD - 32, xD - 20, yF, yF + 25, H * 0.2, H * 0.8, STEEL);
    else b.box('handle', xL + 60, xR - 60, yF, yF + 30, zD - 45, zD - 30, STEEL);
    return;
  }
  cavity(b, 'body', [-body.w / 2, body.w / 2], [y - body.d, y], [z0, z1], '#8d939b', INNER, micro ? 0 : 2);
  if (micro) {
    b.box('door', xL, xL + panel, yF, yF + (xD - xL), 0, H, GLASS);
    b.box('handle', xL - 25, xL, yF + (xD - xL) - 32, yF + (xD - xL) - 20, H * 0.2, H * 0.8, STEEL);
  } else dropped(b, xL, xR, y, 0, zD, DARK);
}

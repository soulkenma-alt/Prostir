// Дополнения корпуса поверх обычных деталей: скос верха (мансарда, под лестницей), подсветка, бортик пеленального комода.
// Чистая геометрия: детали шкафа (локальные оси предмета) → детали.
import { frameOf, sectionSpans, shelfLevels, type CabinetSpec } from '../../model/cabinet';
import type { FurnitureItem, Point } from '../../model/types';
import type { CabinetPart } from './cabinetParts';

type Size = Pick<FurnitureItem, 'width' | 'depth' | 'height'>;

/** Высота верха со скосом в точке x (локальные оси, −W/2…W/2). */
export function slopeTop(f: Size, c: CabinetSpec, x: number): number {
  if (!c.slope) return f.height;
  const low = Math.max(100, Math.min(f.height, c.slope.low));
  const t = (x + f.width / 2) / f.width; // 0 — левый край
  const fromLow = c.slope.side === 'left' ? t : 1 - t;
  return low + (f.height - low) * Math.max(0, Math.min(1, fromLow));
}

/** Часть выпуклого контура между x0 и x1. */
function clipX(poly: Point[], x0: number, x1: number): Point[] {
  const cut = (pts: Point[], keep: (p: Point) => boolean, xc: number): Point[] => {
    const out: Point[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const ka = keep(a);
      const kb = keep(b);
      if (ka) out.push(a);
      if (ka !== kb) {
        const t = (xc - a.x) / (b.x - a.x);
        out.push({ x: xc, y: a.y + (b.y - a.y) * t });
      }
    }
    return out;
  };
  return cut(cut(poly, (p) => p.x >= x0 - 1e-9, x0), (p) => p.x <= x1 + 1e-9, x1);
}

/**
 * Скос: детали выше линии скоса режутся полосами по ширине (≈ 40 мм, «ступеньками»), полоса — до нижней точки линии на ней.
 * Полоса целиком выше линии пропадает. Ключ детали сохраняется (выбор детали — по ключу).
 */
export function slopeCut(f: Size, c: CabinetSpec, parts: CabinetPart[]): CabinetPart[] {
  if (!c.slope) return parts;
  const out: CabinetPart[] = [];
  for (const p of parts) {
    const xs = p.poly.map((q) => q.x);
    const xa = Math.min(...xs);
    const xb = Math.max(...xs);
    const lowest = Math.min(slopeTop(f, c, xa), slopeTop(f, c, xb));
    if (p.z1 <= lowest + 0.1) {
      out.push(p);
      continue;
    }
    const n = Math.max(1, Math.min(60, Math.ceil((xb - xa) / 40)));
    for (let k = 0; k < n; k++) {
      const x0 = xa + ((xb - xa) * k) / n;
      const x1 = xa + ((xb - xa) * (k + 1)) / n;
      const top = Math.min(slopeTop(f, c, x0), slopeTop(f, c, x1));
      const z1 = Math.min(p.z1, top);
      if (z1 - p.z0 < 0.5) continue;
      const poly = clipX(p.poly, x0, x1);
      if (poly.length >= 3) out.push({ ...p, poly, z1 });
    }
  }
  // крышка по скосу: тонкие полосы на линии (корпус закрыт сверху)
  if (!c.panels?.top?.off) {
    const n = Math.max(1, Math.ceil(f.width / 40));
    const t = c.body;
    for (let k = 0; k < n; k++) {
      const x0 = -f.width / 2 + (f.width * k) / n;
      const x1 = -f.width / 2 + (f.width * (k + 1)) / n;
      const top = Math.min(slopeTop(f, c, x0), slopeTop(f, c, x1));
      if (top >= f.height - 0.5) continue;
      out.push({ key: 'body:slope', role: 'top', name: 'Скос верха', poly: [{ x: x0, y: -f.depth / 2 }, { x: x1, y: -f.depth / 2 }, { x: x1, y: f.depth / 2 - c.facade }, { x: x0, y: f.depth / 2 - c.facade }], z0: top - t, z1: top, color: c.bodyColor, ...(c.bodyMaterial ? { material: c.bodyMaterial } : {}) });
    }
  }
  return out;
}

/** Подсветка: LED-лента под верхом каждой секции (у передней кромки), при 'shelves' — и под каждой полкой. */
export function lightParts(f: Size, c: CabinetSpec): CabinetPart[] {
  if (!c.light) return [];
  const fr = frameOf(f, c);
  const color = c.light.color ?? '#fff6d8';
  const y1 = fr.yFront - 30;
  const y0 = y1 - 12;
  const out: CabinetPart[] = [];
  sectionSpans(c, fr).forEach((sp, i) => {
    const sec = c.sections[i];
    if (!sec) return;
    const strip = (z: number, k: string) =>
      out.push({ key: `light:${sec.id}:${k}`, role: 'shelf', name: 'Подсветка', poly: [{ x: sp.x0 + 20, y: y0 }, { x: sp.x1 - 20, y: y0 }, { x: sp.x1 - 20, y: y1 }, { x: sp.x0 + 20, y: y1 }], z0: z - 6, z1: z, color, sectionId: sec.id });
    strip(fr.z1, 'top');
    if (c.light!.kind === 'shelves') shelfLevels(sec, fr.z1 - fr.z0, c.body).forEach((z, k) => strip(fr.z0 + z - c.body, `s${k}`));
  });
  return out;
}

/** Бортик пеленального комода: по бокам и сзади над крышкой, высота c.topper; h — высота корпуса под ним. */
export function topperParts(f: Size, c: CabinetSpec, h: number): CabinetPart[] {
  if (!c.topper) return [];
  const W = f.width;
  const D = f.depth;
  const t = 18;
  const rect = (x0: number, x1: number, y0: number, y1: number): Point[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  const part = (key: string, poly: Point[]): CabinetPart => ({ key, role: 'side', name: 'Бортик', poly, z0: h, z1: f.height, color: c.bodyColor, ...(c.bodyMaterial ? { material: c.bodyMaterial } : {}) });
  return [part('topper:back', rect(-W / 2, W / 2, -D / 2, -D / 2 + t)), part('topper:left', rect(-W / 2, -W / 2 + t, -D / 2 + t, D / 2)), part('topper:right', rect(W / 2 - t, W / 2, -D / 2 + t, D / 2)), { ...part('topper:pad', rect(-W / 2 + t, W / 2 - t, -D / 2 + t, D / 2)), name: 'Пеленальный матрасик', z1: h + 50, color: '#e8eef3', material: undefined }];
}

/** Высота потолка у предмета: наименьшая высота стен в пределах 600 мм от его центра (по опорной линии + половина габарита); нет — fallback. */
export function ceilingAt(v: { walls: Record<string, { startNodeId: string; endNodeId: string; height: number; kind: string }>; nodes: Record<string, Point> }, f: Pick<FurnitureItem, 'x' | 'y' | 'width' | 'depth'>, fallback: number): number {
  const reach = 600 + Math.max(f.width, f.depth) / 2;
  let best = Infinity;
  for (const w of Object.values(v.walls)) {
    if (w.kind === 'virtual') continue;
    const a = v.nodes[w.startNodeId];
    const b = v.nodes[w.endNodeId];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((f.x - a.x) * dx + (f.y - a.y) * dy) / l2));
    const d = Math.hypot(a.x + dx * t - f.x, a.y + dy * t - f.y);
    if (d <= reach && w.height > 0) best = Math.min(best, w.height);
  }
  return Number.isFinite(best) ? best : fallback;
}

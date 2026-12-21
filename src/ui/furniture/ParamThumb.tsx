// Миниатюра некорпусной мебели и техники — объёмная (изометрия спереди-справа-сверху) из тех же деталей, что в 3D:
// параметрическая (семейство), символ каталога (itemSolids), комплект (все его предметы). Узнаваемо даже у столов и ковров.
import { cabinetParts } from '../../geometry/furniture/cabinetParts';
import { paramGeom } from '../../geometry/families';
import { itemSolid } from '../../geometry/furniture/itemSolids';
import { cabinetOf } from '../../model/cabinet';
import { expandKit } from '../../model/kits';
import type { FurnitureItem, Point } from '../../model/types';

/** Деталь для миниатюры: контур в плане (оси предмета), низ и верх, цвет, прозрачность. */
export interface ThumbPart {
  poly: Point[];
  z0: number;
  z1: number;
  color: string;
  opacity?: number;
  /** Без обводки (круг из ломтиков — без полос). */
  noEdges?: boolean;
}

type Shape = { d: string; fill: string; op: number; edge: boolean };
const cache = new Map<string, { shapes: Shape[]; box: [number, number, number, number] } | null>();

const PHI = (-28 * Math.PI) / 180; // поворот: видно фасад и правый бок
const THETA = (28 * Math.PI) / 180; // взгляд сверху
const cp = Math.cos(PHI);
const sp = Math.sin(PHI);
const ct = Math.cos(THETA);
const st = Math.sin(THETA);
/** Экран: u вправо, v вниз; ближе к зрителю — больший y предмета (фасад). */
const proj = (x: number, y: number, z: number) => {
  const X = x * cp - y * sp;
  const Y = x * sp + y * cp;
  return { u: X, v: Y * st - z * ct, depth: Y };
};

function shade(hex: string, k: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * k))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

const area = (p: Point[]) => p.reduce((s, a, i) => s + a.x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * a.y, 0) / 2;
const path = (pts: { u: number; v: number }[]) => `M${pts.map((p) => `${p.u.toFixed(1)},${p.v.toFixed(1)}`).join('L')}Z`;

/** Изометрические грани деталей (художник: дальние и нижние — раньше). */
export function isoShapes(parts: ThumbPart[]): { shapes: Shape[]; box: [number, number, number, number] } | null {
  const ps = parts.filter((p) => p.poly.length >= 3 && p.z1 > p.z0);
  if (!ps.length) return null;
  const order = ps
    .map((p) => {
      const ds = p.poly.map((q) => proj(q.x, q.y, 0).depth);
      return { p, far: Math.min(...ds), near: Math.max(...ds) };
    })
    .sort((a, b) => a.near + a.far - (b.near + b.far) || a.p.z0 - b.p.z0);
  const shapes: Shape[] = [];
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const { p } of order) {
    const op = p.opacity ?? 1;
    const ccw = area(p.poly) > 0;
    const n = p.poly.length;
    for (let i = 0; i < n; i++) {
      const a = p.poly[i];
      const b = p.poly[(i + 1) % n];
      // наружная нормаль ребра; видна, если смотрит к зрителю
      const nx = ccw ? b.y - a.y : a.y - b.y;
      const ny = ccw ? a.x - b.x : b.x - a.x;
      const toward = nx * sp + ny * cp;
      if (toward <= 1e-9) continue;
      const l = Math.hypot(nx, ny) || 1;
      const side = nx * cp - ny * sp; // правый бок — темнее
      const k = 0.78 + 0.12 * (toward / l) - 0.08 * Math.max(0, side / l);
      const q = [proj(a.x, a.y, p.z0), proj(b.x, b.y, p.z0), proj(b.x, b.y, p.z1), proj(a.x, a.y, p.z1)];
      shapes.push({ d: path(q), fill: shade(p.color, k), op, edge: !p.noEdges });
    }
    const top = p.poly.map((q) => proj(q.x, q.y, p.z1));
    shapes.push({ d: path(top), fill: shade(p.color, 1.04), op, edge: !p.noEdges });
    for (const q of p.poly)
      for (const z of [p.z0, p.z1]) {
        const s = proj(q.x, q.y, z);
        u0 = Math.min(u0, s.u);
        u1 = Math.max(u1, s.u);
        v0 = Math.min(v0, s.v);
        v1 = Math.max(v1, s.v);
      }
  }
  return { shapes, box: [u0, v0, u1, v1] };
}

/** Детали предмета в его осях: семейство → символ каталога → корпус; комплект — все его предметы. */
export function thumbParts(f: FurnitureItem): ThumbPart[] {
  const kit = expandKit({ ...f, x: 0, y: 0, rotation: 0 });
  if (kit) return kit.flatMap((k) => thumbParts(k).map((p) => ({ ...p, poly: p.poly.map((q) => ({ x: q.x + k.x, y: q.y + k.y })), z0: p.z0 + k.elevation, z1: p.z1 + k.elevation })));
  const g = !f.cabinet ? paramGeom(f) : null;
  if (g) return g.parts;
  const c = cabinetOf(f);
  if (c) return cabinetParts(f, c).filter((p) => p.role !== 'back');
  const s = itemSolid(f);
  if (s) return s.parts;
  const w = f.width / 2;
  const d = f.depth / 2;
  return [
    {
      poly: [
        { x: -w, y: -d },
        { x: w, y: -d },
        { x: w, y: d },
        { x: -w, y: d },
      ],
      z0: 0,
      z1: f.height,
      color: '#dfe3e8',
    },
  ];
}

export function ParamThumb({ f, cacheKey, className = 'lib-thumb' }: { f: FurnitureItem; cacheKey?: string; className?: string }) {
  const key = `${cacheKey ?? f.type}:${f.width}:${f.depth}:${f.height}:${JSON.stringify(f.param ?? null)}`;
  let hit = cache.get(key);
  if (hit === undefined) {
    let parts: ThumbPart[] = [];
    try {
      parts = thumbParts(f);
    } catch {
      parts = [];
    }
    hit = isoShapes(parts);
    cache.set(key, hit);
  }
  if (!hit || !hit.shapes.length) return <svg className={className} viewBox="0 0 10 10" aria-hidden="true" />;
  const [x0, y0, x1, y1] = hit.box;
  const s = Math.max(x1 - x0, y1 - y0, 1) * 1.08;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return (
    <svg className={className} viewBox={`${cx - s / 2} ${cy - s / 2} ${s} ${s}`} aria-hidden="true">
      {hit.shapes.map((sh, i) => (
        <path
          key={i}
          d={sh.d}
          fill={sh.fill}
          fillOpacity={sh.op < 0.95 ? Math.max(0.25, sh.op) : 1}
          stroke={sh.edge ? '#5a6069' : sh.fill}
          strokeOpacity={sh.edge ? 0.55 : 1}
          strokeWidth={sh.edge ? s / 260 : s / 500}
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

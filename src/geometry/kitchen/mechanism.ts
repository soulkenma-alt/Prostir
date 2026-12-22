// Геометрия углового механизма: доступный проём, ось и радиус карусели, траектории LeMans / Magic Corner, конфликты
// с паспортом. Всё в локальных осях предмета (как cabinetParts). Ход без паспортного вылета — приблизительный
// (`travelApprox`), монтаж от этого не становится подтверждённым. Конфликт с паспортом — механизм не рисуется.
import { shapeOutline, type CabinetPart, type OpenState } from '../furniture/cabinetParts';
import { cornerDepths, cornerSideOf, frameOf, sectionSpans, type CabinetSpec } from '../../model/cabinet';
import { cornerKindOf, mechanismStatus, MECH_NAMES, type CornerMechanism, type MechanismStatus } from '../../model/cornerMechanism';
import type { FurnitureItem, Point } from '../../model/types';
import { pointInPolygon } from '../polygon';

type Size = Pick<FurnitureItem, 'width' | 'depth' | 'height'>;

export interface MechValue {
  label: string;
  value: number;
  /** Ограничение паспорта, с которым сравнивали (текст), если есть. */
  passport?: string;
}

export interface MechGeom {
  mech: CornerMechanism;
  status: MechanismStatus;
  /** Внутренний объём по высоте (от дна до крышки). */
  z0: number;
  z1: number;
  /** Карусель: ось и радиус; quarter — у Г-образного полки 3/4 круга (вырезанная четверть — у фасадов). */
  axis?: Point;
  radius?: number;
  quarter?: boolean;
  /** Начальный угол полки 3/4 (вырез — у фасадов) и направление вращения. */
  rot0?: number;
  dir?: 1 | -1;
  /** «Слепой угол»: проём (секция с дверью, в свету) и глухая часть, по x. */
  opening?: { x0: number; x1: number };
  blind?: { x0: number; x1: number };
  /** Передняя грань корпуса (за ней фасад и комната). */
  yFront: number;
  /** Внутренняя глубина (от задней стенки до фасада). */
  depth: number;
  /** Вылет из проёма при полном открывании. */
  travel: number;
  travelApprox: boolean;
  /** Посчитанные величины для панели. */
  values: MechValue[];
  /** Конфликты с паспортом и геометрией — механизм в таком корпусе не работает (не рисуется). */
  conflicts: string[];
}

const rect = (x0: number, x1: number, y0: number, y1: number): Point[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

/** Круг (или 3/4 круга без четверти x > cx, y > cy) повёрнутый на a, n точек на четверть. */
export function discPoly(c: Point, r: number, quarter: boolean, a = 0, n = 8): Point[] {
  const pts: Point[] = [];
  const from = quarter ? Math.PI / 2 : 0;
  const to = 2 * Math.PI;
  const steps = Math.round(((to - from) / (Math.PI / 2)) * n);
  if (quarter) pts.push({ ...c });
  for (let i = 0; i <= steps; i++) {
    if (!quarter && i === steps) break;
    const t = from + ((to - from) * i) / steps + a;
    pts.push({ x: c.x + r * Math.cos(t), y: c.y + r * Math.sin(t) });
  }
  return pts;
}

/** Скруглённый прямоугольник (полка LeMans — «фасолина» упрощённо). */
function roundRect(x0: number, x1: number, y0: number, y1: number, r: number): Point[] {
  const rr = Math.max(0, Math.min(r, (x1 - x0) / 2 - 1, (y1 - y0) / 2 - 1));
  if (rr < 2) return rect(x0, x1, y0, y1);
  const pts: Point[] = [];
  const corner = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= 4; i++) {
      const t = a0 + (i / 4) * (Math.PI / 2);
      pts.push({ x: cx + rr * Math.cos(t), y: cy + rr * Math.sin(t) });
    }
  };
  corner(x0 + rr, y0 + rr, Math.PI);
  corner(x1 - rr, y0 + rr, -Math.PI / 2);
  corner(x1 - rr, y1 - rr, 0);
  corner(x0 + rr, y1 - rr, Math.PI / 2);
  return pts;
}

const segDist = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};

const CLEAR = 10;
const fmt = (x: number) => Math.round(x);

/** Геометрия механизма шкафа; нет механизма или шкаф не угловой — null. */
export function mechanismGeom(f: Size, c: CabinetSpec): MechGeom | null {
  const mech = c.mechanism;
  const kind = cornerKindOf(c);
  if (!mech || !kind) return null;
  const pp = mech.passport ?? {};
  const W = f.width;
  const D = f.depth;
  const H = f.height;
  const t = c.body;
  const b0 = c.base.kind === 'none' ? 0 : Math.min(c.base.height, H / 2);
  const z0 = b0 + t;
  const z1 = H - t;
  const conflicts: string[] = [];
  const values: MechValue[] = [];
  const g: MechGeom = { mech, status: mechanismStatus(mech), z0, z1, yFront: D / 2 - c.facade, depth: 0, travel: 0, travelApprox: false, values, conflicts };
  const range = (label: string, v: number, min?: number, max?: number) => {
    const lim = [min !== undefined ? `от ${min}` : '', max !== undefined ? `до ${max}` : ''].filter(Boolean).join(' ');
    values.push({ label, value: fmt(v), passport: lim ? `${lim} мм` : undefined });
    if (min !== undefined && v < min - 0.5) conflicts.push(`${label} ${fmt(v)} мм меньше нужного по паспорту (${min} мм)`);
    if (max !== undefined && v > max + 0.5) conflicts.push(`${label} ${fmt(v)} мм больше допустимого по паспорту (${max} мм)`);
  };
  range('Высота в свету', z1 - z0, pp.heightMin, pp.heightMax);
  range('Ширина корпуса', W, pp.widthMin, pp.widthMax);

  if (mech.kind === 'carousel') {
    if (kind === 'L') {
      const { back: dA, side: dB } = cornerDepths(f, c);
      const legA = dA - c.facade;
      const legB = dB - c.facade;
      const xL = -W / 2;
      const yB = -D / 2;
      const ax = { x: xL + legB, y: yB + legA };
      const r = Math.min(legA - c.back, legB - t, W / 2 - t - ax.x, D / 2 - t - ax.y) - CLEAR;
      const right = c.corner!.side === 'right';
      g.axis = right ? { x: -ax.x, y: ax.y } : ax;
      g.rot0 = right ? Math.PI / 2 : 0;
      g.dir = right ? -1 : 1;
      if (c.sections.some((s) => s.drawers.length > 0 && !s.drawersInside)) conflicts.push('В плечах есть ящики — карусель вращается через всё угловое пространство, с ящиками она несовместима');
      g.quarter = true;
      g.radius = r;
      g.depth = Math.min(legA, legB);
    } else {
      // диагональный: наибольший вписанный круг (стены — корпус, фасадная грань — с фасадом)
      const { poly, fronts } = shapeOutline(f, c);
      const n = poly.length;
      let best = { p: { x: 0, y: 0 }, r: 0 };
      const xs = poly.map((q) => q.x);
      const ys = poly.map((q) => q.y);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      for (let i = 1; i < 60; i++)
        for (let j = 1; j < 60; j++) {
          const p = { x: x0 + ((x1 - x0) * i) / 60, y: y0 + ((y1 - y0) * j) / 60 };
          if (!pointInPolygon(p, poly)) continue;
          let r = Infinity;
          for (let k = 0; k < n; k++) r = Math.min(r, segDist(p, poly[k], poly[(k + 1) % n]) - (fronts.includes(k) ? c.facade + 2 : k === 0 ? c.back : t));
          if (r > best.r) best = { p, r };
        }
      g.axis = best.p;
      g.radius = best.r - CLEAR;
      g.quarter = false;
      g.depth = best.r * 2;
    }
    const dia = 2 * (g.radius ?? 0);
    values.push({ label: 'Наибольший диаметр полок', value: fmt(dia), passport: pp.diameter !== undefined ? `${pp.diameter} мм` : undefined });
    if (dia < 300) conflicts.push(`Места для карусели мало: диаметр полок вышел бы ${fmt(dia)} мм`);
    if (pp.diameter !== undefined && pp.diameter > dia + 0.5) conflicts.push(`Полки карусели ⌀${pp.diameter} мм по паспорту не помещаются: в корпусе ⌀${fmt(dia)} мм`);
    if (pp.depthMin !== undefined) range('Монтажная глубина', g.depth, pp.depthMin);
    g.travel = 0;
    return g;
  }

  if (mech.kind === 'drawers') {
    const { back: dA, side: dB } = cornerDepths(f, c);
    g.depth = Math.min(dA, dB) - c.facade - c.back;
    range('Монтажная глубина', g.depth, pp.depthMin);
    g.travel = pp.travel ?? g.depth;
    g.travelApprox = pp.travel === undefined;
    return g;
  }

  // LeMans / Magic Corner — «слепой угол»: проём — секция с дверью, механизм уходит в глухую часть
  const fr = frameOf(f, c);
  const spans = sectionSpans(c, fr);
  const di = c.sections.findIndex((s) => s.front === 'doors');
  const bi = c.sections.findIndex((s) => s.front === 'blind');
  g.yFront = fr.yFront;
  g.depth = fr.yFront - fr.yBack - c.back;
  if (di < 0) {
    conflicts.push('Нет секции с дверью — механизму некуда выдвигаться');
    return g;
  }
  g.opening = spans[di];
  if (bi >= 0) g.blind = spans[bi];
  const open = spans[di].x1 - spans[di].x0;
  range('Ширина проёма', open, pp.openingMin, pp.openingMax);
  range('Монтажная глубина', g.depth, pp.depthMin);
  const frontDepth = mech.kind === 'magic' ? g.depth * 0.45 : Math.min(g.depth - 2 * CLEAR, open - 2 * CLEAR);
  g.travel = pp.travel ?? frontDepth + c.facade + CLEAR;
  g.travelApprox = pp.travel === undefined;
  values.push({ label: g.travelApprox ? 'Вылет из проёма (приблизительно)' : 'Вылет из проёма', value: fmt(g.travel) });
  if (!g.blind) conflicts.push(`${MECH_NAMES[mech.kind]}: нет глухой части — нет места для задних полок`);
  if (open < 2 * CLEAR + 100) conflicts.push(`Проём ${fmt(open)} мм слишком узкий для механизма`);
  return g;
}

/** Прогресс открывания механизма 0…1 из состояния 3D (угол дверей / выдвижение). */
export const mechProgress = (open: OpenState) => Math.max(0, Math.min(1, Math.max(open.doorAngle / 90, open.drawers)));

/**
 * Подвижные детали механизма при прогрессе p (0 — закрыт, 1 — полностью открыт). Пусто — конфликт (без декоративной
 * подмены) или механизм без своих деталей (угловые ящики — это ящики плеч).
 */
export function mechanismMoving(g: MechGeom, p: number): CabinetPart[] {
  if (g.conflicts.length) return [];
  const n = Math.max(1, Math.min(6, Math.round(g.mech.levels || 1)));
  const h = g.z1 - g.z0;
  const out: CabinetPart[] = [];
  const C = '#aeb4bc';
  const lvl = (i: number) => g.z0 + 40 + (i * (h - 80)) / n;
  if (g.mech.kind === 'carousel' && g.axis && g.radius) {
    const a = (p * Math.PI) / 2;
    out.push({ key: 'mech:axis', role: 'rod', name: 'Ось карусели', poly: rect(g.axis.x - 12, g.axis.x + 12, g.axis.y - 12, g.axis.y + 12), z0: g.z0, z1: g.z1, color: '#8a9099' });
    for (let i = 0; i < n; i++) {
      const z = lvl(i);
      out.push({ key: `mech:shelf${i}`, role: 'basket', name: `Полка карусели ${i + 1}`, poly: discPoly(g.axis, g.radius, !!g.quarter, (g.rot0 ?? 0) + (g.dir ?? 1) * a), z0: z, z1: z + 25, color: C });
    }
    return out;
  }
  if ((g.mech.kind === 'lemans' || g.mech.kind === 'magic') && g.opening) {
    const { x0, x1 } = g.opening;
    const yBack = g.yFront - g.depth;
    const magic = g.mech.kind === 'magic';
    const fd = magic ? g.depth * 0.45 : Math.min(g.depth - 2 * CLEAR, x1 - x0 - 2 * CLEAR);
    // передние: первая половина хода — выдвигаются из проёма; задние: вторая половина — едут из глухой части к проёму
    const pf = Math.min(1, p * 2);
    const pb = Math.max(0, p * 2 - 1);
    const fy0 = g.yFront - CLEAR - fd + pf * g.travel;
    const front = (z: number, i: number) => {
      const poly = magic ? rect(x0 + CLEAR, x1 - CLEAR, fy0, fy0 + fd) : roundRect(x0 + CLEAR, x1 - CLEAR, fy0, fy0 + fd, fd / 2);
      out.push({ key: `mech:front${i}`, role: 'basket', name: magic ? `Передняя корзина ${i + 1}` : `Полка LeMans ${i + 1}`, poly, z0: z, z1: z + (magic ? 120 : 30), color: C });
    };
    const bl = g.blind;
    for (let i = 0; i < n; i++) {
      const z = lvl(i);
      front(z, i);
      if (bl) {
        const bw = Math.min(bl.x1 - bl.x0, x1 - x0) - 2 * CLEAR;
        const left = bl.x0 < x0;
        const bx0 = left ? bl.x0 + CLEAR : bl.x1 - CLEAR - bw;
        const target = left ? x0 + CLEAR : x1 - CLEAR - bw;
        const bx = bx0 + (target - bx0) * pb;
        const by0 = yBack + CLEAR;
        const bd = magic ? g.depth * 0.45 : Math.min(g.depth - 2 * CLEAR, bw);
        const poly = magic ? rect(bx, bx + bw, by0, by0 + bd) : roundRect(bx, bx + bw, by0, by0 + bd, bd / 2);
        out.push({ key: `mech:back${i}`, role: 'basket', name: magic ? `Задняя корзина ${i + 1}` : `Задняя полка LeMans ${i + 1}`, poly, z0: z, z1: z + (magic ? 120 : 30), color: C });
      }
    }
    if (magic) out.push({ key: 'mech:frame', role: 'rod', name: 'Рама Magic Corner', poly: rect(x0 + 4, x0 + 24, fy0, fy0 + fd), z0: g.z0 + 20, z1: g.z1 - 20, color: '#8a9099' });
    return out;
  }
  return [];
}

/** Детали шкафа с механизмом: полки углового пространства заменены механизмом (если он работает). */
export function withMechanism(f: Size, c: CabinetSpec, open: OpenState, parts: CabinetPart[]): CabinetPart[] {
  const g = mechanismGeom(f, c);
  if (!g || g.mech.kind === 'drawers' || g.conflicts.length) return parts;
  const replaced = new Set<string>();
  if (g.mech.kind === 'carousel') c.sections.forEach((s) => replaced.add(s.id));
  else c.sections.forEach((s) => (s.front === 'doors' || s.front === 'blind') && replaced.add(s.id));
  const kept = parts.filter((q) => !(q.role === 'shelf' && q.sectionId && replaced.has(q.sectionId)));
  return [...kept, ...mechanismMoving(g, mechProgress(open))];
}

/** Области, через которые проходит механизм при открывании (для проверок): закрыт / половина / открыт. */
export function mechanismSweep(f: Size, c: CabinetSpec): { p: number; parts: CabinetPart[] }[] {
  const g = mechanismGeom(f, c);
  if (!g || g.conflicts.length) return [];
  return [0, 0.5, 1].map((p) => ({ p, parts: mechanismMoving(g, p) }));
}

/** Сторона доступа «слепого угла»: с какой стороны проём (противоположно глухой части). */
export const accessSide = (c: CabinetSpec): 'left' | 'right' | null => {
  if (cornerKindOf(c) !== 'blind') return null;
  const s = cornerSideOf(c);
  return s === 'left' ? 'right' : s === 'right' ? 'left' : null;
};


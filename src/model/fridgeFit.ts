// Подгонка обрамления (и шкафа встроенного холодильника) под холодильник: зазоры, размеры ниши и корпуса, сторона петель,
// угол открывания двери относительно боковых панелей. Только данные и чистая геометрия — без React, Konva, three.
//
// Отдельностоящий холодильник: ниша = габарит + воздушные зазоры (сбоку, сверху, сзади). Зазоры — из данных модели (паспорт / свои),
// иначе ПРЕДВАРИТЕЛЬНЫЕ ориентиры (сбоку 25, сверху 40, сзади 40 — середины диапазонов 20–30 / 30–50 / 30–50), с пометкой «сверьте с инструкцией».
// Одинаковые зазоры всем холодильникам не применяются: у каждого обрамления свои, у модели с данными — её числа.
// Встроенный холодильник — другая логика: монтажная ниша из паспорта (nicheMin), вентиляция через цоколь и верх — по монтажной схеме.
import { installSpecOf, type ApplianceInstallSpec } from './appliance';
import { frameOf, panelT, type CabinetSpec } from './cabinet';
import type { FurnitureItem } from './types';

export type FitDim = 'width' | 'height' | 'depth';
export type GapKey = 'side' | 'top' | 'rear';
export type GapSource = 'appliance' | 'preliminary' | 'manual';

/** Настройки подгонки у обрамления / шкафа встроенного холодильника. Нет — всё по умолчанию (автоматически). */
export interface FridgeFitSpec {
  /** Подгонять размеры под холодильник; нет — да. */
  auto?: boolean;
  /** Зазоры: из данных холодильника (иначе предварительные) или свои. */
  gapsMode?: 'auto' | 'manual';
  gaps?: Partial<Record<GapKey, number>>;
  /** Размеры, которые подгонка не меняет. */
  locks?: FitDim[];
  /** Петли двери холодильника; нет — из данных модели, иначе справа. */
  hinge?: 'left' | 'right';
}

export const PRELIM_GAPS: Record<GapKey, number> = { side: 25, top: 40, rear: 40 };
/** Толщина двери холодильника для расчёта поворота (предварительно). */
export const FRIDGE_DOOR_T = 60;
/** Угол, на который должна открываться дверь, и угол, при котором выдвигаются ящики, ° (если модель не задала свой). */
export const DOOR_ANGLE = 90;
export const DRAWERS_ANGLE = 115;

export const isBuiltInFridgeCabinet = (f: Pick<FurnitureItem, 'type'>) => f.type === 'fridgeBuiltIn' || f.type === 'fridgeBuiltInApp';
/** Холодильник (любой): категория по установочным данным. */
export function fridgeSpec(a: Pick<FurnitureItem, 'type' | 'width' | 'height' | 'depth'> & { install?: ApplianceInstallSpec }): ApplianceInstallSpec | null {
  const s = installSpecOf(a);
  return s && (s.category === 'fridge' || s.category === 'fridge-freezer') ? s : null;
}
export const isFreestandingFridge = (a: Parameters<typeof fridgeSpec>[0]) => fridgeSpec(a)?.installation === 'freestanding';

export const fitAuto = (f: Pick<FurnitureItem, 'fridgeFit'>) => f.fridgeFit?.auto !== false;
export const fitLocked = (f: Pick<FurnitureItem, 'fridgeFit'>, d: FitDim) => !!f.fridgeFit?.locks?.includes(d);

export interface FridgeGaps extends Record<GapKey, number> {
  source: Record<GapKey, GapSource>;
}

/** Зазоры холодильника в обрамлении: свои / из данных модели / предварительные. */
export function fridgeGaps(fit: FridgeFitSpec | undefined, fridge: Parameters<typeof fridgeSpec>[0] | null): FridgeGaps {
  const cl = (fridge && fridgeSpec(fridge)?.clearance) || {};
  const fromModel: Partial<Record<GapKey, number>> = {
    side: cl.left !== undefined || cl.right !== undefined ? Math.max(cl.left ?? 0, cl.right ?? 0) : undefined,
    top: cl.top,
    rear: cl.rear,
  };
  const out = { source: {} } as FridgeGaps;
  for (const k of ['side', 'top', 'rear'] as const) {
    const own = fit?.gapsMode === 'manual' ? fit.gaps?.[k] : undefined;
    if (own !== undefined) {
      out[k] = own;
      out.source[k] = 'manual';
    } else if (fromModel[k] !== undefined) {
      out[k] = fromModel[k]!;
      out.source[k] = 'appliance';
    } else {
      out[k] = PRELIM_GAPS[k];
      out.source[k] = 'preliminary';
    }
  }
  return out;
}

/** Петли двери холодильника: заданные у обрамления, из данных модели, иначе справа. */
export function fridgeHinge(fit: FridgeFitSpec | undefined, fridge: (Parameters<typeof fridgeSpec>[0] & Pick<FurnitureItem, 'doorHinge'>) | null): 'left' | 'right' {
  if (fit?.hinge) return fit.hinge;
  const h = fridge ? (fridge.doorHinge ?? fridgeSpec(fridge)?.door?.hinge) : undefined;
  return h === 'left' ? 'left' : 'right';
}

/** Нужные углы открывания: двери (по модели или 90°) и для ящиков (115°, но не меньше двери). */
export function fridgeAngles(fridge: Parameters<typeof fridgeSpec>[0]): { door: number; drawers: number } {
  const door = fridgeSpec(fridge)?.door?.minOpeningAngleDeg ?? DOOR_ANGLE;
  return { door, drawers: Math.max(door, DRAWERS_ANGLE) };
}

/**
 * Дверь холодильника в его локальных осях (x — ширина, y — к фасаду, центр в 0) при угле θ: прямоугольник двери
 * (толщина t, ширина = ширина холодильника), петля у наружного переднего угла корпуса. Ручка (35 мм) — у свободного края.
 */
export function doorPolys(w: number, d: number, hinge: 'left' | 'right', angleDeg: number, t = FRIDGE_DOOR_T): { door: { x: number; y: number }[]; handle: { x: number; y: number }[] } {
  const s = hinge === 'right' ? 1 : -1;
  const xh = (s * w) / 2;
  const yh = d / 2 - t;
  const a = (angleDeg * Math.PI) / 180;
  // у правых петель свободный край уходит к фасаду и вправо: (−1, 0) → (0, 1) при 90°
  const rot = (x: number, y: number) => {
    const lx = (x - xh) * s;
    const ly = y - yh;
    const rx = lx * Math.cos(a) + ly * Math.sin(a);
    const ry = -lx * Math.sin(a) + ly * Math.cos(a);
    return { x: xh + rx * s, y: yh + ry };
  };
  const x0 = xh - s * w;
  const door = [rot(x0, yh), rot(xh, yh), rot(xh, yh + t), rot(x0, yh + t)];
  const hx = x0 + s * 30;
  const handle = [rot(x0 + s * 10, yh + t), rot(hx + s * 10, yh + t), rot(hx + s * 10, yh + t + 35), rot(x0 + s * 10, yh + t + 35)];
  return { door, handle };
}

/**
 * Насколько глубоким может быть обрамление (от задней стенки корпуса до переднего края боковины), чтобы дверь открылась
 * на угол `need`, не задев боковину на стороне петель. back — от задней кромки обрамления до задней стенки холодильника.
 */
export function maxPanelDepth(fridge: { width: number; depth: number }, side: number, back: number, need: number, t = FRIDGE_DOOR_T): number {
  const yh = back + fridge.depth - t; // ось петли от задней кромки обрамления
  let best = back + fridge.depth;
  for (let deg = 1; deg <= need; deg++) {
    const a = (deg * Math.PI) / 180;
    // отрезок от оси петли до наружного угла двери: точки (u·sinθ сбоку от края, yh + u·cosθ)
    for (let u = 0; u <= t; u += 1) {
      if (u * Math.sin(a) < side) continue;
      best = Math.min(best, yh + u * Math.cos(a));
    }
  }
  return Math.max(0, Math.floor(best));
}

export interface SurroundTarget {
  width: number;
  height: number;
  depth: number;
  gaps: FridgeGaps;
  /** Внутренняя ниша (между боковинами, от пола до верхней панели), мм. */
  inner: { width: number; height: number };
}

/** Размеры обрамления под холодильник (без учёта закреплённых — их решает `applySurroundFit`). */
export function surroundTarget(s: Pick<FurnitureItem, 'width' | 'depth' | 'height' | 'fridgeFit'>, c: CabinetSpec, fridge: FurnitureItem): SurroundTarget {
  const g = fridgeGaps(s.fridgeFit, fridge);
  const sides = panelT(c, 'left') + panelT(c, 'right');
  const fr = frameOf(s, c);
  const floor = fr.z0; // низ ниши: основание + дно (у обрамления — пол)
  const width = Math.round(fridge.width + 2 * g.side + sides);
  const height = Math.round(floor + fridge.height + g.top + panelT(c, 'top'));
  const depth = Math.max(300, maxPanelDepth(fridge, g.side, g.rear, fridgeAngles(fridge).drawers));
  return { width, height, depth, gaps: g, inner: { width: width - sides, height: height - floor - panelT(c, 'top') } };
}

/** Встроенный холодильник: требуемая монтажная ниша (паспорт или пример редактора). */
export function builtInNeed(fridge: FurnitureItem): { width: number; height: number; depth: number; example: boolean } {
  const s = fridgeSpec(fridge);
  const n = s?.nicheMin ?? {};
  return { width: n.width ?? fridge.width, height: n.height ?? fridge.height + 5, depth: n.depth ?? fridge.depth, example: !s || s.evidence === 'generic-example' };
}

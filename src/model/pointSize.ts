// Размер прибора у точки и высота для человека (22.12.2026): от пола до НИЗА или до ВЕРХА прибора — по настройке `heightFrom`,
// никогда не до середины. В данных `height` — высота самой точки, пересчёт только здесь. Размеры — те же, что в 3D (pointSolids).
import { pointType } from './engCatalog';
import { pointBody } from './pointLook';
import { pointFrame, type FramedPoint } from './socketBlock';
import type { EngPoint, ProjectSettings } from './types';

export type HeightFrom = NonNullable<ProjectSettings['heightFrom']>;
export type SizedPoint = FramedPoint & Partial<Pick<EngPoint, 'size' | 'diameter' | 'form'>>;

/** Ширина вдоль стены, низ и верх относительно высоты точки, мм. */
export interface PointBox {
  w: number;
  lo: number;
  hi: number;
}

const even = (w: number, h: number): PointBox => ({ w, lo: -h / 2, hi: h / 2 });
const BY_SYMBOL: Partial<Record<string, PointBox>> = {
  thermostat: even(82, 82),
  lowSocket: even(120, 180),
  output: even(76, 76),
  junction: even(84, 84),
  vent: even(200, 200),
  meter: even(190, 84),
  filter: { w: 120, lo: -150, hi: 95 },
  valve: even(36, 36),
  mixer: even(190, 52),
  lightWall: even(120, 160),
  fan: even(150, 150),
  lightCeiling: { w: 340, lo: -60, hi: 0 },
  lightPendant: { w: 300, lo: -650, hi: 0 },
  lightSpot: { w: 84, lo: -10, hi: 0 },
};

export function pointBox(p: SizedPoint): PointBox {
  const f = pointFrame(p);
  if (f) return even(f.width, f.height);
  const b = pointBody(p);
  if (b) return { w: b.w, lo: b.z0, hi: b.z0 + b.h };
  if (p.type === 'lightStrip') return even(600, 14);
  if (p.type === 'meterPower') return even(130, 170);
  if (p.type === 'gasMeter') return { w: 200, lo: -110, hi: 130 };
  const t = pointType(p.type);
  if (t?.symbol === 'water' && t.mount === 'wall') {
    const d = pipeSize(p);
    return even(d, d);
  }
  return BY_SYMBOL[t?.symbol ?? ''] ?? { w: 0, lo: 0, hi: 0 };
}

/** Наружный размер вывода трубы: у слива — его диаметр, у воды — 22 мм. */
function pipeSize(p: SizedPoint): number {
  const d = p.diameter ?? pointType(p.type)?.diameter ?? 0;
  return d >= 40 ? d : 22;
}

/** Насколько точка выше того края прибора, до которого меряют. */
export const edgeRise = (p: SizedPoint, from: HeightFrom = 'bottom'): number => (from === 'top' ? -pointBox(p).hi : -pointBox(p).lo);
/** Высота для человека: от пола до низа (или верха) прибора. */
export const shownHeight = (p: SizedPoint & Pick<EngPoint, 'height'>, from: HeightFrom = 'bottom'): number => p.height - edgeRise(p, from);

/** «низа рамки», «верха прибора», «низа трубы» — до чего меряют. */
export function edgeName(p: SizedPoint, from: HeightFrom = 'bottom'): string {
  const t = pointType(p.type);
  const what = pointFrame(p) ? 'рамки' : t?.symbol === 'water' ? 'трубы' : t?.symbol.startsWith('light') ? 'светильника' : 'прибора';
  return `${from === 'top' ? 'верха' : 'низа'} ${what}`;
}

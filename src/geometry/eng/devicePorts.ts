// Выводы радиатора и полотенцесушителя в стене (22.12.2026): считаются по размеру и подключению прибора и едут вместе с ним,
// поэтому есть и у приборов из старых проектов. Точные расстояния — в паспорте прибора. Без React и Konva.
import { pointType } from '../../model/engCatalog';
import { pointBox } from '../../model/pointSize';
import type { EngPoint, EngSystem } from '../../model/types';

export interface DevicePort {
  name: 'Подача' | 'Обратка' | 'Кабель';
  /** Чьим цветом рисовать: подача — горячая, обратка — холодная. */
  system: EngSystem;
  /** Вывод в стене: x — вдоль стены от середины прибора (вправо, если стоять к ней лицом), z — от высоты точки. */
  x: number;
  z: number;
  /** Где труба входит в прибор. */
  fx: number;
  fz: number;
}

export type PortPoint = Pick<EngPoint, 'type' | 'height'> & Partial<Pick<EngPoint, 'size' | 'connection' | 'portSide'>>;
/** Вывод сбоку от прибора, под прибором, мм. */
const ASIDE = 60;
const BELOW = 50;
/** Боковые и нижние патрубки: от верха и низа, от края. */
const INSET = 30;

export const hasPorts = (type: string): boolean => type === 'towelRail' || pointType(type)?.symbol === 'radiator';
export const connectionOf = (p: PortPoint): NonNullable<EngPoint['connection']> => p.connection ?? (p.type === 'towelRail' ? 'bottom' : 'side');

export function devicePorts(p: PortPoint): DevicePort[] {
  if (!hasPorts(p.type)) return [];
  const { w, lo, hi } = pointBox(p);
  const s = p.portSide === 'left' ? -1 : 1;
  const how = connectionOf(p);
  const port = (name: DevicePort['name'], x: number, z: number, fx: number, fz: number): DevicePort => ({
    name,
    system: name === 'Подача' ? 'hot' : name === 'Обратка' ? 'cold' : 'power',
    x,
    z,
    fx,
    fz,
  });
  // под прибором, но не ниже 30 мм от пола
  const under = Math.min(lo, Math.max(lo - BELOW, 30 - p.height));
  const aside = (name: DevicePort['name'], k: number, z: number) => port(name, k * (w / 2 + ASIDE), z, (k * w) / 2, z);
  if (how === 'electric') return [port('Кабель', s * (w / 2 - 14), under, s * (w / 2 - 14), lo)];
  if (how === 'bottom') {
    const [a, b] = p.type === 'towelRail' ? [s * (14 - w / 2), s * (w / 2 - 14)] : [s * (w / 2 - 80), s * (w / 2 - 30)];
    return [port('Подача', a, under, a, lo), port('Обратка', b, under, b, lo)];
  }
  return [aside('Подача', s, hi - INSET), aside('Обратка', how === 'diagonal' ? -s : s, lo + INSET)];
}

/** Коротко для чертежа: «выводы h 100», «выводы h 180 и 620». */
export function portsText(p: PortPoint, len: (mm: number) => string): string {
  const list = devicePorts(p);
  if (!list.length) return '';
  const hs = [...new Set(list.map((q) => Math.round(p.height + q.z)))].sort((a, b) => a - b);
  return `${list.length > 1 ? 'выводы' : 'вывод кабеля'} h ${hs.map(len).join(' и ')}`;
}

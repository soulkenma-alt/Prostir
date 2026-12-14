// Угловой механизм — вид наполнения углового шкафа (не отдельная карточка): карусель (Г / диагональный),
// LeMans и Magic Corner («слепой угол»), угловые ящики (Г, ящики плеч). Паспорт — данные производителя, которые ввёл
// пользователь; без них статус «монтаж не подтверждён». Значения за производителя не подставляются.
// Без React и стора; геометрия хода — geometry/mechanism.ts.
import { cornerSideOf, type CabinetSpec } from './cabinet';

export type MechanismKind = 'carousel' | 'lemans' | 'magic' | 'drawers';

/** Паспортные данные механизма (всё необязательно; мм, градусы). */
export interface MechanismPassport {
  maker?: string;
  model?: string;
  /** Откуда данные: инструкция, сайт производителя, замер. */
  source?: string;
  /** Пользователь сверил с документацией производителя. */
  confirmed?: boolean;
  /** Ширина проёма (в свету) — от и до. */
  openingMin?: number;
  openingMax?: number;
  /** Монтажная глубина (в свету). */
  depthMin?: number;
  /** Высотный объём (в свету) — от и до. */
  heightMin?: number;
  heightMax?: number;
  /** Ширина корпуса — от и до. */
  widthMin?: number;
  widthMax?: number;
  /** Минимальный угол открывания двери. */
  doorAngleMin?: number;
  /** Вылет механизма из проёма при полном открывании. */
  travel?: number;
  /** Диаметр полок карусели. */
  diameter?: number;
}

export interface CornerMechanism {
  kind: MechanismKind;
  /** Уровней (полок карусели, пар корзин). */
  levels: number;
  passport?: MechanismPassport;
}

export const MECH_NAMES: Record<MechanismKind, string> = {
  carousel: 'Карусель',
  lemans: 'LeMans (поворотно-выдвижные полки)',
  magic: 'Magic Corner (корзины)',
  drawers: 'Угловые ящики',
};

export type CornerKind = 'L' | 'blind' | 'diagonal';

/** Какой это угловой корпус: Г-образный, «слепой угол», диагональный; не угловой — null. */
export function cornerKindOf(c: CabinetSpec): CornerKind | null {
  if (c.corner?.kind === 'L') return 'L';
  if (c.shape?.kind === 'diagonal') return 'diagonal';
  if (cornerSideOf(c)) return 'blind';
  return null;
}

/** Какие механизмы подходят по устройству корпуса; null — подходит, иначе — почему нет. */
export function mechanismCompat(kind: MechanismKind, c: CabinetSpec): string | null {
  const k = cornerKindOf(c);
  if (!k) return 'Это не угловой шкаф';
  switch (kind) {
    case 'carousel':
      return k === 'blind' ? 'Карусель ставится в Г-образный или диагональный угловой шкаф; в «слепой угол» — LeMans или Magic Corner' : null;
    case 'lemans':
    case 'magic':
      if (k !== 'blind') return `${MECH_NAMES[kind]} ставится в «слепой угол» (глухая часть + дверь); для Г-образного — карусель`;
      if (!c.sections.some((s) => s.front === 'doors')) return 'Нужна секция с дверью — через неё выдвигается механизм';
      return null;
    case 'drawers':
      if (k !== 'L') return 'Угловые ящики — в Г-образном шкафу (ящики в плечах)';
      if (!c.sections.some((s) => s.front === 'drawers' || s.drawers.length > 0))
        return 'Сначала задайте ящики в плечах («Конструкция» → ящики) — механизм использует их направляющие и фасады';
      return null;
  }
}

/** Паспорт заполнен хоть чем-то по размерам. */
export function hasPassportSizes(p?: MechanismPassport): boolean {
  if (!p) return false;
  return [p.openingMin, p.openingMax, p.depthMin, p.heightMin, p.heightMax, p.widthMin, p.widthMax, p.travel, p.diameter, p.doorAngleMin].some((x) => x !== undefined);
}

export type MechanismStatus = 'unconfirmed' | 'passport' | 'confirmed';

/** Нет размеров — «монтаж не подтверждён»; есть, но не сверены — «по паспорту, не сверено»; сверены — «подтверждён по паспорту». */
export function mechanismStatus(m: CornerMechanism): MechanismStatus {
  if (!hasPassportSizes(m.passport)) return 'unconfirmed';
  return m.passport?.confirmed ? 'confirmed' : 'passport';
}

export const STATUS_TEXT: Record<MechanismStatus, string> = {
  unconfirmed: 'Монтаж не подтверждён: нет паспортных данных производителя',
  passport: 'По паспорту, но не сверено с документацией',
  confirmed: 'Подтверждено по паспорту производителя',
};

export const defaultMechanism = (kind: MechanismKind): CornerMechanism => ({ kind, levels: kind === 'drawers' ? 0 : 2 });

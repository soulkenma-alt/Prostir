// Дверца щита, шкафа счётчиков и ревизионного люка (23.12.2026): одна или две створки, с ручкой, на магните или скрытая —
// заподлицо со стеной, под её отделку. Одно для свойств, развёртки и 3D. Без React и Konva.
import { isBox } from '../../model/pointLook';
import type { EngPoint } from '../../model/types';

export type BoxDoorKind = NonNullable<NonNullable<EngPoint['door']>['kind']>;
export const DOOR_KINDS: { value: BoxDoorKind; label: string; hint: string }[] = [
  { value: 'handle', label: 'Ручка', hint: 'Обычная дверца в рамке, с ручкой-замком.' },
  { value: 'push', label: 'Магнит', hint: 'Ручки нет: нажали — дверца открылась.' },
  { value: 'hidden', label: 'Скрытая', hint: 'Без рамки и ручки, вровень со стеной: под плитку или покраску. Открывается нажатием.' },
];

export interface BoxDoor {
  leaves: 1 | 2;
  kind: BoxDoorKind;
  /** Петли одной створки, если стоять лицом к дверце. */
  hinge: 'left' | 'right';
}
type Doored = Pick<EngPoint, 'type'> & Partial<Pick<EngPoint, 'door'>>;

export const hasDoor = isBox;
export const doorOf = (p: Doored): BoxDoor => ({ leaves: p.door?.leaves ?? 1, kind: p.door?.kind ?? (p.type === 'hatch' ? 'push' : 'handle'), hinge: p.door?.hinge ?? 'left' });

export interface Leaf {
  x0: number;
  x1: number;
  hinge: 'left' | 'right';
}
/** Створки в проёме шириной от x0 до x1: зазор между двумя — 4 мм. */
export function leavesOf(d: BoxDoor, x0: number, x1: number): Leaf[] {
  if (d.leaves === 1) return [{ x0, x1, hinge: d.hinge }];
  const m = (x0 + x1) / 2;
  return [
    { x0, x1: m - 2, hinge: 'left' },
    { x0: m + 2, x1, hinge: 'right' },
  ];
}

/** Рамка вокруг дверцы, мм: у скрытой её нет. */
export const doorFrame = (d: BoxDoor) => (d.kind === 'hidden' ? { side: 2, end: 2 } : { side: 20, end: 25 });

/** Точка створки, повёрнутой на deg вокруг петель: r — от петель вдоль створки, back — вглубь от её лица. */
export function leafAt(l: Leaf, front: number, deg: number): (r: number, back: number) => { x: number; y: number } {
  const a = (deg * Math.PI) / 180;
  const [hx, s] = l.hinge === 'left' ? [l.x0, 1] : [l.x1, -1];
  return (r, back) => ({ x: hx + s * (r * Math.cos(a) + back * Math.sin(a)), y: front + r * Math.sin(a) - back * Math.cos(a) });
}

import { openingTotalWidth } from '../model/items';
import type { Opening, Point, Variant } from '../model/types';
import { wallOffsets, type WallGeom, type WallGeometry } from './joints';
import { add, dot, normalize, perp, scale, sub } from './vec';

export type OpeningPartKind = 'door' | 'window' | 'passage' | 'hole';

export interface OpeningPart {
  kind: OpeningPartKind;
  /** Отрезок вдоль стены (расстояния от начала опорной линии). */
  s0: number;
  s1: number;
}

export interface OpeningGeom {
  opening: Opening;
  wall: WallGeom;
  /** Единичное направление стены и нормаль (в сторону грани max). */
  dir: Point;
  n: Point;
  /** Смещения граней стены вдоль нормали. */
  oMin: number;
  oMax: number;
  /** Весь блок вдоль стены. */
  s0: number;
  s1: number;
  parts: OpeningPart[];
  /** Прямоугольник, вырезающий проём в теле стены. */
  cut: Point[];
}

/** Точка на стене: s — вдоль опорной линии от начала, t — по нормали. */
export function wallPoint(g: Pick<OpeningGeom, 'wall' | 'dir' | 'n'>, s: number, t: number): Point {
  return add(add(g.wall.a, scale(g.dir, s)), scale(g.n, t));
}

export function openingGeom(g: WallGeometry, o: Opening): OpeningGeom | null {
  const wall = g.walls.get(o.wallId);
  if (!wall) return null;
  const dir = normalize(sub(wall.b, wall.a));
  const n = perp(dir);
  const [oMin, oMax] = wallOffsets(wall.wall);
  const total = openingTotalWidth(o);
  // проём не выходит за концы стены
  const half = Math.min(total, wall.length) / 2;
  const c = Math.min(Math.max(o.offset, half), wall.length - half);
  const s0 = c - total / 2;
  const s1 = c + total / 2;

  const parts: OpeningPart[] = [];
  if (o.kind === 'window' && o.balconyDoor) {
    const bw = o.balconyDoor.width;
    if (o.balconyDoor.side === 'start') parts.push({ kind: 'door', s0, s1: s0 + bw }, { kind: 'window', s0: s0 + bw, s1 });
    else parts.push({ kind: 'window', s0, s1: s1 - bw }, { kind: 'door', s0: s1 - bw, s1 });
  } else parts.push({ kind: o.kind, s0, s1 });

  const base = { wall, dir, n };
  const cut = [wallPoint(base, s0, oMin - 1), wallPoint(base, s1, oMin - 1), wallPoint(base, s1, oMax + 1), wallPoint(base, s0, oMax + 1)];
  return { opening: o, wall, dir, n, oMin, oMax, s0, s1, parts, cut };
}

export interface DoorSwing {
  hinge: Point;
  /** Конец открытого полотна. */
  leafEnd: Point;
  /** Где полотно в закрытом положении (второй край проёма на грани). */
  closed: Point;
  radius: number;
  /** Сектор распахивания (выпуклый многоугольник). */
  sector: Point[];
}

/** Полотно и дуга двери для дверной части проёма. */
export function doorSwing(og: OpeningGeom, part: OpeningPart): DoorSwing {
  const o = og.opening;
  const sign = o.swing === 'max' ? 1 : -1;
  const face = o.swing === 'max' ? og.oMax : og.oMin;
  const sh = o.hinge === 'start' ? part.s0 : part.s1;
  const so = o.hinge === 'start' ? part.s1 : part.s0;
  const radius = part.s1 - part.s0;
  const hinge = wallPoint(og, sh, face);
  const closed = wallPoint(og, so, face);
  const leafEnd = add(hinge, scale(og.n, sign * radius));
  const sector: Point[] = [hinge];
  const a0 = Math.atan2(closed.y - hinge.y, closed.x - hinge.x);
  const a1 = Math.atan2(leafEnd.y - hinge.y, leafEnd.x - hinge.x);
  let da = a1 - a0;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (da * i) / steps;
    sector.push({ x: hinge.x + radius * Math.cos(a), y: hinge.y + radius * Math.sin(a) });
  }
  return { hinge, leafEnd, closed, radius, sector };
}

/** Все проёмы варианта с геометрией. */
export function allOpenings(v: Variant, g: WallGeometry): OpeningGeom[] {
  const out: OpeningGeom[] = [];
  for (const o of Object.values(v.openings)) {
    const og = openingGeom(g, o);
    if (og) out.push(og);
  }
  return out;
}

/**
 * С какой стороны стены показывать привязочные размеры проёма:
 * у двери — со стороны открывания, у окна и проёма — со стороны комнаты.
 */
export function openingDimSide(
  o: Pick<Opening, 'kind' | 'swing' | 'balconyDoor' | 'dimSide'>,
  sides: { min: boolean; max: boolean } | undefined,
): 'min' | 'max' {
  // выбрано пользователем — «отсчёт от этой стороны стены»
  if (o.dimSide) return o.dimSide;
  // автоматически: со стороны комнаты (у входной двери — изнутри квартиры)
  if (sides?.max && !sides.min) return 'max';
  if (sides?.min && !sides.max) return 'min';
  // комнаты с обеих сторон: у двери — со стороны открывания
  if (o.kind === 'door' || (o.kind === 'window' && o.balconyDoor)) return o.swing;
  return 'max';
}

/** Участок грани стены вдоль опорной линии [f0, f1] для стороны side. */
export function faceRange(og: Pick<OpeningGeom, 'wall' | 'dir'>, side: 'min' | 'max'): [number, number] {
  const face = side === 'max' ? og.wall.maxFace : og.wall.minFace;
  const t0 = dot(sub(face[0], og.wall.a), og.dir);
  const t1 = dot(sub(face[1], og.wall.a), og.dir);
  return [Math.min(t0, t1), Math.max(t0, t1)];
}

export interface OpeningEdges {
  /** Расстояние от угла у начала грани до ближнего края проёма и от дальнего края до угла у конца. */
  fromStart: number;
  fromEnd: number;
  f0: number;
  f1: number;
  /** Как назвать концы для пользователя: по положению на экране. */
  startLabel: string;
  endLabel: string;
  /** Начало грани — левый (верхний) угол на экране: тогда его поле показываем первым. */
  startFirst: boolean;
}

/** Привязки проёма к углам — те же числа, что в размерной цепочке на плане. */
export function openingEdges(og: OpeningGeom, side: 'min' | 'max'): OpeningEdges {
  const [f0, f1] = faceRange(og, side);
  const horizontal = Math.abs(og.dir.x) >= Math.abs(og.dir.y);
  const startFirst = horizontal ? og.dir.x > 0 : og.dir.y > 0;
  const [a, b] = horizontal ? ['левого', 'правого'] : ['верхнего', 'нижнего'];
  return {
    fromStart: og.s0 - f0,
    fromEnd: f1 - og.s1,
    f0,
    f1,
    startLabel: `От ${startFirst ? a : b} угла`,
    endLabel: `От ${startFirst ? b : a} угла`,
    startFirst,
  };
}

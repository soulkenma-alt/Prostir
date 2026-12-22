// Вторая дверь в том же проёме (22.12.2026): толстая стена — входная снаружи и ещё одна у другой грани, между ними тамбур.
// Своих данных немного (`Opening.second`): петли, вид, материал. Место и сторона открывания следуют из первой: у другой грани, от первой.
import type { Opening } from '../../model/types';
import type { OpeningGeom } from './openings';

/** Тоньше — две коробки с ручками между полотнами не помещаются, мм. */
export const SECOND_MIN_WALL = 230;
export const SECOND_FRAME = 70;
/** Между коробками должно остаться место под ручки, мм. */
const GAP = 60;

/** Механизмы, у которых полотно стоит в коробке внутри стены (раздвижная висит снаружи, пенал — в стене). */
export const canHaveSecond = (o: Pick<Opening, 'kind' | 'doorType'>): boolean => o.kind === 'door' && o.doorType !== 'sliding' && o.doorType !== 'pocket';

/** Вторая дверь как обычный проём: та же ширина и высота, своё место в стене; null — нет или не помещается. */
export function secondDoor(og: OpeningGeom): OpeningGeom | null {
  const o = og.opening;
  if (!o.second || !canHaveSecond(o) || !og.block || og.oMax - og.oMin < SECOND_MIN_WALL) return null;
  const [b0, b1] = og.block;
  const toMax = og.oMax - b1 >= b0 - og.oMin;
  if ((toMax ? og.oMax - b1 : b0 - og.oMin) < SECOND_FRAME + GAP) return null;
  const { second, doorType: _t, leafStyle: _s, leafMaterial: _m, trim: _tr, ...rest } = o;
  const opening: Opening = {
    ...rest,
    second: undefined,
    entrance: false,
    hinge: second.hinge,
    swing: toMax ? 'max' : 'min',
    ...(second.leafStyle ? { leafStyle: second.leafStyle } : {}),
    ...(second.leafMaterial ? { leafMaterial: second.leafMaterial } : {}),
  };
  return { ...og, opening, block: toMax ? [og.oMax - SECOND_FRAME, og.oMax] : [og.oMin, og.oMin + SECOND_FRAME] };
}

/** Первая дверь открывается в сторону второй — полотна мешают друг другу. */
export const secondInWay = (og: OpeningGeom): boolean => secondDoor(og)?.opening.swing === og.opening.swing;

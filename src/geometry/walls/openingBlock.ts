// Где в толще стены стоит окно или дверь (20.12.2026). В толстой стене рама и коробка не занимают всю толщину:
// место задаётся расстоянием от грани (`trim.revealDepth`, `revealSide`) и глубиной рамы (`trim.frameDepth`).
import type { Opening } from '../../model/types';

type BlockOpening = Pick<Opening, 'kind' | 'trim'> & Partial<Pick<Opening, 'entrance' | 'swing' | 'doorType' | 'second'>>;

/** Стена толще этого — окно рисуется рамой на своём месте, даже если место не задано, мм. */
export const THICK_WALL = 250;
export const WINDOW_FRAME = 70;
/** Коробка межкомнатной двери и входной (21.12.2026: типовые для Украины 70 и 80 мм). */
export const DOOR_FRAME = 70;
export const ENTRANCE_FRAME = 80;

/** Балконная дверь (одна или две створки) стоит в стене как окно. */
export const isBalconyDoor = (o: Partial<Pick<Opening, 'kind' | 'doorType'>>): boolean => o.kind === 'door' && (o.doorType === 'balcony' || o.doorType === 'balconyDouble');

/** Рама / коробка ставится на своё место сама: стена толще THICK_WALL, место не задано вручную; раздвижная и пенал — нет. */
export function autoBlock(o: BlockOpening, wallT: number): boolean {
  if (o.trim?.revealDepth !== undefined || (wallT <= THICK_WALL && !o.second)) return false;
  if (o.kind === 'window') return true;
  return o.kind === 'door' && o.doorType !== 'sliding' && o.doorType !== 'pocket';
}

/**
 * Глубина откоса по умолчанию: окно — рама 70 у наружной трети стены (откос ≈ толщина − 70 − треть, не меньше 0);
 * дверь — то, что не закрыла коробка; проём без двери и отверстие — вся толщина.
 */
export function defaultRevealDepth(o: Pick<Opening, 'kind'> & Partial<Pick<Opening, 'doorType'>>, wallT: number, frameDepth: number): number {
  if (o.kind === 'window' || isBalconyDoor(o)) return Math.max(0, Math.round(wallT - 70 - wallT / 3));
  if (o.kind === 'door') return Math.max(0, Math.round(wallT - frameDepth));
  return Math.round(wallT);
}

/**
 * Сторона стены «внутри» (со стороны комнаты): комната только с одной стороны — она; с обеих или ни с одной —
 * у входной двери противоположная открыванию (входные открываются наружу), иначе — грань max.
 */
export function insideSide(o: Pick<Opening, 'kind' | 'entrance' | 'swing'>, sides: { min: boolean; max: boolean } | undefined): 'min' | 'max' {
  if (sides?.max && !sides.min) return 'max';
  if (sides?.min && !sides.max) return 'min';
  if (o.kind === 'door' && o.entrance) return o.swing === 'max' ? 'min' : 'max';
  return 'max';
}

/** Глубина рамы (коробки): своя или типовая, не больше толщины стены. */
export const blockDepth = (o: BlockOpening, wallT: number): number =>
  Math.min(wallT, o.trim?.frameDepth ?? (o.kind === 'window' || isBalconyDoor(o) ? WINDOW_FRAME : o.entrance ? ENTRANCE_FRAME : DOOR_FRAME));

/**
 * Место рамы / коробки по нормали стены; null — не задано (обозначение на всю толщину, полотно в 3D — посередине).
 * В толстой стене без своего места (21.12.2026): окно и балконная дверь — на трети толщины от улицы; входная — коробка 80 вровень
 * с гранью квартиры; межкомнатная — коробка 70 вровень с гранью, куда открывается дверь. Остальная толщина — откос.
 */
export function blockSpan(o: BlockOpening, oMin: number, oMax: number, inside: 'min' | 'max'): [number, number] | null {
  const wallT = oMax - oMin;
  if (o.kind !== 'window' && o.kind !== 'door') return null;
  const own = o.trim?.revealDepth;
  if (own === undefined && !autoBlock(o, wallT)) return null;
  const depth = blockDepth(o, wallT);
  const asWindow = o.kind === 'window' || isBalconyDoor(o);
  const side = own !== undefined ? (o.trim?.revealSide ?? inside) : asWindow || o.entrance ? inside : (o.swing ?? inside);
  const inset = Math.min(wallT - depth, Math.max(0, own ?? (asWindow ? defaultRevealDepth(o, wallT, depth) : 0)));
  return side === 'max' ? [oMax - inset - depth, oMax - inset] : [oMin + inset, oMin + inset + depth];
}

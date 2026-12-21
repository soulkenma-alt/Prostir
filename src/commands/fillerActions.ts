// Зазоры и доборы кухни (ТЗ «Регрессии UI/UX» §31): заполнить добором (связанным со шкафом), увеличить обычный шкаф,
// оставить свободным. Купленный и закреплённый по размерам шкаф не меняется — вместо него только добор.
import { catalogEntry } from '../model/catalog';
import { getActiveVariant, uid } from '../model/factory';
import { furnitureFromCatalog } from '../model/items';
import type { Id } from '../model/types';
import { kitchenOfItem } from '../model/kitchenLayout';
import { axes } from '../geometry/furniture/furniture';
import { fillerPose, type GapSide } from '../geometry/kitchen/fillers';
import { add, scale } from '../geometry/vec';
import { activeProfile, commitVariant, flash, useEditor } from '../store/editor';
import { updateFurnitureAction } from './actions';
import { isBought } from '../model/ownership';

const v = () => getActiveVariant(useEditor.getState().project);

/** Добор в зазор у стороны шкафа: связан со шкафом, ширина следует за зазором; в кухне шкафа — в её группе. */
export function fillGap(cabinetId: Id, side: GapSide, width: number): void {
  const vv = v();
  const cab = vv.furniture[cabinetId];
  const e = catalogEntry(cab?.tier === 'upper' ? 'kitchen-filler-upper' : 'kitchen-filler');
  if (!cab || !e) return;
  const id = uid();
  const f = { ...furnitureFromCatalog(e, { x: 0, y: 0 }, 0, activeProfile()), id, ...fillerPose(cab, side, width), name: `Добор ${Math.round(width)}`, fillerLink: { cabinetId, side, fill: true } };
  const k = kitchenOfItem(vv, cabinetId);
  commitVariant(`Добор ${Math.round(width)} мм`, {
    ...vv,
    furniture: { ...vv.furniture, [id]: f },
    ...(k ? { kitchens: { ...vv.kitchens, [k.id]: { ...k, furniture: [...k.furniture, id] } } } : {}),
  });
  flash(`Добор ${Math.round(width)} мм поставлен и привязан к «${cab.name}»: изменится шкаф — добор подстроится`);
}

/** Обычный шкаф шире на ширину зазора (в сторону зазора); купленный / закреплённый — нельзя. */
export function growCabinetIntoGap(cabinetId: Id, side: GapSide, width: number): void {
  const cab = v().furniture[cabinetId];
  if (!cab) return;
  if (isBought(cab) || cab.kitchenLock?.dimensions) {
    flash('Шкаф куплен или его размеры закреплены — размер не меняется; поставьте добор');
    return;
  }
  const c = add({ x: cab.x, y: cab.y }, scale(axes(cab).ux, ((side === 'right' ? 1 : -1) * width) / 2));
  updateFurnitureAction([cabinetId], { width: cab.width + width, x: c.x, y: c.y }, `Шкаф шире на ${Math.round(width)} мм`);
}

/** Оставить зазор свободным: больше не предлагать (у шкафа и у соседа с той стороны). */
export function leaveGap(ids: Id[], side: GapSide): void {
  const vv = v();
  const furniture = { ...vv.furniture };
  ids.forEach((id, i) => {
    const f = furniture[id];
    if (!f) return;
    const s: GapSide = i === 0 ? side : side === 'left' ? 'right' : 'left';
    furniture[id] = { ...f, gapsOk: [...new Set([...(f.gapsOk ?? []), s])] };
  });
  commitVariant('Зазор оставлен свободным', { ...vv, furniture });
}

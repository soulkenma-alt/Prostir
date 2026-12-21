// Команды подгонки под холодильник: настройки подгонки обрамления, «Создать обрамление» вокруг стоящего холодильника.
// Сама подгонка размеров — в commit (`fitFridgeHousings`), поэтому каждая команда — один шаг отмены.
import { getDerived } from '../geometry/derived';
import { edgeDistances, toWorld } from '../geometry/furniture/furniture';
import { cabinetOf } from '../model/cabinet';
import { catalogEntry } from '../model/catalog';
import { getActiveVariant } from '../model/factory';
import { fridgeGaps, fridgeSpec, isFreestandingFridge, type FridgeFitSpec } from '../model/fridgeFit';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import { cabinetNiches } from '../model/niches';
import type { FurnitureItem, Id } from '../model/types';
import { isSolidWall } from '../model/wallKind';
import { activeProfile, commitVariant, flash, setSelection, useEditor } from '../store/editor';
import { furnitureLocked } from './actions';

const v = () => getActiveVariant(useEditor.getState().project);

/** Изменить настройки подгонки (режим, зазоры, закрепления, петли). */
export function setFridgeFit(id: Id, patch: Partial<FridgeFitSpec>, label: string): void {
  if (furnitureLocked()) return;
  const f = v().furniture[id];
  if (!f) return;
  const fridgeFit = { ...f.fridgeFit, ...patch };
  commitVariant(label, { ...v(), furniture: { ...v().furniture, [id]: { ...f, fridgeFit } } });
}

/** Холодильник, стоящий в обрамлении / шкафу. */
export const hostedFridge = (cabId: Id): FurnitureItem | undefined => Object.values(v().furniture).find((x) => x.host?.cabinetId === cabId && !!fridgeSpec(x));

/**
 * «Создать обрамление» вокруг стоящего отдельностоящего холодильника: размеры — по холодильнику и зазорам,
 * холодильник встаёт в нишу. Холодильник остаётся на месте; если сзади нет места под зазор (стена) — отодвигается от неё.
 */
export function createSurround(fridgeId: Id): void {
  if (furnitureLocked()) return;
  const cur = v();
  const fr = cur.furniture[fridgeId];
  const cat = catalogEntry('tall.fridge.freestanding');
  if (!fr || !cat) return;
  if (!isFreestandingFridge(fr)) return flash('Обрамление — для отдельностоящего холодильника. Встроенный ставят в шкаф «Встроенный холодильник».');
  if (fr.host) return flash('Холодильник уже стоит в нише шкафа');
  const g = fridgeGaps(undefined, fr);
  // сзади: есть место под зазор — обрамление уходит назад, иначе (стена вплотную) холодильник отодвигается
  const geom = getDerived(cur).geom;
  const walls = [...geom.walls.values()].filter((w) => isSolidWall(w.wall)).map((w) => w.polygon);
  const back = edgeDistances(fr, walls, ['back'])[0]?.distance ?? Infinity;
  const backY = -fr.depth / 2 - Math.min(g.rear, Math.max(0, back));
  const at = toWorld(fr, { x: 0, y: backY + fr.depth / 2 });
  let s = furnitureFromCatalog(cat, at, fr.rotation, activeProfile());
  // предварительный размер — дальше подгонка в commit; спинка на месте задней кромки
  s = { ...s, width: fr.width + 2 * g.side + 32, depth: fr.depth, elevation: 0 };
  const c = cabinetOf(s)!;
  const niche = cabinetNiches(s, c).find((n) => n.niche.kind === 'fridgeFree');
  if (!niche) return;
  const next = addFurniture(cur, [{ ...s, cabinet: c }]);
  next.furniture[fr.id] = { ...fr, host: { cabinetId: s.id, sectionId: niche.section.id, nicheId: niche.niche.id } };
  commitVariant('Создать обрамление', next);
  setSelection({ kind: 'furniture', ids: [s.id] });
}

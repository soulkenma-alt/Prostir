// Установочные данные техники: свои / пример редактора, из «Моей техники», фасады шкафа по дверям прибора.
import { fridgeFrontsPlan } from '../model/applianceFronts';
import type { ApplianceInstallSpec } from '../model/appliance';
import { cabinetOf } from '../model/cabinet';
import { getActiveVariant } from '../model/factory';
import { hostNiche } from '../model/niches';
import type { Id } from '../model/types';
import { flash, useEditor } from '../store/editor';
import { updateFurnitureAction } from './actions';
import { editCabinet } from './cabinetActions';

const item = (id: Id) => getActiveVariant(useEditor.getState().project).furniture[id];

/** Свои установочные данные прибора (undefined — вернуть пример редактора). Одна правка истории. */
export function setInstall(id: Id, install: ApplianceInstallSpec | undefined, label = 'Данные техники'): void {
  if (!item(id)) return;
  updateFurnitureAction([id], { install }, label);
}

/** «Только хранение»: прибор не включается — розетка, вентиляция и воздушные зазоры не проверяются. */
export function setStorageOnly(id: Id, on: boolean): void {
  if (!item(id)) return;
  updateFurnitureAction([id], { storageOnly: on || undefined }, on ? 'Только хранение' : 'Техника работает');
}

/** Взять модель из «Моей техники»: копия данных в проект + габарит прибора. */
export function applyLibraryAppliance(id: Id, s: ApplianceInstallSpec): void {
  const f = item(id);
  if (!f) return;
  const b = s.body ?? { width: f.width, height: f.height, depth: f.depth };
  const name = [s.manufacturer, s.model].filter(Boolean).join(' ');
  updateFurnitureAction([id], { install: { ...s, body: b }, width: b.width, height: b.height, depth: b.depth, ...(name ? { name } : {}) }, 'Модель техники');
}

/** Фасады шкафа по дверям прибора (холодильник: граница холодильной и морозильной частей). */
export function fridgeFronts(applianceId: Id): void {
  const v = getActiveVariant(useEditor.getState().project);
  const a = v.furniture[applianceId];
  const hn = a && hostNiche(v, a);
  if (!a || !hn) return;
  const c = cabinetOf(hn.cab);
  if (!c) return;
  const plan = fridgeFrontsPlan(hn.cab, c, hn.g, a);
  if (typeof plan === 'string') {
    flash(`Нельзя: ${plan}`);
    return;
  }
  editCabinet(hn.cab.id, () => plan, 'Фасады по дверям прибора');
}

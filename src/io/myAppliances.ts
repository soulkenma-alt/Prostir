// «Моя техника»: установочные данные конкретных моделей, сохранённые в браузере (IndexedDB) — доступны во всех проектах.
// В проекте у прибора хранится своя копия (FurnitureItem.install), поэтому файл открывается и без этой библиотеки.
import { get, set } from 'idb-keyval';
import type { ApplianceInstallSpec } from '../model/appliance';

const KEY = 'planner-my-appliances';

export async function loadMyAppliances(): Promise<ApplianceInstallSpec[]> {
  try {
    const v = await get(KEY);
    return Array.isArray(v) ? (v as ApplianceInstallSpec[]).filter((x) => x && typeof x.applianceId === 'string' && x.body) : [];
  } catch {
    return [];
  }
}

export async function saveMyAppliances(list: ApplianceInstallSpec[]): Promise<void> {
  await set(KEY, list);
}

/** Название записи в списке: производитель и модель или категория с габаритом. */
export function applianceLabel(s: ApplianceInstallSpec): string {
  const name = [s.manufacturer, s.model].filter(Boolean).join(' ');
  const b = s.body;
  return `${name || 'Без названия'}${b ? ` — ${Math.round(b.width)}×${Math.round(b.height)}×${Math.round(b.depth)}` : ''}`;
}

/** Добавить или заменить запись (по applianceId). */
export function upsertAppliance(list: ApplianceInstallSpec[], s: ApplianceInstallSpec): ApplianceInstallSpec[] {
  const i = list.findIndex((x) => x.applianceId === s.applianceId);
  return i < 0 ? [...list, s] : list.map((x, k) => (k === i ? s : x));
}

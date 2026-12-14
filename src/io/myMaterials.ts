// «Мои материалы»: свои отделочные материалы, сохранённые в браузере (IndexedDB) — доступны во всех проектах.
import { get, set } from 'idb-keyval';
import type { FinishMaterial } from '../model/finish';

const KEY = 'planner-my-materials';

export async function loadMyMaterials(): Promise<FinishMaterial[]> {
  try {
    const v = await get(KEY);
    return Array.isArray(v) ? (v as FinishMaterial[]) : [];
  } catch {
    return [];
  }
}

export async function saveMyMaterials(list: FinishMaterial[]): Promise<void> {
  await set(KEY, list);
}

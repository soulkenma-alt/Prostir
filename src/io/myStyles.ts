// «Мои стили» интерьера (ТЗ §10б, 15.12.2026): хранятся в браузере (IndexedDB) для всех проектов, как шаблоны валика.
// Свои материалы отделки, на которые ссылается стиль, лежат копиями в самом стиле — применяется и в другом проекте.
import { get, set } from 'idb-keyval';
import { readOwnStyle, type InteriorStyle } from '../model/styles/interiorStyles';

const KEY = 'planner-my-styles';

export async function loadMyStyles(): Promise<InteriorStyle[]> {
  try {
    const v = await get(KEY);
    return Array.isArray(v) ? v.map(readOwnStyle).filter((s): s is InteriorStyle => !!s) : [];
  } catch {
    return [];
  }
}

export async function saveMyStyles(list: InteriorStyle[]): Promise<void> {
  await set(KEY, list);
}

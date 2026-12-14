// Шаблоны валика (ТЗ 29.11.2026, п. 48): «вид поверхности» (материал или цвет — на любую деталь, фасад, столешницу, предмет)
// и «отделка шкафа» (корпус, фасады по местам, детали, ручки — на любой шкаф, как «Мои модули» с частью «Отделка»).
// Хранятся в браузере (IndexedDB) для всех проектов; перенос — файлом. Без React и стора.
import { get, set } from 'idb-keyval';
import type { CabinetSpec } from '../model/cabinet';
import type { PartLook } from '../model/partLooks';

export type RollerTemplate =
  | { id: string; name: string; kind: 'look'; look: PartLook }
  | { id: string; name: string; kind: 'cabinet'; type: string; width: number; depth: number; height: number; cabinet: CabinetSpec };

const KEY = 'planner-roller-templates';
export const ROLLER_KIND = 'planner-roller-templates';
export const ROLLER_VERSION = 1;

export async function loadRollerTemplates(): Promise<RollerTemplate[]> {
  try {
    const v = await get(KEY);
    return Array.isArray(v) ? (v as RollerTemplate[]) : [];
  } catch {
    return [];
  }
}

export async function saveRollerTemplates(list: RollerTemplate[]): Promise<void> {
  await set(KEY, list);
}

export const rollerToJson = (list: RollerTemplate[]) => JSON.stringify({ kind: ROLLER_KIND, formatVersion: ROLLER_VERSION, templates: list }, null, 1);

const isHex = (x: unknown) => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);

/** Разобрать файл шаблонов: проверка вида, версии и каждого шаблона; повторяющиеся id — новые. */
export function parseRoller(text: string, existing: RollerTemplate[], newId: () => string): { templates: RollerTemplate[]; errors: string[] } {
  let d: { kind?: unknown; formatVersion?: unknown; templates?: unknown };
  try {
    d = JSON.parse(text);
  } catch {
    throw new Error('Это не файл шаблонов (не JSON)');
  }
  if (!d || d.kind !== ROLLER_KIND || !Array.isArray(d.templates)) throw new Error('Это не файл шаблонов валика');
  if (typeof d.formatVersion !== 'number' || d.formatVersion > ROLLER_VERSION) throw new Error('Файл из более новой версии программы — обновите программу');
  const ids = new Set(existing.map((t) => t.id));
  const out: RollerTemplate[] = [];
  const errors: string[] = [];
  d.templates.forEach((raw, i) => {
    const t = raw as Partial<RollerTemplate> & Record<string, unknown>;
    const label = typeof t?.name === 'string' && t.name.trim() ? `«${t.name}»` : `№ ${i + 1}`;
    if (!t || typeof t.name !== 'string' || !t.name.trim()) return errors.push(`${label}: нет названия`);
    const id = typeof t.id === 'string' && !ids.has(t.id) ? t.id : newId();
    ids.add(id);
    if (t.kind === 'look') {
      const l = (t.look ?? {}) as PartLook;
      if (!(typeof l.material === 'string' && l.material) && !isHex(l.color)) return errors.push(`${label}: нет материала и цвета`);
      out.push({ id, name: t.name.trim(), kind: 'look', look: { ...(l.material ? { material: l.material } : {}), ...(isHex(l.color) ? { color: l.color } : {}) } });
      return;
    }
    if (t.kind === 'cabinet') {
      const c = t.cabinet as CabinetSpec | undefined;
      if (typeof t.type !== 'string' || !c || !Array.isArray(c.sections) || !c.sections.length) return errors.push(`${label}: отделка шкафа повреждена`);
      const n = (x: unknown) => (typeof x === 'number' && x > 0 && x < 10000 ? x : 600);
      out.push({ id, name: t.name.trim(), kind: 'cabinet', type: t.type, width: n(t.width), depth: n(t.depth), height: n(t.height), cabinet: c });
      return;
    }
    errors.push(`${label}: неизвестный вид шаблона`);
  });
  return { templates: out, errors };
}

import { del, get, set } from 'idb-keyval';
import type { Project } from '../model/types';
import { normalizeProject } from './projectFile';

const PROJECT_KEY = 'planner:autosave:project';
/** Копия нечитаемого автосохранения: кладётся до того, как новый план запишется поверх. */
export const DAMAGED_KEY = 'planner:autosave:damaged';
const imageKey = (id: string) => `planner:image:${id}`;

let savedImageId: string | null = null;

/** Автосохранение: проект без картинки + картинка подложки отдельной записью. */
export async function autosave(p: Project): Promise<void> {
  const u = p.underlay;
  if (u && savedImageId !== u.imageId) {
    await set(imageKey(u.imageId), u.dataUrl);
    if (savedImageId) await del(imageKey(savedImageId));
    savedImageId = u.imageId;
  }
  const stripped: Project = { ...p, underlay: u ? { ...u, dataUrl: '' } : null };
  await set(PROJECT_KEY, stripped);
}

/**
 * Что нашлось при запуске. Разные причины — разные сообщения:
 * none — сохранения нет (первый запуск); unavailable — браузер не дал прочитать хранилище (это не значит,
 * что данные испорчены); invalid — прочитано, но не проходит проверку (повреждено или чужой формат).
 */
export type AutosaveLoad =
  | { status: 'none' }
  | { status: 'ok'; project: Project; underlayLost?: string }
  | { status: 'unavailable'; detail: string }
  | { status: 'invalid'; detail: string; raw: unknown };

type Getter = <T>(key: string) => Promise<T | undefined>;

export const errorText = (e: unknown): string => (e instanceof Error ? `${e.name && e.name !== 'Error' ? e.name + ': ' : ''}${e.message}` : String(e));

/** Прочитать автосохранение, не теряя причину отказа. getter — для тестов (по умолчанию IndexedDB). */
export async function readAutosave(getter: Getter = get): Promise<AutosaveLoad> {
  let raw: Project | undefined;
  try {
    raw = await getter<Project>(PROJECT_KEY);
  } catch (e) {
    return { status: 'unavailable', detail: errorText(e) };
  }
  if (raw === undefined || raw === null) return { status: 'none' };
  let underlayLost: string | undefined;
  let input: unknown = raw;
  const u = typeof raw === 'object' ? raw.underlay : null;
  if (u && typeof u === 'object' && u.imageId) {
    try {
      const dataUrl = await getter<string>(imageKey(u.imageId));
      if (dataUrl) {
        input = { ...raw, underlay: { ...u, dataUrl } };
        savedImageId = u.imageId;
      } else {
        input = { ...raw, underlay: null };
        underlayLost = 'картинка подложки не найдена в браузере';
      }
    } catch (e) {
      input = { ...raw, underlay: null };
      underlayLost = `картинку подложки не удалось прочитать (${errorText(e)})`;
    }
  }
  try {
    return { status: 'ok', project: normalizeProject(input), ...(underlayLost ? { underlayLost } : {}) };
  } catch (e) {
    return { status: 'invalid', detail: errorText(e), raw };
  }
}

/** Отложить нечитаемое автосохранение в отдельную запись (до того, как поверх запишется новый план). */
export async function keepDamaged(raw: unknown): Promise<void> {
  await set(DAMAGED_KEY, { at: Date.now(), raw });
}

/** Причина ошибки записи — понятным текстом. */
export function saveErrorText(e: unknown): string {
  const name = e instanceof Error || (typeof DOMException !== 'undefined' && e instanceof DOMException) ? (e as Error).name : '';
  if (name === 'QuotaExceededError') return 'в браузере не хватает места (большая картинка подложки?). Сохраните план в файл: Ctrl+S';
  if (name === 'InvalidStateError' || name === 'UnknownError') return 'хранилище браузера недоступно (приватный режим или запрет сайта хранить данные). Сохраните план в файл: Ctrl+S';
  return `${errorText(e)}. Сохраните план в файл: Ctrl+S`;
}

// Резервные версии в IndexedDB: снимки проекта раз в BACKUP_EVERY_MS работы и перед заменой плана
// (новый проект, открыть файл, восстановить версию). Картинка подложки хранится одной записью на imageId,
// пока на неё ссылается хоть одна версия.
import { del, get, set } from 'idb-keyval';
import type { Project } from '../model/types';
import { normalizeProject } from './projectFile';

export interface BackupMeta {
  id: string;
  at: number;
  /** Почему сделана: «каждые 10 мин», «перед открытием файла»… */
  reason: string;
  name: string;
  rooms: number;
  imageId?: string;
}

const LIST_KEY = 'planner:backups';
const itemKey = (id: string) => `planner:backup:${id}`;
const imageKey = (id: string) => `planner:backup-img:${id}`;
export const BACKUP_EVERY_MS = 10 * 60 * 1000;
export const BACKUP_KEEP = 30;

export async function listBackups(): Promise<BackupMeta[]> {
  return ((await get<BackupMeta[]>(LIST_KEY)) ?? []).sort((a, b) => b.at - a.at);
}

let lastProject: Project | null = null;
let lastAt = 0;

/** Сохранить версию. Тот же проект (по ссылке), что в прошлый раз, повторно не пишется. */
export async function makeBackup(p: Project, reason: string, rooms: number): Promise<BackupMeta | null> {
  if (p === lastProject) return null;
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const u = p.underlay;
  if (u && !(await get(imageKey(u.imageId)))) await set(imageKey(u.imageId), u.dataUrl);
  await set(itemKey(id), { ...p, underlay: u ? { ...u, dataUrl: '' } : null });
  const meta: BackupMeta = { id, at: Date.now(), reason, name: p.name, rooms, imageId: u?.imageId };
  const list = [meta, ...(await listBackups())];
  const keep = list.slice(0, BACKUP_KEEP);
  for (const old of list.slice(BACKUP_KEEP)) await del(itemKey(old.id));
  await set(LIST_KEY, keep);
  // картинки, на которые больше никто не ссылается
  const used = new Set(keep.map((m) => m.imageId).filter(Boolean));
  for (const old of list.slice(BACKUP_KEEP)) if (old.imageId && !used.has(old.imageId)) await del(imageKey(old.imageId));
  lastProject = p;
  lastAt = Date.now();
  return meta;
}

/** Пора ли делать периодическую версию. */
export function backupDue(now = Date.now()): boolean {
  if (!lastAt) lastAt = now; // отсчёт — с запуска
  return now - lastAt >= BACKUP_EVERY_MS;
}

export async function loadBackup(id: string): Promise<Project | null> {
  const raw = await get<Project>(itemKey(id));
  if (!raw) return null;
  if (raw.underlay) {
    const dataUrl = await get<string>(imageKey(raw.underlay.imageId));
    raw.underlay = dataUrl ? { ...raw.underlay, dataUrl } : null;
  }
  return normalizeProject(raw);
}

export async function deleteBackup(id: string): Promise<void> {
  const list = (await listBackups()).filter((m) => m.id !== id);
  const gone = (await listBackups()).find((m) => m.id === id);
  await del(itemKey(id));
  await set(LIST_KEY, list);
  if (gone?.imageId && !list.some((m) => m.imageId === gone.imageId)) await del(imageKey(gone.imageId));
}

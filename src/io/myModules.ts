// «Мои модули»: свои шаблоны мебели (с конструкцией), хранятся в браузере (IndexedDB) — доступны во всех проектах.
import { get, set } from 'idb-keyval';
import type { CabinetSpec } from '../model/cabinet';
import { ALL_PARTS, type ModulePart } from '../model/moduleParts';
import type { FurnitureItem } from '../model/types';

/** Тип модуля «Группа мебели» (п. 28): предметы — в `group`. */
export const GROUP_TYPE = 'my.group';
/** Предмет группы: как на плане, но x, y — от центра группы в её осях, поворот — относительно группы. */
export type MyGroupItem = Omit<FurnitureItem, 'id' | 'groupId' | 'layer'> & { ref: string };

export interface MyModule {
  id: string;
  name: string;
  /** Тип из каталога (обозначение на плане, правила по умолчанию). */
  type: string;
  width: number;
  depth: number;
  height: number;
  elevation: number;
  clearance: number;
  tier?: 'lower' | 'upper';
  cabinet?: CabinetSpec;
  /** Что сохранено (п. 28); нет — всё (модули до 30.11.2026). */
  parts?: ModulePart[];
  /** Группа мебели: предметы с расположением (тогда type = GROUP_TYPE, размеры — габарит группы). */
  group?: MyGroupItem[];
}

const KEY = 'planner-my-modules';

export async function loadMyModules(): Promise<MyModule[]> {
  try {
    const v = await get(KEY);
    return Array.isArray(v) ? (v as MyModule[]) : [];
  } catch {
    return [];
  }
}

export async function saveMyModules(list: MyModule[]): Promise<void> {
  await set(KEY, list);
}

// ───────────── Файл «Моих модулей»: перенос между браузерами и компьютерами ─────────────

export const MODULES_KIND = 'planner-my-modules';
export const MODULES_VERSION = 1;

/** Текст файла: вид, версия, модули как есть (id, размеры, конструкция). */
export function modulesToJson(list: MyModule[]): string {
  return JSON.stringify({ kind: MODULES_KIND, formatVersion: MODULES_VERSION, modules: list }, null, 1);
}

export interface ModulesImport {
  /** Прошедшие проверку модули (с новыми id, если такой id уже есть). */
  modules: MyModule[];
  /** Пропущенные: почему. */
  errors: string[];
  /** Новые модули с названием, которое уже есть в «Моих модулях» (индексы в modules). */
  sameName: number[];
}

const num = (x: unknown, min: number, max: number) => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;

/**
 * Разобрать файл модулей: формат и версия, каждый модуль — тип из каталога, размеры в разумных пределах,
 * конструкция — секции с уникальными id; isType/checkCabinet передаются снаружи (без каталога и геометрии здесь).
 */
export function parseModules(text: string, existing: MyModule[], isType: (type: string) => boolean, checkCabinet: (m: MyModule) => string | null, newId: () => string): ModulesImport {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Это не файл модулей (не JSON)');
  }
  const d = data as { kind?: unknown; formatVersion?: unknown; modules?: unknown };
  if (!d || d.kind !== MODULES_KIND || !Array.isArray(d.modules)) throw new Error('Это не файл «Моих модулей»');
  if (typeof d.formatVersion !== 'number' || d.formatVersion > MODULES_VERSION) throw new Error('Файл из более новой версии программы — обновите программу');
  const out: ModulesImport = { modules: [], errors: [], sameName: [] };
  const ids = new Set(existing.map((m) => m.id));
  const names = new Set(existing.map((m) => m.name));
  d.modules.forEach((raw, i) => {
    const m = raw as Partial<MyModule>;
    const label = typeof m?.name === 'string' && m.name.trim() ? `«${m.name}»` : `№ ${i + 1}`;
    if (!m || typeof m.name !== 'string' || !m.name.trim()) return out.errors.push(`${label}: нет названия`);
    const group = m.type === GROUP_TYPE ? m.group : undefined;
    if (
      m.type === GROUP_TYPE &&
      (!Array.isArray(group) ||
        !group.length ||
        group.some((g) => !g || typeof g.type !== 'string' || !isType(g.type) || !num(g.width, 10, 10000) || !num(g.depth, 10, 10000) || !num(g.height, 10, 10000)))
    )
      return out.errors.push(`${label}: группа повреждена`);
    if (typeof m.type !== 'string' || (m.type !== GROUP_TYPE && !isType(m.type))) return out.errors.push(`${label}: неизвестный тип мебели`);
    if (!num(m.width, 10, 10000) || !num(m.depth, 10, 10000) || !num(m.height, 10, 10000)) return out.errors.push(`${label}: размеры вне пределов 10…10000 мм`);
    if (!num(m.elevation ?? 0, 0, 5000) || !num(m.clearance ?? 0, 0, 5000)) return out.errors.push(`${label}: высота от пола или зона — вне пределов`);
    if (m.tier !== undefined && m.tier !== 'lower' && m.tier !== 'upper') return out.errors.push(`${label}: неизвестный ярус`);
    const mod: MyModule = {
      id: typeof m.id === 'string' && !ids.has(m.id) ? m.id : newId(),
      name: m.name.trim(),
      type: m.type,
      width: m.width!,
      depth: m.depth!,
      height: m.height!,
      elevation: m.elevation ?? 0,
      clearance: m.clearance ?? 0,
      ...(m.tier ? { tier: m.tier } : {}),
      ...(m.cabinet ? { cabinet: m.cabinet } : {}),
      ...(Array.isArray(m.parts) ? { parts: m.parts.filter((x): x is ModulePart => ALL_PARTS.includes(x as ModulePart)) } : {}),
      ...(group ? { group } : {}),
    };
    if (mod.cabinet) {
      const secs = (mod.cabinet as { sections?: { id?: unknown }[] }).sections;
      if (!Array.isArray(secs) || !secs.length) return out.errors.push(`${label}: конструкция без секций`);
      const sid = new Set(secs.map((s) => s?.id));
      if (sid.size !== secs.length || secs.some((s) => typeof s?.id !== 'string')) return out.errors.push(`${label}: повторяются id секций`);
      const err = checkCabinet(mod);
      if (err) return out.errors.push(`${label}: ${err}`);
    }
    ids.add(mod.id);
    if (names.has(mod.name)) out.sameName.push(out.modules.length);
    out.modules.push(mod);
  });
  return out;
}

/** Добавить разобранные модули: с тем же названием — заменить прежние (replace) или добавить копией «(2)». */
export function mergeModules(existing: MyModule[], imp: ModulesImport, replace: boolean): MyModule[] {
  let list = [...existing];
  imp.modules.forEach((m, i) => {
    if (!imp.sameName.includes(i)) {
      list.push(m);
      return;
    }
    if (replace) {
      const at = list.findIndex((x) => x.name === m.name);
      list = list.map((x, j) => (j === at ? { ...m, id: x.id } : x));
      return;
    }
    let k = 2;
    while (list.some((x) => x.name === `${m.name} (${k})`)) k++;
    list.push({ ...m, name: `${m.name} (${k})` });
  });
  return list;
}

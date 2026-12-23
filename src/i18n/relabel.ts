// План сохранён на одном языке, открыт на другом (23.12.2026): названия, которые дала сама программа («Диван», «Вариант 1», «Группа 2»),
// — на язык интерфейса. Введённое вручную не трогаем: переводится только текст, который целиком совпал с текстом программы.
import { DICT, type Lang } from './runtime';

/** Названия с номером или размером, которые программа составляет сама. */
const TEMPLATES = [
  'Вариант {0}',
  'Отделка {0}',
  'Группа {0}',
  'Добор {0}',
  'Кухня {0}',
  'Зона {0}',
  'Верхний модуль {0}',
  'Посудомойка встраиваемая {0}',
  'Вытяжка {0} {1}',
  '{0} (копия)',
  '{0} — копия',
  '{0} — свой',
];
/** Названия прежних версий: в коде их уже нет, в старых планах — есть. */
const LEGACY: Record<string, [string, string]> = {
  'Шкаф под варочную': ['Шафа під варильну', 'Hob unit'],
  'Угловой «слепой угол»': ['Кутова «сліпий кут»', 'Blind corner'],
  Умывальник: ['Умивальник', 'Washbasin'],
  'Кухня (г-образная)': ['Кухня (Г-подібна)', 'Kitchen (L-shaped)'],
  'Кухня (п-образная)': ['Кухня (П-подібна)', 'Kitchen (U-shaped)'],
  'Кухня (прямая)': ['Кухня (пряма)', 'Kitchen (straight)'],
};
/** Комнаты: «Ванна» — это комната, а не предмет. */
const ROOMS: Record<string, [string, string]> = {
  'Ванна кімната': ['Ванна кімната', 'Bathroom'],
  Санвузол: ['Санвузол', 'Bathroom'],
  Ванна: ['Ванна', 'Bathroom'],
  Ванная: ['Ванна', 'Bathroom'],
  Санузел: ['Санвузол', 'Bathroom'],
  Гардеробна: ['Гардеробна', 'Closet'],
  Гардеробная: ['Гардеробна', 'Closet'],
  Комора: ['Комора', 'Storage room'],
  Кладовая: ['Комора', 'Storage room'],
  Балкон: ['Балкон', 'Balcony'],
  Лоджія: ['Лоджія', 'Loggia'],
  Лоджия: ['Лоджія', 'Loggia'],
  Веранда: ['Веранда', 'Veranda'],
  Шахта: ['Шахта', 'Shaft'],
  Комната: ['Кімната', 'Room'],
};
const FIELDS = new Set(['name', 'label', 'unit', 'role']);
const LISTS = new Set(['keyLabels']);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ALL = { ...LEGACY, ...DICT };
const at = (key: string, l: Lang, dict = ALL): string => (l === 'ru' ? key : (dict[key]?.[l === 'uk' ? 0 : 1] ?? key));

export interface RelabelHints {
  /** Название этого предмета на нужном языке, если известно (каталог по типу). */
  typeName?: (o: Record<string, unknown>) => string | undefined;
  /** Названия на нужном языке, которые вернее при совпадении переводов (типы комнат, буквы приборов кухни). */
  prefer?: string[];
  /** Как назывались эти же вещи на нужном языке до прошлой смены: возврат — без потерь. */
  before?: Record<string, string>;
}

export function relabeler(from: Lang, to: Lang, prefer: string[] = [], dict = ALL) {
  const back = new Map<string, string[]>();
  const better = new Set(prefer);
  for (const key of Object.keys(dict)) {
    const s = at(key, from, dict);
    const list = back.get(s);
    if (!list) back.set(s, [key]);
    else list.push(key);
  }
  const tpl = TEMPLATES.filter((k) => DICT[k]).map((k) => ({
    k,
    re: new RegExp(
      `^${at(k, from)
        .split(/\{\d\}/)
        .map(esc)
        .join('(.+?)')}$`,
    ),
    order: [...at(k, from).matchAll(/\{(\d)\}/g)].map((m) => Number(m[1])),
  }));
  const text = (s: string, hint?: string): string => {
    const keys = back.get(s.trim());
    if (keys) return at(keys.find((k) => at(k, to, dict) === hint) ?? keys.find((k) => better.has(at(k, to, dict))) ?? keys[0], to, dict);
    // «Вариант 2» — раньше, чем слово «Вариант» с числом
    const own = tpl.find(({ re }) => /^\d/.test(re.exec(s)?.[1] ?? ''));
    if (own) return at(own.k, to).replace('{0}', own.re.exec(s)![1]);
    // «Верхний шкаф 600», «Обеденный стол 1200×800»
    const size = /^(.+?)( \d[\d×x.,]*)$/.exec(s);
    if (size && back.has(size[1])) return text(size[1], hint) + size[2];
    for (const { k, re, order } of tpl) {
      const m = re.exec(s);
      if (!m) continue;
      const args: string[] = [];
      order.forEach((n, i) => (args[n] = text(m[i + 1])));
      // «{0} (копия)» у своего названия — тоже: меняется только пометка
      return at(k, to).replace(/\{(\d)\}/g, (_, i: string) => args[Number(i)] ?? '');
    }
    return s;
  };
  return text;
}

/** Что во что превратилось: новое название → прежнее (первое, если их несколько). */
export function changedNames(before: unknown, after: unknown, out: Record<string, string> = {}): Record<string, string> {
  if (before === after) return out;
  if (typeof before === 'string' && typeof after === 'string') out[after] ??= before;
  else if (before && after && typeof before === 'object' && typeof after === 'object')
    for (const k in after) changedNames((before as Record<string, unknown>)[k], (after as Record<string, unknown>)[k], out);
  return out;
}

/** Все названия внутри данных проекта. Объект без изменений возвращается тот же. */
export function relabel<T>(data: T, from: Lang, to: Lang, hints: RelabelHints = {}): T {
  if (from === to) return data;
  const byDict = relabeler(from, to, hints.prefer);
  const byRoom = relabeler(from, to, [], ROOMS);
  const text = (s: string, o: Record<string, unknown>, hint?: string): string => {
    if (hints.before && Object.prototype.hasOwnProperty.call(hints.before, s)) return hints.before[s];
    if ('anchor' in o) {
      const r = byRoom(s);
      if (r !== s) return r;
    }
    return byDict(s, hint);
  };
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) {
      const next = x.map(walk);
      return next.some((y, i) => y !== x[i]) ? next : x;
    }
    if (typeof x !== 'object' || x === null) return x;
    const o = x as Record<string, unknown>;
    let out: Record<string, unknown> | null = null;
    for (const k in o) {
      const v = o[k];
      let n: unknown = v;
      if (typeof v === 'string') n = FIELDS.has(k) ? text(v, o, k === 'name' ? hints.typeName?.(o) : undefined) : v;
      else if (LISTS.has(k) && v && typeof v === 'object')
        n = Array.isArray(v) ? v.map((s) => (typeof s === 'string' ? text(s, o) : s)) : Object.fromEntries(Object.entries(v).map(([i, s]) => [i, typeof s === 'string' ? text(s, o) : s]));
      else if (typeof v === 'object') n = walk(v);
      if (n !== v) (out ??= { ...o })[k] = n;
    }
    return out ?? x;
  };
  return walk(data) as T;
}

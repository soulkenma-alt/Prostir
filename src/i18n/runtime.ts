// Язык интерфейса (23.12.2026). Код — на русском; при сборке строки оборачиваются в t() / f() / rx() (scripts/i18n.mjs),
// переводы — в dict/*.json: «русский текст»: [украинский, английский]. Нет перевода — остаётся русский.
import { REGEX } from './regex';

export type Lang = 'ru' | 'uk' | 'en';
export const LANGS: Lang[] = ['ru', 'uk', 'en'];
/** Названия языков — на каждом из них (не через словарь: «Английский» там — стиль интерьера). */
export const LANG_NAMES: Record<Lang, Record<Lang, string>> = {
  ru: { ru: 'Русский', uk: 'Украинский', en: 'Английский' },
  uk: { ru: 'Російська', uk: 'Українська', en: 'Англійська' },
  en: { ru: 'Russian', uk: 'Ukrainian', en: 'English' },
};
const KEY = 'planner.lang';

function stored(): Lang {
  try {
    const x = localStorage.getItem(KEY);
    if (x === 'uk' || x === 'en') return x;
  } catch {
    // хранилище недоступно — русский
  }
  return 'ru';
}
export const lang: Lang = stored();
/** Запомнить язык; действует после перезагрузки страницы. */
export function storeLang(l: Lang): boolean {
  try {
    localStorage.setItem(KEY, l);
    return true;
  } catch {
    return false;
  }
}

export type Dict = Record<string, [string, string]>;
export const DICT: Dict = Object.assign({}, ...Object.values(import.meta.glob<Dict>('./dict/*.json', { eager: true, import: 'default' })));

/** Для дат и чисел; десятичный знак в полях и подписях. */
export const locale = lang === 'en' ? 'en-GB' : lang === 'uk' ? 'uk-UA' : 'ru-RU';
export const dec = lang === 'en' ? '.' : ',';
/** «n % 10 === 1» склонений: по-английски единственное число — только 1. */
export const one = (n: number): boolean => (lang === 'en' ? n === 1 : n % 10 === 1);

const UNIT = /([\d}]) (мм|см|м²|м|кг|шт\.|кВт|Вт|А|мм²|mm²|mm|cm|m²|m|kg|pcs|kW|W|A|°|%|₴)(?![\p{L}\d])/gu;
const missing = new Set<string>();

export function translate(s: string, l: Lang): string {
  if (l === 'ru') return s;
  const key = s
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/\u00ad/g, '')
    .trim();
  const hit = DICT[key]?.[l === 'uk' ? 0 : 1];
  if (hit === undefined) {
    // только знаки: «{0}» → “{0}”
    if (!/[А-Яа-яЁёІіЇїЄєҐґ]/.test(key)) return l === 'en' ? s.replace(/«/g, '“').replace(/»/g, '”') : s;
    if (import.meta.env?.DEV && !missing.has(key)) {
      missing.add(key);
      (globalThis as { __i18nMissing?: Set<string> }).__i18nMissing = missing;
    }
    return s;
  }
  // пробелы по краям — как в исходном тексте; неразрывный перед единицами — если он там был
  const a = /^[\s\u00a0]*/.exec(s)![0];
  const b = a.length === s.length ? '' : /[\s\u00a0]*$/.exec(s)![0];
  return a + (s.includes('\u00a0') ? hit.replace(UNIT, '$1\u00a0$2') : hit) + b;
}
const memo = new Map<string, string>();
export function t(s: string): string {
  if (lang === 'ru') return s;
  let r = memo.get(s);
  if (r === undefined) memo.set(s, (r = translate(s, lang)));
  return r;
}
/** Текст с подстановками: «Стена {0} мм». */
export function f(s: string, ...args: unknown[]): string {
  return t(s).replace(/\{(\d+)\}/g, (m, i: string) => (Number(i) < args.length ? String(args[Number(i)]) : m));
}
let source: Map<string, string> | null = null;
/** Русский текст, из которого сделан перевод, — чтобы поиск находил и русские слова; на русском — пусто. */
export function sourceText(s: string | undefined): string {
  if (lang === 'ru' || !s) return '';
  if (!source) {
    source = new Map();
    for (const [k, v] of Object.entries(DICT)) {
      const x = v[lang === 'uk' ? 0 : 1];
      source.set(x, source.has(x) ? `${source.get(x)} ${k}` : k);
    }
  }
  return source.get(s.trim()) ?? '';
}
/** Разбор собственных текстов программы: образец — на языке этих текстов. */
export function rx(p: string, flags: string): RegExp {
  return new RegExp((lang !== 'ru' && REGEX[p]?.[lang === 'uk' ? 0 : 1]) || p, flags);
}

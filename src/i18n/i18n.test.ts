// Перевод интерфейса (23.12.2026): переведено всё, подстановки на месте, чужих букв нет, разбор своих текстов работает на всех языках.
// @ts-expect-error — типов node в проекте нет
import { readdirSync, readFileSync, statSync } from 'node:fs';
// @ts-expect-error — типов node в проекте нет
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — сценарий сборки, без типов
import { keyOf, textsOf, wrapTexts } from '../../scripts/i18n.mjs';
import { DICT, translate, type Lang } from './runtime';
import { REGEX } from './regex';
import { changedNames, relabel } from './relabel';

const files: string[] = [];
const walk = (d: string) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) f !== 'i18n' && walk(p);
    else if (/\.tsx?$/.test(f) && !/\.test\.|\.d\.ts$/.test(f) && f !== 'softHyphen.ts') files.push(p);
  }
};
walk('src');
type Found = { kind: string; text: string };
const found = (await Promise.all(files.map(async (f) => ((await textsOf(readFileSync(f, 'utf8'), f)) as Found[]).map((x) => ({ ...x, f }))))).flat();
const texts = [...new Set(found.filter((x) => x.kind !== 'regex').map((x) => keyOf(x.text) as string))];

describe('переводы', () => {
  it('у каждого текста есть украинский и английский', () => {
    expect(texts.length).toBeGreaterThan(8000);
    expect(texts.filter((t) => !DICT[t]?.[0] || !DICT[t]?.[1])).toEqual([]);
    const used = new Set(texts);
    expect(
      Object.keys(DICT)
        .filter((k) => !used.has(k))
        .slice(0, 20),
      'лишнее в словаре',
    ).toEqual([]);
  });

  it('подстановки те же', () => {
    const holes = (s: string) => [...new Set(s.match(/\{\d+\}/g) ?? [])].sort().join();
    expect(texts.filter((t) => holes(t) !== holes(DICT[t][0]) || holes(t) !== holes(DICT[t][1]))).toEqual([]);
  });

  it('в английском нет кириллицы, в украинском — русских букв', () => {
    expect(texts.filter((t) => /[А-Яа-яЁёІіЇїЄєҐґ]/.test(DICT[t][1])).map((t) => DICT[t][1])).toEqual([]);
    expect(texts.filter((t) => /[ыэъёЫЭЪЁ]/.test(DICT[t][0])).map((t) => DICT[t][0])).toEqual([]);
  });
});

describe('разбор своих текстов', () => {
  // образцы, в которых уже есть слова всех трёх языков
  const COMMON = /[xх×*]|^ё$|кухн|віталь|спальн|дитяч|кабінет|туалет|ванн\||передпок|коридор|гардероб|балкон/;
  it('у каждого образца есть вид на других языках', () => {
    expect(found.filter((x) => x.kind === 'regex' && !COMMON.test(x.text) && !REGEX[x.text]).map((x) => `${x.f}: ${x.text}`)).toEqual([]);
  });
  it('что находится по-русски, находится и в переводе', () => {
    const bad: string[] = [];
    // образцы с \d проверяются на подставленных числах
    const num = (s: string) => s.replace(/\{\d\}/g, '7');
    for (const p of Object.keys(REGEX)) {
      const flags = found.find((x) => x.text === p) ? 'i' : '';
      for (const t of texts)
        if (new RegExp(p).test(num(t)))
          (['uk', 'en'] as Lang[]).forEach((l, i) => {
            // «ванн», «кух», «стол» — слова внутри фраз: у названий и типов комнат, проверены отдельно
            if (/^(ванн|кух\|kitchen|table\|стол|глубине|СВЧ\|микро|короче\|мельче|\^Прям|\^ящика|\^Короб |\^отмена\$|\^\(\.\*\?\).*)$/.test(p) || p.startsWith('^(.*?)')) return;
            if (t === 'Компромиссные') return; // заголовок группы, не пояснение
            if (!new RegExp(REGEX[p][i], flags).test(num(translate(t, l)))) bad.push(`${p} [${l}]: ${translate(t, l)}`);
          });
    }
    expect(bad).toEqual([]);
  });
});

describe('план с другого языка', () => {
  it('названия программы переводятся, свои — нет', () => {
    const v = { name: 'Вариант 2', furniture: { a: { type: 'x', name: 'Диван' }, b: { type: 'x', name: 'Бабушкин сундук' } }, rooms: [{ name: 'Спальня' }] };
    const en = relabel(v, 'ru', 'en');
    expect(en.name).toBe('Variant 2');
    expect(en.furniture.a.name).toBe('Sofa');
    expect(en.furniture.b.name).toBe('Бабушкин сундук');
    expect(en.rooms[0].name).toBe('Bedroom');
    expect(relabel(en, 'en', 'ru')).toEqual(v);
    expect(relabel(en, 'en', 'uk', { prefer: ['Диван'] }).furniture.a.name).toBe('Диван');
  });
  it('старые названия с размером, комнаты и возврат без потерь', () => {
    const v = {
      labels: [
        { name: 'Санвузол', anchor: { x: 0, y: 0 } },
        { name: 'Ванна', anchor: { x: 0, y: 0 } },
      ],
      f: [{ name: 'Верхний шкаф 600' }, { name: 'Добор верхний 30' }, { name: 'Ванна' }],
    };
    const en = relabel(v, 'ru', 'en');
    expect(en.labels[0].name).toBe('Bathroom');
    expect(en.f.map((x) => x.name)).toEqual(['Wall unit 600', 'Wall unit filler 30', 'Bath']);
    const back = relabel(en, 'en', 'ru', { before: changedNames(v, en) });
    expect(back.labels[0].name).toBe('Санвузол');
    expect(back.f).toEqual(v.f);
  });
  it('буквы приборов при совпадении переводов — по подсказке', () => {
    expect(relabel({ role: 'D' }, 'en', 'ru', { prefer: ['П'] }).role).toBe('П');
  });
});

describe('сборка', () => {
  it('строки, шаблоны, ключи и числа', () => {
    expect(wrapTexts('const a = `Стена ${x + `, ${n} м`} мм`; const o = {Стол: "Да"};')).toBe('const a = __f("Стена {0} мм",(x + __f(", {0} м",(n)))); const o = {[__t("Стол")]: __t("Да")};');
    expect(wrapTexts('const a = `«${x}»`')).toBe('const a = __f("«{0}»",(x))');
    expect(translate('«{0}»', 'en')).toBe('“{0}”');
    expect(wrapTexts("s.replace('.', ','); n % 10 === 1; /^Да/i.test(s)")).toContain('__rx("^Да","i")');
  });
});

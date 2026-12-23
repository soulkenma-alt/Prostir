// Перевод интерфейса (23.12.2026): русские строки кода при сборке оборачиваются в t() / f() из src/i18n/runtime.ts,
// сам код и тесты остаются на русском. Тот же разбор — для проверки, что переведено всё (src/i18n/i18n.test.ts).
import { parseAst, transformWithEsbuild } from 'vite';

/** Кавычки «» без русских слов рядом: «{0}» — по-английски “{0}”. */
const QUOTES = /[«»]/;
const CYR = /[А-Яа-яЁёІіЇїЄєҐґ]/;

/** Все места кода с кириллицей: строки, шаблоны, регулярные выражения. code — уже без типов и JSX. */
export function findTexts(code, extra = false) {
  const out = [];
  const walk = (n, parent, key) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      for (const x of n) walk(x, parent, key);
      return;
    }
    if (typeof n.type !== 'string') return;
    // числа: десятичный знак, даты и суммы, «один» в склонениях
    if (extra && n.type === 'CallExpression' && n.callee.property?.name === 'replace' && n.arguments.length === 2 && n.arguments[0].value === '.' && n.arguments[1].value === ',')
      out.push({ kind: 'code', text: '__dec', node: n.arguments[1] });
    if (extra && n.type === 'BinaryExpression' && n.operator === '===' && n.right.value === 1 && n.left.type === 'BinaryExpression' && n.left.operator === '%' && n.left.right.value === 10)
      out.push({ kind: 'code', text: `__one(${code.slice(n.left.left.start, n.left.left.end)})`, node: n });
    if (n.type === 'Literal') {
      if (extra && n.value === 'ru-RU') out.push({ kind: 'code', text: '__locale', node: n });
      if (n.regex) {
        if (CYR.test(n.regex.pattern)) out.push({ kind: 'regex', text: n.regex.pattern, flags: n.regex.flags, node: n });
      } else if (typeof n.value === 'string' && (CYR.test(n.value) || (extra && key !== 'key' && QUOTES.test(n.value)))) {
        const isKey = key === 'key' && !parent.computed;
        out.push({ kind: isKey ? 'key' : 'text', text: n.value, node: n });
      }
      return;
    }
    if (n.type === 'Identifier' && key === 'key' && !parent.computed && CYR.test(n.name) && !parent.shorthand) out.push({ kind: 'key', text: n.name, node: n });
    if (n.type === 'TemplateLiteral' && parent.type !== 'TaggedTemplateExpression' && n.quasis.some((q) => CYR.test(q.value.cooked) || (extra && QUOTES.test(q.value.cooked))))
      out.push({ kind: 'template', text: n.quasis.map((q, i) => (i ? `{${i - 1}}` : '') + q.value.cooked).join(''), node: n });
    for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') walk(n[k], n, k);
  };
  walk(parseAst(code), {}, '');
  return out;
}

/** Ключ словаря: без неразрывных пробелов, мягких переносов и пробелов по краям (их возвращает runtime). */
export const keyOf = (s) =>
  s
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/\u00ad/g, '')
    .trim();

/** Исходник .ts / .tsx → тексты (для словаря и проверки). */
export async function textsOf(source, file) {
  const js = await transformWithEsbuild(source, file, { jsx: 'automatic', charset: 'utf8', sourcemap: false });
  return findTexts(js.code);
}

export function wrapTexts(code) {
  const found = findTexts(code, true);
  if (!found.length) return null;
  const edits = [];
  for (const { kind, text, flags, node } of found) {
    const q = JSON.stringify(text);
    if (kind === 'code') edits.push([node.start, node.end, text]);
    else if (kind === 'text') edits.push([node.start, node.end, `__t(${q})`]);
    else if (kind === 'key') edits.push([node.start, node.end, `[__t(${q})]`]);
    else if (kind === 'regex') edits.push([node.start, node.end, `__rx(${q},${JSON.stringify(flags)})`]);
    else {
      const ex = node.expressions;
      if (!ex.length) edits.push([node.start, node.end, `__t(${q})`]);
      else {
        // меняем только куски между выражениями: сами выражения правятся отдельно
        edits.push([node.start, node.quasis[0].end + 2, `__f(${q},(`]);
        for (let i = 1; i < ex.length; i++) edits.push([node.quasis[i].start - 1, node.quasis[i].end + 2, '),(']);
        edits.push([node.quasis[ex.length].start - 1, node.end, '))']);
      }
    }
  }
  edits.sort((a, b) => a[0] - b[0]);
  let out = '';
  let at = 0;
  for (const [s, e, txt] of edits) {
    out += code.slice(at, s) + txt;
    at = e;
  }
  return out + code.slice(at);
}

export function i18nPlugin() {
  return {
    name: 'planner-i18n',
    enforce: 'post',
    // в тестах код — как написан
    apply: () => !process.env.VITEST,
    transform(code, id) {
      const file = id.split('?')[0].replace(/\\/g, '/');
      if (
        !/\/src\/.*\.tsx?$/.test(file) ||
        file.includes('/src/i18n/') ||
        file.endsWith('/softHyphen.ts') ||
        !(CYR.test(code) || QUOTES.test(code) || /'ru-RU'|"ru-RU"|\(['"]\.['"], ['"],['"]\)/.test(code))
      )
        return null;
      const next = wrapTexts(code);
      return next ? { code: `import { t as __t, f as __f, rx as __rx, dec as __dec, one as __one, locale as __locale } from '/src/i18n/runtime.ts';${next}`, map: null } : null;
    },
  };
}

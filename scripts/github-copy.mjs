// Собирает рядом с проектом папку для GitHub — только то, что можно публиковать.
// Запуск: node scripts/github-copy.mjs [папка]  (по умолчанию ../Планировка-github).
// Папка git (.git) в ней сохраняется, всё остальное заменяется свежей копией.
// Рядом — «<папка>-части»: та же копия частями не больше 100 файлов (сайт GitHub принимает за раз не больше 100).
// В папке проекта не больше 100 файлов (без подпапок) — иначе скрипт останавливается.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const target = resolve(process.argv[2] ?? join(root, '..', 'Планировка-github'));

// Что идёт на GitHub.
const PUBLIC = [
  '.gitignore',
  'README.md',
  'index.html',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  'playwright.config.ts',
  'public',
  'scripts',
  'src',
  'e2e',
  'docs/ФУНКЦИОНАЛ.md',
];

// Внутри публичных папок — не публикуем (тест скорости читает личный план из _export/).
const SKIP = ['src/perf'];

if (target === root) throw new Error('Папка для GitHub не может совпадать с проектом');
mkdirSync(target, { recursive: true });
for (const name of readdirSync(target)) if (name !== '.git') rmSync(join(target, name), { recursive: true, force: true });

const skipped = SKIP.map((p) => resolve(root, p));
for (const p of PUBLIC) {
  const from = join(root, p);
  if (!existsSync(from)) continue;
  cpSync(from, join(target, p), { recursive: true, filter: (src) => !skipped.some((s) => src === s || src.startsWith(s + '\\') || src.startsWith(s + '/')) });
}
// Готовый сайт: GitHub Pages → Deploy from a branch → main, папка /docs.
const built = join(root, 'dist', 'index.html');
if (!existsSync(built)) throw new Error('Нет dist/index.html — сначала npm run build');
mkdirSync(join(target, 'docs'), { recursive: true });
cpSync(built, join(target, 'docs', 'index.html'));
writeFileSync(join(target, 'docs', '.nojekyll'), '');

// Все файлы копии (без .git) по папкам.
const LIMIT = 100;
const byDir = new Map();
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.git') continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else {
      const d = relative(target, dir);
      if (!byDir.has(d)) byDir.set(d, []);
      byDir.get(d).push(relative(target, p));
    }
  }
};
walk(target);
const over = [...byDir].filter(([, fs]) => fs.length > LIMIT);
if (over.length) throw new Error('Больше ' + LIMIT + ' файлов в папке: ' + over.map(([d, fs]) => (d || '.') + ' — ' + fs.length).join(', ') + '. Разложите её по подпапкам.');

// Части: папки целиком, по порядку, пока помещается.
const dirs = [...byDir.keys()].sort((a, b) => a.localeCompare(b));
const parts = [[]];
for (const d of dirs) {
  const fs = byDir.get(d);
  if (parts.at(-1).length + fs.length > LIMIT) parts.push([]);
  parts.at(-1).push(...fs);
}
const partsDir = target + '-части';
rmSync(partsDir, { recursive: true, force: true });
parts.forEach((fs, i) => {
  const base = join(partsDir, 'Часть ' + (i + 1));
  for (const f of fs) {
    mkdirSync(join(base, dirname(f)), { recursive: true });
    cpSync(join(target, f), join(base, f));
  }
});
const total = parts.reduce((n, p) => n + p.length, 0);
writeFileSync(
  join(partsDir, 'КАК ЗАГРУЗИТЬ.txt'),
  [
    'Загрузка на GitHub через сайт (за раз — не больше ' + LIMIT + ' файлов).',
    '',
    '1. Создайте пустой репозиторий на github.com, в нём — ссылка «uploading an existing file».',
    '2. Для каждой части по порядку: Add file → Upload files, откройте папку «Часть N»,',
    '   выделите ВСЁ, что внутри неё (Ctrl+A), и перетащите в окно загрузки → Commit changes.',
    '   Подпапки сохраняются, части дополняют друг друга.',
    '3. Сайт: Settings → Pages → Deploy from a branch → main, папка /docs → Save.',
    '',
    'Частей: ' + parts.length + ', файлов: ' + total + '.',
    ...parts.map((p, i) => 'Часть ' + (i + 1) + ' — файлов: ' + p.length),
    '',
    'Проще без частей — GitHub Desktop: File → Add local repository → папка ' + target + ',',
    '«create a repository» → Publish repository (ограничения в 100 файлов там нет).',
  ].join('\r\n'),
);
const fullest = [...byDir].sort((a, b) => b[1].length - a[1].length)[0];
console.log('Готово: ' + target + ' (' + total + ' файлов; больше всего в папке ' + (fullest[0] || '.') + ' — ' + fullest[1].length + ')');
console.log('Части по ' + LIMIT + ' для загрузки через сайт: ' + partsDir + ' (' + parts.length + ' шт.)');

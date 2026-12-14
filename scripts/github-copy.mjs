// Собирает рядом с проектом папку для GitHub — только то, что можно публиковать.
// Запуск: node scripts/github-copy.mjs [папка]  (по умолчанию ../Планировка-github).
// Папка git (.git) в ней сохраняется, всё остальное заменяется свежей копией.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const target = resolve(process.argv[2] ?? join(root, '..', 'Планировка-github'));

// Что идёт на GitHub.
const PUBLIC = [
  '.github',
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
console.log(`Готово: ${target}`);

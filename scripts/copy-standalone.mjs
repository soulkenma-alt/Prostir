// Копирует собранный однофайловый редактор в корень проекта под понятным именем.
import { copyFileSync } from 'node:fs';

copyFileSync('dist/index.html', 'Планировка.html');
console.log('Готово: Планировка.html — открывайте двойным кликом в Chrome.');

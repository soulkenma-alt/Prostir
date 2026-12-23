import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
// @ts-expect-error — обычный .mjs без типов
import { i18nPlugin } from './scripts/i18n.mjs';

export default defineConfig({
  // Сборка в один HTML-файл: открывается двойным кликом, без сервера.
  plugins: [react(), i18nPlugin(), viteSingleFile()],
  server: { host: true },
  build: { chunkSizeWarningLimit: 2000 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});

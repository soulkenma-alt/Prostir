// Визуальные тесты (20.12.2026): эталонные снимки главных экранов на трёх ширинах; после правок — сравнение по пикселям.
// Запуск: npm run visual. Изменение задумано — обновить эталоны: npm run visual:update (папка e2e/visual.spec.ts-snapshots).
// 3D не снимаем: рисунок WebGL от запуска к запуску отличается на отдельные пиксели.
import { expect, test, type Page } from '@playwright/test';

const SIZES = [
  { name: 'компьютер', viewport: { width: 1366, height: 768 }, mobile: false },
  { name: 'планшет', viewport: { width: 768, height: 1024 }, mobile: true },
  { name: 'телефон', viewport: { width: 390, height: 844 }, mobile: true },
];

/** Время автосохранения и прочее, что меняется само, — закрыто прямоугольником. */
const masks = (page: Page) => [page.locator('.saved'), page.locator('.mode-save')];

async function snap(page: Page, name: string) {
  await page.waitForTimeout(400);
  await expect(page).toHaveScreenshot(`${name}.png`, { mask: masks(page), maxDiffPixelRatio: 0.002 });
}

/** Учебный проект с первого экрана — у всех запусков одинаковые данные. */
async function openSample(page: Page) {
  await page.goto('/');
  await page.waitForSelector('.app');
  await page.getByRole('button', { name: /Открыть пример/ }).click();
  const later = page.getByRole('button', { name: 'Не сейчас' });
  if (await later.isVisible().catch(() => false)) await later.click();
  // надпись «сохранено» появляется после автосохранения и сдвигает соседние кнопки — снимаем, когда она уже есть
  await page.waitForFunction(() => [...document.querySelectorAll('.saved, .mode-save')].some((e) => (e.textContent ?? '').includes('сохранено')), null, { timeout: 10_000 });
}

for (const d of SIZES) {
  test.describe(`${d.name} ${d.viewport.width}×${d.viewport.height}`, () => {
    test.use({ viewport: d.viewport, hasTouch: d.mobile, isMobile: d.mobile, locale: 'ru-RU', timezoneId: 'Europe/Kyiv' });
    const w = d.viewport.width;

    test('первый экран', async ({ page }) => {
      await page.goto('/');
      await page.waitForSelector('.start-btn');
      await snap(page, `start-${w}`);
    });

    test('план примера', async ({ page }) => {
      await openSample(page);
      await snap(page, `plan-${w}`);
    });

    test('каталог мебели', async ({ page }) => {
      await openSample(page);
      await page.getByRole('button', { name: 'Мебель', exact: true }).first().click();
      await snap(page, `catalog-${w}`);
    });

    test('свойства комнаты', async ({ page }) => {
      await openSample(page);
      await page.evaluate(async () => {
        const E = await import('/src/store/editor.ts');
        const F = await import('/src/model/factory.ts');
        const D = await import('/src/geometry/derived.ts');
        const v = F.getActiveVariant(E.useEditor.getState().project);
        E.setSelection({ kind: 'room', point: D.getDerived(v).rooms[0].labelPoint });
      });
      await snap(page, `room-${w}`);
    });

    test('отделка', async ({ page }) => {
      await openSample(page);
      await page.locator('[data-tour="ws-finish"]').first().click();
      await snap(page, `finish-${w}`);
    });

    test('смета', async ({ page }) => {
      await openSample(page);
      await page.getByRole('button', { name: /Смета/ }).first().click();
      await page.waitForSelector('.dialog');
      await snap(page, `estimate-${w}`);
    });
  });
}

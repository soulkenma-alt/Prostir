// Смена языка (23.12.2026): интерфейс и названия программы переводятся, план остаётся; кириллицы в английском нет.
import { expect, test } from '@playwright/test';

test('язык: русский → английский → украинский → русский', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Открыть пример/ }).click();
  const later = page.getByRole('button', { name: 'Не сейчас' });
  if (await later.isVisible().catch(() => false)) await later.click();
  await page.waitForFunction(() => document.body.innerText.includes('сохранено'), null, { timeout: 15_000 });

  const change = async (settings: RegExp, to: string, design: string, resume: RegExp) => {
    await page.getByRole('button', { name: settings }).first().click();
    await page.getByRole('button', { name: /^(Язык|Мова|Language)$/ }).click();
    await page
      .getByRole('radio', { name: to, exact: true })
      .click()
      .catch(() => undefined);
    // после перезагрузки: ждём текст нового языка
    await expect(page.getByText(design, { exact: true }).first()).toBeVisible({ timeout: 20_000 });
    const c = page.getByRole('button', { name: resume });
    await c.waitFor({ timeout: 3_000 }).catch(() => undefined);
    if (await c.isVisible()) await c.click();
  };
  await change(/^Настройки/, 'Английский', 'Design', /Continue/);
  await expect(page.getByText('1. Kitchen').first()).toBeVisible();
  expect(await page.locator('.app').innerText()).not.toMatch(/[А-Яа-яЁёІіЇїЄє]/);
  await change(/^Settings/, 'Ukrainian', 'Проєктування', /Продовжити/);
  await expect(page.getByText('1. Кухня').first()).toBeVisible();
  expect(await page.locator('.app').innerText()).not.toMatch(/[ыэъёЫЭЪЁ]/);
  await change(/^Налаштування/, 'Російська', 'Проектирование', /Продолжить/);
  await expect(page.getByText('2. Коридор').first()).toBeVisible();
});

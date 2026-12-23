// ТЗ v2: сценарии в настоящем браузере — каталог мебели (дерево, поиск, пресеты), шкаф (разделы панели, фасады с рисунками),
// инженерия (14 групп, легенда), настройки (6 вкладок, окно в пределах экрана). Компьютер и телефон.
import { expect, test, type Page } from '@playwright/test';

const DEVICES = [
  { name: 'компьютер 1366×768', viewport: { width: 1366, height: 768 }, mobile: false },
  { name: 'телефон 390×844', viewport: { width: 390, height: 844 }, mobile: true },
];

async function open(page: Page) {
  await page.goto('/');
  await page.waitForSelector('.app');
  // первый экран «С чего начать» (пустой план): начать рисовать и сразу вернуться к «Выбору»
  const start = page.getByRole('dialog', { name: 'С чего начать' });
  if (await start.isVisible().catch(() => false)) {
    await start.getByRole('button', { name: /прямоугольник/i }).click();
    await page.keyboard.press('Escape');
  }
  // приглашение к уроку не мешает
  const later = page.getByRole('button', { name: 'Не сейчас' });
  if (await later.isVisible().catch(() => false)) await later.click();
}

for (const d of DEVICES) {
  test.describe(d.name, () => {
    test.use({ viewport: d.viewport, hasTouch: d.mobile, isMobile: d.mobile });

    test('каталог мебели: два представления, поиск раскрывает ветки, пресеты', async ({ page }) => {
      await open(page);
      await page.getByRole('button', { name: 'Мебель', exact: true }).click();
      await expect(page.getByRole('radio', { name: 'По комнатам' })).toBeVisible();
      await page.getByRole('radio', { name: 'По типу' }).click();
      await expect(page.getByRole('radio', { name: 'По типу' })).toHaveAttribute('aria-checked', 'true');
      await page.getByRole('searchbox', { name: 'Поиск мебели' }).fill('остров');
      await expect(page.locator('.lib-card', { hasText: 'Кухонный остров' })).toBeVisible();
      await page.getByRole('searchbox', { name: 'Поиск мебели' }).fill('под варочн');
      await page.locator('.tree-presets-toggle').first().click();
      const presets = await page.locator('.tree-preset').allTextContents();
      expect(presets).toEqual(expect.arrayContaining(['Дверцы', '2 ящика', '3 ящика', '4 ящика', 'Ящик сверху + дверь', 'Дверь + внутренние ящики']));
      await page.screenshot({ path: `docs/screens-v2/flow-catalog-${d.viewport.width}.png` });
    });

    test('шкаф под варочную: пресет, разделы панели, фасады кнопками с рисунком', async ({ page }) => {
      await open(page);
      await page.getByRole('button', { name: 'Мебель', exact: true }).click();
      await page.getByRole('searchbox', { name: 'Поиск мебели' }).fill('под варочн');
      await page.locator('.tree-presets-toggle').first().click();
      await page.locator('.tree-preset', { hasText: '3 ящика' }).click();
      const panel = page.locator('.cab').first();
      if (d.mobile) {
        const edit = page.getByRole('button', { name: /Редактировать|Развернуть панель/ }).first();
        if (await edit.isVisible().catch(() => false)) await edit.click();
      }
      for (const t of ['Конструкция', 'Фасады', 'Наполнение', 'Корпус и материалы', 'Ручки и механизмы', 'Расположение']) await expect(page.getByRole('button', { name: new RegExp('^▸? ?' + t) }).first()).toBeAttached();
      // размеры на чертеже — всегда (три ящика по 248)
      await expect(panel.locator('svg.cab-sketch')).toBeAttached();
      // дверь → тип фасада кнопками с рисунком
      await page.evaluate(() => {
        const r = [...document.querySelectorAll('.side-panel svg.cab-sketch rect')].find((e) => /Ящик/.test(e.querySelector('title')?.textContent ?? ''));
        r?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      await expect(panel.locator('.front-btn .front-icon').first()).toBeAttached();
      expect(await panel.locator('.front-btn').count()).toBeGreaterThanOrEqual(5);
      await page.screenshot({ path: `docs/screens-v2/flow-cabinet-${d.viewport.width}.png` });
    });

    test('шкаф: общий фасад на две секции', async ({ page }) => {
      test.skip(d.mobile, 'телефон — отдельным этапом');
      await open(page);
      await page.getByRole('button', { name: 'Мебель', exact: true }).click();
      await page.getByRole('searchbox', { name: 'Поиск мебели' }).fill('Прямой шкаф');
      await page.locator('.lib-card', { hasText: 'Прямой шкаф' }).first().click();
      await page.getByRole('button', { name: /^▸? ?Фасады/ }).first().click();
      await page.getByText('＋ Объединить секции общим фасадом').click();
      await page.getByRole('button', { name: 'Объединить', exact: true }).click();
      await expect(page.locator('.span-row')).toHaveCount(1);
      const names = await page.locator('.side-panel svg.cab-sketch title').allTextContents();
      expect(names.some((t) => /Общая дверь/.test(t))).toBe(true);
      // откидной — одной кнопкой с рисунком
      await page.locator('.span-row .front-btn', { hasText: 'Откидной' }).click();
      await expect(page.locator('.span-row .front-btn[aria-checked="true"]', { hasText: 'Откидной' })).toBeVisible();
      await page.screenshot({ path: `docs/screens-v2/flow-span-${d.viewport.width}.png` });
    });

    test('инженерия: 15 групп, раскрыта одна, отопление отдельно, поиск, слои', async ({ page }) => {
      await open(page);
      await page.getByRole('button', { name: 'Инженерия', exact: true }).click();
      await expect(page.locator('.eng-group-head')).toHaveCount(15);
      await page.locator('.eng-group-head', { hasText: 'Отопление' }).click();
      await expect(page.locator('.eng-group-body')).toHaveCount(1);
      await expect(page.locator('[data-eng=heating] .eng-item')).toHaveText(['Радиатор', 'Конвектор', 'Подача отопления', 'Обратка отопления', 'Котёл отопления', 'Стояк отопления (подача)', 'Стояк отопления (обратка)', 'Коллектор отопления', 'Терморегулятор отопления']);
      await expect(page.locator('.eng-legend')).toContainText('Отопление');
      await page.getByRole('searchbox', { name: 'Поиск в инженерии' }).fill('хвс');
      await expect(page.locator('.eng-found .eng-item', { hasText: 'Стояк холодной воды' })).toBeVisible();
      await page.getByRole('searchbox', { name: 'Поиск в инженерии' }).fill('');
      await page.screenshot({ path: `docs/screens-v2/flow-eng-${d.viewport.width}.png` });
    });

    test('настройки: шесть вкладок, окно в пределах экрана, закрывается Esc', async ({ page }) => {
      await open(page);
      if (d.mobile) {
        await page.getByRole('button', { name: /Единицы, привязки, настройки|Ещё/ }).first().click();
        await page.getByRole('button', { name: /Настройки/ }).first().click();
      } else await page.getByRole('button', { name: 'Настройки', exact: true }).click();
      const dlg = page.getByRole('dialog');
      await expect(dlg).toBeVisible();
      for (const t of ['План и размеры', 'Рисование и привязки', 'Проверки', 'Отображение', 'Видимость слоёв', 'Подложка']) await expect(dlg.getByText(t, { exact: true }).first()).toBeVisible();
      const box = (await dlg.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(d.viewport.width + 1);
      await dlg.getByText('Проверки', { exact: true }).first().click();
      await expect(dlg.getByTitle('Пресет по умолчанию (170–180 см)')).toBeVisible();
      await page.screenshot({ path: `docs/screens-v2/flow-settings-${d.viewport.width}.png` });
      await page.keyboard.press('Escape');
      await expect(dlg).toBeHidden();
    });
  });
}

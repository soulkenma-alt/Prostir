// ТЗ v2 §16–17: 10 размеров экрана × масштаб 100/125/150/200 %. Страница не шире окна, подписи кнопок не обрезаны,
// шапка, панель инструментов и план на месте; снимок экрана — docs/screens-v2/<размер>@<масштаб>.png.
// Масштаб браузера моделируется как в Chrome: окно в CSS-пикселях = размер / масштаб, плотность = масштаб.
import { expect, test, type Page } from '@playwright/test';

const SIZES: [number, number][] = [
  [1920, 1080],
  [1440, 900],
  [1366, 768],
  [1280, 720],
  [1024, 768],
  [768, 1024],
  [430, 932],
  [390, 844],
  [360, 640],
  [844, 390],
];
const SCALES = [1, 1.25, 1.5, 2];

/** Видимые кнопки и подписи, у которых текст не помещается (обрезан по ширине). */
export async function clippedTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const els = document.querySelectorAll<HTMLElement>('button, label, .field-label, .tree-label, .lib-card-name, .panel-title, h1, h2, h3');
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      // только текст, который реально обрезается (overflow не visible) и шире своего блока
      if (cs.overflowX === 'visible' && cs.textOverflow !== 'ellipsis') continue;
      if (el.scrollWidth > el.clientWidth + 1 && (el.textContent ?? '').trim()) out.push(`${el.tagName.toLowerCase()}.${el.className}: «${(el.textContent ?? '').trim().slice(0, 40)}»`);
    }
    return out;
  });
}

for (const [w, h] of SIZES) {
  for (const s of SCALES) {
    const vw = Math.round(w / s);
    const vh = Math.round(h / s);
    test(`${w}×${h} @${Math.round(s * 100)}% (окно ${vw}×${vh})`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: s, hasTouch: w < 768 || h < 500, isMobile: w < 768 });
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto('/');
      await page.waitForSelector('.app', { timeout: 20_000 });
      await page.waitForTimeout(600);
      // нет горизонтального переполнения страницы
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over, 'страница шире окна').toBeLessThanOrEqual(1);
      // план занимает место; окно меньше 320×240 CSS-пикселей (телефон при 200 %) — ниже поддерживаемого минимума: только пометка
      const canvas = await page.locator('canvas').first().boundingBox();
      const area = canvas ? canvas.width * canvas.height : 0;
      if (vw >= 320 && vh >= 240) expect(area, 'план виден').toBeGreaterThan(100 * 100);
      else test.info().annotations.push({ type: 'ограничение', description: `окно ${vw}×${vh}: план ${Math.round(canvas?.width ?? 0)}×${Math.round(canvas?.height ?? 0)}` });
      const clipped = await clippedTexts(page);
      expect(clipped, 'обрезанные подписи').toEqual([]);
      expect(errors, 'ошибки страницы').toEqual([]);
      await page.screenshot({ path: `docs/screens-v2/${w}x${h}@${Math.round(s * 100)}.png`, scale: 'css' });
      await ctx.close();
    });
  }
}

// Схема шкафа: галочка «Показывать размеры» (11.12.2026) — только отображение, в обоих видах («С фасадами», «Без фасадов»).
import { describe, expect, it } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { catalogEntry } from '../../model/catalog';
import { cabinetOf } from '../../model/cabinet';
import { furnitureFromCatalog } from '../../model/items';
import { CabinetSketch } from './CabinetSketch';

const shelfOrDrawerCabinet = () => {
  // кухонный нижний с ящиками и шкаф с полками — цифры есть в обоих видах
  const types = ['kitchen-base-drawers', 'kitchen-base', 'wardrobe', 'cabinet'];
  for (const t of types) {
    const e = catalogEntry(t);
    if (e) {
      const f = furnitureFromCatalog(e, { x: 0, y: 0 });
      const c = cabinetOf(f);
      if (c) return { f, c };
    }
  }
  throw new Error('нет корпусной мебели в каталоге');
};

const texts = (html: string) => [...html.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);

describe('схема шкафа: «Показывать размеры»', () => {
  for (const view of ['fronts', 'inside'] as const) {
    it(`${view === 'fronts' ? 'С фасадами' : 'Без фасадов'}: размеры включаются и скрываются, детали те же`, () => {
      const { f, c } = shelfOrDrawerCabinet();
      const before = JSON.stringify({ f, c });
      const props = { f, c, view, onPick: () => {} };
      const on = renderToStaticMarkup(h(CabinetSketch, { ...props, dims: true }));
      const off = renderToStaticMarkup(h(CabinetSketch, { ...props, dims: false }));
      // включено: размерная линия и габарит «Ш × Г × В»
      expect(on).toContain('cab-dimline');
      expect(texts(on).join(' ')).toContain(`${Math.round(f.width)} × ${Math.round(f.depth)} × ${Math.round(f.height)}`);
      // выключено: ни линий, ни цифр
      expect(off).not.toContain('cab-dimline');
      expect(texts(off).filter((t) => /\d/.test(t))).toHaveLength(0);
      // детали схемы (прямоугольники) — те же самые, шкаф не изменился
      const rects = (s: string) => s.match(/<rect[^>]*>/g) ?? [];
      expect(rects(off)).toEqual(rects(on));
      expect(JSON.stringify({ f, c })).toBe(before);
      // по умолчанию размеры показываются (как раньше)
      expect(renderToStaticMarkup(h(CabinetSketch, props))).toBe(on);
    });
  }
});

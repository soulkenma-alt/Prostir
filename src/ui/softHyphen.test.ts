import { expect, it } from 'vitest';
import { hyphenateWord } from './softHyphen';
it('переносы по слогам', () => {
  const show = (w: string) => hyphenateWord(w).replace(/­/g, '-');
  expect(show('Полотенцесушитель')).toBe('Поло-тен-це-су-ши-тель');
  expect(show('Кухня')).toBe('Кухня');
  expect(hyphenateWord('Отдельностоящая').replace(/­/g, '')).toBe('Отдельностоящая');
});

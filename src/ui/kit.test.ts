// ТЗ v2 §16: общие элементы интерфейса (ui/kit.tsx) — роли и подписи для читалок; в исходниках нет кнопок-«✕» текстом.
import { describe, expect, it } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IconButton, RadioOptionGroup, SegmentedControl, WarningIndicator } from './kit';

const sources = import.meta.glob('./**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('общие элементы интерфейса', () => {
  it('IconButton: SVG-значок, подпись и подсказка из label', () => {
    const html = renderToStaticMarkup(h(IconButton, { icon: 'close', label: 'Убрать', onClick: () => {} }));
    expect(html).toContain('aria-label="Убрать"');
    expect(html).toContain('title="Убрать"');
    expect(html).toContain('<svg');
    expect(html).not.toContain('aria-pressed');
    expect(renderToStaticMarkup(h(IconButton, { icon: 'pin', label: 'Закрепить', onClick: () => {}, active: true }))).toContain('aria-pressed="true"');
  });

  it('SegmentedControl: radiogroup с названием, выбранный — aria-checked и active', () => {
    const html = renderToStaticMarkup(
      h(SegmentedControl<number>, {
        label: 'Створок окна',
        value: 2,
        options: [1, 2, 3].map((n) => ({ value: n, label: String(n) })),
        onChange: () => {},
      }),
    );
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-label="Створок окна"');
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-checked="true" class="active"/);
    expect(html).toContain('segmented wrap');
  });

  it('RadioOptionGroup: карточки с рисунком и подписью', () => {
    const html = renderToStaticMarkup(h(RadioOptionGroup<string>, { label: 'Вид', value: 'a', options: [{ value: 'a', label: 'Дверь', icon: h('svg') }], onChange: () => {} }));
    expect(html).toContain('front-choice');
    expect(html).toContain('<span>Дверь</span>');
  });

  it('WarningIndicator: число критичных и замечаний в подписи', () => {
    const html = renderToStaticMarkup(h(WarningIndicator, { critical: 2, notes: 3, onClick: () => {} }));
    expect(html).toContain('Проверки: критичных 2, замечаний 3');
    expect(html).toContain('warn-btn');
    expect(html).toContain('has');
  });

  it('в кнопках нет «✕» текстом: значок close, у кнопки-значка есть aria-label', () => {
    const bad: string[] = [];
    for (const [f, src] of Object.entries(sources)) {
      const lines = src.split('\n');
      lines.forEach((l, i) => {
        if (l.trim() === '✕' || /<button[^>]*>✕<\/button>/.test(l)) bad.push(`${f}:${i + 1}`);
        // значок — единственное содержимое кнопки (без текстовой подписи рядом)
        if (l.trim().startsWith('<Icon name="close"') && l.trim().endsWith('/>') && lines[i + 1]?.trim() === '</button>') {
          // открывающий тег кнопки выше — с подписью для читалок
          let j = i;
          while (j > 0 && !lines[j].includes('<button')) j--;
          const tag = lines.slice(j, i + 1).join(' ');
          if (tag.includes('<button') && !tag.includes('aria-label')) bad.push(`${f}:${i + 1} (без aria-label)`);
        }
      });
    }
    expect(bad).toEqual([]);
  });
});

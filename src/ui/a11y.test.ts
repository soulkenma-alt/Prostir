// ТЗ60 п. 70 — доступность: у кнопок-переключателей есть состояние для экранных читалок (aria-pressed / -checked / -selected / -expanded),
// у окон — роль, модальность и название. Проверка по исходникам: однострочные <button … 'active' …> и <div className="dialog …">.
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob('./**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

function badLines(test: (l: string) => boolean): string[] {
  const bad: string[] = [];
  for (const [f, src] of Object.entries(sources)) src.split('\n').forEach((l, i) => test(l) && bad.push(`${f}:${i + 1}`));
  return bad;
}

describe('доступность интерфейса (п. 70)', () => {
  it('исходники найдены', () => expect(Object.keys(sources).length).toBeGreaterThan(50));

  it('переключатели с подсветкой «active» сообщают своё состояние', () => {
    expect(badLines((l) => l.includes('<button') && l.includes("'active'") && !/aria-(pressed|checked|selected|expanded)/.test(l))).toEqual([]);
  });

  it('окна — role="dialog", aria-modal и название', () => {
    expect(badLines((l) => /<div className="dialog[ "]/.test(l) && !(l.includes('role="dialog"') && l.includes('aria-modal') && l.includes('aria-label')))).toEqual([]);
  });
});

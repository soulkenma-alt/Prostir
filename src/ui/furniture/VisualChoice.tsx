// Выбор карточками с рисунком (ТЗ «Регрессии» §16.1): одна или несколько; недоступная — с причиной прямо в карточке
// (не только во всплывающей подсказке).
import type { ReactNode } from 'react';

export interface ChoiceOption<T> {
  value: T;
  title: string;
  description?: string;
  disabled?: boolean;
  disabledReason?: string;
  preview: ReactNode;
}

export function VisualChoice<T extends string | number | boolean>({
  label,
  options,
  selected,
  multiple = false,
  min = 0,
  onChange,
}: {
  label: string;
  options: ChoiceOption<T>[];
  selected: T[];
  multiple?: boolean;
  /** Мультивыбор: сколько должно остаться отмеченными (последнюю отметку не снять). */
  min?: number;
  /** Одиночный — новое значение; мультивыбор — весь список отмеченных. */
  onChange: (value: T, all: T[]) => void;
}) {
  const pick = (v: T) => {
    if (!multiple) return onChange(v, [v]);
    const on = selected.includes(v);
    if (on && selected.length <= min) return;
    const all = on ? selected.filter((x) => x !== v) : [...selected, v];
    onChange(
      v,
      options.map((o) => o.value).filter((x) => all.includes(x)),
    );
  };
  return (
    <div className="visual-choice-grid" role={multiple ? 'group' : 'radiogroup'} aria-label={label}>
      {options.map((o) => {
        const on = selected.includes(o.value);
        return (
          <button
            type="button"
            key={String(o.value)}
            className={`visual-choice ${on ? 'active' : ''}`}
            disabled={o.disabled}
            role={multiple ? undefined : 'radio'}
            aria-checked={multiple ? undefined : on}
            aria-pressed={multiple ? on : undefined}
            title={o.disabled ? o.disabledReason : o.description}
            onClick={() => pick(o.value)}
          >
            {multiple && (
              <span className="vc-mark" aria-hidden>
                {on ? '☑' : '☐'}
              </span>
            )}
            <span className="choice-preview">{o.preview}</span>
            <span className="vc-title">{o.title}</span>
            {o.disabled && o.disabledReason ? <small className="vc-why">{o.disabledReason}</small> : o.description ? <small>{o.description}</small> : null}
          </button>
        );
      })}
    </div>
  );
}

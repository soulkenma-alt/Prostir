// Общие элементы интерфейса (ТЗ v2 §16: IconButton, SegmentedControl, RadioOptionGroup, AccordionSection, NumericField,
// DimensionField, WarningIndicator…). Одна точка входа: новые панели берут элементы отсюда, а не собирают свои из <button>.
// Поля и аккордеон уже были в fields.tsx — здесь они под общими именами, чтобы не было второй реализации.
import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import { LengthField, NumberField, Section } from './fields';

export { Section as AccordionSection, NumberField as NumericField, LengthField as DimensionField };

/**
 * Кнопка-значок: SVG (currentColor) + подпись для читалок и подсказка. label обязателен — значок без текста иначе немой.
 * tone: danger — удаление; quiet — без рамки (в строках списков).
 */
export function IconButton({
  icon,
  label,
  onClick,
  size = 16,
  disabled,
  active,
  tone,
  className = '',
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  size?: 16 | 18 | 20 | 24;
  disabled?: boolean;
  /** Переключатель: нажат / нет (aria-pressed). */
  active?: boolean;
  tone?: 'danger' | 'quiet';
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`icon-btn ui-icon-button${active ? ' active' : ''}${tone ? ` ${tone}` : ''}${className ? ` ${className}` : ''}`}
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}

export interface Option<T> {
  value: T;
  label: ReactNode;
  /** Подсказка (и подпись для читалок, если label — не текст). */
  title?: string;
  icon?: ReactNode;
  disabled?: boolean;
}

/**
 * Выбор одного из нескольких коротких вариантов: строка кнопок (role radiogroup, aria-checked).
 * wrap — переносить по словам при нехватке ширины (по умолчанию да: подписи не обрезаются).
 */
export function SegmentedControl<T extends string | number | boolean | null>({
  value,
  options,
  onChange,
  label,
  wrap = true,
  className = '',
}: {
  value: T | undefined;
  options: Option<T>[];
  onChange: (v: T) => void;
  /** Название группы для читалок. */
  label: string;
  wrap?: boolean;
  className?: string;
}) {
  return (
    <div className={`segmented${wrap ? ' wrap' : ''}${className ? ` ${className}` : ''}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'active' : ''}
          disabled={o.disabled}
          title={o.title}
          onClick={() => o.value !== value && onChange(o.value)}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Выбор с рисунками (вид фасада, открывание): карточки-кнопки с SVG и подписью под ним. */
export function RadioOptionGroup<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T | undefined;
  options: (Option<T> & { icon: ReactNode })[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="front-choice" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={`front-btn${o.value === value ? ' active' : ''}`}
          disabled={o.disabled}
          title={o.title}
          onClick={() => onChange(o.value)}
        >
          {o.icon}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Значок проверок ⚠ с числами: красный — есть критичные, мягкий — только замечания (отдельный счётчик). */
export function WarningIndicator({ critical, notes, onClick, open }: { critical: number; notes: number; onClick: () => void; open?: boolean }) {
  return (
    <button
      type="button"
      className={`tb-btn warn-btn warn-toggle ${critical ? 'has' : notes ? 'soft' : ''}`}
      onClick={onClick}
      title="Проверки: проходы, зоны открывания"
      aria-label={`Проверки: критичных ${critical}, замечаний ${notes}`}
      aria-expanded={open}
    >
      <Icon name="warning" size={18} /> {critical || ''}
      {notes > 0 && (
        <span className="info-count" title="Мягкие замечания (узковато)">
          {notes}
        </span>
      )}
    </button>
  );
}

/** Шапка панели: название, тип / состояние и кнопки справа. */
export function PanelHeader({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="panel-header">
      <div className="panel-header-text">
        <div className="panel-title">{title}</div>
        {sub && <div className="muted small">{sub}</div>}
      </div>
      {actions && <div className="panel-header-actions">{actions}</div>}
    </div>
  );
}

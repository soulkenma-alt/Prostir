// Типовые ширины одной строкой равных кнопок (как «Стандартная ширина модуля» у кухни, 21.12.2026); своё число — в поле рядом.
import type { CSSProperties } from 'react';

/** Больше пяти — в два ровных ряда. */
const colsFor = (n: number) => (n <= 5 ? n : Math.ceil(n / 2));

export function WidthPicks({ value, widths, onPick, label = 'Типовая ширина' }: { value: number; widths: number[]; onPick: (w: number) => void; label?: string }) {
  if (!widths.length) return null;
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="width-buttons" role="group" aria-label={label} style={{ '--cols': colsFor(widths.length) } as CSSProperties}>
        {widths.map((w) => {
          const on = Math.round(value) === w;
          return (
            <button key={w} aria-pressed={on} className={on ? 'active' : ''} onClick={() => onPick(w)}>
              {w}
            </button>
          );
        })}
      </div>
    </div>
  );
}

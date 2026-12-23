import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { formatLength, parseLength, UNIT_LABEL } from '../model/units';
import type { LengthUnit } from '../model/types';

interface LengthFieldProps {
  label: string;
  value: number;
  unit: LengthUnit;
  min?: number;
  max?: number;
  /** Имя для чтения с экрана, если подписи нет (поле в таблице). */
  ariaLabel?: string;
  onCommit: (mm: number) => void;
}

/**
 * Объяснение, почему значение не принято (ТЗ UX-кухни §36: не откатывать молча). Показывается под полем до следующей правки.
 */
function FieldError({ text }: { text: string | null }) {
  return text ? (
    <span className="field-error" role="alert">
      {text}
    </span>
  ) : null;
}
/** Число из текста: запятая и точка, пробелы между разрядами; не число — null. */
export const parseNumber = (t: string): number | null => {
  const x = t.trim().replace(/\s/g, '').replace(',', '.');
  if (x === '') return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
};

/** Поле длины в текущих единицах; значение применяется по Enter или при уходе с поля. */
export function LengthField({ label, value, unit, min = 1, max, onCommit, ariaLabel }: LengthFieldProps) {
  const [text, setText] = useState(formatLength(value, unit));
  const [err, setErr] = useState<string | null>(null);
  const focused = useRef(false);
  const skip = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(formatLength(value, unit));
  }, [value, unit]);

  const commit = () => {
    focused.current = false;
    if (skip.current) {
      skip.current = false;
      setText(formatLength(value, unit));
      return;
    }
    const mm = parseLength(text, unit);
    const u = UNIT_LABEL[unit];
    if (mm === null) setErr(text.trim() ? `«${text.trim()}» — не число; осталось ${formatLength(value, unit)} ${u}` : null);
    else if (mm < min) setErr(`Не меньше ${formatLength(min, unit)} ${u}; осталось ${formatLength(value, unit)}`);
    else if (max !== undefined && mm > max) setErr(`Не больше ${formatLength(max, unit)} ${u}; осталось ${formatLength(value, unit)}`);
    else {
      setErr(null);
      if (Math.abs(mm - value) > 0.01) {
        onCommit(mm);
        return;
      }
    }
    setText(formatLength(value, unit));
  };

  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="input-with-unit">
        <input
          inputMode="decimal"
          aria-label={ariaLabel}
          value={text}
          aria-invalid={!!err}
          onChange={(e) => {
            setText(e.target.value);
            setErr(null);
          }}
          onFocus={() => (focused.current = true)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              skip.current = true;
              e.currentTarget.blur();
            }
          }}
        />
        <em>{UNIT_LABEL[unit]}</em>
      </span>
      <FieldError text={err} />
    </label>
  );
}

/** Поле числа без единиц длины (например, угол в градусах). */
export function NumberField({
  label,
  value,
  suffix,
  decimals = 1,
  min,
  max,
  onCommit,
}: {
  label: string;
  value: number;
  suffix: string;
  decimals?: number;
  min?: number;
  max?: number;
  onCommit: (v: number) => void;
}) {
  const fmt = (n: number) => Number(n.toFixed(decimals)).toString().replace('.', ',');
  const [text, setText] = useState(fmt(value));
  const [err, setErr] = useState<string | null>(null);
  const focused = useRef(false);
  const skip = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fmt(value));
  }, [value, decimals]);
  const commit = () => {
    focused.current = false;
    if (skip.current) {
      skip.current = false;
      setText(fmt(value));
      return;
    }
    const n = parseNumber(text);
    if (n === null) setErr(text.trim() ? `«${text.trim()}» — не число; осталось ${fmt(value)} ${suffix}` : null);
    else if (min !== undefined && n < min) setErr(`Не меньше ${fmt(min)} ${suffix}; осталось ${fmt(value)}`);
    else if (max !== undefined && n > max) setErr(`Не больше ${fmt(max)} ${suffix}; осталось ${fmt(value)}`);
    else {
      setErr(null);
      if (Math.abs(n - value) > 1e-6) {
        onCommit(n);
        return;
      }
    }
    setText(fmt(value));
  };
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="input-with-unit">
        <input
          inputMode="decimal"
          value={text}
          aria-invalid={!!err}
          onChange={(e) => {
            setText(e.target.value);
            setErr(null);
          }}
          onFocus={() => (focused.current = true)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              skip.current = true;
              e.currentTarget.blur();
            }
          }}
        />
        <em>{suffix}</em>
      </span>
      <FieldError text={err} />
    </label>
  );
}

export function TextField({ label, value, onCommit, optional, placeholder, suggest }: { label: string; value: string; onCommit: (v: string) => void; /** Можно оставить пустым (придёт ''). */ optional?: boolean; placeholder?: string; /** Подсказки к вводу. */ suggest?: string[] }) {
  const [text, setText] = useState(value);
  const focused = useRef(false);
  const listId = useId();
  useEffect(() => {
    if (!focused.current) setText(value);
  }, [value]);
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        value={text}
        placeholder={placeholder}
        list={suggest ? listId : undefined}
        onChange={(e) => setText(e.target.value)}
        onFocus={() => (focused.current = true)}
        onBlur={() => {
          focused.current = false;
          if ((optional || text.trim()) && text.trim() !== value) onCommit(text.trim());
          else setText(value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            setText(value);
            focused.current = false;
            e.currentTarget.blur();
          }
        }}
      />
      {suggest && (
        <datalist id={listId}>
          {suggest.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      )}
    </label>
  );
}

export function Check({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** Группа разделов панели свойств (ТЗ «Регрессии» §13–14): открыт один раздел, новый объект — все закрыты (`key` объекта у группы). */
const SectionCtx = createContext<{ open: string | null; toggle: (id: string) => void } | null>(null);

/**
 * Разделы объекта: основные параметры — над группой (не скрываются), дополнительные — `Section` внутри, по умолчанию закрыты.
 * Состояние в группе: правка параметра и обновления проекта раздел не закрывают; раскрыли другой — прежний закрылся.
 */
export function SectionGroup({ children, initial = null }: { children: ReactNode; initial?: string | null }) {
  const [open, setOpen] = useState<string | null>(initial);
  const toggle = useCallback((id: string) => setOpen((p) => (p === id ? null : id)), []);
  const value = useMemo(() => ({ open, toggle }), [open, toggle]);
  return (
    <SectionCtx.Provider value={value}>
      <div className="cab-groups prop-groups">{children}</div>
    </SectionCtx.Provider>
  );
}

/**
 * Раздел свойств. В `SectionGroup` — управляемый: заголовок-кнопка с кратким итогом (`summary`), содержимое строится только раскрытым
 * (поля сохраняют значение при уходе фокуса — щелчок по заголовку сначала снимает фокус). Вне группы — как раньше (`details`).
 */
export function Section({
  title,
  summary,
  id,
  icon,
  children,
  defaultOpen = true,
}: {
  title: string;
  summary?: string;
  id?: string;
  /** Значок перед названием (строки техники в мастере кухни). */ icon?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const g = useContext(SectionCtx);
  const bodyId = useId();
  const ref = useRef<HTMLElement>(null);
  const key = id ?? title;
  const open = g ? g.open === key : false;
  const was = useRef(open);
  // раскрыли — заголовок к верху видимой части панели (как у групп шкафа)
  useEffect(() => {
    if (g && open && !was.current) requestAnimationFrame(() => ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
    was.current = open;
  }, [g, open]);
  if (g)
    return (
      <section ref={ref} className={`cab-group prop-section ${open ? 'open' : ''}`}>
        <button type="button" className="cab-group-head" aria-expanded={open} aria-controls={bodyId} onClick={() => g.toggle(key)}>
          <b>
            <span aria-hidden>{open ? '▾' : '▸'}</span> {icon}
            {title}
          </b>
          {summary && <span className="muted small">{summary}</span>}
        </button>
        {open && (
          <div id={bodyId} className="cab-group-body props">
            {children}
          </div>
        )}
      </section>
    );
  return (
    <details className="section" open={defaultOpen}>
      <summary>{title}</summary>
      <div className="section-body">{children}</div>
    </details>
  );
}

/** Число, которое может быть не задано: пустое поле — undefined (например, цена: нет цены ≠ 0). */
export function OptNumberField({
  label,
  value,
  suffix,
  decimals = 2,
  placeholder = 'не задано',
  onCommit,
}: {
  label: string;
  value: number | undefined;
  suffix: string;
  decimals?: number;
  placeholder?: string;
  onCommit: (v: number | undefined) => void;
}) {
  const fmt = (n: number | undefined) => (n === undefined ? '' : Number(n.toFixed(decimals)).toString().replace('.', ','));
  const [text, setText] = useState(fmt(value));
  const [err, setErr] = useState<string | null>(null);
  const focused = useRef(false);
  const skip = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fmt(value));
  }, [value, decimals]);
  const commit = () => {
    focused.current = false;
    if (skip.current) {
      skip.current = false;
      setText(fmt(value));
      return;
    }
    const t = text.trim();
    if (t === '') {
      setErr(null);
      if (value !== undefined) onCommit(undefined);
      return;
    }
    const n = parseNumber(t);
    if (n === null) setErr(`«${t}» — не число${value === undefined ? '' : `; осталось ${fmt(value)} ${suffix}`}`);
    else if (value === undefined || Math.abs(n - value) > 1e-6) {
      setErr(null);
      onCommit(n);
      return;
    }
    setText(fmt(value));
  };
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="input-with-unit">
        <input
          inputMode="decimal"
          value={text}
          placeholder={placeholder}
          aria-invalid={!!err}
          onChange={(e) => {
            setText(e.target.value);
            setErr(null);
          }}
          onFocus={() => (focused.current = true)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              skip.current = true;
              e.currentTarget.blur();
            }
          }}
        />
        <em>{suffix}</em>
      </span>
      <FieldError text={err} />
    </label>
  );
}

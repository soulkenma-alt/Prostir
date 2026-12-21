import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Icon } from './icons';
import { useEditor, type Dialog } from '../store/editor';
import { useDismiss } from './popup';
import { LayerCompareView } from './LayerCompareView';

export function DialogHost() {
  const dialog = useEditor((s) => s.dialog);
  const close = () => {
    if (dialog?.kind === 'choice' && dialog.keep) return;
    useEditor.setState({ dialog: null });
  };
  const closeNow = () => useEditor.setState({ dialog: null });
  // ввод числа, текста, список с галочками — кликом мимо окна не закрываются (введённое не теряется): Esc, «Отмена», ×
  const keep = !!dialog && dialog.kind !== 'confirm';
  useDismiss(!!dialog, close, { exclusive: false, keepOnOutside: true });
  if (!dialog) return null;
  return (
    <div className="dialog-backdrop" onPointerDown={(e) => !keep && e.target === e.currentTarget && close()}>
      <div className={`dialog ${dialog.kind === 'choice' && dialog.compare ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={dialog.title}>
        {!(dialog.kind === 'choice' && dialog.keep) && (
          <button aria-label="Закрыть" className="icon-btn dialog-x" onClick={close} title="Закрыть (Esc)">
            <Icon name="close" size={16} />
          </button>
        )}
        {dialog.kind === 'choice' && (
          <>
            <h3>{dialog.title}</h3>
            <p className="dialog-message">{dialog.message}</p>
            {dialog.compare && <LayerCompareView list={dialog.compare} />}
            {/* три и больше вариантов — столбиком во всю ширину: главный сверху, «Отмена» внизу (не «лесенкой») */}
            <div className={`dialog-actions ${dialog.options.length > 2 ? 'stack' : 'wrap'}`}>
              {(dialog.options.length > 2 ? stackOrder(dialog.options) : dialog.options).map((o) => (
                <button
                  key={o.label}
                  className={o.primary ? 'primary' : ''}
                  onClick={() => {
                    closeNow();
                    o.run();
                  }}
                >
                  {o.label}
                  {o.hint && dialog.options.length > 2 && <small className="dialog-hint">{o.hint}</small>}
                </button>
              ))}
            </div>
          </>
        )}
        {dialog.kind === 'number' && <NumberDialog d={dialog} close={close} />}
        {dialog.kind === 'text' && <TextDialog d={dialog} close={close} />}
        {dialog.kind === 'checklist' && <ChecklistDialog d={dialog} close={close} />}
        {dialog.kind === 'confirm' && (
          <>
            <h3>{dialog.title}</h3>
            <p>{dialog.message}</p>
            <div className="dialog-actions">
              <button onClick={close}>Отмена</button>
              <button
                className="primary"
                onClick={() => {
                  close();
                  dialog.onConfirm();
                }}
              >
                Да
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function TextDialog({ d, close }: { d: Extract<Dialog, { kind: 'text' }>; close: () => void }) {
  const [value, setValue] = useState(d.initial);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const submit = () => {
    close();
    d.onSubmit(value);
  };
  return (
    <>
      <h3>{d.title}</h3>
      {d.message && <p className="dialog-text">{d.message}</p>}
      <input
        ref={ref}
        className="dialog-input"
        aria-label={d.label ?? 'Название'}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
          if (e.key === 'Escape') close();
        }}
      />
      <div className="dialog-actions">
        <button onClick={close}>Отмена</button>
        <button className="primary" onClick={submit}>
          {d.confirmText ?? 'OK'}
        </button>
      </div>
    </>
  );
}

/**
 * Ввод числа: значение подставлено заранее, курсор можно поставить в любое место
 * и исправить одну цифру. На телефоне — крупная экранная клавиатура, она вставляет у курсора.
 */
function NumberDialog({ d, close }: { d: Extract<Dialog, { kind: 'number' }>; close: () => void }) {
  // у «комнаты прямоугольником» два поля: ширина и длина (Tab между ними)
  const parts = d.allowTimes ? (d.initial ?? '').split(/\s*[xх×*]\s*/) : [d.initial ?? ''];
  const [value, setValue] = useState(parts[0] ?? '');
  const [angle, setAngle] = useState(d.allowTimes ? (parts[1] ?? '') : '');
  const [field, setField] = useState<'value' | 'angle'>('value');
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const valueRef = useRef<HTMLInputElement>(null);
  const angleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = valueRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const submit = () => {
    if (!value.trim()) return;
    close();
    d.onSubmit(value.trim(), angle.trim() || undefined);
  };

  /** Правка у курсора: вставка, удаление символа слева, сдвиг курсора. */
  const press = (k: string) => {
    const el = (field === 'value' ? valueRef : angleRef).current;
    if (!el) return;
    const setCur = field === 'value' ? setValue : setAngle;
    const v = el.value;
    const s = el.selectionStart ?? v.length;
    const e = el.selectionEnd ?? s;
    let next = v;
    let caret = s;
    if (k === '◀') caret = Math.max(0, s - 1);
    else if (k === '▶') caret = Math.min(v.length, e + 1);
    else if (k === '⌫') {
      if (s !== e) next = v.slice(0, s) + v.slice(e);
      else if (s > 0) {
        next = v.slice(0, s - 1) + v.slice(s);
        caret = s - 1;
      }
    } else if (k === 'C') {
      next = '';
      caret = 0;
    } else {
      next = v.slice(0, s) + k + v.slice(e);
      caret = s + k.length;
    }
    setCur(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  };
  const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', ',', '0', '⌫', '◀', 'C', '▶'];

  const inputProps = (which: 'value' | 'angle') => ({
    inputMode: (touch ? 'none' : 'decimal') as 'none' | 'decimal',
    onFocus: () => setField(which),
    onKeyDown: (e: ReactKeyboardEvent) => {
      if (e.key === 'Enter') submit();
      if (e.key === 'Escape') close();
    },
  });

  return (
    <>
      <h3>{d.title}</h3>
      <input
        ref={valueRef}
        className={`dialog-input big ${field === 'value' ? 'focus' : ''}`}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={d.allowTimes ? 'ширина' : '0'}
        {...inputProps('value')}
      />
      {(d.withAngle || d.allowTimes) && (
        <label className="field">
          <span className="field-label">{d.allowTimes ? 'Длина' : 'Угол, ° (необязательно; 0 — вправо, 90 — вверх)'}</span>
          <input ref={angleRef} className={`dialog-input ${field === 'angle' ? 'focus' : ''}`} value={angle} onChange={(e) => setAngle(e.target.value)} {...inputProps('angle')} />
        </label>
      )}
      <div className="keypad">
        {keys.map((k) => (
          // pointerdown без фокуса — курсор в поле остаётся на месте
          <button key={k} onPointerDown={(e) => e.preventDefault()} onClick={() => press(k)} title={k === 'C' ? 'Очистить' : undefined}>
            {k}
          </button>
        ))}
        {d.allowTimes && (
          <button
            className="wide"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              const next = field === 'value' ? 'angle' : 'value';
              setField(next);
              const el = (next === 'value' ? valueRef : angleRef).current;
              requestAnimationFrame(() => {
                el?.focus();
                el?.setSelectionRange(el.value.length, el.value.length);
              });
            }}
          >
            {field === 'value' ? 'К длине →' : '← К ширине'}
          </button>
        )}
      </div>
      <div className="dialog-actions">
        <button onClick={close}>Отмена</button>
        <button className="primary" onClick={submit}>
          OK
        </button>
      </div>
    </>
  );
}

/** Вопрос со списком галочек (например, какие общие стены тоже менять). */
function ChecklistDialog({ d, close }: { d: Extract<Dialog, { kind: 'checklist' }>; close: () => void }) {
  const [checked, setChecked] = useState(() => new Set(d.items.filter((i) => i.checked).map((i) => i.id)));
  const toggle = (id: string) =>
    setChecked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const [name, setName] = useState(d.name?.initial ?? '');
  const empty = !!d.needOne && checked.size === 0;
  const problem = d.problem?.([...checked]) ?? null;
  const groups = [...new Set(d.items.map((i) => i.group ?? ''))];
  return (
    <>
      <h3>{d.title}</h3>
      {d.message && <p>{d.message}</p>}
      {d.name && (
        <label className="field">
          <span>{d.name.label}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
      )}
      {groups.map((g) => {
        const items = d.items.filter((i) => (i.group ?? '') === g);
        const free = items.filter((i) => !i.disabled);
        const setAll = (on: boolean) =>
          setChecked((cur) => {
            const next = new Set(cur);
            for (const i of free) if (on) next.add(i.id);
            else next.delete(i.id);
            return next;
          });
        return (
          <div key={g || 'all'} className="check-group">
            {d.groupButtons && g && (
              <div className="check-group-head">
                <strong>{g}</strong>
                <span className="check-group-buttons">
                  <button type="button" className="link-btn" disabled={free.every((i) => checked.has(i.id))} onClick={() => setAll(true)}>
                    Выбрать все
                  </button>
                  <button type="button" className="link-btn" disabled={free.every((i) => !checked.has(i.id))} onClick={() => setAll(false)}>
                    Снять все
                  </button>
                </span>
              </div>
            )}
            <div className="check-list">
              {items.map((i) => (
                <label key={i.id} className="check">
                  <input type="checkbox" checked={checked.has(i.id)} disabled={i.disabled} onChange={() => toggle(i.id)} />
                  <span>
                    {i.label}
                    {i.hint && <span className="muted small"> — {i.hint}</span>}
                  </span>
                </label>
              ))}
            </div>
          </div>
        );
      })}
      {problem && (
        <p className="warn-text small" role="alert">
          {problem}
        </p>
      )}
      <div className="dialog-actions">
        <button onClick={close}>Отмена</button>
        <button
          className="primary"
          disabled={empty || !!problem}
          onClick={() => {
            close();
            d.onConfirm([...checked], d.name ? name : undefined);
          }}
        >
          {d.confirmText ?? 'OK'}
        </button>
      </div>
    </>
  );
}

/** Порядок кнопок столбиком: главный, остальные, «Отмена» последней. */
function stackOrder<T extends { label: string; primary?: boolean }>(list: T[]): T[] {
  const cancel = (o: T) => /^отмена$/i.test(o.label.trim());
  return [...list.filter((o) => o.primary), ...list.filter((o) => !o.primary && !cancel(o)), ...list.filter((o) => !o.primary && cancel(o))];
}

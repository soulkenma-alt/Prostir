import { useEffect, useRef, type RefObject } from 'react';

/**
 * Всплывающие окна, меню и диалоги — одинаково на компьютере и телефоне:
 * закрываются кликом (касанием) вне окна, Esc (сначала верхнее) и кнопкой ×.
 * Меню и всплывающие панели взаимоисключающие: открылось одно — прежнее закрывается.
 * Диалоги поверх них ничего не закрывают (их открывают из панелей).
 */
type Entry = { id: number; close: () => void; exclusive: boolean };
const stack: Entry[] = [];
let nextId = 1;

export type DismissOptions = {
  /** Что считается «внутри»: само окно и кнопка, которая его открывает. */
  refs?: RefObject<HTMLElement | null>[];
  /** Кнопки-переключатели этого окна (CSS-селектор) — их клик не закрывает окно, они сами переключат. */
  trigger?: string;
  /** Не закрывать кликом вне окна (введённые данные не теряются) — только Esc и кнопки. */
  keepOnOutside?: boolean;
  /** false — диалог: не закрывает открытые меню и панели. */
  exclusive?: boolean;
};

export function useDismiss(open: boolean, close: () => void, opts: DismissOptions = {}): void {
  const closeRef = useRef(close);
  closeRef.current = close;
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const exclusive = opts.exclusive ?? true;
  useEffect(() => {
    if (!open) return;
    const id = nextId++;
    if (exclusive) for (const e of stack.filter((x) => x.exclusive)) e.close();
    const entry: Entry = { id, close: () => closeRef.current(), exclusive };
    stack.push(entry);
    const onDown = (e: PointerEvent) => {
      const o = optsRef.current;
      if (o.keepOnOutside) return;
      const t = e.target as HTMLElement | null;
      if (!t) return;
      if ((o.refs ?? []).some((r) => r.current?.contains(t))) return;
      if (o.trigger && t.closest?.(o.trigger)) return;
      // у диалогов вне окна — их подложка, она закрывает сама; клик внутри диалога не закрывает меню под ним
      if (t.closest?.('.dialog-backdrop, .menu-backdrop')) return;
      closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || stack[stack.length - 1]?.id !== id) return;
      e.stopPropagation();
      e.preventDefault();
      closeRef.current();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [open, exclusive]);
}

// Клавиатура в окнах (разбор «Отделки», этап 4): у любого модального окна (role="dialog" aria-modal) — фокус внутрь при открытии,
// Tab / Shift+Tab ходят только внутри окна, после закрытия фокус возвращается к кнопке, которая окно открыла. Esc закрывает окна
// сами (useDismiss / DialogHost). Одно наблюдение за документом на всё приложение — окна ничего не подключают.
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const topDialog = (): HTMLElement | null => {
  const all = [...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')];
  return all[all.length - 1] ?? null;
};

const focusables = (d: HTMLElement) => [...d.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);

export function installDialogFocus(): () => void {
  const opened = new Map<HTMLElement, HTMLElement | null>();
  const sync = () => {
    const now = new Set(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'));
    for (const d of now)
      if (!opened.has(d)) {
        const from = document.activeElement instanceof HTMLElement && !d.contains(document.activeElement) ? document.activeElement : null;
        opened.set(d, from);
        // фокус внутрь, если окно само его не поставило (поле ввода с autofocus)
        requestAnimationFrame(() => {
          if (!d.contains(document.activeElement)) (d.querySelector<HTMLElement>('[autofocus], input:not([type="radio"]), select, textarea') ?? focusables(d).find((el) => el.classList.contains('primary')) ?? focusables(d)[0])?.focus();
        });
      }
    for (const [d, from] of [...opened])
      if (!now.has(d) || !d.isConnected) {
        opened.delete(d);
        if (from?.isConnected && !topDialog()) from.focus();
      }
  };
  const obs = new MutationObserver(sync);
  obs.observe(document.body, { childList: true, subtree: true });
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const d = topDialog();
    if (!d) return;
    const list = focusables(d);
    if (!list.length) return;
    const first = list[0];
    const last = list[list.length - 1];
    const a = document.activeElement;
    if (!d.contains(a)) {
      e.preventDefault();
      first.focus();
    } else if (e.shiftKey && a === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && a === last) {
      e.preventDefault();
      first.focus();
    }
  };
  document.addEventListener('keydown', onKey, true);
  return () => {
    obs.disconnect();
    document.removeEventListener('keydown', onKey, true);
  };
}

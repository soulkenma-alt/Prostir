// Аккордеон: раскрыли раздел — прежний закрылся выше, и список уезжал вместе с заголовком, по которому щёлкнули (22.12.2026).
// Держим заголовок под курсором, а содержимое, ушедшее за нижний край, подтягиваем.

/** Насколько прокрутить список: was — где был верх раздела, head и foot — его верх и низ теперь, view — видимая часть списка. */
export function keepShift(was: number, head: number, foot: number, view: { top: number; bottom: number }): number {
  const back = head - was;
  const h = head - back;
  const f = foot - back;
  if (h < view.top) return back + h - view.top;
  // низ не виден — подтянуть, но заголовок остаётся на виду
  return back + (f > view.bottom ? Math.min(f - view.bottom, h - view.top) : 0);
}

/** После перерисовки: раздел — на прежнее место в своём списке с прокруткой. */
export function keepHead(group: HTMLElement, was: number): void {
  let box = group.parentElement;
  while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
  if (!box) return;
  const g = group.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  box.scrollTop += keepShift(was, g.top, g.bottom, { top: b.top, bottom: b.bottom });
}

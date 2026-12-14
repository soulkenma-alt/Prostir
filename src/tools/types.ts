import type { Point } from '../model/types';
import type { ToolId } from '../store/editor';

export interface ToolPointer {
  world: Point;
  screen: Point;
  pointerType: string;
  button: number;
  shift: boolean;
  ctrl: boolean;
  alt: boolean;
}

/** Инструмент — конечный автомат, получающий события указателя и клавиатуры. */
export interface Tool {
  id: ToolId;
  activate(): void;
  deactivate(): void;
  pointerDown(e: ToolPointer): void;
  /** Вызывается и при наведении (без нажатия). */
  pointerMove(e: ToolPointer): void;
  pointerUp(e: ToolPointer): void;
  /** Жест прерван (например, вторым пальцем для зума). */
  abortGesture(): void;
  doubleClick?(e: ToolPointer): void;
  /** Esc. true — что-то отменено/завершено; false — инструмент простаивал. */
  cancel(): boolean;
  keyDown?(e: KeyboardEvent): boolean;
  /** Точный ввод (длина, «Ш x Д», «длина<угол»). true — принято. */
  applyLength?(text: string): boolean;
  /** «Готово» — завершить текущее построение. */
  finish?(): void;
}

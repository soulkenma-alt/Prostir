import type { Point } from '../model/types';
import { panBy } from '../store/editor';
import { setOverlay, setStatus } from './helpers';
import type { Tool, ToolPointer } from './types';

export class PanTool implements Tool {
  id = 'pan' as const;
  private last: Point | null = null;

  activate(): void {
    setOverlay({});
    setStatus({ hint: 'Перетаскивайте, чтобы двигать план. Колесо — масштаб.', acceptsLength: false });
  }

  deactivate(): void {
    this.last = null;
  }

  pointerDown(e: ToolPointer): void {
    this.last = e.screen;
  }

  pointerMove(e: ToolPointer): void {
    if (!this.last) return;
    panBy(e.screen.x - this.last.x, e.screen.y - this.last.y);
    this.last = e.screen;
  }

  pointerUp(): void {
    this.last = null;
  }

  abortGesture(): void {
    this.last = null;
  }

  cancel(): boolean {
    return false;
  }
}

import { dist } from '../geometry/vec';
import { calibrateUnderlay } from '../model/underlay';
import { formatLength, parseLength, UNIT_LABEL } from '../model/units';
import type { Point } from '../model/types';
import { commitUnderlay, flash, setLayer, useEditor } from '../store/editor';
import { setOverlay, setStatus } from './helpers';
import type { Tool, ToolPointer } from './types';

/** Калибровка подложки: две точки на картинке + реальное расстояние между ними. */
export class CalibrateTool implements Tool {
  id = 'calibrate' as const;
  private points: Point[] = [];
  private cursor: Point | null = null;
  private pressed = false;
  /** Вызывается после успешной калибровки (переключение на «Выбор»). */
  onDone: () => void = () => {};

  activate(): void {
    this.points = [];
    this.update();
  }

  deactivate(): void {
    this.points = [];
    setOverlay({});
  }

  pointerDown(e: ToolPointer): void {
    if (e.button === 0) this.pressed = true;
  }

  pointerMove(e: ToolPointer): void {
    this.cursor = e.world;
    this.update();
  }

  pointerUp(e: ToolPointer): void {
    if (!this.pressed) return;
    this.pressed = false;
    if (!useEditor.getState().project.underlay) {
      flash('Сначала загрузите подложку');
      return;
    }
    if (this.points.length >= 2) this.points = [];
    this.points.push(e.world);
    this.update();
    if (this.points.length === 2) this.ask();
  }

  private ask(): void {
    const [p1, p2] = this.points;
    if (dist(p1, p2) < 1e-6) {
      this.points = [];
      return;
    }
    const unit = useEditor.getState().project.settings.unit;
    useEditor.setState({
      dialog: {
        kind: 'number',
        title: `Реальное расстояние между точками, ${UNIT_LABEL[unit]}`,
        initial: formatLength(dist(p1, p2), unit),
        onSubmit: (text) => {
          const mm = parseLength(text, unit);
          const u = useEditor.getState().project.underlay;
          if (!mm || mm <= 0 || !u) {
            flash('Неверное значение');
            return;
          }
          commitUnderlay('Калибровка подложки', calibrateUnderlay(u, p1, p2, mm));
          setLayer('underlay', { locked: true });
          flash('Подложка откалибрована и заблокирована');
          this.points = [];
          this.onDone();
        },
      },
    });
  }

  abortGesture(): void {
    this.pressed = false;
  }

  cancel(): boolean {
    if (this.points.length) {
      this.points = [];
      this.update();
      return true;
    }
    return false;
  }

  private update(): void {
    const pts = this.points;
    const line = pts.length === 1 && this.cursor ? [pts[0], this.cursor] : pts.length === 2 ? pts : null;
    setOverlay({
      markers: pts,
      guides: line ? [{ from: line[0], to: line[1] }] : undefined,
    });
    setStatus({
      hint:
        pts.length === 0
          ? 'Калибровка: кликните первую точку на подложке (например, конец известного размера).'
          : 'Кликните вторую точку, затем введите реальное расстояние.',
      acceptsLength: false,
    });
  }
}

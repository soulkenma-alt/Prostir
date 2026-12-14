// Строка шага построения над планом (разбор «Отделки», этап 3): участок пола / зона потолка — что делать сейчас,
// «Отменить точку», «Завершить», «Отменить». Те же действия, что Backspace / Enter / Esc, — для мыши и пальца.
import { currentTool, switchTool } from '../tools';
import { useEditor } from '../store/editor';

const key = (k: string) => currentTool().keyDown?.(new KeyboardEvent('keydown', { key: k }));

export function ToolStepStrip() {
  const step = useEditor((s) => s.toolStatus.step);
  const view = useEditor((s) => s.viewMode);
  const tool = useEditor((s) => s.tool);
  if (!step || view !== '2d' || tool === 'select') return null;
  return (
    <div className="brush-strip tool-step" role="status" aria-live="polite">
      <span className="kb-banner-num">{Math.min(step.points + 1, 3)}</span>
      <span className="brush-strip-text">{step.text}</span>
      <button className="small-btn" disabled={!step.points} onClick={() => key('Backspace')} title="Убрать последнюю точку (Backspace)">
        Отменить точку
      </button>
      <button className="small-btn primary" disabled={step.points < 3} onClick={() => key('Enter')} title="Замкнуть контур (Enter)">
        Завершить
      </button>
      <button
        className="small-btn"
        onClick={() => {
          if (!currentTool().cancel()) switchTool('select');
        }}
        title="Убрать построение; ещё раз — выйти из инструмента (Esc)"
      >
        Отменить
      </button>
    </div>
  );
}

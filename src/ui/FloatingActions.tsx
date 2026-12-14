import { useEditor } from '../store/editor';
import { currentTool } from '../tools';
import { applyLengthText } from './useHotkeys';

/** Поле точного ввода: крупные кнопки на телефоне, клик по полю в нижней строке. */
export function openLengthDialog(): void {
  const { toolStatus: status, tool } = useEditor.getState();
  useEditor.setState({
    lengthInput: null,
    dialog: {
      kind: 'number',
      title: status.lengthPrompt ?? 'Длина',
      initial: status.lengthInitial,
      withAngle: tool === 'wall',
      allowTimes: tool === 'rect',
      onSubmit: (value, second) => applyLengthText(tool === 'rect' ? (second ? `${value} x ${second}` : value) : second ? `${value}<${second}` : value),
    },
  });
}

/** Крупные кнопки поверх холста: ввод длины и «Готово» — в первую очередь для телефона. */
export function FloatingActions() {
  const status = useEditor((s) => s.toolStatus);
  if (!status.acceptsLength && !status.canFinish) return null;
  return (
    <div className="floating-actions">
      {status.acceptsLength && (
        <button className="fab" onClick={openLengthDialog}>
          123 <span>Ввести размер</span>
        </button>
      )}
      {status.canFinish && (
        <button className="fab primary" onClick={() => currentTool().finish?.()}>
          ✓ <span>Готово</span>
        </button>
      )}
    </div>
  );
}

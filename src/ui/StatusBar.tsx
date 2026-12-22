import { useEffect, useState } from 'react';
import { loadPrefs, savePrefs } from '../store/uiPrefs';
import { Icon } from './icons';
import { boxRoleName } from '../geometry/walls/boxes';
import { getDerived } from '../geometry/derived';
import { getActiveVariant } from '../model/factory';
import { formatArea, formatLength, UNIT_LABEL } from '../model/units';
import { screenToWorld, setSelection, useEditor } from '../store/editor';
import { currentTool, switchTool, TOOL_NAMES } from '../tools';
import { openLengthDialog } from './FloatingActions';
import { keyTips } from './keyTips';
import { askAutosave } from './useAutosave';
import { helpTitle, openHelp } from './HelpUI';
import { dismissBlockers, unlockBlockers } from '../commands/actions';

/** Короткая подсказка — первая фраза; полный текст — во всплывающей подсказке. */
export function shortHint(hint: string): string {
  const m = hint.match(/^(.+?[.!?:])(\s|$)/);
  return m ? m[1].replace(/[.:]$/, '') : hint;
}

/**
 * Нижняя строка: инструмент, короткая подсказка о следующем шаге, поле точного ввода (когда оно нужно)
 * и раздельные отмены — построение, инструмент, выделение. Отмена изменения — ↶ вверху (Ctrl+Z).
 */
export function StatusBar() {
  const status = useEditor((s) => s.toolStatus);
  const tool = useEditor((s) => s.tool);
  const selection = useEditor((s) => s.selection);
  const lengthInput = useEditor((s) => s.lengthInput);
  const cursor = useEditor((s) => s.cursor);
  const view = useEditor((s) => s.view);
  const project = useEditor((s) => s.project);
  const autosavedAt = useEditor((s) => s.autosavedAt);
  const autosaveBlocked = useEditor((s) => s.autosaveBlocked);
  const message = useEditor((s) => s.message);
  const viewMode = useEditor((s) => s.viewMode);
  const blockers = useEditor((s) => s.blockers);
  const freeMove = useEditor((s) => s.freeMove);
  // что ставим из каталога: название и размер нового предмета (видно, что выбрано, пока каталог закрыт)
  const tmpl = useEditor((s) => s.furnitureTemplate);
  const draft = useEditor((s) => s.furnitureDraft);
  const placing = (tool === 'furniture' || tool === 'kitchen') && tmpl ? { name: tmpl.name, d: draft } : null;
  // телефон / планшет: Alt нет — «Свободно» на один перенос мебели
  const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
  const furnitureMove = viewMode === '2d' && (tool === 'furniture' || (tool === 'select' && selection.kind === 'furniture'));
  const nBlock = blockers ? blockers.nodes.length + new Set([...blockers.lengths, ...blockers.relations]).size : 0;
  const [, tick] = useState(0);

  useEffect(() => {
    if (!message) return;
    const t = window.setTimeout(() => tick((x) => x + 1), 3600);
    return () => window.clearTimeout(t);
  }, [message]);

  const box = useEditor((s) => s.boxTemplate);
  const unit = project.settings.unit;
  const total = getDerived(getActiveVariant(project)).totalArea;
  const w = cursor ? screenToWorld(cursor, view) : null;
  const showMessage = message && Date.now() - message.at < 3500;
  // идёт построение: есть что отменить, не выходя из инструмента
  const building = status.acceptsLength || !!status.canFinish;
  // неочевидные приёмы: Alt, Shift, Ctrl, клавиши — для инструмента и выбранного
  const advanced = useEditor((s) => s.advanced);
  const tips = viewMode === '2d' && advanced ? keyTips(tool, selection, project.settings) : [];
  const title = [status.hint, ...tips.map(([k, t]) => `${k} — ${t}`)].join('\n');

  return (
    <footer className="statusbar">
      {viewMode === '2d' && (
        <button className="tool-chip" onClick={() => openHelp('tools', tool)} title={helpTitle(tool)}>
          {tool === 'box' ? boxRoleName(box) : TOOL_NAMES[tool]} <span className="help-q">?</span>
        </button>
      )}
      {placing && viewMode === '2d' && (
        <span className="placing-chip" title="Новый предмет — его настройки в панели справа. правая кнопка мыши / Esc — отменить">
          Ставим: <b>{placing.name}</b>
          {placing.d && (
            <span className="muted hide-sm">
              {' '}
              {Math.round(placing.d.width)}×{Math.round(placing.d.depth)}
            </span>
          )}
        </span>
      )}
      <span className="hint" title={title}>
        {showMessage ? (
          <b className="flash">{message.text}</b>
        ) : (
          <>
            {!(tool === 'select' && selection.kind !== 'none') && shortHint(status.hint)}
            {tips.map(([k, t]) => (
              <span key={k} className="keytip hide-sm">
                <kbd>{k}</kbd> {t}
              </span>
            ))}
          </>
        )}
      </span>
      {status.acceptsLength && (
        <button className="sb-input hide-sm" onClick={openLengthDialog} title="Наберите число на клавиатуре и Enter — или нажмите здесь">
          {status.lengthPrompt ?? 'Длина'}: <b>{lengthInput ?? status.lengthInitial ?? '—'}</b>
          <span className="caret" />
        </button>
      )}
      <span className="sb-actions">
        {nBlock > 0 && (
          <>
            <button className="primary" onClick={unlockBlockers} title="Снять закрепления, подсвеченные красным на плане (углы, длины, параллельность), — потом повторите правку">
              Открепить ({nBlock})
            </button>
            <button onClick={dismissBlockers} title="Убрать подсветку" aria-label="Убрать подсветку">
              <Icon name="close" size={16} />
            </button>
          </>
        )}
        {furnitureMove && <OnFurnitureToggle />}
        {touch && furnitureMove && (
          <button
            className={freeMove ? 'primary' : ''}
            aria-pressed={freeMove}
            onClick={() => useEditor.setState({ freeMove: !freeMove })}
            title="Следующий перенос — без привязки, разворота спинкой и выталкивания; проверки остаются (на компьютере — удерживайте Alt)"
          >
            {freeMove ? '✓ Свободно' : 'Свободно'}
          </button>
        )}
        {building && (
          <button onClick={() => currentTool().cancel()} title="Отменить текущее построение, инструмент остаётся (Esc)">
            ✕ Построение <kbd>Esc</kbd>
          </button>
        )}
        {tool !== 'select' && !building && (
          <button onClick={() => switchTool('select')} title="Выйти из инструмента — к «Выбору» (Esc)">
            ↖ Выйти из инструмента <kbd>Esc</kbd>
          </button>
        )}
        {tool === 'select' && selection.kind !== 'none' && (
          <button onClick={() => setSelection({ kind: 'none' })} title="Снять выделение — изменения остаются (Esc)">
            Снять выделение <kbd>Esc</kbd>
          </button>
        )}
      </span>
      {w && (
        <span className="coords hide-sm">
          {formatLength(w.x, unit)} ; {formatLength(w.y, unit)} {UNIT_LABEL[unit]}
        </span>
      )}
      <span className="total">Σ {formatArea(total)}</span>
      {autosaveBlocked ? (
        <button
          className="saved warn-text link-btn"
          aria-label="Автосохранение выключено — нажмите, чтобы решить"
          onClick={askAutosave}
          title="Автосохранение приостановлено, чтобы не затереть сохранённый план. Нажмите, чтобы решить"
        >
          ⚠ <span className="hide-sm">автосохранение выключено</span>
        </button>
      ) : (
        <span className="saved hide-sm" title="Автосохранение в браузере">
          {autosavedAt ? `✓ сохранено ${new Date(autosavedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}` : ''}
        </span>
      )}
    </footer>
  );
}

/** «На мебель»: техника сверху (ТВ, монитор, чайник) садится на тумбу / стол / столешницу под ней; выключено — на пол (14.12.2026). */
function OnFurnitureToggle() {
  const [on, setOn] = useState(() => loadPrefs().onFurniture ?? true);
  return (
    <button
      className={on ? 'primary' : ''}
      aria-pressed={on}
      onClick={() => {
        savePrefs({ onFurniture: !on });
        setOn(!on);
      }}
      title="Телевизор, монитор, чайник и другая техника «сверху» садится на мебель или столешницу под ней и ездит вместе с ней. Выключите — ставится на пол. Alt — один раз без привязок"
    >
      {on ? '✓ На мебель' : 'На мебель'}
    </button>
  );
}

// Первый экран (разбор «Отделки», этап 4): «Продолжить проект» (если есть план), «Открыть пример», «Нарисовать комнату», «Открыть проект».
// Показывается при запуске один раз; «Больше не показывать» — только для пустого плана (uiPrefs.startScreen).
import { useEffect, useState } from 'react';
import { isSampleProject } from '../model/sampleProject';
import { getActiveVariant } from '../model/factory';
import { useEditor } from '../store/editor';
import { switchTool } from '../tools';
import { loadPrefs, savePrefs } from '../store/uiPrefs';
import { LangSwitch } from './LangSwitch';
import { openProject, openSampleProject } from './fileActions';

let shownThisRun = false;

/** ready — сохранённый план уже прочитан: до этого не видно, пустой ли он, и «не показывать при запуске» не срабатывало. */
export function StartScreen({ ready }: { ready: boolean }) {
  const project = useEditor((s) => s.project);
  const lesson = useEditor((s) => s.lesson);
  const empty = Object.keys(getActiveVariant(project).walls).length === 0;
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (ready) setShow(!shownThisRun && (empty || loadPrefs().startScreen !== false));
    // только при запуске: дальше план меняется, а окно — нет
  }, [ready]);
  const visible = show && !lesson;
  useEffect(() => {
    useEditor.setState({ startOpen: visible || !ready });
  }, [visible, ready]);
  if (!visible) return null;
  const close = (fn?: () => void) => {
    shownThisRun = true;
    setShow(false);
    fn?.();
  };
  return (
    <div className="dialog-backdrop start-screen-backdrop">
      <div className="dialog start-screen" role="dialog" aria-modal="true" aria-label="С чего начать">
        <h2>Планировка квартиры</h2>
        <p className="muted">Всё хранится на этом компьютере, без регистрации.</p>
        <LangSwitch title />
        <div className="start-actions">
          {!empty && (
            <button className="primary start-btn" onClick={() => close()}>
              <b>Продолжить проект</b>
              <span>
                «{project.name}»{isSampleProject(project) ? ' · учебный' : ''}
              </span>
            </button>
          )}
          <button className={`start-btn ${empty ? 'primary' : ''}`} onClick={() => close(() => void openSampleProject())}>
            <b>Открыть пример</b>
            <span>Учебный проект «Кухня + коридор» — сразу пробовать отделку</span>
          </button>
          <button className="start-btn" onClick={() => close(() => switchTool('rect'))}>
            <b>Нарисовать комнату</b>
            <span>Прямоугольник по двум углам, размеры — числами</span>
          </button>
          <button className="start-btn" onClick={() => close(() => void openProject())}>
            <b>Открыть проект</b>
            <span>Файл .plan.json с этого компьютера</span>
          </button>
        </div>
        {!empty && (
          <label className="check-row small">
            <input type="checkbox" defaultChecked={loadPrefs().startScreen === false} onChange={(e) => savePrefs({ startScreen: !e.target.checked })} /> Не показывать при запуске, если план уже есть
          </label>
        )}
      </div>
    </div>
  );
}

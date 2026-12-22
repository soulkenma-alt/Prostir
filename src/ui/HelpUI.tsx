// «Как пользоваться?»: окно с уроками, справкой по инструментам и клавишами (поиск, прогресс);
// карточка идущего урока с подсветкой нужной кнопки; предложение урока при первом запуске.
import { useEffect, useState } from 'react';
import { Icon } from './icons';
import { useEditor, type ToolId } from '../store/editor';
import { loadPrefs, savePrefs } from '../store/uiPrefs';
import { TOOL_NAMES } from '../tools';
import { GLOBAL_KEYS, matches, TOOL_HELP, toolKeys } from './help';
import { LESSONS, lessonById, lessonsDone, nextStep, resetProgress, startLesson, stepBase, stopLesson } from './lessons';
import { useDismiss } from './popup';

type Tab = 'lessons' | 'tools' | 'keys';

export function openHelp(tab: Tab = 'lessons', tool?: ToolId): void {
  useEditor.setState({ help: { tab, tool } });
}

export function HelpModal() {
  const help = useEditor((s) => s.help);
  const settings = useEditor((s) => s.project.settings);
  const advanced = useEditor((s) => s.advanced);
  const [q, setQ] = useState('');
  const [, rerender] = useState(0);
  const close = () => useEditor.setState({ help: null });
  useDismiss(!!help, close);
  useEffect(() => {
    if (help?.tool) document.getElementById(`help-${help.tool}`)?.scrollIntoView({ block: 'start' });
  }, [help]);
  if (!help) return null;
  const tab: Tab = q ? 'lessons' : help.tab;
  const setTab = (t: Tab) => useEditor.setState({ help: { tab: t } });
  const done = lessonsDone();
  const lessons = LESSONS.filter((l) => !q || matches(q, l.title, l.about, ...l.steps.map((s) => s.text)));
  const tools = (Object.keys(TOOL_HELP) as ToolId[]).filter((t) => {
    const h = TOOL_HELP[t];
    return !q || matches(q, h.title, h.what, h.example, ...h.mouse, ...toolKeys(t, settings).flat());
  });
  const keys = GLOBAL_KEYS.filter(([k, t]) => !q || matches(q, k, t));
  const setAdvanced = (a: boolean) => {
    savePrefs({ advanced: a });
    useEditor.setState({ advanced: a });
  };

  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="dialog help-dialog" role="dialog" aria-modal="true" aria-label="Как пользоваться">
        <div className="flyout-head">
          <h3>Как пользоваться</h3>
          <button aria-label="Закрыть" className="icon-btn" onClick={close} title="Закрыть">
            <Icon name="close" size={16} />
          </button>
        </div>
        <input className="help-search" placeholder="Поиск: «дверь», «полки», «длина стены»…" value={q} onChange={(e) => setQ(e.target.value)} />
        {!q && (
          <div className="segmented help-tabs">
            <button aria-pressed={!!(tab === 'lessons')} className={tab === 'lessons' ? 'active' : ''} onClick={() => setTab('lessons')}>
              Уроки ({done.filter((d) => lessonById(d)).length} из {LESSONS.length})
            </button>
            <button aria-pressed={!!(tab === 'tools')} className={tab === 'tools' ? 'active' : ''} onClick={() => setTab('tools')}>
              Инструменты
            </button>
            <button aria-pressed={!!(tab === 'keys')} className={tab === 'keys' ? 'active' : ''} onClick={() => setTab('keys')}>
              Клавиши
            </button>
          </div>
        )}
        <div className="help-body">
          {(tab === 'lessons' || q) && (
            <>
              {q && lessons.length > 0 && <div className="block-title">Уроки</div>}
              {lessons.map((l) => {
                const ok = done.includes(l.id);
                return (
                  <div key={l.id} className={`lesson-row ${ok ? 'done' : ''}`}>
                    <span className="lesson-mark">{ok ? '✓' : '○'}</span>
                    <span className="lesson-text">
                      <b>{l.title}</b>
                      <small>
                        {l.about} · {l.steps.length} шагов
                      </small>
                    </span>
                    <button className={ok ? '' : 'primary'} onClick={() => startLesson(l.id)}>
                      {ok ? 'Ещё раз' : 'Начать'}
                    </button>
                  </div>
                );
              })}
              {!q && (
                <div className="btn-row">
                  {done.length > 0 && (
                    <button
                      onClick={() => {
                        resetProgress();
                        rerender((x) => x + 1);
                      }}
                    >
                      Сбросить прогресс
                    </button>
                  )}
                </div>
              )}
            </>
          )}
          {(tab === 'tools' || q) && (
            <>
              {q && tools.length > 0 && <div className="block-title">Инструменты</div>}
              {tools.map((t) => {
                const h = TOOL_HELP[t];
                return (
                  <div key={t} id={`help-${t}`} className={`tool-help ${help.tool === t ? 'current' : ''}`}>
                    <b>{h.title}</b>
                    <p>{h.what}</p>
                    <p className="tool-help-example">
                      <span className="muted">Пример: </span>
                      {h.example}
                    </p>
                    <ul>
                      {h.mouse.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                    <KeyList keys={toolKeys(t, settings)} />
                  </div>
                );
              })}
            </>
          )}
          {(tab === 'keys' || q) && (
            <>
              {q && keys.length > 0 && <div className="block-title">Клавиши</div>}
              <KeyList keys={keys} />
              {!q && (
                <>
                  <div className="block-title">Режим интерфейса</div>
                  <div className="segmented">
                    <button aria-pressed={!!!advanced} className={!advanced ? 'active' : ''} onClick={() => setAdvanced(false)} title="Без «Дополнительного» в панелях и подсказок клавиш внизу">
                      простой
                    </button>
                    <button aria-pressed={!!advanced} className={advanced ? 'active' : ''} onClick={() => setAdvanced(true)} title="Все параметры">
                      расширенный
                    </button>
                  </div>
                </>
              )}
            </>
          )}
          {q && !lessons.length && !tools.length && !keys.length && <p className="muted">Ничего не нашлось.</p>}
        </div>
      </div>
    </div>
  );
}

function KeyList({ keys }: { keys: [string, string][] }) {
  if (!keys.length) return null;
  return (
    <dl className="key-list">
      {keys.map(([k, t]) => (
        <div key={k}>
          <dt>
            <kbd>{k}</kbd>
          </dt>
          <dd>{t}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Карточка идущего урока: шаг, подсветка кнопки, переход дальше, когда шаг сделан. */
export function LessonCard() {
  const lesson = useEditor((s) => s.lesson);
  const state = useEditor();
  const l = lesson && lessonById(lesson.id);
  const step = l && lesson ? l.steps[lesson.step] : undefined;
  const ok = !!step?.done?.(state, stepBase());

  // шаг сделан — коротко показать ✓ и дальше
  useEffect(() => {
    if (!ok) return;
    const t = window.setTimeout(nextStep, 700);
    return () => window.clearTimeout(t);
  }, [ok, lesson?.id, lesson?.step]);

  // подсветка нужной кнопки (элемент может появиться позже — проверяем периодически)
  useEffect(() => {
    const sel = step?.target;
    if (!sel) return;
    const mark = () => {
      document.querySelectorAll('.tour-target').forEach((el) => el.classList.remove('tour-target'));
      document.querySelectorAll(sel).forEach((el) => el.classList.add('tour-target'));
    };
    mark();
    const t = window.setInterval(mark, 400);
    return () => {
      window.clearInterval(t);
      document.querySelectorAll('.tour-target').forEach((el) => el.classList.remove('tour-target'));
    };
  }, [step?.target]);

  if (!lesson || !l) return null;
  const finished = lesson.step >= l.steps.length;
  const next = LESSONS[LESSONS.indexOf(l) + 1];
  return (
    <div className="lesson-card">
      <div className="lesson-head">
        <b>{l.title}</b>
        <span className="muted small">{finished ? 'готово' : `шаг ${lesson.step + 1} из ${l.steps.length}`}</span>
        <button aria-label="Выйти из урока" className="icon-btn" onClick={stopLesson} title="Выйти из урока">
          <Icon name="close" size={16} />
        </button>
      </div>
      {finished ? (
        <>
          <p>✓ Урок пройден.</p>
          <div className="btn-row">
            {next && (
              <button className="primary" onClick={() => startLesson(next.id)}>
                Дальше: {next.title}
              </button>
            )}
            <button onClick={() => openHelp('lessons')}>Все уроки</button>
            <button onClick={stopLesson}>Закрыть</button>
          </div>
        </>
      ) : (
        <>
          <p className={ok ? 'lesson-ok' : ''}>
            {ok && '✓ '}
            {step?.text}
          </p>
          <div className="btn-row">
            {step?.done ? (
              <button onClick={nextStep} title="Не выполнять этот шаг">
                Пропустить шаг
              </button>
            ) : (
              <button className="primary" onClick={nextStep}>
                Дальше
              </button>
            )}
            <button onClick={stopLesson}>Выйти из урока</button>
          </div>
        </>
      )}
    </div>
  );
}

/** Первый запуск: предложить короткий урок (один раз). */
export function FirstRunOffer() {
  const [show, setShow] = useState(() => !loadPrefs().tourOffered);
  const lesson = useEditor((s) => s.lesson);
  const startOpen = useEditor((s) => s.startOpen);
  if (!show || lesson || startOpen) return null;
  const answer = (fn?: () => void) => {
    savePrefs({ tourOffered: true });
    setShow(false);
    fn?.();
  };
  return (
    <div className="lesson-card first-run">
      <div className="lesson-head">
        <b>Впервые здесь?</b>
      </div>
      <p>Короткий урок: нарисуем комнату по размерам за минуту. Все уроки — потом в «?» вверху справа.</p>
      <div className="btn-row">
        <button className="primary" onClick={() => answer(() => startLesson('room'))}>
          Начать урок
        </button>
        <button onClick={() => answer(() => openHelp('lessons'))}>Список уроков</button>
        <button onClick={() => answer()}>Не сейчас</button>
      </div>
    </div>
  );
}

/** Название инструмента для кнопки справки. */
export const helpTitle = (tool: ToolId) => `Справка: ${TOOL_NAMES[tool]} (F1)`;

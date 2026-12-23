import { useEffect, useState } from 'react';
import { autosave, keepDamaged, readAutosave, saveErrorText, type AutosaveLoad } from '../io/autosave';
import { backupDue } from '../io/backups';
import { saveGenerated } from '../io/projectFile';
import { backupCurrent } from './BackupsDialog';
import { askChoice, flash, loadProject, useEditor } from '../store/editor';
import type { Project } from '../model/types';
import { lang, storeLang, type Lang } from '../i18n/runtime';

const DELAY_MS = 700;

/** Нечитаемые данные автосохранения (как прочитаны) — чтобы их можно было скачать файлом. */
let damagedRaw: unknown = null;
/** Прочитанный план, который не подставлен сразу: пока он читался, пользователь уже начал правку (гонка при запуске). */
let pendingRestore: Project | null = null;

/** Разобрать результат чтения: восстановить план или приостановить автосохранение и спросить. */
export async function applyAutosaveLoad(r: AutosaveLoad): Promise<void> {
  if (r.status === 'none') {
    useEditor.setState({ autosaveBlocked: null });
    return;
  }
  if (r.status === 'ok') {
    // пока план читался, пользователь уже что-то изменил — молча не затираем: автосохранение на паузе, спрашиваем
    if (useEditor.getState().past.length > 0) {
      pendingRestore = r.project;
      useEditor.setState({ autosaveBlocked: { kind: 'conflict', detail: 'план из автосохранения прочитан после начала правки' } });
      askAutosave();
      return;
    }
    loadProject(r.project);
    useEditor.setState({ autosaveBlocked: null });
    flash(r.underlayLost ? `План восстановлен из автосохранения, но ${r.underlayLost} — загрузите подложку заново` : 'План восстановлен из автосохранения');
    return;
  }
  if (r.status === 'unavailable') {
    useEditor.setState({ autosaveBlocked: { kind: 'unavailable', detail: r.detail } });
  } else {
    damagedRaw = r.raw;
    let kept = false;
    try {
      await keepDamaged(r.raw);
      kept = true;
    } catch {
      /* отложить не удалось — тем более не пишем поверх без решения */
    }
    useEditor.setState({ autosaveBlocked: { kind: 'invalid', detail: r.detail, kept } });
  }
  askAutosave();
}

/** Окно «что делать с автосохранением» (при запуске и по клику на «автосохранение выключено» внизу). */
export function askAutosave(): void {
  const b = useEditor.getState().autosaveBlocked;
  if (!b) return;
  const off = { label: 'Работать без автосохранения', run: () => flash('Автосохранение выключено — сохраняйте план в файл (Ctrl+S)') };
  if (b.kind === 'conflict') {
    askChoice(
      'Восстановить сохранённый план?',
      'Сохранённый в браузере план дочитался, когда вы уже начали правку. Если его восстановить, текущие изменения пропадут; ' +
        'если оставить текущий — автосохранение запишет его поверх сохранённого. Пока вы не решите, автосохранение выключено.',
      [
        {
          label: 'Оставить текущий',
          run: () => {
            pendingRestore = null;
            startFresh();
          },
        },
        {
          label: 'Восстановить сохранённый',
          primary: true,
          run: () => {
            if (pendingRestore) loadProject(pendingRestore);
            pendingRestore = null;
            useEditor.setState({ autosaveBlocked: null });
            flash('План восстановлен из автосохранения');
          },
        },
      ],
      true,
    );
    return;
  }
  if (b.kind === 'unavailable') {
    askChoice(
      'Автосохранение не прочитано',
      `Браузер не дал прочитать сохранённый план (${b.detail}).\nЭто не значит, что план повреждён: сохранённые данные не тронуты. ` +
        'Пока вы не решите, автосохранение выключено, чтобы ничего не затереть.',
      [off, { label: 'Повторить', primary: true, run: () => void retryAutosave() }],
      true,
    );
    return;
  }
  askChoice(
    'Сохранённый план не открывается',
    `Данные автосохранения не проходят проверку: ${b.detail}.\n` +
      (b.kept ? 'Их копия отложена в браузере отдельно и не будет затёрта; её можно скачать файлом. ' : 'Копию отложить не удалось — сначала скачайте данные файлом. ') +
      'Можно также открыть резервную версию (Файл → Резервные версии).',
    [
      { label: 'Скачать данные', run: () => void downloadDamaged() },
      { label: 'Резервные версии…', run: () => useEditor.setState({ backupsOpen: true }) },
      off,
      { label: b.kept ? 'Начать новый план' : 'Начать новый (старые данные затрутся)', primary: true, run: startFresh },
    ],
    true,
  );
}

async function retryAutosave(): Promise<void> {
  await applyAutosaveLoad(await readAutosave());
}

async function downloadDamaged(): Promise<void> {
  try {
    await saveGenerated(
      'автосохранение-повреждённое.json',
      'application/json',
      '.json',
      'Данные автосохранения',
      async () => new Blob([JSON.stringify(damagedRaw, null, 1)], { type: 'application/json' }),
    );
  } catch (e) {
    flash(`Не удалось сохранить файл: ${saveErrorText(e)}`);
  }
  askAutosave();
}

/** Явное решение: дальше автосохранение пишет текущий план (повреждённые данные — отложены или скачаны). */
function startFresh(): void {
  useEditor.setState({ autosaveBlocked: null });
  flash('Автосохранение включено');
}

/** Записать план сейчас и перезагрузить страницу на выбранном языке. */
export async function switchLang(l: Lang): Promise<void> {
  if (l === lang) return;
  const s = useEditor.getState();
  try {
    if (!s.autosaveBlocked && !s.previewBase) await autosave(s.project);
  } catch (e) {
    flash(`Не удалось сохранить в браузере: ${saveErrorText(e)}`);
    return;
  }
  if (storeLang(l)) window.location.reload();
  else flash('Браузер не даёт запомнить язык: хранилище недоступно');
}

/** Восстановление при запуске и автосохранение в IndexedDB после каждого изменения. */
export function useAutosave(): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    readAutosave()
      .then(applyAutosaveLoad)
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!ready) return;
    let timer: number | undefined;
    let last = useEditor.getState().project;
    let failed = false;

    const save = () => {
      const s = useEditor.getState();
      if (s.previewBase) return; // идёт перетаскивание — сохраним после отпускания
      if (s.autosaveBlocked) return; // сохранённое не прочиталось — поверх не пишем, пока пользователь не решит
      autosave(s.project)
        .then(() => {
          failed = false;
          useEditor.setState({ autosavedAt: Date.now() });
          if (backupDue()) void backupCurrent('каждые 10 минут');
        })
        .catch((e) => {
          // сообщение — один раз на серию сбоев, а не после каждого изменения
          if (!failed) flash(`Не удалось сохранить в браузере: ${saveErrorText(e)}`);
          failed = true;
          useEditor.setState({ autosavedAt: null });
        });
    };

    const unsub = useEditor.subscribe((s, prev) => {
      // включили автосохранение после решения пользователя — сразу записать текущий план
      if (prev.autosaveBlocked && !s.autosaveBlocked) {
        window.clearTimeout(timer);
        timer = window.setTimeout(save, DELAY_MS);
      }
      if (s.project === last || s.previewBase) return;
      last = s.project;
      window.clearTimeout(timer);
      timer = window.setTimeout(save, DELAY_MS);
    });
    const onHide = () => {
      if (document.visibilityState === 'hidden') save();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      unsub();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [ready]);

  return ready;
}

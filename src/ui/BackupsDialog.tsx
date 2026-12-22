// Файл → «Резервные версии…»: список снимков, открыть (текущий план перед этим тоже сохраняется), удалить, сохранить сейчас.
import { useEffect, useState } from 'react';
import { Icon } from './icons';
import { deleteBackup, listBackups, loadBackup, makeBackup, type BackupMeta } from '../io/backups';
import { getDerived } from '../geometry/derived';
import { getActiveVariant } from '../model/factory';
import { flash, loadProject, useEditor } from '../store/editor';
import { useDismiss } from './popup';

/** Сохранить текущий план как версию (пустой план — нет). */
export async function backupCurrent(reason: string): Promise<void> {
  const p = useEditor.getState().project;
  const v = getActiveVariant(p);
  if (!Object.keys(v.walls).length && !Object.keys(v.furniture).length) return;
  try {
    await makeBackup(p, reason, getDerived(v).rooms.length);
  } catch {
    /* без IndexedDB — без версий */
  }
}

function when(at: number): string {
  const d = new Date(at);
  const t = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const today = new Date();
  const y = new Date(today.getTime() - 86400000);
  if (d.toDateString() === today.toDateString()) return `сегодня ${t}`;
  if (d.toDateString() === y.toDateString()) return `вчера ${t}`;
  return `${d.toLocaleDateString('ru-RU')} ${t}`;
}

export function BackupsDialog() {
  const open = useEditor((s) => s.backupsOpen);
  const [list, setList] = useState<BackupMeta[] | null>(null);
  const close = () => useEditor.setState({ backupsOpen: false });
  useDismiss(open, close);
  const refresh = () => {
    listBackups()
      .then(setList)
      .catch(() => setList([]));
  };
  useEffect(() => {
    if (open) refresh();
  }, [open]);
  if (!open) return null;

  const restore = (m: BackupMeta) =>
    useEditor.setState({
      dialog: {
        kind: 'confirm',
        title: 'Открыть версию',
        message: `Открыть версию «${m.name}» (${when(m.at)})? Текущий план тоже сохранится в резервные версии.`,
        onConfirm: () => {
          void (async () => {
            // сначала прочитать: версия, с которой начинается вытеснение старых, могла бы удалиться при записи текущей
            const p = await loadBackup(m.id).catch(() => null);
            if (!p) return flash('Версия не открылась: запись не найдена или повреждена');
            await backupCurrent('перед открытием версии');
            loadProject(p);
            close();
            flash(`Открыта версия: ${when(m.at)}`);
          })();
        },
      },
    });

  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="dialog backups-dialog" role="dialog" aria-modal="true" aria-label="Резервные версии">
        <div className="flyout-head">
          <h3>Резервные версии</h3>
          <button className="icon-btn" onClick={close} title="Закрыть (Esc)" aria-label="Закрыть">
            <Icon name="close" size={16} />
          </button>
        </div>
        <p className="muted small">
          Хранятся в этом браузере: каждые 10 минут работы и перед открытием другого плана (последние 30). Это не замена файлу — для другого компьютера сохраняйте .plan.json (Ctrl+S).
        </p>
        <button
          onClick={() => {
            void backupCurrent('вручную').then(() => {
              flash('Версия сохранена');
              refresh();
            });
          }}
        >
          + Сохранить версию сейчас
        </button>
        <div className="backup-list">
          {list === null ? (
            <p className="muted">Загрузка…</p>
          ) : list.length === 0 ? (
            <p className="muted">Пока нет версий — первая появится через 10 минут работы.</p>
          ) : (
            list.map((m) => (
              <div key={m.id} className="backup-row">
                <span className="backup-text">
                  <b>{when(m.at)}</b>
                  <small>
                    {m.name} · комнат: {m.rooms} · {m.reason}
                  </small>
                </span>
                <button className="primary" onClick={() => restore(m)}>
                  Открыть
                </button>
                <button
                  aria-label="Удалить версию"
                  className="ct-lock"
                  title="Удалить версию"
                  onClick={() => {
                    void deleteBackup(m.id).then(refresh);
                  }}
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

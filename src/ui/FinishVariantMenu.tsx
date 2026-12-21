// Меню вариантов отделки (ТЗ 29.11.2026, п. 55) и переключатель «Материалы | Технический вид» (п. 56) — во второй строке.
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { addFinish, allLost, askEmptyFinish, compareFinishes, deleteFinish, dropLostRefs, finishDiff, finishList, renameFinish, switchFinish } from '../commands/finishOptionActions';
import { getActiveVariant } from '../model/factory';
import { materialDef } from '../model/materials';
import { askConfirm, useEditor } from '../store/editor';
import { savePrefs } from '../store/uiPrefs';
import { DropMenu } from './Toolbar';
import { useDismiss } from './popup';

export function setFinishView(m: 'materials' | 'technical'): void {
  useEditor.setState({ finishView: m });
  savePrefs({ finishView: m });
}

export function FinishViewSwitch() {
  const m = useEditor((s) => s.finishView);
  return (
    <div className="segmented finish-view-switch" role="radiogroup" aria-label="Показ материалов">
      <button role="radio" aria-checked={m === 'materials'} className={m === 'materials' ? 'active' : ''} onClick={() => setFinishView('materials')} title="Цвета и рисунки материалов">
        С текстурами
      </button>
      <button
        role="radio"
        aria-checked={m === 'technical'}
        className={m === 'technical' ? 'active' : ''}
        onClick={() => setFinishView('technical')}
        title="Без рисунков: ясные контуры, штриховка и подписи покрытий, размеры. Материалы в проекте не меняются"
      >
        Технический вид
      </button>
    </div>
  );
}

/**
 * Меню вариантов отделки (разбор «Отделки», этап 4): «Дублировать отделку», «Создать без покрытий» (сначала — что будет с покрытиями),
 * «Переименовать», «Сравнить», «Удалить» (называет, какой откроется). После правки планировки — «Проверьте отделку…» со списком.
 */
export function FinishVariantMenu() {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const o = finishList(v);
  const cur = o.list.find((x) => x.id === o.active) ?? o.list[0];
  const lost = allLost(v).reduce((n, x) => n + x.lost.length, 0);
  const [dlg, setDlg] = useState<null | 'compare' | 'check'>(null);
  return (
    <>
      <DropMenu
        title="Варианты отделки этой планировки: геометрия общая, отличаются материалы и цвета"
        btnClass="variant-btn"
        button={
          <>
            🎨 <span className="variant-name">{cur.name}</span>
            {lost > 0 && <span className="warn-text"> ⚠{lost}</span>}
            <span className="variant-caret">▾</span>
          </>
        }
      >
        {o.list.map((x) => (
          <button aria-pressed={x.id === o.active} key={x.id} className={x.id === o.active ? 'active' : ''} onClick={() => switchFinish(x.id)}>
            {x.name}
          </button>
        ))}
        <hr />
        <button className="menu-two" onClick={() => addFinish('copy')}>
          ⧉ Дублировать отделку
          <span className="menu-note">копия «{cur.name}» — меняйте цвета, прежняя сохранится</span>
        </button>
        <button className="menu-two" onClick={askEmptyFinish}>
          ＋ Создать без покрытий…
          <span className="menu-note">пол, стены, потолок пустые; мебель как сейчас</span>
        </button>
        <button onClick={() => renameFinish(cur.id)}>✎ Переименовать «{cur.name}»…</button>
        {o.list.length > 1 && <button onClick={() => setDlg('compare')}>⇆ Сравнить…</button>}
        {lost > 0 && (
          <button className="menu-two warn-text" onClick={() => setDlg('check')}>
            ⚠ Проверьте отделку после изменения планировки ({lost})<span className="menu-note">стены, комнаты или предметы изменились</span>
          </button>
        )}
        {o.list.length > 1 && (
          <button className="danger" onClick={() => deleteFinish(cur.id)}>
            Удалить «{cur.name}»…
          </button>
        )}
      </DropMenu>
      {dlg === 'compare' && createPortal(<CompareDialog onClose={() => setDlg(null)} />, document.body)}
      {dlg === 'check' && createPortal(<CheckDialog onClose={() => setDlg(null)} />, document.body)}
    </>
  );
}

const lookName = (k: string) => (k.startsWith('#') ? k : (materialDef(k)?.name ?? k));

/** Сравнение: сначала различия по комнатам и поверхностям двух выбранных вариантов, ниже — количества и площади всех. */
function CompareDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project);
  useDismiss(true, onClose, { exclusive: false, keepOnOutside: true });
  const v = getActiveVariant(project);
  const rows = compareFinishes();
  const [a, setA] = useState(rows.find((r) => r.active)?.id ?? rows[0].id);
  const [b, setB] = useState(rows.find((r) => r.id !== a)?.id ?? rows[0].id);
  const diff = finishDiff(v, a, b);
  const nameOf = (id: string) => rows.find((r) => r.id === id)?.name ?? '';
  const pick = (val: string, set: (x: string) => void) => (
    <select value={val} onChange={(e) => set(e.target.value)}>
      {rows.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name}
          {r.active ? ' (действует)' : ''}
        </option>
      ))}
    </select>
  );
  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog finish-compare" role="dialog" aria-modal="true" aria-label="Сравнение вариантов отделки">
        <h3>Сравнение вариантов отделки</h3>
        <div className="est-bar">
          {pick(a, setA)} <span>→</span> {pick(b, setB)}
        </div>
        <div className="block-title">Различия</div>
        {a === b ? (
          <p className="muted small">Выберите два разных варианта.</p>
        ) : !diff.length ? (
          <p className="muted small">Поверхности одинаковые — различия только в мебели (ниже).</p>
        ) : (
          <ul className="diff-list">
            {diff.map((d) => (
              <li key={d.where}>
                <b>{d.where}:</b> {d.from} <span className="muted">→</span> {d.to}
              </li>
            ))}
          </ul>
        )}
        <p className="muted small">
          «{nameOf(a)}» → «{nameOf(b)}». Стены — по сторонам стен комнаты (основное покрытие, фартук, участки).
        </p>
        <div className="block-title">Количества</div>
        <div className="table-scroll">
          <table className="compare-table">
            <thead>
              <tr>
                <th />
                {rows.map((r) => (
                  <th key={r.id}>
                    {r.name}
                    {r.active ? ' (действует)' : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Пол, м² по материалам</td>
                {rows.map((r) => (
                  <td key={r.id}>{r.floors.length ? r.floors.map((f) => `${f.name}: ${f.m2.toFixed(1).replace('.', ',')} м²`).join('; ') : '—'}</td>
                ))}
              </tr>
              <tr>
                <td>Области отделки стен</td>
                {rows.map((r) => (
                  <td key={r.id}>{r.wallSides || '—'}</td>
                ))}
              </tr>
              <tr>
                <td>Потолки</td>
                {rows.map((r) => (
                  <td key={r.id}>{r.ceilings || '—'}</td>
                ))}
              </tr>
              <tr>
                <td>Фасады мебели</td>
                {rows.map((r) => (
                  <td key={r.id}>{r.facades.length ? r.facades.map((f) => `${lookName(f.name)} × ${f.n}`).join('; ') : '—'}</td>
                ))}
              </tr>
              <tr>
                <td>Столешницы</td>
                {rows.map((r) => (
                  <td key={r.id}>{r.countertops.length ? r.countertops.map(lookName).join('; ') : '—'}</td>
                ))}
              </tr>
              <tr>
                <td>Проверить после планировки</td>
                {rows.map((r) => (
                  <td key={r.id} className={r.lost ? 'warn-text' : ''}>
                    {r.lost || '—'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="muted small">Стоимость по вариантам — в смете отделки.</p>
        <div className="dialog-actions">
          <button className="primary" onClick={onClose}>
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}

/** «Проверьте отделку после изменения планировки»: что исчезло — по вариантам; очистка называет затронутые варианты. */
function CheckDialog({ onClose }: { onClose: () => void }) {
  useEditor((s) => s.project);
  useDismiss(true, onClose, { exclusive: false, keepOnOutside: true });
  const lost = allLost().filter((x) => x.lost.length);
  const names = lost.map((x) => `«${x.option.name}»`).join(', ');
  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Проверьте отделку после изменения планировки">
        <h3>Проверьте отделку после изменения планировки</h3>
        {!lost.length && <p className="muted">Всё на месте.</p>}
        {lost.map((x) => (
          <div key={x.option.id}>
            <div className="block-title">{x.option.name}</div>
            <ul className="small">
              {x.lost.map((l) => (
                <li key={`${l.kind}:${l.id}`}>{l.text}</li>
              ))}
            </ul>
          </div>
        ))}
        <div className="dialog-actions">
          <button onClick={onClose}>Закрыть</button>
          {lost.length > 0 && (
            <button
              className="danger"
              onClick={() =>
                askConfirm('Убрать отделку исчезнувших объектов?', `Затронуто: ${names}. Пометки «проверьте» снимутся. Отменить — Ctrl+Z.`, () => (dropLostRefs(), onClose()), 'Убрать')
              }
            >
              Убрать недостающее…
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

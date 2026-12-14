// Сравнение конструкции пола «Сейчас / После замены» (окно смены покрытия, 12.12.2026): слои сверху вниз как в разрезе,
// новые — зелёным «＋», убранные — зачёркнуто, изменённые — жирным; итог толщины и плашка, как поменяется высота чистого пола.
import type { CompareRow, LayerCompare } from '../store/editor';

const total = (rows: CompareRow[]) => rows.reduce((s, r) => s + r.mm, 0);
const mm = (x: number) => `${Number(x.toFixed(1)).toString().replace('.', ',')} мм`;

function Column({ title, rows, side }: { title: string; rows: CompareRow[]; side: 'before' | 'after' }) {
  return (
    <div className={`lc-col lc-${side}`}>
      <div className="lc-head">{title}</div>
      <ul className="lc-rows">
        {rows.map((r, i) => (
          <li key={i} className={r.mark ? `lc-${r.mark}` : ''} title={r.mark === 'new' ? 'Новый слой' : r.mark === 'gone' ? 'Слой уберётся' : r.mark === 'changed' ? 'Изменится' : undefined}>
            <span className="lc-name">
              {r.mark === 'new' && <span className="lc-sign">＋</span>}
              {r.mark === 'gone' && <span className="lc-sign">−</span>}
              {r.name}
            </span>
            <span className="lc-mm">{mm(r.mm)}</span>
          </li>
        ))}
      </ul>
      <div className="lc-total">
        <span>Всего</span>
        <b>{mm(total(rows))}</b>
      </div>
    </div>
  );
}

export function LayerCompareView({ list }: { list: LayerCompare[] }) {
  return (
    <div className="lc-list">
      {list.map((c, i) => (
        <section key={i} className="lc-room">
          {list.length > 1 || c.title ? <div className="lc-room-title">{c.title}</div> : null}
          <div className="lc-grid">
            <Column title="Сейчас" rows={c.before} side="before" />
            <div className="lc-arrow" aria-hidden="true">
              →
            </div>
            <Column title="После замены" rows={c.after} side="after" />
          </div>
          <div className={`lc-level ${Math.abs(c.dh) >= 3 ? 'warn' : ''}`}>
            {c.dh === 0 ? 'Высота чистого пола не изменится.' : `Чистый пол станет ${c.dh > 0 ? 'выше' : 'ниже'} на ${mm(Math.abs(c.dh))} — проверьте пороги у дверей.`}
          </div>
        </section>
      ))}
    </div>
  );
}

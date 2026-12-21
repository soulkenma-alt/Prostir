// Смета: мебель, техника, сантехника, столешницы, электрика (12.12.2026). Цена правится прямо в строке — пишется
// во все предметы строки (одинаковые сложены «× N»); ссылка — открыть в новой вкладке или вписать/изменить.
// То же значение — в свойствах предмета, раздел «Цена и ссылка». Щелчок по названию — выбрать предметы на плане.
import { useEffect, useState } from 'react';
import { setGoodsPrice } from '../commands/goodsActions';
import { GOODS_NAMES, GOODS_ORDER, type GoodsRow } from '../geometry/finish/estimateGoods';
import { flash, setSelection, useEditor } from '../store/editor';
import { parseNumber } from './fields';
import { safeUrl, urlHost } from './PriceLinkFields';

const n2 = (x: number) => (Math.round(x * 100) / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
const money = (x: number | undefined) => (x === undefined ? '—' : `${(Math.round(x * 100) / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₴`);

function GoodsPrice({ r }: { r: GoodsRow }) {
  const [t, setT] = useState(r.price === undefined ? '' : String(r.price).replace('.', ','));
  useEffect(() => setT(r.price === undefined ? '' : String(r.price).replace('.', ',')), [r.price]);
  const commit = () => {
    const s = t.trim();
    if (!s) return r.price !== undefined && setGoodsPrice(r.target, r.ids, { price: undefined });
    const n = parseNumber(s);
    if (n === null || n < 0) {
      flash('Цена — число ≥ 0, пусто — не задана');
      return setT(r.price === undefined ? '' : String(r.price).replace('.', ','));
    }
    if (n !== r.price) setGoodsPrice(r.target, r.ids, { price: n }, 'Цена в смете');
  };
  return (
    <span className="est-price-cell">
      <input
        className="est-price"
        inputMode="decimal"
        placeholder="не задана"
        value={t}
        onChange={(e) => setT(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        title={r.ids.length > 1 ? `Цена у всех ${r.ids.length} предметов строки` : 'Цена предмета'}
      />
      <span className="muted small"> за {r.unit === 'м' ? 'м' : 'шт.'}</span>
    </span>
  );
}

/** Ссылка: открыть (новая вкладка) и ✎ — вписать / изменить; пусто — убрать. */
export function GoodsLink({ url, onCommit }: { url: string | undefined; onCommit: (url: string | undefined) => void }) {
  const [edit, setEdit] = useState(false);
  const [t, setT] = useState(url ?? '');
  const href = safeUrl(url);
  if (edit)
    return (
      <input
        className="est-url"
        type="url"
        autoFocus
        placeholder="https://магазин/товар"
        value={t}
        onChange={(e) => setT(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            setT(url ?? '');
            setEdit(false);
          }
        }}
        onBlur={() => {
          setEdit(false);
          const s = t.trim();
          if (s === (url ?? '')) return;
          if (s && !safeUrl(s)) {
            flash('Ссылка — адрес сайта, например https://shop.ua/…');
            return setT(url ?? '');
          }
          onCommit(s ? safeUrl(s)! : undefined);
        }}
      />
    );
  return (
    <span className="est-link">
      {href && (
        <a href={href} target="_blank" rel="noopener noreferrer" title={href}>
          {urlHost(href)} ↗
        </a>
      )}
      <button
        className="link-btn"
        onClick={() => {
          setT(url ?? '');
          setEdit(true);
        }}
        title={href ? 'Изменить ссылку' : 'Добавить ссылку на товар'}
      >
        {href ? '✎' : '+ ссылка'}
      </button>
    </span>
  );
}

export function GoodsBlock({ rows, byRoom, onPick }: { rows: GoodsRow[]; byRoom: boolean; onPick: () => void }) {
  const pick = (r: GoodsRow) => {
    onPick();
    useEditor.setState({ estimateOpen: false, estimateBack: true, panelCollapsed: false });
    if (r.target === 'furniture') setSelection({ kind: 'furniture', ids: r.ids });
    else if (r.target === 'point') setSelection({ kind: 'points', ids: r.ids });
    else if (r.target === 'countertop') setSelection({ kind: 'countertop', id: r.ids[0] });
    else if (r.target === 'opening') setSelection({ kind: 'opening', id: r.ids[0] });
    else setSelection({ kind: 'route', id: r.ids[0] });
  };
  const sections = GOODS_ORDER.filter((s) => rows.some((r) => r.section === s));
  if (!sections.length) return <p className="muted small">На плане нет мебели, техники, сантехники, столешниц и точек электрики.</p>;
  return (
    <div className="table-scroll est-scroll">
      <table className="compare-table est-table est-goods">
        <thead>
          <tr>
            <th>Предмет</th>
            <th className="num">Кол-во</th>
            <th>Цена, ₴</th>
            <th className="num">Сумма</th>
            <th>Ссылка</th>
            <th title="Уже куплено — для итога «Осталось купить»">Куплено</th>
          </tr>
        </thead>
        <tbody>
          {sections.map((s) => {
            const list = rows.filter((r) => r.section === s);
            const sum = list.reduce((a, r) => a + (r.cost ?? 0), 0);
            const miss = list.filter((r) => r.cost === undefined).length;
            return [
              <tr key={'h' + s} className="est-room">
                <td colSpan={3}>
                  {GOODS_NAMES[s]} <span className="muted small">{miss ? `· без цены: ${miss}` : ''}</span>
                </td>
                <td className="num">{sum ? money(sum) : ''}</td>
                <td />
                <td />
              </tr>,
              ...list.map((r) => (
                <tr key={r.key}>
                  <td>
                    <button className="link-btn est-goods-name" onClick={() => pick(r)} title="Показать на плане (смета вернётся к тому же месту)">
                      {r.name}
                    </button>
                    <small className="muted est-goods-detail">{[r.detail, byRoom ? r.roomName : ''].filter(Boolean).join(' · ')}</small>
                  </td>
                  <td className="num">{r.unit === 'шт.' ? `× ${r.qty}` : `${n2(r.qty)} м`}</td>
                  <td>
                    <GoodsPrice r={r} />
                  </td>
                  <td className={`num ${r.cost === undefined ? 'muted' : ''}`}>{r.cost === undefined ? 'Без цены' : money(r.cost)}</td>
                  <td>
                    <GoodsLink url={r.url} onCommit={(url) => setGoodsPrice(r.target, r.ids, { url }, 'Ссылка в смете')} />
                  </td>
                  <td className="est-paid">
                    <input type="checkbox" aria-label="Куплено" checked={!!r.paid} onChange={(ev) => setGoodsPrice(r.target, r.ids, { paid: ev.target.checked }, ev.target.checked ? 'Куплено' : 'Не куплено')} />
                  </td>
                </tr>
              )),
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}

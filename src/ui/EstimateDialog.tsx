// Смета отделки (п. 57): окно с таблицей — помещение [Все ▾], по помещениям / сводно, цены правятся прямо в таблице
// (пусто — не задана, не 0), работы и доп. расходы, итог; скопировать (TSV) или скачать CSV.
import { countertopSlabs } from '../geometry/kitchen/countertopSlabs';
import { estimateSettings, slabFor } from '../model/estimateSettings';
import { FurniturePartsBlock, SlabsBlock } from './EstimateParts';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import { createPortal } from 'react-dom';
import { addAreaWorks, addExtra, areaWorksToAdd, deleteExtra, setMaterialPrice, updateExtra } from '../commands/estimateActions';
import { finishList } from '../commands/finishOptionActions';
import { getDerived } from '../geometry/derived';
import { buildEstimate, estimateTable, SECTION_NAMES, type EstimateRow } from '../geometry/finish/estimate';
import { buildGoods, mergeGoods } from '../geometry/finish/estimateGoods';
import { updateMaterial } from '../commands/finishActions';
import { GoodsBlock, GoodsLink } from './EstimateGoods';
import { getActiveVariant } from '../model/factory';
import type { EstimateExtra } from '../model/finish';
import { getMaterial, UNIT_NAMES } from '../model/finishCatalog';
import type { Id } from '../model/types';
import { flash, setSelection, useEditor } from '../store/editor';
import { parseNumber } from './fields';
import { useDismiss } from './popup';

const n2 = (x: number | undefined) => (x === undefined ? '' : (Math.round(x * 100) / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 }));
const money = (x: number | undefined) => (x === undefined ? '—' : `${(Math.round(x * 100) / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₴`);

export function EstimateButton() {
  return (
    <button
      className="mode-btn est-btn"
      aria-label="Смета"
      onClick={() => useEditor.setState({ estimateOpen: true })}
      title="Смета: отделка, мебель, техника, сантехника, столешницы, электрика — цены, ссылки, итог"
    >
      ₴ <span className="est-btn-label">Смета</span>
    </button>
  );
}

/** Окно сметы: открывают кнопка «₴ Смета» и раздел «Смета» в меню «Отделки» (`estimateOpen` в сторе). */
export function EstimateHost() {
  const open = useEditor((s) => s.estimateOpen);
  return open ? createPortal(<EstimateDialog onClose={() => useEditor.setState({ estimateOpen: false })} />, document.body) : null;
}

/** Поле цены: пусто — цена не задана. Значение пишется по Enter / уходу с поля. */
function PriceInput({ value, onCommit, title }: { value: number | undefined; onCommit: (v: number | undefined) => void; title?: string }) {
  const [t, setT] = useState(value === undefined ? '' : String(value).replace('.', ','));
  useEffect(() => setT(value === undefined ? '' : String(value).replace('.', ',')), [value]);
  const commit = () => {
    const s = t.trim();
    if (!s) return value !== undefined && onCommit(undefined);
    const n = parseNumber(s);
    if (n === null || n < 0) {
      flash('Цена — число ≥ 0, пусто — не задана');
      setT(value === undefined ? '' : String(value).replace('.', ','));
      return;
    }
    if (n !== value) onCommit(n);
  };
  return (
    <input
      className="est-price"
      inputMode="decimal"
      placeholder="не задана"
      value={t}
      title={title}
      onChange={(e) => setT(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

/** Сводно: одна строка на материал и раздел (помещения сложены). */
function merge(rows: EstimateRow[]): EstimateRow[] {
  const m = new Map<string, EstimateRow>();
  for (const r of rows) {
    const k = `${r.section}|${r.materialId ?? r.name}`;
    const x = m.get(k);
    if (!x) m.set(k, { ...r, roomName: '', note: r.note });
    else {
      x.area += r.area;
      x.qty = Math.round((x.qty + r.qty) * 100) / 100;
      x.packs = r.packs !== undefined || x.packs !== undefined ? (x.packs ?? 0) + (r.packs ?? 0) : undefined;
      x.cost = x.cost !== undefined && r.cost !== undefined ? x.cost + r.cost : undefined;
      x.usage = x.usage && r.usage ? { ...x.usage, qty: Math.round((x.usage.qty + r.usage.qty) * 100) / 100 } : undefined;
      x.note = x.usage ? `≈ ${n2(x.usage.qty)} ${x.usage.unit === 'kg' ? 'кг' : 'л'} по норме расхода` : '';
    }
  }
  return [...m.values()];
}

/** Ед. цены для подписи: «за м²», «за упаковку». */
const priceUnit = (m: { pack?: number; priceFor?: 'unit' | 'pack'; unit: keyof typeof UNIT_NAMES }) => (m.pack && m.priceFor === 'pack' ? 'за упаковку' : `за ${UNIT_NAMES[m.unit]}`);

/** Итог с оговоркой о позициях без цены (разбор «Отделки», этап 3). */
export function totalNote(total: number, missing: number, all: number): { text: string; partial: boolean } {
  if (all > 0 && missing >= all) return { text: 'Нет цен', partial: true };
  if (missing > 0) return { text: `Частичный итог · ${missing} ${missing === 1 ? 'позиция' : missing < 5 ? 'позиции' : 'позиций'} без цены`, partial: true };
  return { text: money(total), partial: false };
}

/**
 * Смета (разбор «Отделки», этап 3): «По помещениям / Сводно» — группировка, «Таблица / Список» — вид (на телефоне — список);
 * шапка таблицы закреплена, числа по правому краю; у цены — единица и охват («цена материала во всём проекте»); без цены — «Без цены»,
 * итог — «Частичный итог · N позиций без цены» / «Нет цен». Материалы, работы, доп. расходы — отдельными блоками.
 * Фильтр, группировка, вид и прокрутка — в сторе: переход в карточку материала и «← К смете» возвращают туда же.
 */
export function EstimateDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const ev0 = useEditor((s) => s.estimateView);
  const v = getActiveVariant(project);
  const setView = (patch: Partial<typeof ev0>) => useEditor.setState({ estimateView: { ...useEditor.getState().estimateView, ...patch } });
  const { room, mode } = ev0;
  const layout = ev0.layout ?? (window.matchMedia?.('(max-width: 760px)').matches ? 'list' : 'table');
  const [preview, setPreview] = useState<EstimateExtra[] | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = useEditor.getState().estimateView.scroll;
  }, [layout]);
  useDismiss(true, onClose, { exclusive: false, keepOnOutside: true });
  const e = buildEstimate(v, project, room);
  const rows = mode === 'total' ? merge(e.rows) : e.rows;
  const g0 = buildGoods(v, project.settings, room);
  const goods = { ...g0, rows: mode === 'total' ? mergeGoods(g0.rows) : g0.rows };
  // копия и CSV — ровно то, что на экране: помещение и «по помещениям / итогом»
  const shown = { ...e, rows };
  const scope = `${room ? (getDerived(v).rooms.find((r) => r.labelId === room)?.displayName ?? 'помещение') : 'все помещения'}${mode === 'total' ? ', итогом' : ''}`;
  const rooms = getDerived(v).rooms.filter((r) => r.labelId);
  const fo = finishList(v);
  const cur = fo.list.find((x) => x.id === fo.active) ?? fo.list[0];
  const matMissing = rows.filter((r) => r.cost === undefined).length;
  const extraMissing = e.extras.filter((x) => x.cost === undefined).length;
  // раздел сметы (14.12.2026): всё / отделка / мебель / техника — одна и та же смета в обоих пространствах
  const part = ev0.part ?? 'all';
  const showFinish = part === 'all' || part === 'finish';
  const showGoods = part !== 'finish';
  const TECH = ['appliance', 'plumbing', 'electric'];
  const goodsRows = goods.rows.filter((r) => part === 'all' || (part === 'tech' ? TECH.includes(r.section) : part === 'furniture' ? !TECH.includes(r.section) : false));
  // столешница без своей цены — по плитам магазина (если у плит есть цены)
  const es = estimateSettings(project.settings);
  const slabCost = (r: (typeof goodsRows)[number]) =>
    r.section === 'countertop' && r.price === undefined ? r.ids.reduce<number | undefined>((sum, id) => { const c = v.countertops[id]; const x = c ? countertopSlabs(c, slabFor(es, c.material)).cost : undefined; return sum === undefined || x === undefined ? undefined : sum + x; }, 0) : undefined;
  const goodsTotal = goodsRows.reduce((sum, r) => sum + (r.cost ?? slabCost(r) ?? 0), 0);
  const goodsPaid = goodsRows.reduce((sum, r) => sum + (r.paid ? (r.cost ?? slabCost(r) ?? 0) : 0), 0);
  const paid = (showFinish ? e.paid : 0) + (showGoods ? goodsPaid : 0);
  const goodsMissing = goodsRows.filter((r) => r.price === undefined && slabCost(r) === undefined).length;
  const total = (showFinish ? e.total : 0) + (showGoods ? goodsTotal : 0);
  const tot = totalNote(total, (showFinish ? e.missing : 0) + (showGoods ? goodsMissing : 0), (showFinish ? rows.length + e.extras.length : 0) + (showGoods ? goodsRows.length : 0));
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(estimateTable(shown, '\t', goods));
      flash(`Смета скопирована (${scope}) — вставьте в Excel или таблицу`);
    } catch {
      flash('Не удалось скопировать — скачайте CSV');
    }
  };
  const download = () => {
    const blob = new Blob(['\ufeff' + estimateTable(shown, ';', goods)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${project.name || 'Проект'} — смета (${scope}).csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const toMaterial = (id: Id) => {
    setView({ scroll: scrollRef.current?.scrollTop ?? 0 });
    useEditor.setState({ estimateOpen: false, estimateBack: true, panelCollapsed: false });
    setSelection({ kind: 'material', id });
  };
  const by = { floor: e.floorArea / 1e6, wall: e.wallArea / 1e6, ceiling: e.ceilingArea / 1e6, skirting: e.skirting / 1000 };
  const askWorks = () => {
    const list = areaWorksToAdd();
    if (!list.length) return flash('Работы по площадям уже есть в смете');
    setPreview(list);
  };
  const priceCell = (r: EstimateRow) => {
    const m = getMaterial(project, r.materialId);
    if (!m) return null;
    return (
      <span className="est-price-cell">
        <PriceInput value={m.price} onCommit={(pr) => setMaterialPrice(m.id, pr)} title="Цена материала — меняется во всём проекте" />
        {m.pack ? (
          <select value={m.priceFor ?? 'unit'} onChange={(ev) => setMaterialPrice(m.id, m.price, ev.target.value as 'unit' | 'pack')} title="Цена за единицу или за упаковку">
            <option value="unit">за {UNIT_NAMES[m.unit]}</option>
            <option value="pack">за упаковку</option>
          </select>
        ) : (
          <span className="muted small"> за {UNIT_NAMES[m.unit]}</span>
        )}
        <span className="est-scope muted" title={`${priceUnit(m)} · цена материала меняется во всём проекте`}>
          во всём проекте
        </span>
        <GoodsLink url={m.url} onCommit={(url) => updateMaterial(m.id, { url }, 'Ссылка на материал')} />
        <label className="est-paid small" title="Материал уже куплен — для итога «Осталось купить»">
          <input type="checkbox" checked={!!m.paid} onChange={(ev) => updateMaterial(m.id, { paid: ev.target.checked || undefined }, ev.target.checked ? 'Куплено' : 'Не куплено')} /> куплено
        </label>
      </span>
    );
  };
  const nameCell = (r: EstimateRow) => {
    const m = getMaterial(project, r.materialId);
    return m ? (
      <button className="link-btn" onClick={() => toMaterial(m.id)} title="Карточка материала (смета вернётся к тому же месту)">
        {r.name}
      </button>
    ) : (
      <span className="warn-text">{r.name}</span>
    );
  };
  let lastRoom = '';
  return (
    <div className="dialog-backdrop" onPointerDown={(ev) => ev.target === ev.currentTarget && onClose()}>
      <div className="dialog estimate" role="dialog" aria-modal="true" aria-label="Смета">
        <h3>
          Смета{' '}
          <span className="muted small">
            · {v.name} · {cur.name}
          </span>
          <button className="icon-btn est-close" onClick={onClose} title="Закрыть" aria-label="Закрыть">
            <Icon name="close" size={18} />
          </button>
        </h3>
        <div className="segmented est-parts-switch" role="group" aria-label="Раздел сметы">
          {(
            [
              ['all', 'Всё'],
              ['finish', 'Отделка'],
              ['furniture', 'Мебель'],
              ['tech', 'Техника'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} aria-pressed={part === k} className={part === k ? 'active' : ''} onClick={() => setView({ part: k })}>
              {label}
            </button>
          ))}
        </div>
        <div className="est-bar">
          <label>
            Помещение{' '}
            <select value={room ?? ''} onChange={(ev) => setView({ room: ev.target.value || null })}>
              <option value="">Все</option>
              {rooms.map((r) => (
                <option key={r.labelId!} value={r.labelId!}>
                  {r.displayName}
                </option>
              ))}
            </select>
          </label>
          <div className="segmented" role="group" aria-label="Группировка">
            <button aria-pressed={mode === 'rooms'} className={mode === 'rooms' ? 'active' : ''} onClick={() => setView({ mode: 'rooms' })}>
              По помещениям
            </button>
            <button aria-pressed={mode === 'total'} className={mode === 'total' ? 'active' : ''} onClick={() => setView({ mode: 'total' })}>
              Сводно
            </button>
          </div>
          <div className="segmented" role="group" aria-label="Вид">
            <button aria-pressed={layout === 'table'} className={layout === 'table' ? 'active' : ''} onClick={() => setView({ layout: 'table' })}>
              Таблица
            </button>
            <button aria-pressed={layout === 'list'} className={layout === 'list' ? 'active' : ''} onClick={() => setView({ layout: 'list' })}>
              Список
            </button>
          </div>
        </div>
        {showFinish && (
          <>
        <p className="small">
          Пол <b>{n2(by.floor)} м²</b> · стены <b>{n2(by.wall)} м²</b> (без проёмов) · потолок <b>{n2(by.ceiling)} м²</b> · плинтус <b>{n2(by.skirting)} м</b>
        </p>
        <div className="block-title est-head">
          Отделка: материалы <span className="muted small">{matMissing ? `· без цены: ${matMissing}` : ''}</span>
        </div>
        <div className={`table-scroll est-scroll${rows.length ? '' : ' est-empty'}`} ref={scrollRef}>
          {layout === 'table' ? (
            <table className="compare-table est-table">
              <thead>
                <tr>
                  <th>Раздел</th>
                  <th>Материал</th>
                  <th className="num">Площадь, м²</th>
                  <th className="num">Кол-во</th>
                  <th className="num">Упак.</th>
                  <th>Цена, ₴</th>
                  <th className="num">Сумма</th>
                  <th>Примечание</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const head = mode === 'rooms' && r.roomName !== lastRoom;
                  lastRoom = r.roomName;
                  return [
                    head && (
                      <tr key={'h' + r.key} className="est-room">
                        <td colSpan={8}>{r.roomName}</td>
                      </tr>
                    ),
                    <tr key={r.key}>
                      <td>{SECTION_NAMES[r.section]}</td>
                      <td>{nameCell(r)}</td>
                      <td className="num">{r.area ? n2(r.area / 1e6) : ''}</td>
                      <td className="num">
                        {n2(r.qty)} {UNIT_NAMES[r.unit]}
                      </td>
                      <td className="num">{n2(r.packs)}</td>
                      <td>{priceCell(r)}</td>
                      <td className={`num ${r.cost === undefined ? 'muted' : ''}`}>{r.cost === undefined ? 'Без цены' : money(r.cost)}</td>
                      <td className="small muted">{r.note}</td>
                    </tr>,
                  ];
                })}
                {!rows.length && (
                  <tr>
                    <td colSpan={8} className="muted">
                      Отделка не задана: выберите комнату — разделы «Пол», «Стены», «Потолок».
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <ul className="est-list">
              {!rows.length && <li className="muted">Отделка не задана: выберите комнату — разделы «Пол», «Стены», «Потолок».</li>}
              {rows.map((r) => {
                const head = mode === 'rooms' && r.roomName !== lastRoom;
                lastRoom = r.roomName;
                return [
                  head && (
                    <li key={'h' + r.key} className="est-room-li">
                      {r.roomName}
                    </li>
                  ),
                  <li key={r.key} className="est-item">
                    <div className="est-item-main">
                      <span className="est-item-name">
                        {nameCell(r)}
                        <small className="muted"> · {SECTION_NAMES[r.section]}</small>
                      </span>
                      <b className={r.cost === undefined ? 'muted' : ''}>{r.cost === undefined ? 'Без цены' : money(r.cost)}</b>
                    </div>
                    <div className="est-item-sub small">
                      {n2(r.qty)} {UNIT_NAMES[r.unit]}
                      {r.area ? ` · ${n2(r.area / 1e6)} м²` : ''}
                    </div>
                    <div className="est-item-price">{priceCell(r)}</div>
                    {(r.packs !== undefined || r.note) && (
                      <details className="est-more small">
                        <summary>Упаковки и примечание</summary>
                        {r.packs !== undefined && <div>Упаковок: {n2(r.packs)}</div>}
                        {r.note && <div className="muted">{r.note}</div>}
                      </details>
                    )}
                  </li>,
                ];
              })}
            </ul>
          )}
        </div>

          </>
        )}
        {showGoods && (
          <>
            <div className="block-title est-head">
              {part === 'tech' ? 'Техника, сантехника и электрика' : part === 'furniture' ? 'Мебель и столешницы' : 'Мебель, техника и оборудование'}{' '}
              <span className="muted small">{goodsMissing ? `· без цены: ${goodsMissing}` : ''}</span>
            </div>
            <GoodsBlock rows={goodsRows} byRoom={mode === 'rooms'} onPick={() => setView({ scroll: scrollRef.current?.scrollTop ?? 0 })} />
            {part !== 'tech' && <FurniturePartsBlock ids={g0.rows.filter((r) => r.section === 'furniture').flatMap((r) => r.ids)} />}
            {part !== 'tech' && <SlabsBlock ctIds={g0.rows.filter((r) => r.section === 'countertop').flatMap((r) => r.ids)} />}
          </>
        )}

        {showFinish && (
          <>
        <div className="block-title est-head">
          Работы и доп. расходы <span className="muted small">{room ? '· общепроектные — на всю квартиру, не только на это помещение' : ''}</span>
          {extraMissing ? <span className="muted small"> · без цены: {extraMissing}</span> : null}
        </div>
        <div className="table-scroll">
          <table className="compare-table est-table">
            <tbody>
              {e.extras.map((x) => (
                <ExtraRow key={x.id} x={x} />
              ))}
              {!e.extras.length && (
                <tr>
                  <td className="muted">Нет строк. Добавьте работы по площадям или свою строку.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {preview ? (
          <div className="est-preview">
            <p className="small">
              <b>Появятся строки:</b>
            </p>
            <ul className="small">
              {preview.map((x) => (
                <li key={x.id}>
                  {x.name} — {n2(by[x.qtyFrom!])} {x.unit}
                </li>
              ))}
            </ul>
            <p className="muted small">Объём берётся из площадей отделки и меняется вместе с ними; цены — пустые, впишите свои.</p>
            <div className="pair-buttons">
              <button onClick={() => setPreview(null)}>Отмена</button>
              <button
                className="primary"
                onClick={() => {
                  addAreaWorks(preview);
                  setPreview(null);
                }}
              >
                Добавить {preview.length}
              </button>
            </div>
          </div>
        ) : (
          <div className="floor-actions">
            <button onClick={askWorks} title="Укладка пола, стены, потолок, плинтус — количество из сметы, цены пустые">
              + Работы по площадям…
            </button>
            <button onClick={() => addExtra('work')}>+ Работа</button>
            <button onClick={() => addExtra('extra')}>+ Доп. расход</button>
          </div>
        )}

          </>
        )}

        <table className="est-total">
          <tbody>
            {showFinish && (
              <tr>
                <td>Материалы отделки</td>
                <td className="num">{money(e.materials)}</td>
              </tr>
            )}
            {showGoods && (
              <tr>
                <td>{part === 'tech' ? 'Техника, сантехника, электрика' : part === 'furniture' ? 'Мебель и столешницы' : 'Мебель, техника и оборудование'}</td>
                <td className="num">{money(goodsTotal)}</td>
              </tr>
            )}
            {showFinish && (
              <tr>
                <td>Работы</td>
                <td className="num">{money(e.works)}</td>
              </tr>
            )}
            {showFinish && (
              <tr>
                <td>Доп. расходы</td>
                <td className="num">{money(e.other)}</td>
              </tr>
            )}
            <tr className="est-sum">
              <td>{tot.partial ? 'Итого (частично)' : 'Итого'}</td>
              <td className="num">{tot.text === 'Нет цен' ? 'Нет цен' : money(total)}</td>
            </tr>
            {paid > 0 && (
              <>
                <tr>
                  <td>Куплено</td>
                  <td className="num">{money(paid)}</td>
                </tr>
                <tr className="est-sum">
                  <td>Осталось купить</td>
                  <td className="num">{money(Math.max(0, total - paid))}</td>
                </tr>
              </>
            )}
          </tbody>
        </table>
        {tot.partial && <p className="warn small est-partial">{tot.text} — в итог не вошли (пустая цена — «не задана», не 0).</p>}
        <p className="muted small">
          Количество — с запасом материала; по помещениям штуки и рулоны округлены в каждом помещении. Расход клея, затирки, грунта — примеры из свойств материала, сверяйте с производителем.
        </p>
        <div className="dialog-actions">
          <button onClick={() => void copy()} title={`Скопировать то, что на экране: ${scope}`}>
            Копировать таблицу
          </button>
          <button onClick={download} title={`Скачать то, что на экране: ${scope}`}>
            Скачать CSV
          </button>
          <button className="primary" onClick={onClose}>
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}

const FROM_NAMES: Record<NonNullable<EstimateExtra['qtyFrom']>, string> = { floor: '= пол, м²', wall: '= стены, м²', ceiling: '= потолок, м²', skirting: '= плинтус, м' };

function ExtraRow({ x }: { x: EstimateExtra & { amount: number; cost?: number } }) {
  const [name, setName] = useState(x.name);
  const [unit, setUnit] = useState(x.unit);
  const [qty, setQty] = useState(String(x.qty ?? 0).replace('.', ','));
  useEffect(() => {
    setName(x.name);
    setUnit(x.unit);
    setQty(String(x.qty ?? 0).replace('.', ','));
  }, [x.name, x.unit, x.qty]);
  return (
    <tr>
      <td>{x.kind === 'work' ? 'Работы' : 'Доп. расход'}</td>
      <td>
        <input value={name} onChange={(ev) => setName(ev.target.value)} onBlur={() => name.trim() && name !== x.name && updateExtra(x.id, { name: name.trim() })} />
      </td>
      <td>
        <select value={x.qtyFrom ?? ''} onChange={(ev) => updateExtra(x.id, { qtyFrom: (ev.target.value || undefined) as EstimateExtra['qtyFrom'] })} title="Количество: своё или из площадей отделки">
          <option value="">своё</option>
          {(Object.keys(FROM_NAMES) as NonNullable<EstimateExtra['qtyFrom']>[]).map((k) => (
            <option key={k} value={k}>
              {FROM_NAMES[k]}
            </option>
          ))}
        </select>
      </td>
      <td className="num">
        {x.qtyFrom ? (
          n2(x.amount)
        ) : (
          <input
            className="est-price"
            inputMode="decimal"
            value={qty}
            onChange={(ev) => setQty(ev.target.value)}
            onBlur={() => {
              const n = parseNumber(qty);
              if (n !== null && n >= 0 && n !== x.qty) updateExtra(x.id, { qty: n });
            }}
          />
        )}
      </td>
      <td>
        <input className="est-unit" value={unit} onChange={(ev) => setUnit(ev.target.value)} onBlur={() => unit.trim() && unit !== x.unit && updateExtra(x.id, { unit: unit.trim() })} />
      </td>
      <td>
        <PriceInput value={x.price} onCommit={(price) => updateExtra(x.id, { price })} title="Цена за единицу" />
      </td>
      <td className={`num ${x.cost === undefined ? 'muted' : ''}`}>{money(x.cost)}</td>
      <td>
        <label className="est-paid small" title={x.kind === 'work' ? 'Оплачено' : 'Куплено'}>
          <input type="checkbox" checked={!!x.paid} onChange={(ev) => updateExtra(x.id, { paid: ev.target.checked || undefined })} /> {x.kind === 'work' ? 'оплачено' : 'куплено'}
        </label>
        <button aria-label="Убрать строку" className="floor-btn" onClick={() => deleteExtra(x.id)} title="Убрать строку">
          <Icon name="close" size={16} />
        </button>
      </td>
    </tr>
  );
}

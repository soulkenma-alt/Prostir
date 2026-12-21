// Смета: мебель по деталям (ДСП / ХДФ листами с раскроем, фасады, кромка, фурнитура двумя комплектами) и столешницы / фартук
// по плитам магазина (14.12.2026). Цены — в настройках проекта (один раз на вид), комплект — у шкафа или всем шкафам кухни.
import { Icon } from './icons';
import { useState } from 'react';
import { setEstimateSettings, setHwKit } from '../commands/goodsActions';
import { apronSlabs, countertopSlabs, type SlabPlan } from '../geometry/kitchen/countertopSlabs';
import { furnitureMaterials, materialsCost } from '../geometry/finish/estimateCabinet';
import { wallPieces } from '../geometry/finish/wallFinish';
import { estimateSettings, HW_NAMES, HW_ORDER, slabFor, type SheetSpec, type SlabSpec } from '../model/estimateSettings';
import { getActiveVariant } from '../model/factory';
import { getMaterial } from '../model/finishCatalog';
import { MATERIALS } from '../model/materials';
import type { Id } from '../model/types';
import { useEditor } from '../store/editor';
import { CountertopSlabLayout } from './SlabLayout';

const n2 = (x: number) => (Math.round(x * 100) / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
export const moneyOf = (x: number | undefined) => (x === undefined ? '—' : `${(Math.round(x * 100) / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₴`);

/** Поле цены: пусто — не задана. */
function Price({ value, onCommit, title }: { value: number | undefined; onCommit: (v: number | undefined) => void; title?: string }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (value === undefined ? '' : String(value).replace('.', ','));
  const commit = () => {
    if (text === null) return;
    const t = text.trim().replace(',', '.');
    const n = t === '' ? undefined : Number(t);
    if (n === undefined || (Number.isFinite(n) && n >= 0)) onCommit(n);
    setText(null);
  };
  return (
    <input
      className="est-price"
      inputMode="decimal"
      placeholder="цена"
      title={title}
      value={shown}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

function SheetRow({ name, spec, nest, cost, onSpec }: { name: string; spec: SheetSpec; nest: { sheets: number; area: number; waste: number; tooBig: number }; cost?: number; onSpec: (s: SheetSpec) => void }) {
  return (
    <tr>
      <td>
        {name}
        <small className="muted">
          {' '}
          · лист {spec.length}×{spec.width}, {spec.thickness} мм
        </small>
      </td>
      <td>
        {n2(nest.area)} м² · <b>{nest.sheets}</b> л.
        <small className="muted"> · отход {nest.waste}%</small>
        {nest.tooBig ? <small className="warn-text"> · больше листа: {nest.tooBig}</small> : null}
      </td>
      <td className="est-price-cell">
        <Price value={spec.price} onCommit={(price) => onSpec({ ...spec, price })} title="Цена — во всём проекте" />
        <select value={spec.per} onChange={(e) => onSpec({ ...spec, per: e.target.value as SheetSpec['per'] })}>
          <option value="sheet">за лист</option>
          <option value="m2">за м²</option>
        </select>
      </td>
      <td className="num">{moneyOf(cost)}</td>
    </tr>
  );
}

/** Мебель по деталям: раскрывается под строками мебели. ids — корпусная мебель в смете (помещение). */
export function FurniturePartsBlock({ ids, defaultOpen = false }: { ids: Id[]; /** В свойствах шкафа — сразу раскрыт. */ defaultOpen?: boolean }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const es = estimateSettings(project.settings);
  const fm = furnitureMaterials(v, es, new Set(ids));
  const [open, setOpen] = useState(defaultOpen);
  if (!fm.cabinets.length) return null;
  const cost = materialsCost(fm, es);
  const setKitPrice = (kit: string, type: (typeof HW_ORDER)[number], price: number | undefined) =>
    setEstimateSettings({ kits: es.kits.map((k) => (k.id === kit ? { ...k, prices: { ...k.prices, [type]: price } } : k)) });
  const kitchen = fm.cabinets.filter((c) => v.furniture[c.id]?.kitchenSig || /^kitchen/.test(v.furniture[c.id]?.type ?? ''));
  return (
    <div className="est-parts">
      <button className="link-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? '▾' : '▸'} Корпусная мебель по деталям: {fm.cabinets.length} шт. · {cost.total ? moneyOf(cost.total) : 'цены не заданы'}
        {cost.missing ? <span className="muted small"> · без цены: {cost.missing}</span> : null}
      </button>
      {open && (
        <>
          <p className="muted small">
            Если делать на заказ: детали — из конструктора шкафов. Сумма здесь — отдельно от цен предметов выше и в общий итог не входит.
          </p>
          <div className="table-scroll">
            <table className="compare-table est-table">
              <tbody>
                <SheetRow name="ДСП корпуса" spec={es.body} nest={fm.body} cost={cost.body} onSpec={(body) => setEstimateSettings({ body })} />
                <SheetRow name="ХДФ (задние стенки, дно ящиков)" spec={es.back} nest={fm.back} cost={cost.back} onSpec={(back) => setEstimateSettings({ back })} />
                <tr>
                  <td>Фасады</td>
                  <td>
                    {n2(fm.fronts)} м² <small className="muted">· {fm.frontCount} шт.</small>
                  </td>
                  <td className="est-price-cell">
                    <Price value={es.facadePrice} onCommit={(facadePrice) => setEstimateSettings({ facadePrice })} /> <span className="muted small">за м²</span>
                  </td>
                  <td className="num">{moneyOf(cost.fronts)}</td>
                </tr>
                <tr>
                  <td>
                    Кромка <small className="muted">· видимые кромки корпуса, запас 10%</small>
                  </td>
                  <td>{n2(fm.edge)} м</td>
                  <td className="est-price-cell">
                    <Price value={es.edgePrice} onCommit={(edgePrice) => setEstimateSettings({ edgePrice })} /> <span className="muted small">за м</span>
                  </td>
                  <td className="num">{moneyOf(cost.edge)}</td>
                </tr>
                {cost.hw.map((h) => (
                  <tr key={h.kit + h.type}>
                    <td>
                      {HW_NAMES[h.type]} <small className="muted">· {es.kits.find((k) => k.id === h.kit)?.name}</small>
                    </td>
                    <td>{h.qty} шт.</td>
                    <td className="est-price-cell">
                      <Price value={h.price} onCommit={(p) => setKitPrice(h.kit, h.type, p)} title="Цена за штуку — для всего комплекта" /> <span className="muted small">за шт.</span>
                    </td>
                    <td className="num">{moneyOf(h.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="btn-row">
            <span className="small">Комплекты:</span>
            {es.kits.map((k) => (
              <input
                key={k.id}
                className="est-kit-name"
                defaultValue={k.name}
                title="Название комплекта"
                onBlur={(e) => e.target.value.trim() && e.target.value !== k.name && setEstimateSettings({ kits: es.kits.map((x) => (x.id === k.id ? { ...x, name: e.target.value.trim() } : x)) })}
              />
            ))}
          </div>
          {kitchen.length > 0 && (
            <div className="btn-row">
              <span className="small">Всей кухне ({kitchen.length} шк.):</span>
              {es.kits.map((k) => (
                <button key={k.id} onClick={() => setHwKit(kitchen.map((c) => c.id), k.id)}>
                  {k.name}
                </button>
              ))}
            </div>
          )}
          <div className="table-scroll">
            <table className="compare-table est-table small">
              <thead>
                <tr>
                  <th>Шкаф</th>
                  <th>ДСП, м²</th>
                  <th>ХДФ, м²</th>
                  <th>Фасады, м²</th>
                  <th>Кромка, м</th>
                  <th>Фурнитура</th>
                  <th>Комплект</th>
                </tr>
              </thead>
              <tbody>
                {fm.cabinets.map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td className="num">{n2(c.body.reduce((s, p) => s + (p.a * p.b) / 1e6, 0))}</td>
                    <td className="num">{n2(c.back.reduce((s, p) => s + (p.a * p.b) / 1e6, 0))}</td>
                    <td className="num">{n2(c.fronts)}</td>
                    <td className="num">{n2(c.edge / 1000)}</td>
                    <td>
                      {HW_ORDER.filter((t) => c.hw[t])
                        .map((t) => `${HW_NAMES[t].replace(/ \(.*\)/, '').toLowerCase()} ${c.hw[t]}`)
                        .join(', ') || '—'}
                    </td>
                    <td>
                      <select value={c.kit} onChange={(e) => setHwKit([c.id], e.target.value)}>
                        {es.kits.map((k) => (
                          <option key={k.id} value={k.id}>
                            {k.name}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">Петли — по высоте двери (до 900 мм — 2, до 1600 — 3, до 2000 — 4, выше — 5), направляющие — пара на ящик, ножки — по ширине, если их нет в конструкции.</p>
        </>
      )}
    </div>
  );
}

function SlabEditor({ spec, onSpec }: { spec: SlabSpec; onSpec: (s: SlabSpec) => void }) {
  return (
    <div className="est-slab-edit small">
      <p className="muted small">
        Из каких плит магазина режут эту столешницу: программа подбирает плиты и места швов и считает цену. Настройка общая для всех столешниц этого материала.
      </p>
      <label className="slab-field">
        <span>Как продаёт магазин</span>
        <select value={spec.mode} onChange={(e) => onSpec({ ...spec, mode: e.target.value as SlabSpec['mode'] })}>
          <option value="slab">целыми плитами</option>
          <option value="m">за погонный метр</option>
        </select>
      </label>
      <label className="slab-field">
        <span>Где можно швы</span>
        <select value={spec.seams} onChange={(e) => onSpec({ ...spec, seams: e.target.value as SlabSpec['seams'] })}>
          <option value="corner" title="Не ближе 100 мм к вырезам">только в углу</option>
          <option value="anywhere">где угодно</option>
        </select>
      </label>
      <label className="slab-field">
        <span>Толщина плиты, мм</span>
        <input inputMode="numeric" defaultValue={spec.thickness} onBlur={(e) => Number(e.target.value) > 0 && onSpec({ ...spec, thickness: Number(e.target.value) })} />
      </label>
      {spec.mode === 'm' && (
        <label className="slab-field">
          <span>Цена за погонный метр, ₴</span>
          <Price value={spec.perMetre} onCommit={(perMetre) => onSpec({ ...spec, perMetre })} />
        </label>
      )}
      <div className="slab-sizes-head">{spec.mode === 'slab' ? 'Размеры плит в продаже: длина × ширина, мм — цена плиты, ₴' : 'Размеры плит в продаже: длина × ширина, мм'}</div>
      {spec.sizes.map((z, i) => (
        <div className={spec.mode === 'slab' ? 'slab-size-row' : 'slab-size-row no-price'} key={i}>
          <input
            inputMode="numeric"
            defaultValue={z.length}
            title="Длина плиты, мм"
            aria-label="Длина плиты, мм"
            onBlur={(e) => Number(e.target.value) > 0 && onSpec({ ...spec, sizes: spec.sizes.map((x, k) => (k === i ? { ...x, length: Number(e.target.value) } : x)) })}
          />
          <span>×</span>
          <input
            inputMode="numeric"
            defaultValue={z.width}
            title="Ширина плиты, мм"
            aria-label="Ширина плиты, мм"
            onBlur={(e) => Number(e.target.value) > 0 && onSpec({ ...spec, sizes: spec.sizes.map((x, k) => (k === i ? { ...x, width: Number(e.target.value) } : x)) })}
          />
          {spec.mode === 'slab' && <Price value={z.price} onCommit={(price) => onSpec({ ...spec, sizes: spec.sizes.map((x, k) => (k === i ? { ...x, price } : x)) })} title="Цена плиты этого размера, ₴" />}
          {spec.sizes.length > 1 ? (
            <button className="icon-btn" aria-label="Убрать размер" onClick={() => onSpec({ ...spec, sizes: spec.sizes.filter((_, k) => k !== i) })} title="Убрать этот размер">
              <Icon name="close" size={16} />
            </button>
          ) : (
            <span />
          )}
        </div>
      ))}
      <button className="link-btn" onClick={() => onSpec({ ...spec, sizes: [...spec.sizes, { length: 3050, width: 600 }] })}>
        ＋ размер плиты
      </button>
    </div>
  );
}

const planText = (p: SlabPlan) =>
  `${p.slabs.map((s) => `${s.count} × ${s.length}×${s.width}`).join(' + ') || '—'} · участков ${p.pieces.length} (${p.pieces.map((x) => Math.round(x.length)).join(', ')} мм) · швов ${p.seams}`;

/** Столешницы и фартук по плитам. Возвращает сумму через onTotal не требуется — сумма показана в блоке. */
export function SlabsBlock({ ctIds, apronIds, compact }: { ctIds: Id[]; /** Только эти фартуки (нет — все); [] — без фартука. */ apronIds?: Id[]; /** В свойствах: без общего заголовка. */ compact?: boolean }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const es = estimateSettings(project.settings);
  const [edit, setEdit] = useState<string | null>(null);
  const cts = ctIds.map((id) => v.countertops[id]).filter((c) => c && c.points.length >= 3);
  const wp = wallPieces(v);
  const aprons = Object.values(v.finishes.walls).filter((w) => {
    if (!w.apron || (apronIds && !apronIds.includes(w.id))) return false;
    const m = getMaterial(project, w.materialId);
    return !!m && (m.category === 'stone' || m.category === 'wallPanels' || m.category === 'custom');
  });
  if (!cts.length && !aprons.length) return null;
  const setSlab = (mat: string, s: SlabSpec) => setEstimateSettings({ slabs: { ...es.slabs, [mat]: s } });
  const apronPlan = aprons.length
    ? apronSlabs(
        aprons.map((w) => {
          const pts = (wp.get(w.id)?.polys ?? []).flat(2);
          const xs = pts.map((p) => p.x);
          const ys = pts.map((p) => p.y);
          return { length: xs.length ? Math.max(...xs) - Math.min(...xs) : 0, height: ys.length ? Math.max(...ys) - Math.min(...ys) : 0 };
        }),
        es.apron,
      )
    : null;
  return (
    <div className="est-slabs">
      {!compact && <div className="block-title est-head">Столешницы и фартук по плитам магазина</div>}
      <p className="muted small">Столешница без своей цены входит в итог сметы по плитам (если у плит заданы цены).</p>
      {cts.map((c) => {
        const mat = c.material ?? '';
        const spec = slabFor(es, mat);
        const plan = countertopSlabs(c, spec);
        const matName = MATERIALS.find((x) => x.id === mat)?.name ?? 'материал не выбран';
        const key = `ct:${c.id}`;
        return (
          <div key={c.id} className="est-slab">
            <p className="slab-head">
              <b>{c.name || 'Столешница'}</b>
              <span className="muted small">
                {matName}, {spec.thickness} мм
              </span>
              <b className="slab-sum">{moneyOf(plan.cost)}</b>
            </p>
            <CountertopSlabLayout ct={c} spec={spec} />
            <button className="link-btn small" onClick={() => setEdit(edit === key ? null : key)}>
              {edit === key ? 'Скрыть плиты магазина' : 'Плиты магазина: размеры и цены…'}
            </button>
            {plan.notes.map((n) => (
              <p key={n} className="warn-text small">
                {n}
              </p>
            ))}
            {edit === key && <SlabEditor spec={spec} onSpec={(s) => setSlab(mat, s)} />}
          </div>
        );
      })}
      {apronPlan && (
        <div className="est-slab">
          <p className="small">
            <b>Фартук плитами</b> · {es.apron.thickness} мм · {planText(apronPlan)} · <b>{moneyOf(apronPlan.cost)}</b>{' '}
            <button className="link-btn" onClick={() => setEdit(edit === 'apron' ? null : 'apron')}>
              {edit === 'apron' ? 'Скрыть' : 'Плиты магазина…'}
            </button>
          </p>
          {apronPlan.notes.map((n) => (
            <p key={n} className="warn-text small">
              {n}
            </p>
          ))}
          {edit === 'apron' && <SlabEditor spec={es.apron} onSpec={(apron) => setEstimateSettings({ apron })} />}
        </div>
      )}
    </div>
  );
}

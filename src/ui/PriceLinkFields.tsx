// «Цена и ссылка» в свойствах (12.12.2026): то же значение, что в смете (поле предмета / материала). Пусто — не задано.
// Ссылка — только http(s), открывается в новой вкладке; «Для всех таких (N)» — та же цена и ссылка у одинаковых предметов.
import { useEffect, useState } from 'react';
import { setGoodsPrice, sameIds } from '../commands/goodsActions';
import type { GoodsTarget } from '../geometry/finish/estimateGoods';
import { getActiveVariant } from '../model/factory';
import type { Id } from '../model/types';
import { flash, useEditor } from '../store/editor';
import { parseNumber, Section } from './fields';

/** Ссылку можно открыть: только http(s) — без javascript: и прочего. */
export function safeUrl(u: string | undefined): string | null {
  const s = u?.trim();
  if (!s) return null;
  const full = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
  try {
    const x = new URL(full);
    return x.protocol === 'http:' || x.protocol === 'https:' ? x.href : null;
  } catch {
    return null;
  }
}

/** Короткая подпись ссылки: сайт без www. */
export function urlHost(u: string): string {
  try {
    return new URL(u).host.replace(/^www\./, '');
  } catch {
    return u;
  }
}

export function PriceLinkFields({
  price,
  url,
  unit = 'за шт.',
  same = 1,
  onCommit,
}: {
  price: number | undefined;
  url: string | undefined;
  /** Подпись единицы цены: «за шт.», «за м», «за столешницу». */
  unit?: string;
  /** Сколько таких же предметов (с этим) — больше 1: кнопка «Для всех таких». */
  same?: number;
  onCommit: (patch: { price?: number; url?: string }, all: boolean) => void;
}) {
  const [p, setP] = useState(price === undefined ? '' : String(price).replace('.', ','));
  const [u, setU] = useState(url ?? '');
  useEffect(() => setP(price === undefined ? '' : String(price).replace('.', ',')), [price]);
  useEffect(() => setU(url ?? ''), [url]);
  const commitPrice = () => {
    const s = p.trim();
    if (!s) return price !== undefined && onCommit({ price: undefined }, false);
    const n = parseNumber(s);
    if (n === null || n < 0) {
      flash('Цена — число ≥ 0, пусто — не задана');
      return setP(price === undefined ? '' : String(price).replace('.', ','));
    }
    if (n !== price) onCommit({ price: n }, false);
  };
  const commitUrl = () => {
    const s = u.trim();
    if (s === (url ?? '')) return;
    if (s && !safeUrl(s)) {
      flash('Ссылка — адрес сайта, например https://shop.ua/…');
      return setU(url ?? '');
    }
    onCommit({ url: s ? safeUrl(s)! : undefined }, false);
  };
  const href = safeUrl(url);
  return (
    <div className="price-link">
      <label className="field">
        <span className="field-label">Цена</span>
        <span className="input-with-unit">
          <input inputMode="decimal" placeholder="не задана" value={p} onChange={(e) => setP(e.target.value)} onBlur={commitPrice} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
          <em>₴ {unit}</em>
        </span>
      </label>
      <label className="field">
        <span className="field-label">Ссылка</span>
        <input type="url" placeholder="https://магазин/товар" value={u} onChange={(e) => setU(e.target.value)} onBlur={commitUrl} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      </label>
      <div className="price-link-row">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" className="link-btn" title={href}>
            Открыть: {urlHost(href)} ↗
          </a>
        ) : (
          <span className="muted small">Цена и ссылка видны и правятся в смете.</span>
        )}
        {same > 1 && (price !== undefined || href) && (
          <button className="link-btn" onClick={() => onCommit({ price, url: href ?? undefined }, true)} title="Та же цена и ссылка у всех таких же предметов в этом варианте">
            Для всех таких ({same})
          </button>
        )}
      </div>
    </div>
  );
}

/** Раздел «Цена и ссылка» предмета мебели / столешницы / точки / трассы — читает и пишет само поле предмета. */
export function GoodsShopSection({ target, id }: { target: GoodsTarget; id: Id }) {
  const v = useEditor((s) => getActiveVariant(s.project));
  const coll: Record<Id, { price?: number; url?: string; paid?: boolean }> = target === 'furniture' ? v.furniture : target === 'countertop' ? v.countertops : target === 'point' ? v.points : target === 'opening' ? v.openings : target === 'heat' ? (v.heating ?? {}) : v.routes;
  const o = coll[id];
  if (!o) return null;
  const same = sameIds(target, id, v);
  const unit = target === 'route' ? 'за м' : target === 'heat' ? (v.heating?.[id]?.kind === 'mat' ? 'за м²' : 'за м') : target === 'countertop' ? 'за столешницу' : 'за шт.';
  const summary = [o.price !== undefined ? `${o.price.toLocaleString('ru-RU')} ₴` : o.url ? 'есть ссылка' : 'не задана', o.paid ? 'куплено' : ''].filter(Boolean).join(' · ');
  return (
    <Section title="Цена и ссылка (смета)" summary={summary} defaultOpen={false}>
      <label className="check est-paid-check" title="Только для сметы: итог «Куплено / Осталось купить»">
        <input type="checkbox" checked={!!o.paid} onChange={(e) => setGoodsPrice(target, [id], { paid: e.target.checked }, e.target.checked ? 'Куплено' : 'Не куплено')} /> Куплено (в смете — «Осталось купить» без него)
      </label>
      <PriceLinkFields
        price={o.price}
        url={o.url}
        unit={unit}
        same={same.length}
        onCommit={(patch, all) => setGoodsPrice(target, all ? same : [id], all ? { price: o.price, url: o.url } : patch, all ? 'Цена для всех таких' : 'Цена и ссылка')}
      />
    </Section>
  );
}

/** Только ссылка (материал отделки: цена — своим полем «за м² / за упаковку»). */
export function UrlField({ url, onCommit }: { url: string | undefined; onCommit: (url: string | undefined) => void }) {
  const [u, setU] = useState(url ?? '');
  useEffect(() => setU(url ?? ''), [url]);
  const href = safeUrl(url);
  return (
    <div className="price-link">
      <label className="field">
        <span className="field-label">Ссылка на товар</span>
        <input
          type="url"
          placeholder="https://магазин/товар"
          value={u}
          onChange={(e) => setU(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          onBlur={() => {
            const s = u.trim();
            if (s === (url ?? '')) return;
            if (s && !safeUrl(s)) {
              flash('Ссылка — адрес сайта, например https://shop.ua/…');
              return setU(url ?? '');
            }
            onCommit(s ? safeUrl(s)! : undefined);
          }}
        />
      </label>
      {href && (
        <a href={href} target="_blank" rel="noopener noreferrer" className="link-btn small" title={href}>
          Открыть: {urlHost(href)} ↗
        </a>
      )}
    </div>
  );
}

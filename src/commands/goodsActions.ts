// Цена и ссылка предмета для сметы (12.12.2026): мебель / техника / сантехника, столешницы, точки, трассы — с историей отмен.
// Пусто — не задано (поле удаляется, не 0). «Для всех таких» — тот же тип, название и размер (точки — тот же тип).
import { openingGoodsKey, sameKey, type GoodsTarget } from '../geometry/finish/estimateGoods';
import { getActiveVariant } from '../model/factory';
import type { Id, Variant } from '../model/types';
import { commitVariant, setSettings, useEditor } from '../store/editor';
import { estimateSettings } from '../model/estimateSettings';

export interface PriceLink {
  price?: number;
  url?: string;
  paid?: boolean;
}

const variant = () => getActiveVariant(useEditor.getState().project);

function patchOf<T extends PriceLink>(o: T, patch: PriceLink): T {
  const n: T = { ...o };
  if ('price' in patch) {
    if (patch.price === undefined) delete n.price;
    else n.price = patch.price;
  }
  if ('paid' in patch) {
    if (patch.paid) n.paid = true;
    else delete n.paid;
  }
  if ('url' in patch) {
    const u = patch.url?.trim();
    if (!u) delete n.url;
    else n.url = u;
  }
  return n;
}

const KEY: Record<GoodsTarget, 'furniture' | 'countertops' | 'points' | 'routes' | 'openings' | 'heating'> = {
  heat: 'heating',
  furniture: 'furniture',
  countertop: 'countertops',
  point: 'points',
  route: 'routes',
  opening: 'openings',
};

/** Записать цену и/или ссылку у предметов (одной правкой). */
export function setGoodsPrice(target: GoodsTarget, ids: Id[], patch: PriceLink, label = 'Цена и ссылка'): void {
  const v = variant();
  const k = KEY[target];
  const coll = { ...(v[k] as Record<Id, PriceLink>) };
  let changed = false;
  for (const id of ids) {
    const o = coll[id];
    if (!o) continue;
    coll[id] = patchOf(o, patch);
    changed = true;
  }
  if (changed) commitVariant(label, { ...v, [k]: coll } as Variant);
}

/** Такие же предметы варианта (вместе с самим): мебель — тип, название, размер; точка — тип; остальное — только он. */
export function sameIds(target: GoodsTarget, id: Id, v: Variant = variant()): Id[] {
  if (target === 'furniture') {
    const f = v.furniture[id];
    if (!f) return [id];
    const k = sameKey(f);
    return Object.values(v.furniture)
      .filter((x) => sameKey(x) === k)
      .map((x) => x.id);
  }
  if (target === 'opening') {
    const o = v.openings[id];
    if (!o) return [id];
    const k = openingGoodsKey(o);
    return Object.values(v.openings)
      .filter((x) => openingGoodsKey(x) === k)
      .map((x) => x.id);
  }
  if (target === 'point') {
    const p = v.points[id];
    if (!p) return [id];
    return Object.values(v.points)
      .filter((x) => x.type === p.type)
      .map((x) => x.id);
  }
  return [id];
}

// ───── смета мебели по деталям и плиты (14.12.2026) ─────

/** Настройки сметы (листы, фурнитура, плиты) — в настройках проекта, без истории отмен. */
export function setEstimateSettings(patch: Partial<import('../model/estimateSettings').EstimateSettings>): void {
  const s = useEditor.getState().project.settings;
  setSettings({ estimate: { ...estimateSettings(s), ...patch } });
}

/** Комплект фурнитуры у шкафов (с историей отмен). */
export function setHwKit(ids: Id[], kit: string): void {
  const v = variant();
  const furniture = { ...v.furniture };
  for (const id of ids) if (furniture[id]) furniture[id] = { ...furniture[id], hwKit: kit };
  commitVariant('Комплект фурнитуры', { ...v, furniture });
}

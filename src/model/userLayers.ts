// Свои слои пользователя («Кухня», «Декор», «Освещение-2»): мебель, столешницы, инженерные точки и трассы
// можно разложить по слоям, скрывать и блокировать их. Системные слои (стены, комнаты, размеры…) — отдельно.
import { uid } from './factory';
import type { Id, Project, UserLayer, Variant } from './types';

type Layered = { id: Id; layer?: Id };
export const LAYERED_KEYS = ['furniture', 'countertops', 'points', 'routes'] as const;
export type LayeredKey = (typeof LAYERED_KEYS)[number];

export function userLayer(p: Pick<Project, 'userLayers'>, id: Id | undefined): UserLayer | undefined {
  return id ? (p.userLayers ?? []).find((l) => l.id === id) : undefined;
}

/** Объект скрыт (его слой выключен). */
export const layerHidden = (p: Pick<Project, 'userLayers'>, o: Layered) => userLayer(p, o.layer)?.visible === false;
/** Объект заблокирован своим слоем. */
export const layerLocked = (p: Pick<Project, 'userLayers'>, o: Layered) => !!userLayer(p, o.layer)?.locked;

const cache = new WeakMap<Variant, { key: string; v: Variant }>();

/** Вариант без объектов скрытых слоёв (для отрисовки, 3D, выбора мышью). */
export function visibleVariant(v: Variant, p: Pick<Project, 'userLayers'>): Variant {
  const hidden = (p.userLayers ?? []).filter((l) => !l.visible).map((l) => l.id);
  if (!hidden.length) return v;
  const key = hidden.join(',');
  const hit = cache.get(v);
  if (hit && hit.key === key) return hit.v;
  const hs = new Set(hidden);
  const out: Variant = { ...v };
  for (const k of LAYERED_KEYS) {
    const src = (v[k] ?? {}) as Record<Id, Layered>;
    (out as unknown as Record<string, unknown>)[k] = Object.fromEntries(Object.entries(src).filter(([, o]) => !o.layer || !hs.has(o.layer)));
  }
  cache.set(v, { key, v: out });
  return out;
}

/** Новые объекты (которых не было в before) кладутся в активный слой. */
export function assignNewToLayer(before: Variant, after: Variant, layerId: Id | null): Variant {
  if (!layerId) return after;
  let out = after;
  for (const k of LAYERED_KEYS) {
    const prev = (before[k] ?? {}) as Record<Id, Layered>;
    const cur = (after[k] ?? {}) as Record<Id, Layered>;
    const fresh = Object.keys(cur).filter((id) => !prev[id] && !cur[id].layer);
    if (!fresh.length) continue;
    const next = { ...cur };
    for (const id of fresh) next[id] = { ...cur[id], layer: layerId };
    out = { ...out, [k]: next };
  }
  return out;
}

/** Сколько объектов в слое (в варианте). */
export function layerCount(v: Variant, layerId: Id): number {
  return LAYERED_KEYS.reduce((s, k) => s + Object.values((v[k] ?? {}) as Record<Id, Layered>).filter((o) => o.layer === layerId).length, 0);
}

/** Копия слоя: новый слой и копии его объектов (новые id) во всех вариантах. */
export function copyLayer(p: Project, layerId: Id): { project: Project; id: Id } | null {
  const l = userLayer(p, layerId);
  if (!l) return null;
  const id = uid();
  const variants = p.variants.map((v) => {
    let out = v;
    for (const k of LAYERED_KEYS) {
      const src = (v[k] ?? {}) as Record<Id, Layered & { host?: unknown }>;
      const add: Record<Id, Layered> = {};
      for (const o of Object.values(src)) {
        if (o.layer !== layerId) continue;
        const nid = uid();
        const { host: _h, ...rest } = o;
        void _h;
        add[nid] = { ...rest, id: nid, layer: id };
      }
      if (Object.keys(add).length) out = { ...out, [k]: { ...src, ...add } };
    }
    return out;
  });
  return { project: { ...p, variants, userLayers: [...(p.userLayers ?? []), { ...l, id, name: `${l.name} — копия` }] }, id };
}

/** Удалить слой вместе с его объектами (во всех вариантах). */
export function deleteLayer(p: Project, layerId: Id): Project {
  const variants = p.variants.map((v) => {
    let out = v;
    for (const k of LAYERED_KEYS) {
      const src = (v[k] ?? {}) as Record<Id, Layered>;
      if (!Object.values(src).some((o) => o.layer === layerId)) continue;
      out = { ...out, [k]: Object.fromEntries(Object.entries(src).filter(([, o]) => o.layer !== layerId)) };
    }
    return out;
  });
  return { ...p, variants, userLayers: (p.userLayers ?? []).filter((l) => l.id !== layerId) };
}

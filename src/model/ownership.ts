// Купленная мебель и защита от пересборки (ТЗ «Умная кухня», этап 1). Три независимых признака предмета:
// принадлежность (`bought`), состояние сборки (`assembly`, только у купленного), размещение (на плане — в `variant.furniture`,
// не размещён — в `variant.unplaced`); плюс намерение (`intent`). Без React и стора.
import { hasCustomConstruction } from './cabinetPresets';
import type { FurnitureItem, Id, Variant } from './types';

/**
 * Купленная мебель выключена (решение 11.12.2026): отметка «Уже куплен», «Моя кухонная мебель», учёт купленного в мастере кухни,
 * защита при пересборке и вопрос при удалении скрыты; при открытии проекта отметки снимаются, не размещённое удаляется
 * (`withoutPurchases`). Код оставлен — включается `purchases.on = true` (так делают тесты прежней функции).
 */
export const purchases = { on: false };

/**
 * Проект при открытии, пока купленная мебель выключена: у предметов снимаются «куплен», состояние сборки и намерение;
 * не размещённая купленная мебель («Моя кухонная мебель») удаляется. Предметы на плане остаются обычной мебелью.
 */
export function withoutPurchases(v: Variant): Variant {
  if (purchases.on) return v;
  const marked = Object.values(v.furniture).some((f) => f.bought !== undefined || f.assembly !== undefined || f.intent !== undefined);
  if (!marked && !v.unplaced) return v;
  const furniture = marked
    ? Object.fromEntries(
        Object.entries(v.furniture).map(([id, f]) => {
          const { bought: _b, assembly: _a, intent: _i, ...rest } = f;
          return [id, rest as FurnitureItem];
        }),
      )
    : v.furniture;
  const { unplaced: _u, ...rest } = v;
  return { ...rest, furniture };
}

/** Предмет считается купленным (только при включённой функции). */
export const isBought = (f: Pick<FurnitureItem, 'bought'> | undefined | null): boolean => purchases.on && !!f?.bought;

export type Assembly = 'packed' | 'assembled' | 'installed';
export type Intent = 'use' | 'undecided';

export const ASSEMBLY_NAMES: Record<Assembly, string> = { packed: 'В упаковке', assembled: 'Собран', installed: 'Установлен' };
export const INTENT_NAMES: Record<Intent, string> = { use: 'Использовать', undecided: 'Пока не решено' };

/** Поля, которые не говорят о ручной настройке: положение, имя, слой, связи, признаки покупки. */
const SIG_SKIP = new Set(['paid', 'hwKit', 'price', 'url', 'id', 'x', 'y', 'rotation', 'name', 'layer', 'host', 'linkedId', 'kitchenSig', 'bought', 'assembly', 'intent', 'photo', 'kitchenLock']);

function stable(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(stable).join(',')}]`;
  if (x && typeof x === 'object')
    return `{${Object.keys(x as object)
      .filter((k) => (x as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${k}:${stable((x as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  return typeof x === 'number' ? String(Math.round(x * 100) / 100) : JSON.stringify(x);
}

/** Отпечаток конструкции и размеров предмета (без положения) — по нему видно ручные правки после сборки. */
export function furnitureSig(f: FurnitureItem): string {
  const o: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(f)) if (!SIG_SKIP.has(k)) o[k] = val;
  const s = stable(o);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Предмет кухни со снимком сборки. */
export function withKitchenSig(f: FurnitureItem): FurnitureItem {
  return { ...f, kitchenSig: furnitureSig(f) };
}

/**
 * Изменён вручную после сборки: отпечаток не совпадает со снимком. Старые кухни без снимка — по явным признакам
 * (размеры заданы вручную, своя конструкция, свои данные техники или обрамления).
 */
export function isCustomized(f: FurnitureItem): boolean {
  if (f.kitchenSig) return furnitureSig(f) !== f.kitchenSig;
  return !!(f.dimensionOverrides?.length || (f.cabinet && hasCustomConstruction(f.type, f.cabinet)) || f.install || f.fridgeFit);
}

export type ProtectReason = 'bought' | 'installed' | 'custom' | 'locked';
export const PROTECT_NAMES: Record<ProtectReason, string> = { bought: 'куплен', installed: 'установлен', custom: 'изменён вручную', locked: 'закреплён' };

/** Что закреплено у модуля кухни (§29): положение, размеры, конструкция — отдельно. */
export interface KitchenLock {
  position?: boolean;
  dimensions?: boolean;
  configuration?: boolean;
}
export const LOCK_NAMES: Record<keyof KitchenLock, string> = { position: 'Положение', dimensions: 'Размеры', configuration: 'Конструкция' };
export const isLocked = (f: Pick<FurnitureItem, 'kitchenLock'>): boolean => !!(f.kitchenLock?.position || f.kitchenLock?.dimensions || f.kitchenLock?.configuration);

/** Почему предмет нельзя молча заменить или удалить при пересборке; пусто — обычный модуль сборки. */
export function protectReasons(f: FurnitureItem): ProtectReason[] {
  const r: ProtectReason[] = [];
  if (isBought(f)) r.push('bought');
  if (isBought(f) && f.assembly === 'installed') r.push('installed');
  if (isCustomized(f)) r.push('custom');
  if (f.kitchenLock?.position) r.push('locked');
  return r;
}

/**
 * Решение по защищённому предмету при пересборке: оставить на месте (новые модули — вокруг него), убрать с плана в «Мою мебель»
 * (только купленный), заменить новым модулем (удалить; купленный так не убирается).
 */
export type KeepChoice = 'keep' | 'unplace' | 'replace';

export function keepChoicesFor(f: FurnitureItem): KeepChoice[] {
  return isBought(f) ? ['keep', 'unplace'] : ['keep', 'replace'];
}

/** Остаётся на месте при пересборке: защищён и решение «оставить» (по умолчанию). */
export function keptInRebuild(f: FurnitureItem, choice: KeepChoice | undefined): boolean {
  if (!protectReasons(f).length) return false;
  if (f.kitchenLock?.position) return true; // закреплённое положение — только на месте
  // купленный не заменяется: либо остаётся, либо уходит в «Мою мебель»
  return isBought(f) ? choice !== 'unplace' : (choice ?? 'keep') !== 'replace';
}

export const KEEP_NAMES: Record<KeepChoice, string> = { keep: 'Оставить на месте', unplace: 'Убрать с плана', replace: 'Заменить новым' };

/** Подпись «Название 600 мм» (ширина — если её нет в названии). */
export function withWidth(f: Pick<FurnitureItem, 'name' | 'width'>): string {
  const w = String(Math.round(f.width));
  return new RegExp(`(^|\\D)${w}(\\D|$)`).test(f.name) ? f.name : `${f.name} ${w} мм`;
}

/** Купленная мебель варианта: на плане и не размещённая. */
export function boughtItems(v: Pick<Variant, 'furniture' | 'unplaced'>): { item: FurnitureItem; placed: boolean }[] {
  if (!purchases.on) return [];
  return [
    ...Object.values(v.furniture)
      .filter((f) => isBought(f) && !f.host)
      .map((item) => ({ item, placed: true })),
    ...Object.values(v.unplaced ?? {}).map((item) => ({ item, placed: false })),
  ];
}

/** Убрать предметы с плана в «Мою мебель» (только купленные; связи с кухней и столешницами снимаются). */
export function unplaceItems(v: Variant, ids: Id[]): Variant {
  const furniture = { ...v.furniture };
  const unplaced = { ...(v.unplaced ?? {}) };
  const moved = new Set<Id>();
  for (const id of ids) {
    const f = furniture[id];
    if (!isBought(f)) continue;
    delete furniture[id];
    const { host: _h, ...rest } = f;
    void _h;
    unplaced[id] = rest;
    moved.add(id);
  }
  if (!moved.size) return v;
  // встроенная в убранный шкаф техника — остаётся на плане свободной
  for (const f of Object.values(furniture)) if (f.host && moved.has(f.host.cabinetId)) furniture[f.id] = { ...f, host: undefined };
  const kitchens = v.kitchens
    ? Object.fromEntries(
        Object.entries(v.kitchens)
          .map(([k, g]) => [k, { ...g, furniture: g.furniture.filter((x) => !moved.has(x)), corners: g.corners.filter((x) => !moved.has(x)) }] as const)
          .filter(([, g]) => g.furniture.length + g.corners.length > 0),
      )
    : undefined;
  let countertops = v.countertops;
  for (const ct of Object.values(v.countertops))
    if (ct.source?.items.some((x) => moved.has(x))) countertops = { ...countertops, [ct.id]: { ...ct, source: { ...ct.source, items: ct.source.items.filter((x) => !moved.has(x)) } } };
  return { ...v, furniture, unplaced, countertops, kitchens: kitchens && Object.keys(kitchens).length ? kitchens : undefined };
}

/** Вернуть не размещённый предмет на план (в точку at, если задана). */
export function placeUnplaced(v: Variant, id: Id, at?: { x: number; y: number }): Variant {
  const f = v.unplaced?.[id];
  if (!f) return v;
  const unplaced = { ...v.unplaced };
  delete unplaced[id];
  return { ...v, unplaced: Object.keys(unplaced).length ? unplaced : undefined, furniture: { ...v.furniture, [id]: { ...f, ...(at ?? {}) } } };
}

/** Удалить не размещённый предмет насовсем. */
export function deleteUnplaced(v: Variant, id: Id): Variant {
  if (!v.unplaced?.[id]) return v;
  const unplaced = { ...v.unplaced };
  delete unplaced[id];
  return { ...v, unplaced: Object.keys(unplaced).length ? unplaced : undefined };
}

// Связь светильников с выключателями (ТЗ v2 §11: «выключатель — … связь со светом; свет — … управление»).
// Связь хранится у светильника: EngPoint.control = [{ switchId, key }] — какой выключатель и какая клавиша им управляют
// (у проходных — два выключателя). Чистые функции: Variant → Variant.
import { pointPos } from './eng';
import { pointType } from './engCatalog';
import { keySlots, movedKeys, pointName, socketsOf } from './socketBlock';
import type { EngPoint, Id, LightLink, Variant } from './types';

/** Выключатель — и отдельный, и в общей рамке с розетками (22.12.2026). */
export const isSwitch = (p: Pick<EngPoint, 'type' | 'sockets'> | undefined): boolean => !!p && keySlots(p).length > 0;
export const isLight = (p: Pick<EngPoint, 'type'> | undefined): boolean => !!p && pointType(p.type)?.category === 'Освещение';
/** Приборы, которые тоже включают с выключателя: вытяжка, вентилятор, вывод под прибор. */
const DEVICE_NAMES: Record<string, string> = {
  outHood: 'Вытяжка',
  fan: 'Вентилятор',
  ac: 'Кондиционер',
  outBoiler: 'Бойлер',
  outOven: 'Духовка',
  outHob: 'Варочная панель',
  outDishwasher: 'Посудомойка',
  outWasher: 'Стиральная машина',
  output: 'Вывод кабеля',
  lightStrip: 'Подсветка',
};
/** Можно включать клавишей: светильник или прибор. */
export const isControlled = (p: Pick<EngPoint, 'type'> | undefined): boolean => isLight(p) || (!!p && p.type in DEVICE_NAMES);
/** Коротко, что это: своя подпись, «Вытяжка», «Подсветка», «Точечный светильник». */
export const targetName = (p: Pick<EngPoint, 'type' | 'label' | 'appliance'>): string => p.label || p.appliance || DEVICE_NAMES[p.type] || pointType(p.type)?.name || 'Светильник';

/** Сколько клавиш у выключателя (в рамке — у всех вместе, по порядку гнёзд). */
export const switchKeys = (p: Pick<EngPoint, 'type' | 'sockets'>): number => keySlots(p).length || 1;
/** «клавиша 2», в рамке из нескольких гнёзд — «клавиша 2 (гнездо 3)». */
export function keyName(p: Pick<EngPoint, 'type' | 'sockets'>, key: number): string {
  const slot = keySlots(p).find((k) => k.key === key);
  return `клавиша ${key}${slot && (socketsOf(p)?.length ?? 1) > 1 ? ` (гнездо ${slot.post + 1})` : ''}`;
}
/** Проходной ли выключатель под этой клавишей. */
export const isPassKey = (p: Pick<EngPoint, 'type' | 'sockets'> | undefined, key: number): boolean => !!p && keySlots(p).find((k) => k.key === key)?.module === 'switchPass';

/** Мастер-клавиша: гасит весь свет сразу, светильники к ней не привязывают. */
export const isMasterKey = (p: Pick<EngPoint, 'type' | 'sockets'> | undefined, key: number): boolean => !!p && keySlots(p).find((k) => k.key === key)?.module === 'master';
/** Клавиши, к которым привязывают свет (все, кроме мастера). */
export const linkKeys = (p: Pick<EngPoint, 'type' | 'sockets'>): number[] => keySlots(p).flatMap((k) => (k.module === 'master' ? [] : [k.key]));
/** Что гасит мастер-выключатель: все светильники, кроме исключённых. */
export const masterLights = (v: Variant, sw: EngPoint): EngPoint[] => Object.values(v.points).filter((p) => isLight(p) && !sw.masterSkip?.includes(p.id));

/** В светильнике может быть несколько ламп — их можно разделить между клавишами. */
export const canSplit = (p: EngPoint): boolean => isLight(p) && p.type !== 'lightSpot';
/** «3 лампы», «5 ламп». */
export const lampsText = (n: number): string => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'лампа' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'лампы' : 'ламп'}`;
/** Сколько ламп светильника включает эта клавиша; null — весь светильник. */
export const lampShare = (p: EngPoint, switchId: Id, key: number): number | null => p.control?.find((c) => c.switchId === switchId && c.key === key)?.lamps ?? null;

/** n ламп на k клавиш поровну, лишние — первым. */
const spread = (n: number, k: number): number[] => Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));

/**
 * Светильник с новыми связями: без повторов; у выключателя осталась одна клавиша — она включает весь светильник;
 * лампы убранной клавиши переходят к первой оставшейся.
 */
function withControl(p: EngPoint, control: LightLink[]): EngPoint {
  const out: LightLink[] = [];
  for (const c of control) {
    const i = out.findIndex((x) => x.switchId === c.switchId && x.key === c.key);
    if (i < 0) out.push(c);
    else if (c.lamps) out[i] = { ...out[i], lamps: (out[i].lamps ?? 0) + c.lamps };
  }
  for (const id of new Set(out.map((c) => c.switchId))) {
    const own = out.flatMap((c, i) => (c.switchId === id && c.lamps !== undefined ? [i] : []));
    if (!own.length) continue;
    const [first] = own;
    if (own.length === 1) out[first] = { switchId: id, key: out[first].key };
    else out[first] = { ...out[first], lamps: Math.max(1, out[first].lamps! + (p.lamps ?? 0) - own.reduce((s, i) => s + out[i].lamps!, 0)) };
  }
  return { ...p, control: out.length ? out : undefined };
}
const put = (v: Variant, p: EngPoint): Variant => ({ ...v, points: { ...v.points, [p.id]: p } });
const linksTo = (p: EngPoint | undefined, switchId: Id): LightLink[] => p?.control?.filter((c) => c.switchId === switchId) ?? [];

/** Светильник уже на другой клавише этого выключателя — разделить его лампы поровну и между новой; иначе — обычная связь. */
export function splitLight(v: Variant, switchId: Id, lightId: Id, key: number): Variant {
  const p = v.points[lightId];
  const mine = linksTo(p, switchId);
  if (!mine.length || !canSplit(p)) return linkLights(v, switchId, [lightId], key);
  if (mine.some((c) => c.key === key) || isMasterKey(v.points[switchId], key)) return v;
  const list = [...mine, { switchId, key }].sort((a, b) => a.key - b.key);
  const lamps = Math.max(p.lamps ?? 0, list.length);
  const n = spread(lamps, list.length);
  return put(v, withControl({ ...p, lamps }, [...p.control!.filter((c) => c.switchId !== switchId), ...list.map((c, i) => ({ ...c, lamps: n[i] }))]));
}

/** Сколько ламп включает клавиша; остальные делят прочие клавиши этого выключателя. */
export function setLampShare(v: Variant, lightId: Id, switchId: Id, key: number, share: number): Variant {
  const p = v.points[lightId];
  const others = linksTo(p, switchId).length - 1;
  if (others < 1 || !p.lamps) return v;
  const n = Math.max(1, Math.min(p.lamps - others, Math.round(share)));
  const rest = spread(p.lamps - n, others);
  return put(
    v,
    withControl(
      p,
      p.control!.map((c) => (c.switchId !== switchId ? c : { ...c, lamps: c.key === key ? n : rest.shift()! })),
    ),
  );
}

/** Сколько всего ламп в светильнике; доли клавиш — поровну заново. */
export function setLamps(v: Variant, lightId: Id, count: number): Variant {
  const p = v.points[lightId];
  if (!p) return v;
  const parts = new Map<Id, number>();
  for (const c of p.control ?? []) if (c.lamps !== undefined) parts.set(c.switchId, (parts.get(c.switchId) ?? 0) + 1);
  const lamps = Math.max(1, ...parts.values(), Math.round(count));
  const shares = new Map([...parts].map(([id, k]) => [id, spread(lamps, k)]));
  return put(
    v,
    withControl(
      { ...p, lamps },
      (p.control ?? []).map((c) => (c.lamps === undefined ? c : { ...c, lamps: shares.get(c.switchId)!.shift()! })),
    ),
  );
}

/** Перенести светильник на другую клавишу того же выключателя. */
export function moveKey(v: Variant, lightId: Id, switchId: Id, from: number, to: number): Variant {
  const p = v.points[lightId];
  if (!p?.control || from === to || isMasterKey(v.points[switchId], to)) return v;
  return put(
    v,
    withControl(
      p,
      p.control.map((c) => (c.switchId === switchId && c.key === from ? { ...c, key: to } : c)),
    ),
  );
}

/** Рамку выключателя перебрали (`from` — прежние гнёзда на новых местах): свет остаётся за своими клавишами, у убранных — без связи. */
export function followKeys(v: Variant, id: Id, before: EngPoint, from: (number | null)[]): Variant {
  const map = movedKeys(before, v.points[id], from);
  const points = { ...v.points };
  // свои подписи клавиш переезжают вместе с ними
  if (before.keyLabels) {
    const own = Object.entries(before.keyLabels).flatMap(([k, text]) => (map.has(Number(k)) ? [[map.get(Number(k))!, text] as const] : []));
    points[id] = { ...points[id], keyLabels: own.length ? Object.fromEntries(own) : undefined };
  }
  for (const p of Object.values(v.points)) {
    if (!p.control?.some((c) => c.switchId === id)) continue;
    const control = p.control.flatMap((c) => (c.switchId !== id ? [c] : map.has(c.key) && !isMasterKey(v.points[id], map.get(c.key)!) ? [{ ...c, key: map.get(c.key)! }] : []));
    points[p.id] = withControl(p, control);
  }
  return { ...v, points };
}

/** Светильники и приборы, которыми управляет выключатель (по клавише или все). */
export function lightsOf(v: Variant, switchId: Id, key?: number): EngPoint[] {
  return Object.values(v.points).filter((p) => isControlled(p) && p.control?.some((c) => c.switchId === switchId && (key === undefined || c.key === key)));
}

/** Что включает клавиша: своя подпись, иначе — привязанные светильники («Люстра, Точечный светильник ×3»); пусто — ничего. */
export function keyText(v: Variant, sw: EngPoint, key: number): string {
  const own = sw.keyLabels?.[key];
  if (isMasterKey(sw, key)) return own || 'Весь свет';
  if (own) {
    // своя подпись; клавиша включает часть ламп — ещё и сколько
    const part = lightsOf(v, sw.id, key).map((l) => lampShare(l, sw.id, key));
    return part.length && part.every((n) => n) ? `${own}, ${lampsText(part.reduce<number>((s, n) => s + n!, 0))}` : own;
  }
  const names = new Map<string, number>();
  for (const l of lightsOf(v, sw.id, key)) {
    const part = lampShare(l, sw.id, key);
    const n = part ? `${targetName(l)}, ${lampsText(part)} из ${l.lamps}` : targetName(l);
    names.set(n, (names.get(n) ?? 0) + 1);
  }
  return [...names].map(([n, k]) => (k > 1 ? `${n} ×${k}` : n)).join(', ');
}

/** Подпись клавиши, к которой ничего не подключено: на чертеже её не пишем — видна в свойствах. */
export const KEY_OFF = 'Не подключена';

/** Подписи клавиш для плана и развёртки: «1 — Люстра»; у одной клавиши — без номера. Неподписанные пропускаются (all — «не указано»). */
export function keyLines(v: Variant, sw: EngPoint, all = false): string[] {
  const keys = keySlots(sw);
  return keys.flatMap(({ key }) => {
    const own = keyText(v, sw, key);
    const t = all ? own || 'не указано' : own === KEY_OFF ? '' : own;
    return t ? [keys.length > 1 ? `${key} — ${t}` : t] : [];
  });
}

/** Привязать светильники к клавише выключателя (прежняя связь с этим же выключателем заменяется). */
export function linkLights(v: Variant, switchId: Id, lightIds: Id[], key = 1): Variant {
  const sw = v.points[switchId];
  if (!isSwitch(sw)) return v;
  const k = Math.max(1, Math.min(switchKeys(sw), key));
  if (isMasterKey(sw, k)) return v;
  const points = { ...v.points };
  for (const id of lightIds) {
    const p = points[id];
    if (!isControlled(p)) continue;
    const rest = (p.control ?? []).filter((c) => c.switchId !== switchId);
    points[id] = { ...p, control: [...rest, { switchId, key: k }] };
  }
  return { ...v, points };
}

/** Снять связь светильника с выключателем (без switchId — со всеми; key — только с этой клавишей). */
export function unlinkLight(v: Variant, lightId: Id, switchId?: Id, key?: number): Variant {
  const p = v.points[lightId];
  if (!p?.control) return v;
  const control = switchId ? p.control.filter((c) => c.switchId !== switchId || (key !== undefined && c.key !== key)) : [];
  return put(v, withControl(p, control));
}

/** Связи с удалёнными выключателями и клавишами, которых у выключателя больше нет, — убрать / подогнать. */
export function cleanLightLinks(v: Variant): Variant {
  let points: Record<Id, EngPoint> | null = null;
  for (const p of Object.values(v.points)) {
    if (!p.control) continue;
    const next = p.control
      .filter((c) => isSwitch(v.points[c.switchId]))
      .map((c) => {
        const n = switchKeys(v.points[c.switchId]);
        return c.key > n ? { ...c, key: n } : c;
      })
      .filter((c) => !isMasterKey(v.points[c.switchId], c.key));
    const same = next.length === p.control.length && next.every((c, i) => c.key === p.control![i].key);
    if (same) continue;
    points ??= { ...v.points };
    points[p.id] = withControl(p, next);
  }
  return points ? { ...v, points } : v;
}

/** Выключатели по удалённости от точки (ближние — первыми). */
export function switchesNear(v: Variant, p: EngPoint): { sw: EngPoint; dist: number }[] {
  const a = pointPos(v, p);
  return Object.values(v.points)
    .filter(isSwitch)
    .map((sw) => {
      const b = pointPos(v, sw);
      return { sw, dist: Math.hypot(a.x - b.x, a.y - b.y) };
    })
    .sort((x, y) => x.dist - y.dist);
}

/** Что можно включить с этого выключателя — светильники и приборы, ближние первыми; уже привязанные — нет (с key — светильник другой клавиши есть: его лампы можно разделить). */
export function targetsNear(v: Variant, sw: EngPoint, key?: number): { p: EngPoint; dist: number }[] {
  const a = pointPos(v, sw);
  return Object.values(v.points)
    .filter((p) => isControlled(p) && !p.control?.some((c) => c.switchId === sw.id && (key === undefined || c.key === key || !canSplit(p))))
    .map((p) => {
      const b = pointPos(v, p);
      return { p, dist: Math.hypot(a.x - b.x, a.y - b.y) };
    })
    .sort((x, y) => x.dist - y.dist);
}

/** Проверки связей: проходной без пары, светильник без выключателя (если связи уже начали задавать). */
export function lightLinkIssues(v: Variant): { key: string; message: string; ids: Id[] }[] {
  const out: { key: string; message: string; ids: Id[] }[] = [];
  const lights = Object.values(v.points).filter(isLight);
  const anyLinked = lights.some((p) => p.control?.length);
  for (const p of lights) {
    const ctl = p.control ?? [];
    const name = p.label || pointType(p.type)?.name || 'Светильник';
    if (!ctl.length) {
      if (anyLinked) out.push({ key: `light-free-${p.id}`, message: `${name}: не привязан к выключателю`, ids: [p.id] });
      continue;
    }
    const pass = ctl.filter((c) => isPassKey(v.points[c.switchId], c.key));
    if (pass.length === 1) out.push({ key: `light-pass-${p.id}`, message: `${name}: проходной выключатель работает в паре — привяжите второй проходной`, ids: [p.id, pass[0].switchId] });
  }
  return out;
}

/** Подпись выключателя для списков: «Выключатель двухклавишный · клавиша 2». */
export function switchName(sw: EngPoint, key?: number): string {
  const base = sw.label || pointName(sw);
  return key && switchKeys(sw) > 1 ? `${base} · ${keyName(sw, key)}` : base;
}

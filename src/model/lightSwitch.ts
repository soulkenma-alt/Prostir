// Связь светильников с выключателями (ТЗ v2 §11: «выключатель — … связь со светом; свет — … управление»).
// Связь хранится у светильника: EngPoint.control = [{ switchId, key }] — какой выключатель и какая клавиша им управляют
// (у проходных — два выключателя). Чистые функции: Variant → Variant.
import { pointPos } from './eng';
import { pointType } from './engCatalog';
import type { EngPoint, Id, Variant } from './types';

const SWITCH_KEYS: Record<string, number> = { switch1: 1, switch2: 2, switchPass: 1, dimmer: 1 };

export const isSwitch = (p: Pick<EngPoint, 'type'> | undefined): boolean => !!p && p.type in SWITCH_KEYS;
export const isLight = (p: Pick<EngPoint, 'type'> | undefined): boolean => !!p && pointType(p.type)?.category === 'Освещение';
/** Сколько клавиш у выключателя. */
export const switchKeys = (p: Pick<EngPoint, 'type'>): number => SWITCH_KEYS[p.type] ?? 1;

/** Светильники, которыми управляет выключатель (по клавише или все). */
export function lightsOf(v: Variant, switchId: Id, key?: number): EngPoint[] {
  return Object.values(v.points).filter((p) => isLight(p) && p.control?.some((c) => c.switchId === switchId && (key === undefined || c.key === key)));
}

/** Привязать светильники к клавише выключателя (прежняя связь с этим же выключателем заменяется). */
export function linkLights(v: Variant, switchId: Id, lightIds: Id[], key = 1): Variant {
  const sw = v.points[switchId];
  if (!isSwitch(sw)) return v;
  const k = Math.max(1, Math.min(switchKeys(sw), key));
  const points = { ...v.points };
  for (const id of lightIds) {
    const p = points[id];
    if (!isLight(p)) continue;
    const rest = (p.control ?? []).filter((c) => c.switchId !== switchId);
    points[id] = { ...p, control: [...rest, { switchId, key: k }] };
  }
  return { ...v, points };
}

/** Снять связь светильника с выключателем (без switchId — со всеми). */
export function unlinkLight(v: Variant, lightId: Id, switchId?: Id): Variant {
  const p = v.points[lightId];
  if (!p?.control) return v;
  const control = switchId ? p.control.filter((c) => c.switchId !== switchId) : [];
  return { ...v, points: { ...v.points, [lightId]: { ...p, control: control.length ? control : undefined } } };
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
      });
    const same = next.length === p.control.length && next.every((c, i) => c.key === p.control![i].key);
    if (same) continue;
    points ??= { ...v.points };
    points[p.id] = { ...p, control: next.length ? next : undefined };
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
    const pass = ctl.filter((c) => v.points[c.switchId]?.type === 'switchPass');
    if (pass.length === 1) out.push({ key: `light-pass-${p.id}`, message: `${name}: проходной выключатель работает в паре — привяжите второй проходной`, ids: [p.id, pass[0].switchId] });
  }
  return out;
}

/** Подпись выключателя для списков: «Выключатель двухклавишный · клавиша 2». */
export function switchName(sw: EngPoint, key?: number): string {
  const base = sw.label || pointType(sw.type)?.name || 'Выключатель';
  return key && switchKeys(sw) > 1 ? `${base} · клавиша ${key}` : base;
}

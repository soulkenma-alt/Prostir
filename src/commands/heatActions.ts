// Действия с тёплым полом: зона по комнате или по контуру, правка параметров, удаление.
import { defaultHeatPower, HEAT_DEFAULTS, heatRoom, WATER } from '../geometry/eng/heating';
import { addGroup, updateGroup } from '../model/eng';
import { getActiveVariant, uid } from '../model/factory';
import type { HeatZone, Id, Point, Variant } from '../model/types';
import { commitVariant, flash, setSelection, useEditor } from '../store/editor';

const v = () => getActiveVariant(useEditor.getState().project);

/** Слой «Тёплый пол» скрыт или заблокирован — правка запрещена. */
export function heatLocked(): boolean {
  const l = useEditor.getState().project.layers.heating;
  if (l.locked || !l.visible) {
    flash('Слой «Тёплый пол» скрыт или заблокирован');
    return true;
  }
  return false;
}

const withZones = (variant: Variant, heating: Record<Id, HeatZone>): Variant => ({ ...variant, heating });

/** Новая зона в комнате под точкой at (контур — свой или вся свободная площадь). Терморегулятор — ближайший в комнате. */
export function addHeatZone(at: Point, contour?: Point[]): Id | null {
  if (heatLocked()) return null;
  const variant = v();
  const room = heatRoom(variant, { at });
  if (!room) {
    flash('Тёплый пол ставится внутри комнаты');
    return null;
  }
  const t = useEditor.getState().heatTemplate;
  const thermo = Object.values(variant.points).find((p) => p.type === 'thermostat' && heatRoom(variant, { at: p }) === room);
  const z: HeatZone = {
    id: uid(),
    at,
    ...HEAT_DEFAULTS,
    kind: t.kind,
    power: t.kind === 'water' ? WATER.power : defaultHeatPower(room.type),
    ...(contour ? { contour } : {}),
    ...(thermo ? { thermostatId: thermo.id, ...(thermo.groupId ? { groupId: thermo.groupId } : {}) } : {}),
  };
  commitVariant('Тёплый пол', withZones(variant, { ...(variant.heating ?? {}), [z.id]: z }));
  setSelection({ kind: 'heat', id: z.id });
  return z.id;
}

export function updateHeatZone(id: Id, patch: Partial<HeatZone>, label = 'Тёплый пол'): void {
  if (heatLocked()) return;
  const variant = v();
  const z = variant.heating?.[id];
  if (!z) return;
  const next: HeatZone = { ...z, ...patch };
  // undefined в патче — поле убрать (своё значение → «авто»)
  for (const k of Object.keys(patch) as (keyof HeatZone)[]) if (patch[k] === undefined) delete next[k];
  commitVariant(label, withZones(variant, { ...variant.heating, [id]: next }));
}

/** Кабель, маты или вода: мощность на м² у них разная — обычная для нового вида. */
export function setHeatKind(id: Id, kind: HeatZone['kind']): void {
  const variant = v();
  const z = variant.heating?.[id];
  if (!z || z.kind === kind) return;
  const room = heatRoom(variant, z);
  const water = (z.kind === 'water') !== (kind === 'water');
  updateHeatZone(
    id,
    { kind, step: undefined, ...(water ? { power: kind === 'water' ? WATER.power : defaultHeatPower(room?.type) } : {}), ...(kind === 'water' ? { groupId: undefined } : {}) },
    { cable: 'Тёплый пол: кабель', mat: 'Тёплый пол: маты', water: 'Тёплый пол: вода' }[kind],
  );
}

export function deleteHeatZone(id: Id): void {
  if (heatLocked()) return;
  const variant = v();
  if (!variant.heating?.[id]) return;
  const { [id]: _gone, ...rest } = variant.heating;
  commitVariant('Удалить тёплый пол', withZones(variant, rest));
  setSelection({ kind: 'none' });
}

/** Новая группа щитка для тёплого пола: автомат 16 А, УЗО 30 мА; зона подключается к ней (одно действие). */
export function newHeatGroup(zoneId: Id): void {
  if (heatLocked()) return;
  const variant = v();
  const z = variant.heating?.[zoneId];
  if (!z) return;
  const r = addGroup(variant, 'Тёплый пол');
  let next = updateGroup(r.variant, r.id, { breaker: 16, rcd: 30, cable: 2.5 });
  next = withZones(next, { ...next.heating, [zoneId]: { ...z, groupId: r.id } });
  commitVariant('Группа тёплого пола', next);
}

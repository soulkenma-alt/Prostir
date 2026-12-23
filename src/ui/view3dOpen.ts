// Что открывает кнопка «Открыть дверцы мебели» (23.12.2026): у выбранного — если там есть что открыть, иначе у всей мебели.
// Кого открыли, запоминается в момент нажатия: щелчок по другому предмету уже открытое не закрывает.
import { cabinetOf } from '../model/cabinet';
import { catalogEntry } from '../model/catalog';
import type { Id, Variant } from '../model/types';
import { openingZones } from '../geometry/furniture/cabinetZones';
import { hasOpenStates } from '../geometry/furniture/openStates';
import { isBox } from '../model/pointLook';

const DOORS = new Set(['fridge', 'dishwasher', 'washer', 'dryer', 'stove', 'oven', 'microwave']);

/** Выбранное, у чего открываются дверцы или ящики: мебель, шкафы счётчиков, щиты, люки. */
export function openable(v: Variant, ids: Id[]): Id[] {
  // встроенный холодильник закрыт фасадом: открываются двери его шкафа
  const own = ids.map((id) => {
    const f = v.furniture[id];
    return f?.host && f.type === 'fridgeUnitBuiltIn' ? f.host.cabinetId : id;
  });
  return [...new Set(own)].filter((id) => {
    const f = v.furniture[id];
    if (!f) return !!v.points?.[id] && isBox(v.points[id].type);
    const c = cabinetOf(f);
    return c ? openingZones(f, c).length > 0 : DOORS.has(catalogEntry(f.type)?.symbol ?? '') || hasOpenStates(f);
  });
}

/** for — у кого включено; null — у всех. */
export interface PartState {
  on: boolean;
  for: Id[] | null;
}

/** Включено ли сейчас для целей кнопки (targets пуст — вся мебель). */
export const isOn = (s: PartState, targets: Id[]): boolean => s.on && (s.for === null || (targets.length ? targets.every((id) => s.for!.includes(id)) : true));

/** Нажали кнопку. */
export function pressed(s: PartState, targets: Id[]): PartState {
  if (!isOn(s, targets)) return { on: true, for: targets.length ? [...new Set([...(s.on ? (s.for ?? []) : []), ...targets])] : null };
  if (s.for === null || !targets.length) return { on: false, for: null };
  const left = s.for.filter((id) => !targets.includes(id));
  return left.length ? { on: true, for: left } : { on: false, for: null };
}

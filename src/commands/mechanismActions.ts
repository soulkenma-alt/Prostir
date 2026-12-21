// Угловой механизм: поставить / снять / сменить вид, паспорт, число уровней, сторона доступа. Размеры шкафа и замки
// не меняются никогда; неподходящий механизм не ставится — сообщение с причиной (F06). Одна правка — одна команда истории.
import { cabinetOf, withCornerSide } from '../model/cabinet';
import { defaultMechanism, MECH_NAMES, mechanismCompat, type CornerMechanism, type MechanismKind, type MechanismPassport } from '../model/cornerMechanism';
import { mechanismGeom } from '../geometry/kitchen/mechanism';
import type { Id } from '../model/types';
import { flash, itemById } from '../store/editor';
import { editCabinet } from './cabinetActions';

const item = (id: Id) => itemById(id) ?? null;

/** Почему механизм kind нельзя поставить в этот шкаф (null — можно). */
export function mechanismRefusal(id: Id, kind: MechanismKind): string | null {
  const f = item(id);
  const c = f && cabinetOf(f);
  if (!f || !c) return 'Это не шкаф';
  const bad = mechanismCompat(kind, c);
  if (bad) return bad;
  const g = mechanismGeom(f, { ...c, mechanism: defaultMechanism(kind) });
  return g?.conflicts.length ? g.conflicts.join('; ') : null;
}

/** Поставить механизм (null — снять, вернуть полки). Неподходящий — не ставится, сообщение с причиной. */
export function setMechanism(id: Id, kind: MechanismKind | null): void {
  if (kind) {
    const why = mechanismRefusal(id, kind);
    if (why) {
      flash(`Нельзя поставить «${MECH_NAMES[kind]}»: ${why}. Шкаф не изменён`);
      return;
    }
  }
  editCabinet(
    id,
    (c) => {
      if (!kind) {
        const { mechanism: _m, ...rest } = c;
        return rest;
      }
      return { ...c, mechanism: c.mechanism?.kind === kind ? c.mechanism : defaultMechanism(kind) };
    },
    kind ? `Механизм: ${MECH_NAMES[kind]}` : 'Снять механизм',
  );
}

function patchMech(id: Id, fn: (m: CornerMechanism) => CornerMechanism, label: string) {
  editCabinet(id, (c) => (c.mechanism ? { ...c, mechanism: fn(c.mechanism) } : c), label);
}

export const setMechanismLevels = (id: Id, levels: number) => patchMech(id, (m) => ({ ...m, levels: Math.max(1, Math.min(6, Math.round(levels))) }), 'Уровни механизма');

/** Паспорт: значения пользователя (undefined — поле очищено). Конфликт с корпусом не мешает записать данные — он виден в ⚠. */
export function updatePassport(id: Id, patch: Partial<MechanismPassport>): void {
  patchMech(
    id,
    (m) => {
      const p: MechanismPassport = { ...(m.passport ?? {}), ...patch };
      for (const k of Object.keys(p) as (keyof MechanismPassport)[]) if (p[k] === undefined || p[k] === '') delete p[k];
      return { ...m, passport: Object.keys(p).length ? p : undefined };
    },
    'Паспорт механизма',
  );
}

/** Сторона доступа «слепого угла» (где проём): глухая часть — с другой стороны. Механизм остаётся, если подходит. */
export function setAccessSide(id: Id, side: 'left' | 'right'): void {
  setCornerSide(id, side === 'left' ? 'right' : 'left');
}

/** Угловой зеркально: глухая часть «слепого угла» / боковое плечо Г-образного — слева или справа (и без механизма). */
export function setCornerSide(id: Id, side: 'left' | 'right'): void {
  const f = item(id);
  const c = f && cabinetOf(f);
  if (!f || !c) return;
  const next = withCornerSide(c, side);
  if (next === c) return;
  if (c.mechanism) {
    const g = mechanismGeom(f, next);
    if (g?.conflicts.length) {
      flash(`Нельзя: ${g.conflicts.join('; ')}`);
      return;
    }
  }
  editCabinet(id, () => next, c.corner ? 'Угловой зеркально' : 'Глухая часть');
}

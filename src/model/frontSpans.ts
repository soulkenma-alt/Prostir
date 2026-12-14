// Общий фасад на несколько секций (ТЗ v2 §9: «фасады независимы от секций, могут закрывать несколько секций»).
// Фасад хранится в шкафу отдельно от секций (CabinetSpec.spans): какие соседние секции он закрывает, вид (дверь, две двери,
// откидной), открывание и, если нужно, высота (от низа шкафа). Фасады секций, попавшие под него, не рисуются; наполнение,
// внутренние ящики и ниши остаются. Вид и цвет — как у фасада секции: настройка `span:<id>` у первой (левой) секции.
import type { CabinetSpec, FrontSpan, OpenKind } from './cabinet';

export const SPAN_KIND_NAMES: Record<FrontSpan['kind'], string> = { door: 'Одна дверь', doors: 'Две двери', flap: 'Откидной' };

/** Ключ своих настроек фасада (вид, цвет, ручка) у первой секции. */
export const spanSuffix = (id: string) => `span:${id}`;

/** id общего фасада по ключу детали «span:<id>:…». */
export const spanOfPart = (part: string | undefined): string | null => (part?.startsWith('span:') ? (part.split(':')[1] ?? null) : null);

/** Секции общего фасада по порядку слева направо (неизвестные id отброшены). */
export function spanSections(c: CabinetSpec, sp: FrontSpan) {
  const idx = sp.sections.map((id) => c.sections.findIndex((s) => s.id === id)).filter((i) => i >= 0);
  return [...new Set(idx)].sort((a, b) => a - b);
}

/** Почему общий фасад нельзя построить (null — можно). */
export function spanError(c: CabinetSpec, sp: FrontSpan): string | null {
  if (c.corner || c.shape) return 'общий фасад — только у прямого корпуса';
  const idx = spanSections(c, sp);
  if (idx.length < 2) return 'общий фасад закрывает хотя бы две секции';
  for (let i = 1; i < idx.length; i++) if (idx[i] !== idx[i - 1] + 1) return 'секции общего фасада должны стоять рядом';
  if (sp.z0 !== undefined && sp.z1 !== undefined && sp.z1 - sp.z0 < 50) return 'высота общего фасада меньше 50 мм';
  const other = (c.spans ?? []).find((o) => o.id !== sp.id && spanSections(c, o).some((i) => idx.includes(i)) && zOverlap(sp, o));
  if (other) return 'секция уже закрыта другим общим фасадом на этой высоте';
  return null;
}

const zOverlap = (a: FrontSpan, b: FrontSpan) => (a.z0 ?? -Infinity) < (b.z1 ?? Infinity) && (b.z0 ?? -Infinity) < (a.z1 ?? Infinity);

const defaultOpening = (kind: FrontSpan['kind']): OpenKind => (kind === 'flap' ? 'up' : 'left');

/** Новый общий фасад на секции sids. */
export function addSpan(c: CabinetSpec, sids: string[], kind: FrontSpan['kind'], id: string): CabinetSpec {
  const sp: FrontSpan = { id, sections: [...sids], kind, opening: defaultOpening(kind) };
  return { ...c, spans: [...(c.spans ?? []), sp] };
}

export function patchSpan(c: CabinetSpec, id: string, patch: Partial<FrontSpan>): CabinetSpec {
  return {
    ...c,
    spans: (c.spans ?? []).map((s) => {
      if (s.id !== id) return s;
      const next = { ...s, ...patch };
      // смена вида — открывание по умолчанию для него
      if (patch.kind && patch.kind !== s.kind && !patch.opening) {
        const flapNow = patch.kind === 'flap';
        const flapWas = s.kind === 'flap';
        if (flapNow !== flapWas) next.opening = defaultOpening(patch.kind);
      }
      return next;
    }),
  };
}

/** Убрать общий фасад: фасады секций снова видны, его своя настройка вида удаляется. */
export function removeSpan(c: CabinetSpec, id: string): CabinetSpec {
  const suffix = spanSuffix(id);
  const spans = (c.spans ?? []).filter((s) => s.id !== id);
  return {
    ...c,
    spans: spans.length ? spans : undefined,
    sections: c.sections.map((s) => {
      if (!s.facades?.[suffix]) return s;
      const facades = { ...s.facades };
      delete facades[suffix];
      return { ...s, facades };
    }),
  };
}

/** Секции удалили — общий фасад теряет их; меньше двух — фасад убирается. */
export function pruneSpans(c: CabinetSpec): CabinetSpec {
  if (!c.spans?.length) return c;
  const ids = new Set(c.sections.map((s) => s.id));
  let changed = false;
  const spans: FrontSpan[] = [];
  for (const s of c.spans) {
    const keep = s.sections.filter((x) => ids.has(x));
    if (keep.length !== s.sections.length) changed = true;
    if (keep.length >= 2) spans.push(keep.length === s.sections.length ? s : { ...s, sections: keep });
  }
  if (!changed) return c;
  return { ...c, spans: spans.length ? spans : undefined };
}

/** Секции, закрытые общим фасадом (для подписи в списке секций). */
export function spansOfSection(c: CabinetSpec, sid: string): FrontSpan[] {
  return (c.spans ?? []).filter((s) => s.sections.includes(sid));
}

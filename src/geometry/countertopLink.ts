// Связь столешницы со шкафами (ТЗ «Регрессии UI/UX» §30): автоматическая — пересчитывается при изменении своих модулей;
// с ручными правками — пересчитывается, только если правки (вырезы, закрепления, швы, контур) сохраняются, иначе остаётся
// как есть с замечанием «модули изменились» (что потеряется — в предпросмотре «Пересчитать по модулям»); независимая — только
// по действию пользователя. Монтажные вырезы следуют за модулями (привязки); вырез варочной, поставленный сборкой, убирается
// вместе с варочной; пользовательские вырезы не трогаются.
import type { Countertop, Id, Variant } from '../model/types';
import { cutoutPolygon } from './countertop';
import { rebuildCountertop } from './countertopBuild';
import { pointInPolygon } from './polygon';
import { isHob } from '../model/kitchenAppliance';

export type CtLink = 'auto' | 'edits' | 'independent';
export const CT_LINK_NAMES: Record<CtLink, string> = { auto: 'Автоматическая', edits: 'С ручными правками', independent: 'Независимая' };
export const CT_LINK_HINT: Record<CtLink, string> = {
  auto: 'Пересчитывается сама, когда меняются шкафы под ней (контур, высота; вырезы едут за модулями).',
  edits: 'Пересчитывается, только если ручные правки (вырезы, закрепления, швы) сохраняются; иначе остаётся как есть и предупреждает.',
  independent: 'Не меняется без вашего действия; несоответствие шкафам — в проверках ⚠.',
};

/** Режим связи: столешница по модулям без режима — прежнее поведение (независимая, пересчёт по кнопке). */
export const ctLinkOf = (c: Pick<Countertop, 'link' | 'source'>): CtLink => (c.source ? (c.link ?? 'independent') : 'independent');

/** Пересчитать связанные столешницы после записи: prev — вариант до команды. */
export function syncCountertops(prev: Variant, next: Variant, ids: () => Id): Variant {
  const cts = next.countertops;
  if (!cts) return next;
  let out: Record<Id, Countertop> | null = null;
  for (const ct of Object.values(cts)) {
    const mode = ctLinkOf(ct);
    if (mode === 'independent' || !ct.source) continue;
    // саму столешницу правили этой командой — её правка главнее пересчёта
    if (prev.countertops?.[ct.id] !== ct) continue;
    let cur = ct;
    const changed = ct.source.items.some((id) => prev.furniture[id] !== next.furniture[id]);
    if (changed) {
      const r = rebuildCountertop(next, ct, ids);
      if (!r.error && !r.same && r.next.length === 1 && (mode === 'auto' || !r.losses.length)) cur = { ...r.next[0], link: ct.link };
    }
    // вырез варочной, поставленный сборкой: варочную убрали — вырез убирается; пользовательские вырезы не трогаются
    const auto = new Set(cur.source?.autoCuts ?? []);
    const hobGone = cur.cutouts.filter((x) => x.kind === 'hob' && auto.has(x.id) && hobsOver(prev, ct, x.id) && !hobsOver(next, cur, x.id));
    if (hobGone.length) {
      const gone = new Set(hobGone.map((x) => x.id));
      cur = { ...cur, cutouts: cur.cutouts.filter((x) => !gone.has(x.id)), source: { ...cur.source!, autoCuts: [...auto].filter((id) => !gone.has(id)) } };
    }
    // варочную заменили на другую по размеру — вырез сборки под неё (центр на месте)
    const resized = cur.cutouts.map((x) => {
      if (x.kind !== 'hob' || !auto.has(x.id)) return x;
      const poly = cutoutPolygon(cur, x);
      const hob = Object.values(next.furniture).find((f) => isHob(f) && pointInPolygon({ x: f.x, y: f.y }, poly));
      const was = hob && prev.furniture[hob.id];
      if (!hob || !was || (was.width === hob.width && was.depth === hob.depth && was.install?.cutout === hob.install?.cutout)) return x;
      const want = hob.install?.cutout ?? { width: Math.round(hob.width - 30), depth: Math.round(hob.depth - 30) };
      if (want.width === x.width && want.depth === x.depth) return x;
      return { ...x, width: want.width, depth: want.depth, inset: Math.round(x.inset - (want.depth - x.depth) / 2) };
    });
    if (resized.some((x, i) => x !== cur.cutouts[i])) cur = { ...cur, cutouts: resized };
    if (cur !== ct) (out ??= { ...cts })[ct.id] = cur;
  }
  return out ? { ...next, countertops: out } : next;
}

function hobsOver(v: Variant, ct: Countertop, cutId: Id): boolean {
  const cut = ct.cutouts.find((x) => x.id === cutId);
  if (!cut) return false;
  const poly = cutoutPolygon(ct, cut);
  return Object.values(v.furniture).some((f) => (isHob(f) || f.type === 'stove') && pointInPolygon({ x: f.x, y: f.y }, poly));
}

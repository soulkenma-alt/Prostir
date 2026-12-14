// Смета отделки (п. 57): работы и доп. расходы (свои у варианта отделки), цены материалов — с историей отмен.
import { getActiveVariant, uid } from '../model/factory';
import type { EstimateExtra } from '../model/finish';
import type { Id } from '../model/types';
import { commitVariant, useEditor } from '../store/editor';
import { updateMaterial } from './finishActions';

const variant = () => getActiveVariant(useEditor.getState().project);

function commitExtras(label: string, extras: EstimateExtra[]): void {
  const v = variant();
  commitVariant(label, { ...v, finishes: { ...v.finishes, extras } });
}

export function addExtra(kind: EstimateExtra['kind']): void {
  const e: EstimateExtra = kind === 'work' ? { id: uid(), kind, name: 'Работа', unit: 'м²', qty: 0 } : { id: uid(), kind, name: 'Расход', unit: 'шт.', qty: 1 };
  commitExtras(kind === 'work' ? 'Строка работ' : 'Доп. расход', [...(variant().finishes.extras ?? []), e]);
}

/** Работы по площадям отделки: укладка пола, стены, потолок, плинтус — количество берётся из сметы, цены пустые. */
/** Строки «Работы по площадям», которых ещё нет (для предпросмотра перед добавлением). */
export function areaWorksToAdd(): EstimateExtra[] {
  const have = new Set((variant().finishes.extras ?? []).map((e) => e.qtyFrom).filter(Boolean));
  const rows: EstimateExtra[] = (
    [
      ['floor', 'Укладка пола', 'м²'],
      ['wall', 'Отделка стен', 'м²'],
      ['ceiling', 'Отделка потолка', 'м²'],
      ['skirting', 'Монтаж плинтуса', 'м'],
    ] as const
  )
    .filter(([k]) => !have.has(k))
    .map(([qtyFrom, name, unit]) => ({ id: uid(), kind: 'work', name, unit, qtyFrom }));
  return rows;
}

/** Добавить работы по площадям — сразу (rows из предпросмотра или все недостающие). */
export function addAreaWorks(rows: EstimateExtra[] = areaWorksToAdd()): void {
  if (rows.length) commitExtras('Работы по площадям', [...(variant().finishes.extras ?? []), ...rows]);
}

export function updateExtra(id: Id, patch: Partial<EstimateExtra>): void {
  const list = (variant().finishes.extras ?? []).map((e) => {
    if (e.id !== id) return e;
    const n = { ...e, ...patch };
    for (const k of Object.keys(patch) as (keyof EstimateExtra)[]) if (patch[k] === undefined) delete n[k];
    return n;
  });
  commitExtras('Смета', list);
}

export function deleteExtra(id: Id): void {
  commitExtras(
    'Удаление строки сметы',
    (variant().finishes.extras ?? []).filter((e) => e.id !== id),
  );
}

/** Цена материала из сметы (пусто — не задана). */
export function setMaterialPrice(id: Id, price: number | undefined, priceFor?: 'unit' | 'pack'): void {
  updateMaterial(id, { price, ...(priceFor ? { priceFor } : {}) }, 'Цена материала');
}

// Все ссылки на материал отделки в данных (11.12.2026): пол (покрытие, слои, плинтус, пороги), стены, потолок (основной, зоны, декор).
// Один обход — для «где используется», запрета удаления и копии для части мест; замена сохраняет всё прочее (работы и расходы сметы).
import type { Finishes } from './finish';
import type { Id } from './types';

export type RefPlace = 'floor' | 'layer' | 'skirting' | 'threshold' | 'wall' | 'ceiling' | 'czone' | 'decor';

export interface MaterialRef {
  /** Ключ места в отделке: «floor|<покрытие>», «layer|<покрытие>|<слой>», «wall|<отделка>», «czone|<потолок>|<зона>»… */
  key: string;
  place: RefPlace;
  /** Покрытие пола / отделка стены / потолок. */
  ownerId: Id;
  /** Слой, зона или декор. */
  subId?: Id;
}

/** Где в этой отделке используется материал id. */
export function finishRefs(fin: Finishes, id: Id): MaterialRef[] {
  const out: MaterialRef[] = [];
  for (const f of Object.values(fin.floors)) {
    if (f.materialId === id) out.push({ key: `floor|${f.id}`, place: 'floor', ownerId: f.id });
    for (const l of f.layers) if (l.kind !== 'finish' && l.materialId === id) out.push({ key: `layer|${f.id}|${l.id}`, place: 'layer', ownerId: f.id, subId: l.id });
    if (f.skirting?.materialId === id) out.push({ key: `skirting|${f.id}`, place: 'skirting', ownerId: f.id });
    if (f.thresholdMaterialId === id) out.push({ key: `threshold|${f.id}`, place: 'threshold', ownerId: f.id });
  }
  for (const w of Object.values(fin.walls)) if (w.materialId === id) out.push({ key: `wall|${w.id}`, place: 'wall', ownerId: w.id });
  for (const c of Object.values(fin.ceilings)) {
    if (c.materialId === id) out.push({ key: `ceiling|${c.id}`, place: 'ceiling', ownerId: c.id });
    for (const z of c.zones ?? []) if (z.materialId === id) out.push({ key: `czone|${c.id}|${z.id}`, place: 'czone', ownerId: c.id, subId: z.id });
    for (const d of c.decor ?? []) if (d.materialId === id) out.push({ key: `decor|${c.id}|${d.id}`, place: 'decor', ownerId: c.id, subId: d.id });
  }
  return out;
}

/** Заменить материал id на nid в местах, для которых want(ключ) — true (нет want — везде). Остальное (работы, расходы, раскладка…) не трогается. */
export function replaceRefs(fin: Finishes, id: Id, nid: Id, want: (key: string) => boolean = () => true): Finishes {
  let changed = false;
  const floors = Object.fromEntries(
    Object.entries(fin.floors).map(([k, f]) => {
      const main = f.materialId === id && want(`floor|${f.id}`);
      const layers = f.layers.map((l) => ((l.kind === 'finish' && main) || (l.kind !== 'finish' && l.materialId === id && want(`layer|${f.id}|${l.id}`)) ? { ...l, materialId: nid } : l));
      const sk = f.skirting?.materialId === id && want(`skirting|${f.id}`);
      const th = f.thresholdMaterialId === id && want(`threshold|${f.id}`);
      const layerHit = layers.some((l, i) => l !== f.layers[i]);
      if (!main && !layerHit && !sk && !th) return [k, f];
      changed = true;
      return [k, { ...f, ...(main ? { materialId: nid } : {}), layers, ...(sk ? { skirting: { ...f.skirting, materialId: nid } } : {}), ...(th ? { thresholdMaterialId: nid } : {}) }];
    }),
  );
  const walls = Object.fromEntries(
    Object.entries(fin.walls).map(([k, w]) => {
      if (w.materialId !== id || !want(`wall|${w.id}`)) return [k, w];
      changed = true;
      return [k, { ...w, materialId: nid }];
    }),
  );
  const ceilings = Object.fromEntries(
    Object.entries(fin.ceilings).map(([k, c]) => {
      const main = c.materialId === id && want(`ceiling|${c.id}`);
      const zones = c.zones?.map((z) => (z.materialId === id && want(`czone|${c.id}|${z.id}`) ? { ...z, materialId: nid } : z));
      const decor = c.decor?.map((d) => (d.materialId === id && want(`decor|${c.id}|${d.id}`) ? { ...d, materialId: nid } : d));
      const hit = main || zones?.some((z, i) => z !== c.zones![i]) || decor?.some((d, i) => d !== c.decor![i]);
      if (!hit) return [k, c];
      changed = true;
      return [k, { ...c, ...(main ? { materialId: nid } : {}), ...(zones ? { zones } : {}), ...(decor ? { decor } : {}) }];
    }),
  );
  return changed ? { ...fin, floors, walls, ceilings } : fin;
}

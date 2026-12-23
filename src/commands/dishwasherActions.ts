// Команды модуля под посудомойку (п. 39–42): настройки модуля (ширина машины, хранение, фасад, петли общей двери) и
// «Поставить посудомойку» в его нишу. Каждая — один шаг отмены; машина в нише едет за модулем (syncHosted в commit).
import { autoFixtures } from './fixtureActions';
import { axes } from '../geometry/furniture/furniture';
import { cabinetOf } from '../model/cabinet';
import { dwRebuild } from '../model/cabinetPresets';
import { DW_PRESETS, type DishwasherModuleSpec } from '../model/dishwasherModule';
import { getActiveVariant } from '../model/factory';
import { withHostedAppliance } from '../model/kits';
import type { FurnitureItem, Id } from '../model/types';
import { commitVariant, DRAFT_ID, flash, useEditor } from '../store/editor';
import { patchDraft } from './draftActions';
import { furnitureLocked } from './actions';
import { isBought } from '../model/ownership';

const v = () => getActiveVariant(useEditor.getState().project);
const itemOf = (id: Id): FurnitureItem | undefined => (id === DRAFT_ID ? (useEditor.getState().furnitureDraft ?? undefined) : v().furniture[id]);

/** Изменить модуль: конструкция пересобирается, левая кромка модуля на месте; машина «планируется» — под новую ширину ниши. */
export function setDishwasherModule(id: Id, patch: Partial<DishwasherModuleSpec>, label: string, width?: number): void {
  const f = itemOf(id);
  const c = f ? cabinetOf(f) : null;
  if (!f || !c?.dishwasher) return;
  const r = dwRebuild(f, c, { ...c.dishwasher, ...patch }, width);
  if (id === DRAFT_ID) return patchDraft({ width: r.width, cabinet: r.cabinet });
  if (furnitureLocked()) return;
  const { ux } = axes(f);
  const dx = (r.width - f.width) / 2;
  const cur = v();
  const furniture = { ...cur.furniture, [f.id]: { ...f, width: r.width, cabinet: r.cabinet, x: f.x + ux.x * dx, y: f.y + ux.y * dx } };
  // купленная машина остаётся как есть (не поместится — проверка скажет), планируемая — по номиналу новой ниши
  const aw = r.cabinet.dishwasher!.applianceWidth;
  for (const a of Object.values(cur.furniture))
    if (a.host?.cabinetId === f.id && !isBought(a) && Math.round(a.width) !== aw - 2) furniture[a.id] = { ...a, width: aw - 2, name: a.name.replace(/\b(450|600)\b/, String(aw)) };
  commitVariant(label, { ...cur, furniture });
}

/** Готовая конфигурация модуля по id. */
export function setDishwasherPreset(id: Id, presetId: string): void {
  const p = DW_PRESETS.find((x) => x.id === presetId);
  if (p) setDishwasherModule(id, p.spec, `Конфигурация: ${p.name}`, p.width);
}

/** Поставить встраиваемую посудомойку в пустую нишу модуля. */
export function addDishwasherMachine(id: Id): void {
  if (furnitureLocked()) return;
  const cur = v();
  const f = cur.furniture[id];
  if (!f) return;
  if (Object.values(cur.furniture).some((a) => a.host?.cabinetId === id)) return flash('В нише модуля уже есть посудомойка');
  const pair = withHostedAppliance(f);
  if (!pair || pair.length < 2) return;
  const eng = autoFixtures({ ...cur, furniture: { ...cur.furniture, [pair[1].id]: pair[1] } }, [pair[1].id]);
  commitVariant('Поставить посудомойку', eng.variant);
  if (eng.text) flash(eng.text);
}

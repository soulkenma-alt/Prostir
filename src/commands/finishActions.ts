// Отделка: материалы проекта (с историей отмен) и «Мои материалы» (браузер, для всех проектов).
import { loadMyMaterials, saveMyMaterials } from '../io/myMaterials';
import { uid } from '../model/factory';
import type { FinishCategory, FinishMaterial } from '../model/finish';
import { CATEGORY_INFO, getMaterial, isStdMaterial, LAYER_KIND_NAMES } from '../model/finishCatalog';
import type { Id, Project, Variant } from '../model/types';
import type { Finishes } from '../model/finish';
import { finishRefs, replaceRefs, type MaterialRef } from '../model/materialRefs';
import { getActiveVariant } from '../model/factory';
import { roomByLabel, wallSideRooms } from '../geometry/walls/surfaces';
import { areaRoom } from '../geometry/finish/floorFinish';
import { getDerived } from '../geometry/derived';
import { switchFinish } from './finishOptionActions';
import { setWorkspace } from '../ui/workspace';
import { commitProject, flash, setSelection, switchVariant, useEditor } from '../store/editor';

const project = () => useEditor.getState().project;

/** Сколько раз материал использован в отделке (во всех вариантах планировки и сохранённых вариантах отделки). */
export function materialUses(p: Project, id: Id): number {
  return materialUseList(p, id).length;
}

/** Правка материала. Стандартный правится «поверх» (тот же id в проекте) — его можно сбросить. */
export function updateMaterial(id: Id, patch: Partial<FinishMaterial>, label = 'Материал'): void {
  const p = project();
  const cur = getMaterial(p, id);
  if (!cur) return;
  const next: FinishMaterial = { ...cur, ...patch, id };
  for (const k of Object.keys(patch) as (keyof FinishMaterial)[]) if (patch[k] === undefined) delete next[k];
  commitProject(label, { ...p, materials: { ...p.materials, [id]: next } });
}

export function newMaterial(category: FinishCategory, base?: FinishMaterial): Id {
  const p = project();
  const id = uid();
  const m: FinishMaterial = base
    ? { ...base, id, name: `${base.name} (копия)` }
    : { id, name: `${CATEGORY_INFO[category].name} — свой`, category, unit: 'm2' };
  commitProject(base ? 'Копия материала' : 'Новый материал', { ...p, materials: { ...p.materials, [id]: m } });
  setSelection({ kind: 'material', id });
  return id;
}

/** Стандартный — вернуть исходные значения; свой — удалить (если не используется). */
export function resetOrDeleteMaterial(id: Id): void {
  const p = project();
  if (!p.materials[id]) return;
  if (!isStdMaterial(id)) {
    const uses = materialUseList(p, id);
    if (uses.length) {
      setSelection({ kind: 'material', id });
      flash(`Нельзя удалить: материал используется в ${uses.length} ${uses.length === 1 ? 'месте' : 'местах'} — список «Используется» в его свойствах, «Показать» ведёт к месту`);
      return;
    }
  }
  const materials = { ...p.materials };
  delete materials[id];
  commitProject(isStdMaterial(id) ? 'Стандартный материал' : 'Удаление материала', { ...p, materials });
  if (!isStdMaterial(id)) setSelection({ kind: 'none' });
}

// ───────────── «Мои материалы» ─────────────

export async function addToMyMaterials(id: Id): Promise<void> {
  const m = getMaterial(project(), id);
  if (!m) return;
  const list = await loadMyMaterials();
  const mine: FinishMaterial = { ...m, id: isStdMaterial(m.id) ? uid() : m.id };
  await saveMyMaterials([...list.filter((x) => x.id !== mine.id), mine]);
  useEditor.setState({ myMaterials: await loadMyMaterials() });
  flash(`«${m.name}» — в «Моих материалах» (доступен во всех проектах)`);
}

export async function removeFromMyMaterials(id: Id): Promise<void> {
  await saveMyMaterials((await loadMyMaterials()).filter((x) => x.id !== id));
  useEditor.setState({ myMaterials: await loadMyMaterials() });
}

/** Взять материал из «Моих» в проект (тот же id — повторно не дублируется). */
export function useMyMaterial(m: FinishMaterial): void {
  const p = project();
  if (!p.materials[m.id]) commitProject('Материал из «Моих»', { ...p, materials: { ...p.materials, [m.id]: m } });
  setSelection({ kind: 'material', id: m.id });
}

export async function initMyMaterials(): Promise<void> {
  useEditor.setState({ myMaterials: await loadMyMaterials() });
}

// ───────────── Где используется, копия для части мест (ТЗ 29.11 п. 49) ─────────────

export interface MaterialUse {
  /** Ключ места: «<вариант планировки>|<вариант отделки или cur>|<место в отделке>» (место — model/materialRefs.ts). */
  key: string;
  label: string;
  /** Вариант планировки и вариант отделки (не действующий — снимок). */
  variantId: Id;
  optionId: Id | null;
  ref: MaterialRef;
}

const SIDE_KEY = (wallId: Id, side: 'min' | 'max') => `${wallId}:${side}`;
const DECOR_NAMES: Record<string, string> = { cornice: 'карниз', molding: 'молдинг', lightLine: 'световая линия', rosette: 'розетка' };

/** Подпись места: вариант, отделка, комната и точная поверхность («Стена между «Кухня» и «Коридор» · со стороны «Кухня»»). */
function useLabel(v: Variant, fin: Finishes, r: MaterialRef): string {
  const roomName = (labelId?: Id) => (labelId ? (roomByLabel(v, labelId)?.displayName ?? v.roomLabels[labelId]?.name ?? 'комната') : 'комната');
  const floorPlace = (fid: Id) => {
    const t = fin.floors[fid]?.target;
    if (!t) return 'пол';
    if (t.kind === 'room') return roomName(t.labelId);
    if (t.kind === 'zone') return `зона «${v.zoneLabels?.[t.labelId]?.name ?? 'зона'}»`;
    return `участок — ${areaRoom(v, t.contour)?.displayName ?? 'вне комнат'}`;
  };
  switch (r.place) {
    case 'floor':
      return `Пол · ${floorPlace(r.ownerId)}`;
    case 'layer': {
      const l = fin.floors[r.ownerId]?.layers.find((x) => x.id === r.subId);
      return `Слой пола «${l ? (l.name ?? LAYER_KIND_NAMES[l.kind]) : 'слой'}» · ${floorPlace(r.ownerId)}`;
    }
    case 'skirting':
      return `Плинтус · ${floorPlace(r.ownerId)}`;
    case 'threshold':
      return `Пороги · ${floorPlace(r.ownerId)}`;
    case 'wall': {
      const w = fin.walls[r.ownerId];
      if (!w) return 'Стена';
      const sides = wallSideRooms(v);
      const here = sides.get(SIDE_KEY(w.wallId, w.side)) ?? [];
      const there = sides.get(SIDE_KEY(w.wallId, w.side === 'min' ? 'max' : 'min')) ?? [];
      const what = w.apron ? 'Фартук' : w.region.kind === 'full' ? 'Стена' : 'Участок стены';
      const h = here[0]?.displayName;
      const o = there[0]?.displayName;
      if (h && o) return `${what} · стена между «${h}» и «${o}» · со стороны «${h}»`;
      if (h) return `${what} · «${h}»${there.length ? '' : ''}`;
      return `${what} · сторона без помещения`;
    }
    case 'ceiling':
      return `Потолок · ${roomName(fin.ceilings[r.ownerId]?.labelId)}`;
    case 'czone': {
      const c = fin.ceilings[r.ownerId];
      const z = c?.zones?.find((x) => x.id === r.subId);
      return `Потолок, зона «${z?.name ?? 'зона'}» · ${roomName(c?.labelId)}`;
    }
    case 'decor': {
      const c = fin.ceilings[r.ownerId];
      const d = c?.decor?.find((x) => x.id === r.subId);
      return `Потолок, ${d ? DECOR_NAMES[d.kind] : 'декор'} · ${roomName(c?.labelId)}`;
    }
  }
}

/** Где используется материал: все варианты планировки и все варианты отделки (не действующие — по их снимкам). */
export function materialUseList(p: Project, id: Id): MaterialUse[] {
  const out: MaterialUse[] = [];
  const manyV = p.variants.length > 1;
  for (const v of p.variants) {
    const opts = v.finishOptions;
    const manyO = !!opts && opts.list.length > 1;
    const sources: { optionId: Id | null; name?: string; fin: Finishes }[] = [{ optionId: null, name: opts?.list.find((x) => x.id === opts.active)?.name, fin: v.finishes }];
    for (const o of opts?.list ?? []) if (o.id !== opts!.active) sources.push({ optionId: o.id, name: o.name, fin: o.finishes });
    for (const s of sources)
      for (const r of finishRefs(s.fin, id)) {
        const pre = [manyV ? v.name : '', manyO ? `«${s.name ?? 'отделка'}»${s.optionId ? ' (сохранённая)' : ''}` : ''].filter(Boolean).join(', ');
        out.push({ key: `${v.id}|${s.optionId ?? 'cur'}|${r.key}`, label: `${pre ? `${pre}: ` : ''}${useLabel(v, s.fin, r)}`, variantId: v.id, optionId: s.optionId, ref: r });
      }
  }
  return out;
}

/** Перейти к месту использования: вариант планировки, вариант отделки (переключается — с историей), комната или сторона стены. */
export function goToUse(u: MaterialUse): void {
  const s = useEditor.getState();
  if (s.project.activeVariantId !== u.variantId) switchVariant(u.variantId);
  if (u.optionId) switchFinish(u.optionId);
  setWorkspace('finish');
  const v = getActiveVariant(useEditor.getState().project);
  const r = u.ref;
  const openRoomBy = (labelId: Id | undefined, section: 'floor' | 'ceiling', floorFocus?: Id) => {
    const room = labelId ? roomByLabel(v, labelId) : undefined;
    if (!room) return flash('Комната не найдена — возможно, планировка изменилась');
    useEditor.setState({ selection: { kind: 'room', point: room.labelPoint }, finishSection: section, panelCollapsed: false, ...(floorFocus ? { floorFocus } : {}) });
  };
  if (r.place === 'wall') {
    const w = v.finishes.walls[r.ownerId];
    if (!w || !v.walls[w.wallId]) return flash('Стена не найдена — возможно, планировка изменилась');
    useEditor.setState({ selection: { kind: 'walls', ids: [w.wallId] }, wallSide: { wallId: w.wallId, side: w.side }, panelCollapsed: false });
    return;
  }
  if (r.place === 'ceiling' || r.place === 'czone' || r.place === 'decor') return openRoomBy(v.finishes.ceilings[r.ownerId]?.labelId, 'ceiling');
  const f = v.finishes.floors[r.ownerId];
  if (!f) return;
  const t = f.target;
  const room = t.kind === 'room' ? roomByLabel(v, t.labelId) : t.kind === 'zone' ? getDerived(v).rooms.find((x) => x.zones.some((z) => z.labelId === t.labelId)) : areaRoom(v, t.contour);
  if (!room) return flash('Комната не найдена — возможно, планировка изменилась');
  useEditor.setState({ selection: { kind: 'room', point: room.labelPoint }, finishSection: 'floor', floorFocus: f.id, panelCollapsed: false });
}

/** Копия материала только для выбранных мест: в них ссылка меняется на копию, остальные — на прежнем. Работы и расходы сметы не трогаются. Одна отмена. */
export function copyMaterialFor(id: Id, keys: string[]): Id | null {
  const p = project();
  const base = getMaterial(p, id);
  if (!base || !keys.length) return null;
  const nid = uid();
  const want = new Set(keys);
  const variants = p.variants.map((v) => {
    const pick = (opt: string) => (k: string) => want.has(`${v.id}|${opt}|${k}`);
    const finishes = replaceRefs(v.finishes, id, nid, pick('cur'));
    const opts = v.finishOptions;
    const list = opts?.list.map((o) => (o.id === opts.active ? o : { ...o, finishes: replaceRefs(o.finishes, id, nid, pick(o.id)) }));
    const optsChanged = !!list && list.some((o, i) => o !== opts!.list[i]);
    if (finishes === v.finishes && !optsChanged) return v;
    return { ...v, finishes, ...(optsChanged ? { finishOptions: { ...opts!, list: list! } } : {}) };
  });
  commitProject(`Копия материала для ${keys.length} мест`, { ...p, variants, materials: { ...p.materials, [nid]: { ...base, id: nid, name: `${base.name} (копия)` } } });
  setSelection({ kind: 'material', id: nid });
  return nid;
}

/** Окно: отметить места, где нужна копия материала. */
export function askCopyFor(id: Id): void {
  const uses = materialUseList(project(), id);
  if (uses.length < 2) return;
  useEditor.setState({
    dialog: {
      kind: 'checklist',
      title: 'Копия только для выбранных мест',
      message: 'Отмеченные места получат копию материала — её можно менять отдельно. Остальные останутся на прежнем.',
      items: uses.map((u) => ({ id: u.key, label: u.label, checked: false })),
      confirmText: 'Сделать копию',
      needOne: true,
      onConfirm: (ids: string[]) => {
        if (ids.length === uses.length) flash('Отмечены все места — копия не нужна, правьте сам материал');
        else copyMaterialFor(id, ids);
      },
    },
  });
}

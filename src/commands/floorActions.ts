// Отделка пола: назначить покрытие (комната / зона / участок), слои, отметки, выравнивание стяжкой — с историей отмен.
import { alignedOrigin, autoGroup, continuousArea, doorJoin, doorSeams, floorNeighbours, seamToLine, smallerSide, thresholdBetween, type DoorJoinMode } from '../geometry/finish/floorSeams';
import { doorSteps, withFloorBase } from '../geometry/finish/floorFinish';
import type { Point } from '../model/types';
import { getActiveVariant, uid } from '../model/factory';
import { floorBuild, type FinishMaterial, type FloorFinish, type FloorLayer, type FloorLayerKind, type FloorLayout, type FloorTarget } from '../model/finish';
import { bestOrigin, defaultLayout, floorLayoutOf, layoutForMaterial, layoutMaster } from '../geometry/finish/floorLayout';
import { FLOOR_TEMPLATES, getMaterial, LAYER_KIND_NAMES, type FloorTemplateId } from '../model/finishCatalog';
import type { Id, Variant } from '../model/types';
import { askChoice, commitVariant, flash, useEditor } from '../store/editor';
import type { CompareRow, LayerCompare } from '../store/editor';
import { floorPieces } from '../geometry/finish/floorFinish';

const project = () => useEditor.getState().project;
const variant = () => getActiveVariant(project());

function floorsLocked(): boolean {
  const l = project().layers.finish;
  if (l?.locked) flash('Слой «Отделка» заблокирован');
  return !!l?.locked;
}

function commitFloors(label: string, floors: Record<Id, FloorFinish>): void {
  const v = variant();
  commitVariant(label, { ...v, finishes: { ...v.finishes, floors } });
}

/** Шаблон по типу комнаты: ванная и санузел — плитка с гидроизоляцией, прихожая, коридор, балкон — плитка, остальное — ламинат. */
export function defaultFloorTemplate(roomType: string | undefined): FloorTemplateId {
  if (roomType === 'bathroom' || roomType === 'toilet') return 'bathTile';
  if (roomType === 'hallway' || roomType === 'corridor' || roomType === 'balcony') return 'tile';
  return 'laminate';
}

const sameTarget = (a: FloorTarget, b: FloorTarget) => a.kind !== 'area' && b.kind !== 'area' && a.kind === b.kind && a.labelId === b.labelId;

/** Назначить покрытие по шаблону слоёв. На той же комнате / зоне уже есть — заменяется (отметка основания сохраняется). */
export function addFloorFinish(target: FloorTarget, template: FloorTemplateId): Id | null {
  if (floorsLocked()) return null;
  const v = variant();
  const t = FLOOR_TEMPLATES[template];
  const same = Object.values(v.finishes.floors).find((f) => sameTarget(f.target, target));
  const id = same?.id ?? uid();
  const f: FloorFinish = { id, target, materialId: t.finish, layers: t.make(), ...(same?.base !== undefined ? { base: same.base } : {}) };
  commitFloors(same ? 'Покрытие пола' : 'Новое покрытие пола', { ...v.finishes.floors, [id]: f });
  return id;
}

export function updateFloorFinish(id: Id, patch: Partial<FloorFinish>, label = 'Покрытие пола'): void {
  if (floorsLocked()) return;
  const v = variant();
  const f = v.finishes.floors[id];
  if (!f) return;
  const next: FloorFinish = { ...f, ...patch, id };
  if (patch.materialId && patch.materialId !== f.materialId && !('layout' in patch)) {
    const layout = layoutForMaterial(f.layout, f.materialId, patch.materialId, getMaterial(project(), patch.materialId));
    if (layout) next.layout = layout;
  }
  if ('base' in patch && patch.base === undefined) delete next.base;
  commitFloors(label, { ...v.finishes.floors, [id]: next });
}

export function deleteFloorFinish(id: Id): void {
  if (floorsLocked()) return;
  const floors = { ...variant().finishes.floors };
  delete floors[id];
  commitFloors('Удаление покрытия пола', floors);
}

/** Финишное покрытие: материал слоя «Покрытие», толщина — по материалу. */
/** Слои под новое покрытие: подложка ↔ клей по материалу (как layersFor), прочие слои (стяжка, гидро- и теплоизоляция) — те же. */
export function swapFloorLayers(layers: FloorLayer[], materialId: Id): FloorLayer[] {
  const m = getMaterial(project(), materialId);
  const cat = m?.category ?? 'laminate';
  const bed: 'adhesive' | 'underlay' | null = TILE_CATS.has(cat) ? 'adhesive' : UNDERLAY_CATS.has(cat) ? 'underlay' : null;
  const out: FloorLayer[] = [];
  let hasBed = false;
  for (const l of layers) {
    if (l.kind === 'finish') {
      if (bed && !hasBed)
        out.push(bed === 'adhesive' ? { id: uid(), kind: 'adhesive', thickness: 5, materialId: 'std-tileAdhesive' } : { id: uid(), kind: 'underlay', thickness: 3, materialId: 'std-underlay' });
      out.push({ ...l, materialId, thickness: m?.thickness ?? l.thickness });
      continue;
    }
    if (l.kind === 'adhesive' || l.kind === 'underlay') {
      if (l.kind === bed && !hasBed) {
        hasBed = true;
        out.push(l);
      }
      continue; // подложка под плитку, клей под ламинат — не нужны
    }
    out.push(l);
  }
  if (!out.some((l) => l.kind === 'finish')) out.push({ id: uid(), kind: 'finish', thickness: m?.thickness ?? 10, materialId });
  return out;
}

const layerLine = (layers: FloorLayer[]) => {
  const p = project();
  return layers.map((l) => `${l.kind === 'finish' ? (getMaterial(p, l.materialId)?.name ?? 'покрытие') : (l.name ?? LAYER_KIND_NAMES[l.kind]).toLowerCase()} ${l.thickness}`).join(' · ');
};
const structure = (layers: FloorLayer[]) => layers.map((l) => l.kind).join(',');

const layerName = (l: FloorLayer) => (l.kind === 'finish' ? (getMaterial(project(), l.materialId)?.name ?? 'Покрытие') : (l.name ?? LAYER_KIND_NAMES[l.kind]));

/** Таблица «Сейчас / После замены» для окна: слои сверху вниз, новые / убранные / изменённые помечены. */
export function floorSwapCompare(title: string, f: FloorFinish, materialId: Id): LayerCompare | null {
  const n = floorSwapNote(f, materialId);
  if (!n) return null;
  const kinds = (ls: FloorLayer[]) => new Set(ls.map((l) => l.kind));
  const bk = kinds(f.layers);
  const ak = kinds(n.layers);
  const sameAs = (l: FloorLayer, other: FloorLayer[]) => other.some((o) => o.kind === l.kind && o.thickness === l.thickness && (o.materialId ?? '') === (l.materialId ?? ''));
  const row = (l: FloorLayer, mark?: CompareRow['mark']): CompareRow => ({ name: layerName(l), mm: l.thickness, ...(mark ? { mark } : {}) });
  const before = [...f.layers].reverse().map((l) => row(l, !ak.has(l.kind) ? 'gone' : !sameAs(l, n.layers) ? 'changed' : undefined));
  const after = [...n.layers].reverse().map((l) => row(l, !bk.has(l.kind) ? 'new' : !sameAs(l, f.layers) ? 'changed' : undefined));
  return { title, before, after, dh: n.dh };
}

/** Таблицы для нескольких комнат. */
export function floorSwapCompares(labelIds: Id[], materialId: Id): LayerCompare[] {
  const v = variant();
  const out: LayerCompare[] = [];
  for (const labelId of labelIds) {
    const f = Object.values(v.finishes.floors).find((x) => x.target.kind === 'room' && x.target.labelId === labelId);
    const c = f && floorSwapCompare(v.roomLabels[labelId]?.name ?? 'Комната', f, materialId);
    if (c) out.push(c);
  }
  return out;
}

/** Варианты окна смены покрытия: понятные подписи и подсказки под кнопками. */
export function swapOptions(material: string, replace: () => void, keep: () => void) {
  return [
    { label: 'Заменить слои', primary: true, hint: `Слои под «${material}» — как рекомендуется`, run: replace },
    { label: 'Сменить только покрытие', hint: 'Стяжка, подложка и клей останутся прежними', run: keep },
    { label: 'Отмена', run: () => {} },
  ];
}

/** Что изменится в слоях при смене покрытия: null — меняется только само покрытие (и, может быть, его толщина). */
export function floorSwapNote(f: FloorFinish, materialId: Id): { before: string; after: string; dh: number; layers: FloorLayer[] } | null {
  const layers = swapFloorLayers(f.layers, materialId);
  if (structure(layers) === structure(f.layers)) return null;
  const dh = floorBuild({ ...f, layers }).level - floorBuild(f).level;
  return { before: `${layerLine(f.layers)} = ${floorBuild(f).thickness} мм`, after: `${layerLine(layers)} = ${floorBuild({ ...f, layers }).thickness} мм`, dh, layers };
}

const dhText = (dh: number) => (dh ? `Чистый пол станет ${dh > 0 ? 'выше' : 'ниже'} на ${Math.abs(dh)} мм — проверьте перепады у дверей.` : 'Высота чистого пола не изменится.');

/** Смена покрытия. Нужны другие слои (ламинат → плитка: подложка → клей) — окно «было / станет», выбор: слои под новое покрытие или только покрытие. */
export function setFloorMaterial(id: Id, materialId: Id): void {
  const f = variant().finishes.floors[id];
  if (!f) return;
  const m = getMaterial(project(), materialId);
  const keep = () => {
    const i = f.layers.findIndex((l) => l.kind === 'finish');
    const prev = i >= 0 ? f.layers[i] : null;
    const fin: FloorLayer = { ...(prev ?? { id: uid(), kind: 'finish' as const }), materialId, thickness: m?.thickness ?? prev?.thickness ?? 10 };
    const layers = i >= 0 ? f.layers.map((l, k) => (k === i ? fin : l)) : [...f.layers, fin];
    updateFloorFinish(id, { materialId, layers }, 'Материал пола');
  };
  const note = floorSwapNote(f, materialId);
  if (!note) return keep();
  const name = m?.name ?? 'материал';
  const room = floorPieces(variant()).find((x) => x.finishId === id)?.room.displayName ?? 'Пол';
  askChoice(
    `Сменить покрытие на «${name}»`,
    'Под это покрытие обычно кладут другие слои. Заменить их?',
    swapOptions(name, () => updateFloorFinish(id, { materialId, layers: note.layers }, 'Материал и слои пола'), keep),
    false,
    [floorSwapCompare(room, f, materialId)!],
  );
}

export function updateFloorLayer(id: Id, layerId: Id, patch: Partial<FloorLayer>): void {
  const f = variant().finishes.floors[id];
  if (!f) return;
  const layers = f.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l));
  const fin = layers.find((l) => l.kind === 'finish');
  updateFloorFinish(id, { layers, materialId: fin?.materialId }, 'Слой пола');
}

const LAYER_DEFAULTS: Record<FloorLayerKind, [number, Id | undefined]> = {
  screed: [30, 'std-screed'],
  waterproof: [2, 'std-waterproof'],
  insulation: [20, 'std-insulation'],
  underlay: [3, 'std-underlay'],
  adhesive: [5, 'std-tileAdhesive'],
  finish: [10, undefined],
  other: [10, undefined],
};

export function addFloorLayer(id: Id, kind: FloorLayerKind): void {
  const f = variant().finishes.floors[id];
  if (!f) return;
  const [thickness, materialId] = LAYER_DEFAULTS[kind];
  const l: FloorLayer = { id: uid(), kind, thickness, ...(materialId ? { materialId } : {}) };
  // новый слой — под покрытием (покрытие остаётся верхним)
  const i = f.layers.findIndex((x) => x.kind === 'finish');
  const layers = i >= 0 ? [...f.layers.slice(0, i), l, ...f.layers.slice(i)] : [...f.layers, l];
  updateFloorFinish(id, { layers }, 'Слой пола');
}

export function removeFloorLayer(id: Id, layerId: Id): void {
  const f = variant().finishes.floors[id];
  if (!f) return;
  updateFloorFinish(id, { layers: f.layers.filter((l) => l.id !== layerId) }, 'Удаление слоя пола');
}

/** Переставить слой: −1 — ниже (к плите), +1 — выше. */
export function moveFloorLayer(id: Id, layerId: Id, dir: -1 | 1): void {
  const f = variant().finishes.floors[id];
  if (!f) return;
  const i = f.layers.findIndex((l) => l.id === layerId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= f.layers.length) return;
  const layers = [...f.layers];
  [layers[i], layers[j]] = [layers[j], layers[i]];
  updateFloorFinish(id, { layers }, 'Порядок слоёв пола');
}

/** Минимальная толщина стяжки при выравнивании, мм (пример). */
export const MIN_SCREED = 10;

/** Толщина стяжки, при которой чистый пол будет на отметке target; null — нельзя (нет стяжки или тоньше минимума). */
export function screedFor(f: FloorFinish, target: number): { layer: FloorLayer; thickness: number } | { error: string } {
  const screed = [...f.layers].reverse().find((l) => l.kind === 'screed');
  if (!screed) return { error: 'Нет слоя «Стяжка» — выровнять можно только им (покрытие не меняем)' };
  const t = Math.round((screed.thickness + target - floorBuild(withFloorBase(variant(), f)).level) * 10) / 10;
  if (t < MIN_SCREED) return { error: `Стяжка стала бы ${String(t).replace('.', ',')} мм — меньше ${MIN_SCREED} мм. Понизьте основание или выровняйте соседа.` };
  return { layer: screed, thickness: t };
}

/** Выровнять чистый пол до отметки target, меняя только стяжку (финиш не трогаем). */
export function alignFloorLevel(id: Id, target: number): void {
  const f = variant().finishes.floors[id];
  if (!f) return;
  const r = screedFor(f, target);
  if ('error' in r) {
    flash(r.error);
    return;
  }
  updateFloorLayer(id, r.layer.id, { thickness: r.thickness });
}

// ───────────── Раскладка, плинтус, пороги (ТЗ 29.11 п. 51) ─────────────

/** Задать / изменить раскладку (patch null — убрать). Поле со значением undefined в patch — убрать поле. */
export function setFloorLayout(id: Id, patch: Partial<FloorLayout> | null, label = 'Раскладка пола'): void {
  if (floorsLocked()) return;
  const v = variant();
  const f = v.finishes.floors[id];
  if (!f) return;
  if (patch === null) {
    const { layout: _l, ...rest } = f;
    // главное покрытие полотна убрали — остальные полотна становятся самостоятельными
    const floors: Record<Id, FloorFinish> = { ...v.finishes.floors, [id]: rest };
    for (const x of Object.values(floors)) if (x.layout?.canvasId === id && x.id !== id) floors[x.id] = { ...x, layout: { ...x.layout, canvasId: undefined } };
    return commitFloors('Без раскладки', floors);
  }
  const base0 = f.layout ?? defaultLayout(getMaterial(project(), f.materialId));
  // ряд у порога — для прежних направления и рисунка; поменялись — ряд как обычно
  const base = ['angle', 'pattern', 'origin', 'offset', 'joint'].some((k) => k in patch) ? { ...base0, doorRow: undefined } : base0;
  const layout = { ...base, ...patch } as FloorLayout;
  for (const k of Object.keys(patch) as (keyof FloorLayout)[]) if (patch[k] === undefined) delete layout[k];
  commitFloors(label, { ...v.finishes.floors, [id]: { ...f, layout } });
}

/** Подобрать начальную точку с минимумом узких подрезок и подрезок (для полотна — у главного покрытия). */
export function optimizeFloorLayout(id: Id): void {
  const v = variant();
  const f = v.finishes.floors[id];
  if (!f?.layout) return;
  const r = bestOrigin(v, project(), id);
  if (!r) return flash('Раскладка не считается: у материала нет длины и ширины элемента');
  const master = layoutMaster(v, f);
  if (r.narrow === r.before.narrow && r.cuts === r.before.cuts) return flash(`Лучше не нашлось: узких подрезок ${r.narrow}, подрезок ${r.cuts}`);
  setFloorLayout(master.id, { origin: { x: Math.round(r.origin.x), y: Math.round(r.origin.y) } }, 'Подбор сдвига раскладки');
  flash(`Сдвиг подобран: узких подрезок ${r.before.narrow} → ${r.narrow}, подрезок ${r.before.cuts} → ${r.cuts}`);
}

/** Единое полотно: это покрытие ложится по сетке главного (masterId); null — своё полотно. */
export function joinFloorCanvas(id: Id, masterId: Id | null): void {
  const v = variant();
  const m = masterId ? v.finishes.floors[masterId] : null;
  if (masterId && !m) return;
  const floors = { ...v.finishes.floors };
  if (m && !m.layout) floors[m.id] = { ...m, layout: { ...defaultLayout(getMaterial(project(), m.materialId)), canvasId: m.id } };
  else if (m && m.layout && m.layout.canvasId !== m.id) floors[m.id] = { ...m, layout: { ...m.layout, canvasId: m.id } };
  const f = floors[id];
  if (!f) return;
  const lay = f.layout ?? defaultLayout(getMaterial(project(), f.materialId));
  floors[id] = { ...f, layout: { ...lay, canvasId: masterId ?? undefined, ...(masterId ? { pattern: floors[masterId].layout!.pattern } : {}) } };
  commitFloors(masterId ? 'Единое полотно' : 'Своё полотно', floors);
}

/** Покрытия одного полотна (главное — первым). Одно — полотна нет. */
export function canvasMembers(v: Variant, id: Id): FloorFinish[] {
  const f = v.finishes.floors[id];
  if (!f?.layout?.canvasId) return f ? [f] : [];
  const master = layoutMaster(v, f);
  const cid = master.layout?.canvasId ?? master.id;
  const rest = Object.values(v.finishes.floors).filter((x) => x.id !== master.id && x.layout?.canvasId === cid && x.layout && v.finishes.floors[cid]?.layout);
  return [master, ...rest];
}

/** Отдельное полотно с тем же положением сетки (ничего не сдвигается на плане). */
function ownPose(v: Variant, id: Id): Partial<FloorLayout> {
  const s = floorLayoutOf(v, project(), id)?.spec;
  return s ? { origin: { x: Math.round(s.origin.x * 10) / 10, y: Math.round(s.origin.y * 10) / 10 }, angle: s.angle } : {};
}

/**
 * Отсоединить покрытие от единого полотна: его раскладка остаётся на месте, но правится отдельно. Отсоединяют главное —
 * главным становится следующее (сетка у остальных не меняется). Одна запись в истории.
 */
export function detachFromCanvas(id: Id): void {
  if (floorsLocked()) return;
  const v = variant();
  const members = canvasMembers(v, id);
  if (members.length < 2) return;
  const floors = { ...v.finishes.floors };
  const f = floors[id];
  floors[id] = { ...f, layout: { ...f.layout!, ...ownPose(v, id), canvasId: undefined } };
  if (members[0].id === id) {
    const [next, ...others] = members.slice(1);
    floors[next.id] = { ...next, layout: { ...next.layout!, ...ownPose(v, next.id), canvasId: others.length ? next.id : undefined } };
    for (const o of others) floors[o.id] = { ...o, layout: { ...o.layout!, canvasId: next.id } };
  }
  commitFloors('Комната отсоединена от полотна', floors);
}

/** Разделить единое полотно: у каждого покрытия своё, сетка на месте. */
export function splitCanvas(id: Id): void {
  if (floorsLocked()) return;
  const v = variant();
  const members = canvasMembers(v, id);
  if (members.length < 2) return;
  const floors = { ...v.finishes.floors };
  for (const x of members) floors[x.id] = { ...x, layout: { ...x.layout!, ...ownPose(v, x.id), canvasId: undefined } };
  commitFloors('Полотно разделено', floors);
}

export function setSkirting(id: Id, patch: { materialId?: Id; off?: boolean }): void {
  const f = variant().finishes.floors[id];
  if (!f) return;
  const s = { ...f.skirting, ...patch };
  if (!s.materialId) delete s.materialId;
  if (!s.off) delete s.off;
  updateFloorFinish(id, { skirting: Object.keys(s).length ? s : undefined }, s.off ? 'Без плинтуса' : 'Плинтус');
}

// ───────────── Покрытие по материалу и несколько комнат сразу (11.12.2026) ─────────────

const TILE_CATS = new Set(['porcelain', 'ceramic', 'stone']);
const UNDERLAY_CATS = new Set(['laminate', 'parquetBoard', 'engineered']);
const WET = new Set(['bathroom', 'toilet']);

/**
 * Слои пола под выбранный материал (снизу вверх) — как шаблоны: стяжка 50; плитка — клей 5, в ванной и санузле ещё
 * гидроизоляция 2; ламинат и доска — подложка 3; остальное (винил, линолеум, ковролин, наливной) — прямо на стяжку.
 */
export function layersFor(materialId: Id, roomType: string | undefined, mat?: FinishMaterial): FloorLayer[] {
  const m = mat ?? getMaterial(project(), materialId);
  const cat = m?.category ?? 'laminate';
  const fin: FloorLayer = { id: uid(), kind: 'finish', thickness: m?.thickness ?? 10, materialId };
  const screed: FloorLayer = { id: uid(), kind: 'screed', thickness: 50, materialId: 'std-screed' };
  const wet = roomType !== undefined && WET.has(roomType);
  if (TILE_CATS.has(cat))
    return [
      screed,
      ...(wet ? [{ id: uid(), kind: 'waterproof' as const, thickness: 2, materialId: 'std-waterproof' }] : []),
      { id: uid(), kind: 'adhesive', thickness: 5, materialId: 'std-tileAdhesive' },
      fin,
    ];
  if (UNDERLAY_CATS.has(cat)) return [screed, { id: uid(), kind: 'underlay', thickness: 3, materialId: 'std-underlay' }, fin];
  return [screed, fin];
}

/** Покрытие комнаты / зоны нужным материалом (без записи): есть — меняется материал, нет — слои по материалу. */
/** Раскладка под новый материал (своя лучшая или ранее выбранная для него). */
function relayout(f: FloorFinish, materialId: Id): Partial<FloorFinish> {
  const m = getMaterial(project(), materialId);
  // раскладки ещё не было (покрытие без рисунка) — у штучного материала сразу рисунок по умолчанию (14.12.2026: не «однотонное полотно»)
  if (!f.layout) return m?.length && m?.width ? { layout: defaultLayout(m) } : {};
  const layout = layoutForMaterial(f.layout, f.materialId, materialId, m);
  return layout ? { layout } : {};
}

function withMaterial(floors: Record<Id, FloorFinish>, target: FloorTarget, materialId: Id, roomType: string | undefined, swap = false): Id {
  const same = Object.values(floors).find((f) => sameTarget(f.target, target));
  if (same && swap) {
    floors[same.id] = { ...same, materialId, layers: swapFloorLayers(same.layers, materialId), ...relayout(same, materialId) };
    return same.id;
  }
  if (same) {
    const m = getMaterial(project(), materialId);
    const i = same.layers.findIndex((l) => l.kind === 'finish');
    const prev = i >= 0 ? same.layers[i] : null;
    const fin: FloorLayer = { ...(prev ?? { id: uid(), kind: 'finish' as const }), materialId, thickness: m?.thickness ?? prev?.thickness ?? 10 };
    const layers = i >= 0 ? same.layers.map((l, k) => (k === i ? fin : l)) : [...same.layers, fin];
    floors[same.id] = { ...same, materialId, layers, ...relayout(same, materialId) };
    return same.id;
  }
  const id = uid();
  const m = getMaterial(project(), materialId);
  floors[id] = { id, target, materialId, layers: layersFor(materialId, roomType), ...(m?.length && m?.width ? { layout: defaultLayout(m) } : {}) };
  if (floors[id].layout) firstSeams(floors, id);
  return id;
}

/** Покрытие одной комнаты / зоны выбранным материалом (плитка с образцом в панели). */
export function addFloorWithMaterial(target: FloorTarget, materialId: Id, roomType: string | undefined): Id | null {
  if (floorsLocked()) return null;
  const floors = { ...variant().finishes.floors };
  const had = Object.values(floors).some((f) => sameTarget(f.target, target));
  const id = withMaterial(floors, target, materialId, roomType);
  commitFloors(had ? 'Материал пола' : 'Новое покрытие пола', floors);
  return id;
}

/** Комнаты, у которых новое покрытие потребует других слоев: «Кухня: было … / станет …». */
export function floorSwapNotes(labelIds: Id[], materialId: Id): string[] {
  const v = variant();
  const out: string[] = [];
  for (const labelId of labelIds) {
    const f = Object.values(v.finishes.floors).find((x) => x.target.kind === 'room' && x.target.labelId === labelId);
    const n = f && floorSwapNote(f, materialId);
    if (n) out.push(`${v.roomLabels[labelId]?.name ?? 'Комната'}\nБыло: ${n.before}\nСтанет: ${n.after}\n${dhText(n.dh)}`);
  }
  return out;
}

/**
 * Несколько комнат одним действием: одно покрытие; canvas — единое полотно (общая сетка раскладки от первой комнаты:
 * ряды продолжаются через проёмы). Одна запись в истории.
 */
export function floorForRooms(rooms: { labelId: Id; type?: string }[], materialId: Id, canvas: boolean, swap = true): number {
  if (floorsLocked() || !rooms.length) return 0;
  const floors = { ...variant().finishes.floors };
  const ids = rooms.map((r) => withMaterial(floors, { kind: 'room', labelId: r.labelId }, materialId, r.type, swap));
  const m = getMaterial(project(), materialId);
  const layable = !!(m?.length && m?.width);
  if (canvas && layable && ids.length > 1) {
    const master = floors[ids[0]];
    const lay = master.layout ?? defaultLayout(m);
    floors[master.id] = { ...master, layout: { ...lay, canvasId: master.id } };
    for (const id of ids.slice(1)) {
      const f = floors[id];
      floors[id] = { ...f, layout: { ...(f.layout ?? defaultLayout(m)), canvasId: master.id, pattern: lay.pattern } };
    }
  } else if (!canvas)
    // своё полотно у каждой (ранее общее — разъединяется только у этих комнат)
    for (const id of ids) {
      const f = floors[id];
      if (f.layout?.canvasId && f.layout.canvasId !== f.id) floors[id] = { ...f, layout: { ...f.layout, canvasId: undefined } };
    }
  commitFloors(canvas && layable && ids.length > 1 ? `Единое полотно: ${ids.length} комн.` : `Пол: ${ids.length} комн.`, floors);
  return ids.length;
}

/** Стандартные слои под текущее покрытие (как при назначении: стяжка, гидроизоляция в мокрых, клей / подложка). null — уже такие. */
export function standardLayersNote(id: Id, roomType: string | undefined): { before: string; after: string; dh: number; layers: FloorLayer[] } | null {
  const f = variant().finishes.floors[id];
  if (!f?.materialId) return null;
  const layers = layersFor(f.materialId, roomType);
  const sig = (ls: FloorLayer[]) => ls.map((l) => `${l.kind}:${l.thickness}:${l.materialId ?? ''}`).join(',');
  if (sig(layers) === sig(f.layers)) return null;
  const dh = floorBuild({ ...f, layers }).level - floorBuild(f).level;
  return { before: `${layerLine(f.layers)} = ${floorBuild(f).thickness} мм`, after: `${layerLine(layers)} = ${floorBuild({ ...f, layers }).thickness} мм`, dh, layers };
}

/** «Восстановить стандартные слои»: окно «было / станет», покрытие и отметка основания — те же. */
export function restoreStandardLayers(id: Id, roomType: string | undefined): void {
  const note = standardLayersNote(id, roomType);
  if (!note) return flash('Слои уже стандартные для этого покрытия');
  askChoice('Восстановить стандартные слои', `Было: ${note.before}\nСтанет: ${note.after}\n${dhText(note.dh)}`, [
    { label: 'Отмена', run: () => {} },
    { label: 'Восстановить', primary: true, run: () => updateFloorFinish(id, { layers: note.layers }, 'Стандартные слои пола') },
  ]);
}

// ───── швы между помещениями (14.12.2026; geometry/floorSeams.ts) ─────

/** Задать начало сетки покрытию: у полотна — ведущему, у общей сетки соседей — всем, у кого нет своего начала. */
function putOrigin(v: Variant, floors: Record<Id, FloorFinish>, id: Id, origin: Point, extra: Partial<FloorLayout> = { doorRow: undefined }): void {
  const tmp = { ...v, finishes: { ...v.finishes, floors } };
  const f = floors[id];
  const master = layoutMaster(tmp, f);
  floors[master.id] = { ...floors[master.id], layout: { ...floors[master.id].layout!, origin, ...extra } };
  for (const x of autoGroup(tmp, master.id)) if (x.id !== master.id && !x.layout?.origin) floors[x.id] = { ...x, layout: { ...x.layout!, origin } };
}

/** Точка у проёма между двумя покрытиями (нет — null). */
function doorBetween(v: Variant, a: Id, b: Id): Point | null {
  const s = doorSteps(v).find((x) => (x.a.finishId === a && x.b.finishId === b) || (x.a.finishId === b && x.b.finishId === a));
  return s?.at ?? null;
}

/** Новое покрытие с раскладкой у соседа с другим покрытием: швы стыкуются у проёма; подгоняется меньшее неразрывное полотно. */
function firstSeams(floors: Record<Id, FloorFinish>, id: Id): void {
  const v0 = variant();
  const tmp = { ...v0, finishes: { ...v0.finishes, floors } };
  const me = floors[id];
  const ns = [...(floorNeighbours(tmp).get(id) ?? [])].map((n) => floors[n]).filter((n) => n?.layout && n.materialId !== me.materialId);
  if (!ns.length) return;
  // сосед с самым большим полотном — опора
  const other = ns.sort((a, b) => continuousArea(tmp, b.id) - continuousArea(tmp, a.id))[0];
  const adj = smallerSide(tmp, id, other.id);
  const fixed = adj === id ? other.id : id;
  const adjF = floors[adj];
  if (adjF.layout?.origin) return; // своё начало, заданное вручную, не трогаем
  const at = doorBetween(tmp, id, other.id);
  const sa = floorLayoutOf(tmp, project(), adj)?.spec;
  const sf = floorLayoutOf(tmp, project(), fixed)?.spec;
  if (!at || !sa || !sf) return;
  const o = alignedOrigin(sa, sf, at);
  if (o) putOrigin(v0, floors, adj, o);
}

/** «Шов к шву» с соседним покрытием у проёма: подгоняется то, которое правят (id). */
export function alignSeamWith(id: Id, otherId: Id): void {
  if (floorsLocked()) return;
  const v = variant();
  const at = doorBetween(v, id, otherId);
  const sa = floorLayoutOf(v, project(), id)?.spec;
  const so = floorLayoutOf(v, project(), otherId)?.spec;
  if (!at || !sa || !so) return flash('Шов не состыковать: нет общего проёма или у покрытия нет раскладки');
  const o = alignedOrigin(sa, so, at);
  if (!o) return flash('Шов не состыковать: направления раскладки разные (не кратны 90°)');
  const floors = { ...v.finishes.floors };
  putOrigin(v, floors, id, o);
  commitFloors('Шов к шву у проёма', floors);
}

/** Швы соседа в проёме: σ (мм от края порога) — для выбора «по одному шву». */
export function doorJoinSeams(id: Id, otherId: Id): number[] {
  const v = variant();
  const th = thresholdBetween(v, id, otherId);
  const so = floorLayoutOf(v, project(), otherId)?.spec;
  return th && so ? doorSeams(so, th) : [];
}

/**
 * Стык у порога (14.12.2026, по рисункам пользователя): раскладка покрытия id стыкуется со швами соседа otherId в проёме.
 * center — доска по центру плитки; both — ряд у порога подрезан по обоим швам плитки; one — стык досок на шве seam (σ от края порога).
 */
export function joinAtDoor(id: Id, otherId: Id, mode: DoorJoinMode, seam?: number): void {
  if (floorsLocked()) return;
  const v = variant();
  const th = thresholdBetween(v, id, otherId);
  const sa = floorLayoutOf(v, project(), id)?.spec;
  const so = floorLayoutOf(v, project(), otherId)?.spec;
  if (!th || !sa || !so) return flash('Стык у порога: нет общего проёма или у покрытия нет раскладки');
  // участок вдоль порога, куда нужны стыки ряда: проекция всего полотна покрытия
  const master = layoutMaster(v, v.finishes.floors[id]);
  const ids = new Set(Object.values(v.finishes.floors).filter((x) => x.id === master.id || x.id === id || (!!x.layout?.canvasId && x.layout.canvasId === (master.layout?.canvasId ?? master.id))).map((x) => x.id));
  const len = Math.hypot(th.b.x - th.a.x, th.b.y - th.a.y);
  const d = { x: (th.b.x - th.a.x) / len, y: (th.b.y - th.a.y) / len };
  const σs = floorPieces(v)
    .filter((pc) => ids.has(pc.finishId))
    .flatMap((pc) => pc.polys.flat(2))
    .map((q) => (q.x - th.a.x) * d.x + (q.y - th.a.y) * d.y);
  const r = doorJoin(sa, so, th, mode, [Math.min(0, ...σs), Math.max(len, ...σs)], seam);
  if ('error' in r) return flash(r.error);
  const floors = { ...v.finishes.floors };
  const round = (q: Point) => ({ x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10 });
  putOrigin(v, floors, id, round(r.origin), { angle: r.angle, doorRow: r.row ? { a: r.row.a, b: r.row.b, joints: r.row.joints, mode, with: otherId } : undefined });
  commitFloors(mode === 'center' ? 'Стык у порога: по центру' : mode === 'both' ? 'Стык у порога: по двум швам' : 'Стык у порога: по шву', floors);
}

/** «Шов сюда»: шов по линии a–b (порог, край проёма, грань стены) с отступом offset мм. */
export function seamHere(id: Id, a: Point, b: Point, offset = 0): void {
  if (floorsLocked()) return;
  const v = variant();
  const spec = floorLayoutOf(v, project(), id)?.spec;
  if (!spec) return flash('У покрытия нет раскладки');
  const floors = { ...v.finishes.floors };
  putOrigin(v, floors, id, seamToLine(spec, a, b, offset));
  commitFloors('Шов по линии', floors);
}

/** Своя сетка / продолжать сетку соседей с тем же покрытием. */
export function setOwnGrid(id: Id, own: boolean): void {
  const v = variant();
  const f = v.finishes.floors[id];
  if (!f?.layout) return;
  const spec = floorLayoutOf(v, project(), id)?.spec;
  // своя — остаётся на месте (начало записывается), общая — начало снимается
  const layout = own ? { ...f.layout, ownGrid: true, origin: f.layout.origin ?? spec?.origin } : { ...f.layout, ownGrid: undefined, origin: undefined };
  commitFloors(own ? 'Своя сетка' : 'Сетка соседних комнат', { ...v.finishes.floors, [id]: { ...f, layout } });
}

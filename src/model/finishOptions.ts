// Варианты отделки внутри одного варианта планировки (ТЗ 29.11.2026, п. 55): «Отделка 1 — Светлая», «Отделка 2 — Дуб и графит»…
// Геометрия одна; вариант отделки — снимок внешнего вида: пол / стены / потолок (Finishes), отделка корпусной мебели (фасады,
// корпус, детали, ручки), материалы не-корпусной мебели (ткань, дерево), столешницы, полотна дверей.
// Действующий вариант отделки живёт прямо в данных (variant.finishes, CabinetSpec, Countertop…), поэтому всё остальное
// (3D, план, проверки, смета) работает как прежде; сохранённые — в variant.finishOptions. Переключение: текущий вид → снимок
// действующего, снимок выбранного → данные. Геометрия меняется в одном месте и сразу действует для всех вариантов отделки;
// ссылки на исчезнувшие стены, комнаты и предметы отмечаются (lostRefs), отделка стен при разделении стены переезжает
// по геометрии (rehostWallFinishes), неоднозначное — помечается для пользователя (WallFinish.review).
// Без React, Konva и стора.
import { cross, dist, dot, normalize, sub } from '../geometry/vec';
import { cabinetOf, defaultCabinet, type CabinetSpec } from './cabinet';
import { emptyFinishes, type Finishes, type WallFinish, type WallRegion } from './finish';
import { applyModuleParts } from './moduleParts';
import { furnitureSig } from './ownership';
import type { ParamValue } from './param';
import type { Countertop, FurnitureItem, Id, Variant } from './types';

/** Поля шкафа верхнего уровня, относящиеся к отделке (как часть «Отделка» у «Моих модулей»). */
const CABINET_LOOK_KEYS = ['bodyColor', 'facadeColor', 'bodyMaterial', 'facadeMaterial', 'bodyPerPart', 'looks'] as const;

const withoutLook = <T extends { color?: string; material?: string }>(o: T): Omit<T, 'color' | 'material'> => {
  const { color: _c, material: _m, ...rest } = o;
  return rest;
};

/**
 * Стандартный вид предмета — как только что поставленного из каталога (решение 11.12.2026: новый вариант с мебелью, но без отделки):
 * у шкафа — материалы и цвета корпуса и фасадов по умолчанию, без своих цветов фасадов, деталей, ручки и подсветки;
 * у не-корпусной — без параметров-видов (ткань, дерево — значения семейства). Конструкция и размеры не меняются.
 * Предмет со снимком сборки кухни, не изменённый вручную, таким и остаётся (снимок пересчитывается).
 */
export function plainLook(f: FurnitureItem, lookKeys?: (f: FurnitureItem) => string[]): FurnitureItem {
  let next = f;
  if (f.cabinet) {
    const c = f.cabinet;
    const d = defaultCabinet(f);
    const out: CabinetSpec = {
      ...c,
      handle: { ...c.handle, color: d.handle.color },
      sections: c.sections.map((s) => {
        const facades = Object.fromEntries(Object.entries(s.facades ?? {}).map(([k, o]) => [k, withoutLook(o)] as const).filter(([, o]) => Object.keys(o).length));
        const { facades: _f, ...rest } = s;
        return Object.keys(facades).length ? { ...rest, facades } : rest;
      }),
    };
    const o = out as unknown as Record<string, unknown>;
    for (const k of CABINET_LOOK_KEYS) {
      if (d[k] === undefined) delete o[k];
      else o[k] = structuredClone(d[k]);
    }
    if (out.handle.color === undefined) delete (out.handle as { color?: string }).color;
    if (c.light) out.light = d.light?.color ? { ...c.light, color: d.light.color } : (({ color: _c, ...l }) => l)(c.light);
    if (c.panels) out.panels = Object.fromEntries(Object.entries(c.panels).map(([k, p]) => [k, withoutLook(p ?? {})])) as CabinetSpec['panels'];
    next = { ...next, cabinet: out };
  }
  if (f.param) {
    const keys = lookKeys ? new Set(lookKeys(f)) : null;
    const isLook = (k: string, x: ParamValue | undefined) => (keys ? keys.has(k) : isLookValue(x));
    const strip = (o: Record<string, ParamValue> | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([k, x]) => !isLook(k, x)));
    const parts = Object.fromEntries(Object.entries(f.param.parts ?? {}).map(([k, o]) => [k, strip(o)] as const).filter(([, o]) => Object.keys(o).length));
    const { parts: _p, ...param } = f.param;
    next = { ...next, param: { ...param, v: strip(f.param.v), ...(Object.keys(parts).length ? { parts } : {}) } };
  }
  if (next !== f && f.kitchenSig && furnitureSig(f) === f.kitchenSig) next = { ...next, kitchenSig: furnitureSig(next) };
  return next;
}

/** Столешница в стандартном виде: без своего материала и цвета. */
export const plainCountertop = (c: Countertop): Countertop => withoutLook(c) as Countertop;

export interface FurnitureLook {
  /** Конструкция шкафа на момент снимка — из неё переносится только отделка (applyModuleParts 'finish'). */
  cabinet?: CabinetSpec;
  /** Не-корпусная мебель: значения параметров-видов (общие и у элементов). */
  param?: { v: Record<string, ParamValue>; parts?: Record<string, Record<string, ParamValue>> };
}

export interface FinishOption {
  id: Id;
  name: string;
  finishes: Finishes;
  furniture: Record<Id, FurnitureLook>;
  countertops: Record<Id, { material?: string; color?: string }>;
  doors: Record<Id, { leafMaterial?: string }>;
}

export interface FinishOptions {
  /** Все варианты отделки, включая действующий (его снимок обновляется при переключении). */
  list: FinishOption[];
  active: Id;
}

/** Ключи параметров-видов у не-корпусной мебели: значение — материал или «#цвет». */
const isLookValue = (x: ParamValue | undefined) => typeof x === 'string' && (x.startsWith('#') || /^[a-z][\w-]*$/i.test(x));

function paramLooks(f: FurnitureItem, lookKeys?: (f: FurnitureItem) => string[]): FurnitureLook['param'] | undefined {
  const p = f.param;
  if (!p) return undefined;
  const keys = lookKeys ? new Set(lookKeys(f)) : null;
  const pick = (o: Record<string, ParamValue> | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([k, x]) => (keys ? keys.has(k) : isLookValue(x))));
  const v = pick(p.v);
  const parts = Object.fromEntries(Object.entries(p.parts ?? {}).map(([k, o]) => [k, pick(o)] as const).filter(([, o]) => Object.keys(o).length));
  return Object.keys(v).length || Object.keys(parts).length ? { v, ...(Object.keys(parts).length ? { parts } : {}) } : undefined;
}

/** Снимок внешнего вида варианта планировки. lookKeys — какие параметры не-корпусной мебели считаются видом (из семейств). */
export function snapshotFinish(v: Variant, id: Id, name: string, lookKeys?: (f: FurnitureItem) => string[]): FinishOption {
  const furniture: FinishOption['furniture'] = {};
  for (const f of Object.values(v.furniture)) {
    const c = f.cabinet ?? null;
    const param = paramLooks(f, lookKeys);
    if (c || param) furniture[f.id] = { ...(c ? { cabinet: structuredClone(c) } : {}), ...(param ? { param } : {}) };
  }
  const countertops = Object.fromEntries(Object.values(v.countertops).map((c) => [c.id, { ...(c.material ? { material: c.material } : {}), ...(c.color ? { color: c.color } : {}) }]));
  const doors = Object.fromEntries(
    Object.values(v.openings)
      .filter((o) => o.kind === 'door')
      .map((o) => [o.id, o.leafMaterial ? { leafMaterial: o.leafMaterial } : {}]),
  );
  return { id, name, finishes: structuredClone(v.finishes), furniture, countertops, doors };
}

/** Положить снимок на данные: только внешний вид; предметов, которых больше нет, — не касается. */
export function applyFinishOption(v: Variant, o: FinishOption): Variant {
  const furniture = { ...v.furniture };
  for (const [id, look] of Object.entries(o.furniture)) {
    const f = furniture[id];
    if (!f) continue;
    let next = f;
    if (look.cabinet) {
      const c = f.cabinet ?? cabinetOf(f);
      if (c) next = { ...next, cabinet: applyModuleParts(f, c, { ...f, type: f.type, cabinet: look.cabinet }, ['finish']).patch.cabinet };
    }
    if (look.param && f.param) {
      const parts = { ...f.param.parts };
      for (const [el, vals] of Object.entries(look.param.parts ?? {})) parts[el] = { ...parts[el], ...vals };
      next = { ...next, param: { ...f.param, v: { ...f.param.v, ...look.param.v }, ...(Object.keys(parts).length ? { parts } : {}) } };
    }
    furniture[id] = next;
  }
  // у предмета, которого не было в снимке (добавлен позже), вид остаётся как есть
  const countertops = { ...v.countertops };
  for (const [id, l] of Object.entries(o.countertops)) {
    const c = countertops[id];
    if (!c) continue;
    const { material: _m, color: _c, ...rest } = c;
    countertops[id] = { ...rest, ...l };
  }
  const openings = { ...v.openings };
  for (const [id, l] of Object.entries(o.doors)) {
    const d = openings[id];
    if (!d) continue;
    const { leafMaterial: _l, ...rest } = d;
    openings[id] = { ...rest, ...l };
  }
  return { ...v, finishes: structuredClone(o.finishes), furniture, countertops, openings };
}

/**
 * Список вариантов отделки (нет — один неявный «Отделка 1»). Снимок действующего здесь не обновляется (он живёт в данных) —
 * для переключения и копии берётся withActiveSnapshot.
 */
export function finishOptionsOf(v: Variant, _lookKeys?: (f: FurnitureItem) => string[]): FinishOptions {
  return v.finishOptions ?? { list: [{ id: 'finish-1', name: 'Отделка 1', finishes: v.finishes, furniture: {}, countertops: {}, doors: {} }], active: 'finish-1' };
}

/** Обновить снимок действующего варианта текущими данными (перед переключением, копией, сравнением). */
export function withActiveSnapshot(v: Variant, lookKeys?: (f: FurnitureItem) => string[]): FinishOptions {
  const o = finishOptionsOf(v, lookKeys);
  const cur = o.list.find((x) => x.id === o.active);
  return { ...o, list: o.list.map((x) => (x.id === o.active ? snapshotFinish(v, x.id, cur?.name ?? x.name, lookKeys) : x)) };
}

export function switchFinishOption(v: Variant, id: Id, lookKeys?: (f: FurnitureItem) => string[]): Variant {
  const o = withActiveSnapshot(v, lookKeys);
  const to = o.list.find((x) => x.id === id);
  if (!to || id === o.active) return v;
  return { ...applyFinishOption(v, to), finishOptions: { ...o, active: id } };
}

/** Новый вариант отделки: копия действующего или пустой (без отделки пола, стен и потолка; мебель — как сейчас). Становится действующим. */
export function addFinishOption(v: Variant, newId: Id, name: string, mode: 'copy' | 'empty', lookKeys?: (f: FurnitureItem) => string[]): Variant {
  const o = withActiveSnapshot(v, lookKeys);
  const snap = snapshotFinish(v, newId, name, lookKeys);
  // пустая — без пола, стен, потолка; работы и доп. расходы сметы остаются
  const opt = mode === 'empty' ? { ...snap, finishes: { ...emptyFinishes(), ...(snap.finishes.extras ? { extras: snap.finishes.extras } : {}) } } : snap;
  return { ...applyFinishOption(v, opt), finishOptions: { list: [...o.list, opt], active: newId } };
}

export function copyFinishOption(v: Variant, fromId: Id, newId: Id, name: string, lookKeys?: (f: FurnitureItem) => string[]): Variant {
  const o = withActiveSnapshot(v, lookKeys);
  const src = o.list.find((x) => x.id === fromId);
  if (!src) return v;
  const opt: FinishOption = { ...structuredClone(src), id: newId, name };
  return { ...applyFinishOption(v, opt), finishOptions: { list: [...o.list, opt], active: newId } };
}

export function renameFinishOption(v: Variant, id: Id, name: string, lookKeys?: (f: FurnitureItem) => string[]): Variant {
  const o = finishOptionsOf(v, lookKeys);
  return { ...v, finishOptions: { ...o, list: o.list.map((x) => (x.id === id ? { ...x, name } : x)) } };
}

/** Удалить вариант отделки (последний нельзя). Удалили действующий — действует соседний. */
export function deleteFinishOption(v: Variant, id: Id, lookKeys?: (f: FurnitureItem) => string[]): Variant | null {
  const o = withActiveSnapshot(v, lookKeys);
  if (o.list.length < 2 || !o.list.some((x) => x.id === id)) return null;
  const i = o.list.findIndex((x) => x.id === id);
  const list = o.list.filter((x) => x.id !== id);
  if (id !== o.active) return { ...v, finishOptions: { list, active: o.active } };
  const to = list[Math.max(0, i - 1)];
  return { ...applyFinishOption(v, to), finishOptions: { list, active: to.id } };
}

// ───── потерянные ссылки ─────

export interface LostRef {
  kind: 'floor' | 'wall' | 'ceiling' | 'furniture' | 'countertop' | 'door' | 'review';
  id: Id;
  text: string;
}

/** Что в варианте отделки ссылается на то, чего в планировке больше нет (или требует проверки после разделения стены). */
export function lostRefs(v: Variant, f: Finishes, o?: Pick<FinishOption, 'furniture' | 'countertops' | 'doors'>): LostRef[] {
  const out: LostRef[] = [];
  const zones = v.zoneLabels ?? {};
  for (const x of Object.values(f.floors)) {
    if (x.target.kind === 'room' && !v.roomLabels[x.target.labelId]) out.push({ kind: 'floor', id: x.id, text: 'пол удалённой комнаты' });
    if (x.target.kind === 'zone' && !zones[x.target.labelId]) out.push({ kind: 'floor', id: x.id, text: 'пол удалённой зоны' });
  }
  for (const x of Object.values(f.walls)) {
    if (!v.walls[x.wallId]) out.push({ kind: 'wall', id: x.id, text: 'отделка удалённой стены' });
    else if (x.review) out.push({ kind: 'review', id: x.id, text: x.review });
  }
  for (const x of Object.values(f.ceilings)) if (!v.roomLabels[x.labelId]) out.push({ kind: 'ceiling', id: x.id, text: 'потолок удалённой комнаты' });
  if (o) {
    for (const id of Object.keys(o.furniture)) if (!v.furniture[id]) out.push({ kind: 'furniture', id, text: 'вид удалённого предмета' });
    for (const id of Object.keys(o.countertops)) if (!v.countertops[id]) out.push({ kind: 'countertop', id, text: 'вид удалённой столешницы' });
    for (const id of Object.keys(o.doors)) if (!v.openings[id]) out.push({ kind: 'door', id, text: 'вид удалённой двери' });
  }
  return out;
}

/** Убрать потерянные ссылки (у пола, стен, потолка, мебели), пометки «проверьте» — снять. */
export function dropLost(v: Variant, f: Finishes, o?: FinishOption): { finishes: Finishes; option?: FinishOption } {
  const lost = lostRefs(v, f, o);
  const gone = new Set(lost.filter((x) => x.kind !== 'review').map((x) => `${x.kind}:${x.id}`));
  const keep = <T extends { id: Id }>(kind: string, r: Record<Id, T>) => Object.fromEntries(Object.entries(r).filter(([, x]) => !gone.has(`${kind}:${x.id}`)));
  const walls = Object.fromEntries(
    Object.entries(keep('wall', f.walls)).map(([k, x]) => {
      const { review: _r, ...rest } = x;
      return [k, rest as WallFinish];
    }),
  );
  const finishes: Finishes = { ...f, floors: keep('floor', f.floors), walls, ceilings: keep('ceiling', f.ceilings) };
  if (!o) return { finishes };
  const drop = <T>(kind: string, r: Record<Id, T>) => Object.fromEntries(Object.entries(r).filter(([id]) => !gone.has(`${kind}:${id}`)));
  return { finishes, option: { ...o, finishes, furniture: drop('furniture', o.furniture), countertops: drop('countertop', o.countertops), doors: drop('door', o.doors) } };
}

// ───── отделка стен при правке стен ─────

const regionX = (r: WallRegion): [number, number] | null => (r.kind === 'column' || r.kind === 'band' ? (r.kind === 'column' ? [r.from, r.to] : null) : r.kind === 'rect' ? [r.x0, r.x1] : r.kind === 'poly' ? [Math.min(...r.points.map((p) => p.x)), Math.max(...r.points.map((p) => p.x))] : null);

/** Перенести область на участок: x — из координат старой стены (s — начало участка, flip — направление обратное). */
function mapRegion(r: WallRegion, s: number, len: number, flip: boolean, lo: number, hi: number): WallRegion {
  const X = (x: number) => (flip ? s - x : x - s);
  const span = (a: number, b: number): [number, number] => {
    const p = [X(Math.max(a, lo)), X(Math.min(b, hi))].sort((x, y) => x - y);
    return [Math.max(0, p[0]), Math.min(len, p[1])];
  };
  if (r.kind === 'full') return lo <= 0.5 && hi >= len - 0.5 ? r : { kind: 'column', from: span(lo, hi)[0], to: span(lo, hi)[1] };
  if (r.kind === 'band') return { ...r };
  if (r.kind === 'column') {
    const [from, to] = span(r.from, r.to);
    return { kind: 'column', from, to };
  }
  if (r.kind === 'rect') {
    const [x0, x1] = span(r.x0, r.x1);
    return { ...r, x0, x1 };
  }
  return { kind: 'poly', points: r.points.map((p) => ({ x: X(p.x), y: p.y })) };
}

/**
 * После правки стен отделка стен остаётся на своих местах: стена та же — как была; разделили / слили / переподключили —
 * область переезжает на стены, лежащие на той же прямой, по геометрии (часть, попавшая на каждый участок). Многоугольник,
 * попавший на несколько участков, — на участок с наибольшей частью и пометка «проверьте» (review). Не нашлось — остаётся
 * со старой ссылкой (потерянная, видна в lostRefs).
 */
export function rehostWallFinishes(before: Variant, after: Variant, walls: Record<Id, WallFinish>, newId: () => Id): Record<Id, WallFinish> {
  const out: Record<Id, WallFinish> = {};
  for (const wf of Object.values(walls)) {
    const wb = before.walls[wf.wallId];
    const wa = after.walls[wf.wallId];
    if (!wb || (wa && wa.startNodeId === wb.startNodeId && wa.endNodeId === wb.endNodeId && sameNodes(before, after, wb.startNodeId, wb.endNodeId))) {
      out[wf.id] = wf;
      continue;
    }
    const a0 = before.nodes[wb.startNodeId];
    const b0 = before.nodes[wb.endNodeId];
    if (!a0 || !b0) {
      out[wf.id] = wf;
      continue;
    }
    const L0 = dist(a0, b0);
    const d0 = normalize(sub(b0, a0));
    // участки на той же прямой: [lo, hi] в координатах старой стены
    const pieces: { id: Id; lo: number; hi: number; s: number; len: number; flip: boolean }[] = [];
    for (const w of Object.values(after.walls)) {
      const a = after.nodes[w.startNodeId];
      const b = after.nodes[w.endNodeId];
      if (!a || !b) continue;
      const d = normalize(sub(b, a));
      if (Math.abs(cross(d, d0)) > 0.01) continue;
      if (Math.abs(cross(sub(a, a0), d0)) > Math.max(1, w.thickness / 2)) continue;
      const ta = dot(sub(a, a0), d0);
      const tb = dot(sub(b, a0), d0);
      const lo = Math.max(0, Math.min(ta, tb));
      const hi = Math.min(L0, Math.max(ta, tb));
      if (hi - lo < 1) continue;
      pieces.push({ id: w.id, lo, hi, s: ta, len: dist(a, b), flip: tb < ta });
    }
    if (!pieces.length) {
      out[wf.id] = wf;
      continue;
    }
    const xr = regionX(wf.region);
    const hits = pieces.filter((p) => !xr || Math.min(xr[1], p.hi) - Math.max(xr[0], p.lo) > 1);
    if (!hits.length) {
      out[wf.id] = wf;
      continue;
    }
    if (wf.region.kind === 'poly' && hits.length > 1) {
      const best = hits.reduce((m, p) => (Math.min(xr![1], p.hi) - Math.max(xr![0], p.lo) > Math.min(xr![1], m.hi) - Math.max(xr![0], m.lo) ? p : m));
      out[wf.id] = { ...wf, wallId: best.id, side: best.flip ? flipSide(wf.side) : wf.side, region: mapRegion(wf.region, best.s, best.len, best.flip, best.lo, best.hi), review: 'область на стене попала на несколько участков после разделения — проверьте' };
      continue;
    }
    hits.forEach((p, k) => {
      const id = k === 0 ? wf.id : newId();
      out[id] = { ...wf, id, wallId: p.id, side: p.flip ? flipSide(wf.side) : wf.side, region: mapRegion(wf.region, p.s, p.len, p.flip, p.lo, p.hi) };
    });
  }
  return out;
}

const flipSide = (s: 'min' | 'max'): 'min' | 'max' => (s === 'min' ? 'max' : 'min');
const sameNodes = (b: Variant, a: Variant, s: Id, e: Id) => {
  const ps = [b.nodes[s], a.nodes[s], b.nodes[e], a.nodes[e]];
  return ps.every(Boolean) && dist(ps[0], ps[1]) < 0.01 && dist(ps[2], ps[3]) < 0.01;
};

/** Правка стен: отделка стен — у действующего и у всех сохранённых вариантов отделки. */
export function rehostFinishes(before: Variant, after: Variant, newId: () => Id): Variant {
  if (before.walls === after.walls && before.nodes === after.nodes) return after;
  const walls = rehostWallFinishes(before, after, after.finishes.walls, newId);
  const fo = after.finishOptions;
  return {
    ...after,
    finishes: { ...after.finishes, walls },
    ...(fo ? { finishOptions: { ...fo, list: fo.list.map((x) => (x.id === fo.active ? x : { ...x, finishes: { ...x.finishes, walls: rehostWallFinishes(before, after, x.finishes.walls, newId) } })) } } : {}),
  };
}

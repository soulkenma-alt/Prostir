// Варианты планировки (решение 29.11.2026): основа квартиры — несущие стены и короба — общая для всех вариантов
// (правка в любом варианте переходит во все: это уточнение обмера); перегородки, условные границы, проёмы (в том числе
// в несущих стенах), комнаты и расстановка — свои у каждого варианта. Один вариант может быть отмечен «Исходной планировкой»
// (`Project.baselineVariantId`): его своя геометрия защищена от случайной правки.
import { uid } from './factory';
import { openingCenter, rehostOpenings, replanarize } from './ops';
import { rehostPoints } from './eng';
import { faceTees } from '../geometry/walls/tees';
import { plainCountertop, plainLook } from './finishOptions';
import { isBought } from './ownership';
import type { FurnitureItem, Id, Opening, Project, Variant, Wall, WallNode } from './types';

/** Общая основа: несущие стены (и их узлы) и короба (шахты, стояки). */
export const isBaseWall = (w: Wall) => w.kind === 'bearing';
const SHARED_PLAIN = ['boxes'] as const;

/** Стены и узлы варианта v с несущими стенами из src и собственными перегородками/границами v. */
function mergeWalls(src: Variant, v: Variant): Pick<Variant, 'nodes' | 'walls'> & { missing: boolean } {
  const own = Object.values(v.walls).filter((w) => !isBaseWall(w));
  // своих стен нет ни там, ни тут — общие объекты как есть
  if (!own.length && !Object.values(src.walls).some((w) => !isBaseWall(w))) return { nodes: src.nodes, walls: src.walls, missing: false };
  const walls: Record<Id, Wall> = {};
  for (const w of Object.values(src.walls)) if (isBaseWall(w)) walls[w.id] = w;
  for (const w of own) walls[w.id] = w;
  // узлы: несущие — из источника (своя стена, примкнувшая к углу, едет вместе с ним), остальные — свои
  const used = new Set<Id>();
  for (const w of Object.values(walls)) {
    used.add(w.startNodeId);
    used.add(w.endNodeId);
  }
  const nodes: Record<Id, WallNode> = {};
  let missing = false;
  for (const id of used) {
    const n = src.nodes[id] ?? v.nodes[id];
    if (!n) continue;
    if (!src.nodes[id]) missing = true;
    nodes[id] = n;
  }
  return { nodes, walls, missing };
}

/** Совпадают ли стены/узлы варианта с собранными (тогда вариант не пересобираем). */
function sameWalls(v: Variant, m: Pick<Variant, 'nodes' | 'walls'>): boolean {
  const a = Object.keys(m.walls);
  if (a.length !== Object.keys(v.walls).length || a.some((id) => v.walls[id] !== m.walls[id])) return false;
  const b = Object.keys(m.nodes);
  return b.length === Object.keys(v.nodes).length && b.every((id) => v.nodes[id] === m.nodes[id]);
}

/** Изменилась ли общая основа (несущие стены, их узлы, короба) между двумя состояниями одного варианта. */
export function baseChanged(a: Variant, b: Variant): boolean {
  if (SHARED_PLAIN.some((k) => a[k] !== b[k])) return true;
  if (a.walls === b.walls && a.nodes === b.nodes) return false;
  const ids = (v: Variant) => Object.values(v.walls).filter(isBaseWall);
  const wa = ids(a);
  const wb = ids(b);
  if (wa.length !== wb.length || wa.some((w) => b.walls[w.id] !== w)) return true;
  return wa.some((w) => a.nodes[w.startNodeId] !== b.nodes[w.startNodeId] || a.nodes[w.endNodeId] !== b.nodes[w.endNodeId]);
}

/**
 * Разнести общую основу из варианта source по всем вариантам проекта. `before` — состояние источника до правки:
 * если основа в нём не менялась, другие варианты не трогаются (иначе их стены пересобирались бы при каждой правке мебели).
 */
export function shareGeometry(p: Project, sourceId = p.activeVariantId, before?: Variant): Project {
  const src = p.variants.find((v) => v.id === sourceId);
  if (!src) return p;
  if (before && !baseChanged(before, src)) return p;
  let changed = false;
  const variants = p.variants.map((v) => {
    if (v.id === src.id) return v;
    const m = mergeWalls(src, v);
    const plainSame = SHARED_PLAIN.every((k) => v[k] === src[k]);
    if (plainSame && sameWalls(v, m)) return v;
    changed = true;
    let next: Variant = { ...v, nodes: m.nodes, walls: m.walls };
    for (const k of SHARED_PLAIN) (next as unknown as Record<string, unknown>)[k] = src[k];
    // свои проёмы и настенные точки — на прежних местах (несущую стену могли разделить или слить в другом варианте)
    next = { ...next, openings: rehostOpenings(v, next), points: rehostPoints(v, next) };
    // узел своей перегородки/границы пропал в источнике (стены там слились) — заново врезаем её в стены
    if (m.missing) next = replanarize(next);
    return next;
  });
  return changed ? { ...p, variants } : p;
}

/** Проём изменился по существу (тип, размер, место), а не только переехал на другой кусок той же стены. */
function openingChanged(a: Variant, b: Variant, x: Opening, y: Opening): boolean {
  if (x === y) return false;
  const { wallId: _wa, offset: _oa, ...restA } = x;
  const { wallId: _wb, offset: _ob, ...restB } = y;
  if (JSON.stringify(restA) !== JSON.stringify(restB)) return true;
  if (x.wallId === y.wallId) return Math.abs(x.offset - y.offset) > 0.5; // стена та же — проём едет вместе с ней
  const pa = openingCenter(a, x);
  const pb = openingCenter(b, y);
  return !pa || !pb || Math.hypot(pa.x - pb.x, pa.y - pb.y) > 1;
}

/**
 * Что изменилось в собственной геометрии варианта (перегородки, границы, проёмы) — для защиты исходной планировки.
 * null — ничего (правка несущих, мебели, отделки и названий разрешена).
 */
export function ownGeometryChange(a: Variant, b: Variant): string | null {
  if (a.walls !== b.walls || a.nodes !== b.nodes) {
    const own = (v: Variant) => Object.values(v.walls).filter((w) => !isBaseWall(w));
    const oa = own(a);
    if (oa.length !== own(b).length || oa.some((w) => b.walls[w.id] !== w)) return 'перегородки и границы';
    // своя стена та же, но её свободный узел сдвинулся (узлы на несущих едут вместе с ними — это разрешено)
    const base = new Set(
      Object.values(b.walls)
        .filter(isBaseWall)
        .flatMap((w) => [w.startNodeId, w.endNodeId]),
    );
    // конец на грани несущей стены едет за гранью (followTees) — тоже разрешено
    const onBase = (v: Variant) => faceTees(v).filter((t) => v.walls[t.wallId] && isBaseWall(v.walls[t.wallId]));
    for (const t of [...onBase(a), ...onBase(b)]) base.add(t.nodeId);
    if (oa.some((w) => [w.startNodeId, w.endNodeId].some((id) => !base.has(id) && a.nodes[id] !== b.nodes[id]))) return 'перегородки и границы';
  }
  if (a.openings !== b.openings) {
    const ia = Object.keys(a.openings ?? {});
    if (ia.length !== Object.keys(b.openings ?? {}).length) return 'проёмы';
    for (const id of ia) {
      const y = b.openings[id];
      if (!y || openingChanged(a, b, a.openings[id], y)) return 'проёмы';
    }
  }
  return null;
}

/**
 * Что взять из текущего варианта в новый (11.12.2026). Планировка (свои перегородки, границы, проёмы, комнаты и зоны)
 * берётся всегда (решение пользователя 11.12.2026). Несущие стены и короба — общие.
 */
export interface VariantKeep {
  /** Мебель, столешницы, собранные кухни, «Моя кухонная мебель» (не размещённая). */
  furniture: boolean;
  /** Инженерные точки, трассы, группы щитка. */
  eng: boolean;
  /** Зоны тёплого пола. */
  heating: boolean;
  /** Отделка пола, стен, потолков и варианты отделки. */
  finish: boolean;
}

export const KEEP_NOTHING: VariantKeep = { furniture: false, eng: false, heating: false, finish: false };
export const KEEP_ALL: VariantKeep = { furniture: true, eng: true, heating: true, finish: true };

/** Мебель берётся, отделка — нет: предметы в стандартном виде; купленная мебель — как есть (её цвета настоящие). */
function plainFurniture(items: Record<Id, FurnitureItem>, lookKeys?: (f: FurnitureItem) => string[]): Record<Id, FurnitureItem> {
  return Object.fromEntries(Object.entries(items).map(([id, f]) => [id, isBought(f) ? f : plainLook(f, lookKeys)]));
}

/**
 * Новый вариант: та же геометрия (стены, проёмы, короба, комнаты и условные границы — разбивка на комнаты и зоны та же)
 * и выбранное содержимое (`keep`). Без copyOf — «Новый пустой вариант» (только планировка), с copyOf без keep —
 * «Копия текущего» (всё). Исходный вариант не меняется. Решения 11.12.2026:
 * - тёплый пол без инженерии — зоны без связей с терморегулятором и группой щитка (назначить заново);
 * - мебель без отделки — в стандартном виде (кроме купленной), столешницы — без своего материала и цвета.
 * lookKeys — параметры-виды не-корпусной мебели (из семейств; нет — по значению).
 */
export function newVariant(p: Project, name: string, copyOf?: Variant, keep?: VariantKeep, lookKeys?: (f: FurnitureItem) => string[]): Variant {
  const src = copyOf ?? p.variants.find((v) => v.id === p.activeVariantId)!;
  const k = keep ?? (copyOf ? KEEP_ALL : KEEP_NOTHING);
  let finishOptions = k.finish ? src.finishOptions : undefined;
  // варианты отделки хранят и вид мебели и столешниц — без мебели эти записи ссылались бы на несуществующие предметы
  if (finishOptions && !k.furniture) finishOptions = { ...finishOptions, list: finishOptions.list.map((o) => ({ ...o, furniture: {}, countertops: {} })) };
  const heating = !k.heating
    ? {}
    : k.eng
      ? src.heating
      : Object.fromEntries(
          Object.entries(src.heating ?? {}).map(([id, z]) => {
            const { thermostatId: _t, groupId: _g, ...rest } = z;
            return [id, rest];
          }),
        );
  const furniture = !k.furniture
    ? { furniture: {}, countertops: {}, kitchens: undefined, unplaced: undefined }
    : k.finish
      ? {}
      : {
          furniture: plainFurniture(src.furniture, lookKeys),
          countertops: Object.fromEntries(Object.entries(src.countertops).map(([id, c]) => [id, plainCountertop(c)])),
          ...(src.unplaced ? { unplaced: plainFurniture(src.unplaced, lookKeys) } : {}),
        };
  return {
    ...src,
    id: uid(),
    name,
    ...furniture,
    ...(k.eng ? {} : { points: {}, routes: {}, pipeSetup: undefined, groups: {}, groupOrder: [] }),
    heating,
    ...(k.finish ? {} : { finishes: { floors: {}, walls: {}, ceilings: {} } }),
    finishOptions,
  };
}

/** Имя «Вариант N» со свободным номером. */
export function nextVariantName(p: Project): string {
  for (let n = p.variants.length + 1; ; n++) {
    const name = `Вариант ${n}`;
    if (!p.variants.some((v) => v.name === name)) return name;
  }
}

/**
 * Исправление проёма в несущей стене исходной планировки (решение 11.12.2026: «да» — переносить во все варианты).
 * `before`/`after` — исходная до и после правки; `p` — проект после правки (несущие стены уже общие, `shareGeometry`).
 * В другом варианте проём меняется, только если он там такой же, как был в исходной (вариант его не трогал);
 * новый проём добавляется, если на том месте стены в варианте нет другого. Возвращает, где не перенесено.
 */
export function shareBaseOpenings(p: Project, before: Variant, after: Variant): { project: Project; skipped: string[] } {
  if (before.openings === after.openings) return { project: p, skipped: [] };
  const onBase = (v: Variant, o: Opening | undefined) => !!o && !!v.walls[o.wallId] && isBaseWall(v.walls[o.wallId]);
  const ids = new Set([...Object.keys(before.openings ?? {}), ...Object.keys(after.openings ?? {})]);
  const changes: { id: Id; x?: Opening; y?: Opening }[] = [];
  for (const id of ids) {
    const x = before.openings?.[id];
    const y = after.openings?.[id];
    if (x === y || !(onBase(before, x) || onBase(after, y))) continue;
    if (x && y && !openingChanged(before, after, x, y)) continue;
    changes.push({ id, x, y });
  }
  if (!changes.length) return { project: p, skipped: [] };
  const skipped: string[] = [];
  const overlaps = (v: Variant, o: Opening) => Object.values(v.openings ?? {}).some((q) => q.id !== o.id && q.wallId === o.wallId && Math.abs(q.offset - o.offset) < (q.width + o.width) / 2);
  const variants = p.variants.map((w) => {
    if (w.id === after.id) return w;
    let openings = w.openings;
    for (const { id, x, y } of changes) {
      const cur = w.openings?.[id];
      if (x) {
        // вариант этот проём убрал или изменил по-своему — не трогаем
        if (!cur) continue;
        if (openingChanged(before, w, x, cur)) {
          skipped.push(w.name);
          continue;
        }
        if (y && w.walls[y.wallId]) openings = { ...openings, [id]: y };
        else if (!y) {
          openings = { ...openings };
          delete openings[id];
        }
      } else if (y && !cur && w.walls[y.wallId]) {
        if (overlaps({ ...w, openings }, y)) {
          skipped.push(w.name);
          continue;
        }
        openings = { ...openings, [id]: y };
      }
    }
    return openings === w.openings ? w : { ...w, openings };
  });
  return { project: { ...p, variants }, skipped: [...new Set(skipped)] };
}

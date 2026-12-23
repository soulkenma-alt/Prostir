// Правка конструкции корпусной мебели: каждая правка — команда (отмена/повтор), геометрия строится заново.
import { clearHeightAt } from '../geometry/walls/levels';
import {
  cabinetOf,
  CORNER_DEPTH_MIN,
  cornerDepths,
  migrateCornerLeg,
  fitCabinet,
  fitMessage,
  frameOf,
  frontZoneH,
  type ZoneSpec,
  newShelf,
  sectionWidthError,
  shelfLevels,
  type CabinetSpec,
  type SectionSpec,
} from '../model/cabinet';
import { cloneSection, ensureZones, syncCabinet, zonesError } from '../model/cabinetStack';
import { sectionFrontW, treeError } from '../model/sectionTree';
import { growCabinet, planZones, type HostedAppliances, type LayoutCandidate, type LayoutResult, type ZoneRequest } from '../model/cabinetSolver';
import { getActiveVariant } from '../model/factory';
import { updateFurniture } from '../model/items';
import type { FurnitureItem, Id, Variant } from '../model/types';
import { axes, footprint } from '../geometry/furniture/furniture';
import { mirrorPatch } from '../geometry/furniture/mirror';
import { dot } from '../geometry/vec';
import { groupFrame } from '../tools/furniturePlace';
import { commitVariant, DRAFT_ID, flash, itemById, useEditor } from '../store/editor';
import { patchDraft } from './draftActions';
import { cornerLegPatch, type CornerLeg } from '../model/cornerLegs';
import { ceilingAt } from '../geometry/furniture/cabinetExtras';
import { updateFurnitureAction } from './actions';

const v = () => getActiveVariant(useEditor.getState().project);

function locked(): boolean {
  const l = useEditor.getState().project.layers.furniture;
  if (l.locked || !l.visible) {
    flash('Слой «Мебель» скрыт или заблокирован');
    return true;
  }
  return false;
}

/** Изменить конструкцию предмета. fn получает текущую (или по умолчанию) и возвращает новую. */
export function editCabinet(id: Id, fn: (c: CabinetSpec) => CabinetSpec, label: string): void {
  const draft = id === DRAFT_ID;
  if (!draft && locked()) return;
  const f = itemById(id);
  const c = f ? cabinetOf(f) : null;
  if (!f || !c) return;
  // зависимые значения, заданные числами (ширины секций, ящики, полки, ряды), — подогнать под корпус
  const fit = fitCabinet(f, fn(c), { f, c });
  const next = syncCabinet(f, fit.cabinet);
  const err = sectionWidthError(f, next);
  if (err && !sectionWidthError(f, c)) {
    flash(err);
    return;
  }
  // зоны секций должны помещаться: правка, после которой они не сходятся, не применяется
  const zErr = zonesError(f, next);
  if (zErr && !zonesError(f, c)) {
    flash(`Нельзя: ${zErr}`);
    return;
  }
  // новый предмет ещё не в плане — правка без истории и только его
  if (draft) patchDraft({ cabinet: next });
  else commitVariant(label, updateFurniture(v(), [id], { cabinet: next }));
  if (fit.notes.length) flash(fitMessage(fit.notes));
}

/** Внешний вид сразу нескольких шкафов (группа, все выбранные) — одна запись в истории; конструкция не меняется. */
export function editCabinets(ids: Id[], fn: (c: CabinetSpec) => CabinetSpec, label: string): void {
  if (locked()) return;
  let nv = v();
  let n = 0;
  for (const id of ids) {
    const f = nv.furniture[id];
    const c = f ? cabinetOf(f) : null;
    if (!f || !c) continue;
    nv = updateFurniture(nv, [id], { cabinet: syncCabinet(f, fn(c)) });
    n++;
  }
  if (n) commitVariant(label, nv);
}

export const setSection = (c: CabinetSpec, sid: Id, patch: Partial<SectionSpec>): CabinetSpec => ({
  ...c,
  sections: c.sections.map((s) => (s.id === sid ? { ...s, ...patch } : s)),
});

/** Число секций: новые — копия последней (без ширины), лишние убираются справа. */
export function setSectionCount(id: Id, n: number): void {
  editCabinet(
    id,
    (c) => {
      const k = Math.max(1, Math.min(8, Math.round(n)));
      const secs = c.sections.slice(0, k).map((s) => ({ ...s }));
      while (secs.length < k) {
        // копия последней — со своими id (зоны, ящики, ниши, полки, ключи фасадов), ширина «авто»
        const { sec } = cloneSection(secs[secs.length - 1]);
        secs.push({ ...sec, width: null, widthLock: undefined });
      }
      return { ...c, sections: secs };
    },
    'Количество секций',
  );
}

/** Полки «поровну»: n полок, равные просветы. */
export function setShelfCount(id: Id, sid: Id, n: number): void {
  editCabinet(
    id,
    (c) => {
      const s = c.sections.find((x) => x.id === sid)!;
      const k = Math.max(0, Math.min(20, Math.round(n)));
      const shelves = Array.from({ length: k }, (_, i) => s.shelves[i] ?? newShelf(0));
      return setSection(c, sid, { shelves, shelfMode: 'equal' });
    },
    `Полок: ${n}`,
  );
}

/** Высота одной полки: остальные остаются на своих местах (расстановка фиксируется). */
export function setShelfLevel(id: Id, sid: Id, shelfId: Id, z: number): void {
  const f = itemById(id);
  if (!f) return;
  editCabinet(
    id,
    (c) => {
      const fr = frameOf(f, c);
      const s = c.sections.find((x) => x.id === sid)!;
      const lv = shelfLevels(s, fr.z1 - fr.z0, c.body);
      const zz = Math.max(c.body, Math.min(fr.z1 - fr.z0, Math.round(z)));
      const shelves = s.shelves.map((sh, i) => ({ ...sh, z: sh.id === shelfId ? zz : Math.round(lv[i]) }));
      return setSection(c, sid, { shelves, shelfMode: 'manual' });
    },
    'Высота полки',
  );
}

export function addShelf(id: Id, sid: Id): void {
  const f = itemById(id);
  if (!f) return;
  editCabinet(
    id,
    (c) => {
      const fr = frameOf(f, c);
      const s = c.sections.find((x) => x.id === sid)!;
      if (s.shelfMode === 'equal') return setSection(c, sid, { shelves: [...s.shelves, newShelf(0)] });
      // вручную: новая полка — посередине самого большого просвета
      const lv = [0, ...shelfLevels(s, fr.z1 - fr.z0, c.body), fr.z1 - fr.z0];
      let best = 0;
      for (let i = 1; i < lv.length; i++) if (lv[i] - lv[i - 1] > lv[best + 1] - lv[best]) best = i - 1;
      return setSection(c, sid, { shelves: [...s.shelves, newShelf((lv[best] + lv[best + 1]) / 2 + c.body / 2)].sort((a, b) => a.z - b.z) });
    },
    'Добавить полку',
  );
}

export function removeShelf(id: Id, sid: Id, shelfId: Id): void {
  editCabinet(id, (c) => setSection(c, sid, { shelves: c.sections.find((x) => x.id === sid)!.shelves.filter((s) => s.id !== shelfId) }), 'Удалить полку');
}

/** Скопировать расстановку полок секции в остальные. */
export function copyShelvesToAll(id: Id, sid: Id): void {
  editCabinet(
    id,
    (c) => {
      const src = c.sections.find((x) => x.id === sid)!;
      return {
        ...c,
        sections: c.sections.map((s) => (s.id === sid ? s : { ...s, shelfMode: src.shelfMode, shelves: src.shelves.map((sh) => ({ ...newShelf(sh.z), depth: sh.depth, thickness: sh.thickness })) })),
      };
    },
    'Копировать полки',
  );
}

// ───────────── Зоны секции: намерение → расчёт → (предпросмотр) → команда ─────────────

/** Встроенная техника шкафа по нишам (для проверки «помещается ли» после правки). */
export function hostedOf(id: Id): HostedAppliances {
  const out: HostedAppliances = new Map();
  if (id === DRAFT_ID) return out;
  for (const a of Object.values(v().furniture)) if (a.host?.cabinetId === id) out.set(a.host.nicheId, a);
  return out;
}

/** Рассчитать правку зон (проект не меняется). */
export function planZoneEdit(id: Id, req: ZoneRequest): LayoutResult | null {
  const f = itemById(id);
  const c = f ? cabinetOf(f) : null;
  if (!f || !c) return null;
  return planZones(f, c, req, hostedOf(id));
}

/** Применить выбранный вариант одной командой (один шаг отмены); с изменением высоты шкафа — вместе с ней. */
export function applyZoneCandidate(id: Id, cd: LayoutCandidate, label: string): void {
  const f = itemById(id);
  if (!f) return;
  if (!cd.heightDelta) {
    editCabinet(id, () => cd.cabinet, label);
    return;
  }
  // увеличить шкаф: остальные секции подгоняются и проверяются тем же путём, что и правка размеров
  const c = cabinetOf(f);
  if (!c) return;
  const g = growCabinet(f, c, cd);
  if ('error' in g) {
    flash(`Нельзя: ${g.error}`);
    return;
  }
  const patch = { height: g.height, cabinet: g.cabinet };
  if (id === DRAFT_ID) patchDraft(patch);
  else {
    if (locked()) return;
    commitVariant(label, updateFurniture(v(), [id], patch));
  }
  if (g.notes.length) flash(fitMessage(g.notes));
}

const LEG_NAMES: Record<CornerLeg, string> = { back: 'плечо вдоль задней стены', side: 'боковое плечо' };

/**
 * Длина или глубина одного плеча Г-образного модуля. Длина — внутренний угол стен остаётся на месте (предмет сдвигается),
 * другое плечо не меняется. Недопустимое — сообщение, без правки.
 */
export function setCornerLeg(id: Id, leg: CornerLeg, what: 'length' | 'depth', value: number): void {
  const f = itemById(id);
  const c = f ? cabinetOf(f) : null;
  if (!f || !c?.corner) return;
  const d = cornerDepths(f, c);
  const r = Math.round;
  if (what === 'depth') {
    const max = (leg === 'back' ? f.depth : f.width) - 100;
    if (value < CORNER_DEPTH_MIN || value > max) {
      flash(`Нельзя: глубина плеча от ${CORNER_DEPTH_MIN} до ${r(max)} мм (длина другого плеча − 100)`);
      return;
    }
    const was = leg === 'back' ? d.back : d.side;
    editCabinet(
      id,
      (x) => {
        const m = migrateCornerLeg(f, x);
        return { ...m, corner: { ...m.corner!, ...(leg === 'back' ? { depthBack: value } : { depthSide: value }) } };
      },
      `Глубина плеча`,
    );
    flash(`Изменено только ${LEG_NAMES[leg]}: глубина ${r(was)} → ${r(value)} мм`);
    return;
  }
  const other = leg === 'back' ? d.side : d.back;
  if (value < other + 100) {
    flash(`Нельзя: плечо должно быть длиннее глубины другого плеча (${r(other)} мм) хотя бы на 100 мм`);
    return;
  }
  const was = leg === 'back' ? f.width : f.depth;
  // глубины, заданные прежним leg, фиксируем до правки — иначе ограничение по длине изменило бы другое плечо
  if (locked()) return;
  const fixed = migrateCornerLeg(f, c);
  const patch = cornerLegPatch(f, fixed, leg, value);
  const nf = { ...f, ...patch };
  commitVariant('Длина плеча', updateFurniture(v(), [id], { ...patch, cabinet: syncCabinet(nf, fitCabinet(nf, fixed, { f, c }).cabinet) }));
  flash(`Изменено только ${LEG_NAMES[leg]}: длина ${r(was)} → ${r(value)} мм`);
}

/**
 * Правка дерева зон секции (колонки, вложенные зоны): одна команда, одна отмена. Секция переводится в зоны, если ещё нет.
 * Ошибка правки или переполнение (SECTION_OVERFLOW) — сообщение, проект не меняется (без скрытой подгонки, §6.3).
 */
export function editZoneTree(id: Id, sectionId: Id, fn: (zones: ZoneSpec[]) => ZoneSpec[] | { error: string }, label: string): string | null {
  const f = itemById(id);
  const c = f ? cabinetOf(f) : null;
  if (!f || !c) return null;
  const s0 = c.sections.find((s) => s.id === sectionId);
  const s = s0 && ensureZones(f, c, s0);
  if (!s || 'error' in s) {
    const e = s && 'error' in s ? s.error : 'Секция не найдена';
    flash(e);
    return e;
  }
  const r = fn(s.zones!);
  if (!Array.isArray(r)) {
    flash(r.error);
    return r.error;
  }
  const next = { ...c, sections: c.sections.map((q) => (q.id === sectionId ? { ...s, zones: r } : q)) };
  const i = c.sections.findIndex((q) => q.id === sectionId);
  const err = treeError(r, frontZoneH(f, next), sectionFrontW(f, next, i), next.gap);
  if (err) {
    flash(`Нельзя: ${err}`);
    return err;
  }
  editCabinet(id, () => next, label);
  return null;
}

/** «До потолка»: высота шкафа = потолок у предмета (стены рядом, иначе высота по умолчанию) − уровень от пола − зазор. */
export function cabinetToCeiling(id: Id, gap = 10): void {
  const f = itemById(id);
  if (!f) return;
  const s = useEditor.getState();
  const v = getActiveVariant(s.project);
  const ceil = Math.min(ceilingAt(v, f, s.project.settings.defaultHeight), clearHeightAt(v, f) ?? Infinity);
  const h = Math.round(ceil - f.elevation - gap);
  if (h <= 100) return flash('Нельзя: до потолка слишком мало места');
  if (Math.abs(h - f.height) < 1) return flash(`Уже до потолка: ${h} мм`);
  updateFurnitureAction([id], { height: h }, 'До потолка');
  flash(`Высота ${h} мм — до потолка ${Math.round(ceil)} мм с зазором ${gap} мм`);
}

/** Есть ли что отражать: предмет разный слева и справа; несколько — всегда (меняются местами). */
export const canMirror = (v: Variant, ids: Id[]): boolean => (ids.length > 1 ? ids.every((id) => v.furniture[id]) : !!(v.furniture[ids[0]] && mirrorPatch(v.furniture[ids[0]])));

/** «⇄ Отразить» (23.12.2026): предмет — зеркально на своём месте, спинка у стены; несколько — вся расстановка целиком. */
export function mirrorItems(ids: Id[]): void {
  if (locked()) return;
  let nv = v();
  const items = ids.map((id) => nv.furniture[id]).filter((f): f is FurnitureItem => !!f);
  if (!items.length) return;
  const many = items.length > 1;
  const lead = many ? (groupFrame(nv, ids)?.item ?? items[0]) : items[0];
  const { ux } = axes(lead);
  const xs = items.flatMap((f) => footprint(f)).map((q) => dot(q, ux));
  const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  let changed = false;
  for (const f of items) {
    const d = many ? 2 * (mid - dot(f, ux)) : 0;
    const patch: Partial<FurnitureItem> = {
      ...mirrorPatch(f),
      ...(many ? { x: f.x + ux.x * d, y: f.y + ux.y * d, rotation: (((2 * lead.rotation - f.rotation) % 360) + 360) % 360 } : {}),
    };
    if (!Object.keys(patch).length) continue;
    nv = updateFurniture(nv, [f.id], patch);
    changed = true;
  }
  if (!changed) return flash('Предмет одинаковый слева и справа — отражать нечего');
  commitVariant(many ? 'Отразить предметы' : `Отразить: ${items[0].name}`, nv);
}

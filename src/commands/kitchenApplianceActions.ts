// Команды кухонной техники (ТЗ «Мебель → Кухня» v1.1, §7–9): источник нагрева, конструкция вытяжки и шкаф под неё,
// расстояние «вытяжка — варочная» по инструкции, выравнивание вытяжки, мойка-объект и её вырез в столешнице.
// Каждая — одна команда (одна отмена).
import { ctEdge, cutoutPolygon } from '../geometry/kitchen/countertop';
import { cabinetsUnder, keepOverCabinets } from '../geometry/kitchen/counterSeat';
import { axes, footprint } from '../geometry/furniture/furniture';
import { signedArea } from '../geometry/polygon';
import { add, dot, scale, sub } from '../geometry/vec';
import { userSpecFrom, type ApplianceInstallSpec } from '../model/appliance';
import { CATALOG } from '../model/catalog';
import { getActiveVariant, uid } from '../model/factory';
import { addFurniture, furnitureFromCatalog, updateFurniture } from '../model/items';
import {
  defaultSinkObject,
  SINK_SHAPE_SIZE,
  sinkWithShape,
  type SinkShape,
  housingModeFor,
  hoodKindOf,
  isCooktop,
  isHob,
  type HeatSource,
  type HoodKind,
  type HousingMode,
  type SinkObjectSpec,
} from '../model/kitchenAppliance';
import { updateCountertop } from '../model/countertops';
import { overlap } from '../geometry/kitchen/countertopBuild';
import type { CountertopCutout, FurnitureItem, Id } from '../model/types';
import { activeProfile, commitVariant, flash, setSelection, useEditor } from '../store/editor';
import { updateFurnitureAction } from './actions';

const v = () => getActiveVariant(useEditor.getState().project);

/**
 * Вытяжку — к варочной (ТЗ «Регрессии» §21.7): сдвиг вдоль стены, пока центры не совпадут; шкаф под вытяжку и её антресоль — вместе.
 * Остальная кухня на месте; что задели в верхнем ряду — покажут проверки.
 */
export function moveHoodToHob(hoodId: Id, hobId: Id): void {
  const vv = v();
  const h = vv.furniture[hoodId];
  const ck = vv.furniture[hobId];
  if (!h || !ck) return;
  const { ux } = axes(h);
  const off = dot(sub({ x: ck.x, y: ck.y }, { x: h.x, y: h.y }), ux);
  if (Math.abs(off) < 1) return;
  const d = scale(ux, off);
  const ids = new Set<Id>([h.id]);
  if (h.linkedId && vv.furniture[h.linkedId]) ids.add(h.linkedId);
  // антресоль прямо над вытяжкой / её шкафом — тоже
  for (const f of Object.values(vv.furniture))
    if (/^Антресоль над вытяжкой/.test(f.name) && [...ids].some((id) => Math.hypot(vv.furniture[id].x - f.x, vv.furniture[id].y - f.y) < Math.max(f.width, 300) / 2)) ids.add(f.id);
  const furniture = { ...vv.furniture };
  for (const id of ids) furniture[id] = { ...furniture[id], x: furniture[id].x + d.x, y: furniture[id].y + d.y };
  commitVariant('Вытяжку — к варочной', { ...vv, furniture });
  flash(`Вытяжка сдвинута на ${Math.round(Math.abs(off))} мм к варочной${ids.size > 1 ? ' вместе со шкафом' : ''} — проверьте верхний ряд`);
}
const item = (id: Id) => v().furniture[id];
const spec = (f: FurnitureItem): ApplianceInstallSpec => f.install ?? userSpecFrom(f, uid());

export function setHeatSource(id: Id, h: HeatSource): void {
  updateFurnitureAction([id], { heatSource: h }, 'Источник нагрева');
}

/** Конструкция вытяжки; связанный шкаф получает подходящий режим (или остаётся — проверка покажет несовместимость). */
export function setHoodKind(id: Id, k: HoodKind): void {
  const f = item(id);
  if (!f) return;
  const housing = f.linkedId ? v().furniture[f.linkedId] : undefined;
  const mode = housingModeFor(k);
  let next = updateFurniture(v(), [id], { hoodKind: k });
  if (housing && mode) next = updateFurniture(next, [housing.id], { housingMode: mode });
  commitVariant('Вид вытяжки', next);
}

/** Требование расстояния до варочной (по инструкции модели), по источнику нагрева; undefined — не задано. */
export function setHoodClearance(id: Id, heat: HeatSource, value: number | undefined): void {
  const f = item(id);
  if (!f) return;
  const s = spec(f);
  const cur = { ...(s.hoodMinClearance ?? {}) };
  if (value === undefined) delete cur[heat];
  else cur[heat] = value;
  updateFurnitureAction([id], { install: { ...s, hoodMinClearance: Object.keys(cur).length ? cur : undefined } }, 'Расстояние до варочной');
}

export function setInstallField(id: Id, patch: Partial<ApplianceInstallSpec>, label: string): void {
  const f = item(id);
  if (!f) return;
  updateFurnitureAction([id], { install: { ...spec(f), ...patch } }, label);
}

/**
 * «Шкаф под вытяжку» для вытяжки (только у конструкций, где он нужен или допустим): на её месте и по её ширине,
 * режим по конструкции; связь по id в обе стороны. Одна команда.
 */
export function createHoodHousing(hoodId: Id): void {
  const h = item(hoodId);
  if (!h) return;
  const mode = housingModeFor(hoodKindOf(h));
  if (!mode) {
    flash('Этой вытяжке шкаф не нужен (купольная, наклонная, островная)');
    return;
  }
  const card = CATALOG.find((c) => c.type === 'wall.hood.housing')!;
  const base = furnitureFromCatalog(card, { x: h.x, y: h.y }, h.rotation, activeProfile());
  // телескопическая и встраиваемая — внутри шкафа (низ шкафа = низ вытяжки), подвесная — под шкафом
  const elevation = mode === 'under_cabinet' ? h.elevation + h.height : h.elevation;
  const housing: FurnitureItem = { ...base, width: h.width, elevation, housingMode: mode, linkedId: h.id };
  // спинкой к той же стене: сдвиг по глубине (у вытяжки и шкафа разная глубина)
  const u = axes(h).uy;
  housing.x = h.x + (u.x * (housing.depth - h.depth)) / 2;
  housing.y = h.y + (u.y * (housing.depth - h.depth)) / 2;
  let next = addFurniture(v(), [housing]);
  next = updateFurniture(next, [h.id], { linkedId: housing.id });
  commitVariant('Шкаф под вытяжку', next);
  setSelection({ kind: 'furniture', ids: [housing.id] });
}

export function setHousingMode(id: Id, m: HousingMode): void {
  updateFurnitureAction([id], { housingMode: m }, 'Режим шкафа под вытяжку');
}

/** Разорвать связь вытяжки и шкафа (оба остаются на месте). */
export function unlinkPair(id: Id): void {
  const f = item(id);
  if (!f?.linkedId) return;
  const other = v().furniture[f.linkedId];
  let next = updateFurniture(v(), [id], { linkedId: undefined });
  if (other?.linkedId === id) next = updateFurniture(next, [other.id], { linkedId: undefined });
  commitVariant('Отвязать', next);
}

/** Центр вытяжки — над центром варочной (вдоль оси вытяжки); связанный шкаф едет вместе. */
export function alignHoodToCooktop(hoodId: Id): void {
  const h = item(hoodId);
  if (!h) return;
  const cooks = Object.values(v().furniture).filter(isCooktop);
  const ck = cooks.sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y))[0];
  if (!ck) {
    flash('Рядом нет плиты или варочной панели');
    return;
  }
  const ux = axes(h).ux;
  const s = dot(sub({ x: ck.x, y: ck.y }, { x: h.x, y: h.y }), ux);
  const d = scale(ux, s);
  let next = updateFurniture(v(), [h.id], { x: h.x + d.x, y: h.y + d.y });
  const hs = h.linkedId ? v().furniture[h.linkedId] : undefined;
  if (hs) next = updateFurniture(next, [hs.id], { x: hs.x + d.x, y: hs.y + d.y });
  commitVariant('Выровнять вытяжку по варочной', next);
}

export function setSinkObj(id: Id, patch: Partial<SinkObjectSpec>, label = 'Мойка'): void {
  const f = item(id);
  if (!f) return;
  updateFurnitureAction([id], { sinkObj: { ...(f.sinkObj ?? defaultSinkObject()), ...patch } }, label);
}

/** Форма мойки: чаши и крыло подстраиваются, габарит — типовой для формы (точный — по изделию). */
export function setSinkShape(id: Id, shape: SinkShape): void {
  const f = item(id);
  if (!f) return;
  const spec = sinkWithShape(f.sinkObj ?? defaultSinkObject(), shape);
  const [width, depth] = SINK_SHAPE_SIZE[shape];
  const resize = (f.sinkObj?.shape ?? 'rect') !== shape && (f.width !== width || f.depth !== depth);
  updateFurnitureAction([id], { sinkObj: spec, ...(resize ? { width, depth } : {}) }, 'Форма мойки');
  if (resize) flash(`Размер мойки — типовой для формы: ${width}×${depth}. Уточните по изделию`);
}

/**
 * Вырез под мойку в столешнице под ней — по введённым размерам выреза (не по габариту мойки), по центру мойки,
 * от передней кромки. Нет выреза в данных — сообщение.
 */
export function cutSinkInCountertop(id: Id): void {
  const f = item(id);
  if (!f) return;
  const cut = f.sinkObj?.cutout;
  if (!cut) {
    flash('Сначала введите размеры выреза из данных мойки');
    return;
  }
  const fp = footprint(f);
  const ct = Object.values(v().countertops ?? {}).find((c) => overlap(fp, c.points) > 0.5 * Math.abs(signedArea(fp)));
  if (!ct) {
    flash('Под мойкой нет столешницы');
    return;
  }
  // сторона столешницы, ближайшая к фасаду мойки
  const front = add({ x: f.x, y: f.y }, scale(axes(f).uy, f.depth / 2));
  let best = { k: 0, d: Infinity };
  for (let k = 0; k < ct.points.length; k++) {
    const e = ctEdge(ct, k);
    const t = Math.max(0, Math.min(e.length, dot(sub(front, e.a), e.d)));
    const q = add(e.a, scale(e.d, t));
    const dd = Math.hypot(front.x - q.x, front.y - q.y);
    if (dd < best.d) best = { k, d: dd };
  }
  const e = ctEdge(ct, best.k);
  const along = dot(sub({ x: f.x, y: f.y }, e.a), e.d);
  const centerIn = -dot(sub({ x: f.x, y: f.y }, e.a), e.out); // расстояние от стороны до центра мойки внутрь
  const inset = Math.max(0, centerIn - cut.depth / 2);
  const others = (ct.cutouts ?? []).filter((x) => !(x.kind === 'sink' && overlap(fp, cutoutPolygon(ct, x)) > 0));
  const c: CountertopCutout = {
    id: uid(),
    kind: 'sink',
    shape: 'rect',
    edge: best.k,
    along,
    inset,
    width: cut.width,
    depth: cut.depth,
    ...(f.sinkObj?.installationType ? { mount: f.sinkObj.installationType === 'overmount' ? 'overlay' : f.sinkObj.installationType } : {}),
  };
  commitVariant('Вырез под мойку', updateCountertop(v(), ct.id, { cutouts: [...others, c] }));
}

/**
 * Мойку — по центру шкафов под ней (13.12.2026): частый случай — одна мойка на двух тумбах (2 × 450). Сдвиг только вдоль мойки,
 * центр — середина общего габарита нижних шкафов под ней. Вырез в столешнице, если он заведён «по мойке», — заново кнопкой выреза.
 */
export function centerSinkOnCabinets(id: Id): void {
  const f = item(id);
  if (!f) return;
  const what = isHob(f) ? 'Варочная' : 'Мойка';
  const under = cabinetsUnder(v(), f);
  if (!under.length) {
    flash(`Под прибором нет шкафов`);
    return;
  }
  const { ux } = axes(f);
  const ts = under.flatMap((c) => footprint(c).map((q) => dot(sub(q, { x: f.x, y: f.y }), ux)));
  const s = (Math.min(...ts) + Math.max(...ts)) / 2;
  // и по глубине: не дальше фасадов шкафов (иначе прибор над дверцами — красные ⚠)
  const back = keepOverCabinets(v(), { ...f, x: f.x + ux.x * s, y: f.y + ux.y * s });
  const moved = Math.hypot(back.x - f.x, back.y - f.y);
  if (moved < 0.5) {
    flash(`${what} уже по центру шкафов`);
    return;
  }
  commitVariant(under.length > 1 ? `${what} по центру шкафов` : `${what} по центру шкафа`, updateFurniture(v(), [f.id], { x: back.x, y: back.y }));
  flash(`${what} сдвинута на ${Math.round(moved)} мм — по центру ${under.length > 1 ? `${under.length} шкафов` : 'шкафа'} под ней`);
}

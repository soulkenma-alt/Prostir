// Действия с инженерией: точки, трассы, группы (из панелей и меню).
import { autoRoute, contextHeight, pointTieDims, routeTargets, sourcesFor } from '../geometry/eng/eng';
import { pointType, systemLayer } from '../model/engCatalog';
import { addGroup, addRoute, deleteGroup, deletePoints, deleteRoutes, pointPos, pointSystem, routePoints, updateGroup, updatePoints, updateRoute } from '../model/eng';
import { getActiveVariant, uid } from '../model/factory';
import type { CircuitGroup, EngPoint, EngRoute, EngSystem, Id, Variant } from '../model/types';
import { commitVariant, flash, setSelection, useEditor } from '../store/editor';
import { cleanLightLinks, isLight, linkLights, unlinkLight } from '../model/lightSwitch';
import { getDerived } from '../geometry/derived';
import { roomAt } from '../geometry/walls/rooms';

const v = () => getActiveVariant(useEditor.getState().project);
const settings = () => useEditor.getState().project.settings;

/** Слой точек/трасс заблокирован или скрыт — правка запрещена. */
function lockedFor(systems: EngSystem[]): boolean {
  const layers = useEditor.getState().project.layers;
  const bad = systems.map(systemLayer).find((l) => layers[l].locked || !layers[l].visible);
  if (bad) {
    flash(`Слой «${bad === 'electric' ? 'Электрика' : 'Сантехника'}» скрыт или заблокирован`);
    return true;
  }
  return false;
}

const pointsLocked = (variant: Variant, ids: Id[]) =>
  lockedFor(
    ids
      .map((id) => variant.points[id])
      .filter(Boolean)
      .map(pointSystem),
  );

export function updatePointsAction(ids: Id[], patch: Partial<EngPoint>, label = 'Свойства точки'): void {
  const variant = v();
  if (pointsLocked(variant, ids)) return;
  // смена типа выключателя (меньше клавиш) — связи светильников подгоняются
  commitVariant(label, patch.type ? cleanLightLinks(updatePoints(variant, ids, patch)) : updatePoints(variant, ids, patch));
}

/** Привязать светильники к клавише выключателя. */
export function linkLightsAction(switchId: Id, lightIds: Id[], key = 1): void {
  const variant = v();
  if (!lightIds.length || pointsLocked(variant, [switchId, ...lightIds])) return;
  commitVariant('Связь светильника с выключателем', linkLights(variant, switchId, lightIds, key));
}

/** Снять связь светильника с выключателем (без switchId — со всеми). */
export function unlinkLightAction(lightId: Id, switchId?: Id): void {
  const variant = v();
  if (pointsLocked(variant, [lightId])) return;
  commitVariant('Связь светильника с выключателем', unlinkLight(variant, lightId, switchId));
}

/** Привязать к выключателю все светильники его комнаты, ещё ни к чему не привязанные. */
export function linkRoomLights(switchId: Id, key = 1): void {
  const variant = v();
  const sw = variant.points[switchId];
  if (!sw) return;
  const rooms = getDerived(variant).rooms;
  const roomOf = (p: EngPoint) => roomAt(rooms, p.host ? pointInside(variant, p) : pointPos(variant, p));
  const room = roomOf(sw);
  if (!room) {
    flash('Выключатель не в комнате — выберите светильники в свойствах светильника');
    return;
  }
  const ids = Object.values(variant.points)
    .filter((p) => isLight(p) && !p.control?.length && roomOf(p) === room)
    .map((p) => p.id);
  if (!ids.length) {
    flash('В этой комнате нет светильников без выключателя');
    return;
  }
  linkLightsAction(switchId, ids, key);
}

/** Точка на стене стоит на грани — для поиска комнаты сдвигаем её на 50 мм внутрь (по направлению значка). */
function pointInside(variant: Variant, p: EngPoint): { x: number; y: number } {
  const pp = pointPos(variant, p);
  const a = (pp.rotation * Math.PI) / 180;
  return { x: pp.x - Math.sin(a) * 50, y: pp.y + Math.cos(a) * 50 };
}

export function setPointHeight(ids: Id[], height: number): void {
  updatePointsAction(ids, { height, heightAuto: false }, 'Высота точки');
}

/** Высота по месту (над столешницей, над тумбой) — пересчитать. */
export function autoPointHeight(ids: Id[]): void {
  let variant = v();
  if (pointsLocked(variant, ids)) return;
  const base = variant;
  for (const id of ids) {
    const p = base.points[id];
    if (!p) continue;
    const pp = pointPos(base, p);
    variant = updatePoints(variant, [id], { height: contextHeight(base, p.type, pp, settings()).height, heightAuto: true });
  }
  commitVariant('Высота по месту', variant);
}

/** Расстояние от точки до угла (начала или конца грани стены). */
export function setPointCornerDistance(id: Id, which: 'start' | 'end', value: number): void {
  const variant = v();
  const p = variant.points[id];
  const td = p ? pointTieDims(variant, p) : null;
  if (!p?.host || !td) return;
  const f0 = p.host.offset - td.toStart;
  const f1 = p.host.offset + td.toEnd;
  const offset = which === 'start' ? f0 + value : f1 - value;
  updatePointsAction([id], { host: { ...p.host, offset: Math.max(f0, Math.min(f1, offset)) } }, 'Положение точки');
}

export function deletePointsAction(ids: Id[]): void {
  const variant = v();
  if (pointsLocked(variant, ids)) return;
  commitVariant('Удаление точек', deletePoints(variant, ids));
  setSelection({ kind: 'none' });
}

export function updateRouteAction(id: Id, patch: Partial<EngRoute>, label = 'Свойства трассы'): void {
  const variant = v();
  const r = variant.routes[id];
  if (!r || lockedFor([r.system, ...(patch.system ? [patch.system] : [])])) return;
  commitVariant(label, updateRoute(variant, id, patch));
}

export function deleteRouteAction(id: Id): void {
  const variant = v();
  const r = variant.routes[id];
  if (!r || lockedFor([r.system])) return;
  commitVariant('Удаление трассы', deleteRoutes(variant, [id]));
  setSelection({ kind: 'none' });
}

/** Форма новых трасс — как выбрано в параметрах инструмента. */
const shapeOf = (): Pick<EngRoute, 'shape'> => (useEditor.getState().routeTemplate.shape === 'curve' ? { shape: 'curve' } : {});

/** Выпрямить: убрать свободные изломы — трасса идёт напрямую от точки к точке. */
export function straightenRoute(id: Id): void {
  const variant = v();
  const r = variant.routes[id];
  if (!r || r.closed || lockedFor([r.system])) return;
  const pts = routePoints(variant, r);
  const keep = pts.map((_, i) => i === 0 || i === pts.length - 1 || !!r.attach[i]);
  if (keep.every(Boolean)) {
    flash('Изломов без точек нет');
    return;
  }
  commitVariant('Выпрямить трассу', updateRoute(variant, id, { points: pts.filter((_, i) => keep[i]), attach: r.attach.filter((_, i) => keep[i]), auto: false }));
  setSelection({ kind: 'route', id });
}

export function removeRouteVertex(id: Id, index: number): void {
  const variant = v();
  const r = variant.routes[id];
  if (!r || lockedFor([r.system])) return;
  if (r.points.length <= (r.closed ? 3 : 2)) {
    deleteRouteAction(id);
    return;
  }
  const pts = routePoints(variant, r);
  commitVariant('Удаление вершины трассы', updateRoute(variant, id, { points: pts.filter((_, i) => i !== index), attach: r.attach.filter((_, i) => i !== index) }));
  setSelection({ kind: 'route', id });
}

// ── Группы

export function addGroupAction(withPoints: Id[] = []): Id {
  const r = addGroup(v());
  let next = r.variant;
  if (withPoints.length) next = updatePoints(next, withPoints, { groupId: r.id });
  commitVariant('Новая группа', next);
  return r.id;
}

export function updateGroupAction(id: Id, patch: Partial<CircuitGroup>, label = 'Группа'): void {
  commitVariant(label, updateGroup(v(), id, patch));
}

export function deleteGroupAction(id: Id): void {
  commitVariant('Удаление группы', deleteGroup(v(), id));
}

export function moveGroup(id: Id, dir: -1 | 1): void {
  const variant = v();
  const order = [...variant.groupOrder];
  const i = order.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  commitVariant('Порядок групп', { ...variant, groupOrder: order });
}

export function assignGroup(ids: Id[], groupId: Id | null): void {
  updatePointsAction(ids, { groupId: groupId ?? undefined }, groupId ? 'Точки в группу' : 'Точки без группы');
}

/** Автотрасса группы: от щитка через все точки группы (прежняя автотрасса группы заменяется). */
export function autoRouteGroup(groupId: Id): void {
  const variant = v();
  const g = variant.groups[groupId];
  if (!g) return;
  const points = Object.values(variant.points).filter((p) => p.groupId === groupId);
  if (!points.length) {
    flash('В группе нет точек');
    return;
  }
  const panel = sourcesFor(variant, 'power')[0];
  if (!panel) {
    flash('Поставьте электрощит (Точки → Выводы и щиток)');
    return;
  }
  if (lockedFor(['power'])) return;
  const systems = new Set(points.map(pointSystem));
  const system: EngSystem = systems.size === 1 ? [...systems][0] : 'power';
  const path = autoRoute(
    variant,
    panel,
    points.filter((p) => p.id !== panel.id),
  );
  const old = Object.values(variant.routes)
    .filter((r) => r.groupId === groupId && r.auto)
    .map((r) => r.id);
  const r: EngRoute = { id: uid(), system, ...path, level: 'ceiling', groupId, auto: true, ...shapeOf() };
  commitVariant(`Трасса группы «${g.name}»`, addRoute(deleteRoutes(variant, old), r));
  setSelection({ kind: 'route', id: r.id });
}

/** Автотрассы системы: от стояка / коллектора / слаботочного щита ко всем точкам системы. */
export function autoRouteSystem(system: EngSystem): void {
  const variant = v();
  const sources = sourcesFor(variant, system);
  const names: Partial<Record<EngSystem, string>> = { cold: 'стояк ХВС или коллектор', hot: 'стояк ГВС или бойлер', drain: 'стояк канализации', lowvoltage: 'слаботочный щит', gas: 'стояк газа' };
  if (!sources.length) {
    flash(`Поставьте ${names[system] ?? 'источник'} (Точки → Узлы и стояки)`);
    return;
  }
  const targets = routeTargets(variant, system);
  if (!targets.length) {
    flash('Нет точек этой системы');
    return;
  }
  if (lockedFor([system])) return;
  const old = Object.values(variant.routes)
    .filter((r) => r.system === system && r.auto && !r.groupId)
    .map((r) => r.id);
  let next = deleteRoutes(variant, old);
  // каждая точка — к ближайшему источнику; у каждого источника своя трасса
  const bySource = new Map<Id, EngPoint[]>();
  for (const t of targets) {
    const tp = pointPos(variant, t);
    let best = sources[0];
    let bd = Infinity;
    for (const s of sources) {
      const sp = pointPos(variant, s);
      const d = Math.hypot(sp.x - tp.x, sp.y - tp.y);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    bySource.set(best.id, [...(bySource.get(best.id) ?? []), t]);
  }
  for (const [sid, list] of bySource) {
    const path = autoRoute(variant, variant.points[sid], list);
    next = addRoute(next, { id: uid(), system, ...path, level: system === 'lowvoltage' ? 'ceiling' : 'floor', auto: true, ...shapeOf() });
  }
  commitVariant(`Трассы: ${pointType(sources[0].type)?.name ?? ''}`, next);
}

/** Развернуть трассу: начало ↔ конец (вершины и привязки в обратном порядке). */
export function reverseRoute(id: Id): void {
  const variant = v();
  const r = variant.routes[id];
  if (!r || lockedFor([r.system])) return;
  const pts = routePoints(variant, r);
  commitVariant('Развернуть трассу', updateRoute(variant, id, { points: [...pts].reverse(), attach: [...r.attach].reverse(), auto: false }));
  setSelection({ kind: 'route', id });
}

/** Вершина трассы — в точные координаты (привязка к точке снимается). */
export function setRouteVertex(id: Id, index: number, p: { x: number; y: number }): void {
  const variant = v();
  const r = variant.routes[id];
  if (!r || lockedFor([r.system]) || index >= r.points.length) return;
  const pts = routePoints(variant, r).map((q, i) => (i === index ? { x: p.x, y: p.y } : q));
  commitVariant('Вершина трассы', updateRoute(variant, id, { points: pts, attach: r.attach.map((a, i) => (i === index ? null : a)), auto: false }));
  setSelection({ kind: 'route', id, vertex: index });
}

/**
 * Удалить участок трассы: открытая делится на две (части короче одного участка исчезают),
 * замкнутая размыкается в этом месте. Зона тёплого пола — контур, участок у неё не удаляется.
 */
export function deleteRouteSegment(id: Id, index: number): void {
  const variant = v();
  const r = variant.routes[id];
  if (!r || lockedFor([r.system])) return;
  if (r.zone) {
    flash('У зоны тёплого пола участок не удаляется — это контур');
    return;
  }
  const pts = routePoints(variant, r);
  const n = pts.length;
  if (r.closed) {
    // кольцо: начинаем после удалённого участка и идём по кругу до его начала
    const order = Array.from({ length: n }, (_, k) => (index + 1 + k) % n);
    commitVariant('Удалить участок трассы', updateRoute(variant, id, { points: order.map((i) => pts[i]), attach: order.map((i) => r.attach[i]), closed: undefined, auto: false }));
    setSelection({ kind: 'route', id });
    return;
  }
  const a = { points: pts.slice(0, index + 1), attach: r.attach.slice(0, index + 1) };
  const b = { points: pts.slice(index + 1), attach: r.attach.slice(index + 1) };
  let next = deleteRoutes(variant, [id]);
  const keep: Id[] = [];
  for (const [k, part] of [a, b].entries()) {
    if (part.points.length < 2) continue;
    const nr: EngRoute = { ...r, id: k === 0 ? id : uid(), points: part.points, attach: part.attach, auto: false };
    next = addRoute(next, nr);
    keep.push(nr.id);
  }
  commitVariant(keep.length ? 'Удалить участок трассы' : 'Удаление трассы', next);
  setSelection(keep.length ? { kind: 'route', id: keep[0] } : { kind: 'none' });
}

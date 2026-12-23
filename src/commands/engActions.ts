// Действия с инженерией: точки, трассы, группы (из панелей и меню).
import { layPipes, PIPE_SYSTEMS, pipeSources, type PipeSystem } from '../geometry/eng/pipes';
import { radiatorSpot } from '../geometry/eng/radiatorPlace';
import { KEY_OFF, keySuggestions, roomOfPoint } from '../geometry/eng/switchSuggest';
import { cleanFrame, socketsOf } from '../model/socketBlock';
import { nicheNear, seatInNiche } from '../model/pointNiche';
import { edgeRise, pointBox, shownHeight, type HeightFrom } from '../model/pointSize';
import { autoRoute, contextHeight, pointTieDims, routeTargets, sourcesFor } from '../geometry/eng/eng';
import { pointType, systemLayer } from '../model/engCatalog';
import { addGroup, addRoute, deleteGroup, deletePoints, deleteRoutes, pointPos, pointSystem, routePoints, updateGroup, updatePoints, updateRoute, hostOnWall } from '../model/eng';
import { getActiveVariant, uid } from '../model/factory';
import type { CircuitGroup, EngPoint, EngRoute, EngSystem, Id, Variant, SocketFrame } from '../model/types';
import { commitVariant, flash, setSelection, useEditor, setSettings } from '../store/editor';
import { cleanLightLinks, followKeys, isLight, lightsOf, linkLights, moveKey, setLamps, setLampShare, splitLight, unlinkLight } from '../model/lightSwitch';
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

/** Состав рамки изменили: `from` — какое прежнее гнездо теперь на каждом месте (null — новое); свет остаётся за своими клавишами. */
export function updateBlockAction(id: Id, patch: Partial<EngPoint>, from: (number | null)[], label: string): void {
  const variant = v();
  const before = variant.points[id];
  if (!before || pointsLocked(variant, [id])) return;
  // рамка стала выше или ниже (столбиком) — низ остаётся на месте
  const height = shownHeight(before) + edgeRise({ ...before, ...patch });
  commitVariant(label, insideCorners(followKeys(updatePoints(variant, [id], { ...patch, height }), id, before, from), id));
}

/** Рамка стала шире — не заходит за угол комнаты. */
function insideCorners(x: Variant, id: Id): Variant {
  const p = x.points[id];
  const td = pointTieDims(x, p);
  if (!p.host || !td || td.toStart + td.toEnd < td.half * 2) return x;
  const d = Math.max(0, td.half - td.toStart) - Math.max(0, td.half - td.toEnd);
  return d ? updatePoints(x, [id], { host: hostOnWall(x, { ...p.host, offset: p.host.offset + d }) }) : x;
}

/** Размер рамки одной точки. */
export function setPointFrame(id: Id, frame: SocketFrame): void {
  const p = v().points[id];
  if (p)
    updateBlockAction(
      id,
      { frame: cleanFrame(p.type, frame) },
      (socketsOf(p) ?? []).map((_, i) => i),
      'Размер рамки',
    );
}

/** Одна серия на всю квартиру: такая же рамка у всех розеток и выключателей варианта и у новых (силовая — свой корпус). */
export function frameForAll(frame: SocketFrame): void {
  let next = v();
  const ids = Object.values(next.points)
    .filter((p) => socketsOf(p))
    .map((p) => p.id);
  if (pointsLocked(next, ids)) return;
  for (const id of ids) {
    const p = next.points[id];
    const own = cleanFrame(p.type, frame);
    next = insideCorners(updatePoints(next, [id], { frame: own, height: shownHeight(p) + edgeRise({ ...p, frame: own }) }), id);
  }
  setSettings({ engFrame: cleanFrame('socket', frame) });
  commitVariant('Размер рамок у всех', next);
  flash(`Рамка ${frame.w} × ${frame.h}: у всех розеток и выключателей (${ids.length}) и у новых`);
}

/** Привязать светильники к клавише выключателя. */
export function linkLightsAction(switchId: Id, lightIds: Id[], key = 1): void {
  const variant = v();
  if (!lightIds.length || pointsLocked(variant, [switchId, ...lightIds])) return;
  commitVariant('Связь светильника с выключателем', linkLights(variant, switchId, lightIds, key));
}

/** Правка связи одного светильника: разделить лампы, сколько на клавише, сколько всего, на другую клавишу. */
const lightEdit =
  <A extends unknown[]>(label: string, lightOf: (...a: A) => Id, run: (x: Variant, ...a: A) => Variant) =>
  (...a: A): void => {
    const variant = v();
    if (pointsLocked(variant, [lightOf(...a)])) return;
    const next = run(variant, ...a);
    if (next !== variant) commitVariant(label, next);
  };
export const splitLightAction = lightEdit('Лампы по клавишам', (_sw: Id, light: Id, _key: number) => light, splitLight);
export const setLampShareAction = lightEdit('Лампы по клавишам', (light: Id, _sw: Id, _key: number, _n: number) => light, setLampShare);
export const setLampsAction = lightEdit('Ламп в светильнике', (light: Id, _n: number) => light, setLamps);
export const moveKeyAction = lightEdit('Клавиша светильника', (light: Id, _sw: Id, _from: number, _to: number) => light, moveKey);

/** Снять связь светильника с выключателем (без switchId — со всеми; key — только с этой клавишей). */
export function unlinkLightAction(lightId: Id, switchId?: Id, key?: number): void {
  const variant = v();
  if (pointsLocked(variant, [lightId])) return;
  commitVariant('Связь светильника с выключателем', unlinkLight(variant, lightId, switchId, key));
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

/**
 * Подпись клавиши «что включает». Выбран свет комнаты из подсказок — её свободные светильники привязываются к клавише;
 * «Не подключена» — светильники и приборы от клавиши отвязываются; пусто — подпись снова по связям.
 */
export function setKeyLabel(id: Id, key: number, text: string): void {
  const variant = v();
  const sw = variant.points[id];
  if (!sw || pointsLocked(variant, [id])) return;
  const { [key]: _old, ...rest } = sw.keyLabels ?? {};
  const keyLabels = text ? { ...rest, [key]: text } : rest;
  let next = updatePoints(variant, [id], { keyLabels: Object.keys(keyLabels).length ? keyLabels : undefined });
  if (text === KEY_OFF) for (const p of lightsOf(next, id, key)) next = unlinkLight(next, p.id, id, key);
  const room = keySuggestions(variant, sw).find((x) => x.text === text)?.room;
  if (room) {
    const free = Object.values(next.points).filter((p) => isLight(p) && !p.control?.length && roomOfPoint(next, p)?.key === room.key);
    next = linkLights(
      next,
      id,
      free.map((p) => p.id),
      key,
    );
  }
  commitVariant('Подпись клавиши', next);
}

export function setPointHeight(ids: Id[], height: number, from: HeightFrom | undefined = settings().heightFrom): void {
  const variant = v();
  if (pointsLocked(variant, ids)) return;
  // высота — до низа или верха прибора, как в настройке
  const next = ids.reduce((x, id) => (x.points[id] ? updatePoints(x, [id], { height: Math.max(-pointBox(x.points[id]).lo, height + edgeRise(x.points[id], from)), heightAuto: false }) : x), variant);
  commitVariant('Высота точки', next);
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
    // радиатор — под подоконник, остальное — над столешницей и мебелью
    const under = radiatorSpot(base, p)?.height;
    const height = under != null ? under + edgeRise(p) : contextHeight(base, p.type, pp, settings()).height + edgeRise(p, settings().heightFrom);
    variant = updatePoints(variant, [id], { height, heightAuto: true });
  }
  commitVariant('Высота по месту', variant);
}

/** Прибор задевает нишу — поставить внутрь; не помещается — сказать, сколько не хватает. */
export function putInNiche(id: Id): void {
  const variant = v();
  const p = variant.points[id];
  if (!p || pointsLocked(variant, [id])) return;
  const q = seatInNiche(variant, p);
  if (q) return commitVariant('Прибор в нишу', { ...variant, points: { ...variant.points, [id]: q } });
  const x = nicheNear(variant, p);
  const b = pointBox(p);
  if (x) flash(`Не помещается: прибор ${Math.round(b.w)} × ${Math.round(b.hi - b.lo)} мм, ниша ${Math.round(x.s1 - x.s0)} × ${Math.round(x.z1 - x.z0)} мм — увеличьте нишу`);
}

/** Расстояние от точки до угла (начала или конца грани стены). */
export function setPointCornerDistance(id: Id, which: 'start' | 'end', value: number): void {
  const variant = v();
  const p = variant.points[id];
  const td = p ? pointTieDims(variant, p) : null;
  if (!p?.host || !td) return;
  const f0 = p.host.offset - td.toStart;
  const f1 = p.host.offset + td.toEnd;
  // расстояние — до края рамки, как у двери
  const offset = which === 'start' ? f0 + value + td.half : f1 - value - td.half;
  updatePointsAction([id], { host: hostOnWall(variant, { ...p.host, offset: Math.max(f0 + td.half, Math.min(f1 - td.half, offset)) }) }, 'Положение точки');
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
    flash('Поставьте электрощит: слева «Инженерия» → «Счётчики и щиты»');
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
  if ((PIPE_SYSTEMS as EngSystem[]).includes(system)) {
    // трубы — через счётчики и коллектор, к выводам приборов
    const s = system as PipeSystem;
    if (pipeSources(variant, s).length && !lockedFor([system])) {
      const next = layPipes(variant, s, useEditor.getState().routeTemplate.shape);
      if (next) commitVariant('Трубы', next);
      else flash('Нет точек этой системы');
      return;
    }
  }
  const sources = sourcesFor(variant, system);
  const names: Partial<Record<EngSystem, string>> = { cold: 'стояк холодной воды или коллектор', hot: 'стояк горячей воды или бойлер', drain: 'стояк канализации', lowvoltage: 'слаботочный щит', gas: 'стояк газа', heat: 'котёл или стояк отопления', vent: 'вентиляционный канал', freon: 'наружный блок кондиционера' };
  if (!sources.length) {
    flash(`Поставьте ${names[system] ?? 'источник'} (слева «Инженерия»)`);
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

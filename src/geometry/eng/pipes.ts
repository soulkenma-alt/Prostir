// Трубы по системам (23.12.2026): откуда идут (стояк, бойлер, котёл), через что (счётчики, коллектор) и к каким выводам.
// Прокладка — участками углом по осям плана от точки к точке; это схема разводки для длины и сметы, а не проект.
import { pointType } from '../../model/engCatalog';
import { deleteRoutes, addRoute, pointPos, routeEnd, routeEndZ, routePoints, updateRoute } from '../../model/eng';
import { uid } from '../../model/factory';
import type { EngPoint, EngRoute, Id, PipeSetup, Point, RouteShape, Variant } from '../../model/types';
import { paramOf } from '../families';
import { dist } from '../vec';
import { devicePorts, exitOf, pipeGap } from './devicePorts';
import { autoRoute, routeTargets, wallCrossings } from './eng';
import { alongWalls, crossesOpening, type PipePath } from './pipePath';

export type PipeSystem = 'cold' | 'hot' | 'heat' | 'drain' | 'gas' | 'vent' | 'freon';
export const PIPE_SYSTEMS: PipeSystem[] = ['cold', 'hot', 'drain', 'heat', 'gas', 'vent', 'freon'];
/** Обычная высота: воздуховод и трасса кондиционера — под потолком, остальное — в полу. */
export const usualLevel = (s: PipeSystem): 'floor' | 'ceiling' => (s === 'vent' || s === 'freon' ? 'ceiling' : 'floor');
/** Что поставить, если трубам неоткуда идти: тип точки и подпись кнопки. */
export const PIPE_SOURCES: Record<PipeSystem, { type: string; label: string }[]> = {
  cold: [{ type: 'riserCold', label: 'Стояк холодной' }],
  hot: [
    { type: 'riserHot', label: 'Стояк горячей' },
    { type: 'boiler', label: 'Бойлер' },
  ],
  heat: [
    { type: 'heatBoiler', label: 'Котёл' },
    { type: 'riserHeat', label: 'Стояк отопления' },
  ],
  drain: [{ type: 'riserDrain', label: 'Стояк канализации' }],
  gas: [{ type: 'gasRiser', label: 'Стояк газа' }],
  vent: [{ type: 'ventDuct', label: 'Вентканал' }],
  freon: [{ type: 'acOutdoor', label: 'Наружный блок' }],
};
const FROM: Record<PipeSystem, string[]> = {
  cold: ['riserCold'],
  hot: ['riserHot', 'boiler', 'heatBoiler'],
  heat: ['heatBoiler', 'riserHeat'],
  drain: ['riserDrain'],
  gas: ['gasRiser'],
  vent: ['ventDuct'],
  freon: ['acOutdoor'],
};
/** Через что идёт труба до приборов: по одному из каждой группы. */
const VIA: Record<PipeSystem, string[][]> = {
  cold: [['waterBox', 'meterCold'], ['manifold']],
  hot: [['waterBox', 'meterHot']],
  heat: [['heatManifold']],
  drain: [],
  gas: [['gasBox', 'gasMeter']],
  vent: [],
  freon: [],
};

const all = (v: Variant) => Object.values(v.points ?? {});
const has = (p: EngPoint, key: string) => devicePorts(p).some((q) => q.key === key);
/** Горячая вода из бойлера, поставленного мебелью: его вывод — источник. */
function fromTank(v: Variant, p: EngPoint): boolean {
  const f = p.type === 'hot' && p.serves?.key === 'hot' ? v.furniture[p.serves.itemId] : undefined;
  return !!f && ['boiler', 'boilerFlat', 'waterHeater'].includes(paramOf(f)?.config ?? '');
}
const isBack = (p: EngPoint) => p.type === 'heatReturn' || p.serves?.key === 'back';

/** Откуда идёт труба: стояк, бойлер, котёл; их нет — от коллектора. */
export function pipeSources(v: Variant, s: PipeSystem): EngPoint[] {
  const main = all(v).filter((p) => FROM[s].includes(p.type) || (s === 'hot' && fromTank(v, p)));
  const spare = s === 'cold' ? 'manifold' : s === 'heat' ? 'heatManifold' : '';
  return main.length ? main : all(v).filter((p) => p.type === spare);
}

/** Откуда вести сейчас: выбранный общий стояк, иначе все (к каждому прибору — от ближайшего). */
export function chosenSources(v: Variant, s: PipeSystem): EngPoint[] {
  const list = pipeSources(v, s);
  const one = list.filter((p) => p.id === v.pipeSetup?.[s]?.sourceId);
  return one.length ? one : list;
}

/** Отступ труб от стены, мм: в полу — дальше, на высоте — у самой стены; у каждой системы своя полоса, чтобы не сливались. */
const LANE: Record<PipeSystem, number> = { cold: 0, hot: 1, heat: 2, gas: 4, drain: 5, vent: 2, freon: 0 };
const laneOf = (s: PipeSystem, back: boolean, high: boolean, k = 0) => (high ? 25 : 75) + (LANE[s] + (back ? 1 : 0)) * (high ? 25 : 40) + k * 30;

/** Путь участка: промежуточные вершины; null — обычным углом. */
const legOf = (v: Variant, path: PipePath, inset: number, z: number | null) => (a: Point, b: Point) => (path === 'direct' ? [] : path === 'walls' ? alongWalls(v, a, b, inset, z) : null);

/** Дальше от линии труб стояк не «у той же стены»: прямая прошла бы посреди комнаты, мм. */
const SAME_WALL = 400;
/** Открытая труба от прибора прямо к стояку: по его стене и поворот к стояку; стояк у другой стены — вдоль стен до него. */
function openLeg(v: Variant, p: EngPoint, z: number) {
  const a = (pointPos(v, p).rotation * Math.PI) / 180;
  return (from: Point, to: Point): Point[] | null => {
    const k = (from.x - to.x) * Math.cos(a) + (from.y - to.y) * Math.sin(a);
    const c = { x: to.x + Math.cos(a) * k, y: to.y + Math.sin(a) * k };
    if (dist(c, from) <= SAME_WALL && !wallCrossings(v, from, c) && !wallCrossings(v, c, to)) return dist(c, from) < 1 || dist(c, to) < 1 ? [] : [c];
    return alongWalls(v, from, to, pipeGap(p), z);
  };
}

/** Провести готовую трассу иначе: между теми же точками, другим путём. */
export function repath(v: Variant, r: EngRoute, path: PipePath): EngRoute {
  const pts = routePoints(v, r);
  const stops = pts.map((_, i) => i).filter((i) => i === 0 || i === pts.length - 1 || r.attach[i]);
  const s = r.system as PipeSystem;
  const high = r.level === 'custom';
  const leg = legOf(v, path, laneOf(LANE[s] === undefined ? 'cold' : s, r.line === 'return', high), high ? (r.levelHeight ?? 1000) : null);
  const points = [pts[0]];
  const attach = [r.attach[0]];
  stops.slice(1).forEach((i, k) => {
    const [a, b] = [pts[stops[k]], pts[i]];
    const own = leg(a, b);
    // угол — другой, чем сейчас
    const now = pts[stops[k] + 1];
    const square = Math.abs(a.x - b.x) > 1 && Math.abs(a.y - b.y) > 1;
    const [c1, c2] = [
      { x: b.x, y: a.y },
      { x: a.x, y: b.y },
    ];
    const mid = own ?? (square ? [dist(now, c1) < 2 ? c2 : c1] : []);
    points.push(...mid, b);
    attach.push(...mid.map(() => null), r.attach[i]);
  });
  return { ...r, points, attach, auto: false };
}

/** Труба на своей высоте перегораживает дверь или окно. */
export const blocksOpening = (v: Variant, r: EngRoute): boolean => r.level === 'custom' && crossesOpening(v, routePoints(v, r), r.levelHeight ?? 1000);

/** К чему ведут трубы: подача и (отопление, полотенцесушитель) обратка. */
export function pipeTargets(v: Variant, s: PipeSystem): { supply: EngPoint[]; back: EngPoint[] } {
  // воздуховод — от вытяжки и вентилятора; фреон — от внутреннего блока к наружному
  if (s === 'vent') return { supply: all(v).filter((p) => p.type === 'ventHood' || p.type === 'fan'), back: [] };
  if (s === 'freon') return { supply: all(v).filter((p) => p.type === 'ac'), back: [] };
  const heat = (p: EngPoint) => ['radiator', 'convector'].includes(pointType(p.type)?.symbol ?? '');
  if (s === 'heat')
    return {
      supply: all(v).filter((p) => heat(p) || p.type === 'heatSupply'),
      back: all(v).filter((p) => heat(p) || p.type === 'heatReturn'),
    };
  const list = routeTargets(v, s).filter((p) => !(s === 'hot' && (fromTank(v, p) || isBack(p) || (p.type === 'towelRail' && !has(p, 'supply')))));
  // конденсат кондиционера уходит в канализацию
  const more =
    s === 'drain'
      ? all(v).filter((p) => p.type === 'ac')
      : s === 'cold'
        ? all(v).filter((p) => p.type === 'boiler' || p.type === 'heatBoiler')
        : s === 'gas'
          ? all(v).filter((p) => p.type === 'heatBoiler' && has(p, 'gas'))
          : [];
  // обратка полотенцесушителя идёт только в стояк (от бойлера круга нет)
  const back =
    s === 'hot' && chosenSources(v, s).some((p) => p.type === 'riserHot')
      ? all(v).filter((p) => (p.type === 'towelRail' && has(p, 'return')) || (pointType(p.type)?.system === 'hot' && isBack(p)))
      : [];
  return { supply: [...list, ...more], back };
}

export interface PipeStatus {
  system: PipeSystem;
  targets: number;
  /** Сколько выводов ещё без трубы. */
  left: number;
  sources: EngPoint[];
  /** Трассы этой системы. */
  routes: EngRoute[];
}
export function pipeStatus(v: Variant): PipeStatus[] {
  return PIPE_SYSTEMS.map((system) => {
    const { supply, back } = pipeTargets(v, system);
    const routes = Object.values(v.routes ?? {}).filter((r) => r.system === system && !r.zone);
    const on = (p: EngPoint, line: boolean) => routes.some((r) => (r.line === 'return') === line && r.attach.includes(p.id));
    const targets = [...new Set([...supply, ...back])];
    return {
      system,
      targets: targets.length,
      left: targets.filter((p) => (supply.includes(p) && !on(p, false)) || (back.includes(p) && !on(p, true))).length,
      sources: pipeSources(v, system),
      routes,
    };
  }).filter((x) => x.targets || x.sources.length || x.routes.length);
}

/** К этому прибору труба системы приходит (он не её начало): вывод или счётчик, коллектор на пути. */
export function takesPipe(v: Variant, s: PipeSystem, p: EngPoint): boolean {
  const { supply, back } = pipeTargets(v, s);
  return supply.includes(p) || back.includes(p) || (viaOf(s, p) && !pipeSources(v, s).includes(p));
}
/** Счётчик, шкаф или коллектор, через который идут трубы системы. */
export const viaOf = (s: PipeSystem, p: EngPoint): boolean => VIA[s].some((g) => g.includes(p.type));

/**
 * Убрать трубы, которые приходят к этим приборам. Труба идёт дальше к другим — остаётся им: конец обрезается, посередине прибор отсоединяется.
 * Трубы, которые от прибора начинаются (от бойлера, коллектора), не трогаются.
 */
export function detachPipes(v: Variant, systems: PipeSystem[], ids: ReadonlySet<Id>): Variant {
  let next = v;
  for (const r of Object.values(v.routes)) {
    const s = r.system as PipeSystem;
    if (!systems.includes(s) || r.zone || r.groupId) continue;
    const from = pipeSources(v, s);
    const begins = (id: Id) => from.some((p) => p.id === id) || !!(v.points[id] && viaOf(s, v.points[id]));
    const drop = r.attach.map((a, i) => !!a && ids.has(a) && !(i === 0 && begins(a)));
    if (!drop.some(Boolean)) continue;
    const kept = r.attach.flatMap((a, i) => (a && !drop[i] ? [i] : []));
    if (kept.length < 2) {
      next = deleteRoutes(next, [r.id]);
      continue;
    }
    const [i0, i1] = [kept[0], kept[kept.length - 1]];
    next = updateRoute(next, r.id, { points: routePoints(v, r).slice(i0, i1 + 1), attach: r.attach.map((a, i) => (drop[i] ? null : a)).slice(i0, i1 + 1) });
  }
  return next;
}

/** Проложить трубы системы заново (проложенные вручную остаются); неоткуда или не к чему — null. only — только к этим приборам: прочие трубы не меняются. */
export function layPipes(v: Variant, system: PipeSystem, shape?: RouteShape, only?: ReadonlySet<Id>): Variant | null {
  const sources = chosenSources(v, system);
  const targets = pipeTargets(v, system);
  const mine = (p: EngPoint) => !only || only.has(p.id);
  const [supply, back] = [targets.supply.filter(mine), targets.back.filter(mine)];
  const setup: PipeSetup = v.pipeSetup?.[system] ?? {};
  const level = setup.level ?? usualLevel(system);
  const via = !!only && all(v).some((p) => only.has(p.id) && viaOf(system, p));
  if (!sources.length || !(supply.length + back.length || via)) return null;
  let next = deleteRoutes(
    v,
    Object.values(v.routes)
      .filter((r) => !only && r.system === system && r.auto && !r.groupId)
      .map((r) => r.id),
  );
  // проведённое вручную остаётся — второй трубы туда не нужно
  const kept = Object.values(next.routes).filter((r) => r.system === system && !r.zone);
  const laid = (line: 'return' | undefined, ...ids: Id[]) => kept.some((r) => r.line === line && ids.every((id) => r.attach.includes(id)));
  const at = (p: EngPoint) => pointPos(v, p);
  const near = (p: EngPoint, list: EngPoint[]) => list.reduce((a, b) => (dist(at(b), at(p)) < dist(at(a), at(p)) ? b : a));
  const layOne = (from: EngPoint, to: EngPoint[], line: 'return' | undefined, k: number, open = false) => {
    const high = open || level === 'custom' || level === 'port';
    // обратка на своей высоте — ниже подачи; «на высоте выводов» — у каждой трубы своя
    const z = open || level === 'port' ? routeEndZ(near(from, to), { system, line }, false) : Math.max(0, (setup.height ?? 300) - (line ? 60 : 0));
    const path = setup.path ?? 'walls';
    const leg = open ? openLeg(v, to[0], z) : legOf(v, path, laneOf(system, !!line, high, k), high ? z : null);
    const pts = autoRoute(v, from, to, path !== 'direct', (p, first) => routeEnd(v, p, { system, line }, first), leg, path === 'flip');
    next = addRoute(next, {
      id: uid(),
      system,
      ...pts,
      level: high ? 'custom' : level === 'ceiling' ? 'ceiling' : 'floor',
      ...(high ? { levelHeight: Math.round(z) } : {}),
      auto: true,
      ...(line ? { line } : {}),
      ...(shape === 'curve' ? { shape } : {}),
    });
  };
  const lay = (from: EngPoint, all: EngPoint[], line?: 'return') => {
    const left = all.filter((p) => !laid(line, p.id));
    // «открыто, к стояку» — у прибора своя труба на высоте его патрубка
    const open = left.filter((p) => exitOf(p) === 'open');
    open.forEach((p) => layOne(from, [p], line, 0, true));
    const to = left.filter((p) => !open.includes(p));
    if (!to.length) return;
    // к каждому внутреннему блоку — свои медные трубы
    if (setup.scheme === 'star' || system === 'freon') to.forEach((p, k) => layOne(from, [p], line, k));
    else layOne(from, to, line, 0);
  };
  const run = (starts: EngPoint[], to: EngPoint[], line?: 'return') => {
    // счётчики стоят на стояке; коллектор — после них
    const hubs = VIA[system]
      .map((g) => g.flatMap((t) => all(v).filter((p) => p.type === t && !(system === 'hot' && t === 'waterBox' && !has(p, 'hotIn')))))
      .filter((g) => g.length && !g.some((p) => starts.includes(p)))
      .map((g) => near(starts[0], g));
    const trunk = starts.filter((p) => system !== 'hot' || p.type === 'riserHot');
    let from = starts;
    if (hubs.length && trunk.length) {
      let prev = near(hubs[0], trunk);
      for (const h of hubs) {
        if (mine(h) && !laid(line, prev.id, h.id)) layOne(prev, [h], line, 0);
        prev = h;
      }
      from = [prev, ...starts.filter((p) => !trunk.includes(p))];
    }
    const by = new Map<Id, EngPoint[]>();
    for (const t of to) {
      const others = from.filter((p) => p.id !== t.id);
      if (!others.length) continue;
      const s = near(t, others);
      by.set(s.id, [...(by.get(s.id) ?? []), t]);
    }
    for (const [id, list] of by) lay(v.points[id], list, line);
  };
  run(sources, supply);
  if (back.length) {
    const own = system === 'heat' ? all(v).filter((p) => p.type === 'riserHeatBack') : [];
    const boilers = sources.filter((p) => p.type === 'heatBoiler');
    // выбран один котёл — обратка в него же; стояк — в стояк обратки, а нет его — в тот же
    const only = sources.every((p) => p.type === 'heatBoiler');
    const starts = system === 'hot' ? sources.filter((p) => p.type === 'riserHot') : own.length && !only ? [...own, ...boilers] : sources;
    if (starts.length && system === 'hot') lay(near(back[0], starts), back, 'return');
    else if (starts.length) run(starts, back, 'return');
  }
  return next;
}

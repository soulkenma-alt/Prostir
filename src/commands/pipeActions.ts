// Трубы и виды приборов (23.12.2026): предложение прокладки (бледным на плане, встаёт после «Проложить»), вид прибора, свои места выводов.
import { devicePorts, type PortKey } from '../geometry/eng/devicePorts';
import { dist } from '../geometry/vec';
import { formsOf } from '../geometry/eng/deviceForms';
import { chosenSources, detachPipes, layPipes, pipeStatus, takesPipe, PIPE_SYSTEMS, repath, type PipeSystem } from '../geometry/eng/pipes';
import type { PipePath } from '../geometry/eng/pipePath';
import { deleteRoutes, routePoints, updateRoute } from '../model/eng';
import { pointType, systemLayer } from '../model/engCatalog';
import { getActiveVariant } from '../model/factory';
import { pointBox } from '../model/pointSize';
import type { EngPoint, EngRoute, Id, PipeSetup, Variant } from '../model/types';
import { commitVariant, coveredLeft, fitView, flash, useEditor, worldToScreen } from '../store/editor';
import { switchTool } from '../tools';
import { updatePointsAction } from './engActions';

export const PIPE_NAMES: Record<PipeSystem, string> = { cold: 'Холодная вода', hot: 'Горячая вода', heat: 'Отопление', drain: 'Канализация', gas: 'Газ', vent: 'Вентиляция', freon: 'Трасса кондиционера' };

/** Предложенные трубы: план с ними и сами новые трассы. */
export interface PipeOfferState {
  variantId: Id;
  systems: PipeSystem[];
  /** Как вести — изменённое в предложении; в план записывается вместе с трубами. */
  setup?: Variant['pipeSetup'];
  /** Прежние трубы заменяются: у приборов из only, а без него — все трубы этих систем, и проведённые вручную. */
  replace?: boolean;
  /** Только к этим приборам (отмеченные); нет — трубы систем целиком. */
  only?: Id[];
  /** К чему предлагали сначала — список с галочками. */
  list: Id[];
}
/** Как вести трубы системы: с тем, что меняют в предложении. */
export const setupOf = (v: Variant, offer: PipeOfferState | null, s: PipeSystem): PipeSetup => (offer?.variantId === v.id ? offer.setup?.[s] : undefined) ?? v.pipeSetup?.[s] ?? {};
export function pipesOffered(v: Variant, offer: PipeOfferState | null): { next: Variant; routes: EngRoute[] } | null {
  if (!offer || offer.variantId !== v.id) return null;
  let next: Variant = offer.setup ? { ...v, pipeSetup: { ...v.pipeSetup, ...offer.setup } } : v;
  const only = offer.only && new Set(offer.only);
  if (offer.replace)
    next = only
      ? detachPipes(next, offer.systems, only)
      : deleteRoutes(
          next,
          Object.values(v.routes)
            .filter((r) => offer.systems.includes(r.system as PipeSystem) && !r.zone && !r.groupId)
            .map((r) => r.id),
        );
  for (const s of offer.systems) next = layPipes(next, s, useEditor.getState().routeTemplate.shape, only) ?? next;
  const routes = Object.values(next.routes).filter((r) => !v.routes[r.id]);
  return routes.length ? { next, routes } : null;
}

const locked = (s: PipeSystem): boolean => useEditor.getState().project.layers[systemLayer(s)].locked;

/** Приборы, к которым приходят трубы этих трасс. */
const reached = (routes: EngRoute[]): Id[] => [...new Set(routes.flatMap((r) => r.attach.slice(1).filter((x): x is Id => !!x)))];
/** Показать предложение, если в нём есть новые трубы. */
function show(v: Variant, o: Omit<PipeOfferState, 'list'>): boolean {
  const r = pipesOffered(v, { ...o, list: [] });
  if (!r) return false;
  useEditor.setState({ pipeOffer: { ...o, list: reached(r.routes) }, fixtureOffer: null });
  showRoutes(r);
  return true;
}
/** Уже подведённые к прибору трубы этих систем. */
export const pipesOf = (v: Variant, p: EngPoint, systems = pipesFor(p, v)): EngRoute[] =>
  Object.values(v.routes).filter((r) => systems.includes(r.system as PipeSystem) && !r.zone && r.attach.includes(p.id));

/**
 * Показать на плане, как пройдут трубы. id — только к этому прибору, прочие трубы не меняются (23.12.2026). Без него — ко всем, к чему ещё
 * не подведено (нет списка систем — во всех системах); подведено всё — трубы заново.
 */
export function offerPipes(only?: PipeSystem[], setup?: Variant['pipeSetup'], id?: Id): void {
  const v = getActiveVariant(useEditor.getState().project);
  const point = id ? v.points[id] : undefined;
  const rows = pipeStatus(v).filter((r) => (only ? only.includes(r.system) : r.left > 0) && (!point || takesPipe(v, r.system, point)));
  const ready = rows.filter((r) => r.sources.length && r.targets && !locked(r.system)).map((r) => r.system);
  if (!ready.length) {
    const no = rows.find((r) => r.targets && !r.sources.length);
    flash(
      no ? `${PIPE_NAMES[no.system]}: сначала поставьте, откуда идёт труба («Инженерия» → «Трубы и кабели»)` : rows.some((r) => locked(r.system)) ? 'Слой заблокирован' : 'Нет приборов, к которым нужны трубы',
    );
    return;
  }
  const was = useEditor.getState().pipeOffer;
  const kept = setup ?? (was?.variantId === v.id ? was.setup : undefined);
  const base = { variantId: v.id, systems: ready, ...(kept ? { setup: kept } : {}) };
  const done = point
    ? show(v, { ...base, only: [point.id], ...(pipesOf(v, point, ready).length ? { replace: true } : {}) })
    : (!setup && show(v, { ...base, only: Object.keys(v.points) })) || show(v, base) || show(v, { ...base, replace: true });
  if (done) return;
  useEditor.setState({ pipeOffer: null });
  flash('Проложить трубы не получилось — нарисуйте их сами: «Инженерия» → «Трубы и кабели»');
}
/** Галочка у прибора в предложении: вести к нему трубы или нет. */
export function togglePipeTarget(id: Id): void {
  const o = useEditor.getState().pipeOffer;
  if (!o) return;
  const on = o.only ? o.list.filter((x) => o.only!.includes(x)) : o.list;
  // трубы систем целиком → только к отмеченным: прежние у них заменяются, у остальных остаются
  useEditor.setState({ pipeOffer: { ...o, only: on.includes(id) ? on.filter((x) => x !== id) : [...on, id], ...(o.only ? {} : { replace: true }) } });
}
/** Убрать трубы, подведённые к прибору; к другим приборам — остаются. */
export function removePipes(p: EngPoint): void {
  const v = getActiveVariant(useEditor.getState().project);
  useEditor.setState({ pipeOffer: null });
  commitVariant('Убрать трубы прибора', detachPipes(v, pipesFor(p, v), new Set([p.id])));
}
/** Убрать все трубы системы. */
export function removeSystemPipes(s: PipeSystem): void {
  const v = getActiveVariant(useEditor.getState().project);
  if (locked(s)) return flash('Слой заблокирован');
  useEditor.setState({ pipeOffer: null });
  commitVariant(
    `Убрать трубы: ${PIPE_NAMES[s].toLowerCase()}`,
    deleteRoutes(
      v,
      Object.values(v.routes)
        .filter((r) => r.system === s && !r.zone && !r.groupId)
        .map((r) => r.id),
    ),
  );
}
/** Предложенные трубы за краем экрана — показать весь план. */
function showRoutes({ next, routes }: { next: Variant; routes: EngRoute[] }): void {
  const { viewMode, viewSize } = useEditor.getState();
  if (viewMode !== '2d' || !viewSize.w) return;
  const out = routes.some((r) =>
    routePoints(next, r).some((p) => {
      const q = worldToScreen(p);
      return q.x < coveredLeft() || q.y < 0 || q.x > viewSize.w || q.y > viewSize.h;
    }),
  );
  if (out) fitView();
}

/** Куда уходят трубы прибора. «Открыто, к стояку» — выводы со стороны стояка, и сразу видно, как пройдут трубы. */
export function setExit(p: EngPoint, exit: EngPoint['exit']): void {
  const v = getActiveVariant(useEditor.getState().project);
  const systems = pipesFor(p, v);
  let portSide = p.portSide;
  const from = exit === 'open' ? systems.filter((s) => chosenSources(v, s).length) : [];
  if (from.length) {
    // с какой стороны трубы короче: с другой они обходили бы сам прибор
    const length = (side: 'left' | 'right') => {
      const at: Variant = { ...v, routes: {}, points: { ...v.points, [p.id]: { ...p, exit, portSide: side, ports: undefined } } };
      return from
        .flatMap((s) => Object.values(layPipes(at, s, undefined, new Set([p.id]))?.routes ?? {}))
        .filter((r) => r.attach.includes(p.id))
        .reduce((sum, r) => sum + routePoints(at, r).reduce((l, q, i, all) => l + (i ? dist(all[i - 1], q) : 0), 0), 0);
    };
    portSide = length('left') < length('right') ? 'left' : 'right';
  }
  updatePointsAction([p.id], { exit, portSide, ports: undefined }, 'Куда уходят трубы');
  const now = getActiveVariant(useEditor.getState().project);
  const laid = pipesOf(now, now.points[p.id], systems).length > 0;
  if (from.length || (laid && systems.some((s) => chosenSources(now, s).length))) offerPipes(systems, undefined, p.id);
}
/** Изменить, как вести трубы: сразу видно на плане, записывается после «Проложить». */
export function changePipeSetup(s: PipeSystem, patch: Partial<PipeSetup>): void {
  const v = getActiveVariant(useEditor.getState().project);
  const was = useEditor.getState().pipeOffer;
  const mine = was?.variantId === v.id ? was : null;
  const setup = { ...mine?.setup, [s]: { ...setupOf(v, mine, s), ...patch } };
  // уже предложено — меняется только путь, приборы те же
  if (mine?.systems.includes(s)) {
    const o = { ...mine, setup };
    useEditor.setState({ pipeOffer: o });
    const r = pipesOffered(v, o);
    if (r) showRoutes(r);
    return;
  }
  offerPipes([s], setup);
}
/** Провести готовую трассу другим путём между теми же точками. */
export function repathRoute(id: Id, path: PipePath): void {
  const v = getActiveVariant(useEditor.getState().project);
  const r = v.routes[id];
  if (!r) return;
  if (useEditor.getState().project.layers[systemLayer(r.system)].locked) return flash('Слой заблокирован');
  commitVariant('Путь трассы', updateRoute(v, id, repath(v, r, path)));
}
export function acceptPipes(): void {
  const { project, pipeOffer } = useEditor.getState();
  const r = pipesOffered(getActiveVariant(project), pipeOffer);
  useEditor.setState({ pipeOffer: null });
  if (r) commitVariant(`Трубы: ${pipeOffer!.systems.map((s) => PIPE_NAMES[s].toLowerCase()).join(', ')}`, r.next);
}
export const declinePipes = (): void => useEditor.setState({ pipeOffer: null });

/** Поставить источник: инструмент точек с нужным типом. */
export function placeSource(type: string): void {
  useEditor.setState({ pointTemplate: type, pipeOffer: null, ...(window.innerWidth <= 760 ? { catalog: null } : {}) });
  switchTool('point');
}

/** Системы труб, которые нужны этому прибору; с планом — только те, что к нему приходят (не начинаются от него). */
export function pipesFor(p: EngPoint, v?: Variant): PipeSystem[] {
  const heat = pointType(p.type)?.system === 'heat';
  const s = new Set<string>(devicePorts(p).map((q) => (q.key === 'supply' || q.key === 'return' ? (heat ? 'heat' : 'hot') : q.system)));
  // простой вывод (вода, слив, газ, воздуховод) — труба его системы
  if (!s.size && v) return PIPE_SYSTEMS.filter((x) => takesPipe(v, x, v.points[p.id] ?? p));
  return PIPE_SYSTEMS.filter((x) => s.has(x) && (!v || takesPipe(v, x, v.points[p.id] ?? p)));
}

/** То, что вид задаёт точке: размер и подключение; свои места выводов — заново. */
export function formPatch(type: string, id: string): Partial<EngPoint> {
  const list = formsOf(type);
  const f = list.find((x) => x.id === id);
  return f ? { form: f === list[0] ? undefined : f.id, size: { ...f.size }, connection: f.connection, ports: undefined } : {};
}
/** Сменить вид прибора: низ остаётся на месте. */
export function setDeviceForm(p: EngPoint, id: string): void {
  const patch = formPatch(p.type, id);
  const low = p.height + pointBox(p).lo;
  updatePointsAction([p.id], { ...patch, height: Math.max(0, low - pointBox({ ...p, ...patch }).lo) }, 'Вид прибора');
}
/** Свое место вывода (x — от середины прибора, z — от высоты точки); null — все как обычно. */
export function setPort(p: EngPoint, key: PortKey | null, at?: { x?: number; z?: number }): void {
  if (!key) return updatePointsAction([p.id], { ports: undefined }, 'Обычные места выводов');
  const q = devicePorts(p).find((k) => k.key === key);
  if (q) updatePointsAction([p.id], { ports: { ...p.ports, [key]: { x: at?.x ?? q.x, z: at?.z ?? q.z } } }, 'Место вывода');
}

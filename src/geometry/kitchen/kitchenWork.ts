// Рабочие места кухни (ТЗ «Регрессии UI/UX» §22–24): участок столешницы + место перед ним, где стоит человек.
// Не «каждый свободный участок 600 мм» — проверяются глубина, подход (место перед столешницей в комнате и не занято),
// пересечение мест двух работающих; горячая зона варочной — у входов, дверей и приблизительных путей через комнату.
// Это приблизительная оценка по плану, а не моделирование движения людей.
import type { FurnitureItem, Opening, Point, Variant } from '../../model/types';
import { TALL_KINDS } from '../../model/kitchenLayout';
import type { KitchenPlan } from './kitchenPlan';
import { add, dist, dot, normalize, perp, scale, sub } from '../vec';
import { convexOverlap, footprint, frontZone } from '../furniture/furniture';
import { pointInPolygon } from '../polygon';
import { isPassive } from '../families';
import { boxOnFloor, boxPolygon } from '../walls/boxes';
import { openingCenter } from '../../model/ops';
import { hasBalconyDoor } from '../../model/windowLayout';

/** Рабочее место: длина ≥ WORK_MIN_LEN, глубина ≥ WORK_MIN_DEPTH, место перед ним свободно. */
export const WORK_MIN_LEN = 600;
export const WORK_MIN_DEPTH = 450;
/** Глубина места, где стоит человек, мм. */
export const STAND_DEPTH = 600;
/** Ширина места одного человека вдоль столешницы, мм (двое на одном участке — от 2 × этого). */
export const PERSON_WIDTH = 900;
/** СВЧ на столешнице занимает, мм. */
export const COUNTER_MICROWAVE = 500;

export interface WorkZone {
  id: string;
  arm: number;
  t0: number;
  t1: number;
  usableLength: number;
  usableDepth: number;
  worktopPolygon: Point[];
  standingPolygon: Point[];
  accessible: boolean;
  /** Почему не годится (нет — годится). */
  why?: string;
  /** Сколько человек помещается рядом (по длине, если участок годится). */
  places: number;
}

/** Окружение для проверки подхода: контур комнаты и занятое на полу (без самой кухни). */
export interface WorkEnv {
  room?: Point[];
  blocks: Point[][];
}

const SHALLOW = (f?: FurnitureItem) => !!f && f.depth < WORK_MIN_DEPTH;

/** Занято ли место слота (мойка, варочная, отдельностоящая плита / холодильник, высокие). */
function busy(q: KitchenPlan['segments'][number]['slots'][number], roles: { sink: string; hob: string }): boolean {
  return q.slot.role === roles.sink || q.slot.role === roles.hob || !!(q.item && /^(stove|fridge)/.test(q.item.type));
}

/** Окружение кухни из варианта: мебель на полу (не пассивная, не сама кухня), короба на полу; контур комнаты — по точке кухни. */
export function workEnv(v: Variant, plan: KitchenPlan, room?: Point[]): WorkEnv {
  const own = new Set(plan.items.map((f) => f.id));
  const mine = plan.items.map((f) => footprint(f));
  const blocks: Point[][] = [];
  for (const f of Object.values(v.furniture ?? {})) {
    if (own.has(f.id) || f.host || isPassive(f) || (f.elevation ?? 0) >= 900) continue;
    const fp = footprint(f);
    if (mine.some((m) => convexOverlap(m, fp, 5))) continue; // старая кухня на месте новой — заменяется
    blocks.push(fp);
  }
  for (const b of Object.values(v.boxes ?? {})) if (boxOnFloor(b)) blocks.push(boxPolygon(b));
  for (const f of plan.items) if ((f.elevation ?? 0) < 900) blocks.push(footprint(f));
  return { room, blocks };
}

/**
 * Рабочие зоны готового плана: свободные непрерывные участки нижнего ряда (без мойки, варочной, техники; мелкие шкафы
 * разрывают участок), СВЧ на столешнице занимает конец самого длинного. Каждой — столешница и место перед ней.
 */
export function workZones(plan: KitchenPlan, opts: { microwaveOnCounter?: boolean; env?: WorkEnv; roles: { sink: string; hob: string } }): WorkZone[] {
  type Run = { arm: number; t0: number; t1: number; depth: number; gap: number; front: number };
  const runs: Run[] = [];
  for (const arm of new Set(plan.segments.map((g) => g.arm))) {
    const slots = plan.segments
      .filter((g) => g.tier === 'lower' && g.arm === arm)
      .flatMap((g) => g.slots)
      .filter((q) => !TALL_KINDS.includes(q.slot.kind) && !(q.item && q.item.height > 1500))
      .sort((a, b) => a.t0 - b.t0);
    let cur: Run | null = null;
    for (const q of slots) {
      const off = busy(q, opts.roles) || SHALLOW(q.item);
      if (off || !cur || q.t0 > cur.t1 + 2) {
        if (cur) runs.push(cur);
        cur = null;
      }
      if (off) continue;
      const depth = q.item?.depth ?? 600;
      // по фактическому контуру предмета: от опорной линии плеча до задней и передней кромки
      const A = plan.arms[arm];
      const ext = q.item && A ? footprint(q.item).map((p) => dot(sub(p, A.S), A.out)) : null;
      const gap = ext ? Math.max(0, Math.min(...ext)) : (q.item?.wallGap ?? 0);
      const fr = ext ? Math.max(...ext) : gap + depth;
      const prev = cur as Run | null;
      cur = prev
        ? { arm, t0: prev.t0, t1: q.t1, depth: Math.min(prev.depth, depth), gap: Math.max(prev.gap, gap), front: Math.max(prev.front, fr) }
        : { arm, t0: q.t0, t1: q.t1, depth, gap, front: fr };
    }
    if (cur) runs.push(cur);
  }
  // СВЧ на столешнице — у конца самого длинного участка, где помещается
  if (opts.microwaveOnCounter && runs.length) {
    const fit = runs.filter((r) => r.t1 - r.t0 >= COUNTER_MICROWAVE);
    const at = (fit.length ? fit : runs).reduce((a, b) => (b.t1 - b.t0 > a.t1 - a.t0 ? b : a));
    at.t1 = Math.max(at.t0, at.t1 - COUNTER_MICROWAVE);
  }
  return runs
    .filter((r) => r.t1 - r.t0 > 1)
    .map((r, i) => {
      const arm = plan.arms[r.arm];
      const at = (t: number, o: number) => (arm ? add(add(arm.S, scale(arm.u, t)), scale(arm.out, o)) : { x: 0, y: 0 });
      const front = r.front;
      const worktopPolygon = [at(r.t0, r.gap), at(r.t1, r.gap), at(r.t1, front), at(r.t0, front)];
      const standingPolygon = [at(r.t0, front), at(r.t1, front), at(r.t1, front + STAND_DEPTH), at(r.t0, front + STAND_DEPTH)];
      const len = r.t1 - r.t0;
      let why: string | undefined;
      if (len < WORK_MIN_LEN) why = `короче ${WORK_MIN_LEN} мм`;
      else if (r.depth < WORK_MIN_DEPTH) why = `мельче ${WORK_MIN_DEPTH} мм`;
      else if (opts.env) why = standingBlocked(standingPolygon, opts.env);
      return {
        id: `wz${i}`,
        arm: r.arm,
        t0: r.t0,
        t1: r.t1,
        usableLength: len,
        usableDepth: r.depth,
        worktopPolygon,
        standingPolygon,
        accessible: !why || /короче|мельче/.test(why),
        why,
        places: why ? 0 : Math.max(1, Math.floor(len / PERSON_WIDTH)),
      };
    });
}

/** Место перед столешницей: в комнате и не занято. Возвращает причину или undefined. */
function standingBlocked(stand: Point[], env: WorkEnv): string | undefined {
  if (env.room) {
    // ужато на 20 мм — касание стены не помеха; середина места — главное
    const c = stand.reduce((a, p) => add(a, scale(p, 0.25)), { x: 0, y: 0 });
    const inner = stand.map((p) => add(p, scale(normalize(sub(c, p)), 20)));
    if (!pointInPolygon(c, env.room) || inner.filter((p) => pointInPolygon(p, env.room!)).length < 3) return 'перед столешницей стена — не подойти';
  }
  if (env.blocks.some((b) => convexOverlap(b, stand, 20))) return 'перед столешницей мебель — не подойти';
  return undefined;
}

/** Мест одновременно: годные зоны, места которых не пересекаются (двое не стоят спиной друг к другу в узком проходе). */
export function simultaneousPlaces(zones: WorkZone[]): { places: number; clash: [WorkZone, WorkZone][] } {
  const ok = zones.filter((z) => !z.why);
  const clash: [WorkZone, WorkZone][] = [];
  for (let i = 0; i < ok.length; i++) for (let j = i + 1; j < ok.length; j++) if (convexOverlap(ok[i].standingPolygon, ok[j].standingPolygon, 50)) clash.push([ok[i], ok[j]]);
  // зона, чьё место пересекается с другой, — одно место на двоих (берём большую)
  const lost = new Set<WorkZone>();
  for (const [a, b] of clash) lost.add(a.places <= b.places ? a : b);
  return { places: ok.filter((z) => !lost.has(z)).reduce((s, z) => s + z.places, 0), clash };
}

/** Режим горячей зоны (ТЗ §24.3): обычная проверка / избегать / строго исключать. */
export type HotZoneMode = 'normal' | 'avoid' | 'strict';

export interface HotIssue {
  /** Что рядом: «вход», «дверь», «путь вход → балкон»… */
  what: string;
  /** Расстояние от варочной (с местом готовящего) до этого, мм. */
  distance: number;
}

/** Точка у проёма внутри комнаты (300 мм от стены) и подпись. */
function doorPoints(v: Variant, room: Point[]): { p: Point; name: string; o: Opening }[] {
  const out: { p: Point; name: string; o: Opening }[] = [];
  for (const o of Object.values(v.openings ?? {})) {
    const isDoor = o.kind === 'door' || o.kind === 'passage' || hasBalconyDoor(o);
    if (!isDoor) continue;
    const c = openingCenter(v, o);
    const w = v.walls[o.wallId];
    if (!c || !w) continue;
    const a = v.nodes[w.startNodeId];
    const b = v.nodes[w.endNodeId];
    if (!a || !b) continue;
    const n = perp(normalize(sub(b, a)));
    const reach = (w.thickness ?? 100) + 300;
    for (const s of [1, -1]) {
      const p = add(c, scale(n, s * reach));
      if (pointInPolygon(p, room)) {
        out.push({ p, o, name: o.kind === 'window' ? 'выход на балкон' : o.entrance ? 'вход в квартиру' : 'дверь' });
        break;
      }
    }
  }
  return out;
}

const segDist = (p: Point, a: Point, b: Point): number => {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
  return dist(p, add(a, scale(ab, t)));
};

/** Расстояние от точки до многоугольника (0 — внутри). */
function polyDist(p: Point, poly: Point[]): number {
  if (pointInPolygon(p, poly)) return 0;
  return Math.min(...poly.map((a, i) => segDist(p, a, poly[(i + 1) % poly.length])));
}

/**
 * Расстояние между отрезком и многоугольником (выпуклым, приблизительно — по точкам отрезка через 50 мм). Точки внутри
 * препятствий (шкафы кухни на полу) не считаются: сквозь шкафы не ходят, путь там — в обход.
 */
function segPolyDist(a: Point, b: Point, poly: Point[], blocked: Point[][] = []): number {
  const n = Math.max(2, Math.ceil(dist(a, b) / 50));
  let best = Infinity;
  for (let i = 0; i <= n; i++) {
    const p = add(a, scale(sub(b, a), i / n));
    if (blocked.some((q) => pointInPolygon(p, q))) continue;
    best = Math.min(best, polyDist(p, poly));
  }
  return best;
}

/**
 * Горячая зона варочной (§24): варочная и место готовящего перед ней; ближе буфера — входы и двери комнаты (с любой стены),
 * приблизительные пути между ними и к столу. Путь — прямая между точками у дверей (приблизительно, не моделирование движения);
 * её участки внутри blocked (шкафы кухни на полу) не считаются.
 */
export function hotZoneIssues(v: Variant, hob: FurnitureItem, room: Point[], buffer: number, kitchenIds: Set<string>, blocked: Point[][] = []): HotIssue[] {
  const fp = footprint(hob);
  const fz = frontZone(hob, STAND_DEPTH);
  const hull = [fp[0], fp[1], fz[2], fz[3]];
  const doors = doorPoints(v, room);
  const out: HotIssue[] = [];
  for (const d of doors) {
    const dd = polyDist(d.p, hull);
    if (dd < buffer) out.push({ what: d.name, distance: Math.round(dd) });
  }
  // пути: между дверями и от входа к столу
  const tables = Object.values(v.furniture ?? {}).filter((f) => !kitchenIds.has(f.id) && /table|стол/i.test(`${f.type} ${f.name}`) && pointInPolygon({ x: f.x, y: f.y }, room));
  const ends = [...doors.map((d) => ({ p: d.p, name: d.name })), ...tables.map((t) => ({ p: { x: t.x, y: t.y }, name: 'стол' }))];
  for (let i = 0; i < ends.length; i++)
    for (let j = i + 1; j < ends.length; j++) {
      if (ends[i].name === 'стол' && ends[j].name === 'стол') continue;
      const dd = segPolyDist(ends[i].p, ends[j].p, hull, blocked);
      if (dd < buffer && !out.some((x) => x.distance <= dd && (x.what === ends[i].name || x.what === ends[j].name)))
        out.push({ what: `путь ${ends[i].name} → ${ends[j].name}`, distance: Math.round(dd) });
    }
  return out.sort((a, b) => a.distance - b.distance);
}

// План «Собрать кухню» (без React и стора): плечи по внутренним граням выбранных стен, угловые шкафы (по одному на угол,
// один id), препятствия на пути ряда (мебель, короба, двери, окна — с учётом высоты яруса), участки между ними и
// расстановка модулей с остатком (добор < 150, свободно ≥ 150, зазор < 20). Ничего не решает за пользователя:
// препятствие без решения — вопрос (создать нельзя, пока не ответили). Угол не 90° — честно: угловой не ставится.
import { clearHeightAt } from '../walls/levels';
import polygonClipping, { type Polygon } from 'polygon-clipping';
import { catalogEntry } from '../../model/catalog';
import { profiledSize, profiledWallGap, type ResolvedProfile } from '../../model/sizeProfiles';
import { BACK_PANEL, cabinetOf, withCornerSide } from '../../model/cabinet';
import { defaultMechanism, MECH_NAMES, mechanismCompat, type MechanismKind } from '../../model/cornerMechanism';
import { mechanismGeom } from './mechanism';
import { openingZones } from '../furniture/cabinetZones';
import { cornerFolds } from '../furniture/cabinetParts';
import { pointType } from '../../model/engCatalog';
import { pointPos } from '../../model/eng';
import { pointInPolygon } from '../polygon';
import { fridgeAngles, surroundTarget } from '../../model/fridgeFit';
import { cabinetNiches, captureFridges, fitFridgeHousings, syncHosted } from '../../model/niches';
import { ceilingAt } from '../furniture/cabinetExtras';
import { kitchenHoodItems } from './kitchenHood';
import { deviceItemIds, kitchenDeviceItems } from './kitchenDevices';
import { isHood, isHoodHousing } from '../../model/kitchenAppliance';
import { defaultSink, sinkCabinetFor } from '../../model/sink';
import { furnitureFromCatalog } from '../../model/items';
import { withHostedAppliance } from '../../model/kits';
import { isSolidWall } from '../../model/wallKind';
import { keptInRebuild, purchases } from '../../model/ownership';
import type { Wall } from '../../model/types';

/** «Граница» (условная линия варианта; не демонтаж) — допустимая направляющая кухни, но не стена. */
export const isGuideBoundary = (w: Wall) => w.kind === 'virtual' && !w.demolish;
import {
  CORNER_TYPE,
  isBlindCorner,
  isSinkCorner,
  SHAPE_ARMS,
  TALL_KINDS,
  slotCatalogType,
  slotWidths,
  type KitchenBuildSpec,
  type KitchenRowTier,
  type KitchenSlot,
  type KitchenWallRef,
  type ObstacleChoice,
} from '../../model/kitchenLayout';
import type { FurnitureItem, Id, Point, Variant } from '../../model/types';
import { boxOverlapsZ, boxPolygon } from '../walls/boxes';
import { fridgeDoorCheck } from './fridgeDoor';
import { signedArea } from '../polygon';
import { getDerived } from '../derived';
import { axes, footprint } from '../furniture/furniture';
import { openingGeom, wallPoint } from '../walls/openings';
import { trimInZ } from '../walls/openingTrim';
import { doorDrawing } from '../walls/doors';
import { add, cross, dist, dot, normalize, perp, scale, sub } from '../vec';
import { balconyDoorTop } from '../../model/windowLayout';
import { placeKitchenExtra } from './kitchenExtra';

/** Толщина столешницы над нижним ярусом — для высоты препятствий (подоконник ниже верха столешницы — мешает). */
const CT = 38;
/** Остаток меньше — зазор (без добора); меньше FILLER_MAX — добор; больше — свободная часть. */
const GAP_MAX = 20;
const FILLER_MAX = 150;

export interface KitchenArm {
  index: number;
  walls: KitchenWallRef[];
  /** Начало и конец плеча по обходу (у угла — точка угла). */
  S: Point;
  E: Point;
  u: Point;
  /** От стены в комнату. */
  out: Point;
  length: number;
  /** Опора плеча: настоящие стены, «Граница» (условная линия — не стена) или вперемешку. */
  support: 'wall' | 'boundary' | 'mixed';
}

export interface KitchenCorner {
  /** Между плечом index и index + 1. */
  index: number;
  P: Point;
  angle: number;
  right: boolean;
}

export interface PlanObstacle {
  /** Ключ решения: `${ярус}:${препятствие}`. */
  key: string;
  tier: KitchenRowTier;
  arm: number;
  name: string;
  t0: number;
  t1: number;
  window: boolean;
  /** Пенал нижнего ряда для верхнего — без вопроса. */
  forced?: boolean;
  choice?: ObstacleChoice;
}

export interface PlacedSlot {
  slot: KitchenSlot;
  t0: number;
  t1: number;
  item?: FurnitureItem;
}

export interface PlanSegment {
  key: string;
  tier: KitchenRowTier;
  arm: number;
  t0: number;
  t1: number;
  /** fill — заполняется модулями, gap — осознанно свободный промежуток. */
  kind: 'fill' | 'gap';
  /** Правлен пользователем (места заданы), иначе авто. */
  edited: boolean;
  slots: PlacedSlot[];
  rest: number;
  restKind: 'none' | 'gap' | 'filler' | 'free';
  /** Что у дальнего конца участка: ключ препятствия (дверь, короб, пенал…); нет — конец плеча (стена, угол). */
  endKey?: string;
  filler?: FurnitureItem;
  dropped: KitchenSlot[];
}

export interface ArmTier {
  arm: number;
  tier: KitchenRowTier;
  a: number;
  b: number;
  /** Чем занято у концов: угловой шкаф или свободный угол (не 90°). */
  startNote?: string;
  endNote?: string;
  /** Где ряд остановлен (препятствие «стоп» или без решения). */
  stoppedAt?: string;
}

export interface KitchenPlan {
  ok: boolean;
  error?: string;
  arms: KitchenArm[];
  corners: KitchenCorner[];
  rows: ArmTier[];
  segments: PlanSegment[];
  obstacles: PlanObstacle[];
  cornerItems: FurnitureItem[];
  items: FurnitureItem[];
  problems: string[];
  /** Сколько препятствий ждёт решения. */
  pending: number;
  /** Пересборка: защищённые предметы группы, которые остаются на месте (новые модули — вокруг них). */
  kept: Id[];
  /** «Слепой угол»: ориентация, с которой построен план (по индексу угла). */
  cornerFlips: Record<number, boolean>;
  /** Пояснения автоматического выбора ориентации глухого угла. */
  cornerNotes: string[];
  /** Остров / полуостров / стол (`spec.extra`) поставлен; false — не поместился (причина — в problems). */
  extraOk?: boolean;
}

const rotationOf = (out: Point) => Math.round((((((Math.atan2(-out.x, out.y) * 180) / Math.PI) % 360) + 360) % 360) * 1e6) / 1e6;
const ring = (pts: Point[]): [number, number][] => [...pts.map((p) => [p.x, p.y] as [number, number]), [pts[0].x, pts[0].y]];
const areaOf = (r: [number, number][]) => Math.abs(r.reduce((s, p, i) => (i ? s + r[i - 1][0] * p[1] - p[0] * r[i - 1][1] : 0), 0)) / 2;

interface TierDef {
  tier: KitchenRowTier;
  z0: number;
  z1: number;
  depth: number;
}
function tierDef(t: KitchenRowTier, p?: ResolvedProfile): TierDef {
  const e0 = catalogEntry(t === 'lower' ? 'kitchen-cabinet' : 'kitchenUpper')!;
  const e = p ? { ...e0, ...profiledSize(e0, p.values) } : e0;
  // полоса ряда — от стены: отступ сзади (сервисная зона нижних) + глубина
  const gap = p ? profiledWallGap(e0, p.values) : 0;
  return { tier: t, z0: e.elevation, z1: e.elevation + e.height + (t === 'lower' ? (p?.values.countertopThickness ?? CT) : 0), depth: e.depth + gap };
}

/** Интервал (по t) пересечения многоугольника с полосой плеча глубиной depth; касание — не пересечение. */
function project(arm: KitchenArm, depth: number, poly: Point[]): [number, number] | null {
  // в осях плеча (t — вдоль, d — от стены) полоса — прямоугольник: отсечение по 4 полуплоскостям (Сазерленд — Ходжмен).
  // polygon-clipping здесь не годится: на совпадающих краях (зона двери от той же грани) он иногда теряет пересечение
  let pts = poly.map((q) => ({ t: dot(sub(q, arm.S), arm.u), d: dot(sub(q, arm.S), arm.out) }));
  const planes: [(q: { t: number; d: number }) => number][] = [[(q) => q.t], [(q) => arm.length - q.t], [(q) => q.d], [(q) => depth - q.d]];
  for (const [f] of planes) {
    const next: { t: number; d: number }[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const fa = f(a);
      const fb = f(b);
      if (fa >= 0) next.push(a);
      if (fa >= 0 !== fb >= 0) {
        const k = fa / (fa - fb);
        next.push({ t: a.t + (b.t - a.t) * k, d: a.d + (b.d - a.d) * k });
      }
    }
    pts = next;
    if (pts.length < 3) return null;
  }
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.t * b.d - b.t * a.d;
  }
  const lo = Math.min(...pts.map((q) => q.t));
  const hi = Math.max(...pts.map((q) => q.t));
  return Math.abs(area) / 2 > 100 && hi - lo > 1 ? [Math.max(0, lo), Math.min(arm.length, hi)] : null;
}

/** Выпуклый многоугольник (точки подряд, совпадающие и на одной прямой допускаются). */
export function isConvex(p: Point[]): boolean {
  let sign = 0;
  const n = p.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = p[i];
    const b = p[(i + 1) % n];
    const c = p[(i + 2) % n];
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cr) < 1e-6) continue;
    const sg = cr > 0 ? 1 : -1;
    if (sign && sg !== sign) return false;
    sign = sg;
  }
  return sign !== 0;
}

/** Пересечение выпуклых многоугольников: a, отсечённый каждой стороной b. */
export function clipConvex(a: Point[], b: Point[]): Point[] {
  const ccw = signedArea(b) > 0;
  let out = a;
  for (let i = 0; i < b.length && out.length; i++) {
    const p = b[i];
    const q = b[(i + 1) % b.length];
    const side = (r: Point) => {
      const cr = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
      return ccw ? cr : -cr;
    };
    const inp = out;
    out = [];
    for (let k = 0; k < inp.length; k++) {
      const cur = inp[k];
      const prev = inp[(k + inp.length - 1) % inp.length];
      const sc = side(cur);
      const sp = side(prev);
      if (sc >= 0) {
        if (sp < 0) out.push(cut(prev, cur, sp, sc));
        out.push(cur);
      } else if (sp >= 0) out.push(cut(prev, cur, sp, sc));
    }
  }
  return out.length >= 3 ? out : [];
}

const cut = (a: Point, b: Point, sa: number, sb: number): Point => {
  const t = sa / (sa - sb);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
};

function boxesTouch(a: Point[], b: Point[]): boolean {
  let ax0 = Infinity,
    ax1 = -Infinity,
    ay0 = Infinity,
    ay1 = -Infinity;
  for (const q of a) {
    if (q.x < ax0) ax0 = q.x;
    if (q.x > ax1) ax1 = q.x;
    if (q.y < ay0) ay0 = q.y;
    if (q.y > ay1) ay1 = q.y;
  }
  for (const q of b) if (q.x > ax0 && q.x < ax1 && q.y > ay0 && q.y < ay1) return true;
  let bx0 = Infinity,
    bx1 = -Infinity,
    by0 = Infinity,
    by1 = -Infinity;
  for (const q of b) {
    if (q.x < bx0) bx0 = q.x;
    if (q.x > bx1) bx1 = q.x;
    if (q.y < by0) by0 = q.y;
    if (q.y > by1) by1 = q.y;
  }
  return bx0 < ax1 && bx1 > ax0 && by0 < ay1 && by1 > ay0;
}

/** Площадь пересечения двух контуров (любых, не только выпуклых), мм². */
export function overlapArea(a: Point[], b: Point[]): number {
  // габаритные рамки не пересекаются — площадь 0 без polygon-clipping (подбор кухни зовёт это тысячи раз)
  if (!boxesTouch(a, b)) return 0;
  // выпуклые (сектор двери, прямоугольники корпусов и ящиков) — отсечением Сазерленда — Ходжмана, без общего алгоритма
  if (isConvex(a) && isConvex(b)) return Math.abs(signedArea(clipConvex(a, b)));
  try {
    return polygonClipping.intersection([ring(a)] as Polygon, [ring(b)] as Polygon).reduce((s, pg) => s + pg.reduce((q, r) => q + areaOf(r), 0), 0);
  } catch {
    return 0;
  }
}

// ───────────── плечи и углы ─────────────

/** Плечи по выбранным граням (стены на одной прямой подряд — одно плечо) и углы между ними. */
export function kitchenArms(v: Variant, spec: Pick<KitchenBuildSpec, 'shape' | 'walls' | 'reverse'>): { arms: KitchenArm[]; corners: KitchenCorner[] } | { error: string } {
  const geom = getDerived(v).geom;
  const refs = spec.shape !== 'straight' && spec.reverse ? [...spec.walls].reverse() : spec.walls;
  type Group = { walls: KitchenWallRef[]; a: Point; d: Point; out: Point; t0: number; t1: number };
  const groups: Group[] = [];
  for (const ref of refs) {
    const gw = geom.walls.get(ref.wallId);
    // направляющая — настоящая стена или «Граница» (условная линия варианта); демонтируемая — нет
    if (!gw || (!isSolidWall(gw.wall) && !isGuideBoundary(gw.wall))) return { error: 'Выбранной стены или «Границы» больше нет — выберите направляющие заново (KITCHEN_GUIDE_REFERENCE_CHANGED)' };
    const face = ref.side === 'max' ? gw.maxFace : gw.minFace;
    const n = normalize(perp(sub(gw.b, gw.a)));
    const out = ref.side === 'max' ? n : scale(n, -1);
    const last = groups[groups.length - 1];
    if (last && dot(last.out, out) > 0.9995 && Math.abs(dot(sub(face[0], last.a), last.out)) < 3) {
      last.walls.push(ref);
      for (const p of face) {
        const t = dot(sub(p, last.a), last.d);
        last.t0 = Math.min(last.t0, t);
        last.t1 = Math.max(last.t1, t);
      }
      continue;
    }
    const d = normalize(sub(face[1], face[0]));
    groups.push({ walls: [ref], a: face[0], d, out, t0: 0, t1: dist(face[0], face[1]) });
  }
  const need = SHAPE_ARMS[spec.shape];
  if (groups.length !== need)
    return {
      error:
        need === 1
          ? `Для прямой кухни нужна одна стена (или несколько на одной прямой), выбрано плеч: ${groups.length}`
          : `Для ${need === 2 ? 'Г-образной' : 'П-образной'} кухни нужно ${need} стены, идущие подряд через угол; выбрано плеч: ${groups.length}`,
    };
  const ends = (g: Group): [Point, Point] => [add(g.a, scale(g.d, g.t0)), add(g.a, scale(g.d, g.t1))];
  const supportOf = (g: Group): KitchenArm['support'] => {
    const b = g.walls.map((w) => isGuideBoundary(geom.walls.get(w.wallId)!.wall));
    return b.every(Boolean) ? 'boundary' : b.some(Boolean) ? 'mixed' : 'wall';
  };
  const mk = (index: number, g: Group, S: Point, E: Point): KitchenArm => ({ index, walls: g.walls, S, E, u: normalize(sub(E, S)), out: g.out, length: dist(S, E), support: supportOf(g) });
  if (need === 1) {
    const [p, q] = ends(groups[0]);
    return { arms: [spec.reverse ? mk(0, groups[0], q, p) : mk(0, groups[0], p, q)], corners: [] };
  }
  // углы — пересечение линий соседних граней, рядом с их концами
  const Ps: Point[] = [];
  for (let i = 0; i + 1 < groups.length; i++) {
    const g = groups[i];
    const h = groups[i + 1];
    const den = cross(g.d, h.d);
    if (Math.abs(den) < 1e-6) return { error: `Направляющие ${i + 1} и ${i + 2} параллельны — между ними нет угла (KITCHEN_GUIDE_DISCONNECTED)` };
    const k = cross(sub(h.a, g.a), h.d) / den;
    const P = add(g.a, scale(g.d, k));
    const near = (gg: Group) => Math.min(...ends(gg).map((e) => dist(e, P)));
    if (near(g) > 200 || near(h) > 200) return { error: `Направляющие ${i + 1} и ${i + 2} не сходятся в угол — выберите участки подряд или поправьте линию (KITCHEN_GUIDE_DISCONNECTED)` };
    Ps.push(P);
  }
  const far = (g: Group, P: Point) => {
    const [p, q] = ends(g);
    return dist(p, P) > dist(q, P) ? p : q;
  };
  // крайнее плечо от угла — до первой «Границы», упёршейся в стену (висящая граница отделяет, например, место у двери)
  const toBoundary = (P: Point, F: Point): Point => {
    const d = normalize(sub(F, P));
    const L = dist(P, F);
    let best = L;
    for (const gw of geom.walls.values()) {
      if (!isGuideBoundary(gw.wall) || refs.some((r) => r.wallId === gw.wall.id)) continue;
      if (Math.abs(dot(normalize(sub(gw.b, gw.a)), d)) > 0.99) continue;
      for (const q of [gw.a, gw.b]) {
        const t = dot(sub(q, P), d);
        if (Math.abs(cross(d, sub(q, P))) < 15 && t > 300 && t < best - 1) best = t;
      }
    }
    return add(P, scale(d, best));
  };
  const arms: KitchenArm[] = groups.map((g, i) => {
    const S = i === 0 ? toBoundary(Ps[0], far(g, Ps[0])) : Ps[i - 1];
    const E = i === groups.length - 1 ? toBoundary(Ps[i - 1], far(g, Ps[i - 1])) : Ps[i];
    return mk(i, g, S, E);
  });
  const corners: KitchenCorner[] = [];
  for (let i = 0; i + 1 < arms.length; i++) {
    const P = Ps[i];
    const back = normalize(sub(arms[i].S, P));
    const fwd = normalize(sub(arms[i + 1].E, P));
    if (dot(arms[i].out, fwd) < 0.05 || dot(arms[i + 1].out, back) < 0.05)
      return {
        error: `Угол ${i + 1} смотрит наружу — кухня строится во внутреннем углу: выберите стороны со стороны кухни или «⇄ Сторона»${spec.shape === 'U' ? ' (KITCHEN_GUIDE_INVALID_U)' : ''}`,
      };
    const angle = (Math.acos(Math.max(-1, Math.min(1, dot(back, fwd)))) * 180) / Math.PI;
    corners.push({ index: i, P, angle, right: Math.abs(angle - 90) < 0.5 });
  }
  // П: оба поворота — прямые, иначе предпросмотр не строится
  if (spec.shape === 'U') {
    const bad = corners.find((c) => !c.right);
    if (bad) return { error: `П-образная кухня: угол ${bad.index + 1} — ${bad.angle.toFixed(1).replace('.', ',')}°, нужен 90° — поправьте направляющую (KITCHEN_GUIDE_INVALID_U)` };
  }
  return { arms, corners };
}

// ───────────── препятствия ─────────────

/** Полоса перед дверным проёмом, которую ряд не занимает (как в проверке «Проём загорожен»). */
const DOOR_WAY = 300;

/**
 * Кэш препятствий: мастер кухни строит десятки пробных планов на одном и том же варианте — препятствия плеча зависят только
 * от варианта, плеча, яруса и исключённых / оставленных предметов.
 */
const obstCache = new WeakMap<Variant, Map<string, Omit<PlanObstacle, 'choice'>[]>>();
function obstaclesOn(v: Variant, arm: KitchenArm, td: TierDef, exclude: Set<Id>, kept: Set<Id> = new Set()): Omit<PlanObstacle, 'choice'>[] {
  const r = (x: number) => Math.round(x * 100) / 100;
  const key = [
    arm.index,
    r(arm.S.x),
    r(arm.S.y),
    r(arm.E.x),
    r(arm.E.y),
    r(arm.out.x),
    r(arm.out.y),
    arm.support,
    td.tier,
    td.z0,
    td.z1,
    td.depth,
    [...exclude].sort().join(','),
    [...kept].sort().join(','),
  ].join('|');
  let byKey = obstCache.get(v);
  if (!byKey) obstCache.set(v, (byKey = new Map()));
  const hit = byKey.get(key);
  if (hit) return hit;
  const list = obstaclesOnRaw(v, arm, td, exclude, kept);
  byKey.set(key, list);
  return list;
}

function obstaclesOnRaw(v: Variant, arm: KitchenArm, td: TierDef, exclude: Set<Id>, kept: Set<Id>): Omit<PlanObstacle, 'choice'>[] {
  const out: Omit<PlanObstacle, 'choice'>[] = [];
  const push = (key: string, name: string, iv: [number, number] | null, window = false, forced = false) =>
    iv && out.push({ key: `${td.tier}:${key}`, tier: td.tier, arm: arm.index, name, t0: iv[0], t1: iv[1], window, ...(forced ? { forced } : {}) });
  for (const f of Object.values(v.furniture)) {
    if (exclude.has(f.id) || f.host) continue;
    if (Math.min(f.elevation + f.height, td.z1) - Math.max(f.elevation, td.z0) <= 1) continue;
    // оставленный при пересборке модуль своей кухни — ряд идёт до него и дальше за ним, без вопроса
    push(`f:${f.id}`, f.name, project(arm, td.depth, footprint(f)), false, kept.has(f.id));
  }
  for (const b of Object.values(v.boxes ?? {})) {
    if (!boxOverlapsZ(b, td.z0, td.z1)) continue;
    push(`box:${b.id}`, b.name || 'Короб', project(arm, td.depth, boxPolygon(b)));
  }
  const geom = getDerived(v).geom;
  // «Граница» поперёк ряда (не своя направляющая) — ряд её не пересекает: модули до неё и после, сама линия свободна
  const own = new Set(arm.walls.map((w) => w.wallId));
  for (const g of geom.walls.values()) {
    if (!isGuideBoundary(g.wall) || own.has(g.wall.id)) continue;
    const d = normalize(sub(g.b, g.a));
    const n = scale(perp(d), 1);
    if (Math.abs(dot(d, arm.u)) > 0.999) continue;
    push(`bnd:${g.wall.id}`, '«Граница»', project(arm, td.depth, [add(g.a, n), add(g.b, n), sub(g.b, n), sub(g.a, n)]));
  }
  // проход к двери в другой стене (обычно соседней, у угла): полоса 300 мм перед проёмом, как в проверке «Проём загорожен»
  for (const o of Object.values(v.openings)) {
    const og = openingGeom(geom, o);
    if (!og) continue;
    const ownWall = Math.abs(dot(og.dir, arm.u)) > 0.999 && Math.abs(dot(sub(og.wall.a, arm.S), arm.out)) <= og.wall.wall.thickness * 1.2 + 30;
    if (ownWall && arm.support !== 'boundary') continue;
    for (const part of og.parts) {
      if (part.kind === 'window' || part.kind === 'hole') continue;
      const z1 = balconyDoorTop(o) ?? o.height;
      if (Math.min(z1, td.z1) - Math.max(0, td.z0) <= 1) continue;
      const s0 = part.s0 + 1;
      const s1 = part.s1 - 1;
      for (const [t0, t1] of [
        [og.oMax, og.oMax + DOOR_WAY],
        [og.oMin, og.oMin - DOOR_WAY],
      ])
        push(`way:${o.id}:${part.s0}:${t0 > og.oMin ? 1 : 0}`, 'Проход к двери', project(arm, td.depth, [wallPoint(og, s0, t0), wallPoint(og, s1, t0), wallPoint(og, s1, t1), wallPoint(og, s0, t1)]));
      // полотно при открывании (как в проверке «Дверь упирается»)
      if (part.kind === 'door') doorDrawing(og, part).zones.forEach((z, k) => push(`swing:${o.id}:${part.s0}:${k}`, 'Открывание двери', project(arm, td.depth, z)));
    }
  }
  // проёмы — только у настоящей стены; «Граница» не стена: у неё нет проёмов и окон
  if (arm.support === 'boundary') return out;
  for (const o of Object.values(v.openings)) {
    const og = openingGeom(geom, o);
    if (!og || Math.abs(dot(og.dir, arm.u)) < 0.999) continue;
    // проём в стене этого плеча (или в совпавшей стене соседа): ось стены не дальше её толщины от грани
    if (Math.abs(dot(sub(og.wall.a, arm.S), arm.out)) > og.wall.wall.thickness * 1.2 + 30) continue;
    for (const part of og.parts) {
      // отверстие и ниша — как окно: мешают только в своих высотах
      const win = part.kind === 'window' || part.kind === 'hole';
      const z0 = win ? o.sill : 0;
      const z1 = win ? o.sill + o.height : (balconyDoorTop(o) ?? o.height);
      if (Math.min(z1, td.z1) - Math.max(z0, td.z0) <= 1) continue;
      const p0 = dot(sub(add(og.wall.a, scale(og.dir, part.s0)), arm.S), arm.u);
      const p1 = dot(sub(add(og.wall.a, scale(og.dir, part.s1)), arm.S), arm.u);
      let lo = Math.max(0, Math.min(p0, p1));
      let hi = Math.min(arm.length, Math.max(p0, p1));
      if (hi - lo < 1) continue;
      // наличники на этой стороне стены — ряд кончается у их края, а не у проёма (подоконник — по высоте, отдельно не учитываем)
      if (!win)
        for (const t of trimInZ(v, td.z0, td.z1))
          if (t.openingId === o.id && t.kind === 'casing') {
            const iv = project(arm, td.depth, t.poly);
            if (iv && iv[1] > lo - 200 && iv[0] < hi + 200) {
              lo = Math.max(0, Math.min(lo, iv[0]));
              hi = Math.min(arm.length, Math.max(hi, iv[1]));
            }
          }
      const name = part.kind === 'hole' ? (o.cut?.kind === 'recess' ? 'Ниша' : 'Отверстие') : win ? 'Окно' : o.kind === 'window' ? 'Балконная дверь' : o.kind === 'door' ? 'Дверь' : 'Проём';
      push(`o:${o.id}:${part.kind}`, name, [lo, hi], win);
    }
  }
  return out;
}

// ───────────── расстановка участка ─────────────

/** Основные ширины модулей (решение пользователя 21.12.2026): 600 и 450; прочие — только закрыть остаток. */
export const MAIN_WIDTHS = [600, 450];

/**
 * Авто: как можно плотнее (шаг 50) из основных ширин 600 и 450 и не больше одного модуля другой ширины —
 * он закрывает остаток и стоит последним (от угла / стены — сначала основные); затем меньше модулей, больше 600; 150/200 — карго.
 */
export function autoSlots(key: string, len: number, tier: KitchenRowTier): KitchenSlot[] {
  // 350 у верхних — иначе 350 и 650 мм нечем закрыть (остаток ушёл бы в добор)
  const others = tier === 'lower' ? [500, 400, 350, 300, 200, 150] : [500, 400, 350, 300];
  const L = len + 1e-6;
  let best: { a: number; b: number; o: number; total: number } | null = null;
  const better = (c: NonNullable<typeof best>) => {
    if (!best) return true;
    const st = (x: NonNullable<typeof best>) => Math.floor(x.total / 50);
    if (st(c) !== st(best)) return st(c) > st(best);
    if (!!c.o !== !!best.o) return !c.o;
    const n = (x: NonNullable<typeof best>) => x.a + x.b + (x.o ? 1 : 0);
    if (n(c) !== n(best)) return n(c) < n(best);
    return c.a > best.a;
  };
  for (let a = 0; a * 600 <= L; a++)
    for (let b = 0; a * 600 + b * 450 <= L; b++)
      for (const o of [0, ...others]) {
        const total = a * 600 + b * 450 + o;
        if (total > L) continue;
        const c = { a, b, o, total };
        if (better(c)) best = c;
      }
  if (!best) return [];
  const ws = [...new Array(best.a).fill(600), ...new Array(best.b).fill(450), ...(best.o ? [best.o] : [])];
  return ws.map((w, i) => ({ id: `${key}:${i}`, kind: w < 300 ? 'cargo' : 'door', width: w }));
}

/** Подогнать места под длину: незакреплённые уменьшаются до меньшей типовой ширины (с конца), не хватает — последние выпадают. */
export function fitSlots(slots: KitchenSlot[], len: number, tier: KitchenRowTier): { slots: KitchenSlot[]; dropped: KitchenSlot[] } {
  const list = slots.map((s) => ({ ...s }));
  const dropped: KitchenSlot[] = [];
  const sum = () => list.reduce((s, x) => s + x.width, 0);
  for (let guard = 0; guard < 500 && sum() > len + 0.5; guard++) {
    let done = false;
    for (let j = list.length - 1; j >= 0 && !done; j--) {
      const s = list[j];
      if (s.locked || s.kind === 'free') continue;
      const lower = slotWidths(s.kind, tier).filter((w) => w < s.width - 0.5);
      if (lower.length) {
        s.width = lower[lower.length - 1];
        done = true;
      }
    }
    if (done) continue;
    let j = list.map((s) => !s.locked && s.kind !== 'free').lastIndexOf(true);
    if (j < 0) j = list.length - 1;
    if (j < 0) break;
    dropped.push(slots.find((s) => s.id === list[j].id) ?? list[j]);
    list.splice(j, 1);
  }
  return { slots: list, dropped };
}

/** Свой предмет (купленный) в ряду: тот же предмет, только место и поворот — конструкция и размеры не меняются. */
function placeOwn(f: FurnitureItem, arm: KitchenArm, t0: number): FurnitureItem {
  const at = add(add(arm.S, scale(arm.u, t0 + f.width / 2)), scale(arm.out, (f.wallGap ?? 0) + f.depth / 2));
  return { ...f, x: at.x, y: at.y, rotation: rotationOf(arm.out) };
}

/** Шкаф с одной распашной дверью: высокий сосед вплотную только с одной стороны — петли с противоположной. */
function hingeAwayFrom(f: FurnitureItem, tall: FurnitureItem[]): FurnitureItem {
  const c = cabinetOf(f);
  if (!c || c.corner || c.shape || c.sections.length !== 1) return f;
  const sec = c.sections[0];
  if (sec.front !== 'doors' || sec.doors !== 1 || (sec.opening !== 'left' && sec.opening !== 'right')) return f;
  const { ux } = axes(f);
  const box = (q: FurnitureItem) => {
    const pts = footprint(q);
    return { x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)) };
  };
  const A = box(f);
  let left = false;
  let right = false;
  for (const t of tall) {
    if (t.id === f.id || Math.min(t.elevation + t.height, f.elevation + f.height) - Math.max(t.elevation, f.elevation) < 50) continue;
    const B = box(t);
    if (!(A.x0 <= B.x1 + 5 && B.x0 <= A.x1 + 5 && A.y0 <= B.y1 + 5 && B.y0 <= A.y1 + 5)) continue;
    const side = dot(ux, sub({ x: t.x, y: t.y }, { x: f.x, y: f.y }));
    if (side > 0) right = true;
    else left = true;
  }
  const want = right && !left ? 'left' : left && !right ? 'right' : null;
  if (!want || want === sec.opening) return f;
  return { ...f, cabinet: { ...c, sections: [{ ...sec, opening: want }] } };
}

const SURROUND_TYPE = 'tall.fridge.freestanding';

/** Ширина обрамления под отдельностоящий холодильник шириной fridgeW (зазоры — из данных модели или предварительные). */
export function fridgeSurroundWidth(fridgeW: number, p?: ResolvedProfile, fridge?: FurnitureItem): number {
  const se = catalogEntry(SURROUND_TYPE);
  const fe = catalogEntry('fridge');
  if (!se || !fe) return fridgeW + 82;
  const s = furnitureFromCatalog(se, { x: 0, y: 0 }, 0, p);
  const fr = fridge ?? { ...furnitureFromCatalog(fe, { x: 0, y: 0 }, 0, p), width: fridgeW };
  return surroundTarget(s, cabinetOf(s)!, fr).width;
}

/**
 * Холодильник в обрамлении: обрамление встаёт местом в ряду (спинкой к стене, отступ по профилю), холодильник — в его нишу
 * (сзади зазор). Точная подгонка и посадка — при записи (fitFridgeHousings, syncHosted).
 */
function surroundPair(fridge: FurnitureItem, arm: KitchenArm, t0: number, w: number, p?: ResolvedProfile): [FurnitureItem, FurnitureItem] | undefined {
  const se = catalogEntry(SURROUND_TYPE);
  if (!se) return undefined;
  const s0 = furnitureFromCatalog(se, { x: 0, y: 0 }, 0, p);
  const c = cabinetOf(s0);
  if (!c) return undefined;
  const t = surroundTarget({ ...s0, width: w }, c, fridge);
  const gap = p ? profiledWallGap(se, p.values) : 0;
  const mid = add(arm.S, scale(arm.u, t0 + w / 2));
  const rot = rotationOf(arm.out);
  const at = add(mid, scale(arm.out, gap + t.depth / 2));
  const s: FurnitureItem = { ...s0, x: at.x, y: at.y, rotation: rot, width: w, height: t.height, depth: t.depth, elevation: 0, cabinet: c, name: `${se.name} ${Math.round(fridge.width)}` };
  const niche = cabinetNiches(s, c).find((g) => g.niche.kind === 'fridgeFree');
  if (!niche) return undefined;
  const fa = add(mid, scale(arm.out, gap + t.gaps.rear + fridge.depth / 2));
  const fr: FurnitureItem = { ...fridge, x: fa.x, y: fa.y, rotation: rot, elevation: 0, host: { cabinetId: s.id, sectionId: niche.section.id, nicheId: niche.niche.id } };
  return [s, fr];
}

function makeItem(type: string, arm: KitchenArm, t0: number, w: number, p?: ResolvedProfile): FurnitureItem | undefined {
  const e0 = catalogEntry(type);
  if (!e0) return undefined;
  const e = p ? { ...e0, ...profiledSize(e0, p.values) } : e0;
  const gap = p ? profiledWallGap(e0, p.values) : 0;
  const at = add(add(arm.S, scale(arm.u, t0 + w / 2)), scale(arm.out, gap + e.depth / 2));
  const f = furnitureFromCatalog(e0, at, rotationOf(arm.out), p);
  return { ...f, width: w, name: type === 'kitchen-filler' || type === 'kitchen-filler-upper' ? `${e.name} ${Math.round(w)}` : `${e.name} ${Math.round(w)}` };
}

// ───────────── антресоли ─────────────

/** Ниже этого до потолка антресоль не ставится (не открыть, почти ничего не входит), выше этого — не выше (до верха не дотянуться и без стремянки). */
export const MEZZ_MIN = 200;
export const MEZZ_MAX = 900;
/** Монтажный зазор до потолка. */
const MEZZ_GAP = 10;

/**
 * Антресоли до потолка: над каждым верхним модулем (угловой и добор — такой же формы) и над высоким (обрамление холодильника,
 * пенал, холодильник) — спинкой к той же стене, высота = потолок − верх − зазор (не больше MEZZ_MAX). Над вытяжкой (свободное
 * место) — нет: там воздуховод.
 */
export function mezzanines(v: Variant, items: FurnitureItem[], profile?: ResolvedProfile): { items: FurnitureItem[]; notes: string[] } {
  const e0 = catalogEntry('wall.mezzanine');
  if (!e0) return { items: [], notes: [] };
  const out: FurnitureItem[] = [];
  let low = 0;
  // над шкафом под вытяжку и над купольной (короб до верха ряда) антресоль тоже ставится (§21.6): с отводом воздуха воздуховод
  // проходит через неё — в ней короб под воздуховод, полок нет; с рециркуляцией — обычная
  const byId = new Map(items.map((f) => [f.id, f]));
  const hoodOf = (f: FurnitureItem) => (isHood(f) ? f : isHoodHousing(f) && f.linkedId ? byId.get(f.linkedId) : undefined);
  const upperTop = Math.max(0, ...items.filter((f) => f.tier === 'upper' && !isHood(f)).map((f) => f.elevation + f.height));
  const hosts = items.filter(
    (f) => !f.host && ((f.tier === 'upper' && !isHood(f)) || (f.elevation < 300 && f.height > 1500) || (isHood(f) && !f.linkedId && upperTop > 0 && Math.abs(f.elevation + f.height - upperTop) < 5)),
  );
  let ducts = 0;
  for (const f of hosts) {
    const top = f.elevation + f.height;
    const ceil = Math.min(ceilingAt(v, f, 2700), clearHeightAt(v, f) ?? Infinity);
    const h = Math.min(MEZZ_MAX, ceil - top - MEZZ_GAP);
    if (h < MEZZ_MIN) {
      low++;
      continue;
    }
    const upper = f.tier === 'upper';
    // верхний угловой / добор — та же форма; прямой верхний и высокий — антресоль из каталога (глубина — как у того, что под ней)
    const same = upper && f.type !== 'kitchenUpper' && f.type !== 'wall.storage';
    const base = same ? { ...f } : furnitureFromCatalog(e0, { x: f.x, y: f.y }, f.rotation, profile);
    const depth = upper ? f.depth : Math.min(f.depth, 600);
    const { uy } = axes(f);
    const back = sub({ x: f.x, y: f.y }, scale(uy, f.depth / 2));
    const at = add(back, scale(uy, depth / 2));
    const hd = hoodOf(f);
    const duct = !!hd?.install?.duct;
    if (duct) ducts++;
    const name = duct ? `Антресоль над вытяжкой (короб воздуховода) ${Math.round(f.width)}` : same ? `Антресоль · ${f.name}` : `${e0.name} ${Math.round(f.width)}`;
    const mz: FurnitureItem = {
      ...base,
      id: same || hd ? furnitureFromCatalog(e0, at, f.rotation).id : base.id,
      name,
      x: at.x,
      y: at.y,
      rotation: f.rotation,
      width: f.width,
      depth: hd && !upper ? Math.min(depth, 350) : depth,
      height: Math.round(h),
      elevation: top,
      tier: 'upper',
    };
    // воздуховод через антресоль — полок нет (не пересекают его)
    const mc = duct ? cabinetOf(mz) : null;
    out.push(mc ? { ...mz, cabinet: { ...mc, sections: mc.sections.map((s) => ({ ...s, shelves: [] })) } } : mz);
  }
  const notes = low ? [`Антресоли: над ${low} ${low === 1 ? 'шкафом' : 'шкафами'} до потолка меньше ${MEZZ_MIN} мм — не поставлены`] : [];
  if (ducts) notes.push('Антресоль над вытяжкой: через неё проходит воздуховод — внутри короб, полок нет; при рециркуляции воздуховода нет');
  return { items: out, notes };
}

// ───────────── план ─────────────

/** Насколько план плох: выпавшие места (свои и закреплённые — тяжелее), меньше модулей, больше доборов. */
function planCost(p: KitchenPlan): number {
  if (p.error) return Infinity;
  let cost = 0;
  for (const s of p.segments) {
    for (const d of s.dropped) cost += d.width * (d.itemId || d.locked ? 10 : 3);
    cost -= s.slots.reduce((q, x) => q + x.slot.width, 0);
    if (s.restKind === 'filler') cost += s.rest * 0.5;
  }
  return cost + p.problems.length * 50;
}

/**
 * План кухни; profile — размеры новых модулей (нет — как в каталоге). «Слепой угол» без заданной ориентации — пробуются обе
 * (у каждого такого угла), берётся та, где больше помещается (выпавшие модули, особенно свои и закреплённые, хуже всего).
 */
export function planKitchen(v0: Variant, spec: KitchenBuildSpec, profile?: ResolvedProfile): KitchenPlan {
  const p0 = planRows(v0, spec, profile);
  const p = p0.error ? p0 : withBackPanels(v0, p0);
  if (!spec.extra || p.error) return p;
  // остров, полуостров, стол — после рядов, вокруг них проход; заменяемая кухня и убранное — не препятствие
  const v = withoutOld(v0, spec.removeOld);
  const skip = new Set<Id>([...(spec.replace ? (v.kitchens?.[spec.replace]?.furniture ?? []) : []), ...(spec.replace ? (v.kitchens?.[spec.replace]?.corners ?? []) : [])]);
  for (const f of p.items) skip.add(f.id);
  const x = placeKitchenExtra(v, spec.extra, p.arms, [...p.items, ...p.cornerItems], skip, profile);
  return { ...p, items: [...p.items, ...x.items], problems: x.problem ? [...p.problems, x.problem] : p.problems, extraOk: !x.problem };
}

/** Шкаф со спиной на виду — с декоративной задней панелью в цвет фасада (угловые и нестандартные — без неё). */
export function withBackPanel(f: FurnitureItem): FurnitureItem {
  const c = cabinetOf(f);
  if (!c || c.corner || c.shape || c.backPanel) return f;
  return { ...f, cabinet: { ...c, backPanel: BACK_PANEL } };
}

/** Ряд вдоль «Границы» или границы зоны: спина шкафа видна из комнаты — задняя декоративная панель (21.12.2026). */
function withBackPanels(v: Variant, p: KitchenPlan): KitchenPlan {
  const geom = getDerived(v).geom;
  const lines: [Point, Point][] = [];
  for (const a of p.arms)
    for (const w of a.walls) {
      const g = geom.walls.get(w.wallId);
      if (g && isGuideBoundary(g.wall)) lines.push(w.side === 'max' ? [g.maxFace[0], g.maxFace[1]] : [g.minFace[0], g.minFace[1]]);
    }
  if (!lines.length) return p;
  const onBoundary = (f: FurnitureItem) => {
    if (f.elevation > 300) return false;
    const { uy } = axes(f);
    const back = add({ x: f.x, y: f.y }, scale(uy, -f.depth / 2 - (f.wallGap ?? 0)));
    return lines.some(([a, b]) => {
      const d = normalize(sub(b, a));
      const t = dot(sub(back, a), d);
      return Math.abs(cross(d, sub(back, a))) < 40 && t > -1 && t < dist(a, b) + 1;
    });
  };
  // панель — снаружи корпуса: модуль глубже на её толщину (вперёд от границы), ниши под духовку и посудомойку прежней глубины;
  // весь ряд у границы — одинаково, фасады в одну линию
  const grow = (f: FurnitureItem): FurnitureItem => {
    const g = withBackPanel(f);
    if (g === f) return f;
    const { uy } = axes(f);
    const d = cabinetOf(g)!.backPanel!;
    return { ...g, depth: f.depth + d, x: f.x + (uy.x * d) / 2, y: f.y + (uy.y * d) / 2 };
  };
  return { ...p, items: p.items.map((f) => (onBoundary(f) ? grow(f) : f)) };
}

function planRows(v0: Variant, spec: KitchenBuildSpec, profile?: ResolvedProfile): KitchenPlan {
  // предметы прошлой кухни, которые убираются этой сборкой, — не препятствия
  const v = withoutOld(v0, spec.removeOld);
  if (!isBlindCorner(spec.corner)) return planFixed(v, spec, profile);
  const res = kitchenArms(v, spec);
  const open = 'error' in res ? [] : res.corners.filter((c) => c.right && spec.cornerFlip?.[c.index] === undefined).map((c) => c.index);
  if (!open.length) return planFixed(v, spec, profile);
  let best: { p: KitchenPlan; cost: number; mask: number } | null = null;
  let base: KitchenPlan | null = null;
  for (let mask = 0; mask < 1 << open.length; mask++) {
    const flips = { ...spec.cornerFlip };
    open.forEach((i, k) => (flips[i] = !!((mask >> k) & 1)));
    const p = planFixed(v, { ...spec, cornerFlip: flips }, profile);
    const cost = planCost(p);
    if (mask === 0) base = p;
    if (!best || cost < best.cost - 0.5) best = { p, cost, mask };
  }
  const p = best!.p;
  const notes: string[] = [];
  if (best!.mask !== 0 && base) {
    const lost = (q: KitchenPlan) => q.segments.reduce((n, sg) => n + sg.dropped.reduce((w, d) => w + d.width, 0), 0);
    const gain = lost(base) - lost(p);
    open.forEach((i, k) => {
      if ((best!.mask >> k) & 1) notes.push(`Глухой угол ${i + 1} развёрнут зеркально: ${gain > 0 ? `так помещается ещё ${Math.round(gain)} мм модулей` : 'так ряды заполняются лучше'}`);
    });
  }
  // обе ориентации не помогли — сказать, что пробовали
  const problems = p.problems.map((t) => (/не поместились/.test(t) ? `${t} (глухой угол пробовали в обеих ориентациях)` : t));
  return { ...p, problems, cornerNotes: notes };
}

function planFixed(v: Variant, spec: KitchenBuildSpec, profile?: ResolvedProfile): KitchenPlan {
  const empty: KitchenPlan = {
    ok: false,
    arms: [],
    corners: [],
    rows: [],
    segments: [],
    obstacles: [],
    cornerItems: [],
    items: [],
    problems: [],
    pending: 0,
    kept: [],
    cornerFlips: {},
    cornerNotes: [],
  };
  if (!spec.walls.length) return { ...empty, error: 'Выберите стены кухни кликом по их внутренней стороне' };
  const res = kitchenArms(v, spec);
  if ('error' in res) return { ...empty, error: res.error };
  const { arms, corners } = res;
  if (!spec.lower && !spec.upper) return { ...empty, arms, corners, error: 'Отметьте хотя бы один ряд: нижний или верхний' };
  // пересборка: обычные модули группы заменяются; защищённые (купленные, установленные, изменённые) с решением «оставить» —
  // остаются на месте препятствием без вопроса, новые модули встают вокруг
  const group = spec.replace ? v.kitchens?.[spec.replace] : undefined;
  const oldIds = [...(group?.furniture ?? []), ...(group?.corners ?? [])].filter((id) => v.furniture[id]);
  // свои предметы, которые ставятся в ряд (купленные), — не препятствие на прежнем месте
  const ownIds = new Set<Id>([...Object.values(spec.slots).flatMap((list) => list.flatMap((sl) => (sl.itemId ? [sl.itemId] : []))), ...deviceItemIds(spec)]);
  const kept = new Set<Id>(oldIds.filter((id) => !ownIds.has(id) && keptInRebuild(v.furniture[id], spec.keep?.[id])));
  const exclude = new Set<Id>([...oldIds.filter((id) => !kept.has(id)), ...ownIds]);
  const problems: string[] = [];
  const rows: ArmTier[] = [];
  const segments: PlanSegment[] = [];
  const obstacles: PlanObstacle[] = [];
  const cornerItems: FurnitureItem[] = [];
  const items: FurnitureItem[] = [];
  const dirOf = (i: number) => (arms.length > 1 && i === 0 ? -1 : 1);
  const tiers: KitchenRowTier[] = [...(spec.lower ? (['lower'] as const) : []), ...(spec.upper ? (['upper'] as const) : [])];
  const tallSpans: { arm: number; t0: number; t1: number }[] = [];

  for (const tier of tiers) {
    const td = tierDef(tier, profile);
    // углы: занятое у концов плеч
    const startEx = new Map<number, { len: number; note: string }>();
    const endEx = new Map<number, { len: number; note: string }>();
    for (const c of corners) {
      const A = arms[c.index];
      const B = arms[c.index + 1];
      if (c.right) {
        const upperDiag = spec.upperCorner ? spec.upperCorner === 'diagonal' : spec.corner === 'diagonal' || spec.corner === 'diagonalSink';
        const type = tier === 'upper' ? (upperDiag ? 'kitchen-upper-diagonal' : 'kitchenUpperCorner') : (CORNER_TYPE[spec.corner] ?? 'kitchen-corner');
        const e0 = catalogEntry(type)!;
        const e = profile ? { ...e0, ...profiledSize(e0, profile.values) } : e0;
        const W = e.width;
        const D = e.depth;
        // отступ от обеих стен угла (нижние «Стандарта Украины» — 60): угловой сдвинут от угла по обоим плечам
        const g = profile ? profiledWallGap(e0, profile.values) : 0;
        // «слепой угол» зеркально: спинкой к плечу B (длинная глухая часть вдоль B); Г-образный и верхний — как обычно
        const flip = tier === 'lower' && isBlindCorner(spec.corner) && !!spec.cornerFlip?.[c.index];
        const at = flip ? add(add(c.P, scale(B.u, W / 2 + g)), scale(B.out, D / 2 + g)) : add(sub(c.P, scale(A.u, W / 2 + g)), scale(A.out, D / 2 + g));
        let item = furnitureFromCatalog(e0, at, rotationOf(flip ? B.out : A.out), profile);
        const cab = cabinetOf(item);
        // глухая часть — у угла: угол (точка P) справа или слева от корпуса
        const cside = dot(axes(item).ux, sub(c.P, at)) > 0 ? 'right' : 'left';
        // диагональный: срезан фасадный угол напротив угла стен (угол слева — срез справа)
        if (cab?.shape?.kind === 'diagonal') item = { ...item, cabinet: { ...cab, shape: { ...cab.shape, side: cside === 'left' ? 'right' : 'left' } } };
        else if (cab) item = { ...item, cabinet: withCornerSide(cab, cside) };
        const fp = footprint(item);
        const blocker = Object.values(v.furniture).find(
          (f) => !exclude.has(f.id) && !f.host && Math.min(f.elevation + f.height, item.elevation + item.height) - Math.max(f.elevation, item.elevation) > 1 && overlapArea(fp, footprint(f)) > 100,
        );
        const box = Object.values(v.boxes ?? {}).find((b) => boxOverlapsZ(b, item.elevation, item.elevation + item.height) && overlapArea(fp, boxPolygon(b)) > 100);
        const name = tier === 'upper' ? 'верхний угловой' : spec.corner === 'blind' ? '«слепой угол»' : isSinkCorner(spec.corner) ? 'угловой под мойку' : 'угловой';
        // дверь у угла (проём, проход к ней, открывание полотна) — угловой не ставится, угол свободен
        const spanA: [number, number] = [A.length - (flip ? D : W) - g, A.length];
        const spanB: [number, number] = [0, (flip ? W : D) + g];
        const doorAt = (arm: KitchenArm, sp: [number, number]) =>
          obstaclesOn(v, arm, td, exclude, kept).find((o) => !o.window && /^(lower|upper):(o|way|swing):/.test(o.key) && o.t1 > sp[0] + 1 && o.t0 < sp[1] - 1);
        const door = doorAt(A, spanA) ?? doorAt(B, spanB);
        // прежний угловой, оставленный при пересборке, — угол занят им (новый не ставится, без замечания)
        const keptCorner = blocker && kept.has(blocker.id) && group?.corners.includes(blocker.id) ? blocker : null;
        // навесной угловой — только если оба плеча у настоящих стен
        const noSupport = tier === 'upper' && (A.support !== 'wall' || B.support !== 'wall');
        // верхний угловой не нужен (ответ «без верхнего углового») — угол в верхнем ряду пустой
        const upperNone = tier === 'upper' && spec.upperCorner === 'none';
        if (keptCorner || upperNone) {
          /* угол занят прежним угловым */
        } else if (noSupport) problems.push(`Угол ${c.index + 1}: верхний угловой не ставится — у «Границы» нет стены для крепления; место оставлено (KITCHEN_GUIDE_NO_WALL_SUPPORT)`);
        else if (blocker || box) problems.push(`Угол ${c.index + 1}: ${name} шкаф упирается в «${blocker?.name ?? 'Короб'}» — угол оставлен свободным`);
        else if (door) problems.push(`Угол ${c.index + 1}: у угла дверь — ${name} шкаф загородил бы проход или полотно («${door.name}»); угол оставлен свободным`);
        else cornerItems.push(tier === 'lower' ? configureCorner(v, item, spec, c.index, problems) : item);
        // угловой стоит спинкой к плечу A (до угла W), плечо B начинается за его глубиной
        const free = keptCorner
          ? null
          : upperNone
            ? 'угол свободен (без верхнего углового)'
            : noSupport
              ? 'угол свободен (нет стены)'
              : blocker || box
                ? 'угол свободен (мешает препятствие)'
                : door
                  ? 'угол свободен (дверь)'
                  : null;
        const label = keptCorner ? `прежний «${keptCorner.name}»` : name;
        if (flip) {
          endEx.set(c.index, { len: D + g, note: free ? 'угол свободен' : `${label} (глубина ${D})` });
          startEx.set(c.index + 1, { len: W + g, note: free ?? `${label} ${W}×${D}` });
        } else {
          endEx.set(c.index, { len: W + g, note: free ?? `${label} ${W}×${D}` });
          startEx.set(c.index + 1, { len: D + g, note: free ? 'угол свободен' : `${label} (глубина ${D})` });
        }
      } else {
        // не 90°: угловой 90° не подходит — каждое плечо останавливается у полосы другого, угол свободен
        const bandOf = (arm: KitchenArm) => [arm.S, arm.E, add(arm.E, scale(arm.out, td.depth)), add(arm.S, scale(arm.out, td.depth))];
        const ia = project(A, td.depth, bandOf(B));
        const ib = project(B, td.depth, bandOf(A));
        endEx.set(c.index, { len: ia ? A.length - ia[0] : 0, note: `угол ${c.angle.toFixed(1).replace('.', ',')}° — свободен` });
        startEx.set(c.index + 1, { len: ib ? ib[1] : 0, note: `угол ${c.angle.toFixed(1).replace('.', ',')}° — свободен` });
        if (tier === tiers[0])
          problems.push(
            `Угол ${c.index + 1}: ${c.angle.toFixed(1).replace('.', ',')}°, не 90° — угловой шкаф 90° сюда не подходит и не поставлен; угол оставлен свободным: добор, нестандартный корпус или модуль вручную`,
          );
      }
    }
    for (const arm of arms) {
      const sx = startEx.get(arm.index);
      const ex = endEx.get(arm.index);
      const a = sx?.len ?? 0;
      const b = arm.length - (ex?.len ?? 0);
      const row: ArmTier = { arm: arm.index, tier, a, b, startNote: sx?.note, endNote: ex?.note };
      rows.push(row);
      // навесные — только на настоящей стене: по «Границе» ряд автоматически не навешивается
      if (tier === 'upper' && arm.support !== 'wall') {
        row.stoppedAt = 'не навешивается: нет стены';
        problems.push(
          `Верхний ряд, плечо ${arm.index + 1}: по «Границе» навесные шкафы автоматически не ставятся — нет подтверждённой стены для крепления; поставьте вручную при реальной опоре (KITCHEN_GUIDE_NO_WALL_SUPPORT)`,
        );
        continue;
      }
      if (b - a < 1) {
        problems.push(`${tier === 'lower' ? 'Нижний' : 'Верхний'} ряд, плечо ${arm.index + 1}: после угловых места нет`);
        continue;
      }
      const dir = dirOf(arm.index);
      const own = obstaclesOn(v, arm, td, exclude, kept).map((o) => ({ ...o, choice: o.forced ? ('continue' as const) : spec.choices[o.key] }));
      if (tier === 'upper')
        for (const s of tallSpans.filter((x) => x.arm === arm.index))
          own.push({ key: `upper:tall:${Math.round(s.t0)}`, tier, arm: arm.index, name: 'Пенал', t0: s.t0, t1: s.t1, window: false, forced: true, choice: 'continue' });
      const list = own.filter((o) => o.t1 > a + 1 && o.t0 < b - 1);
      obstacles.push(...list.filter((o) => !o.forced));
      const active = list.filter((o) => o.choice !== 'through').sort((p, q) => (dir > 0 ? p.t0 - q.t0 : q.t1 - p.t1));
      let cur = dir > 0 ? a : b;
      // end — что на дальнем конце участка (по ходу заполнения): препятствие или конец плеча (стена / угол)
      const parts: { t0: number; t1: number; kind: 'fill' | 'gap'; end?: (typeof list)[number] }[] = [];
      const seg = (p: number, q: number, kind: 'fill' | 'gap', end?: (typeof list)[number]) => {
        const lo = Math.min(p, q);
        const hi = Math.max(p, q);
        if (hi - lo >= 1) parts.push({ t0: lo, t1: hi, kind, end });
      };
      let stopped = false;
      for (const o of active) {
        const near = dir > 0 ? o.t0 : o.t1;
        const farEnd = dir > 0 ? Math.min(o.t1, b) : Math.max(o.t0, a);
        if (dir > 0 ? farEnd <= cur : farEnd >= cur) continue;
        const to = dir > 0 ? Math.max(cur, near) : Math.min(cur, near);
        if (!o.choice || o.choice === 'stop') {
          seg(cur, to, 'fill', o);
          row.stoppedAt = o.choice ? `остановлен перед «${o.name}»` : `«${o.name}» — нужно решение`;
          stopped = true;
          break;
        }
        seg(cur, to, o.choice === 'gap' ? 'gap' : 'fill', o);
        cur = farEnd;
      }
      if (!stopped) seg(cur, dir > 0 ? b : a, 'fill');
      // заполнение участков
      let k = 0;
      for (const p of parts) {
        const key = `${tier}:${arm.index}:${k++}`;
        const len = p.t1 - p.t0;
        const base: PlanSegment = {
          key,
          tier,
          arm: arm.index,
          t0: p.t0,
          t1: p.t1,
          kind: p.kind,
          edited: !!spec.slots[key],
          slots: [],
          rest: 0,
          restKind: 'none',
          dropped: [],
          ...(p.end ? { endKey: p.end.key } : {}),
        };
        if (p.kind === 'gap') {
          segments.push({ ...base, rest: len, restKind: 'free' });
          continue;
        }
        const fit = fitSlots(spec.slots[key] ?? autoSlots(key, len, tier), len, tier);
        let s = 0;
        const placed: PlacedSlot[] = [];
        for (const slot of fit.slots) {
          const t0 = dir > 0 ? p.t0 + s : p.t1 - s - slot.width;
          const type = slotCatalogType(slot.kind, tier);
          const own = slot.kind === 'own' && slot.itemId ? (v.furniture[slot.itemId] ?? v.unplaced?.[slot.itemId]) : undefined;
          let item: FurnitureItem | undefined;
          // холодильник в обрамлении: место — обрамление, холодильник внутри
          const fr0 = slot.surround && tier === 'lower' ? (own ?? (type ? makeItem(type, arm, t0, slot.surround, profile) : undefined)) : undefined;
          const pair = fr0 ? surroundPair(own ? fr0 : { ...fr0, width: slot.surround! }, arm, t0, slot.width, profile) : undefined;
          if (pair) {
            const [s, fr] = pair;
            item = s;
            items.push(s, purchases.on && slot.bought ? { ...fr, bought: true, assembly: 'packed' as const } : fr);
          } else {
            let made = own ? placeOwn(own, arm, t0) : type ? makeItem(type, arm, t0, slot.width, profile) : undefined;
            // посудомойка — модуль под неё (п. 39) с встраиваемой машиной в нише; машина «уже есть» — куплена, модуль — нет
            let machine: FurnitureItem | undefined;
            if (made && !own && slot.kind === 'dishwasher' && tier === 'lower') {
              const pair = withHostedAppliance(made);
              if (pair?.[1]) {
                made = pair[0];
                machine = purchases.on && slot.bought ? { ...pair[1], bought: true, assembly: 'packed' as const } : pair[1];
              }
            }
            if (made && !own && slot.hobAbove && tier === 'lower') made = { ...made, hobAbove: true };
            // мойку ещё не купили — шкаф под ту, что выбрана в мастере: чаши и вырез столешницы по ней
            if (made && !own && slot.sink && slot.kind === 'sink' && tier === 'lower') {
              const c = cabinetOf(made);
              const fit = sinkCabinetFor(slot.sink);
              const wing = fit.wingShift;
              if (c)
                made = {
                  ...made,
                  cabinet: {
                    ...c,
                    sink: {
                      ...defaultSink(made.width),
                      bowls: fit.bowls,
                      width: fit.cutout.width,
                      depth: fit.cutout.depth,
                      mount: slot.sink.mount ?? 'inset',
                      shape: fit.shape,
                      preset: fit.preset,
                      ...(wing ? { shift: wing } : {}),
                    },
                  },
                };
            }
            item = made && purchases.on && slot.bought && !machine ? { ...made, bought: true, assembly: 'packed' as const } : made;
            if (item) items.push(item);
            if (item && machine) items.push(machine);
          }
          placed.push({ slot, t0, t1: t0 + slot.width, item });
          if ((TALL_KINDS.includes(slot.kind) || (own && own.height > 1500)) && tier === 'lower') tallSpans.push({ arm: arm.index, t0, t1: t0 + slot.width });
          s += slot.width;
        }
        const rest = Math.max(0, len - s);
        // участок без единого модуля (между дверью и стеной, сбоку от пенала в верхнем ряду) — пустой: одинокий добор не нужен
        // добор — только у стены, короба, угла или высокого (пенал, холодильник); у двери и прохода — просто зазор
        const lastItem = placed[placed.length - 1]?.item;
        const endOk = !p.end || /:(box|tall):/.test(p.end.key) || (!!lastItem && lastItem.height > 1500) || (/:f:/.test(p.end.key) && !/:(o|way|swing):/.test(p.end.key));
        const restKind: PlanSegment['restKind'] = rest < 1 ? 'none' : !placed.length ? 'free' : rest < GAP_MAX ? 'gap' : rest < FILLER_MAX ? (endOk ? 'filler' : 'gap') : 'free';
        let filler: FurnitureItem | undefined;
        if (restKind === 'filler') {
          filler = makeItem(tier === 'lower' ? 'kitchen-filler' : 'kitchen-filler-upper', arm, dir > 0 ? p.t0 + s : p.t1 - s - rest, rest, profile);
          // рядом высокий (холодильник, пенал) — один добор во всю его высоту, а не нижний + верхний
          const last = placed[placed.length - 1]?.item;
          if (filler && last && tier === 'lower' && last.height > 1500) filler = { ...filler, height: last.height };
          if (filler) items.push(filler);
        }
        if (fit.dropped.length)
          problems.push(
            `${tier === 'lower' ? 'Нижний' : 'Верхний'} ряд, плечо ${arm.index + 1}: не поместились ${fit.dropped.map((d) => `${d.width}`).join(', ')} мм — уберите модуль или уменьшите закреплённые`,
          );
        segments.push({ ...base, slots: placed, rest, restKind, filler, dropped: fit.dropped });
      }
    }
  }
  // два угловых не делят один объём (слишком узкая П) — не строить
  for (let i = 0; i < cornerItems.length; i++)
    for (let j = i + 1; j < cornerItems.length; j++) {
      const p = cornerItems[i];
      const q = cornerItems[j];
      if (Math.min(p.elevation + p.height, q.elevation + q.height) - Math.max(p.elevation, q.elevation) > 1 && overlapArea(footprint(p), footprint(q)) > 100)
        return { ...empty, arms, corners, error: `Угловые шкафы налезают друг на друга — средняя направляющая слишком короткая (${Math.round(arms[1]?.length ?? 0)} мм) (KITCHEN_GUIDE_INVALID_U)` };
    }
  const pending = obstacles.filter((o) => !o.choice).length;
  if (pending) problems.unshift(`Препятствий без решения: ${pending} — выберите для каждого «остановить», «промежуток» или «продолжить»`);
  const cornerFlips = Object.fromEntries(isBlindCorner(spec.corner) ? corners.filter((c) => c.right).map((c) => [c.index, !!spec.cornerFlip?.[c.index]]) : []);
  // одиночная дверь рядом с высоким (обрамление, пенал) — петли с другой стороны: иначе дверь упрётся в его боковину
  const tall = [...items, ...[...kept].map((id) => v.furniture[id]).filter(Boolean)].filter((f) => f.height > 1500 && f.elevation < 300);
  const swapped = new Map<FurnitureItem, FurnitureItem>();
  for (const f of items) {
    if (v.furniture[f.id] || v.unplaced?.[f.id]) continue; // свои предметы — как есть
    const next = hingeAwayFrom(f, tall);
    if (next !== f) swapped.set(f, next);
  }
  let itemsOut = swapped.size ? items.map((f) => swapped.get(f) ?? f) : items;
  itemsOut = fridgeHingesFree(exclude.size ? { ...v, furniture: Object.fromEntries(Object.entries(v.furniture).filter(([id]) => !exclude.has(id))) } : v, cornerItems, itemsOut, swapped);
  // дверь-книжка Г-углового: сторона складывания не задана — та, где створка меньше задевает соседей (§20.4)
  if (!spec.cornerFold || spec.cornerDoor === 'auto') {
    const around = [...cornerItems, ...itemsOut, ...[...kept].map((id) => v.furniture[id]).filter(Boolean)];
    for (let i = 0; i < cornerItems.length; i++) {
      const r = foldAway(cornerItems[i], around, { fixed: !!spec.cornerFold, separate: spec.cornerDoor === 'auto' });
      if (r.item !== cornerItems[i]) {
        cornerItems[i] = r.item;
        if (r.note) problems.push(r.note);
      }
    }
  }
  // вытяжка — настоящий прибор над варочной (и шкаф под неё у встраиваемых), до антресолей: над ней антресоль не ставится
  if (spec.hood && spec.lower) {
    const hd = kitchenHoodItems(spec, arms, segments, itemsOut, profile, spec.hood.itemId ? (v.furniture[spec.hood.itemId] ?? v.unplaced?.[spec.hood.itemId]) : undefined);
    itemsOut = [...itemsOut, ...hd.items];
    problems.push(...hd.notes);
  }
  // варочная, духовка, СВЧ — настоящими приборами (мастер)
  if (spec.appliances && spec.lower) {
    const dv = kitchenDeviceItems(v, spec, arms, segments, [...cornerItems, ...itemsOut], profile);
    itemsOut = [...itemsOut, ...dv.items];
    problems.push(...dv.notes);
  }
  if (spec.mezzanine) {
    const mz = mezzanines(v, [...cornerItems, ...itemsOut], profile);
    itemsOut = [...itemsOut, ...mz.items];
    problems.push(...mz.notes);
  }
  if (swapped.size) for (const sg of segments) sg.slots = sg.slots.map((q) => (q.item && swapped.has(q.item) ? { ...q, item: swapped.get(q.item) } : q));
  return { ok: pending === 0, arms, corners, rows, segments, obstacles, cornerItems, items: [...cornerItems, ...itemsOut], problems, pending, kept: [...kept], cornerFlips, cornerNotes: [] };
}

/**
 * Вариант без предметов прошлой кухни (spec.removeOld): сами предметы, встроенная в них техника, связанные с ними
 * (вытяжка шкафа под вытяжку, мойка тумбы) и столешницы, лежащие на них больше чем наполовину.
 */
export function withoutOld(v: Variant, ids: Id[] | undefined): Variant {
  if (!ids?.length) return v;
  const gone = new Set(ids.filter((id) => v.furniture[id]));
  if (!gone.size) return v;
  for (const f of Object.values(v.furniture)) if ((f.host && gone.has(f.host.cabinetId)) || (f.linkedId && gone.has(f.linkedId))) gone.add(f.id);
  const furniture = Object.fromEntries(Object.entries(v.furniture).filter(([id]) => !gone.has(id)));
  const goneArea = [...gone].map((id) => footprint(v.furniture[id]));
  const countertops = Object.fromEntries(
    Object.entries(v.countertops ?? {}).filter(([, ct]) => {
      const a = Math.abs(signedArea(ct.points));
      const under = goneArea.reduce((acc, fp) => acc + overlapArea(fp, ct.points), 0);
      return !(a > 0 && under > 0.5 * a);
    }),
  );
  return { ...v, furniture, countertops };
}

/**
 * Петли двери холодильника в обрамлении (ТЗ UX-кухни §26): дверь упирается (стена, пенал, угловой) — пробуем петли с другой
 * стороны и берём ту, где дверь открывается шире. Закреплённые пользователем петли и свои предметы не трогаем.
 * Заменённые предметы — в swapped (для мест участков).
 */
function fridgeHingesFree(v: Variant, cornerItems: FurnitureItem[], items: FurnitureItem[], swapped: Map<FurnitureItem, FurnitureItem>): FurnitureItem[] {
  const surrounds = items.filter((f) => f.type === SURROUND_TYPE && !v.furniture[f.id] && !f.fridgeFit?.hinge);
  if (!surrounds.length) return items;
  // проверка — как после «Применить»: обрамление подогнано, холодильник сдвинут на своё место (иначе дверь проверяется не там)
  const fitted = (list: FurnitureItem[]): Variant =>
    syncHosted(fitFridgeHousings(captureFridges({ ...v, furniture: { ...v.furniture, ...Object.fromEntries([...cornerItems, ...list].map((f) => [f.id, f])) } })));
  const check = (list: FurnitureItem[], s: FurnitureItem, frId: Id) => {
    const pv = fitted(list);
    const fr = pv.furniture[frId];
    const sur = pv.furniture[s.id];
    return fr && sur ? fridgeDoorCheck(pv, fr, sur, fridgeAngles(fr).drawers) : null;
  };
  const rank = { ok: 2, drawers: 1, door: 0 } as const;
  let out = items;
  for (const s of surrounds) {
    const fr = items.find((f) => f.host?.cabinetId === s.id);
    if (!fr) continue;
    const cur = check(out, s, fr.id);
    if (!cur || cur.status === 'ok') continue;
    const other = cur.hinge === 'left' ? 'right' : 'left';
    const next = { ...s, fridgeFit: { ...s.fridgeFit, hinge: other } } as FurnitureItem;
    const alt = check(
      out.map((f) => (f === s ? next : f)),
      next,
      fr.id,
    );
    if (!alt) continue;
    if (rank[alt.status] > rank[cur.status] || (alt.status === cur.status && alt.max > cur.max + 1)) {
      const orig = [...swapped.entries()].find(([, b]) => b === s)?.[0] ?? s;
      swapped.set(orig, next);
      out = out.map((f) => (f === s ? next : f));
    }
  }
  return out;
}

/** Насколько створки шкафа при открывании задевают соседей: корпус соседа (вес 10) и зоны открывания его фасадов (вес 1), мм². */
/** Зоны открывания предмета — чистая функция предмета (объекты не меняются): кэш на время подбора кухни. */
const zonesCache = new WeakMap<FurnitureItem, ReturnType<typeof openingZones>>();
function zonesOf(f: FurnitureItem): ReturnType<typeof openingZones> {
  let z = zonesCache.get(f);
  if (!z) zonesCache.set(f, (z = openingZones(f)));
  return z;
}

export function foldScore(f: FurnitureItem, around: FurnitureItem[]): number {
  const zones = zonesOf(f).filter((z) => z.kind === 'door');
  if (!zones.length) return 0;
  // рамка всех створок: сосед, который даже своими фасадами (дверь не шире шкафа, откидной не выше его) до неё не достаёт, — пропускается
  const all = zones.flatMap((z) => z.polys.flat());
  let s = 0;
  for (const o of around) {
    if (o.id === f.id) continue;
    const reach = Math.max(o.width, o.depth, o.height) + 100;
    const fp0 = footprint(o);
    const xs = fp0.map((q) => q.x);
    const ys = fp0.map((q) => q.y);
    const near = [
      { x: Math.min(...xs) - reach, y: Math.min(...ys) - reach },
      { x: Math.max(...xs) + reach, y: Math.max(...ys) + reach },
    ];
    if (!boxesTouch(all, near)) continue;
    const zo = (z0: number, z1: number) => Math.min(z1, o.elevation + o.height) - Math.max(z0, o.elevation) > 1;
    const fp = footprint(o);
    for (const z of zones) if (zo(z.z0, z.z1)) for (const p of z.polys) s += 10 * overlapArea(p, fp);
    const oz = cabinetOf(o) ? zonesOf(o) : [];
    for (const z of zones) for (const w of oz) if (Math.min(z.z1, w.z1) - Math.max(z.z0, w.z0) > 1) for (const p of z.polys) for (const q of w.polys) s += overlapArea(p, q);
  }
  return s;
}

/**
 * Дверь-книжка (ТЗ «Регрессии» §20.4): обе стороны складывания, выбирается та, где створки меньше задевают соседние шкафы и их
 * фасады (равно — прежняя). Обе неудобны — замечание (поменять размер плеч, добор, соседний модуль — решает пользователь).
 */
export function foldAway(f: FurnitureItem, around: FurnitureItem[], opts: { fixed?: boolean; separate?: boolean } = {}): { item: FurnitureItem; note?: string } {
  const c = cabinetOf(f);
  if (!c?.corner || c.corner.kind !== 'L' || !cornerFolds(c)) return { item: f };
  const cur = c.corner.foldHinge ?? 'A';
  const other = cur === 'A' ? 'B' : 'A';
  const a = foldScore(f, around);
  if (a < 100) return { item: f };
  let best: { item: FurnitureItem; s: number } = { item: f, s: a };
  if (!opts.fixed) {
    const alt: FurnitureItem = { ...f, cabinet: { ...c, corner: { ...c.corner, foldHinge: other } } };
    const b = foldScore(alt, around);
    if (b < a - 100) best = { item: alt, s: b };
  }
  if (best.s < 100) return { item: best.item };
  // обе стороны неудобны: разрешены две отдельные двери — их, если с ними лучше
  if (opts.separate) {
    const sep: FurnitureItem = { ...f, cabinet: { ...c, corner: { ...c.corner, door: 'separate' } } };
    const s = foldScore(sep, around);
    if (s < best.s - 100) return { item: sep, note: `«${f.name}»: дверь-книжка задевала соседние фасады — поставлены две отдельные двери` };
  }
  return { item: best.item, note: `«${f.name}»: дверь-книжка задевает соседние фасады при любой стороне складывания — можно изменить плечи, добавить добор или поменять соседний модуль` };
}

/** Точки воды и канализации внутри контура шкафа — механизм там не поставить (трубы в зоне хода). */
function pipesInside(v: Variant, f: FurnitureItem): boolean {
  const fp = footprint(f);
  return Object.values(v.points ?? {}).some((p) => {
    const sys = pointType(p.type)?.system;
    return (sys === 'cold' || sys === 'hot' || sys === 'drain' || sys === 'gas') && pointInPolygon(pointPos(v, p), fp);
  });
}

/**
 * Нижний угловой по ответам (ТЗ «Регрессии» §19.2, §19.4): дверь Г-образного (книжка / две двери, сторона складывания) и наполнение —
 * из допустимого первое, что подходит: вид корпуса (`mechanismCompat`), размеры и проём (`mechanismGeom`), не под мойкой, без труб внутри.
 * Разрешение «сложных механизмов» само по себе карусель не ставит — только если она подходит. Не подошло — полки и пояснение (notes).
 */
export function configureCorner(
  v: Variant,
  item: FurnitureItem,
  spec: Pick<KitchenBuildSpec, 'corner' | 'cornerFills' | 'cornerMechanism' | 'cornerDoor' | 'cornerFold'>,
  idx: number,
  notes: string[],
): FurnitureItem {
  let c = cabinetOf(item);
  if (!c) return item;
  const door = spec.cornerDoor === 'fold' || spec.cornerDoor === 'separate' ? spec.cornerDoor : undefined;
  if (c.corner?.kind === 'L' && (door || spec.cornerFold)) c = { ...c, corner: { ...c.corner, ...(door ? { door } : {}), ...(spec.cornerFold ? { foldHinge: spec.cornerFold } : {}) } };
  let out: FurnitureItem = c === cabinetOf(item) ? item : { ...item, cabinet: c };
  const fills = spec.cornerFills ?? (spec.cornerMechanism ? (['carousel', 'lemans', 'shelves'] as const) : (['shelves'] as const));
  const mechs = (['carousel', 'lemans', 'magic'] as MechanismKind[]).filter((k) => (fills as readonly string[]).includes(k));
  if (!mechs.length || c.mechanism) return out;
  const at = `Угол ${idx + 1}`;
  if (isSinkCorner(spec.corner)) {
    notes.push(`${at}: механизм не ставится — в угловом шкафу мойка (сифон, трубы); полки`);
    return out;
  }
  if (pipesInside(v, out)) {
    notes.push(`${at}: механизм не ставится — в шкафу трубы (точки воды, канализации, газа); полки`);
    return out;
  }
  const why: string[] = [];
  for (const k of mechs) {
    const bad = mechanismCompat(k, c);
    if (bad) {
      why.push(`${MECH_NAMES[k]}: ${bad.charAt(0).toLowerCase() + bad.slice(1)}`);
      continue;
    }
    const cand = { ...c, mechanism: defaultMechanism(k) };
    const g = mechanismGeom(out, cand);
    if (g?.conflicts.length) {
      why.push(`${MECH_NAMES[k]}: ${g.conflicts[0]}`);
      continue;
    }
    out = { ...out, cabinet: cand };
    return out;
  }
  notes.push(`${at}: разрешённый механизм не подходит к этому угловому (${why.join('; ')}) — ${(fills as readonly string[]).includes('shelves') ? 'полки' : 'полки (других вариантов нет)'}`);
  return out;
}

/** Механизм в угловой шкаф (вопрос мастера «Сложные механизмы — можно»): первый подходящий по устройству корпуса. */
export function withCornerMechanism(item: FurnitureItem): FurnitureItem {
  const c = cabinetOf(item);
  if (!c || c.mechanism) return item;
  const kind = (['carousel', 'lemans'] as MechanismKind[]).find((k) => !mechanismCompat(k, c));
  return kind ? { ...item, cabinet: { ...c, mechanism: defaultMechanism(kind) } } : item;
}

import { sashLabel, swingsIn, windowCells } from '../../model/windowLayout';
import { counterPair, hoodPair } from '../../model/kitchenAppliance';
import { ridesOnTop } from './gadgetChecks';
import { catalogEntry } from '../../model/catalog';
import { cabinetOf } from '../../model/cabinet';
import { cabinetParts } from './cabinetParts';
import { openableSpans, openingZones, type OpeningZone } from './cabinetZones';
import { hostedTogether } from '../../model/niches';
import { cookerIssues } from '../eng/cooker';
import { frameClashes } from '../eng/frameClash';
import { pointsOverOpenings } from '../eng/openingClash';
import { openingName } from '../../model/items';
import { pointName } from '../../model/socketBlock';
import { radiatorIssue } from '../eng/radiatorPlace';
import { pointType } from '../../model/engCatalog';
import { pointPos } from '../../model/eng';
import { lightLinkIssues } from '../../model/lightSwitch';
import { pointInPolygon } from '../polygon';
import type { FurnitureItem, Id, Point, Variant } from '../../model/types';
import { boxObstacles, boxOnFloor } from '../walls/boxes';
import { axes, convexOverlap, edgeDistances, footprint, frontZone, toLocal, toWorld } from './furniture';
import { furniturePieces } from './furnitureShape';
import { ctxOf, isPassive, paramGeom } from '../families';
import { BED_SIDE, TABLE_CHAIR, isBed, isChair, isDiningTable, pairNote, pairRule, isToilet, TOILET_AXIS, TOILET_FRONT, aisleRule, isWalkIn } from './pairClearance';
import type { WallGeometry } from '../walls/joints';
import { doorDrawing } from '../walls/doors';
import { allOpenings, wallPoint } from '../walls/openings';
import { isSolidWall } from '../../model/wallKind';
import { allTrimPieces } from '../walls/openingTrim';
import { overlap } from '../kitchen/countertopBuild';
import type { Diagnostic } from '../walls/diagnostics';

export type WarningKind = 'zone' | 'passage' | 'door' | 'overlap' | 'window' | 'doorway' | 'eng' | 'geometry' | 'finish' | 'cabinet';

export interface PlanWarning {
  key: string;
  kind: WarningKind;
  message: string;
  furnitureIds: Id[];
  /**
   * critical — действительно перекрытый проход, пересечение, дверь не открывается (подсвечивается на плане);
   * note — замечание: касание, удар ручкой, узковато (только в списке ⚠, на плане — при выборе пункта).
   */
  level: 'critical' | 'note';
  openingId?: Id;
  /** Что подсветить на плане: только проблемная дверца / зона и участок прохода. */
  polygon?: Point[];
  line?: [Point, Point];
  /** Мягкое замечание о проходе (жёлтое) — только для note. */
  soft?: boolean;
  /** Диагностика геометрии стен (kind 'geometry'): место и исправление. */
  diag?: Diagnostic;
  /** Кнопка «Исправить» в списке (кроме геометрии стен). */
  fix?: WarningFix;
  /** Отделка: метки комнат по обе стороны проёма (переход к полу). */
  rooms?: Point[];
  /** Несколько равноправных решений (зазор: добор / шкаф / оставить) — кнопками без «Исправить». */
  fixes?: WarningFix[];
}

/** Исправление из списка ⚠: столешница по модулям ряда; ряд — под одну высоту по активному профилю. */
export interface WarningFix {
  kind: 'countertop' | 'alignHeight' | 'hoodToHob' | 'fillGap' | 'growCabinet' | 'leaveGap' | 'deleteCountertop' | 'radiator' | 'cooker' | 'offOpening';
  ids: Id[];
  label: string;
  /** Зазор (§31): сторона шкафа и ширина. */
  side?: 'left' | 'right';
  width?: number;
}

/** На сколько градусов должна открываться дверь, за которой внутренние ящики (полотно и петля не мешают ящику). */
export const INNER_DRAWER_DOOR = 110;

/** Сколько места сбоку нужно двери, чтобы открыться с 90° до INNER_DRAWER_DOOR (вынос свободного края за петлю). */
/** Допуск «заходит в стену», мм — как HEAL_EPS: стена, нарисованная с перекосом в несколько мм, не считается врезкой. */
const WALL_TOL = 5;
const sideNeed = (z: OpeningZone) => {
  const [h, p] = z.polys[0];
  return Math.round((Math.hypot(p.x - h.x, p.y - h.y) * Math.sin(((INNER_DRAWER_DOOR - 90) * Math.PI) / 180)) / 10) * 10 + 20;
};

/** Предмет стоит на полу (а не висит, как верхние шкафы). */
const onFloor = (f: FurnitureItem) => f.elevation < 300;

const verticalOverlap = (a: FurnitureItem, b: FurnitureItem) => Math.min(a.elevation + a.height, b.elevation + b.height) - Math.max(a.elevation, b.elevation) > 1;

/**
 * Проверки расстановки:
 * — дверцы/ящики (зона открывания) упираются в стену или предмет;
 * — проход перед предметом уже минимума;
 * — дверь при открывании задевает предмет;
 * — предметы пересекаются между собой или со стенами.
 */
/** Правило прохода: удобно / минимум, мм; head — граница «над головой» (рост самого высокого + запас). */
export interface PassageRule {
  comfort: number;
  min: number;
  head?: number;
  /** Рост самого высокого жильца, мм (для текста). */
  tallest?: number;
  /** Высоты прокладки трасс (уклон канализации); нет — уклон не проверяется. */
  route?: { defaultHeight: number; routeCeilingGap: number; routeFloorLevel: number };
}

/** Рост по умолчанию, если жильцы не заданы, мм (ТЗ v2 §14: пресет 175 см). */
export const DEFAULT_HEIGHT = 1750;

/** Замечание о проходе шириной d: null — проход удобный. */
function passageNote(d: number, rule: PassageRule): { level: 'critical' | 'note'; soft?: boolean; text: string } | null {
  if (d < 50 || d >= rule.comfort - 0.5) return null; // вплотную (< 50) — приставленный предмет, а не проход
  if (d < rule.min - 0.5) return { level: 'critical', text: `тесный проход ${Math.round(d)} мм (меньше ${Math.round(rule.min / 10)} см)` };
  return { level: 'note', soft: true, text: `узковато: проход ${Math.round(d)} мм (удобно от ${Math.round(rule.comfort / 10)} см)` };
}

/** Часть выпуклого многоугольника в полосе x0 ≤ x ≤ x1 (локальные оси предмета): диапазон по y или null. */
function slabRange(poly: Point[], x0: number, x1: number): [number, number] | null {
  const clip = (pts: Point[], keep: (p: Point) => number): Point[] => {
    const out: Point[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const ka = keep(a);
      const kb = keep(b);
      if (ka >= 0) out.push(a);
      if (ka * kb < 0) {
        const t = ka / (ka - kb);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    return out;
  };
  const pts = clip(
    clip(poly, (p) => p.x - x0),
    (p) => x1 - p.x,
  );
  if (pts.length < 2) return null;
  const ys = pts.map((p) => p.y);
  return [Math.min(...ys), Math.max(...ys)];
}

/**
 * Проход перед фасадом [x0, x1] предмета f (локальные оси): где он начинается (за фасадом и вплотную
 * стоящими перед ним предметами, например нижним модулем под верхним) и где кончается (первое препятствие).
 */
function passageFront(f: FurnitureItem, x0: number, x1: number, obstacles: Point[][]): { s: number; e: number } {
  // край полосы, задетый сбоку (угол выступающего холодильника, полотно у петли) — проход не перекрывает: человек стоит перед фасадом
  const m = Math.min(100, (x1 - x0) / 4);
  const ranges = obstacles
    .map((o) =>
      slabRange(
        o.map((p) => toLocal(f, p)),
        x0 + m,
        x1 - m,
      ),
    )
    .filter((r): r is [number, number] => !!r);
  let s = f.depth / 2;
  for (let moved = true; moved;) {
    moved = false;
    for (const [y0, y1] of ranges) {
      if (y0 <= s + 50 && y1 > s + 0.5) {
        s = y1;
        moved = true;
      }
    }
  }
  const e = Math.min(Infinity, ...ranges.filter(([y0]) => y0 > s).map(([y0]) => y0));
  return { s, e };
}

export function checkPlan(v: Variant, g: WallGeometry, rule: PassageRule): PlanWarning[] {
  const out: PlanWarning[] = [];
  const items = Object.values(v.furniture);
  /** Мешающие (ковёр и шторы — нет). */
  const solid = items.filter((o) => !isPassive(o));
  const walls = [...[...g.walls.values()].filter((w) => isSolidWall(w.wall)).map((w) => w.polygon), ...boxObstacles(Object.values(v.boxes ?? {}).filter(boxOnFloor))];
  const fp = new Map(items.map((f) => [f.id, footprint(f)]));

  // препятствия с высотой и названием: стены, короба, мебель (у корпусной — плюс выступающие ручки)
  type Obstacle = { poly: Point[]; z0: number; z1: number; name: string; id?: Id; handle?: boolean };
  const obstacles: Obstacle[] = [
    ...[...g.walls.values()].filter((w) => isSolidWall(w.wall)).map((w) => ({ poly: w.polygon, z0: 0, z1: 1e4, name: 'стена' })),
    ...Object.values(v.boxes ?? {}).flatMap((b) => boxObstacles([b]).map((poly) => ({ poly, z0: b.elevation ?? 0, z1: b.height === null ? 1e4 : (b.elevation ?? 0) + b.height, name: 'короб' }))),
    ...allTrimPieces(v).map((t) => ({ poly: t.poly, z0: t.z0, z1: t.z1, name: t.name })),
    ...solid.flatMap((o) => furniturePieces(o).map((poly) => ({ poly, z0: o.elevation, z1: o.elevation + o.height, name: o.name, id: o.id }))),
    ...items.flatMap((o) => {
      const c = cabinetOf(o);
      if (!c) return [];
      return cabinetParts(o, c)
        .filter((p) => p.role === 'handle')
        .map((p) => ({ poly: p.poly.map((q) => toWorld(o, q)), z0: o.elevation + p.z0, z1: o.elevation + p.z1, name: `ручка «${o.name}»`, id: o.id, handle: true }));
    }),
  ];
  const zOverlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > 1;

  for (const f of items) {
    if (f.host) continue; // встроенная техника — проверяется вместе со своим шкафом
    const cab = cabinetOf(f);
    if (cab) {
      // корпусная мебель: только реальные зоны открывания фасадов (дверь с ручкой, ящик, откидной)
      let half: Map<string, OpeningZone> | null = null;
      let wide: Map<string, OpeningZone> | null = null;
      for (const z of openingZones(f, cab)) {
        const blocks = (o: Obstacle, zz: OpeningZone) =>
          o.id !== f.id &&
          !(o.id && v.furniture[o.id]?.host?.cabinetId === f.id) &&
          !(o.id && v.furniture[o.id] && counterPair(v.furniture[o.id], f)) &&
          zOverlap(zz.z0, zz.z1, o.z0, o.z1) &&
          zz.polys.some((zp) => convexOverlap(zp, o.poly, 1));
        const hit = obstacles.filter((o) => blocks(o, z));
        if (!hit.length) {
          // дверь перед внутренними ящиками: чтобы ящик прошёл мимо полотна и петли, дверь открывают больше 90° (≈110°)
          const sec = z.kind === 'door' ? cab.sections.find((s) => z.key.startsWith(`sec:${s.id}:`) && s.drawersInside && s.front !== 'drawers' && s.drawers.length) : undefined;
          if (sec) {
            wide ??= new Map(openingZones(f, cab, { doorAngle: INNER_DRAWER_DOOR }).map((h) => [h.key, h]));
            const wz = wide.get(z.key);
            const hit2 = wz ? obstacles.filter((o) => blocks(o, wz)) : [];
            if (hit2.length)
              out.push({
                key: `inner-${f.id}-${z.key}`,
                kind: 'zone',
                message: `${f.name}: ${z.name.toLowerCase()} открывается только на 90° — внутренние ящики за ней упрутся в полотно (нужно около ${INNER_DRAWER_DOOR}°), мешает ${[...new Set(hit2.map((o) => o.name))].join(', ')}. Что можно: проставки под направляющие ящиков со стороны петель (ящики станут уже ~на 20 мм), отступ около ${sideNeed(wz!)} мм от препятствия или наружные ящики вместо двери`,
                furnitureIds: [f.id, ...hit2.flatMap((o) => (o.id && o.id !== f.id ? [o.id] : []))],
                level: 'note',
                polygon: wz!.polys[0],
              });
          }
          continue;
        }
        // критично — фасад не открывается «почти совсем»: дверь упирается раньше 45°, ящик / откидной — раньше половины хода
        half ??= new Map(openingZones(f, cab, { doorAngle: 45, reach: 0.5 }).map((h) => [h.key, h]));
        const hz = half.get(z.key);
        const severe = !!hz && hit.some((o) => convexOverlap(hz.polys[0], o.poly, 1));
        const names = [...new Set(hit.map((o) => o.name))].join(', ');
        const what = severe
          ? z.kind === 'door'
            ? 'почти не открывается (меньше 45°)'
            : z.kind === 'drawer'
              ? 'выдвигается меньше чем наполовину'
              : 'почти не откидывается'
          : z.kind === 'door'
            ? 'не открывается полностью'
            : z.kind === 'drawer'
              ? 'не выдвигается полностью'
              : 'не откидывается';
        out.push({
          key: `zone-${f.id}-${z.key}`,
          kind: 'zone',
          message: `${f.name}: ${z.name.toLowerCase()} ${what} — мешает ${names}`,
          furnitureIds: [f.id, ...hit.flatMap((o) => (o.id && o.id !== f.id ? [o.id] : []))],
          level: severe ? 'critical' : 'note',
          polygon: z.polys[0],
        });
      }
      // открытый фасад в проходе: свободная ширина при открытой дверце / выдвинутом ящике
      const head = rule.head ?? DEFAULT_HEIGHT + 10;
      // ручки соседей проход не загораживают (торчат на 2–3 см, у пенала рядом — в край полосы)
      const floorObst = obstacles.filter((o) => o.id !== f.id && !(o.id && v.furniture[o.id]?.host?.cabinetId === f.id) && o.z0 < 300 && !o.handle).map((o) => o.poly);
      const zones = openingZones(f, cab).filter((z) => z.z0 < head + 300);
      let worst: { left: number; z: (typeof zones)[number]; at: number; reach: number; e: number } | null = null;
      for (const z of zones) {
        const local = z.polys.flatMap((p) => p.map((q) => toLocal(f, q)));
        const x0 = Math.min(...local.map((q) => q.x));
        const x1 = Math.max(...local.map((q) => q.x));
        // проход — перед самим шкафом: полотно у петли выходит за боковину на несколько см, но не загораживает соседний ряд
        const bx0 = Math.max(x0, -f.width / 2);
        const bx1 = Math.min(x1, f.width / 2);
        const { s, e } = passageFront(f, bx0, bx1, floorObst);
        // вылет фасада — только в той же полосе (сложенная дверь-книжка углового стоит у торца, сбоку от прохода)
        const bm = Math.min(100, (bx1 - bx0) / 4);
        const reach = Math.max(
          -Infinity,
          ...z.polys.map(
            (p) =>
              slabRange(
                p.map((q) => toLocal(f, q)),
                bx0 + bm,
                bx1 - bm,
              )?.[1] ?? -Infinity,
          ),
        );
        // нет прохода или фасад до него не достаёт; выступ меньше 5 см (сложенная книжка у края) проход не перекрывает
        if (!Number.isFinite(e) || e - s < 50 || reach <= s + 50) continue;
        const left = e - reach;
        if (left >= rule.min - 0.5) continue;
        if (!worst || left < worst.left) worst = { left, z, at: (x0 + x1) / 2, reach, e };
      }
      if (worst) {
        const { z, left } = worst;
        const tallest = Math.round((rule.tallest ?? DEFAULT_HEIGHT) / 10);
        const low = z.z0 < head;
        // дверь углового (книжка, две двери): открывается на минуту — постоянный проход тот же, сужение временное (§20.3);
        // критично, только если встать перед шкафом негде (меньше 300 мм)
        const temporary = low && !!cab.corner && z.kind === 'door' && left >= 300;
        const what = z.kind === 'drawer' ? 'выдвинутый ящик' : z.kind === 'flap' ? 'откинутый фасад' : 'открытая дверца';
        out.push({
          key: `open-${f.id}`,
          kind: 'passage',
          message: temporary
            ? `${f.name}: при открывании створки проход временно сужается до ${Math.round(left)} мм (постоянный проход не меняется)`
            : low
              ? `${f.name}: ${what} перекрывает проход — остаётся ${Math.max(0, Math.round(left))} мм (нужно ${Math.round(rule.min)})`
              : `${f.name}: ${what} над проходом на высоте ${Math.round(z.z0)} мм — можно задеть головой (рост до ${tallest} см)`,
          furnitureIds: [f.id],
          level: low && !temporary ? 'critical' : 'note',
          ...(temporary ? { soft: true } : {}),
          polygon: z.polys[0],
          line: [toWorld(f, { x: worst.at, y: worst.reach }), toWorld(f, { x: worst.at, y: worst.e })],
        });
      }
      // проход — только перед открывающимися фасадами (глухая часть слепого угла не в счёт)
      if (onFloor(f) && (catalogEntry(f.type)?.passage ?? true)) {
        const floorObs = obstacles.filter((o) => o.id !== f.id && o.z0 < 300);
        let worst: { d: number; from: Point; to: Point; note: NonNullable<ReturnType<typeof passageNote>> } | null = null;
        for (const [x0, x1] of openableSpans(f, cab)) {
          const cx = toWorld(f, { x: (x0 + x1) / 2, y: 0 });
          const hit = nearestHit({ x: cx.x, y: cx.y, rotation: f.rotation, width: x1 - x0, depth: f.depth }, floorObs, 'front');
          if (!hit) continue;
          const pr = pairRule(f, hit.id ? v.furniture[hit.id] : undefined);
          const note = pr ? pairNote(hit.distance, pr) : passageNote(hit.distance, rule);
          if (note && (!worst || hit.distance < worst.d)) worst = { d: hit.distance, from: hit.from, to: hit.to, note };
        }
        if (worst) {
          const note = worst.note;
          out.push({
            key: `pass-${f.id}`,
            kind: 'passage',
            message: `${f.name}: ${note.text}`,
            furnitureIds: [f.id],
            line: [worst.from, worst.to],
            level: note.level,
            ...(note.soft ? { soft: true } : {}),
          });
        }
      }
      // гардеробная система (открытая, без фасадов) — проход до стороны напротив
      if (onFloor(f) && isWalkIn(f))
        walkInAisle(
          v,
          f,
          obstacles.filter((o) => o.id !== f.id && o.z0 < 300),
          out,
        );
      continue;
    }
    // параметрическая мебель: зоны трансформации (раскладной диван, ящики кровати, откидной стол, дверь душевой) — отдельно от
    // текущего положения (оно проверяется пересечениями и проходом); по высоте — настенное выше зоны не мешает
    const pctx = ctxOf(f);
    const pg = pctx ? paramGeom(f) : null;
    if (pctx && pg) {
      for (const z of pg.motion) {
        if (z.active) continue;
        const polys = z.polys.map((p) => p.map((q) => toWorld(f, q)));
        const z0 = f.elevation + z.z0;
        const z1 = f.elevation + z.z1;
        const hit = obstacles.filter(
          (o) =>
            o.id !== f.id &&
            !(o.id && f.groupId && v.furniture[o.id]?.groupId === f.groupId && z.kind !== 'unfold') &&
            zOverlap(z0, z1, o.z0, o.z1) &&
            polys.some((zp) => convexOverlap(zp, o.poly, 1)),
        );
        if (hit.length) {
          const half = (z.half ?? []).map((p) => p.map((q) => toWorld(f, q)));
          const severe = half.length > 0 && hit.some((o) => half.some((hp) => convexOverlap(hp, o.poly, 1)));
          const names = [...new Set(hit.map((o) => o.name))].join(', ');
          const what =
            z.kind === 'drawer'
              ? severe
                ? 'выдвигается меньше чем наполовину'
                : 'не выдвигается полностью'
              : z.kind === 'unfold'
                ? severe
                  ? 'почти не раскладывается'
                  : 'в разложенном виде упирается'
                : z.kind === 'lift'
                  ? 'не хватает места для подхода'
                  : z.kind === 'door'
                    ? severe
                      ? 'почти не открывается'
                      : 'не открывается полностью'
                    : severe
                      ? 'почти не откидывается'
                      : 'не раскрывается полностью';
          out.push({
            key: `motion-${f.id}-${z.key}`,
            kind: 'zone',
            message: `${f.name}: ${z.name.toLowerCase()} — ${what}, мешает ${names}`,
            furnitureIds: [f.id, ...hit.flatMap((o) => (o.id && o.id !== f.id ? [o.id] : []))],
            level: severe ? 'critical' : 'note',
            polygon: polys[0],
          });
        } else if (z.kind === 'unfold' && f.elevation + z.z0 < 300) {
          // разложенный (выдвинутый) — сколько остаётся прохода перед ним
          const loc = z.polys.flat();
          const x0 = Math.min(...loc.map((q) => q.x));
          const x1 = Math.max(...loc.map((q) => q.x));
          const y0 = Math.min(...loc.map((q) => q.y));
          const y1 = Math.max(...loc.map((q) => q.y));
          const c = toWorld(f, { x: (x0 + x1) / 2, y: (y0 + y1) / 2 });
          const frame = { x: c.x, y: c.y, rotation: f.rotation, width: x1 - x0, depth: y1 - y0 };
          // сторона, куда раскладывается: зона перед фасадом — «вперёд», сбоку — боковой луч
          const dir = y0 >= f.depth / 2 - 1 ? 'front' : x0 >= f.width / 2 - 1 ? 'right' : x1 <= -f.width / 2 + 1 ? 'left' : 'front';
          const floor = obstacles.filter((o) => o.id !== f.id && o.z0 < 300).map((o) => o.poly);
          const [hitD] = edgeDistances(frame, floor, [dir]);
          const note = hitD ? passageNote(hitD.distance, rule) : null;
          if (hitD && note)
            out.push({
              key: `motion-pass-${f.id}-${z.key}`,
              kind: 'passage',
              message: `${f.name}: в разложенном виде ${note.text}`,
              furnitureIds: [f.id],
              line: [hitD.from, hitD.to],
              level: 'note',
              ...(note.soft ? { soft: true } : {}),
            });
        }
      }
      for (const n of pctx.fam.notes?.(pctx) ?? []) out.push({ key: `param-${f.id}-${n.key}`, kind: 'cabinet', message: `${f.name}: ${n.text}`, furnitureIds: [f.id], level: n.level });
      // ниша в стене: стена за спинкой должна быть толще ниши (+ 20 мм), насквозь стена не режется
      if (pctx.b('niche') && pctx.n('recess') > 0) {
        const { uy } = axes(f);
        const behind = { x: f.x - uy.x * (f.depth / 2 + 5), y: f.y - uy.y * (f.depth / 2 + 5) };
        const wall = [...g.walls.values()].find((w) => isSolidWall(w.wall) && pointInPolygon(behind, w.polygon));
        const need = pctx.n('recess') + 20;
        if (!wall) out.push({ key: `niche-${f.id}`, kind: 'cabinet', message: `${f.name}: за спинкой нет стены — ниша в стене невозможна`, furnitureIds: [f.id], level: 'note' });
        else if (wall.wall.thickness < need)
          out.push({
            key: `niche-${f.id}`,
            kind: 'cabinet',
            message: `${f.name}: стена ${Math.round(wall.wall.thickness)} мм — для ниши ${Math.round(pctx.n('recess'))} мм нужно не меньше ${Math.round(need)} мм`,
            furnitureIds: [f.id],
            level: 'note',
          });
      }
    }
    if (!onFloor(f)) continue;
    const entry = catalogEntry(f.type);
    const checkPassage = entry?.passage ?? true;
    if (f.clearance <= 0 && !checkPassage) continue;
    const obstaclesF = [...walls, ...solid.filter((o) => o.id !== f.id && onFloor(o)).map((o) => fp.get(o.id)!)];
    const floorObs: { poly: Point[]; id?: Id }[] = [...walls.map((poly) => ({ poly })), ...solid.filter((o) => o.id !== f.id && onFloor(o)).map((o) => ({ poly: fp.get(o.id)!, id: o.id }))];
    const frontHit = nearestHit(f, floorObs, 'front');
    const front = frontHit ?? edgeDistances(f, obstaclesF, ['front'])[0];
    const d = front?.distance ?? Infinity;
    const frontRule = frontHit ? pairRule(f, frontHit.id ? v.furniture[frontHit.id] : undefined) : null;
    pairSides(v, f, floorObs, out);
    toiletSides(f, floorObs, out);
    if (f.clearance > 0 && d < f.clearance - 0.5) {
      out.push({
        key: `zone-${f.id}`,
        kind: 'zone',
        message: `${f.name}: дверцы/ящики упираются — до препятствия ${Math.round(d)} мм, нужно ${Math.round(f.clearance)}${d < f.clearance / 2 ? ' (почти не открывается)' : ''}`,
        furnitureIds: [f.id],
        // меньше половины нужного места — открыть почти нельзя (критично)
        level: d < f.clearance / 2 ? 'critical' : 'note',
        polygon: frontZone(f, f.clearance),
      });
    } else if ((checkPassage || frontRule) && front && (frontRule ? pairNote(d, frontRule) : passageNote(d, rule))) {
      const note = (frontRule ? pairNote(d, frontRule) : passageNote(d, rule))!;
      out.push({
        key: `pass-${f.id}`,
        kind: 'passage',
        message: `${f.name}: ${note.text}`,
        furnitureIds: [f.id],
        line: [front.from, front.to],
        level: note.level,
        ...(note.soft ? { soft: true } : {}),
      });
    }
  }

  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    const pa = fp.get(a.id)!;
    const ka = furniturePieces(a);
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j];
      if (isPassive(a) || isPassive(b) || !verticalOverlap(a, b) || hostedTogether(a, b) || counterPair(a, b) || hoodPair(a, b) || ridesOnTop(a) || ridesOnTop(b)) continue; // техника в нише шкафа, варочная/мойка в столешнице — не пересечение
      const kb = furniturePieces(b);
      if (ka.some((x) => kb.some((y) => convexOverlap(x, y, 1)))) {
        out.push({
          key: `ov-${a.id}-${b.id}`,
          kind: 'overlap',
          message: `${a.name} и ${b.name} пересекаются`,
          furnitureIds: [a.id, b.id],
          level: 'critical',
          polygon: pa,
        });
      }
    }
    // допуск — погрешность рисования
    if (walls.some((w) => ka.some((x) => convexOverlap(x, w, WALL_TOL)))) {
      out.push({ key: `ovw-${a.id}`, kind: 'overlap', message: `${a.name} заходит в стену`, furnitureIds: [a.id], level: 'critical', polygon: pa });
    }
  }

  // наличник и подоконник — по реальным объёмам: в плане и по высоте (шкаф ниже подоконника под ним — можно)
  const trim = allTrimPieces(v);
  if (trim.length)
    for (const f of solid) {
      if (f.host) continue;
      const pieces = furniturePieces(f);
      const seen = new Set<string>();
      for (const t of trim) {
        if (Math.min(t.z1, f.elevation + f.height) - Math.max(t.z0, f.elevation) <= 1) continue;
        if (!pieces.some((pc) => convexOverlap(pc, t.poly, 1))) continue;
        const key = `trim-${f.id}-${t.openingId}-${t.kind}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const message =
          t.kind === 'sill'
            ? `${f.name} упирается в подоконник: верх ${Math.round(f.elevation + f.height)} мм, низ подоконника ${Math.round(t.z0)} мм — ниже на ${Math.round(f.elevation + f.height - t.z0)} мм или дальше от стены`
            : `${f.name}: мешает ${t.name} — сдвиньте предмет к краю наличника (он прилипает сам)`;
        out.push({ key, kind: 'window', message, furnitureIds: [f.id], level: 'note', openingId: t.openingId, polygon: t.poly });
      }
    }

  // столешница упирается в подоконник (ряд под окном, подоконник ниже верха столешницы)
  for (const ct of Object.values(v.countertops ?? {}))
    for (const t of trim) {
      if (t.kind !== 'sill') continue;
      const top = ct.elevation + ct.thickness;
      if (Math.min(t.z1, top) - Math.max(t.z0, ct.elevation) <= 1) continue;
      if (overlap(ct.points, t.poly) < 50) continue;
      out.push({
        key: `sill-ct-${ct.id}-${t.openingId}`,
        kind: 'window',
        message: `${ct.name} упирается в подоконник: верх столешницы ${Math.round(top)} мм, подоконник ${Math.round(t.z0)}–${Math.round(t.z1)} мм. Обычно делают одно из трёх: столешница вместо подоконника (в свойствах окна «Выступ подоконника» 0, откос — до столешницы); поднять подоконник выше столешницы; не вести ряд под окном`,
        furnitureIds: [],
        level: 'critical',
        openingId: t.openingId,
        polygon: t.poly,
      });
    }

  for (const og of allOpenings(v, g)) {
    // полосы перед проёмом с обеих сторон стены
    const strip = (s0: number, s1: number, depth: number) =>
      [
        [og.oMax, og.oMax + depth],
        [og.oMin, og.oMin - depth],
      ].map(([t0, t1]) => [wallPoint(og, s0, t0), wallPoint(og, s1, t0), wallPoint(og, s1, t1), wallPoint(og, s0, t1)]);
    for (const part of og.parts) {
      if (part.kind === 'hole') continue; // отверстие и ниша — не проход и не окно
      const inner = [part.s0 + 1, part.s1 - 1] as const;
      if (part.kind === 'window') {
        // мешает только открывающейся створке (21.12.2026): поворотной — на её ширину внутрь комнаты, откидной — 150;
        // у глухой и раздвижной можно вплотную; низкое (ниже створки) — можно
        const sg = og.inside === 'max' ? 1 : -1;
        const face = og.inside === 'max' ? og.oMax : og.oMin;
        for (const cell of windowCells(og.opening)) {
          const t = cell.sash.type;
          if (t === 'door' || (!swingsIn(t) && t !== 'tilt')) continue;
          const a = Math.max(og.s0 + cell.x0, inner[0]);
          const b = Math.min(og.s0 + cell.x1, inner[1]);
          if (b - a < 1) continue;
          const depth = t === 'tilt' ? 150 : Math.min(cell.x1 - cell.x0, 900);
          const zone = [wallPoint(og, a, face), wallPoint(og, b, face), wallPoint(og, b, face + sg * depth), wallPoint(og, a, face + sg * depth)];
          const hit = solid.filter((f) => f.elevation + f.height > cell.z0 + 1 && f.elevation < cell.z1 - 1 && convexOverlap(zone, fp.get(f.id)!, 1));
          if (!hit.length) continue;
          out.push({
            key: `win-${og.opening.id}-${cell.row}-${cell.index}`,
            kind: 'window',
            message: `Створка окна не откроется (${sashLabel(t)}, ${Math.round(cell.x1 - cell.x0)} мм): ${hit.map((f) => f.name).join(', ')}`,
            furnitureIds: hit.map((f) => f.id),
            level: 'note',
            openingId: og.opening.id,
            polygon: zone,
          });
        }
        continue;
      }
      // дверной проём и проём без двери нельзя загораживать
      const zones = strip(inner[0], inner[1], 300);
      const block = solid.filter((f) => onFloor(f) && zones.some((z) => convexOverlap(z, fp.get(f.id)!, 1)));
      if (block.length) {
        out.push({
          key: `way-${og.opening.id}-${part.s0}`,
          kind: 'doorway',
          message: `Проём загорожен: ${block.map((f) => f.name).join(', ')}`,
          furnitureIds: block.map((f) => f.id),
          level: 'critical',
          openingId: og.opening.id,
          polygon: zones.find((z) => block.some((f) => convexOverlap(z, fp.get(f.id)!, 1))),
        });
      }
    }
    for (const part of og.parts) {
      if (part.kind !== 'door') continue;
      const zones = doorDrawing(og, part).zones;
      const hit = solid.filter((f) => onFloor(f) && zones.some((z) => convexOverlap(z, fp.get(f.id)!, 1)));
      if (hit.length) {
        const what = og.opening.kind === 'window' ? 'Балконная дверь' : 'Дверь';
        out.push({
          key: `door-${og.opening.id}-${part.s0}`,
          kind: 'door',
          message: `${what} упирается: ${hit.map((f) => f.name).join(', ')}`,
          furnitureIds: hit.map((f) => f.id),
          level: 'critical',
          openingId: og.opening.id,
          polygon: zones.find((z) => hit.some((f) => convexOverlap(z, fp.get(f.id)!, 1))),
        });
      }
    }
  }
  // свет: проходной без пары, светильник без выключателя (когда связи уже задают)
  for (const w of lightLinkIssues(v)) {
    const a = v.points[w.ids[0]];
    const b = w.ids[1] ? v.points[w.ids[1]] : undefined;
    const pa = a ? pointPos(v, a) : null;
    const pb = b ? pointPos(v, b) : pa;
    out.push({
      key: w.key,
      kind: 'eng',
      message: w.message,
      furnitureIds: [],
      level: 'note',
      line:
        pa && pb
          ? [
              { x: pa.x, y: pa.y },
              { x: pb.x, y: pb.y },
            ]
          : undefined,
    });
  }
  // инженерия: перегруз группы, розетка за высоким шкафом
  for (const id of v.groupOrder ?? []) {
    const gr = v.groups?.[id];
    if (!gr) continue;
    const pts = Object.values(v.points ?? {}).filter((p) => p.groupId === id);
    const power = pts.reduce((s2, p) => s2 + (p.power ?? 0), 0);
    if (power / 230 > gr.breaker) {
      out.push({
        key: `grp-${id}`,
        kind: 'eng',
        message: `Группа «${gr.name}»: ${Math.round(power)} Вт ≈ ${Math.round(power / 23) / 10} А — больше автомата ${gr.breaker} А`,
        furnitureIds: [],
        level: 'critical',
      });
    }
  }
  for (const { f, p } of cookerIssues(v)) {
    const at = pointPos(v, p);
    out.push({
      key: `cook-${p.id}`,
      kind: 'eng',
      message: `${pointName(p)} прямо за «${f.name}»: ${pointType(p.type)?.system === 'gas' ? 'кран' : 'вилку'} не достать, и плита не встанет вплотную к стене`,
      furnitureIds: [f.id],
      level: 'note',
      line: [at, at],
      fix: { kind: 'cooker', ids: [f.id, p.id], label: 'перенести вбок от плиты' },
    });
  }
  for (const { id, opening } of pointsOverOpenings(v)) {
    const pp = pointPos(v, v.points[id]);
    out.push({
      key: `over-${id}`,
      kind: 'eng',
      message: `${pointName(v.points[id])} — поверх проёма (${openingName(opening).toLowerCase()}): закрепить не на чем`,
      furnitureIds: [],
      level: 'note',
      line: [pp, pp],
      fix: { kind: 'offOpening', ids: [id], label: 'отодвинуть на стену' },
    });
  }
  for (const { a, b, at } of frameClashes(v))
    out.push({
      key: `frames-${a.id}-${b.id}`,
      kind: 'eng',
      message: `Рамки накладываются: ${pointName(a)} и ${pointName(b)} — раздвиньте по высоте или вдоль стены`,
      furnitureIds: [],
      level: 'note',
      line: [at, at],
    });
  for (const p of Object.values(v.points ?? {})) {
    if (!p.host || p.height > 1900) continue;
    const pp = pointPos(v, p);
    const rad = radiatorIssue(v, p);
    if (rad)
      out.push({ key: `rad-${p.id}`, kind: 'eng', message: rad.message, furnitureIds: [], level: rad.level, line: [pp, pp], fix: { kind: 'radiator', ids: [p.id], label: 'поставить на место' } });
    const behind = items.find(
      (f) => f.elevation <= p.height && f.elevation + f.height >= p.height + 100 && f.height > 1200 && pointInPolygon(pp, footprint({ ...f, width: f.width + 60, depth: f.depth + 60 })),
    );
    // вывод за своим прибором (и в пенале, где он встроен) — так и задумано
    const own = p.serves && behind && (behind.id === p.serves.itemId || v.furniture[p.serves.itemId]?.host?.cabinetId === behind.id);
    if (behind && !own)
      out.push({
        key: `hid-${p.id}`,
        kind: 'eng',
        message: `${pointType(p.type)?.name ?? 'Точка'} на высоте ${Math.round(p.height)} закрыта: ${behind.name}`,
        furnitureIds: [behind.id],
        level: 'note',
      });
  }
  return out;
}

/** Где поставить локальный треугольник предупреждения на плане (ТЗ v2 §14): центр проблемной области или участка; нет места — null. */
export function warningAnchor(w: Pick<PlanWarning, 'polygon' | 'line'>): Point | null {
  const pts = w.polygon?.length ? w.polygon : w.line ? [w.line[0], w.line[1]] : null;
  if (!pts?.length) return null;
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p.x;
    y += p.y;
  }
  return { x: x / pts.length, y: y / pts.length };
}

/** Значки ⚠ ближе этого (px экрана) сливаются в один с числом. */
export const MARK_MERGE_PX = 26;

/** Значок ⚠ на плане: одно место, в нём одно или несколько предупреждений (критичные — первыми). */
export interface WarningMark {
  at: Point;
  level: 'critical' | 'note';
  keys: string[];
}

/**
 * Какие значки ⚠ рисовать (12.12.2026: «слишком много предупредительных знаков»): критичные — всегда; замечания — только
 * у выбранного предмета / проёма и выбранный в списке пункт. Значки ближе merge (мм плана) сливаются в один с числом.
 */
export function warningMarks(ws: PlanWarning[], opts: { focus?: string | null; selected?: Id[]; merge: number }): WarningMark[] {
  const sel = new Set(opts.selected ?? []);
  const shown = ws.filter((w) => w.level === 'critical' || w.key === opts.focus || w.furnitureIds.some((id) => sel.has(id)) || (w.openingId != null && sel.has(w.openingId)));
  const ordered = [...shown].sort((x, y) => (x.level === y.level ? 0 : x.level === 'critical' ? -1 : 1));
  const marks: WarningMark[] = [];
  for (const w of ordered) {
    const a = warningAnchor(w);
    if (!a) continue;
    const near = w.key === opts.focus ? undefined : marks.find((m) => !m.keys.includes(opts.focus ?? '') && Math.hypot(m.at.x - a.x, m.at.y - a.y) < opts.merge);
    if (near) near.keys.push(w.key);
    else marks.push({ at: a, level: w.level, keys: [w.key] });
  }
  return marks;
}

/** Значок под курсором среди warningMarks (радиус r в мм плана). */
export function hitMark(marks: WarningMark[], at: Point, r: number): WarningMark | null {
  let best: WarningMark | null = null;
  let bd = Infinity;
  for (const m of marks) {
    const d = Math.hypot(m.at.x - at.x, m.at.y - at.y);
    if (d <= r && d < bd) {
      bd = d;
      best = m;
    }
  }
  return best;
}

/** Треугольник под курсором (радиус r в мм плана): ближайший; критичные — первыми. */
export function hitWarningMark(ws: PlanWarning[], at: Point, r: number): PlanWarning | null {
  let best: PlanWarning | null = null;
  let bd = Infinity;
  for (const w of ws) {
    const a = warningAnchor(w);
    if (!a) continue;
    const d = Math.hypot(a.x - at.x, a.y - at.y) - (w.level === 'critical' ? r * 0.3 : 0);
    if (d <= r && d < bd) {
      bd = d;
      best = w;
    }
  }
  return best;
}

/** Ближайшее препятствие по лучу dir от грани предмета — с id (кто именно). */
function nearestHit(f: Parameters<typeof edgeDistances>[0], obs: { poly: Point[]; id?: Id }[], dir: 'front' | 'left' | 'right' | 'back') {
  let best: (ReturnType<typeof edgeDistances>[number] & { id?: Id }) | null = null;
  for (const o of obs) {
    const [h] = edgeDistances(f, [o.poly], [dir]);
    if (h && (!best || h.distance < best.distance)) best = { ...h, id: o.id };
  }
  return best;
}

/** Бока кровати — проход к ней; стол — место за стулом со всех сторон (стулья у стола не препятствие). */
function pairSides(v: Variant, f: FurnitureItem, obs: { poly: Point[]; id?: Id }[], out: PlanWarning[]): void {
  const bed = isBed(f);
  const table = !bed && isDiningTable(f);
  if (!bed && !table) return;
  const r = bed ? BED_SIDE : TABLE_CHAIR;
  const dirs: ('left' | 'right' | 'back' | 'front')[] = bed ? ['left', 'right'] : ['left', 'right', 'back', 'front'];
  const list = table ? obs.filter((o) => !(o.id && v.furniture[o.id] && isChair(v.furniture[o.id]))) : obs;
  // у стены кровать стоит вплотную боком — проход только с другой стороны; оба бока у стен — проверяем меньший
  const hits = dirs.map((dir) => ({ dir, h: nearestHit(f, list, dir) })).filter((x) => x.h && x.h.distance >= 50);
  if (!hits.length) return;
  const worst = hits.reduce((a, b) => (b.h!.distance < a.h!.distance ? b : a));
  const note = pairNote(worst.h!.distance, r);
  if (!note) return;
  out.push({
    key: `pair-${f.id}-${worst.dir}`,
    kind: 'passage',
    message: `${f.name}: ${note.text}`,
    furnitureIds: [f.id],
    line: [worst.h!.from, worst.h!.to],
    level: note.level,
    ...(note.soft ? { soft: true } : {}),
  });
}

/** Унитаз / биде: сбоку — от оси до ближайшего препятствия (стены, ванны, тумбы) не меньше 200 мм, перед ним — 600 мм свободно. */
function toiletSides(f: FurnitureItem, obs: { poly: Point[]; id?: Id }[], out: PlanWarning[]): void {
  if (!isToilet(f)) return;
  for (const dir of ['left', 'right'] as const) {
    const h = nearestHit(f, obs, dir);
    if (!h) continue;
    const axis = f.width / 2 + h.distance;
    if (axis >= TOILET_AXIS.comfort - 0.5) continue;
    const crit = axis < TOILET_AXIS.min - 0.5;
    out.push({
      key: `toilet-${f.id}-${dir}`,
      kind: 'passage',
      message: crit
        ? `${f.name}: ${TOILET_AXIS.what} ${Math.round(axis)} мм (нужно не меньше ${TOILET_AXIS.min})`
        : `${f.name}: узковато — ${TOILET_AXIS.what} ${Math.round(axis)} мм (удобно от ${TOILET_AXIS.comfort})`,
      furnitureIds: [f.id],
      line: [h.from, h.to],
      level: crit ? 'critical' : 'note',
      ...(crit ? {} : { soft: true }),
    });
  }
  const h = nearestHit(f, obs, 'front');
  if (h && h.distance < TOILET_FRONT.min - 0.5)
    out.push({
      key: `toilet-${f.id}-front`,
      kind: 'passage',
      message: `${f.name}: ${TOILET_FRONT.what} ${Math.round(h.distance)} мм (нужно ${TOILET_FRONT.min})`,
      furnitureIds: [f.id],
      line: [h.from, h.to],
      level: 'critical',
    });
}

/** Гардеробная система: проход до стороны напротив (вторая сторона, шкаф) — 600 / 800 / 900 с ящиками; одна пара — одно ⚠. */
function walkInAisle(v: Variant, f: FurnitureItem, obs: { poly: Point[]; id?: Id }[], out: PlanWarning[]): void {
  if (!isWalkIn(f)) return;
  const h = nearestHit(f, obs, 'front');
  const other = h?.id ? v.furniture[h.id] : undefined;
  const r = aisleRule(f, other);
  if (!h || !other || !r) return;
  const key = `aisle-${[f.id, other.id].sort().join('-')}`;
  if (out.some((w) => w.key === key)) return;
  const note = pairNote(h.distance, r);
  if (!note) return;
  out.push({ key, kind: 'passage', message: `${f.name}: ${note.text}`, furnitureIds: [f.id, other.id], line: [h.from, h.to], level: note.level, ...(note.soft ? { soft: true } : {}) });
}

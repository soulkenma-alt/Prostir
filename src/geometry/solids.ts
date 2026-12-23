import { nicheOf, pointPlace } from '../model/pointNiche';
import { opens, partZ, swingsIn, windowCells } from '../model/windowLayout';
import { postSquare } from './walls/windowCorner';
// Объёмная модель для 3D: призмы (контур × высота) и линии, строятся из тех же данных, что и план.
// Без three.js — чистые функции (их же можно использовать для PDF-видов и проверок).
import { catalogEntry } from '../model/catalog';
import { RETURN_RING, routeColor, SYSTEM_COLORS, pointType, systemLayer } from '../model/engCatalog';
import { pointLayer, pointPos } from '../model/eng';
import type { DuctBox, EngPoint, FurnitureItem, Id, LayerId, Opening, Point, Project, ProjectSettings, Variant } from '../model/types';
import polygonClipping, { type MultiPolygon } from 'polygon-clipping';
import { sinkSolidParts, sinkVolumes } from './kitchen/sink';
import { bowlsInto, CUT_UNDER_BOWL, cutByBowls } from './kitchen/sinkObjectFit';
import { floorPieces, polyOf, ring, toPts, type FloorPiece } from './finish/floorFinish';
import { floorLayoutOf, gridLayouts, layoutArea } from './finish/floorLayout';
import { wallLayoutOf } from './finish/wallLayout';
import { SKIRTING_H, SKIRTING_T, skirtingRuns } from './finish/skirting';
import { doorwaySpan, doorwayStrips } from './finish/doorwayFloor';
import { getMaterial } from '../model/finishCatalog';
import type { CeilingFinish, FinishMaterial } from '../model/finish';
import { wallBands, wallPieces } from './finish/wallFinish';
import { ceilingInfo } from './finish/ceiling';
import { floorBaseAt, levelPieces, ownCeiling, roomFloorBase, roomSlab, zoneDelta } from './walls/levels';
import { perp } from './vec';
import { boxPolygon } from './walls/boxes';
import { CT_DEFAULT, ctAppearance, ctEdge, cutoutPolygon, FLUSH_DEPTH, rebatePolygon } from './kitchen/countertop';
import type { Countertop, WindowSash } from '../model/types';
import { seamLine } from './kitchen/countertopBuild';
import { getDerived, type NamedRoom } from './derived';
import { roomAt } from './walls/rooms';
import { routeLevels, routePath3, routeRadius } from './eng/pipeLevels';
import { heatLayout } from './eng/heating';
import { footprint, toWorld } from './furniture/furniture';
import { cabinetParts, CLOSED, type OpenState } from './furniture/cabinetParts';
import { cabinetOf } from '../model/cabinet';
import { materialDef } from '../model/materials';
import { doorLeafStyle, doorMechanism } from './walls/doors';
import { isBalconyDoor } from './walls/openingBlock';
import { wallOffsets } from './walls/joints';
import { centroid, pointInPolygon } from './polygon';
import { openingGeom, wallPoint, type OpeningGeom } from './walls/openings';
import { allRevealPieces, allTrimPieces, insideSide } from './walls/openingTrim';
import { cellsOf, wallEdges, type HiddenFaces } from './walls/wallEdges';
import { openingOutline, spansAt } from './walls/openingProfile';
import { secondDoor } from './walls/secondDoor';
import { hookups } from './eng/hookups';
import { pipeParts, pipeRings, pointParts } from './eng/pointSolids';
import { fridgeParts } from './kitchen/fridgeSolid';
import { openedItem } from './furniture/openStates';
import type { BoxOpen } from './eng/boxSolids';
import { isBox, pointBody } from '../model/pointLook';
import { defaultNiche } from '../model/factory';
import { builtInOven } from './furniture/applianceDoors';
import { Builder, itemSolid } from './furniture/itemSolids';
import { paramGeom } from './families';
import { applianceBase, installSpecOf } from '../model/appliance';
import { fridgeHinge } from '../model/fridgeFit';
import { add, dot, scale, sub } from './vec';
import { isSolidWall } from '../model/wallKind';
import { defaultSinkObject, isHob, isSinkObject, sinkBowls, sinkOutline } from '../model/kitchenAppliance';

/** Что выбирается кликом по телу в 3D (то же, что выбор на плане). */
export type SolidPick =
  | { kind: 'walls'; id: Id }
  | { kind: 'opening'; id: Id }
  | { kind: 'room'; point: Point }
  | { kind: 'box'; id: Id }
  | { kind: 'furniture'; id: Id; part?: string; cord?: true }
  | { kind: 'countertop'; id: Id }
  | { kind: 'points'; id: Id }
  | { kind: 'route'; id: Id }
  | { kind: 'heat'; id: Id };

export type SolidKind = 'wall' | 'floor' | 'ceiling' | 'box' | 'furniture' | 'countertop' | 'leaf' | 'glass' | 'point';

export interface Prism {
  kind: SolidKind;
  pick: SolidPick | null;
  polygon: Point[];
  holes?: Point[][];
  /** Низ и верх, мм от пола. */
  z0: number;
  z1: number;
  color: string;
  opacity?: number;
  /** Материал (декор) — рисунок и глянец в 3D. */
  material?: string;
  /** Материал отделки (пол, стены, потолок) — рисунок в настоящем масштабе, цвет — color. */
  finish?: FinishMaterial;
  /** Без рёбер (круг ступеньками — контур рисуется линией). */
  noEdges?: boolean;
  /** Свои рёбра — парами точек (стена с проёмами: без швов между кусками, `wallEdges`). */
  edges?: { x: number; y: number; z: number }[];
  /** Торцы, закрытые соседним куском той же стены: не рисуются (иначе на стыке видна волосяная линия). */
  hidden?: HiddenFaces;
  /** У пола есть раскладка: в 3D рисунок без швов, швы — настоящие (Scene3.seams), как на плане (14.12.2026). */
  laid?: boolean;
}

export interface Polyline3 {
  pick: SolidPick;
  points: { x: number; y: number; z: number }[];
  color: string;
  closed?: boolean;
}

export interface Scene3 {
  prisms: Prism[];
  lines: Polyline3[];
  /** Швы раскладки пола — отрезки парами точек (одним объектом в 3D). */
  seams?: { x: number; y: number; z: number }[];
  /** Границы по плану и высота, мм. */
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    maxZ: number;
  };
}

/** Отсечь выпуклый многоугольник полуплоскостью dot(p − o, d) ≥ s (или ≤ s при keepBelow). */
function clip(poly: Point[], o: Point, d: Point, s: number, keepBelow: boolean): Point[] {
  const f = (p: Point) => (dot(sub(p, o), d) - s) * (keepBelow ? -1 : 1);
  const out: Point[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const fa = f(a);
    const fb = f(b);
    if (fa >= 0) out.push(a);
    if (fa >= 0 !== fb >= 0) {
      const t = fa / (fa - fb);
      out.push(add(a, scale(sub(b, a), t)));
    }
  }
  return out;
}

/** Часть тела стены между s0 и s1 вдоль её опорной линии. */
function wallSlice(poly: Point[], a: Point, d: Point, s0: number, s1: number): Point[] {
  return clip(clip(poly, a, d, s0, false), a, d, s1, true);
}

const FURNITURE_COLORS: Record<string, string> = {
  'Кухня — нижние': '#e9dcc6',
  'Кухня — верхние': '#efe5d3',
  'Кухня — высокие': '#e9dcc6',
  'Бытовая техника': '#d9dde2',
  Гостиная: '#c9d6e3',
  Спальня: '#d8cfe6',
  Детская: '#cfe6d4',
  Хранение: '#e2d6c4',
  Прихожая: '#e2d6c4',
  Столы: '#d9c4a8',
  Ванная: '#f2f4f6',
  'Шкафы и гардеробные': '#e2d6c4',
  'Ванная и сантехника': '#f2f4f6',
  Стулья: '#d9c4a8',
  Зеркала: '#dfe6ec',
  'Балкон и лоджия': '#dfe3d2',
  Декор: '#e6dccf',
};

/** ids — у кого открыть, hideIds — у кого скрыть фасады; нет — у всех. */
export type OpenFor = OpenState & { ids?: Set<Id>; hideIds?: Set<Id> };

export interface SceneOptions {
  layers: Record<LayerId, { visible: boolean }>;
  /** Материалы отделки проекта (цвет покрытий пола); нет — пол цветом типа комнаты. */
  materials?: Pick<Project, 'materials'>;
  /** Открыть дверцы/ящики, скрыть фасады — у этих предметов (нет списка — у всех). */
  open?: OpenFor;
  /** Открыть двери и створки окон (распашные — на угол, раздвижные — в сторону). */
  openings?: boolean;
  /** Показать защищённые объёмы под мойкой (сифон, шланги, трубы) — у этих шкафов (выбранных); нет — ни у кого. */
  service?: Set<Id>;
  /**
   * Только часть сцены: 'furniture' — мебель и столешницы (слой «Мебель»), 'rest' — всё остальное.
   * 3D строит их отдельно: открыть дверцы мебели — не перестраивать стены и отделку, и наоборот (14.12.2026).
   */
  part?: 'furniture' | 'rest';
}

/** Угол открытых в 3D дверей и створок окон. */
const DOOR_OPEN_DEG = 90;
const SASH_OPEN_DEG = 75;
type ST = (s: number, t: number) => { s: number; t: number };
const KEEP: ST = (s, t) => ({ s, t });
/** Поворот в координатах стены (s — вдоль, t — поперёк) вокруг петли (sh, th): свободный край (сторона sigma) уходит в сторону out. */
function turnST(sh: number, th: number, sigma: number, out: number, deg: number): ST {
  const f = (sigma * out * deg * Math.PI) / 180;
  const c = Math.cos(f);
  const n = Math.sin(f);
  return (s, t) => ({
    s: sh + (s - sh) * c - (t - th) * n,
    t: th + (s - sh) * n + (t - th) * c,
  });
}

type GeomWall = ReturnType<typeof getDerived>['geom']['walls'] extends Map<Id, infer W> ? W : never;

/**
 * Стены, совпавшие со стеной проёма на участке s0…s1 (параллельные и перекрывающие её по толщине):
 * у каждой — тот же участок в её собственной координате вдоль оси.
 */
export function coincidentWalls(walls: Map<Id, GeomWall>, og: NonNullable<ReturnType<typeof openingGeom>>, s0: number, s1: number): { id: Id; s0: number; s1: number }[] {
  const out: { id: Id; s0: number; s1: number }[] = [];
  const host = og.wall.wall.id;
  const mid = (og.oMin + og.oMax) / 2;
  const half = (og.oMax - og.oMin) / 2;
  const pa = wallPoint(og, s0, mid);
  const pb = wallPoint(og, s1, mid);
  for (const gw of walls.values()) {
    const w = gw.wall;
    if (w.id === host || !isSolidWall(w) || gw.length < 1) continue;
    const dir = {
      x: (gw.b.x - gw.a.x) / gw.length,
      y: (gw.b.y - gw.a.y) / gw.length,
    };
    if (Math.abs(dir.x * og.dir.y - dir.y * og.dir.x) > 0.02) continue;
    // поперечное расстояние между серединами толщин — не больше суммы полутолщин
    const [m0, m1] = wallOffsets(w);
    const n = { x: -dir.y, y: dir.x };
    const off = dot(sub(pa, gw.a), n) - (m0 + m1) / 2;
    if (Math.abs(off) > half + (m1 - m0) / 2 - 1) continue;
    const ta = dot(sub(pa, gw.a), dir);
    const tb = dot(sub(pb, gw.a), dir);
    const lo = Math.max(0, Math.min(ta, tb));
    const hi = Math.min(gw.length, Math.max(ta, tb));
    if (hi - lo > 1) out.push({ id: w.id, s0: lo, s1: hi });
  }
  return out;
}

interface WallRect {
  s0: number;
  s1: number;
  z0: number;
  z1: number;
}

/** Прямоугольник стены (вдоль × по высоте) без сквозных вырезов. */
function minusRects(r: WallRect, cuts: { s0: number; s1: number; bottom: number; top: number }[]): WallRect[] {
  let out = [r];
  for (const c of cuts)
    out = out.flatMap((p) => {
      const [a, b] = [Math.max(p.s0, c.s0), Math.min(p.s1, c.s1)];
      const [lo, hi] = [Math.max(p.z0, c.bottom), Math.min(p.z1, c.top)];
      if (b - a < 0.5 || hi - lo < 0.5) return [p];
      return [
        { ...p, s1: a },
        { ...p, s0: b },
        { s0: a, s1: b, z0: p.z0, z1: lo },
        { s0: a, s1: b, z0: hi, z1: p.z1 },
      ].filter((q) => q.s1 - q.s0 > 0.5 && q.z1 - q.z0 > 0.5);
    });
  return out;
}

/**
 * Тело стены вокруг вырезов: полосы между краями вырезов, в каждой — что остаётся по высоте; соседние одинаковые куски — один.
 * Вырезы могут стоять один над другим (ниша под окном) и вплотную (балконная дверь и окно).
 */
function wallBody(cuts: { s0: number; s1: number; bottom: number; top: number }[], h: number): WallRect[] {
  const xs: number[] = [-1e9];
  for (const x of cuts.flatMap((c) => [c.s0, c.s1]).sort((a, b) => a - b)) if (x - xs[xs.length - 1] > 0.5) xs.push(x);
  xs.push(1e9);
  const out: WallRect[] = [];
  let open: WallRect[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const [s0, s1] = [xs[i], xs[i + 1]];
    const next: WallRect[] = [];
    let z = 0;
    const here = cuts.filter((c) => c.s0 < (s0 + s1) / 2 && c.s1 > (s0 + s1) / 2).sort((a, b) => a.bottom - b.bottom);
    for (const [bottom, top] of [...here.map((c) => [c.bottom, c.top]), [h, h]]) {
      if (bottom - z > 0.5) {
        const same = open.find((p) => Math.abs(p.z0 - z) < 0.5 && Math.abs(p.z1 - Math.min(bottom, h)) < 0.5);
        if (same) same.s1 = s1;
        else out.push({ s0, s1, z0: z, z1: Math.min(bottom, h) });
        next.push(same ?? out[out.length - 1]);
      }
      z = Math.max(z, top);
    }
    open = next;
  }
  return out;
}

/** Куски пола с учётом перепадов внутри комнаты (подиум, приямок): у каждого — на сколько он выше пола комнаты. */
function byFloorZones(v: Variant, roomKey: string, polys: Point[][][]): { polys: Point[][][]; delta: number }[] {
  const zones = levelPieces(v).filter((x) => x.zone.surface === 'floor' && x.room.key === roomKey && x.zone.delta);
  if (!zones.length) return [{ polys, delta: 0 }];
  const toMp = (ps: Point[][][]) => ps.map((p) => p.map((x) => ring(x))) as MultiPolygon;
  const back = (mp: MultiPolygon) => mp.map((p) => p.map(toPts)).filter((p) => p[0].length >= 3);
  const all = toMp(polys);
  return [
    { polys: back(polygonClipping.difference(all, ...zones.map((z) => toMp(z.polys)))), delta: 0 },
    ...zones.map((z) => ({ polys: back(polygonClipping.intersection(all, toMp(z.polys))), delta: z.zone.delta })),
  ].filter((x) => x.polys.length);
}

/** Четырёхугольник, продлённый на d мм в каждую сторону (по своим сторонам). */
function overlapped(poly: Point[], d: number): Point[] {
  const n = poly.length;
  return poly.map((q, i) =>
    [poly[(i + 1) % n], poly[(i + n - 1) % n]].reduce((s, o) => {
      const l = Math.hypot(q.x - o.x, q.y - o.y) || 1;
      return { x: s.x + ((q.x - o.x) / l) * d, y: s.y + ((q.y - o.y) / l) * d };
    }, q),
  );
}

/** Самая частая толщина пола (по площади): на неё пол в 3D опущен, чтобы обычная комната стояла на нуле; отметки основания видны как есть. */
function mainLevel(pieces: FloorPiece[]): number {
  const by = new Map<number, number>();
  for (const pc of pieces) by.set(Math.round(pc.thickness), (by.get(Math.round(pc.thickness)) ?? 0) + pc.area);
  let best = 0;
  let bestA = -1;
  for (const [lv, a] of by) if (a > bestA) [best, bestA] = [lv, a];
  return best;
}

/** Собрать 3D-сцену варианта. */
export function buildScene(v: Variant, settings: Pick3Settings, opts: SceneOptions): Scene3 {
  const d = getDerived(v);
  const prisms: Prism[] = [];
  const lines: Polyline3[] = [];
  const seams: { x: number; y: number; z: number }[] = [];
  /** Швы элементов раскладки на высоте z (чуть над полом). */
  const addSeams = (els: { poly: Point[] }[], z: number) => {
    for (const e of els)
      for (let i = 0; i < e.poly.length; i++) {
        const a = e.poly[i];
        const b = e.poly[(i + 1) % e.poly.length];
        seams.push({ x: a.x, y: a.y, z }, { x: b.x, y: b.y, z });
      }
  };
  const H = settings.defaultHeight;
  const L: SceneOptions['layers'] =
    opts.part === 'furniture'
      ? (Object.fromEntries(Object.entries(opts.layers).map(([k, x]) => [k, { visible: k === 'furniture' && x.visible }])) as SceneOptions['layers'])
      : opts.part === 'rest'
        ? { ...opts.layers, furniture: { visible: false } }
        : opts.layers;

  // пол комнат; покрытия пола (слой «Отделка») — по своим контурам цветом материала, остаток комнаты — цветом типа
  if (L.rooms.visible) {
    const pieces = L.finish?.visible && opts.materials ? floorPieces(v) : [];
    const ref = mainLevel(pieces);
    for (const r of d.rooms) {
      const pick: SolidPick = { kind: 'room', point: r.labelPoint };
      const mine = pieces.filter((pc) => pc.room.key === r.key);
      if (!mine.length) {
        const base = roomFloorBase(v, r);
        for (const part of byFloorZones(v, r.key, [[r.contour, ...r.holes]]))
          for (const [outer, ...holes] of part.polys) {
            const z1 = base + part.delta;
            prisms.push({ kind: 'floor', pick, polygon: outer, holes, z0: Math.min(-30, z1 - 30), z1, color: r.color });
          }
        continue;
      }
      for (const pc of mine) {
        const m = getMaterial(opts.materials!, v.finishes.floors[pc.finishId]?.materialId);
        // чистый пол относительно обычной толщины пола в квартире (перепад ванной, уровень комнаты, подиум)
        const own = v.finishes.floors[pc.finishId]?.target.kind === 'area';
        const info = v.finishes.floors[pc.finishId]?.layout ? floorLayoutOf(v, opts.materials!, pc.finishId) : null;
        for (const part of own ? [{ polys: pc.polys, delta: 0 }] : byFloorZones(v, r.key, pc.polys)) {
          const z1 = pc.level - ref + part.delta;
          for (const [outer, ...holes] of part.polys)
            prisms.push({
              kind: 'floor',
              pick,
              polygon: outer,
              holes,
              z0: Math.min(-30, z1 - 30),
              z1,
              color: m?.color ?? r.color,
              finish: m,
              ...(info ? { laid: true } : {}),
            });
        }
      }
      // непокрытый остаток комнаты — без наложения на покрытия (иначе мерцание совпавших граней)
      const rest = polygonClipping.difference([polyOf(r.contour, r.holes)], ...mine.flatMap((pc) => pc.polys.map((p) => [p.map((x) => ring(x))] as MultiPolygon)));
      const base = roomFloorBase(v, r);
      for (const part of byFloorZones(
        v,
        r.key,
        rest.map((poly) => poly.map(toPts)).filter((p) => p[0].length >= 3),
      ))
        for (const [outer, ...holes] of part.polys) {
          const z1 = base + part.delta;
          prisms.push({ kind: 'floor', pick, polygon: outer, holes, z0: Math.min(-30, z1 - 30), z1, color: r.color });
        }
    }
    // швы раскладки: покрытия одной сетки — одной раскладкой (на границе комнат в проёме ложного шва нет); высота — по покрытию под элементом
    if (pieces.length) {
      const lvl = new Map(pieces.map((pc) => [pc.finishId, pc.level - ref]));
      for (const g of gridLayouts(v, opts.materials!)) {
        const areas = g.ids.map((id) => ({ z: lvl.get(id) ?? 0, polys: layoutArea(v, id) }));
        for (const e of g.elements) {
          const c = centroid(e.poly);
          const z = (areas.find((a) => a.polys.some((poly) => pointInPolygon(c, poly[0]))) ?? areas[0]).z;
          addSeams([e], z + zoneDelta(v, c, 'floor') + 0.5);
        }
      }
    }
    // пол в проёмах (в толщине стены): половина — пол одной комнаты, половина — другой
    for (const s of doorwayStrips(v)) {
      const f = s.piece && v.finishes.floors[s.piece.finishId];
      const m = f && opts.materials && L.finish?.visible ? getMaterial(opts.materials, f.materialId) : undefined;
      const z1 = s.piece && L.finish?.visible && opts.materials ? s.piece.level - ref : roomFloorBase(v, s.room);
      // раскладка проёма — часть раскладки комнаты (layoutArea): швы уже нарисованы с комнатой
      const info = m && f?.layout ? floorLayoutOf(v, opts.materials!, f.id) : null;
      prisms.push({
        kind: 'floor',
        pick: { kind: 'room', point: s.room.labelPoint },
        // нахлёст на пол комнаты — без щели на грани стены
        polygon: overlapped(s.polygon, 0.7),
        z0: Math.min(-30, z1 - 30),
        z1,
        color: m?.color ?? s.room.color,
        finish: m,
        ...(info ? { laid: true } : {}),
      });
    }
  }

  // весь пол на одном уровне — боковины плит не рисуются: на стыке комнаты с проёмом и нишей они давали тёмную линию
  const floors = prisms.filter((p) => p.kind === 'floor');
  if (floors.length && floors.every((p) => Math.abs(p.z1 - floors[0].z1) < 1)) for (const p of floors) p.hidden = { sides: [], bottom: false, top: false, allSides: true };

  // отделка стен и потолков (слой «Отделка») — цветом материала
  if (L.finish?.visible && opts.materials) finishSolids(v, opts.materials, prisms, seams);
  if (L.rooms.visible && opts.part !== 'furniture') ceilingSolids(v, L.finish?.visible && opts.materials ? opts.materials : null, prisms);

  // стены с вырезами проёмов
  if (L.walls.visible) {
    const byWall = new Map<
      Id,
      {
        s0: number;
        s1: number;
        bottom: number;
        top: number;
        openingId: Id;
        window: boolean;
        door: boolean;
        /** Окно: своя часть блока вдоль стены (вырез у углового остекления шире — до угла). */
        part?: [number, number];
        /** Отверстие / проход с аркой: контур в осях стены (x — вдоль её линии, абсолютно), вырез — ступеньками. */
        outline?: Point[];
        /** Ниша: какая часть толщины вынимается (смещения по нормали стены). */
        recess?: [number, number];
      }[]
    >();
    // ниши от пола, в которые заходит пол комнаты
    const floored = new Set(L.rooms.visible ? doorwayStrips(v).map((s) => s.openingId) : []);
    /** Контуры ниш — когда известны все вырезы: у двери рядом и по полу линии нет. */
    const outlines: (() => void)[] = [];
    // шкафы счётчиков, щиты и люки, утопленные в стену, — в настоящей выемке: дверца открывается, а за ней не стена (23.12.2026)
    for (const o of [...Object.values(v.openings), ...boxHoles(v, opts.layers)]) {
      const og = openingGeom(d.geom, o);
      if (!og) continue;
      const list = byWall.get(o.wallId) ?? [];
      // отверстие, ниша, проход с аркой / скруглением — по контуру формы (тот же, что на развёртке и в сечении плана)
      if (o.kind === 'hole' || (o.kind === 'passage' && o.shape && o.shape !== 'rect')) {
        const local = openingOutline(o);
        const ys = local.map((p) => p.y);
        const bottom = Math.min(...ys);
        const top = Math.max(...ys);
        const outline = local.map((p) => ({ x: p.x + og.s0, y: p.y }));
        const rc = o.cut?.kind === 'recess' ? o.cut : null;
        const recess: [number, number] | undefined = rc ? (rc.side === 'max' ? [og.oMax - rc.depth, og.oMax + 1] : [og.oMin - 1, og.oMin + rc.depth]) : undefined;
        list.push({ s0: og.s0, s1: og.s1, bottom, top, openingId: o.id, window: false, door: false, outline, recess });
        // контур на гранях (ниша — на своей грани и на дне), чтобы ступеньки не были видны
        const faces = rc ? (rc.side === 'max' ? [og.oMax + 0.5, og.oMax - rc.depth] : [og.oMin - 0.5, og.oMin + rc.depth]) : [og.oMin - 0.5, og.oMax + 0.5];
        if (rc)
          outlines.push(() => {
            // выемку под шкаф закрывает его рамка
            if (!v.openings[o.id]) return;
            const voidAt = (s: number, z: number) => (byWall.get(o.wallId) ?? []).some((c) => !c.recess && s > c.s0 && s < c.s1 && z > c.bottom && z < c.top);
            const n = local.length;
            const front = local.map((p, i) => {
              const q = local[(i + 1) % n];
              if (p.y < 1 && q.y < 1) return false;
              if (Math.abs(p.x - q.x) > 1) return true;
              const out = p.x < (Math.min(...local.map((k) => k.x)) + Math.max(...local.map((k) => k.x))) / 2 ? -2 : 2;
              return !voidAt(og.s0 + p.x + out, (p.y + q.y) / 2);
            });
            const at = (p: Point, t: number) => ({ ...wallPoint(og, og.s0 + p.x, t), z: p.y });
            const line = (points: { x: number; y: number; z: number }[], closed: boolean) =>
              lines.push({ pick: { kind: 'opening', id: o.id }, points, color: '#73777d', ...(closed ? { closed } : {}) });
            line(
              local.map((p) => at(p, faces[1])),
              true,
            );
            if (front.every(Boolean))
              return line(
                local.map((p) => at(p, faces[0])),
                true,
              );
            // цепочки сторон, у которых есть стена
            const start = front.findIndex((x) => !x);
            let chain: Point[] = [];
            for (let k = 1; k <= n; k++) {
              const i = (start + k) % n;
              if (front[i]) chain = chain.length ? [...chain, local[(i + 1) % n]] : [local[i], local[(i + 1) % n]];
              if ((!front[i] || k === n) && chain.length) {
                line(
                  chain.map((p) => at(p, faces[0])),
                  false,
                );
                chain = [];
              }
            }
          });
        else
          for (const t of faces)
            lines.push({
              pick: { kind: 'opening', id: o.id },
              points: local.map((p) => ({ ...wallPoint(og, og.s0 + p.x, t), z: p.y })),
              color: '#4a4f57',
              closed: true,
            });
        for (const other of coincidentWalls(d.geom.walls, og, og.s0, og.s1)) {
          const gw2 = d.geom.walls.get(other.id);
          if (!gw2) continue;
          const d2 = { x: (gw2.b.x - gw2.a.x) / gw2.length, y: (gw2.b.y - gw2.a.y) / gw2.length };
          const mid = (og.oMin + og.oMax) / 2;
          const sp = (s: number) => dot(sub(wallPoint(og, s, mid), gw2.a), d2);
          let rec2: [number, number] | undefined;
          if (rc) {
            // ниша режет и стену соседней комнаты, лежащую на том же месте, — иначе та закрывает её целиком (22.12.2026);
            // в сторону комнаты — на всю толщину: соседняя стена может выступать дальше
            const n2 = { x: -d2.y, y: d2.x };
            const T = (t: number) => dot(sub(wallPoint(og, og.s0, t), gw2.a), n2);
            const [in2, out2] = rc.side === 'max' ? [T(og.oMax - rc.depth), T(og.oMax + 1e4)] : [T(og.oMin + rc.depth), T(og.oMin - 1e4)];
            rec2 = [Math.min(in2, out2), Math.max(in2, out2)];
            const [m0, m1] = wallOffsets(gw2.wall);
            if (Math.min(rec2[1], m1) - Math.max(rec2[0], m0) < 1) continue;
          }
          const ol = byWall.get(other.id) ?? [];
          ol.push({ s0: other.s0, s1: other.s1, bottom, top, openingId: o.id, window: false, door: false, outline: outline.map((p) => ({ x: sp(p.x), y: p.y })), ...(rec2 ? { recess: rec2 } : {}) });
          byWall.set(other.id, ol);
        }
        byWall.set(o.wallId, list);
        continue;
      }
      og.parts.forEach((part, pi) => {
        const isWindow = part.kind === 'window';
        // окно: низ и верх по части (балконная дверь в ряду — от пола); угловое остекление — вырез до угла стены
        const [bottom, top] = o.kind === 'window' ? partZ(o, part.kind) : [0, o.height];
        const height = top - bottom;
        const s0 = pi === 0 && og.corner?.start ? og.corner.start.cutS : part.s0;
        const s1 = pi === og.parts.length - 1 && og.corner?.end ? og.corner.end.cutS : part.s1;
        list.push({
          s0,
          s1,
          bottom,
          top: bottom + height,
          openingId: o.id,
          window: isWindow,
          door: part.kind === 'door',
          part: [part.s0, part.s1],
        });
        // общая стена двух комнат — две совпавшие стены: проём прорезается в обеих (стекло и полотно — только в своей)
        for (const other of coincidentWalls(d.geom.walls, og, part.s0, part.s1)) {
          const ol = byWall.get(other.id) ?? [];
          ol.push({
            s0: other.s0,
            s1: other.s1,
            bottom,
            top: bottom + height,
            openingId: o.id,
            window: false,
            door: false,
          });
          byWall.set(other.id, ol);
        }
      });
      byWall.set(o.wallId, list);
    }
    outlines.forEach((f) => f());
    for (const gw of d.geom.walls.values()) {
      const w = gw.wall;
      if (!isSolidWall(w)) continue;
      const h = w.height || H;
      const dir = {
        x: (gw.b.x - gw.a.x) / gw.length,
        y: (gw.b.y - gw.a.y) / gw.length,
      };
      const pick: SolidPick = { kind: 'walls', id: w.id };
      const cuts = (byWall.get(w.id) ?? []).sort((x, y) => x.s0 - y.s0);
      const [oMin, oMax] = wallOffsets(w);
      const base = { wall: gw, dir, n: { x: -dir.y, y: dir.x } };
      const push = (poly: Point[], z0: number, z1: number, p: SolidPick = pick, kind: SolidKind = 'wall', color = w.kind === 'bearing' ? '#cfd2d6' : '#e4e6e9', opacity?: number) => {
        if (poly.length >= 3 && z1 - z0 > 0.5)
          prisms.push({
            kind,
            pick: p,
            polygon: poly,
            z0,
            z1,
            color,
            ...(opacity !== undefined ? { opacity } : {}),
          });
      };
      /**
       * Стена в полосе отверстия — слоями по высоте: в каждом слое — куски стены вне среза контура, у ниши — ещё остаток
       * толщины за ней. Одинаковые соседние слои сливаются (прямоугольное отверстие — один слой). Без рёбер: контур — линией.
       */
      const holeStairs = (outline: Point[], recess?: [number, number], floor = false) => {
        const ys = outline.map((p) => p.y);
        const zb = Math.min(...ys);
        const zt = Math.max(...ys);
        const xs = outline.map((p) => p.x);
        const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
        const n = Math.max(1, Math.min(160, Math.ceil((zt - zb) / 12)));
        const layers: { z0: number; z1: number; spans: [number, number][] }[] = [];
        for (let k = 0; k < n; k++) {
          const z0 = zb + ((zt - zb) * k) / n;
          const z1 = zb + ((zt - zb) * (k + 1)) / n;
          const spans = spansAt(outline, (z0 + z1) / 2).map(([a, b]) => [Math.round(a), Math.round(b)] as [number, number]);
          const last = layers[layers.length - 1];
          if (last && JSON.stringify(last.spans) === JSON.stringify(spans)) last.z1 = z1;
          else layers.push({ z0, z1, spans });
        }
        // где по высоте и длине проходит окно или дверь (ниша под окном задевает его) — материала нет
        const through = cuts.filter((c) => !c.outline);
        const flat = (poly: Point[], z0: number, z1: number) => {
          if (poly.length >= 3 && z1 - z0 > 0.5) prisms.push({ kind: 'wall', pick, polygon: poly, z0, z1, color: w.kind === 'bearing' ? '#cfd2d6' : '#e4e6e9', noEdges: true });
        };
        const nrm = { x: -dir.y, y: dir.x };
        const fill = (sa: number, sb: number, z0: number, z1: number, trim: (poly: Point[]) => Point[] = (q) => q) => {
          for (const p of minusRects({ s0: sa, s1: sb, z0, z1 }, through)) flat(trim(wallSlice(gw.polygon, gw.a, dir, p.s0, p.s1)), p.z0, p.z1);
        };
        // дно ниши от пола: пол комнаты до неё не доходит
        if (recess && zb < 1 && !floor)
          prisms.push({
            kind: 'wall',
            pick,
            polygon: clip(clip(wallSlice(gw.polygon, gw.a, dir, x0, x1), gw.a, nrm, recess[0], false), gw.a, nrm, recess[1], true),
            z0: -20,
            z1: 0,
            color: w.kind === 'bearing' ? '#cfd2d6' : '#e4e6e9',
            noEdges: true,
          });
        for (const L of layers) {
          let x = x0;
          for (const [a, b] of L.spans) {
            if (a > x) fill(x, a, L.z0, L.z1);
            if (recess) {
              // остаток стены за нишей: часть толщины вне [t0, t1]
              fill(a, b, L.z0, L.z1, (sl) => clip(sl, gw.a, nrm, recess[0], true));
              fill(a, b, L.z0, L.z1, (sl) => clip(sl, gw.a, nrm, recess[1], false));
            }
            x = Math.max(x, b);
          }
          if (x < x1) fill(x, x1, L.z0, L.z1);
        }
      };
      // тело стены вокруг всех вырезов сразу: ниша под окном, отверстие над дверью (22.12.2026)
      const body = cellsOf(wallBody(cuts, h), cuts)
        .map((p) => ({ ...p, polygon: wallSlice(gw.polygon, gw.a, dir, p.s0, p.s1) }))
        .filter((p) => p.polygon.length >= 3 && p.z1 - p.z0 > 0.5);
      const isRect = (c: Point[]) => c.length === 4 && c.every((p, i) => Math.abs(p.x - c[(i + 1) % 4].x) < 0.5 || Math.abs(p.y - c[(i + 1) % 4].y) < 0.5);
      const edges = cuts.length
        ? wallEdges(
            body,
            cuts.map((c) => ({ ...c, shaped: !!c.outline && !isRect(c.outline) })),
            gw.polygon,
            gw.a,
            dir,
            [oMin, oMax],
            h,
          )
        : null;
      body.forEach((p, i) =>
        prisms.push({
          kind: 'wall',
          pick,
          polygon: p.polygon,
          z0: p.z0,
          z1: p.z1,
          color: w.kind === 'bearing' ? '#cfd2d6' : '#e4e6e9',
          ...(edges ? { edges: edges[i].edges, hidden: edges[i].hidden } : {}),
        }),
      );
      for (const c of cuts) {
        if (c.outline) {
          holeStairs(c.outline, c.recess, floored.has(c.openingId));
          continue;
        }
        const op: SolidPick = { kind: 'opening', id: c.openingId };
        const o = v.openings[c.openingId];
        // рама (коробка) — на своём месте в толще стены; не задано — посередине
        const block = openingGeom(d.geom, o)?.block;
        const mid = block ? (block[0] + block[1]) / 2 : (oMin + oMax) / 2;
        // створки открываются внутрь комнаты
        const inSg = insideSide(o, d.roomSides.get(o.wallId)) === 'max' ? 1 : -1;
        if (o.kind === 'window' && c.part) {
          // окно по створкам: глухие — стекло в раме, открывающиеся — свои рамы; балконная дверь в ряду — так же, от пола
          const og = openingGeom(d.geom, o)!;
          const first = Math.abs(c.part[0] - og.s0) < 0.5;
          const last = Math.abs(c.part[1] - og.s1) < 0.5;
          const g0 = first && og.corner?.start ? og.corner.start.glassS : c.part[0];
          const g1 = last && og.corner?.end ? og.corner.end.glassS : c.part[1];
          glazingFrame(push, base, op, mid, g0, g1, c.bottom, c.top, glazingCellsS(og), opts.openings ? inSg : 0);
          for (const j of [first ? og.corner?.start : undefined, last ? og.corner?.end : undefined]) if (j?.lead) push(postSquare(og, j), c.bottom, c.top, op, 'wall', '#f4f5f7');
        } else if (c.door && (o.kind === 'window' || isBalconyDoor(o))) {
          // балконная дверь — рама, створка со стеклом и ручка против петель; французская — две створки
          const two = o.kind === 'door' && o.doorType === 'balconyDouble';
          windowFrame(push, base, op, mid, c.s0, c.s1, 0, c.top - 5, two ? 2 : 1, two ? undefined : o.hinge, opts.openings ? inSg : 0);
        } else if (c.door) {
          const og0 = openingGeom(d.geom, o);
          const og2 = og0 && secondDoor(og0);
          // вторая дверь в том же проёме — так же, на своём месте
          for (const { opening: o, block } of [...(og0 ? [og0] : []), ...(og2 ? [og2] : [])]) {
            const mid = block ? (block[0] + block[1]) / 2 : (oMin + oMax) / 2;
            const sgn = o.swing === 'max' ? -1 : 1;
            // коробка и полотно — посередине толщины стены (14.12.2026, решение пользователя; так же стык пола — `leafLine`):
            // face — «грань» на 25 мм от середины, полотно — face + sgn·(5…45); раздвижная — как была, снаружи у грани стороны swing
            const og = openingGeom(d.geom, o);
            const span = og ? doorwaySpan(d.rooms, og, (c.s0 + c.s1) / 2) : [oMin, oMax];
            const face = doorMechanism(o) === 'sliding' ? (o.swing === 'max' ? oMax : oMin) : (block ? mid : (span[0] + span[1]) / 2) - sgn * 25;
            // балконная дверь в оконном блоке и стеклянная — стекло
            const glass = o.kind === 'window' || doorLeafStyle(o) === 'glass';
            const kind: SolidKind = glass ? 'glass' : 'leaf';
            const color = glass ? '#9fd0f0' : (materialDef(o.leafMaterial)?.color ?? CT_DEFAULT);
            const op2 = glass ? 0.4 : undefined;
            // полотно и его ручки — через at: закрыто — на месте, открыто — повёрнуто вокруг петли (раздвижное — сдвинуто)
            const box = (at: ST, s0: number, s1: number, t0: number, t1: number, z0: number, z1: number, k: SolidKind, col: string, opc?: number) =>
              push(
                [at(s0, t0), at(s1, t0), at(s1, t1), at(s0, t1)].map((q) => wallPoint(base, q.s, q.t)),
                z0,
                z1,
                op,
                k,
                col,
                opc,
              );
            const slab = (at: ST, s0: number, s1: number, t0: number, t1: number) => box(at, s0, s1, t0, t1, 0, c.top - 5, kind, color, op2);
            const open = !!opts.openings;
            const out = -sgn; // распашная открывается в сторону swing
            // ручки у свободного края free (toward — к петлям ±1), с обеих сторон полотна
            const handles = (at: ST, free: number, toward: number) => {
              const h0 = free + toward * 60;
              const h1 = free + toward * 190;
              for (const [t0, t1] of [
                [face + sgn * 45, face + sgn * 100],
                [face + sgn * 5, face - sgn * 50],
              ])
                box(at, Math.min(h0, h1), Math.max(h0, h1), t0, t1, 985, 1005, 'wall', '#5b5f66');
            };
            const type = doorMechanism(o);
            const W = c.s1 - c.s0;
            if (type === 'double') {
              // две створки: первая — от петель (hinge) на долю leafRatio; петли каждой — у своего откоса
              const r = o.leafRatio ?? 0.5;
              const sm = o.hinge === 'start' ? c.s0 + W * r : c.s1 - W * r;
              const atA = open ? turnST(c.s0, face, 1, out, DOOR_OPEN_DEG) : KEEP;
              const atB = open ? turnST(c.s1, face, -1, out, DOOR_OPEN_DEG) : KEEP;
              slab(atA, c.s0, sm - 2, face + sgn * 45, face + sgn * 5);
              slab(atB, sm + 2, c.s1, face + sgn * 45, face + sgn * 5);
              handles(atA, sm, -1);
              handles(atB, sm, 1);
            } else if (type === 'sliding' || type === 'pocket') {
              // раздвижная — полотно снаружи стены, с нахлёстом на откосы; пенал — в стене; открыто — уехало в сторону hinge
              const shift = open ? (o.hinge === 'start' ? -1 : 1) * (W - 80) : 0;
              const at: ST = (s, t) => ({ s: s + shift, t });
              if (type === 'sliding') slab(at, c.s0 - 40, c.s1 + 40, face - sgn * 10, face - sgn * 50);
              else slab(at, c.s0, c.s1, mid - 20, mid + 20);
            } else if (type === 'folding') {
              const n = o.folds ?? 2;
              for (let k = 0; k < n; k++) slab(KEEP, c.s0 + (W * k) / n + 2, c.s0 + (W * (k + 1)) / n - 2, face + sgn * 45, face + sgn * 5);
            } else {
              const start = o.hinge === 'start';
              const at = open ? turnST(start ? c.s0 : c.s1, face, start ? 1 : -1, out, DOOR_OPEN_DEG) : KEEP;
              slab(at, c.s0, c.s1, face + sgn * 45, face + sgn * 5);
              handles(at, start ? c.s1 : c.s0, start ? -1 : 1);
            }
          }
        }
      }
    }
    // наличники и подоконники — та же геометрия, что на плане, в привязках и проверках (openingTrim)
    for (const t of allTrimPieces(v))
      prisms.push({
        kind: 'wall',
        pick: { kind: 'opening', id: t.openingId },
        polygon: t.poly,
        z0: t.z0,
        z1: t.z1,
        color: t.kind === 'sill' ? '#f1eee8' : '#f6f6f4',
      });
    // откосы с отделкой — тонкий слой по бокам и сверху проёма (цвет — по виду отделки)
    for (const r of allRevealPieces(v)) {
      const kind = v.openings[r.openingId]?.trim?.reveal;
      prisms.push({ kind: 'wall', pick: { kind: 'opening', id: r.openingId }, polygon: r.poly, z0: r.z0, z1: r.z1, color: kind === 'pvc' ? '#fbfbfa' : kind === 'drywall' ? '#f0eee9' : '#f4f2ee' });
    }
    // короба — выдавливание контура
    for (const b of Object.values(v.boxes)) {
      const z0 = b.elevation ?? 0;
      // «до потолка» — до перекрытия своей комнаты (у балки низ может быть выше высоты по умолчанию)
      const room = roomAt(d.rooms, centroid(boxPolygon(b))) as NamedRoom | null;
      const z1 = b.height === null ? Math.max((room && roomSlab(v, room)) || H, z0 + 10) : z0 + b.height;
      for (const piece of boxWithHatches(v, b, z0, z1, opts.layers)) prisms.push({ kind: 'box', pick: { kind: 'box', id: b.id }, ...piece, color: '#d6d3cd' });
    }
  }

  if (L.furniture.visible) {
    for (const f of Object.values(v.furniture)) {
      const cat = catalogEntry(f.type)?.category ?? '';
      const cab = cabinetOf(f);
      if (cab) {
        // корпусная мебель — настоящими деталями
        const o = opts.open;
        const turned = !!o && (!o.ids || o.ids.has(f.id));
        const st = o ? { doorAngle: turned ? o.doorAngle : 0, drawers: turned ? o.drawers : 0, hideFronts: o.hideFronts && (!o.hideIds || o.hideIds.has(f.id)) } : CLOSED;
        // мойка-объект сверху: крышку и царги под чашей выпиливают (боковины — нет, это ⚠ SINK_BOWL_HITS_PANEL)
        const bowls = bowlsInto(v, f);
        for (const part of cabinetParts(f, cab, st)) {
          if (bowls.length && part.role && CUT_UNDER_BOWL.has(part.role)) {
            const world = part.poly.map((q) => toWorld(f, q));
            for (const piece of cutByBowls(world, f.elevation + part.z0, f.elevation + part.z1, bowls))
              prisms.push({
                kind: 'furniture',
                pick: { kind: 'furniture', id: f.id, part: part.key },
                polygon: piece.poly,
                ...(piece.holes ? { holes: piece.holes } : {}),
                z0: piece.z0,
                z1: piece.z1,
                color: part.color,
                ...(part.material ? { material: part.material } : {}),
              });
            continue;
          }
          prisms.push({
            kind: 'furniture',
            pick: { kind: 'furniture', id: f.id, part: part.key },
            polygon: part.poly.map((q) => toWorld(f, q)),
            z0: f.elevation + part.z0,
            z1: f.elevation + part.z1,
            color: part.color,
            ...(part.material ? { material: part.material } : {}),
            ...(part.opacity !== undefined ? { opacity: part.opacity } : {}),
          });
        }
        // шкаф под мойку: сама мойка — непрозрачными деталями (бортик, чаши); защищённые объёмы (сифон, шланги, трубы) —
        // полупрозрачные, только у выбранного шкафа: прозрачные объёмы друг в друге при движении камеры мерцают
        // мойка-объект поверх шкафа (из каталога) рисуется сама — вторая мойка в том же месте мерцала бы
        const sinkOnTop = !!cab.sink && Object.values(v.furniture).some((o) => isSinkObject(o) && pointInPolygon({ x: o.x, y: o.y }, footprint(f)));
        if (cab.sink && !sinkOnTop)
          for (const part of sinkSolidParts(v, f, cab.sink))
            prisms.push({
              kind: 'furniture',
              pick: { kind: 'furniture', id: f.id, part: part.key },
              polygon: part.poly.map((q) => toWorld(f, q)),
              ...(part.holes ? { holes: part.holes.map((h) => h.map((q) => toWorld(f, q))) } : {}),
              z0: f.elevation + part.z0,
              z1: f.elevation + part.z1,
              color: part.color,
            });
        if (cab.sink && opts.service?.has(f.id))
          for (const vol of sinkVolumes(v, f, cab)) {
            if (vol.kind === 'bowl') continue;
            const b = vol.box;
            const poly = [
              { x: b.x0, y: b.y0 },
              { x: b.x1, y: b.y0 },
              { x: b.x1, y: b.y1 },
              { x: b.x0, y: b.y1 },
            ];
            prisms.push({
              kind: 'furniture',
              pick: { kind: 'furniture', id: f.id, part: `sink:${vol.key}` },
              polygon: poly.map((q) => toWorld(f, q)),
              z0: f.elevation + b.z0,
              z1: f.elevation + b.z1,
              color: '#f08c2e',
              opacity: 0.35,
            });
          }
        continue;
      }
      const sym = catalogEntry(f.type)?.symbol;
      const base = applianceBase(f);
      if (base && (base.category === 'oven' || base.category === 'microwave') && base.installation === 'built-in') {
        // встраиваемая духовка / СВЧ: лицевая панель во всю ширину, корпус за ней — по требуемой нише (входит между боковинами)
        const spec = installSpecOf(f);
        const bw = Math.min(f.width, (spec?.nicheMin?.width ?? f.width - 35) - 2);
        const bh = Math.min(f.height, (spec?.nicheMin?.height ?? f.height - 10) - 2);
        // лицевая панель — до плоскости корпуса шкафа-хозяина (толщина его фасада), иначе 18
        // корпус за панелью — в пределах требуемой глубины ниши (её отсчитывают от плоскости корпуса шкафа)
        const hostF = f.host ? v.furniture[f.host.cabinetId] : undefined;
        const hostC = hostF ? cabinetOf(hostF) : undefined;
        const PANEL = Math.max(5, (hostC?.facade ?? 18) - 0.5);
        const bd = Math.min(f.depth - PANEL, (spec?.nicheMin?.depth ?? f.depth) - 20);
        const b = new Builder();
        builtInOven(b, f, { w: bw, h: bh, d: bd }, PANEL, base.category === 'microwave', applianceDoorOpen(v, f, opts.open));
        for (const q of b.parts)
          prisms.push({
            kind: 'furniture',
            pick: { kind: 'furniture', id: f.id, part: `appliance:${q.key}` },
            polygon: q.poly.map((k) => toWorld(f, k)),
            ...(q.holes ? { holes: q.holes.map((h) => h.map((k) => toWorld(f, k))) } : {}),
            z0: f.elevation + q.z0,
            z1: f.elevation + q.z1,
            color: q.color,
          });
        continue;
      }
      if (base && (base.category === 'fridge' || base.category === 'fridge-freezer') && base.installation === 'freestanding') {
        fridgeSolid(v, f, prisms, opts.open);
        continue;
      }
      // остальная техника и мебель без конструктора — узнаваемыми деталями (itemSolids), иначе габаритом
      const turned = opts.open && opts.open.doorAngle > 0 && (!opts.open.ids || opts.open.ids.has(f.id));
      const shape = paramGeom(turned ? openedItem(f) : f) ?? itemSolid(f, { open: applianceDoorOpen(v, f, opts.open) });
      if (shape) {
        for (const pt of shape.parts)
          prisms.push({
            kind: 'furniture',
            pick: { kind: 'furniture', id: f.id, part: `item:${pt.key}` },
            polygon: pt.poly.map((q) => toWorld(f, q)),
            ...(pt.holes ? { holes: pt.holes.map((h) => h.map((q) => toWorld(f, q))) } : {}),
            z0: f.elevation + pt.z0,
            z1: f.elevation + pt.z1,
            color: pt.color,
            ...(pt.opacity !== undefined ? { opacity: pt.opacity } : {}),
            ...(pt.noEdges ? { noEdges: true } : {}),
            ...(pt.material ? { material: pt.material } : {}),
          });
        for (const ln of shape.lines)
          lines.push({
            pick: { kind: 'furniture', id: f.id },
            points: ln.pts.map((q) => ({
              ...toWorld(f, q),
              z: f.elevation + q.z,
            })),
            color: ln.color,
            ...(ln.closed ? { closed: true } : {}),
          });
        continue;
      }
      // духовка и СВЧ — тёмное стекло спереди; встроенная техника видна в нише шкафа
      const color = sym === 'oven' || sym === 'microwave' ? '#2f3237' : (FURNITURE_COLORS[cat] ?? '#ddd6cb');
      prisms.push({
        kind: 'furniture',
        pick: { kind: 'furniture', id: f.id },
        polygon: footprint(f),
        z0: f.elevation,
        z1: f.elevation + f.height,
        color,
      });
    }
    for (const c of Object.values(v.countertops ?? {})) {
      const ct = ctAppearance(c);
      // мойка вровень со столешницей — уступ под борт: верхний слой с вырезом по борту, нижний — по чаше
      const rebates = c.cutouts.map((x) => rebatePolygon(c, x));
      const split = rebates.some(Boolean) ? c.elevation + c.thickness - FLUSH_DEPTH : null;
      const slab = (z0: number, z1: number, holes: Point[][]) =>
        prisms.push({ kind: 'countertop', pick: { kind: 'countertop', id: c.id }, polygon: c.points, holes, z0, z1, color: ct.color, ...(ct.material ? { material: ct.material } : {}) });
      const cuts = c.cutouts.map((x) => cutoutPolygon(c, x));
      // мойка-объект на столешнице без выреза: в 3D столешница прорезана под ней, иначе чаша внутри плиты и мойка выглядит плоской
      cuts.push(...sinkObjectHoles(v, c, cuts));
      if (split == null) slab(c.elevation, c.elevation + c.thickness, cuts);
      else {
        slab(c.elevation, split, cuts);
        slab(
          split,
          c.elevation + c.thickness,
          cuts.map((p, i) => rebates[i] ?? p),
        );
      }
      // стыки плит и швы — линией по верху
      for (const s of c.seams ?? []) {
        const ln = seamLine(c, s);
        if (ln)
          lines.push({
            pick: { kind: 'countertop', id: c.id },
            points: [ln.a, ln.b].map((q) => ({
              x: q.x,
              y: q.y,
              z: c.elevation + c.thickness + 0.5,
            })),
            color: s.kind === 'joint' ? '#2b241b' : '#8a7a63',
          });
      }
      cutoutFixtures(v, c, prisms, lines);
    }
  }

  // инженерия: точки — кубики на своей высоте, трассы — линии на уровне прокладки со спусками
  for (const p of Object.values(v.points ?? {})) {
    // щиты, шкафы и люки — вместе с мебелью: у них тоже открываются дверцы, и квартиру из-за них не перестраиваем
    const boxy = isBox(p.type);
    if ((opts.part && boxy !== (opts.part === 'furniture')) || !opts.layers[pointLayer(p)].visible) continue;
    const pos = pointPlace(v, p);
    const t = pointType(p.type);
    const s = 40;
    const out = {
      x: -Math.sin((pos.rotation * Math.PI) / 180),
      y: Math.cos((pos.rotation * Math.PI) / 180),
    };
    // настоящий вид: розетка, выключатель, щиток… (pointSolids); метка цвета системы — у остальных
    const parts = t ? pointParts(t, p, H, boxy ? boxOpen(p, opts.open) : undefined) : [];
    const around = parts.some((q) => q.wall) ? wallLookAt(v, p, L.finish?.visible || opts.layers.finish?.visible ? opts.materials : undefined) : null;
    if (parts.length) {
      const along = { x: out.y, y: -out.x };
      // светильник — под потолком: верх на высоте точки
      const z = Math.min(p.height, H);
      for (const q of parts)
        prisms.push({
          kind: 'point',
          pick: { kind: 'points', id: p.id },
          polygon: q.poly.map((k) => add(pos, add(scale(along, k.x), scale(out, k.y)))),
          z0: z + q.z0,
          z1: z + q.z1,
          color: q.wall && around ? around.color : q.color,
          ...(q.wall && around?.finish ? { finish: around.finish } : {}),
          ...(q.noEdges ? { noEdges: true } : {}),
        });
      continue;
    }
    const c = p.host ? add(pos, scale(out, s)) : pos;
    const sq = [
      { x: c.x - s, y: c.y - s },
      { x: c.x + s, y: c.y - s },
      { x: c.x + s, y: c.y + s },
      { x: c.x - s, y: c.y + s },
    ];
    const z = Math.min(p.height, H - 2 * s);
    prisms.push({
      kind: 'point',
      pick: { kind: 'points', id: p.id },
      polygon: sq,
      z0: Math.max(0, z - s),
      z1: Math.max(0, z - s) + 2 * s,
      color: SYSTEM_COLORS[t?.system ?? 'power'],
    });
  }
  // подключение приборов: сифоны, шланги, шнуры, воздуховод вытяжки (hookups)
  if (opts.part !== 'furniture')
    for (const h of hookups(v, settings)) {
      const f = v.furniture[h.itemId];
      if (!opts.layers[systemLayer(h.system)].visible || !opts.layers.furniture.visible) continue;
      // шнур питания — только у приборов, где его включили
      const plug = h.cordOf ? v.furniture[h.cordOf] : undefined;
      if (plug && !plug.cord) continue;
      const pick: SolidPick = plug ? { kind: 'furniture', id: plug.id, cord: true } : h.pointId ? { kind: 'points', id: h.pointId } : { kind: 'furniture', id: f.id };
      for (const q of h.parts) prisms.push({ kind: 'point', pick, polygon: q.poly, z0: Math.max(0, q.z0), z1: q.z1, color: q.color, noEdges: true });
    }
  // трассы: где трубы разных систем пересекаются, одна проходит над другой (routeLevels)
  const levels = routeLevels(v, settings);
  for (const r of Object.values(v.routes ?? {})) {
    if (!L[systemLayer(r.system)].visible) continue;
    const pick = { kind: 'route' as const, id: r.id };
    const color = (r.groupId && v.groups[r.groupId]?.color) || routeColor(r);
    const out = routePath3(v, r, r.zone ? 5 : levels.get(r.id)!);
    // труба или кабель настоящей толщины; линия внутри — чтобы трасса не пропадала издалека
    if (!r.zone) {
      const path = r.closed ? [...out, out[0]] : out;
      const rad = routeRadius(v, r);
      for (const q of pipeParts(path, rad)) prisms.push({ kind: 'point', pick, polygon: q.poly, z0: q.z0, z1: q.z1, color, noEdges: true });
      if (r.line === 'return') for (const q of pipeRings(path, rad)) prisms.push({ kind: 'point', pick, polygon: q.poly, z0: q.z0, z1: q.z1, color: RETURN_RING, noEdges: true });
    }
    lines.push({ pick, points: out, color, closed: r.closed });
  }

  // тёплый пол: змейка кабеля / контуры матов чуть выше пола
  if (L.heating?.visible)
    for (const z of Object.values(v.heating ?? {})) {
      const lay = heatLayout(v, z);
      const pick = { kind: 'heat' as const, id: z.id };
      for (const p of lay.paths)
        lines.push({
          pick,
          points: p.map((q) => ({ x: q.x, y: q.y, z: 6 })),
          color: z.kind === 'water' ? SYSTEM_COLORS.heat : '#e8590c',
        });
      lay.leads.forEach((l, i) => {
        const pts = l.points.map((q) => ({ x: q.x, y: q.y, z: 6 }));
        // концы поднимаются к коллектору
        const top = lay.source ? lay.source.height : 6;
        if (lay.source && i === 0) pts.unshift({ ...pts[0], z: top });
        if (lay.source && l.line) pts.push({ ...pts[pts.length - 1], z: top });
        lines.push({ pick, points: pts, color: routeColor({ system: 'heat' }) });
        if (l.line === 'return') for (const q of pipeRings(pts, 4)) prisms.push({ kind: 'point', pick, polygon: q.poly, z0: Math.max(1, q.z0), z1: q.z1, color: RETURN_RING, noEdges: true });
      });
      for (const m of lay.mats)
        lines.push({
          pick,
          points: m.map((q) => ({ x: q.x, y: q.y, z: 6 })),
          color: '#e8590c',
          closed: true,
        });
    }

  applyFloorLevels(v, prisms, lines);
  return { prisms, lines, bounds: sceneBounds(prisms, H), ...(seams.length ? { seams } : {}) };
}

/** Мебель и столешницы стоят на полу своей комнаты (подиума); стены доходят до самого низкого пола. */
function applyFloorLevels(v: Variant, prisms: Prism[], lines: Polyline3[]): void {
  const low = Math.min(0, ...prisms.filter((p) => p.kind === 'floor').map((p) => p.z1));
  if (low < 0) for (const p of prisms) if (p.kind === 'wall' && p.pick?.kind === 'walls' && p.z0 === 0) p.z0 = low;
  const lifts = new Map<string, number>();
  const lift = (pick: SolidPick | null): number => {
    if (pick?.kind !== 'furniture' && pick?.kind !== 'countertop') return 0;
    const key = `${pick.kind}:${pick.id}`;
    let z = lifts.get(key);
    if (z === undefined) {
      const at = pick.kind === 'furniture' ? v.furniture[pick.id] : v.countertops[pick.id] && centroid(v.countertops[pick.id].points);
      z = at ? floorBaseAt(v, at) : 0;
      lifts.set(key, z);
    }
    return z;
  };
  for (const p of prisms) {
    const z = lift(p.pick);
    if (!z) continue;
    p.z0 += z;
    p.z1 += z;
  }
  for (const l of lines) {
    const z = lift(l.pick);
    if (z) l.points = l.points.map((q) => ({ ...q, z: q.z + z }));
  }
}

/** Габарит сцены по призмам; пусто — квадрат 4 м вокруг начала. */
function sceneBounds(prisms: Prism[], H: number): Scene3['bounds'] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = H;
  for (const p of prisms) {
    for (const q of p.polygon) {
      if (q.x < minX) minX = q.x;
      if (q.x > maxX) maxX = q.x;
      if (q.y < minY) minY = q.y;
      if (q.y > maxY) maxY = q.y;
    }
    if (p.z1 > maxZ) maxZ = p.z1;
  }
  return minX <= maxX ? { minX, minY, maxX, maxY, maxZ } : { minX: -2000, minY: -2000, maxX: 2000, maxY: 2000, maxZ: H };
}

/** Две части сцены (`part`) — одной сценой: призмы, линии и швы подряд, общий габарит. */
export function mergeScenes(a: Scene3, b: Scene3, H: number): Scene3 {
  const prisms = [...a.prisms, ...b.prisms];
  const seams = [...(a.seams ?? []), ...(b.seams ?? [])];
  return { prisms, lines: [...a.lines, ...b.lines], bounds: sceneBounds(prisms, H), ...(seams.length ? { seams } : {}) };
}

type Pick3Settings = Pick<ProjectSettings, 'defaultHeight' | 'routeCeilingGap' | 'routeFloorLevel' | 'routeReserve' | 'engHeights'>;

/** Расстояние от точки до границы многоугольника. */
function distToPolygon(p: Point, poly: Point[]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ab = sub(b, a);
    const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1)));
    best = Math.min(best, Math.hypot(p.x - a.x - ab.x * t, p.y - a.y - ab.y * t));
  }
  return best;
}

/**
 * Только помещение: тела и линии, хотя бы частью лежащие в контуре комнаты или у её стен (в пределах margin).
 * Проект не меняется — это фильтр готовой сцены для 3D.
 */
export function sceneInRoom(s: Scene3, contour: Point[], margin = 400, keepAll = true): Scene3 {
  const near = (q: Point) => pointInPolygon(q, contour) || distToPolygon(q, contour) <= margin;
  // точки по сторонам многоугольника через ~200 мм — длинная стена вдоль комнаты тоже попадает
  const touches = (poly: Point[]) =>
    poly.some((a, i) => {
      const b = poly[(i + 1) % poly.length];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 200));
      for (let k = 0; k <= n; k++)
        if (
          near({
            x: a.x + ((b.x - a.x) * k) / n,
            y: a.y + ((b.y - a.y) * k) / n,
          })
        )
          return true;
      return false;
    });
  const prisms = s.prisms.filter((p) => (p.kind === 'floor' ? pointInPolygon(p.pick?.kind === 'room' ? p.pick.point : centroid(p.polygon), contour) : touches(p.polygon)));
  const lines = s.lines.filter((l) => l.points.some((q) => near(q)));
  const seams: NonNullable<Scene3['seams']> = [];
  for (let i = 0; i + 1 < (s.seams?.length ?? 0); i += 2) if (pointInPolygon(s.seams![i], contour) || pointInPolygon(s.seams![i + 1], contour)) seams.push(s.seams![i], s.seams![i + 1]);
  const xs = prisms.flatMap((p) => p.polygon.map((q) => q.x));
  const ys = prisms.flatMap((p) => p.polygon.map((q) => q.y));
  // ничего не попало: вся сцена (keepAll) или пустая часть (мебель вне комнаты)
  if (!xs.length) return keepAll ? s : { prisms, lines, bounds: s.bounds };
  return {
    prisms,
    lines,
    ...(seams.length ? { seams } : {}),
    bounds: {
      minX: Math.min(...xs),
      minY: Math.min(...ys),
      maxX: Math.max(...xs),
      maxY: Math.max(...ys),
      maxZ: s.bounds.maxZ,
    },
  };
}

/**
 * Что стоит в вырезах столешницы, чтобы в 3D было понятно, где мойка и где варочная: мойка — чаша (если шкаф под ней не рисует
 * свою по вырезу) и смеситель за ней; варочная — чёрная стеклокерамика чуть больше выреза, на ней конфорки кольцами.
 */
/** Отверстия в столешнице (только 3D) под мойками-объектами, у которых нет выреза: накладная / врезная — по бортику минус 20 мм, подстольная — по чашам. */
function sinkObjectHoles(v: Variant, c: Countertop, cuts: Point[][]): Point[][] {
  const out: Point[][] = [];
  for (const f of Object.values(v.furniture)) {
    if (!isSinkObject(f) || !pointInPolygon({ x: f.x, y: f.y }, c.points) || cuts.some((p) => pointInPolygon({ x: f.x, y: f.y }, p))) continue;
    const spec = f.sinkObj ?? defaultSinkObject();
    if (spec.installationType === 'undermount')
      for (const b of sinkBowls(spec, f.width, f.depth))
        out.push(
          [
            { x: b.x0, y: b.y0 },
            { x: b.x1, y: b.y0 },
            { x: b.x1, y: b.y1 },
            { x: b.x0, y: b.y1 },
          ].map((q) => toWorld(f, q)),
        );
    else {
      const kx = Math.max(0.1, (f.width - 40) / f.width);
      const ky = Math.max(0.1, (f.depth - 40) / f.depth);
      out.push(sinkOutline(spec, f.width, f.depth).map((q) => toWorld(f, { x: q.x * kx, y: q.y * ky })));
    }
  }
  return out;
}

function cutoutFixtures(v: Variant, c: Countertop, prisms: Prism[], lines: Polyline3[]): void {
  const top = c.elevation + c.thickness;
  const pick = { kind: 'countertop' as const, id: c.id };
  const sq = (m: Point, r: number) => [
    { x: m.x - r, y: m.y - r },
    { x: m.x + r, y: m.y - r },
    { x: m.x + r, y: m.y + r },
    { x: m.x - r, y: m.y + r },
  ];
  // настоящий прибор в вырезе (варочная панель, мойка-объект) рисуется сам — заглушку не дублировать: две поверхности
  // в одном месте мерцают (ТЗ UX-кухни §12)
  const devices = Object.values(v.furniture).filter((f) => isHob(f) || isSinkObject(f));
  const occupied = (poly: Point[], kind: 'hob' | 'sink') => devices.some((f) => (kind === 'hob' ? isHob(f) : isSinkObject(f)) && pointInPolygon({ x: f.x, y: f.y }, poly));
  for (const x of c.cutouts) {
    const poly = cutoutPolygon(c, x);
    const e = ctEdge(c, x.edge);
    const inward = scale(e.out, -1);
    const cen = centroid(poly);
    if (x.kind === 'sink') {
      const linked = Object.values(v.furniture).some((f) => cabinetOf(f)?.sink?.link?.cutoutId === x.id);
      if (!linked && !occupied(poly, 'sink'))
        prisms.push({
          kind: 'countertop',
          pick,
          polygon: poly,
          z0: top - 180,
          z1: top - 4,
          color: '#b9c0c8',
        });
      const half = x.shape === 'round' ? x.width / 2 : x.depth / 2;
      const m = add(cen, scale(inward, half + 45));
      if (!pointInPolygon(m, c.points)) continue;
      // мойка-объект с бортиком сверху — смеситель стоит на бортике (иначе низ смесителя в плоскости бортика)
      // мойка-объект рисует свой смеситель на бортике — второй не нужен
      if (devices.some((f) => isSinkObject(f) && pointInPolygon({ x: f.x, y: f.y }, poly))) continue;
      const base = top;
      prisms.push({
        kind: 'countertop',
        pick,
        polygon: sq(m, 22),
        z0: base,
        z1: base + 280,
        color: '#a7adb4',
      });
      // излив — к центру мойки
      const tip = add(m, scale(e.out, 170));
      const w = scale(e.d, 12);
      prisms.push({
        kind: 'countertop',
        pick,
        polygon: [sub(m, w), add(m, w), add(tip, w), sub(tip, w)],
        z0: base + 250,
        z1: base + 272,
        color: '#a7adb4',
      });
    } else if (x.kind === 'hob') {
      if (occupied(poly, 'hob')) continue;
      const hw = scale(e.d, x.width / 2 + 15);
      const hd = scale(inward, x.depth / 2 + 15);
      const plate = [sub(sub(cen, hw), hd), sub(add(cen, hw), hd), add(add(cen, hw), hd), add(sub(cen, hw), hd)];
      prisms.push({
        kind: 'countertop',
        pick,
        polygon: plate,
        z0: top,
        z1: top + 6,
        color: '#17191c',
      });
      // конфорки: 4 (узкая «домино» — 2), кольца разного размера
      const cols = x.width < 400 ? 1 : 2;
      for (let i = 0; i < cols; i++)
        for (let j = 0; j < 2; j++) {
          const u = cols === 1 ? 0 : (i === 0 ? -1 : 1) * x.width * 0.24;
          const w = (j === 0 ? -1 : 1) * x.depth * 0.24;
          const m = add(add(cen, scale(e.d, u)), scale(inward, w));
          const r = (i + j) % 2 === 0 ? 85 : 65;
          for (const rr of [r, r * 0.55])
            lines.push({
              pick,
              points: Array.from({ length: 24 }, (_, k) => ({
                x: m.x + rr * Math.cos((k / 24) * Math.PI * 2),
                y: m.y + rr * Math.sin((k / 24) * Math.PI * 2),
                z: top + 7,
              })),
              color: '#7a7f86',
              closed: true,
            });
        }
    }
  }
}

type PushFn = (poly: Point[], z0: number, z1: number, p?: SolidPick, kind?: SolidKind, color?: string, opacity?: number) => void;

/**
 * Рама окна в 3D: коробка по контуру (60 мм), створки — своя рамка (50 мм) и ручка у края к середине окна (у балконной
 * двери — против петель). Плоскость — середина стены, как у стекла; без рамы стекло в откосе читалось как пустой проём.
 */
/** Ячейки окна в осях стены; у углового остекления крайние — до угловой стойки. */
function glazingCellsS(og: OpeningGeom): GlazingCellS[] {
  const total = og.s1 - og.s0;
  return windowCells(og.opening).map((c) => ({
    a: c.x0 < 0.5 && og.corner?.start ? og.corner.start.glassS : og.s0 + c.x0,
    b: c.x1 > total - 0.5 && og.corner?.end ? og.corner.end.glassS : og.s0 + c.x1,
    z0: c.z0,
    z1: c.z1,
    row: c.row,
    sash: c.sash,
    shtulp: c.shtulp,
  }));
}
interface GlazingCellS {
  a: number;
  b: number;
  z0: number;
  z1: number;
  row: string;
  sash: WindowSash;
  shtulp: boolean;
}

/**
 * Окно по ячейкам (21.12.2026): рама части блока s0..s1 × z0..z1, импосты и перекладины фрамуг (у штульпа — без стойки),
 * глухая — стекло в раме, открывающаяся — своя рама со стеклом и ручкой; открыто — поворотные внутрь, раздвижные сдвинуты.
 */
function glazingFrame(push: PushFn, base: Parameters<typeof wallPoint>[0], op: SolidPick, mid: number, s0: number, s1: number, z0: number, z1: number, all: GlazingCellS[], openIn: number): void {
  const WHITE = '#f4f5f7';
  const GLASS = '#9fd0f0';
  const boxAt = (at: ST, a: number, b: number, t0: number, t1: number, za: number, zb: number, color = WHITE, kind: SolidKind = 'wall', opc?: number) =>
    push(
      [at(a, t0), at(b, t0), at(b, t1), at(a, t1)].map((q) => wallPoint(base, q.s, q.t)),
      za,
      zb,
      op,
      kind,
      color,
      opc,
    );
  const box = (a: number, b: number, t0: number, t1: number, za: number, zb: number) => boxAt(KEEP, a, b, t0, t1, za, zb);
  const F = 60;
  const M = 35;
  const S = 50;
  const [T0, T1] = [mid - 35, mid + 35];
  box(s0, s0 + F, T0, T1, z0, z1);
  box(s1 - F, s1, T0, T1, z0, z1);
  box(s0 + F, s1 - F, T0, T1, z0, z0 + F);
  box(s0 + F, s1 - F, T0, T1, z1 - F, z1);
  const cells = all.map((c) => ({ ...c, a: Math.max(c.a, s0), b: Math.min(c.b, s1), z0: Math.max(c.z0, z0), z1: Math.min(c.z1, z1) })).filter((c) => c.b - c.a > 1 && c.z1 - c.z0 > 1);
  cells.forEach((c, i) => {
    const left = c.a <= s0 + 1;
    const right = c.b >= s1 - 1;
    const bottom = c.z0 <= z0 + 1;
    const top = c.z1 >= z1 - 1;
    const shtR = cells.some((d) => d !== c && d.row === c.row && d.shtulp && Math.abs(d.a - c.b) < 1);
    // стойка справа и перекладина сверху — каждая общая граница один раз
    if (!right && !shtR) box(c.b - M, c.b + M, T0, T1, c.z0, c.z1);
    if (!top) box(c.a, c.b, T0, T1, c.z1 - M, c.z1 + M);
    const ia = left ? c.a + F : c.shtulp ? c.a : c.a + M;
    const ib = right ? c.b - F : shtR ? c.b : c.b - M;
    const iz0 = bottom ? z0 + F : c.z0 + M;
    const iz1 = top ? z1 - F : c.z1 - M;
    if (ib - ia < 2 * S || iz1 - iz0 < 2 * S) return;
    const type = c.sash.type;
    if (!opens(type)) {
      boxAt(KEEP, ia, ib, mid - 12, mid + 12, iz0, iz1, GLASS, 'glass', 0.35);
      return;
    }
    const atStart = (c.sash.hinge ?? 'start') === 'start';
    let at: ST = KEEP;
    if (openIn && swingsIn(type)) at = turnST(atStart ? ia : ib, mid + openIn * 30, atStart ? 1 : -1, openIn, SASH_OPEN_DEG);
    if (type === 'slide') {
      // раздвижные — в двух полозьях; открыта — сдвинута на половину ширины туда, куда уезжает
      const lane = (i % 2 ? 1 : -1) * 18;
      const shift = openIn ? ((ib - ia) / 2) * (atStart ? -1 : 1) : 0;
      at = (s, t) => ({ s: s + shift, t: t + lane });
    }
    boxAt(at, ia, ia + S, mid - 30, mid + 30, iz0, iz1);
    boxAt(at, ib - S, ib, mid - 30, mid + 30, iz0, iz1);
    boxAt(at, ia + S, ib - S, mid - 30, mid + 30, iz0, iz0 + S);
    boxAt(at, ia + S, ib - S, mid - 30, mid + 30, iz1 - S, iz1);
    boxAt(at, ia + S, ib - S, mid - 12, mid + 12, iz0 + S, iz1 - S, GLASS, 'glass', 0.35);
    // ручка: у поворотных — против петель, у откидной — сверху посередине, у раздвижной — с отстающего края
    const tilt = type === 'tilt';
    const hx = tilt ? (ia + ib) / 2 : atStart ? ib - S / 2 : ia + S / 2;
    const hz = tilt ? iz1 - S / 2 : type === 'door' ? Math.min(iz1 - 150, 1000) : Math.min(iz1 - 150, iz0 + Math.max(300, (iz1 - iz0) / 2));
    const [hw, hh] = tilt ? [70, 12] : [12, 70];
    for (const [t0, t1] of [
      [mid + 30, mid + 70],
      [mid - 70, mid - 30],
    ])
      boxAt(at, hx - hw, hx + hw, t0, t1, hz - hh, hz + hh, '#d9dbde');
  });
}

function windowFrame(
  push: PushFn,
  base: Parameters<typeof wallPoint>[0],
  op: SolidPick,
  mid: number,
  s0: number,
  s1: number,
  z0: number,
  z1: number,
  n: number,
  hinge?: 'start' | 'end',
  openIn = 0,
): void {
  const WHITE = '#f4f5f7';
  const boxAt = (at: ST, a: number, b: number, t0: number, t1: number, za: number, zb: number, color = WHITE, kind: SolidKind = 'wall', opc?: number) =>
    push(
      [at(a, t0), at(b, t0), at(b, t1), at(a, t1)].map((q) => wallPoint(base, q.s, q.t)),
      za,
      zb,
      op,
      kind,
      color,
      opc,
    );
  const box = (a: number, b: number, t0: number, t1: number, za: number, zb: number, color = WHITE) => boxAt(KEEP, a, b, t0, t1, za, zb, color);
  const F = 60;
  const S = 50;
  box(s0, s0 + F, mid - 35, mid + 35, z0, z1);
  box(s1 - F, s1, mid - 35, mid + 35, z0, z1);
  box(s0 + F, s1 - F, mid - 35, mid + 35, z0, z0 + F);
  box(s0 + F, s1 - F, mid - 35, mid + 35, z1 - F, z1);
  const a0 = s0 + F;
  const w = (s1 - F - a0) / n;
  for (let k = 0; k < n; k++) {
    const a = a0 + w * k;
    const b = a + w;
    // импост между створками — во всю толщину рамы
    if (k > 0) box(a - 35, a + 35, mid - 35, mid + 35, z0 + F, z1 - F);
    const za = z0 + F;
    const zb = z1 - F;
    // ручка: у балконной двери — против петель, у окна — у края к середине окна; петли — у другого края
    const right = hinge ? hinge === 'start' : a + w / 2 < (s0 + s1) / 2;
    // открыта — поворот внутрь комнаты вокруг петли на внутренней грани створки
    const at = openIn ? turnST(right ? a : b, mid + openIn * 30, right ? 1 : -1, openIn, SASH_OPEN_DEG) : KEEP;
    boxAt(at, a, a + S, mid - 30, mid + 30, za, zb);
    boxAt(at, b - S, b, mid - 30, mid + 30, za, zb);
    boxAt(at, a + S, b - S, mid - 30, mid + 30, za, za + S);
    boxAt(at, a + S, b - S, mid - 30, mid + 30, zb - S, zb);
    boxAt(at, a + S, b - S, mid - 12, mid + 12, za + S, zb - S, '#9fd0f0', 'glass', 0.35);
    const hx = right ? b - S / 2 : a + S / 2;
    const hz = Math.min(zb - 150, za + Math.max(300, (zb - za) / 2));
    for (const [t0, t1] of [
      [mid + 30, mid + 70],
      [mid - 70, mid - 30],
    ])
      boxAt(at, hx - 12, hx + 12, t0, t1, hz - 70, hz + 70, '#d9dbde');
  }
}

/**
 * Дверь техники в нише открыта: «Открыть дверцы» у неё или у шкафа-хозяина. Посудомойка в модуле с общей распашной дверью
 * не открывается (дверь модуля — не на двери машины).
 */
function applianceDoorOpen(v: Variant, f: FurnitureItem, open?: OpenFor): boolean {
  if (!open || open.doorAngle <= 0) return false;
  const host = f.host ? v.furniture[f.host.cabinetId] : undefined;
  if (open.ids && !open.ids.has(f.id) && !(host && open.ids.has(host.id))) return false;
  return (host && cabinetOf(host)?.dishwasher?.front) !== 'common-door';
}

/**
 * Отдельностоящий холодильник: корпус, двери (холодильная сверху, морозильная снизу) с зазором и ручками против петель.
 * «Открыть дверцы» у него или у его обрамления — двери поворачиваются вокруг петель (та же геометрия, что в проверке открывания).
 */
function fridgeSolid(v: Variant, f: FurnitureItem, prisms: Prism[], open?: OpenFor): void {
  const host = f.host ? v.furniture[f.host.cabinetId] : undefined;
  const on = open && (!open.ids || open.ids.has(f.id) || (!!host && open.ids.has(host.id)));
  for (const { key, poly, z0, z1, color, opacity } of fridgeParts(f, fridgeHinge(host?.fridgeFit, f), on ? open!.doorAngle : 0))
    prisms.push({
      kind: 'furniture',
      pick: { kind: 'furniture', id: f.id, part: key },
      polygon: poly.map((q) => toWorld(f, q)),
      z0: f.elevation + z0,
      z1: f.elevation + z1,
      color,
      ...(opacity ? { opacity } : {}),
    });
}

/** Открыта ли дверца щита, шкафа или люка. */
function boxOpen(p: EngPoint, o?: OpenFor): BoxOpen {
  return { deg: o && (!o.ids || o.ids.has(p.id)) ? o.doorAngle : 0, noDoors: !!o?.hideFronts && (!o.hideIds || o.hideIds.has(p.id)) };
}
/** Выемки под утопленные шкафы и люки — как ниши в своих стенах. */
function boxHoles(v: Variant, layers: SceneOptions['layers']): Opening[] {
  return Object.values(v.points ?? {}).flatMap((p) => {
    const b = isBox(p.type) && p.recess && p.host && !p.host.reveal && layers[pointLayer(p)].visible ? pointBody(p) : null;
    if (!b || nicheOf(v, p)) return [];
    const [z0, z1] = [Math.max(0, p.height + b.z0), p.height + b.z0 + b.h];
    return [
      {
        ...defaultNiche(),
        id: `eng-${p.id}`,
        wallId: p.host!.wallId,
        offset: p.host!.offset,
        width: b.w,
        height: z1 - z0,
        sill: z0,
        cut: { kind: 'recess' as const, side: p.host!.side, depth: p.recess! },
      },
    ];
  });
}
/** Короб с выемками под люки: выше и ниже люка — целиком. */
function boxWithHatches(v: Variant, box: DuctBox, z0: number, z1: number, layers: SceneOptions['layers']): { polygon: Point[]; holes?: Point[][]; z0: number; z1: number }[] {
  const poly = boxPolygon(box);
  const cuts = Object.values(v.points ?? {}).flatMap((p) => {
    const b = p.onBox?.id === box.id && p.recess && layers[pointLayer(p)].visible ? pointBody(p) : null;
    if (!b) return [];
    const a = (p.rotation * Math.PI) / 180;
    const at = (x: number, y: number) => ({ x: p.x + Math.cos(a) * x - Math.sin(a) * y, y: p.y + Math.sin(a) * x + Math.cos(a) * y });
    return [{ poly: [at(-b.w / 2, -p.recess!), at(b.w / 2, -p.recess!), at(b.w / 2, 5), at(-b.w / 2, 5)], a: p.height + b.z0, b: p.height + b.z0 + b.h }];
  });
  if (!cuts.length) return [{ polygon: poly, z0, z1 }];
  const zs = [...new Set([z0, z1, ...cuts.flatMap((c) => [c.a, c.b])].filter((z) => z >= z0 && z <= z1))].sort((a, b) => a - b);
  return zs.slice(1).flatMap((top, i) => {
    const low = zs[i];
    if (top - low < 0.5) return [];
    const mine = cuts.filter((c) => c.a < top - 0.1 && c.b > low + 0.1);
    if (!mine.length) return [{ polygon: poly, z0: low, z1: top }];
    return polygonClipping
      .difference([ring(poly)], ...mine.map((c) => [ring(c.poly)]))
      .map(([outer, ...holes]) => ({ polygon: toPts(outer), ...(holes.length ? { holes: holes.map(toPts) } : {}), z0: low, z1: top }));
  });
}
/** Место дверцы на стороне стены — в осях её отделки. */
function finishHole(v: Variant, p: EngPoint, fr: { a: Point; axis: Point }): Point[] {
  const b = pointBody(p)!;
  const x = dot(sub(pointPos(v, p), fr.a), fr.axis);
  const [z0, z1] = [p.height + b.z0, p.height + b.z0 + b.h];
  return [
    { x: x - b.w / 2, y: z0 },
    { x: x + b.w / 2, y: z0 },
    { x: x + b.w / 2, y: z1 },
    { x: x - b.w / 2, y: z1 },
  ];
}
/** Чем отделана стена (или короб) вокруг скрытой дверцы. */
function wallLookAt(v: Variant, p: EngPoint, mats?: Pick<Project, 'materials'>): { color: string; finish?: FinishMaterial } {
  if (p.onBox) return { color: '#d6d3cd' };
  const w = p.host ? v.walls[p.host.wallId] : undefined;
  if (w && mats)
    for (const pc of wallPieces(v).values()) {
      const fin = pc.frame.wallId === w.id && pc.frame.side === p.host!.side ? v.finishes.walls[pc.finishId] : undefined;
      const x = dot(sub(pointPos(v, p), pc.frame.a), pc.frame.axis);
      if (!fin || !pc.polys.some(([outer]) => pointInPolygon({ x, y: p.height }, outer))) continue;
      const m = getMaterial(mats, fin.materialId);
      return { color: fin.color ?? m?.color ?? '#e8e4dc', ...(m ? { finish: m } : {}) };
    }
  return { color: w?.kind === 'bearing' ? '#cfd2d6' : '#e4e6e9' };
}

/** Толщина слоя отделки стены в 3D (только для вида), мм. */
const WALL_FINISH_T = 4;
const CEILING_T = 8;

/**
 * Отделка стен — тонкие полосы на грани стороны (обои, краска, плитка, панели, фартук; проёмы вырезаны), вид — как у стены
 * (скрытые / прозрачные стены — и отделка так же). Потолок — основной уровень и зоны (короб ниже на drop), вид «потолок»: его
 * показывает 3D только изнутри комнаты или по кнопке «Потолок».
 */
function finishSolids(v: Variant, mats: Pick<Project, 'materials'>, prisms: Prism[], seams: { x: number; y: number; z: number }[]): void {
  const geom = getDerived(v).geom;
  const boxed = Object.values(v.points ?? {}).filter((p) => isBox(p.type) && p.host && !p.host.reveal && p.recess);
  for (const pc of wallPieces(v).values()) {
    const w = v.finishes.walls[pc.finishId];
    const g = geom.walls.get(pc.frame.wallId);
    if (!w || !g) continue;
    const face = pc.frame.side === 'min' ? g.minFace : g.maxFace;
    const nIn = pc.frame.side === 'max' ? perp(pc.frame.axis) : scale(perp(pc.frame.axis), -1);
    const t0 = dot(sub(face[0], pc.frame.a), pc.frame.axis);
    const at = (t: number, off: number) => add(add(face[0], scale(pc.frame.axis, t - t0)), scale(nIn, off));
    const wm = getMaterial(mats, w.materialId);
    const color = w.color ?? wm?.color ?? '#e8e4dc';
    // плитка с раскладкой (geometry/wallLayout.ts): рисунок без своих швов, швы — настоящие, на лицевой плоскости
    const tiles = wallLayoutOf(v, mats, w.id);
    if (tiles) {
      for (const e of tiles.elements)
        for (let i = 0; i < e.poly.length; i++) {
          const a = e.poly[i];
          const b = e.poly[(i + 1) % e.poly.length];
          const pa = at(a.x, WALL_FINISH_T + 0.6);
          const pb = at(b.x, WALL_FINISH_T + 0.6);
          seams.push({ x: pa.x, y: pa.y, z: a.y }, { x: pb.x, y: pb.y, z: b.y });
        }
    }
    // под дверцами утопленных шкафов и люков отделки нет — у скрытой дверцы она на самой дверце
    const holes = boxed.filter((q) => q.host!.wallId === pc.frame.wallId && q.host!.side === pc.frame.side).map((q) => finishHole(v, q, pc.frame));
    const polys = holes.length ? polygonClipping.difference(pc.polys.map((p) => p.map(ring)) as MultiPolygon, ...holes.map((q) => [[ring(q)]] as MultiPolygon)).map((p) => p.map(toPts)) : pc.polys;
    for (const poly of polys)
      for (const b of wallBands(poly))
        prisms.push({
          kind: 'wall',
          pick: { kind: 'walls', id: pc.frame.wallId },
          polygon: [at(b.x0, 0.5), at(b.x1, 0.5), at(b.x1, WALL_FINISH_T), at(b.x0, WALL_FINISH_T)],
          z0: b.y0,
          z1: b.y1,
          color,
          finish: wm,
          noEdges: true,
          ...(tiles ? { laid: true } : {}),
        });
  }
  // плинтус: планка по контуру покрытия пола, в проёмах разрыв (материал — цвет, ширина — высота планки)
  const pieces = floorPieces(v);
  const ref = mainLevel(pieces);
  for (const f of Object.values(v.finishes.floors)) {
    const pc = pieces.find((x) => x.finishId === f.id);
    if (!pc || f.skirting?.off) continue;
    const sm = getMaterial(mats, f.skirting?.materialId);
    const h = sm?.width && sm.width < 300 ? sm.width : SKIRTING_H;
    const t = sm?.thickness ?? SKIRTING_T;
    const z = pc.level - ref;
    const pick: SolidPick = { kind: 'room', point: pc.room.labelPoint };
    for (const r of skirtingRuns(v, f))
      prisms.push({
        kind: 'floor',
        pick,
        polygon: [r.a, r.b, add(r.b, scale(r.inward, t)), add(r.a, scale(r.inward, t))],
        z0: z,
        z1: z + h,
        color: sm?.color ?? '#f2f0ec',
      });
  }
}

/** Потолки: с отделкой — цветом материала; mats null или нет отделки — только там, где задана своя высота или перепад («Проектирование»). */
function ceilingSolids(v: Variant, mats: Pick<Project, 'materials'> | null, prisms: Prism[]): void {
  const done = new Set<Id>(mats ? Object.values(v.finishes.ceilings).map((c) => c.labelId) : []);
  const bare = getDerived(v)
    .rooms.filter((r) => r.labelId && !done.has(r.labelId) && (ownCeiling(v, r.labelId) !== undefined || levelPieces(v).some((x) => x.zone.surface === 'ceiling' && x.room.key === r.key)))
    .map((r): CeilingFinish => ({ id: `bare-${r.labelId}`, labelId: r.labelId!, height: ownCeiling(v, r.labelId) }));
  for (const c of [...(mats ? Object.values(v.finishes.ceilings) : []), ...bare]) {
    const info = ceilingInfo(v, c);
    if (!info) continue;
    const pick: SolidPick = { kind: 'room', point: info.room.labelPoint };
    const cm = mats ? getMaterial(mats, c.materialId) : undefined;
    const base = c.color ?? cm?.color ?? '#f4f4f2';
    for (const [outer, ...holes] of info.main.polys)
      if (outer.length >= 3) prisms.push({ kind: 'ceiling', pick, polygon: outer, holes, z0: info.height - CEILING_T, z1: info.height, color: base, finish: cm });
    for (const z of info.zones) {
      const color = z.zone.color ?? (mats ? getMaterial(mats, z.zone.materialId)?.color : undefined) ?? base;
      for (const [outer, ...holes] of z.polys)
        if (outer.length >= 3) prisms.push({ kind: 'ceiling', pick, polygon: outer, holes, z0: Math.min(info.height - CEILING_T, z.height), z1: info.height, color });
    }
  }
}

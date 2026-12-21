import { windowCorners } from './walls/windowCorner';
import { frontConflicts } from './kitchen/frontConflicts';
import { gadgetIssues } from './furniture/gadgetChecks';
import { holeIssues } from './walls/openingProfile';
import { openingGeom } from './walls/openings';
import { kitchenIssues } from './kitchen/kitchenChecks';
import { DEFAULT_ROOM_NAME, detectRoomType, roomType, type RoomTypeId } from '../model/roomTypes';
import { cabinetIssues } from './furniture/cabinetChecks';
import { countertopIssues } from './kitchen/countertopBuild';
import { mechanismIssues } from './kitchen/mechanismChecks';
import { floorIssues, type FinishIssue } from './finish/floorFinish';
import { heightIssues } from './walls/levels';
import { layoutIssues } from './finish/floorLayout';
import type { Id, Point, Project, ProjectSettings, Variant } from '../model/types';
import { boxArea, boxOnFloor, boxPolygon } from './walls/boxes';
import { checkPlan, DEFAULT_HEIGHT, type PassageRule, type PlanWarning } from './furniture/clearance';
import { computeWallGeometry, type WallGeometry } from './walls/joints';
import { centroid, pointInPolygon } from './polygon';
import { findRooms, roomAt, wallRoomSides, type Room } from './walls/rooms';
import { findZones } from './walls/zones';
import { diagnose, type Diagnostic } from './walls/diagnostics';
import { dist } from './vec';
import { drainIssues } from './eng/drainSlope';
import { pointPos } from '../model/eng';

/** Зона комнаты с названием (метка — variant.zoneLabels). */
export interface NamedZone {
  key: string;
  labelId: Id | null;
  name: string;
  /** Чистовая площадь, мм² (короба вычтены). */
  area: number;
  contour: Room['contour'];
  holes: Room['holes'];
  labelPoint: Room['labelPoint'];
  /** Грани стен и границ зоны, обращённые в неё. */
  sides: Room['sides'];
  refPolygon: Room['refPolygon'];
  perimeter: number;
  floor?: string;
}

export interface NamedRoom extends Room {
  labelId: Id | null;
  name: string;
  type: RoomTypeId;
  color: string;
  /** Метка основной комнаты, если эта «входит в состав». */
  partOf: Id | null;
  /** Номер по списку: «2», а для части — «2а». */
  number: string;
  /** «2. Спальня» */
  displayName: string;
  /** Площадь вместе с частями (для основной комнаты). */
  totalArea: number;
  /** Площадь коробов, вычтенная из комнаты. */
  boxesArea: number;
  /** Зоны внутри комнаты (пусто — комната не поделена). Сумма площадей зон = площадь комнаты. */
  zones: NamedZone[];
}

export interface Derived {
  geom: WallGeometry;
  /** Комнаты в порядке списка (части — сразу после основной). */
  rooms: NamedRoom[];
  totalArea: number;
  roomSides: Map<Id, { min: boolean; max: boolean }>;
}

export type RoomSort = ProjectSettings['roomSort'];

const cache = new WeakMap<Variant, Map<RoomSort, Derived>>();
/**
 * Второй уровень: варианты с теми же стенами, узлами, коробами и метками (пробные расстановки мебели мастера кухни, предпросмотр)
 * берут готовую геометрию — производная от мебели не зависит.
 */
interface ShapeEntry {
  nodes: Variant['nodes'];
  boxes: Variant['boxes'];
  roomLabels: Variant['roomLabels'];
  zoneLabels: Variant['zoneLabels'];
  roomOrder: Variant['roomOrder'];
  bySort: Map<RoomSort, Derived>;
}
const shapeCache = new WeakMap<object, ShapeEntry>();
/** По каким проёмам посчитано угловое остекление результата. */
const cornersFrom = new WeakMap<Derived, object>();
const sameShape = (e: ShapeEntry, v: Variant) => e.nodes === v.nodes && e.boxes === v.boxes && e.roomLabels === v.roomLabels && e.zoneLabels === v.zoneLabels && e.roomOrder === v.roomOrder;
const warningsCache = new WeakMap<Variant, { key: string; materials: unknown; list: PlanWarning[] }>();

/** Предупреждения о проходах и зонах открывания (кэш по варианту и минимуму прохода). */
export function getWarnings(v: Variant, rule: PassageRule, materials: Project['materials'] = {}): PlanWarning[] {
  const key = `${rule.comfort}/${rule.min}/${rule.head}/${rule.route ? `${rule.route.defaultHeight}/${rule.route.routeCeilingGap}/${rule.route.routeFloorLevel}` : ''}`;
  const hit = warningsCache.get(v);
  if (hit && hit.key === key && hit.materials === materials) return hit.list;
  const list = [
    ...checkPlan(v, getDerived(v).geom, rule),
    ...diagnose(v).map(diagWarning),
    ...floorIssues(v, { materials }).map(finishWarning),
    ...heightIssues(v).map(finishWarning),
    ...layoutIssues(v, { materials }).map(finishWarning),
    ...cabinetIssues(v),
    ...kitchenIssues(v),
    ...frontConflicts(v),
    ...gadgetIssues(v),
    ...mechanismIssues(v, getDerived(v).geom),
    ...holeIssues(v).map((h): PlanWarning => ({ key: h.key, kind: 'window', message: h.message, level: h.level, furnitureIds: [], openingId: h.openingId, polygon: holeCut(v, h.openingId) })),
    ...countertopIssues(v).map((c): PlanWarning => ({ key: c.key, kind: 'cabinet', message: c.text, level: 'note', furnitureIds: c.ids, polygon: c.polygon })),
    ...(rule.route ? drainIssues(v, rule.route).map((d) => drainWarning(v, d)) : []),
  ];
  warningsCache.set(v, { key, materials, list });
  return list;
}

/** Уклон канализации в списке ⚠: треугольник — у слива. */
function drainWarning(v: Variant, d: ReturnType<typeof drainIssues>[number]): PlanWarning {
  const p = d.ids[0] ? v.points[d.ids[0]] : undefined;
  const at = p ? pointPos(v, p) : null;
  return {
    key: d.key,
    kind: 'eng',
    message: d.message,
    level: d.level,
    furnitureIds: [],
    line: at
      ? [
          { x: at.x, y: at.y },
          { x: at.x, y: at.y },
        ]
      : undefined,
  };
}

/** Место отверстия на плане (вырез в стене). */
function holeCut(v: Variant, id: string) {
  const o = v.openings[id];
  return o ? openingGeom(getDerived(v).geom, o)?.cut : undefined;
}

/** Отделка (перепады пола, тёплый пол) в списке ⚠. */
function finishWarning(f: FinishIssue): PlanWarning {
  const r = 250;
  return {
    key: f.key,
    kind: 'finish',
    message: f.message,
    furnitureIds: [],
    level: f.level,
    openingId: f.openingId,
    ...(f.rooms ? { rooms: f.rooms } : {}),
    polygon: [
      { x: f.at.x - r, y: f.at.y - r },
      { x: f.at.x + r, y: f.at.y - r },
      { x: f.at.x + r, y: f.at.y + r },
      { x: f.at.x - r, y: f.at.y + r },
    ],
  };
}

/** Диагностика стен в списке ⚠: замечание с местом на плане. */
function diagWarning(d: Diagnostic): PlanWarning {
  const r = 150;
  const box = [
    { x: d.at.x - r, y: d.at.y - r },
    { x: d.at.x + r, y: d.at.y - r },
    { x: d.at.x + r, y: d.at.y + r },
    { x: d.at.x - r, y: d.at.y + r },
  ];
  return {
    key: d.key,
    kind: 'geometry',
    message: d.message,
    furnitureIds: [],
    level: 'note',
    polygon: box,
    ...(d.target && dist(d.at, d.target) > 0.5 ? { line: [d.at, d.target] as [Point, Point] } : {}),
    diag: d,
  };
}

/** Правило прохода из настроек проекта. */
export const passageRule = (
  s: Pick<ProjectSettings, 'passageComfort' | 'passageMin'> & Partial<Pick<ProjectSettings, 'userHeights' | 'headMargin' | 'defaultHeight' | 'routeCeilingGap' | 'routeFloorLevel'>>,
): PassageRule => ({
  comfort: s.passageComfort,
  min: s.passageMin,
  // высоты прокладки трасс — для уклона канализации
  route:
    s.defaultHeight !== undefined && s.routeCeilingGap !== undefined && s.routeFloorLevel !== undefined
      ? { defaultHeight: s.defaultHeight, routeCeilingGap: s.routeCeilingGap, routeFloorLevel: s.routeFloorLevel }
      : undefined,
  // граница «над головой»: самый высокий жилец (не задан — 180 см) + запас
  tallest: Math.max(0, ...(s.userHeights ?? [])) || DEFAULT_HEIGHT,
  head: (Math.max(0, ...(s.userHeights ?? [])) || DEFAULT_HEIGHT) + (s.headMargin ?? 10),
});

const LETTERS = 'абвгдежзик';
export const DEFAULT_ZONE_NAME = 'Зона';

/**
 * Производная геометрия варианта (стыки, комнаты с названиями, типами и номерами).
 * Кэшируется по ссылке — модель неизменяемая.
 */
export function getDerived(v: Variant, sort: RoomSort = 'manual'): Derived {
  let bySort = cache.get(v);
  const hit = bySort?.get(sort);
  if (hit) return hit;
  const shared = shapeCache.get(v.walls);
  let reuse = shared && sameShape(shared, v) ? shared.bySort.get(sort) : undefined;
  // те же стены, другие окна — пересчитать только угловое остекление
  if (reuse && cornersFrom.get(reuse) !== v.openings) {
    const geom2 = { ...reuse.geom };
    geom2.windowCorners = windowCorners(v, geom2);
    reuse = { ...reuse, geom: geom2 };
    cornersFrom.set(reuse, v.openings);
    if (!bySort) cache.set(v, (bySort = new Map()));
    bySort.set(sort, reuse);
    return reuse;
  }
  if (reuse) {
    if (!bySort) cache.set(v, (bySort = new Map()));
    bySort.set(sort, reuse);
    return reuse;
  }

  const geom = computeWallGeometry(v);
  const rooms = findRooms(v, geom);
  const named: NamedRoom[] = rooms.map((r) => ({
    ...r,
    labelId: null,
    name: DEFAULT_ROOM_NAME,
    type: 'other',
    color: roomType('other').color,
    partOf: null,
    number: '',
    displayName: '',
    totalArea: 0,
    boxesArea: 0,
    zones: [],
  }));

  // зоны: названия по меткам, площадь без коробов
  const zones = findZones(v, geom, rooms);
  const zoneLabels = Object.values(v.zoneLabels ?? {});
  const claimedZones = new Set<string>();
  for (const z of zones) {
    const owner = named.find((r) => r.key === z.roomKey);
    if (!owner) continue;
    const label = zoneLabels.find((l) => !claimedZones.has(l.id) && roomAt([z], l.anchor));
    if (label) claimedZones.add(label.id);
    owner.zones.push({
      key: z.key,
      labelId: label?.id ?? null,
      name: label?.name ?? DEFAULT_ZONE_NAME,
      area: z.area,
      contour: z.contour,
      holes: z.holes,
      labelPoint: z.labelPoint,
      sides: z.sides,
      refPolygon: z.refPolygon,
      perimeter: z.perimeter,
      ...(label?.floor ? { floor: label.floor } : {}),
    });
  }
  for (const b of Object.values(v.boxes ?? {}).filter(boxOnFloor)) {
    const c = centroid(boxPolygon(b));
    for (const r of named) for (const z of r.zones) if (pointInPolygon(c, z.contour)) z.area = Math.max(0, z.area - boxArea(b));
  }
  for (const r of named) r.zones.sort((a, b) => a.labelPoint.y - b.labelPoint.y || a.labelPoint.x - b.labelPoint.x);

  for (const label of Object.values(v.roomLabels)) {
    const r = roomAt(named, label.anchor) as NamedRoom | null;
    if (r && r.labelId === null) {
      r.labelId = label.id;
      r.name = label.name;
      r.type = label.type ?? detectRoomType(label.name) ?? 'other';
      r.partOf = label.partOf ?? null;
    }
  }

  // Короба вычитаются из площади комнаты, в которой стоят.
  for (const b of Object.values(v.boxes ?? {}).filter(boxOnFloor)) {
    const r = roomAt(named, centroid(boxPolygon(b))) as NamedRoom | null;
    if (r) {
      const a = boxArea(b);
      r.boxesArea += a;
      r.area = Math.max(0, r.area - a);
    }
  }

  for (const r of named) r.color = roomType(r.type).color;

  // Основная комната для части должна существовать среди найденных.
  const byLabel = new Map(named.filter((r) => r.labelId).map((r) => [r.labelId!, r]));
  for (const r of named) if (r.partOf && (!byLabel.has(r.partOf) || r.partOf === r.labelId)) r.partOf = null;

  const ordered = orderRooms(named, v.roomOrder ?? [], sort);
  const mains = ordered.filter((r) => !r.partOf);
  const list: NamedRoom[] = [];
  mains.forEach((m, i) => {
    m.number = String(i + 1);
    m.displayName = `${m.number}. ${m.name}`;
    const parts = ordered.filter((r) => r.partOf && r.partOf === m.labelId);
    m.totalArea = m.area + parts.reduce((s, p) => s + p.area, 0);
    list.push(m);
    parts.forEach((p, j) => {
      p.number = `${m.number}${LETTERS[j] ?? j + 1}`;
      p.displayName = `${p.number}. ${p.name}`;
      p.totalArea = p.area;
      list.push(p);
    });
  });

  const roomSides = wallRoomSides(named);
  geom.roomSides = roomSides;
  // угловое остекление — после сторон комнат (место рамы в толще стены)
  geom.windowCorners = windowCorners(v, geom);
  const cornersOpenings = v.openings;
  const result: Derived = {
    geom,
    rooms: list,
    totalArea: named.reduce((s, r) => s + r.area, 0),
    roomSides,
  };
  if (!bySort) {
    bySort = new Map();
    cache.set(v, bySort);
  }
  bySort.set(sort, result);
  cornersFrom.set(result, cornersOpenings);
  const entry = shapeCache.get(v.walls);
  if (entry && sameShape(entry, v)) entry.bySort.set(sort, result);
  else shapeCache.set(v.walls, { nodes: v.nodes, boxes: v.boxes, roomLabels: v.roomLabels, zoneLabels: v.zoneLabels, roomOrder: v.roomOrder, bySort: new Map([[sort, result]]) });
  return result;
}

/** Порядок: вручную (по roomOrder, новые — в конце сверху вниз), по названию или по площади. */
function orderRooms(rooms: NamedRoom[], order: Id[], sort: RoomSort): NamedRoom[] {
  const pos = (r: NamedRoom) => {
    const i = r.labelId ? order.indexOf(r.labelId) : -1;
    return i < 0 ? Infinity : i;
  };
  const byPosition = (a: NamedRoom, b: NamedRoom) => a.labelPoint.y - b.labelPoint.y || a.labelPoint.x - b.labelPoint.x;
  const copy = [...rooms];
  if (sort === 'name') copy.sort((a, b) => a.name.localeCompare(b.name, 'uk') || byPosition(a, b));
  else if (sort === 'area') copy.sort((a, b) => b.area - a.area);
  else copy.sort((a, b) => pos(a) - pos(b) || byPosition(a, b));
  return copy;
}

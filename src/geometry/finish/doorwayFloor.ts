// Пол в проёмах (11.12.2026): полоса в толщине стены под дверью, проходом, балконной дверью, отверстием до пола —
// раньше там было пусто (пол комнаты — только по её чистовому контуру). Полоса делится под закрытым полотном (14.12.2026, `leafLine`;
// проход без двери — посередине): каждая часть —
// пол своей комнаты (покрытие и отметка, нет покрытия — цвет типа комнаты). Без React и Konva.
import type { Id, Point, Variant } from '../../model/types';
import { getDerived, type NamedRoom } from '../derived';
import { floorPieces, type FloorPiece } from './floorFinish';
import { openingGeom, wallPoint, type OpeningGeom, type OpeningPart } from '../walls/openings';
import { doorMechanism } from '../walls/doors';
import { openingOutline, spansAt } from '../walls/openingProfile';
import { pointInPolygon } from '../polygon';
import { autoGroup } from './floorSeams';

/**
 * Одна сетка у двух покрытий (14.12.2026): тот же материал и та же отметка, и — без раскладки у обоих, одно полотно или общая сетка соседей.
 * Тогда в проёме между ними нет шва: плитка идёт насквозь, как будто стены нет.
 */
export function sameFloorGrid(v: Variant, a: FloorPiece | undefined, b: FloorPiece | undefined): boolean {
  if (!a || !b) return false;
  if (a.finishId === b.finishId) return true;
  const fa = v.finishes.floors[a.finishId];
  const fb = v.finishes.floors[b.finishId];
  if (!fa || !fb || !fa.materialId || fa.materialId !== fb.materialId) return false;
  // единое полотно — сквозь проём и при небольшом перепаде (ванная на 2 мм выше из-за гидроизоляции): плитка та же, шва нет
  const master = (x: typeof fa) => x.layout?.canvasId ?? x.id;
  if (fa.layout && fb.layout && fa.layout.canvasId && master(fa) === master(fb) && Math.abs(a.level - b.level) <= 5) return true;
  if (Math.abs(a.level - b.level) > 0.5) return false;
  if (!fa.layout && !fb.layout) return true;
  if (!fa.layout || !fb.layout) return false;
  return autoGroup(v, fa.id).some((x) => x.id === fb.id);
}

export interface DoorwayStrip {
  openingId: Id;
  /** Половина полосы со стороны комнаты room. */
  polygon: Point[];
  room: NamedRoom;
  /** Покрытие пола комнаты у проёма (нет — пол комнаты без отделки). */
  piece?: FloorPiece;
}

/** Самая дальняя проверка от грани стены (пара совпавших стен толще), мм. */
const REACH = 1200;
const STEP = 20;

const inPoly = (p: Point, rings: Point[][]) => pointInPolygon(p, rings[0]) && !rings.slice(1).some((h) => pointInPolygon(p, h));
const roomAt = (rooms: NamedRoom[], p: Point) => rooms.find((r) => inPoly(p, [r.contour, ...(r.holes ?? [])]));

/**
 * Где стоит закрытое полотно (t по нормали стены) — там стык покрытий двух комнат (решение 14.12.2026).
 * Так же, как полотно в 3D (solids): коробка и полотно — посередине толщины стены (вариант «Б», 14.12.2026), в т.ч. пенал и балконная дверь;
 * раздвижная — снаружи стены на стороне swing (стык — у этой грани). Нет полотна — undefined. Кусок пола в проёме — прямоугольник по откосам.
 */
export function leafLine(og: OpeningGeom, kind: OpeningPart['kind'], span: [number, number] = [og.oMin, og.oMax]): number | undefined {
  const o = og.opening;
  if (kind !== 'door') return undefined;
  if (og.block) return (og.block[0] + og.block[1]) / 2;
  // середина всей толщины проёма — от комнаты до комнаты (пара совпавших стен — обе)
  const mid = (span[0] + span[1]) / 2;
  if (o.kind !== 'window' && doorMechanism(o) === 'sliding') {
    const face = o.swing === 'max' ? og.oMax : og.oMin;
    const sgn = o.swing === 'max' ? -1 : 1;
    return face - sgn * 30;
  }
  return mid;
}

/** Участки проёма вдоль стены, где он доходит до пола (и где стоит полотно). */
function floorSpans(og: OpeningGeom): { s0: number; s1: number; kind: OpeningPart['kind'] }[] {
  const o = og.opening;
  if (o.kind === 'hole') {
    if (o.cut?.kind === 'recess') return [];
    const ys = openingOutline(o).map((p) => p.y);
    return Math.min(...ys) <= 1 ? [{ s0: og.s0, s1: og.s1, kind: 'hole' }] : [];
  }
  return og.parts.filter((p) => p.kind !== 'window').map((p) => ({ s0: p.s0, s1: p.s1, kind: p.kind }));
}

/**
 * Край комнаты по нормали от грани стены: t (в осях стены), где начинается комната, и сама комната.
 * Идём наружу шагами, затем уточняем делением пополам до 0,2 мм.
 */
function roomEdge(og: OpeningGeom, rooms: NamedRoom[], s: number, from: number, sign: 1 | -1): { t: number; room: NamedRoom } | null {
  let prev = from;
  for (let k = STEP; k <= REACH; k += STEP) {
    const t = from + sign * k;
    const room = roomAt(rooms, wallPoint(og, s, t));
    if (!room) {
      prev = t;
      continue;
    }
    let lo = prev;
    let hi = t;
    while (Math.abs(hi - lo) > 0.2) {
      const mid = (lo + hi) / 2;
      if (roomAt(rooms, wallPoint(og, s, mid)) === room) hi = mid;
      else lo = mid;
    }
    return { t: hi, room };
  }
  return null;
}

/** Вся толщина проёма в точке s: от края комнаты с одной стороны до края с другой (нет комнаты — грань своей стены). */
export function doorwaySpan(rooms: NamedRoom[], og: OpeningGeom, s: number): [number, number] {
  const a = roomEdge(og, rooms, s, og.oMin, -1);
  const b = roomEdge(og, rooms, s, og.oMax, 1);
  return [a ? a.t : og.oMin, b ? b.t : og.oMax];
}

const rect = (og: OpeningGeom, s0: number, s1: number, t0: number, t1: number): Point[] => [wallPoint(og, s0, t0), wallPoint(og, s1, t0), wallPoint(og, s1, t1), wallPoint(og, s0, t1)];

/** Полосы пола в проёмах варианта (по половине на каждую комнату; одна комната — вся полоса её). */
export function doorwayStrips(v: Variant): DoorwayStrip[] {
  const d = getDerived(v);
  const rooms = d.rooms;
  const pieces = floorPieces(v);
  const pieceAt = (p: Point, room: NamedRoom) => pieces.find((pc) => pc.room.key === room.key && pc.polys.some((poly) => inPoly(p, poly)));
  const out: DoorwayStrip[] = [];
  for (const o of Object.values(v.openings)) {
    const og = openingGeom(d.geom, o);
    if (!og) continue;
    // ниша от пола (22.12.2026): пол комнаты заходит в неё до задней стенки, а не обрывается у стены
    if (o.kind === 'hole' && o.cut?.kind === 'recess') {
      const max = o.cut.side === 'max';
      const at = Math.min(...openingOutline(o).map((p) => p.y)) <= 1 ? spansAt(openingOutline(o), 2) : [];
      for (const [x0, x1] of at) {
        if (x1 - x0 < 1) continue;
        const s = og.s0 + (x0 + x1) / 2;
        const e = roomEdge(og, rooms, s, max ? og.oMax : og.oMin, max ? 1 : -1);
        if (!e) continue;
        const back = max ? og.oMax - o.cut.depth : og.oMin + o.cut.depth;
        out.push({
          openingId: o.id,
          polygon: rect(og, og.s0 + x0, og.s0 + x1, Math.min(back, e.t), Math.max(back, e.t)),
          room: e.room,
          piece: pieceAt(wallPoint(og, s, e.t + (max ? 5 : -5)), e.room),
        });
      }
      continue;
    }
    for (const { s0, s1, kind } of floorSpans(og)) {
      if (s1 - s0 < 1) continue;
      const s = (s0 + s1) / 2;
      const a = roomEdge(og, rooms, s, og.oMin, -1);
      const b = roomEdge(og, rooms, s, og.oMax, 1);
      if (!a && !b) continue;
      // полоса от края комнаты A до края комнаты B (нет комнаты с одной стороны — до наружной грани стены)
      const t0 = a ? a.t : og.oMin;
      const t1 = b ? b.t : og.oMax;
      if (t1 - t0 < 1) continue;
      const leaf = leafLine(og, kind, [t0, t1]);
      const halves: { room: NamedRoom; lo: number; hi: number; probe: number }[] = [];
      const pa = a ? pieceAt(wallPoint(og, s, t0 - 5), a.room) : undefined;
      const pb = b ? pieceAt(wallPoint(og, s, t1 + 5), b.room) : undefined;
      if (a && b && a.room.key !== b.room.key && sameFloorGrid(v, pa, pb)) {
        // одно полотно / общая сетка: шва на пороге нет — вся полоса одним куском (раскладка — та же сетка)
        out.push({ openingId: o.id, polygon: rect(og, s0, s1, t0, t1), room: a.room, piece: pa });
        continue;
      }
      if (a && b && a.room.key !== b.room.key) {
        // стык — под закрытым полотном; проход без двери — посередине
        const mid = leaf === undefined ? (t0 + t1) / 2 : Math.min(t1, Math.max(t0, leaf));
        if (mid - t0 >= 1) halves.push({ room: a.room, lo: t0, hi: mid, probe: t0 - 5 });
        if (t1 - mid >= 1) halves.push({ room: b.room, lo: mid, hi: t1, probe: t1 + 5 });
      } else {
        const side = (a ?? b)!;
        halves.push({ room: side.room, lo: t0, hi: t1, probe: side === a ? t0 - 5 : t1 + 5 });
      }
      for (const h of halves) out.push({ openingId: o.id, polygon: rect(og, s0, s1, h.lo, h.hi), room: h.room, piece: pieceAt(wallPoint(og, s, h.probe), h.room) });
    }
  }
  return out;
}

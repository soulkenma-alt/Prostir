import type { DoorLeafStyle, DoorType, Opening, Point } from '../../model/types';
import { doorSwing, leafFace, wallPoint, type OpeningGeom, type OpeningPart } from './openings';
import { add, scale } from '../vec';
import { secondDoor } from './secondDoor';

/** Механизмы открывания (тип двери). */
export const DOOR_TYPES: { id: DoorType; label: string }[] = [
  { id: 'single', label: 'Распашная' },
  { id: 'double', label: 'Двустворчатая' },
  { id: 'sliding', label: 'Раздвижная' },
  { id: 'pocket', label: 'Пенал (в стену)' },
  { id: 'folding', label: 'Складная' },
  { id: 'pendulum', label: 'Маятниковая' },
  { id: 'balcony', label: 'Балконная' },
  { id: 'balconyDouble', label: 'Балконная двустворчатая (французская)' },
];

/** Вид полотна. */
export const DOOR_STYLES: { id: DoorLeafStyle; label: string }[] = [
  { id: 'solid', label: 'Обычная' },
  { id: 'glass', label: 'Стеклянная' },
  { id: 'hidden', label: 'Скрытая' },
];

/** Механизм открывания: старые «скрытая» и «стеклянная» — распашные. */
export function doorMechanism(o: Pick<Opening, 'kind' | 'doorType'>): DoorType {
  const t = o.kind === 'door' ? (o.doorType ?? 'single') : 'single';
  return t === 'hidden' || t === 'glass' ? 'single' : t;
}

/** Вид полотна: задан явно или следует из старого типа двери. */
export function doorLeafStyle(o: Pick<Opening, 'kind' | 'doorType' | 'leafStyle'>): DoorLeafStyle {
  if (o.kind !== 'door') return 'solid';
  if (o.leafStyle) return o.leafStyle;
  // балконная дверь — со стеклом
  if (o.doorType === 'balcony' || o.doorType === 'balconyDouble') return 'glass';
  return o.doorType === 'glass' ? 'glass' : o.doorType === 'hidden' ? 'hidden' : 'solid';
}

/** Линия обозначения: полотно (толсто), тонкая, пунктир (открытое положение / скрытое в стене). */
export interface DoorStroke {
  pts: Point[];
  style: 'leaf' | 'thin' | 'dash' | 'glass';
}

export interface DoorArc {
  center: Point;
  radius: number;
  /** Градусы (как у Konva Arc). */
  rotation: number;
  angle: number;
  dash?: boolean;
}

export interface DoorDrawing {
  strokes: DoorStroke[];
  arcs: DoorArc[];
  /** Где нужно свободное место для открывания (выпуклые многоугольники) — для проверок и выбора. */
  zones: Point[][];
}

const deg = (a: number) => (a * 180) / Math.PI;

/** Дуга от направления «закрыто» к «открыто» вокруг петли. */
function arcOf(hinge: Point, from: Point, to: Point, radius: number, dash?: boolean): DoorArc {
  const start = deg(Math.atan2(from.y - hinge.y, from.x - hinge.x));
  const end = deg(Math.atan2(to.y - hinge.y, to.x - hinge.x));
  let sweep = end - start;
  while (sweep > 180) sweep -= 360;
  while (sweep < -180) sweep += 360;
  return { center: hinge, radius, rotation: sweep >= 0 ? start : start + sweep, angle: Math.abs(sweep), dash };
}

/** Распашное полотно с петлёй у края sh, открывается на сторону side (+1 — к грани max). */
function swingLeaf(og: OpeningGeom, sh: number, so: number, side: 1 | -1, dash = false) {
  const face = leafFace(og, side > 0);
  const hinge = wallPoint(og, sh, face);
  const closed = wallPoint(og, so, face);
  const radius = Math.abs(so - sh);
  const leafEnd = add(hinge, scale(og.n, side * radius));
  const sector: Point[] = [hinge];
  for (let i = 0; i <= 12; i++) {
    const k = i / 12;
    const a = (k * Math.PI) / 2;
    // от закрытого положения вдоль стены к открытому по нормали
    const along = Math.cos(a) * Math.sign(so - sh) * radius;
    const across = Math.sin(a) * side * radius;
    sector.push(wallPoint(og, sh + along, face + across));
  }
  return { hinge, closed, leafEnd, radius, sector, arc: arcOf(hinge, closed, leafEnd, radius, dash) };
}

/**
 * Условное обозначение двери по типу. Балконная дверь окна — обычная распашная.
 * s — вдоль стены, t — по нормали (к грани max).
 */
export function doorDrawing(og: OpeningGeom, part: OpeningPart): DoorDrawing {
  const one = leafDrawing(og, part);
  // вторая дверь в том же проёме — своё полотно, дуга и место для открывания
  const og2 = secondDoor(og);
  if (!og2) return one;
  const two = leafDrawing(og2, part);
  return { strokes: [...one.strokes, ...two.strokes], arcs: [...one.arcs, ...two.arcs], zones: [...one.zones, ...two.zones] };
}

function leafDrawing(og: OpeningGeom, part: OpeningPart): DoorDrawing {
  const d = mechanismDrawing(og, part);
  // вид полотна: стекло — синей линией, скрытое — тонкой
  const look = doorLeafStyle(og.opening);
  if (look === 'solid') return d;
  return { ...d, strokes: d.strokes.map((s) => (s.style === 'leaf' ? { ...s, style: look === 'glass' ? 'glass' : 'thin' } : s)) };
}

function mechanismDrawing(og: OpeningGeom, part: OpeningPart): DoorDrawing {
  const o = og.opening;
  // балконная открывается как распашная (двустворчатая — как двустворчатая), стоит в стене как окно
  const mech: DoorType = doorMechanism(o);
  const type: DoorType = mech === 'balcony' ? 'single' : mech === 'balconyDouble' ? 'double' : mech;
  const side: 1 | -1 = o.swing === 'max' ? 1 : -1;
  const atStart = (part.hinge ?? o.hinge) === 'start';
  const sh = atStart ? part.s0 : part.s1;
  const so = atStart ? part.s1 : part.s0;
  const w = part.s1 - part.s0;
  const mid = (og.oMin + og.oMax) / 2;
  // раздвижная висит на грани стены, остальные — в коробке
  const face = type === 'sliding' ? (side > 0 ? og.oMax : og.oMin) : leafFace(og, side > 0);
  const P = (s: number, t: number) => wallPoint(og, s, t);

  switch (type) {
    case 'double': {
      const ratio = Math.min(0.8, Math.max(0.2, o.leafRatio ?? 0.5));
      const split = part.s0 + w * ratio;
      const a = swingLeaf(og, part.s0, split, side);
      const b = swingLeaf(og, part.s1, split, side);
      return {
        strokes: [
          { pts: [a.hinge, a.leafEnd], style: 'leaf' },
          { pts: [b.hinge, b.leafEnd], style: 'leaf' },
        ],
        arcs: [a.arc, b.arc],
        zones: [a.sector, b.sector],
      };
    }
    case 'pendulum': {
      const a = swingLeaf(og, sh, so, side);
      const b = swingLeaf(og, sh, so, (-side) as 1 | -1, true);
      return {
        strokes: [
          { pts: [a.hinge, a.leafEnd], style: 'leaf' },
          { pts: [b.hinge, b.leafEnd], style: 'dash' },
        ],
        arcs: [a.arc, b.arc],
        zones: [a.sector, b.sector],
      };
    }
    case 'sliding': {
      // полотно идёт вдоль грани стены на стороне открывания и уезжает к петлям (hinge — куда откатывается)
      const t = face + side * 30;
      const lap = 40;
      const dirOpen = atStart ? -1 : 1;
      const openS0 = atStart ? part.s0 - w : part.s1;
      const openS1 = atStart ? part.s0 : part.s1 + w;
      return {
        strokes: [
          { pts: [P(part.s0 - lap, t), P(part.s1 + lap, t)], style: 'leaf' },
          { pts: [P(openS0, t + side * 25), P(openS1, t + side * 25)], style: 'dash' },
          // стрелка направления
          { pts: [P((part.s0 + part.s1) / 2 - dirOpen * 120, t + side * 90), P((part.s0 + part.s1) / 2 + dirOpen * 120, t + side * 90)], style: 'thin' },
          {
            pts: [
              P((part.s0 + part.s1) / 2 + dirOpen * 70, t + side * 60),
              P((part.s0 + part.s1) / 2 + dirOpen * 120, t + side * 90),
              P((part.s0 + part.s1) / 2 + dirOpen * 70, t + side * 120),
            ],
            style: 'thin',
          },
        ],
        arcs: [],
        // вдоль стены, куда уезжает полотно, нельзя ставить мебель вплотную
        zones: [[P(Math.min(openS0, part.s0), face), P(Math.max(openS1, part.s1), face), P(Math.max(openS1, part.s1), face + side * 80), P(Math.min(openS0, part.s0), face + side * 80)]],
      };
    }
    case 'pocket': {
      const pocketS0 = atStart ? part.s0 - w : part.s1;
      const pocketS1 = atStart ? part.s0 : part.s1 + w;
      return {
        strokes: [
          { pts: [P(part.s0, mid), P(part.s1, mid)], style: 'leaf' },
          { pts: [P(pocketS0, mid), P(pocketS1, mid)], style: 'dash' },
        ],
        arcs: [],
        zones: [],
      };
    }
    case 'folding': {
      // книжка (2 панели) или гармошка (4+): зигзаг, складывается к петлям
      const n = Math.max(2, Math.min(8, Math.round(o.folds ?? 2)));
      const L = w / n;
      const ang = (55 * Math.PI) / 180;
      const dir = Math.sign(so - sh);
      const pts: Point[] = [];
      for (let i = 0; i <= n; i++) {
        const s = sh + dir * i * L * Math.cos(ang);
        const t = face + (i % 2 === 1 ? side * L * Math.sin(ang) : 0);
        pts.push(P(s, t));
      }
      const end = pts[pts.length - 1];
      return {
        strokes: [
          { pts, style: 'leaf' },
          { pts: [end, P(so, face)], style: 'dash' },
        ],
        arcs: [],
        zones: [[P(part.s0, face), P(part.s1, face), P(part.s1, face + side * L), P(part.s0, face + side * L)]],
      };
    }
    default: {
      const sw = doorSwing(og, part);
      const arc = arcOf(sw.hinge, sw.closed, sw.leafEnd, sw.radius, doorLeafStyle(o) === 'hidden');
      return {
        strokes: [{ pts: [sw.hinge, sw.leafEnd], style: 'leaf' }],
        arcs: [arc],
        zones: [sw.sector],
      };
    }
  }
}

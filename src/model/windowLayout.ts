// Остекление окна (21.12.2026): створки по отдельности, фрамуги сверху и снизу, балконные двери в любом месте ряда, витраж на всю стену.
// Один расчёт ячеек — для плана, 3D, развёртки, схемы в панели, проверок и сметы. Без React и геометрии стен.
import type { Opening, SashType, WindowGlazing, WindowSash } from './types';

export const SASH_TYPES: { id: SashType; label: string }[] = [
  { id: 'fixed', label: 'глухая' },
  { id: 'turn', label: 'поворотная' },
  { id: 'tiltTurn', label: 'поворотно-откидная' },
  { id: 'tilt', label: 'откидная' },
  { id: 'slide', label: 'раздвижная' },
  { id: 'door', label: 'балконная дверь' },
];
export const sashLabel = (t: SashType): string => SASH_TYPES.find((x) => x.id === t)?.label ?? t;
/** Открывается внутрь на петлях — у неё есть зона открывания размером с саму створку. */
export const swingsIn = (t: SashType): boolean => t === 'turn' || t === 'tiltTurn' || t === 'door';
export const opens = (t: SashType): boolean => t !== 'fixed';
/** У типа есть сторона: петли (поворотная, п/о, дверь) или куда уезжает (раздвижная). */
export const hasSide = (t: SashType): boolean => swingsIn(t) || t === 'slide';

export type GlazingOpening = Pick<Opening, 'kind' | 'width' | 'height' | 'sill' | 'sections' | 'balconyDoor' | 'glazing' | 'hinge'>;

/** Типовые створки по числу (Украина): 1 — п/о; 2 — глухая + п/о; 3 — п/о + глухая + п/о; дальше — крайние п/о, средние глухие. */
export function typicalSashes(n: number): WindowSash[] {
  const k = Math.max(1, Math.round(n));
  if (k === 1) return [{ type: 'tiltTurn', hinge: 'start' }];
  if (k === 2) return [{ type: 'fixed' }, { type: 'tiltTurn', hinge: 'end' }];
  return Array.from({ length: k }, (_, i): WindowSash => (i === 0 ? { type: 'tiltTurn', hinge: 'start' } : i === k - 1 ? { type: 'tiltTurn', hinge: 'end' } : { type: 'fixed' }));
}

/** Остекление окна: своё или по старым полям (`sections` + `balconyDoor` сбоку). */
export function glazingOf(o: GlazingOpening): WindowGlazing {
  if (o.glazing) return o.glazing;
  const sashes = typicalSashes(o.sections || 1);
  const bd = o.balconyDoor;
  if (!bd) return { sashes };
  const door: WindowSash = { type: 'door', hinge: o.hinge, width: bd.width, height: bd.height };
  return { sashes: bd.side === 'start' ? [door, ...sashes] : [...sashes, door] };
}

/** Ширина всего блока: с остеклением — `width`; по-старому — окно + балконная дверь. */
export const blockWidth = (o: GlazingOpening): number => (o.glazing ? o.width : o.width + (o.kind === 'window' && o.balconyDoor ? o.balconyDoor.width : 0));

const MIN_SASH = 100;

/** Ширины створок ряда: свои — как заданы, остальные поровну; не помещаются — все пропорционально. */
export function sashWidths(sashes: WindowSash[], total: number): number[] {
  const own = sashes.reduce((a, s) => a + (s.width ?? 0), 0);
  const free = sashes.filter((s) => s.width == null).length;
  if (free && total - own >= free * MIN_SASH) return sashes.map((s) => s.width ?? (total - own) / free);
  if (!free && Math.abs(own - total) < 0.5) return sashes.map((s) => s.width!);
  const base = sashes.map((s) => s.width ?? 400);
  const sum = base.reduce((a, b) => a + b, 0) || 1;
  return base.map((w) => (w * total) / sum);
}

export type GlazingRow = 'main' | 'top' | 'bottom';
export interface WindowCell {
  row: GlazingRow;
  /** Номер створки в своём ряду (у нижней части — номер окна над ней). */
  index: number;
  /** Вдоль блока от его начала, мм. */
  x0: number;
  x1: number;
  /** От пола, мм. */
  z0: number;
  z1: number;
  sash: WindowSash;
  /** С предыдущей ячейкой ряда без стойки. */
  shtulp: boolean;
  /** Глухая вставка над балконной дверью ниже верха ряда (не створка из списка). */
  overDoor?: boolean;
}

export interface GlazingRows {
  /** Низ и верх среднего ряда. */
  main: [number, number];
  top: number;
  bottom: number;
}

/** Высоты рядов: фрамуга и нижняя часть не съедают средний ряд меньше 300 мм. */
export function glazingRows(o: GlazingOpening): GlazingRows {
  const g = glazingOf(o);
  const room = Math.max(0, o.height - 300);
  const top = g.top ? Math.max(0, Math.min(g.top.height, room)) : 0;
  const bottom = g.bottom ? Math.max(0, Math.min(g.bottom.height, room - top)) : 0;
  return { main: [o.sill + bottom, o.sill + o.height - top], top, bottom };
}

/** Все ячейки окна: средний ряд (двери — от пола), над дверью — глухая вставка, фрамуга, нижняя часть под окнами. */
export function windowCells(o: GlazingOpening): WindowCell[] {
  const g = glazingOf(o);
  const total = blockWidth(o);
  const rows = glazingRows(o);
  const [m0, m1] = rows.main;
  const out: WindowCell[] = [];
  const ws = sashWidths(g.sashes, total);
  let x = 0;
  let k = 0;
  g.sashes.forEach((sash, i) => {
    const x0 = x;
    const x1 = x + ws[i];
    x = x1;
    if (sash.type === 'door') {
      const top = Math.min(sash.height ?? m1, o.sill + o.height);
      out.push({ row: 'main', index: i, x0, x1, z0: 0, z1: top, sash, shtulp: !!sash.shtulp && i > 0 });
      if (top < m1 - 50) out.push({ row: 'main', index: i, x0, x1, z0: top, z1: m1, sash: { type: 'fixed' }, shtulp: false, overDoor: true });
      return;
    }
    out.push({ row: 'main', index: i, x0, x1, z0: m0, z1: m1, sash, shtulp: !!sash.shtulp && i > 0 });
    if (rows.bottom > 0) out.push({ row: 'bottom', index: k, x0, x1, z0: o.sill, z1: m0, sash: g.bottom?.sashes[k] ?? { type: 'fixed' }, shtulp: false });
    k++;
  });
  if (rows.top > 0 && g.top) {
    const top = g.top.sashes.length ? g.top.sashes : [{ type: 'fixed' as const }];
    const tw = sashWidths(top, total);
    let tx = 0;
    top.forEach((sash, i) => {
      out.push({ row: 'top', index: i, x0: tx, x1: tx + tw[i], z0: m1, z1: o.sill + o.height, sash, shtulp: !!sash.shtulp && i > 0 });
      tx += tw[i];
    });
  }
  return out;
}

export interface GlazingPart {
  kind: 'window' | 'door';
  x0: number;
  x1: number;
  /** Балконная дверь: петли. */
  hinge?: 'start' | 'end';
}

/** Части блока вдоль стены: подряд идущие окна — одна часть, каждая балконная дверь — своя (своё открывание). */
export function glazingParts(o: GlazingOpening): GlazingPart[] {
  const main = windowCells(o).filter((c) => c.row === 'main' && !c.overDoor);
  const out: GlazingPart[] = [];
  for (const c of main) {
    const last = out[out.length - 1];
    if (c.sash.type === 'door') out.push({ kind: 'door', x0: c.x0, x1: c.x1, hinge: c.sash.hinge ?? o.hinge });
    else if (last?.kind === 'window') last.x1 = c.x1;
    else out.push({ kind: 'window', x0: c.x0, x1: c.x1 });
  }
  return out;
}

export function hasBalconyDoor(o: Pick<Opening, 'kind' | 'balconyDoor' | 'glazing'>): boolean {
  if (o.kind !== 'window') return false;
  return o.glazing ? o.glazing.sashes.some((s) => s.type === 'door') : !!o.balconyDoor;
}

/** Верх балконной двери в оконном блоке (проход); нет двери — null. */
export function balconyDoorTop(o: GlazingOpening): number | null {
  if (!hasBalconyDoor(o)) return null;
  return o.glazing ? o.sill + o.height : o.balconyDoor!.height;
}

/** Низ и верх выреза в стене у части блока. */
export function partZ(o: GlazingOpening, kind: 'window' | 'door' | string): [number, number] {
  if (o.kind === 'window' && kind === 'door') return [0, balconyDoorTop(o) ?? o.sill + o.height];
  if (o.kind === 'window') return [o.sill, o.sill + o.height];
  return [0, o.height];
}

/** Для сметы и подписи: глухих, открывающихся, дверей. */
export function glazingCounts(o: GlazingOpening): { fixed: number; opening: number; doors: number } {
  const r = { fixed: 0, opening: 0, doors: 0 };
  for (const c of windowCells(o)) {
    if (c.sash.type === 'door') r.doors++;
    else if (opens(c.sash.type)) r.opening++;
    else r.fixed++;
  }
  return r;
}

export const countsText = (o: GlazingOpening): string => {
  const n = glazingCounts(o);
  return [n.fixed && `глухих ${n.fixed}`, n.opening && `открывающихся ${n.opening}`, n.doors && `дверей ${n.doors}`].filter(Boolean).join(' · ');
};

export interface WindowPreset {
  id: string;
  label: string;
  /** Подробно — во всплывающей подсказке. */
  hint: string;
  sashes: WindowSash[];
}
/** Типовые наборы одной кнопкой. */
export const WINDOW_PRESETS: WindowPreset[] = [
  { id: 'one', label: 'Одна', hint: 'Одна поворотно-откидная створка', sashes: typicalSashes(1) },
  { id: 'two', label: 'Две', hint: 'Глухая + поворотно-откидная', sashes: typicalSashes(2) },
  { id: 'three', label: 'Три', hint: 'Поворотно-откидная + глухая + поворотно-откидная', sashes: typicalSashes(3) },
  {
    id: 'shtulp',
    label: 'Штульп',
    hint: 'Две открывающиеся створки без средней стойки',
    sashes: [
      { type: 'tiltTurn', hinge: 'start' },
      { type: 'turn', hinge: 'end', shtulp: true },
    ],
  },
  {
    id: 'balcony',
    label: 'Балкон',
    hint: 'Балконная дверь + глухая + поворотно-откидная',
    sashes: [{ type: 'door', hinge: 'start', width: 700 }, { type: 'fixed' }, { type: 'tiltTurn', hinge: 'end' }],
  },
  {
    id: 'slide',
    label: 'Раздвиж\u00adное',
    hint: 'Четыре раздвижные створки (лоджия, балкон)',
    sashes: [
      { type: 'slide', hinge: 'end' },
      { type: 'slide', hinge: 'start' },
      { type: 'slide', hinge: 'end' },
      { type: 'slide', hinge: 'start' },
    ],
  },
];

/** Витраж: створки около 1000 мм, через одну — поворотно-откидные. */
export function vitrageSashes(width: number): WindowSash[] {
  const n = Math.max(2, Math.round(width / 1000));
  return Array.from({ length: n }, (_, i): WindowSash => (i % 2 === 1 ? { type: 'tiltTurn', hinge: i < n / 2 ? 'start' : 'end' } : { type: 'fixed' }));
}

/**
 * Обозначение открывания (ДСТУ, вид из комнаты) в прямоугольнике x0..x1 × y0 (верх) .. y1 (низ): вершина угла — к петлям.
 * hingeLeft — петли у края x0. Ломаные — массивы [x, y, x, y…].
 */
export function sashMarks(type: SashType, hingeLeft: boolean, x0: number, y0: number, x1: number, y1: number): number[][] {
  const xm = (x0 + x1) / 2;
  const ym = (y0 + y1) / 2;
  const turn = hingeLeft ? [x1, y0, x0, ym, x1, y1] : [x0, y0, x1, ym, x0, y1];
  const tilt = [x0, y0, xm, y1, x1, y0];
  if (type === 'turn' || type === 'door') return [turn];
  if (type === 'tilt') return [tilt];
  if (type === 'tiltTurn') return [turn, tilt];
  if (type === 'slide') {
    // стрелка в сторону, куда уезжает створка
    const w = (x1 - x0) * 0.3;
    const [a, b] = hingeLeft ? [xm + w, xm - w] : [xm - w, xm + w];
    const h = Math.min(w * 0.4, (y1 - y0) * 0.08);
    const d = hingeLeft ? h : -h;
    return [
      [a, ym, b, ym],
      [b + d, ym - h, b, ym, b + d, ym + h],
    ];
  }
  return [];
}

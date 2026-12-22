// Заполнить выбранные стены окнами (21.12.2026). Два способа:
// separate — отдельные окна с простенками и отступом от углов (комната); solid — сплошное остекление (балкон, лоджия):
// на свободный участок стены — одно окно от угла до угла, створки поровну, открывающиеся по очереди с глухими; соседние стены
// сходятся в углу стойкой (угловое остекление). Двери и проёмы на стене обходятся.
import { defaultOpening } from '../../model/factory';
import { addOpening } from '../../model/items';
import type { Id, Opening, Variant, WindowSash } from '../../model/types';
import { getDerived } from '../derived';
import { faceRange, openingGeom } from './openings';
import { normalize, sub } from '../vec';

export type FillPattern = 'alternate' | 'open' | 'fixed';
export type FillMode = 'separate' | 'solid';
export interface WindowFillSpec {
  mode: FillMode;
  /** Отдельные — ширина окна (простенок 0 — подгоняется вплотную); сплошное — ширина створки, примерно. */
  width: number;
  gap: number;
  /** От угла комнаты до первого окна (сплошное — 0). */
  edge: number;
  sill: number;
  height: number;
  /** Верх — до потолка (высота = высота стены − от пола). */
  toCeiling: boolean;
  pattern: FillPattern;
  /** Окна, что уже стоят на этих стенах, — убрать. */
  replace: boolean;
}
export const SEPARATE_FILL: WindowFillSpec = { mode: 'separate', width: 1300, gap: 400, edge: 300, sill: 850, height: 1400, toCeiling: false, pattern: 'alternate', replace: true };
export const SOLID_FILL: WindowFillSpec = { mode: 'solid', width: 800, gap: 0, edge: 0, sill: 900, height: 1600, toCeiling: true, pattern: 'alternate', replace: true };
/** Прежнее имя (тесты, раздел). */
export const DEFAULT_FILL = SEPARATE_FILL;

/** Створки отдельного открывающегося окна по ширине: до 900 — одна п/о, до 1700 — глухая + п/о, шире — п/о + глухая + п/о. */
export function openSashes(width: number): WindowSash[] {
  if (width <= 900) return [{ type: 'tiltTurn', hinge: 'start' }];
  if (width <= 1700) return [{ type: 'fixed' }, { type: 'tiltTurn', hinge: 'end' }];
  return [{ type: 'tiltTurn', hinge: 'start' }, { type: 'fixed' }, { type: 'tiltTurn', hinge: 'end' }];
}
const fixedSashes = (width: number): WindowSash[] => openSashes(width).map(() => ({ type: 'fixed' }));

/** Свободные участки грани стены (со стороны комнаты) за вычетом отступов и занятого проёмами. */
function freeSpans(v: Variant, wallId: Id, spec: WindowFillSpec): [number, number][] {
  const d = getDerived(v);
  const g = d.geom.walls.get(wallId);
  if (!g || g.wall.kind === 'virtual') return [];
  const dir = normalize(sub(g.b, g.a));
  const sides = d.roomSides.get(wallId);
  const side = sides?.max && !sides.min ? 'max' : sides?.min && !sides.max ? 'min' : 'max';
  const [f0, f1] = faceRange({ wall: g, dir }, side);
  const busy: [number, number][] = [];
  for (const o of Object.values(v.openings)) {
    if (o.wallId !== wallId || (o.kind === 'window' && spec.replace)) continue;
    const og = openingGeom(d.geom, o);
    if (og) busy.push([og.s0 - 100, og.s1 + 100]);
  }
  busy.sort((a, b) => a[0] - b[0]);
  const free: [number, number][] = [];
  const end = f1 - spec.edge;
  let cur = f0 + spec.edge;
  for (const [a, b] of busy) {
    if (a > cur) free.push([cur, Math.min(a, end)]);
    cur = Math.max(cur, b);
  }
  if (cur < end) free.push([cur, end]);
  return free.filter(([a, b]) => b - a >= 300);
}

/** Места окон на стене: [начало, конец] вдоль опорной линии. */
export function fillSpans(v: Variant, wallId: Id, spec: WindowFillSpec): [number, number][] {
  const free = freeSpans(v, wallId, spec);
  if (spec.mode === 'solid') return free;
  const out: [number, number][] = [];
  const W = Math.max(300, spec.width);
  const gap = Math.max(0, spec.gap);
  for (const [a, b] of free) {
    const L = b - a;
    let n: number;
    let w = W;
    if (gap === 0) {
      n = Math.max(1, Math.round(L / W));
      w = L / n;
    } else n = Math.floor((L + gap) / (W + gap));
    if (n < 1) continue;
    let x = a + (L - n * w - (n - 1) * gap) / 2;
    for (let i = 0; i < n; i++) {
      out.push([x, x + w]);
      x += w + gap;
    }
  }
  return out;
}

/** Сплошное: створок на участке — около заданной ширины. */
export const sashCount = (length: number, width: number): number => Math.max(1, Math.round(length / Math.max(300, width)));

/** Сколько встанет: окон и створок. */
export function fillCount(v: Variant, wallIds: Id[], spec: WindowFillSpec): { windows: number; sashes: number } {
  let windows = 0;
  let sashes = 0;
  for (const id of wallIds)
    for (const [a, b] of fillSpans(v, id, spec)) {
      windows++;
      sashes += spec.mode === 'solid' ? sashCount(b - a, spec.width) : openSashes(b - a).length;
    }
  return { windows, sashes };
}

/** Поставить окна на стены. Очерёдность открывающихся и глухих — сквозная по всем стенам. */
export function fillWallsWithWindows(v0: Variant, wallIds: Id[], spec: WindowFillSpec, defaultHeight = 2700): { variant: Variant; count: number } {
  let v = v0;
  if (spec.replace) {
    const ids = new Set(wallIds);
    v = { ...v, openings: Object.fromEntries(Object.entries(v.openings).filter(([, o]) => !(o.kind === 'window' && ids.has(o.wallId)))) };
  }
  let k = 0;
  let count = 0;
  const kind = () => {
    const open = spec.pattern === 'open' || (spec.pattern === 'alternate' && k % 2 === 0);
    k++;
    return open;
  };
  for (const id of wallIds) {
    const wallH = v.walls[id]?.height || defaultHeight;
    const height = spec.toCeiling ? Math.max(300, wallH - spec.sill) : spec.height;
    for (const [a, b] of fillSpans(v, id, spec)) {
      const w = Math.round(b - a);
      let sashes: WindowSash[];
      if (spec.mode === 'solid') {
        const n = sashCount(w, spec.width);
        // открывающиеся — петлями к ближнему краю окна
        sashes = Array.from({ length: n }, (_, i): WindowSash => (kind() ? { type: 'tiltTurn', hinge: i < n / 2 ? 'start' : 'end' } : { type: 'fixed' }));
      } else sashes = kind() ? openSashes(w) : fixedSashes(w);
      const o: Omit<Opening, 'id'> = {
        ...(defaultOpening('window') as Omit<Opening, 'id'>),
        wallId: id,
        offset: (a + b) / 2,
        width: w,
        sill: spec.sill,
        height,
        sections: sashes.length,
        glazing: { sashes },
      };
      v = addOpening(v, o).variant;
      count++;
    }
  }
  return { variant: v, count };
}

/** Наружные стены комнаты: с другой стороны нет комнаты (балкон — его остекление). */
export function outerWalls(v: Variant, labelOrIndex: { sides: { wallId: Id }[] }): Id[] {
  const d = getDerived(v);
  const ids = [...new Set(labelOrIndex.sides.map((s) => s.wallId))];
  return ids.filter((id) => {
    const w = v.walls[id];
    const s = d.roomSides.get(id);
    return w && w.kind !== 'virtual' && !w.demolish && !(s?.min && s?.max);
  });
}

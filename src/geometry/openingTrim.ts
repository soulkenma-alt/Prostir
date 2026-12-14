// Выступающие части проёма (ТЗ «Умная кухня», этап 4): наличники, коробка, подоконник. Одна геометрия для плана, 3D,
// привязок мебели и проверок. Не заданные размеры — типовые (согласовано: наличник 70 × 10 с обеих сторон, у входной двери —
// только изнутри; коробка по толщине стены; подоконник выступает на 50, толщина 20) с пометкой «Требует уточнения».
// Без React и Konva.
import type { Id, Opening, OpeningTrimSpec, Point, RevealKind, Variant } from '../model/types';
import { getDerived } from './derived';
import type { SnapLine } from './furnitureSnap';
import { allOpenings, wallPoint, type OpeningGeom } from './openings';
import { scale } from './vec';

export const TRIM_DEFAULTS = { casingWidth: 70, casingThickness: 10, sillDepth: 50, sillThickness: 20 } as const;

export interface ResolvedTrim {
  casingWidth: number;
  casingThickness: number;
  casingSides: NonNullable<OpeningTrimSpec['casingSides']>;
  frameDepth: number;
  sillDepth: number;
  sillThickness: number;
  reveal: RevealKind;
  /** Глубина откоса от грани комнаты до рамы / коробки (0 — откоса нет). */
  revealDepth: number;
  /** Какие значения типовые («Требует уточнения»). */
  assumed: Set<keyof OpeningTrimSpec>;
}

/** Есть ли у проёма подоконник (окно без двери в нижней части). */
export const hasSill = (o: Pick<Opening, 'kind'>) => o.kind === 'window';

/** Наличники по умолчанию: у двери — с обеих сторон (у входной — только изнутри), у окна и проёма без двери — нет. */
export function defaultCasingSides(o: Pick<Opening, 'kind' | 'entrance'>): ResolvedTrim['casingSides'] {
  if (o.kind !== 'door') return 'none';
  return o.entrance ? 'inside' : 'both';
}

/**
 * Глубина откоса по умолчанию: окно — рама 70 у наружной трети стены (откос ≈ толщина − 70 − треть, не меньше 0);
 * дверь — то, что не закрыла коробка; проём без двери и отверстие — вся толщина.
 */
export function defaultRevealDepth(o: Pick<Opening, 'kind'>, wallT: number, frameDepth: number): number {
  if (o.kind === 'window') return Math.max(0, Math.round(wallT - 70 - wallT / 3));
  if (o.kind === 'door') return Math.max(0, Math.round(wallT - frameDepth));
  return Math.round(wallT);
}

/** Толщина отделки откоса (выступ внутрь проёма): штукатурка — 10, ПВХ — 10, гипсокартон 12,5 на клею — 20. */
export const REVEAL_T: Record<RevealKind, number> = { none: 0, plaster: 10, pvc: 10, drywall: 20 };
export const REVEAL_NAMES: Record<RevealKind, string> = { none: 'Без отделки', plaster: 'Штукатурка + покраска', pvc: 'ПВХ-панели', drywall: 'Гипсокартон' };

export interface RevealPiece {
  openingId: Id;
  /** Бок у начала / конца проёма или верх. */
  at: 'start' | 'end' | 'top';
  poly: Point[];
  z0: number;
  z1: number;
  /** Площадь лицевой стороны откоса, мм²; длина наружной кромки (под уголок), мм. */
  area: number;
  edge: number;
}

/** Откосы проёма со стороны комнаты (side): боковые и верхний; у окна снизу — подоконник. Без отделки — пусто. */
export function revealPieces(og: OpeningGeom, side: 'min' | 'max'): RevealPiece[] {
  const o = og.opening;
  const wallT = og.oMax - og.oMin;
  const tr = openingTrim(o, wallT);
  const T = REVEAL_T[tr.reveal];
  const depth = Math.min(wallT, tr.revealDepth);
  if (!T || depth < 10 || o.kind === 'hole') return [];
  const sg = side === 'max' ? 1 : -1;
  const face = side === 'max' ? og.oMax : og.oMin;
  const t1 = face - sg * depth;
  const [ta, tb] = [Math.min(face, t1), Math.max(face, t1)];
  const top = o.kind === 'window' ? Math.max(o.sill + o.height, o.balconyDoor?.height ?? 0) : o.height;
  const out: RevealPiece[] = [];
  for (const end of ['start', 'end'] as const) {
    const s = end === 'start' ? og.s0 : og.s1;
    const doorEnd = og.parts.find((p) => (end === 'start' ? Math.abs(p.s0 - og.s0) < 0.5 : Math.abs(p.s1 - og.s1) < 0.5))?.kind !== 'window';
    const z0 = o.kind === 'window' && !doorEnd ? o.sill : 0;
    const [sa, sb] = end === 'start' ? [s, s + T] : [s - T, s];
    out.push({ openingId: o.id, at: end, poly: rect(og, sa, sb, ta, tb), z0, z1: top, area: depth * (top - z0), edge: top - z0 });
  }
  out.push({ openingId: o.id, at: 'top', poly: rect(og, og.s0, og.s1, ta, tb), z0: top - T, z1: top, area: depth * (og.s1 - og.s0), edge: og.s1 - og.s0 });
  return out;
}

const revealCache = new WeakMap<Variant, RevealPiece[]>();

/** Все откосы варианта (кэш по варианту). */
export function allRevealPieces(v: Variant): RevealPiece[] {
  const hit = revealCache.get(v);
  if (hit) return hit;
  const d = getDerived(v);
  const list = allOpenings(v, d.geom).flatMap((og) => revealPieces(og, insideSide(og.opening, d.roomSides.get(og.opening.wallId))));
  revealCache.set(v, list);
  return list;
}

/** Размеры выступающих частей: свои или типовые (с пометкой). wallThickness — толщина стены проёма. */
export function openingTrim(o: Pick<Opening, 'kind' | 'entrance' | 'trim'>, wallThickness: number): ResolvedTrim {
  const t = o.trim ?? {};
  const assumed = new Set<keyof OpeningTrimSpec>();
  const pick = <K extends keyof OpeningTrimSpec>(k: K, def: NonNullable<OpeningTrimSpec[K]>): NonNullable<OpeningTrimSpec[K]> => {
    const val = t[k];
    if (val === undefined) {
      assumed.add(k);
      return def;
    }
    return val as NonNullable<OpeningTrimSpec[K]>;
  };
  return {
    casingWidth: pick('casingWidth', TRIM_DEFAULTS.casingWidth),
    casingThickness: pick('casingThickness', TRIM_DEFAULTS.casingThickness),
    casingSides: pick('casingSides', defaultCasingSides(o)),
    frameDepth: pick('frameDepth', wallThickness),
    sillDepth: pick('sillDepth', TRIM_DEFAULTS.sillDepth),
    sillThickness: pick('sillThickness', TRIM_DEFAULTS.sillThickness),
    reveal: t.reveal ?? 'none',
    revealDepth: pick('revealDepth', defaultRevealDepth(o, wallThickness, t.frameDepth ?? wallThickness)),
    assumed,
  };
}

/**
 * Сторона стены «внутри» (со стороны комнаты): комната только с одной стороны — она; с обеих или ни с одной —
 * у входной двери противоположная открыванию (входные открываются наружу), иначе — грань max.
 */
export function insideSide(o: Pick<Opening, 'kind' | 'entrance' | 'swing'>, sides: { min: boolean; max: boolean } | undefined): 'min' | 'max' {
  if (sides?.max && !sides.min) return 'max';
  if (sides?.min && !sides.max) return 'min';
  if (o.kind === 'door' && o.entrance) return o.swing === 'max' ? 'min' : 'max';
  return 'max';
}

export interface TrimPiece {
  openingId: Id;
  kind: 'casing' | 'sill';
  /** Подпись для проверок: «наличник двери», «подоконник». */
  name: string;
  /** Выпуклый многоугольник в плане (мир). */
  poly: Point[];
  z0: number;
  z1: number;
  /** Линии привязки: внешний край наличника (поперёк стены), передняя кромка и торцы подоконника. */
  lines: SnapLine[];
}

const rect = (og: OpeningGeom, s0: number, s1: number, t0: number, t1: number) => [wallPoint(og, s0, t0), wallPoint(og, s1, t0), wallPoint(og, s1, t1), wallPoint(og, s0, t1)];

/** Детали одного проёма. */
export function trimPieces(og: OpeningGeom, side: 'min' | 'max'): TrimPiece[] {
  const o = og.opening;
  const wallT = og.oMax - og.oMin;
  const tr = openingTrim(o, wallT);
  const out: TrimPiece[] = [];
  const what = o.kind === 'door' ? (o.entrance ? 'входной двери' : 'двери') : o.kind === 'window' ? (o.balconyDoor ? 'балконного блока' : 'окна') : 'проёма';
  // наличники — вокруг всего блока, на грани(ях) стены (на кромке коробки, если она выступает)
  const faces: ('min' | 'max')[] = tr.casingSides === 'both' ? ['min', 'max'] : tr.casingSides === 'inside' ? [side] : tr.casingSides === 'outside' ? [side === 'max' ? 'min' : 'max'] : [];
  const prot = Math.max(0, tr.frameDepth - wallT) / 2;
  const top = o.kind === 'window' ? Math.max(o.sill + o.height, o.balconyDoor?.height ?? 0) : o.height;
  const W = tr.casingWidth;
  const T = tr.casingThickness;
  if (W > 0 && T > 0)
    for (const f of faces) {
      const sg = f === 'max' ? 1 : -1;
      const face = f === 'max' ? og.oMax : og.oMin;
      const t1 = face + sg * (prot + T);
      for (const end of ['start', 'end'] as const) {
        const s = end === 'start' ? og.s0 : og.s1;
        const sa = end === 'start' ? s - W : s;
        const sb = end === 'start' ? s : s + W;
        // низ наличника: у двери — пол, у окна — подоконник (сторона балконной двери — пол)
        const doorEnd = og.parts.find((p) => (end === 'start' ? Math.abs(p.s0 - og.s0) < 0.5 : Math.abs(p.s1 - og.s1) < 0.5))?.kind !== 'window';
        const z0 = doorEnd ? 0 : o.sill;
        const outer = end === 'start' ? sa : sb;
        const away = scale(og.dir, end === 'start' ? -1 : 1);
        out.push({
          openingId: o.id,
          kind: 'casing',
          name: `наличник ${what}`,
          poly: rect(og, sa, sb, Math.min(face, t1), Math.max(face, t1)),
          z0,
          z1: top + W,
          lines: [{ a: wallPoint(og, outer, face), b: wallPoint(og, outer, t1), out: away, wall: false }],
        });
      }
      // верхняя перекладина — над проёмом, между боковыми
      out.push({ openingId: o.id, kind: 'casing', name: `наличник ${what}`, poly: rect(og, og.s0, og.s1, Math.min(face, t1), Math.max(face, t1)), z0: top, z1: top + W, lines: [] });
    }
  // подоконник — у оконных частей, со стороны комнаты
  if (hasSill(o) && tr.sillDepth > 0) {
    const sg = side === 'max' ? 1 : -1;
    const face = side === 'max' ? og.oMax : og.oMin;
    for (const p of og.parts) {
      if (p.kind !== 'window') continue;
      const t1 = face + sg * tr.sillDepth;
      out.push({
        openingId: o.id,
        kind: 'sill',
        name: 'подоконник',
        poly: rect(og, p.s0, p.s1, Math.min(face, t1), Math.max(face, t1)),
        z0: o.sill - tr.sillThickness,
        z1: o.sill,
        lines: [
          { a: wallPoint(og, p.s0, t1), b: wallPoint(og, p.s1, t1), out: scale(og.n, sg), wall: false },
          { a: wallPoint(og, p.s0, face), b: wallPoint(og, p.s0, t1), out: scale(og.dir, -1), wall: false },
          { a: wallPoint(og, p.s1, face), b: wallPoint(og, p.s1, t1), out: og.dir, wall: false },
        ],
      });
    }
  }
  return out;
}

const cache = new WeakMap<Variant, TrimPiece[]>();

/** Все выступающие части проёмов варианта (кэш по варианту). */
export function allTrimPieces(v: Variant): TrimPiece[] {
  const hit = cache.get(v);
  if (hit) return hit;
  const d = getDerived(v);
  const list = allOpenings(v, d.geom).flatMap((og) => trimPieces(og, insideSide(og.opening, d.roomSides.get(og.opening.wallId))));
  cache.set(v, list);
  return list;
}

/** Части, пересекающие по высоте отрезок [z0, z1]. */
export const trimInZ = (v: Variant, z0: number, z1: number) => allTrimPieces(v).filter((p) => Math.min(p.z1, z1) - Math.max(p.z0, z0) > 1);

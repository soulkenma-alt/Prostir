// Кухонная техника по ТЗ «Мебель → Кухня» v1.1 (§7–9): источник нагрева плиты/панели, 6 конструкций вытяжки и шкаф
// под неё (housingMode), требование расстояния вытяжка — варочная поверхность (только по введённым данным модели),
// мойка как самостоятельный объект (чаши, тип монтажа, вырез). Все стартовые габариты — демонстрационные образцы,
// монтажные данные по умолчанию не заданы (undefined): ничего не выводится из внешних габаритов.
// Только данные — без React, Konva, three.
import type { FurnitureItem, Id } from './types';

export type HeatSource = 'gas' | 'electric' | 'induction' | 'mixed';
export const HEAT_SOURCES: HeatSource[] = ['gas', 'electric', 'induction', 'mixed'];
export const HEAT_NAMES: Record<HeatSource, string> = { gas: 'газ', electric: 'электро', induction: 'индукция', mixed: 'комбинированная' };

export type HoodKind = 'telescopic' | 'fully_integrated' | 'under_cabinet' | 'chimney' | 'angled' | 'island';
export const HOOD_KINDS: HoodKind[] = ['telescopic', 'fully_integrated', 'under_cabinet', 'chimney', 'angled', 'island'];
export const HOOD_NAMES: Record<HoodKind, string> = {
  telescopic: 'Телескопическая',
  fully_integrated: 'Полновстраиваемая',
  under_cabinet: 'Подвесная (под шкафом)',
  chimney: 'Купольная / каминная',
  angled: 'Наклонная',
  island: 'Островная',
};
/** Шкаф под вытяжку (§8.2): у каких конструкций он нужен (да / по желанию / нет). */
export const HOOD_HOUSING: Record<HoodKind, 'required' | 'optional' | 'none'> = {
  telescopic: 'required',
  fully_integrated: 'required',
  under_cabinet: 'optional',
  chimney: 'none',
  angled: 'none',
  island: 'none',
};
export type HousingMode = 'telescopic' | 'fully_integrated' | 'under_cabinet';
export const HOUSING_NAMES: Record<HousingMode, string> = { telescopic: 'под телескопическую', fully_integrated: 'под полновстраиваемую', under_cabinet: 'над подвесной' };

export type SinkPreset = 'single' | 'one_and_half' | 'double' | 'corner';
export const SINK_PRESETS: { id: SinkPreset; name: string }[] = [
  { id: 'single', name: 'Одна чаша' },
  { id: 'one_and_half', name: 'Полторы' },
  { id: 'double', name: 'Две чаши' },
  { id: 'corner', name: 'Угловая' },
];
export type SinkInstall = 'overmount' | 'inset' | 'undermount' | 'flush';
export const SINK_INSTALL_NAMES: Record<SinkInstall, string> = { overmount: 'накладная', inset: 'врезная', undermount: 'подстольная', flush: 'вровень со столешницей' };

/** Форма мойки (ТЗ UX-кухни §13) — отдельно от конфигурации чаш. */
export type SinkShape = 'rect' | 'square' | 'round' | 'oval' | 'trapezoid' | 'corner';
export const SINK_SHAPE_NAMES: Record<SinkShape, string> = {
  rect: 'Прямоугольная',
  square: 'Квадратная',
  round: 'Круглая',
  oval: 'Овальная',
  trapezoid: 'Трапециевидная',
  corner: 'Угловая',
};
/** Крыло (сушка) мойки: нет / слева / справа. */
export type SinkWing = 'none' | 'left' | 'right';
export const SINK_WING_NAMES: Record<SinkWing, string> = { none: 'Без крыла', left: 'Крыло слева', right: 'Крыло справа' };

/**
 * Почему сочетание формы, чаш и крыла не бывает (null — можно). Круглая и овальная — одна чаша без крыла (бывают
 * с крылом — но это уже прямоугольная мойка с круглой чашей); угловая форма — только угловая конфигурация и наоборот.
 */
export function sinkIncompatible(shape: SinkShape, preset: SinkPreset, wing: SinkWing): string | null {
  if ((shape === 'corner') !== (preset === 'corner')) return shape === 'corner' ? 'Угловая мойка — только угловая конфигурация чаш' : 'Угловая конфигурация — только у угловой мойки';
  if ((shape === 'round' || shape === 'oval') && preset !== 'single') return `${SINK_SHAPE_NAMES[shape]} мойка — одна чаша`;
  if ((shape === 'round' || shape === 'oval' || shape === 'corner') && wing !== 'none') return `У мойки «${SINK_SHAPE_NAMES[shape].toLowerCase()}» крыла нет (выберите прямоугольную с крылом)`;
  if (shape === 'trapezoid' && preset === 'double') return 'Трапециевидная — одна или полторы чаши';
  return null;
}

/** Сменили форму: чаши и крыло подстраиваются под допустимые (угловая — угловые чаши; круглая/овальная — одна чаша без крыла). */
export function sinkWithShape(spec: SinkObjectSpec, shape: SinkShape): SinkObjectSpec {
  let preset: SinkPreset = shape === 'corner' ? 'corner' : spec.preset === 'corner' ? 'single' : spec.preset;
  if ((shape === 'round' || shape === 'oval') && preset !== 'single') preset = 'single';
  if (shape === 'trapezoid' && preset === 'double') preset = 'single';
  const wing: SinkWing = sinkIncompatible(shape, preset, spec.wing ?? 'none') ? 'none' : (spec.wing ?? 'none');
  return { ...spec, shape, preset, wing };
}

/** Мойка — самостоятельный объект (`plumbing.sink`): чаши и вырез — разные вещи (§9.2). */
export interface SinkObjectSpec {
  preset: SinkPreset;
  /** Форма (нет — прямоугольная, как в прежних проектах). */
  shape?: SinkShape;
  /** Крыло (нет — без крыла). */
  wing?: SinkWing;
  /** Тип монтажа; не задан — «не проверено». */
  installationType?: SinkInstall;
  /** Вырез в столешнице по данным изделия; не задан — вырез неизвестен (не берётся из габарита мойки). */
  cutout?: { width: number; depth: number };
  /** Глубина чаши, мм (для объёма под столешницей). */
  bowlDepth: number;
}

export const isCooker = (f: Pick<FurnitureItem, 'type'>) => f.type === 'stove';
export const isHob = (f: Pick<FurnitureItem, 'type'>) => f.type === 'hobInduction' || f.type === 'hobElectric';
export const isCooktop = (f: Pick<FurnitureItem, 'type'>) => isCooker(f) || isHob(f);
export const isHood = (f: Pick<FurnitureItem, 'type'>) => f.type === 'hoodApp' || f.type === 'hood';
export const isHoodHousing = (f: Pick<FurnitureItem, 'type'>) => f.type === 'wall.hood.housing';
export const isSinkObject = (f: Pick<FurnitureItem, 'type'>) => f.type === 'plumbing.sink';
export const isFridgeSurround = (f: Pick<FurnitureItem, 'type'>) => f.type === 'tall.fridge.freestanding';
export const isFreeFridge = (f: Pick<FurnitureItem, 'type'>) => f.type === 'fridge' || f.type === 'fridgeWide';

/** Источник нагрева: заданный или по карточке (индукционная / электрическая панель, плита — электро). */
export function heatSourceOf(f: Pick<FurnitureItem, 'type' | 'heatSource'>): HeatSource {
  if (f.heatSource) return f.heatSource;
  return f.type === 'hobInduction' ? 'induction' : 'electric';
}

export function hoodKindOf(f: Pick<FurnitureItem, 'hoodKind'>): HoodKind {
  return f.hoodKind ?? 'chimney';
}

/** Режим шкафа под вытяжку для конструкции (нет — шкаф не нужен). */
export function housingModeFor(k: HoodKind): HousingMode | null {
  return k === 'telescopic' || k === 'fully_integrated' || k === 'under_cabinet' ? k : null;
}

/** Рабочая поверхность варочной (верх плиты / панели), мм от пола. */
export const cooktopZ = (f: Pick<FurnitureItem, 'elevation' | 'height'>) => f.elevation + f.height;

type Req = { hoodMinClearance?: Partial<Record<HeatSource, number>> } | undefined;

/** Источники нагрева, по которым проверяется расстояние (комбинированная — каждый присутствующий и сама «mixed»). */
const sourcesFor = (h: HeatSource): HeatSource[] => (h === 'mixed' ? ['mixed', 'gas', 'electric', 'induction'] : [h]);

/**
 * Требуемое расстояние от низа вытяжки до варочной поверхности (§8.4): наибольшее из введённых требований вытяжки
 * и плиты для данного источника. null — ни одного требования. partial — задано только у одной стороны.
 */
export function requiredClearance(hood: Req, cooktop: Req, heat: HeatSource): { value: number; partial: boolean } | null {
  const vals: number[] = [];
  let hoodHas = false;
  let cookHas = false;
  for (const s of sourcesFor(heat)) {
    const a = hood?.hoodMinClearance?.[s];
    const b = cooktop?.hoodMinClearance?.[s];
    if (a != null && Number.isFinite(a)) {
      vals.push(a);
      hoodHas = true;
    }
    if (b != null && Number.isFinite(b)) {
      vals.push(b);
      cookHas = true;
    }
  }
  if (!vals.length) return null;
  return { value: Math.max(...vals), partial: !(hoodHas && cookHas) };
}

/** Чаши в осях мойки (x — ширина от центра, y — к фасаду), мм; r — скругление (круглая / овальная — половина меньшей стороны). */
export function sinkBowls(spec: SinkObjectSpec, W: number, D: number): { x0: number; x1: number; y0: number; y1: number; r?: number }[] {
  const m = 40;
  const y0 = -D / 2 + m;
  const y1 = D / 2 - m;
  let x0 = -W / 2 + m;
  let x1 = W / 2 - m;
  const shape = spec.shape ?? 'rect';
  if (shape === 'round' || shape === 'oval') {
    const w = shape === 'round' ? Math.min(x1 - x0, y1 - y0) : x1 - x0;
    const h = shape === 'round' ? w : y1 - y0;
    return [{ x0: -w / 2, x1: w / 2, y0: -h / 2, y1: h / 2, r: Math.min(w, h) / 2 }];
  }
  // крыло занимает ~40% ширины со своей стороны, чаши — в остальной части
  const wing = spec.wing ?? 'none';
  if (wing !== 'none') {
    const ww = Math.min(420, (x1 - x0) * 0.42);
    if (wing === 'left') x0 += ww;
    else x1 -= ww;
  }
  // трапециевидная: передняя кромка уже — чаши не выходят за скошенные бока
  if (shape === 'trapezoid') {
    x0 += W * 0.12;
    x1 -= W * 0.12;
  }
  const inner = x1 - x0;
  if (shape === 'square') {
    const side = Math.min(inner, y1 - y0);
    if (spec.preset === 'single') return [{ x0: (x0 + x1) / 2 - side / 2, x1: (x0 + x1) / 2 + side / 2, y0, y1: y0 + side }];
  }
  switch (spec.preset) {
    case 'double': {
      const w = (inner - m) / 2;
      return [
        { x0, x1: x0 + w, y0, y1 },
        { x0: x1 - w, x1, y0, y1 },
      ];
    }
    case 'one_and_half': {
      const w = (inner - m) * 0.62;
      return [
        { x0, x1: x0 + w, y0, y1 },
        { x0: x0 + w + m, x1, y0: y0 + (y1 - y0) * 0.25, y1 },
      ];
    }
    case 'corner': {
      // угловая: квадратная чаша ближе к стене — передние углы мойки скошены
      const side = Math.min(W, D) * 0.5;
      const cy = -D * 0.1;
      return [{ x0: -side / 2, x1: side / 2, y0: cy - side / 2, y1: cy + side / 2 }];
    }
    default:
      return [{ x0: x0 + Math.max(0, inner - 450) / 2, x1: x1 - Math.max(0, inner - 450) / 2, y0, y1 }];
  }
}

/** Крыло мойки (сушка) в осях мойки; нет крыла — null. */
export function sinkWingRect(spec: SinkObjectSpec, W: number, D: number): { x0: number; x1: number; y0: number; y1: number } | null {
  const wing = spec.wing ?? 'none';
  const shape = spec.shape ?? 'rect';
  if (wing === 'none' || shape === 'round' || shape === 'oval' || shape === 'corner') return null;
  const m = 40;
  const ww = Math.min(420, (W - 2 * m) * 0.42);
  const x0 = wing === 'left' ? -W / 2 + m : W / 2 - m - ww;
  return { x0, x1: x0 + ww - 20, y0: -D / 2 + m, y1: D / 2 - m };
}

/** Типовой габарит мойки по форме (Ш × Г, мм) — подставляется при смене формы; точный — по изделию. */
export const SINK_SHAPE_SIZE: Record<SinkShape, [number, number]> = {
  rect: [780, 480],
  square: [500, 500],
  round: [480, 480],
  oval: [650, 500],
  trapezoid: [780, 500],
  corner: [830, 830],
};

/**
 * Наружный контур мойки (бортик) в осях предмета, против часовой: прямоугольная и квадратная — со скруглением 40,
 * круглая — круг, овальная — эллипс, трапециевидная — передняя кромка уже задней, угловая — пятиугольник со скосом к зрителю.
 * Тот же контур — на плане и в 3D.
 */
export function sinkOutline(spec: Pick<SinkObjectSpec, 'shape'>, W: number, D: number): { x: number; y: number }[] {
  const shape = spec.shape ?? 'rect';
  const ell = (rx: number, ry: number, n = 40) => Array.from({ length: n }, (_, k) => ({ x: rx * Math.cos((2 * Math.PI * k) / n), y: ry * Math.sin((2 * Math.PI * k) / n) }));
  if (shape === 'round') return ell(Math.min(W, D) / 2, Math.min(W, D) / 2);
  if (shape === 'oval') return ell(W / 2, D / 2);
  const x0 = -W / 2;
  const x1 = W / 2;
  const y0 = -D / 2;
  const y1 = D / 2;
  if (shape === 'trapezoid') {
    const c = W * 0.12;
    return [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1 - c, y: y1 },
      { x: x0 + c, y: y1 },
    ];
  }
  if (shape === 'corner') {
    const c = Math.min(W, D) * 0.4;
    return [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 - c },
      { x: x1 - c, y: y1 },
      { x: x0 + c, y: y1 },
      { x: x0, y: y1 - c },
    ];
  }
  const r = 40;
  const out: { x: number; y: number }[] = [];
  const corner = (cx: number, cy: number, a0: number) => {
    for (let k = 0; k <= 6; k++) {
      const a = a0 + (Math.PI / 2) * (k / 6);
      out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
  };
  corner(x1 - r, y0 + r, -Math.PI / 2);
  corner(x1 - r, y1 - r, 0);
  corner(x0 + r, y1 - r, Math.PI / 2);
  corner(x0 + r, y0 + r, Math.PI);
  return out;
}

/** Рекомендуемая ширина тумбы под мойку (§9.2): 600 — одна чаша, 800 — две; не правило — зависит от изделия. */
export const recommendedSinkCabinet = (p: SinkPreset) => (p === 'double' || p === 'one_and_half' ? 800 : p === 'corner' ? 900 : 600);

export const defaultSinkObject = (): SinkObjectSpec => ({ preset: 'single', bowlDepth: 180 });

/** Предмет связан с другим (вытяжка ↔ шкаф под вытяжку, мойка ↔ тумба). */
export const linkedOf = (items: Record<Id, FurnitureItem>, f: Pick<FurnitureItem, 'linkedId'>): FurnitureItem | undefined => (f.linkedId ? items[f.linkedId] : undefined);

/** Встроено в столешницу (варочная панель, мойка-объект) — над нижним шкафом это не столкновение, а установка. */
export const inCounter = (f: Pick<FurnitureItem, 'type'>) => isHob(f) || isSinkObject(f);
/** Вытяжка в своём шкафу под вытяжку (связаны linkedId) — установка, а не пересечение (телескопическая, встроенная, под шкафом). */
export function hoodPair(a: Pick<FurnitureItem, 'id' | 'type' | 'linkedId'>, b: Pick<FurnitureItem, 'id' | 'type' | 'linkedId'>): boolean {
  const pair = (h: typeof a, k: typeof a) => isHood(h) && isHoodHousing(k) && (h.linkedId === k.id || k.linkedId === h.id);
  return pair(a, b) || pair(b, a);
}
/** Пара «прибор в столешнице + нижний модуль/столешница под ним» — не препятствие друг для друга. Так же раковина на своей тумбе
 * и смеситель на своей раковине (`mountOn`, 13.12.2026). */
export function counterPair(a: Pick<FurnitureItem, 'type' | 'elevation' | 'height'> & { id?: string; mountOn?: string }, b: Pick<FurnitureItem, 'type' | 'elevation' | 'height'> & { id?: string; mountOn?: string }): boolean {
  if ((a.mountOn && a.mountOn === b.id) || (b.mountOn && b.mountOn === a.id)) return true;
  const low = (x: Pick<FurnitureItem, 'elevation' | 'height'>) => x.elevation < 300 && x.elevation + x.height < 1200;
  return (inCounter(a) && low(b) && !inCounter(b)) || (inCounter(b) && low(a) && !inCounter(a));
}

// ───────────── зоны нагрева варочной (ТЗ UX-кухни §17) ─────────────

/** Число зон нагрева: своё или по ширине (узкая ≤ 400 — Domino, две; иначе четыре). */
export const hobZonesOf = (f: Pick<FurnitureItem, 'hobZones' | 'width'>): number => Math.max(1, Math.min(5, Math.round(f.hobZones ?? (f.width <= 400 ? 2 : 4))));

/** Раскладка зон в осях прибора (x — ширина от центра, y — к фасаду): центр и радиус, мм. Одна — для плана и 3D. */
export function hobZoneSpots(n: number, W: number, D: number): { x: number; y: number; r: number }[] {
  const r = Math.min(W, D) * 0.16;
  switch (n) {
    case 1:
      return [{ x: 0, y: 0, r: Math.min(W, D) * 0.3 }];
    case 2:
      // в ряд по глубине (Domino) или по ширине (широкая на две)
      return W < D * 0.9
        ? [
            { x: 0, y: -D / 4, r: Math.min(W * 0.32, r * 1.1) },
            { x: 0, y: D / 4, r: Math.min(W * 0.28, r) },
          ]
        : [
            { x: -W / 4, y: 0, r: r * 1.1 },
            { x: W / 4, y: 0, r },
          ];
    case 3:
      return [
        { x: -W / 4, y: -D / 4, r: r * 0.8 },
        { x: -W / 4, y: D / 4, r },
        { x: W / 5, y: 0, r: r * 1.2 },
      ];
    case 5:
      return [
        { x: -W / 3, y: -D / 4, r: r * 0.7 },
        { x: -W / 3, y: D / 4, r: r * 0.8 },
        { x: 0, y: 0, r: r * 1.1 },
        { x: W / 3, y: -D / 4, r: r * 0.8 },
        { x: W / 3, y: D / 4, r: r * 0.7 },
      ];
    default:
      return [
        { x: -W / 4, y: -D / 4, r: r * 0.8 },
        { x: W / 4, y: -D / 4, r },
        { x: -W / 4, y: D / 4, r },
        { x: W / 4, y: D / 4, r: r * 0.7 },
      ];
  }
}

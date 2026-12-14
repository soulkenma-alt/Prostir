// Отделка: материалы и то, что к чему приложено. Только данные (мм), без React/Konva — их же использует 3D и смета.
// Материалы — общие для проекта (Project.materials: свои и правленые стандартные), стандартные — в finishCatalog.ts.
// Отделка поверхностей — в варианте (Variant.finishes): пол комнаты/зоны/участка, сторона стены, потолок.
import type { Id, Point } from './types';

/** Категории материалов: покрытия пола, стен, потолка, слои пола, сопутствующие и погонаж. */
export type FinishCategory =
  // пол
  | 'laminate'
  | 'parquetBoard'
  | 'parquet'
  | 'engineered'
  | 'vinyl'
  | 'ceramic'
  | 'porcelain'
  | 'carpet'
  | 'linoleum'
  | 'selfLevel'
  // стены
  | 'paint'
  | 'wallpaper'
  | 'photoWallpaper'
  | 'decorPlaster'
  | 'wallPanels'
  | 'slats'
  | 'stone'
  // потолок
  | 'ceilingPaint'
  | 'ceilingPlaster'
  | 'stretch'
  | 'drywall'
  | 'rackCeiling'
  | 'ceilingPanels'
  // слои пола и сопутствующие
  | 'screed'
  | 'underlay'
  | 'waterproof'
  | 'insulation'
  | 'adhesive'
  | 'grout'
  | 'primer'
  // погонаж
  | 'skirting'
  | 'threshold'
  | 'profile'
  | 'molding'
  | 'cornice'
  | 'custom';

/** Где материал применяется. */
export type FinishSurfaceKind = 'floor' | 'wall' | 'ceiling' | 'layer' | 'trim';

export type MaterialUnit = 'm2' | 'pcs' | 'roll' | 'm' | 'kg' | 'l';

/** Схемы раскладки (что применимо — решает категория материала). */
export type LayoutPattern = 'straight' | 'offset' | 'diagonal' | 'herringbone' | 'chevron' | 'deck' | 'checker' | 'modular' | 'custom';

/** Стыковка обоев. */
export type WallpaperMatch = 'straight' | 'free' | 'offset';

export interface FinishMaterial {
  id: Id;
  name: string;
  category: FinishCategory;
  maker?: string;
  collection?: string;
  sku?: string;
  /** Элемент: длина × ширина, мм (доска, плитка, панель; у рулона — длина и ширина рулона). */
  length?: number;
  width?: number;
  thickness?: number;
  /** Цвет (#rrggbb) и рисунок для 3D. */
  color?: string;
  texture?: string;
  /** Рисунок с направлением (доска, обои с рисунком). */
  directional?: boolean;
  /** Раппорт обоев, мм. */
  repeat?: number;
  match?: WallpaperMatch;
  /** Способ укладки по умолчанию и шов, мм. */
  pattern?: LayoutPattern;
  joint?: number;
  /** В чём считается и продаётся. */
  unit: MaterialUnit;
  /** Сколько единиц в упаковке (м² в пачке ламината, шт. в коробке). */
  pack?: number;
  /** Цена: ПУСТО — цена не задана (это не «бесплатно»). */
  price?: number;
  priceFor?: 'unit' | 'pack';
  /** Ссылка на товар (смета, 12.12.2026). */
  url?: string;
  /** Смета: уже куплено (14.12.2026). */
  paid?: boolean;
  /** Запас, %. */
  waste?: number;
  /** Макс. длина покрытия без компенсационного шва, мм (по данным производителя; пусто — не проверяется). */
  maxRun?: number;
  /** Расход сопутствующего на 1 м² (кг, л) — клей, затирка, грунт. */
  usage?: number;
  /** Тёплый пол: можно ли, макс. температура поверхности (°C) — пример, сверять с производителем. */
  heat?: { ok: boolean; maxTemp?: number };
  /** Тепловое сопротивление слоя, м²·К/Вт (если известно). */
  thermalR?: number;
  notes?: string;
}

// ───────────── Пол ─────────────

export type FloorLayerKind = 'screed' | 'waterproof' | 'insulation' | 'underlay' | 'adhesive' | 'finish' | 'other';

/** Слой конструкции пола (снизу вверх). */
export interface FloorLayer {
  id: Id;
  kind: FloorLayerKind;
  thickness: number;
  materialId?: Id;
  name?: string;
}

export interface FloorLayout {
  pattern: LayoutPattern;
  /** Направление рядов, градусы (0 — вдоль оси X плана). */
  angle: number;
  /** Стартовая точка сетки (мм на плане); нет — от угла помещения. */
  origin?: Point;
  /** Смещение рядов — доля длины элемента (0,5 — вполовину). */
  offset?: number;
  joint?: number;
  /** Зазор у стен, мм. */
  wallGap?: number;
  /** Единое полотно: у покрытий с одним canvasId общая сетка (canvasId — id главного покрытия, его угол и начало). */
  canvasId?: Id;
  /** Модульный рисунок (geometry/floorLayout.ts). */
  modular?: 'squareHalf' | 'basket';
  /** Свой порог узкой подрезки, мм (нет — ⅓ элемента, не меньше 50). */
  narrow?: number;
  /** Свой запас, % (нет — у материала или по рисунку). */
  reserve?: number;
  /** Выбранный вручную рисунок по материалам (id материала → рисунок): вернулись к материалу — его рисунок, новый материал — его лучший. */
  picks?: Record<Id, { pattern: LayoutPattern; modular?: 'squareHalf' | 'basket'; offset?: number }>;
  /** Своя сетка: не продолжать сетку соседних комнат с тем же покрытием (geometry/floorSeams.ts, 14.12.2026). */
  ownGrid?: boolean;
  /** Ряд у порога со своими стыками — «стык у порога» (geometry/floorSeams.ts `doorJoin`): линия порога и середины швов. */
  doorRow?: { a: Point; b: Point; joints: Point[]; /** Способ и сосед — для подсветки выбранного в панели. */ mode?: 'center' | 'both' | 'one'; with?: Id };
}

/** К чему приложено покрытие пола: комната (метка), зона (метка зоны) или свой участок. */
export type FloorTarget = { kind: 'room'; labelId: Id } | { kind: 'zone'; labelId: Id } | { kind: 'area'; contour: Point[] };

export interface FloorFinish {
  id: Id;
  target: FloorTarget;
  /** Название участка («Плитка у входа»); нет — «Участок N». */
  name?: string;
  /** Финишное покрытие (то же, что у слоя 'finish'). */
  materialId?: Id;
  layers: FloorLayer[];
  /** Отметка основания от плиты перекрытия, мм (ниша под стяжку, ступень). */
  base?: number;
  layout?: FloorLayout;
  /** Плинтус (geometry/skirting.ts): материал; off — без плинтуса. Нет — плинтус есть, материал не выбран. */
  skirting?: { materialId?: Id; off?: boolean };
  /** Материал порогов в проёмах этого помещения. */
  thresholdMaterialId?: Id;
}

// ───────────── Стены ─────────────

/** Область на стороне стены, мм: x — вдоль стены от её начала, y — от пола вверх. */
export type WallRegion =
  | { kind: 'full' }
  | { kind: 'band'; from: number; to: number }
  | { kind: 'column'; from: number; to: number }
  | { kind: 'rect'; x0: number; x1: number; y0: number; y1: number }
  | { kind: 'poly'; points: Point[] };

export interface WallLayout {
  pattern: LayoutPattern;
  /** Начало раскладки на развёртке (x вдоль стены, y от пола). */
  origin?: Point;
  offset?: number;
  joint?: number;
  /** Плитка вертикально (длинной стороной вверх). */
  vertical?: boolean;
  /**
   * По горизонтали (14.12.2026, geometry/wallLayout.ts): corner — от угла комнаты (hRef — точка угла; подрезка в нём), center — по центру стены
   * (hRef — точка на стене), opening — по оси окна / ниши (hRef — id проёма), floor — по швам плитки пола, own — своё начало (origin.x). Нет — corner.
   */
  hMode?: 'corner' | 'center' | 'opening' | 'floor' | 'own';
  hRef?: Point | Id;
  /** По высоте: bottom — целая от низа области (от пола), top — целая сверху, center — по центру, at — шов на высоте vAt. Нет — bottom. */
  vMode?: 'bottom' | 'top' | 'center' | 'at';
  vAt?: number;
  /** Откосы окон и ниш — тоже плиткой. */
  reveals?: boolean;
  /** Свой порог узкой подрезки, мм; запас, %. */
  narrow?: number;
  reserve?: number;
}

/** Отделка стороны стены (side — как у проёма и точки: 'min' | 'max'). Области ниже по order перекрываются верхними. */
export interface WallFinish {
  id: Id;
  wallId: Id;
  side: 'min' | 'max';
  region: WallRegion;
  materialId?: Id;
  layout?: WallLayout;
  order: number;
  /** Фартук кухни (граница — от мебели и столешницы). */
  apron?: boolean;
  /** Пометка после разделения стены: перенос неоднозначный — пользователю проверить (model/finishOptions.ts). */
  review?: string;
  /** Свой цвет (краска, штукатурка под покраску), #rrggbb; нет — цвет материала. */
  color?: string;
  /** Число слоёв краски (нет — 2 у краски, 1 у прочего). */
  coats?: number;
}

// ───────────── Потолок ─────────────

/** Зона потолка: свой материал / цвет и, если drop > 0, свой уровень ниже основного (короб, островок). Контур — в плане, мм. */
export interface CeilingZone {
  id: Id;
  name?: string;
  contour: Point[];
  /** Вырезы в зоне (рамка-короб по периметру — внутренний контур). */
  holes?: Point[][];
  materialId?: Id;
  color?: string;
  /** На сколько ниже основного потолка, мм (0 — тот же уровень, только другая отделка). */
  drop: number;
}

export type CeilingDecorKind = 'cornice' | 'molding' | 'lightLine' | 'rosette';

/** Декоративный элемент потолка: длина — по периметру комнаты, по краям зон или своя; розетки — штуки. */
export interface CeilingDecor {
  id: Id;
  kind: CeilingDecorKind;
  materialId?: Id;
  along: 'perimeter' | 'zones' | 'custom';
  /** Своя длина, мм (along 'custom'). */
  length?: number;
  /** Штук (розетка). */
  count?: number;
}

export interface CeilingFinish {
  id: Id;
  labelId: Id;
  materialId?: Id;
  /** Высота чистого потолка от плиты перекрытия, мм; нет — по высоте стен. */
  height?: number;
  color?: string;
  coats?: number;
  zones?: CeilingZone[];
  decor?: CeilingDecor[];
}

// ───────────── Смета ─────────────

/** Строка работ или доп. расходов в смете (п. 57). Количество — своё или по площадям/длинам отделки. Цена пустая — не задана (≠ 0). */
export interface EstimateExtra {
  id: Id;
  kind: 'work' | 'extra';
  name: string;
  unit: string;
  qty?: number;
  qtyFrom?: 'floor' | 'wall' | 'ceiling' | 'skirting';
  price?: number;
  /** Оплачено (14.12.2026). */
  paid?: boolean;
}

export interface Finishes {
  floors: Record<Id, FloorFinish>;
  walls: Record<Id, WallFinish>;
  ceilings: Record<Id, CeilingFinish>;
  /** Работы и доп. расходы сметы — свои у каждого варианта отделки. */
  extras?: EstimateExtra[];
}

export const emptyFinishes = (): Finishes => ({ floors: {}, walls: {}, ceilings: {} });

/** Суммарная толщина пола и отметка чистого пола от плиты, мм. */
export function floorBuild(f: Pick<FloorFinish, 'layers' | 'base'>): { thickness: number; level: number } {
  const thickness = f.layers.reduce((a, l) => a + (Number.isFinite(l.thickness) ? Math.max(0, l.thickness) : 0), 0);
  return { thickness, level: (f.base ?? 0) + thickness };
}

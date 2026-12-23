// Ядро параметрической мебели: семейство = схема параметров + готовые конфигурации + одна функция формы.
// Из формы (build) берутся и 3D (детали), и план (вид сверху из тех же деталей), и контур для выбора/пересечений,
// и зоны трансформации для проверок — второго описания формы нет. Без React и Konva.
import { catalogEntry } from '../../model/catalog';
import { materialColor, materialDef, type MaterialGroup } from '../../model/materials';
import type { ParamSpec, ParamValue, ParamValues } from '../../model/param';
import type { FurnitureItem, Point } from '../../model/types';
import { Builder, ellipsePts, rectPts, type ItemLine, type ItemPart } from '../furniture/itemSolids';

// ───────────── Типы ─────────────

/** Внешний вид детали: цвет (на плане и в 3D) и материал (рисунок, глянец). */
export interface Look {
  color: string;
  material?: string;
}

/** Зона трансформации / открывания (в осях предмета): разложенный диван, выдвинутый ящик, откинутый стол, дверь душевой. */
export interface MotionZone {
  key: string;
  name: string;
  kind: 'unfold' | 'drawer' | 'door' | 'lift' | 'flap' | 'slide';
  /** Выпуклые части зоны (полный ход). */
  polys: Point[][];
  /** Зона на полпути (меньше половины хода — «почти не открывается», критично); нет — по polys. */
  half?: Point[][];
  /** По высоте от пола предмета (мм от низа предмета). */
  z0: number;
  z1: number;
  /** Уже в этом положении (разложен / выдвинут) — зона входит в контур, отдельно не проверяется. */
  active: boolean;
}

/** Дополнительная линия на плане (деление подушек, линия откидной части); dash — пунктир (скрытое, ход). */
export interface PlanMark {
  pts: Point[];
  closed?: boolean;
  dash?: boolean;
}

export interface ParamGeom {
  parts: ItemPart[];
  lines: ItemLine[];
  /** Реальный контур в текущем состоянии — выпуклые части (выбор, пересечения, препятствия). */
  outline: Point[][];
  motion: MotionZone[];
  marks: PlanMark[];
}

export type SectionId = 'size' | 'construction' | 'elements' | 'fronts' | 'fill' | 'materials' | 'mechanism' | 'extra';

export const SECTION_TITLES: Record<SectionId, string> = {
  size: 'Размеры',
  construction: 'Конструкция',
  elements: 'Секции и элементы',
  fronts: 'Фасады и открывание',
  fill: 'Наполнение',
  materials: 'Материалы и цвета',
  mechanism: 'Механизмы и состояния',
  extra: 'Дополнительно',
};

export interface Option {
  id: string;
  name: string;
}

export interface FieldDef {
  key: string;
  label: string;
  kind: 'length' | 'number' | 'select' | 'bool' | 'look';
  section: SectionId;
  options?: Option[];
  min?: number;
  max?: number;
  suffix?: string;
  /** Показывать только при условии (зависит от других параметров). */
  when?: (c: Ctx) => boolean;
  hint?: string;
  /** Для 'look': какие группы материалов предлагать. */
  groups?: MaterialGroup[];
  /** Для 'look': цвет по умолчанию, если не задано. */
  fallback?: string;
  /** Для 'length': кнопки быстрого выбора (стандартные размеры, без отдельных карточек каталога). */
  presets?: number[];
}

export interface StateDef {
  key: string;
  label: string;
  options: Option[];
  when?: (c: Ctx) => boolean;
}

export interface ConfigDef {
  id: string;
  name: string;
  v: ParamValues;
  size?: Partial<Pick<FurnitureItem, 'width' | 'depth' | 'height' | 'elevation'>>;
  /** Особая подборка (детская, балкон): в галерее видна только у предметов этой же подборки; общие — у всех. */
  group?: string;
}

/** Отдельно настраиваемый элемент (подушка, ящик, полотно): свои значения перекрывают общие. */
export interface ElementDef {
  key: string;
  name: string;
  fields: FieldDef[];
}

export interface Family {
  id: string;
  name: string;
  defaults: ParamValues;
  fields: FieldDef[];
  configs: ConfigDef[];
  states?: StateDef[];
  elements?: (c: Ctx) => ElementDef[];
  build: (c: Ctx) => ParamGeom;
  /** Параметры, вычисляемые из габарита, пока не заданы явно (матрас = ширина − боковины): габарит предмета главный. */
  computed?: Record<string, (c: Ctx) => ParamValue>;
  /** Миниатюра: вид сверху (кровать, стол, ковёр) или спереди (зеркало, стул, вешалка). */
  thumb?: 'top' | 'front';
  /** Размеры предмета, которые следуют за параметром (матрас → ширина кровати); null — не меняются. */
  sizeFor?: (c: Ctx, key: string, value: ParamValue) => Partial<FurnitureItem> | null;
  /** Замечания по конструкции (детская мебель: ограждения, лестницы) — в ⚠. */
  notes?: (c: Ctx) => { key: string; level: 'critical' | 'note'; text: string }[];
  /** Не мешает другим предметам (ковёр под мебелью, шторы у окна): не препятствие, не пересечение, не выталкивает. */
  passive?: boolean;
}

// ───────────── Реестр ─────────────

const FAMILIES = new Map<string, Family>();

export function registerFamily(f: Family): Family {
  FAMILIES.set(f.id, f);
  return f;
}

export const familyOf = (id: string): Family | undefined => FAMILIES.get(id);
export const allFamilies = (): Family[] => [...FAMILIES.values()];

/** Параметрическая спецификация предмета: своя или по карточке каталога (старые типы — так же, без миграции). */
export function paramOf(f: Pick<FurnitureItem, 'type' | 'param'>): ParamSpec | null {
  if (f.param) return FAMILIES.has(f.param.family) ? f.param : null;
  const e = catalogEntry(f.type)?.param;
  return e && FAMILIES.has(e.family) ? { family: e.family, config: e.config, v: {} } : null;
}

// ───────────── Контекст чтения параметров ─────────────

export class Ctx {
  readonly fam: Family;
  readonly cfg: ConfigDef | undefined;
  readonly W: number;
  readonly D: number;
  readonly H: number;
  constructor(
    readonly f: FurnitureItem,
    readonly spec: ParamSpec,
  ) {
    this.fam = FAMILIES.get(spec.family)!;
    this.cfg = this.fam.configs.find((c) => c.id === spec.config) ?? this.fam.configs[0];
    this.W = f.width;
    this.D = f.depth;
    this.H = f.height;
  }
  /** Значение: своё → конфигурации → по умолчанию семейства. */
  get(key: string): ParamValue | undefined {
    const own = this.spec.v[key];
    if (own !== undefined) return own;
    const calc = this.fam.computed?.[key];
    if (calc) return calc(this);
    return this.cfg?.v[key] ?? this.fam.defaults[key];
  }
  n(key: string, dflt = 0): number {
    const x = this.get(key);
    return typeof x === 'number' && Number.isFinite(x) ? x : dflt;
  }
  s(key: string, dflt = ''): string {
    const x = this.get(key);
    return typeof x === 'string' ? x : dflt;
  }
  b(key: string): boolean {
    return this.get(key) === true;
  }
  /** Параметр элемента: своё значение элемента или общее. */
  part(el: string, key: string): ParamValue | undefined {
    return this.spec.parts?.[el]?.[key] ?? this.get(key);
  }
  pn(el: string, key: string, dflt = 0): number {
    const x = this.part(el, key);
    return typeof x === 'number' && Number.isFinite(x) ? x : dflt;
  }
  /** Состояние механизма (нет — первое из вариантов). */
  st(key: string): string {
    const x = this.spec.state?.[key];
    if (typeof x === 'string') return x;
    return this.fam.states?.find((s) => s.key === key)?.options[0]?.id ?? '';
  }
  /** Внешний вид по параметру-материалу (материал из каталога или '#цвет'). */
  look(key: string, fallback: string, el?: string): Look {
    return toLook(el ? this.part(el, key) : this.get(key), fallback);
  }
}

export function toLook(v: ParamValue | undefined, fallback: string): Look {
  if (typeof v === 'string' && v) {
    if (v.startsWith('#')) return { color: v };
    if (materialDef(v)) return { color: materialColor(v, fallback), material: v };
  }
  return { color: fallback };
}

const ctxCache = new WeakMap<FurnitureItem, Ctx | null>();
const geomCache = new WeakMap<FurnitureItem, ParamGeom | null>();

export function ctxOf(f: FurnitureItem): Ctx | null {
  if (ctxCache.has(f)) return ctxCache.get(f)!;
  const spec = paramOf(f);
  const c = spec ? new Ctx(f, spec) : null;
  ctxCache.set(f, c);
  return c;
}

/** Форма зеркально относительно середины предмета (обход контуров — прежний). */
function mirrored(g: ParamGeom): ParamGeom {
  const poly = (pts: Point[]): Point[] => pts.map((p) => ({ x: -p.x, y: p.y })).reverse();
  return {
    ...g,
    parts: g.parts.map((p) => ({ ...p, poly: poly(p.poly), ...(p.holes ? { holes: p.holes.map(poly) } : {}) })),
    lines: g.lines.map((l) => ({ ...l, pts: l.pts.map((p) => ({ ...p, x: -p.x })) })),
    outline: g.outline.map(poly),
    motion: g.motion.map((m) => ({ ...m, polys: m.polys.map(poly), ...(m.half ? { half: m.half.map(poly) } : {}) })),
    marks: g.marks.map((m) => ({ ...m, pts: poly(m.pts) })),
  };
}

/** Форма параметрического предмета (кэш по ссылке предмета — предметы неизменяемые); null — не параметрический. */
export function paramGeom(f: FurnitureItem): ParamGeom | null {
  if (geomCache.has(f)) return geomCache.get(f)!;
  const c = ctxOf(f);
  let g: ParamGeom | null = null;
  if (c) {
    try {
      g = c.fam.build(c);
    } catch {
      g = null; // испорченные параметры — предмет рисуется габаритом, а не ломает план
    }
  }
  if (g && f.mirror) g = mirrored(g);
  geomCache.set(f, g);
  return g;
}

// ───────────── Конфигурации ─────────────

/** Ключи параметров-материалов: при смене конфигурации сохраняются (совместимые параметры). */
const lookKeys = (fam: Family) => new Set(fam.fields.filter((x) => x.kind === 'look').map((x) => x.key));

/** Что потеряется при переходе на конфигурацию: свои значения, которые она задаёт иначе, и свои настройки элементов. */
export function configLoses(spec: ParamSpec, to: ConfigDef): string[] {
  const fam = FAMILIES.get(spec.family);
  if (!fam) return [];
  const keep = lookKeys(fam);
  const lost = Object.keys(spec.v).filter((k) => !keep.has(k) && k in to.v && to.v[k] !== spec.v[k]);
  if (spec.parts && Object.keys(spec.parts).length) lost.push('настройки отдельных элементов');
  return lost.map((k) => fam.fields.find((x) => x.key === k)?.label ?? k);
}

/** Применить конфигурацию: её значения + размеры; материалы и параметры, которых она не задаёт, остаются. */
export function applyConfig(spec: ParamSpec, to: ConfigDef): Partial<FurnitureItem> {
  const v: ParamValues = {};
  for (const [k, x] of Object.entries(spec.v)) if (!(k in to.v)) v[k] = x;
  const param: ParamSpec = { family: spec.family, config: to.id, v, ...(spec.state ? { state: spec.state } : {}) };
  return { ...to.size, param };
}

/** Изменён ли предмет после выбора конфигурации (свои значения кроме материалов, свои элементы). */
export function configModified(spec: ParamSpec): boolean {
  const fam = FAMILIES.get(spec.family);
  if (!fam) return false;
  const keep = lookKeys(fam);
  return Object.keys(spec.v).some((k) => !keep.has(k)) || !!(spec.parts && Object.keys(spec.parts).length);
}

/** Правка параметра: новая спецификация (значение, равное конфигурации, убирается из своих). */
export function withValue(spec: ParamSpec, key: string, value: ParamValue | undefined, el?: string): ParamSpec {
  if (el) {
    const parts = { ...spec.parts };
    const own = { ...parts[el] };
    if (value === undefined) delete own[key];
    else own[key] = value;
    if (Object.keys(own).length) parts[el] = own;
    else delete parts[el];
    const out: ParamSpec = { ...spec, parts };
    if (!Object.keys(parts).length) delete out.parts;
    return out;
  }
  const fam = FAMILIES.get(spec.family);
  const cfg = fam?.configs.find((c) => c.id === spec.config);
  const base = cfg?.v[key] ?? fam?.defaults[key];
  const v = { ...spec.v };
  if (value === undefined || value === base) delete v[key];
  else v[key] = value;
  return { ...spec, v };
}

export function withState(spec: ParamSpec, key: string, value: string): ParamSpec {
  return { ...spec, state: { ...spec.state, [key]: value } };
}

// ───────────── Построение формы ─────────────

/** Сборщик деталей с материалами. Оси предмета: x — ширина, y — к фасаду (спинка на −D/2), z — от низа предмета. */
export class FB extends Builder {
  outline: Point[][] = [];
  motion: MotionZone[] = [];
  marks: PlanMark[] = [];
  /** Сегментов на окружность (упрощение крупных предметов не меняет контур проверок). */
  seg = 28;
  bx(key: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, l: Look, opacity?: number) {
    if (x1 - x0 > 0.5 && y1 - y0 > 0.5 && z1 - z0 > 0.5)
      this.parts.push({ key, poly: rectPts(x0, x1, y0, y1), z0, z1, color: l.color, ...(l.material ? { material: l.material } : {}), ...(opacity !== undefined ? { opacity } : {}) });
  }
  pl(key: string, poly: Point[], z0: number, z1: number, l: Look, extra: Partial<ItemPart> = {}) {
    if (z1 - z0 > 0.5 && poly.length >= 3) this.parts.push({ key, poly, z0, z1, color: l.color, ...(l.material ? { material: l.material } : {}), ...extra });
  }
  /** Цилиндр / эллиптический цилиндр (вертикальный). */
  cyl(key: string, cx: number, cy: number, rx: number, ry: number, z0: number, z1: number, l: Look, extra: Partial<ItemPart> = {}) {
    if (rx > 0.5 && ry > 0.5) this.pl(key, ellipsePts(cx, cy, rx, ry, this.seg), z0, z1, l, extra);
  }
  /** Горизонтальный цилиндр вдоль x (труба, перекладина) — ступеньками по высоте. */
  tubeX(key: string, x0: number, x1: number, cy: number, cz: number, r: number, l: Look) {
    const n = r < 15 ? 1 : 3;
    for (let k = 0; k < n; k++) {
      const za = cz - r + (2 * r * k) / n;
      const zb = cz - r + (2 * r * (k + 1)) / n;
      const zc = (za + zb) / 2 - cz;
      const half = Math.sqrt(Math.max(0, r * r - zc * zc));
      this.bx(key, x0, x1, cy - half, cy + half, za, zb, l);
    }
  }
  /** Ножки по углам прямоугольника: квадратные / круглые / металлические тонкие. */
  legs4(kind: string, x0: number, x1: number, y0: number, y1: number, h: number, l: Look, inset = 30, s = 45) {
    if (h <= 0.5 || kind === 'none') return;
    for (const x of [x0 + inset + s / 2, x1 - inset - s / 2])
      for (const y of [y0 + inset + s / 2, y1 - inset - s / 2]) {
        if (kind === 'round' || kind === 'metal') this.cyl('leg', x, y, kind === 'metal' ? 12 : s / 2, kind === 'metal' ? 12 : s / 2, 0, h, l, { noPlan: true });
        else this.bx('leg', x - s / 2, x + s / 2, y - s / 2, y + s / 2, 0, h, l);
      }
    // плановые ножки не рисуются поверх сиденья (под ним не видно)
    for (const p of this.parts) if (p.key === 'leg') p.noPlan = true;
  }
  rectOutline(x0: number, x1: number, y0: number, y1: number) {
    this.outline.push(rectPts(x0, x1, y0, y1));
  }
  zone(z: MotionZone) {
    this.motion.push(z);
  }
  mark(pts: Point[], dash = false, closed = false) {
    this.marks.push({ pts, ...(dash ? { dash } : {}), ...(closed ? { closed } : {}) });
  }
  done(): ParamGeom {
    return { parts: this.parts, lines: this.lines, outline: this.outline, motion: this.motion, marks: this.marks };
  }
}

/** Выпуклые части дуги-сектора кольца (радиусный диван): между углами a0..a1, радиусы r0..r1, центр (cx, cy). */
export function ringPieces(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, n: number): Point[][] {
  const out: Point[][] = [];
  for (let k = 0; k < n; k++) {
    const t0 = a0 + ((a1 - a0) * k) / n;
    const t1 = a0 + ((a1 - a0) * (k + 1)) / n;
    const p = (r: number, t: number) => ({ x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) });
    out.push([p(r0, t0), p(r1, t0), p(r1, t1), p(r0, t1)]);
  }
  return out;
}

export const opt = (...pairs: [string, string][]): Option[] => pairs.map(([id, name]) => ({ id, name }));

/** Предмет не мешает другим (ковёр, шторы): не препятствие и не пересечение. */
export function isPassive(f: Pick<FurnitureItem, 'type' | 'param'>): boolean {
  const p = paramOf(f);
  return !!(p && familyOf(p.family)?.passive);
}

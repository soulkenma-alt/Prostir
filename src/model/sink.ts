// Шкаф под мойку — назначение обычного нижнего шкафа (не отдельный вид мебели): мойка (1–2 чаши, глубина чаши,
// положение — своё или по вырезу столешницы) и защищённые объёмы под ней (сифон, шланги, фильтр, измельчитель,
// трубы у стены). Размеры объёмов по умолчанию — пример редактора, не паспорт: пока пользователь не отметил
// «сверено с паспортами», монтаж считается не проверенным. Всё в локальных осях шкафа (x — по ширине от центра,
// y — к фасаду, задняя грань −D/2), высоты — от пола (как у деталей cabinetParts).
import type { Id } from './types';
import type { SinkPreset, SinkShape } from './kitchenAppliance';

export type SinkVolumeKind = 'siphon' | 'hoses' | 'filter' | 'disposer';

/** Прямоугольный объём: x, y — в осях шкафа, z — от пола, мм. */
export interface SinkBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

export interface SinkSpec {
  bowls: 1 | 2;
  /** Своё положение (если не связана с вырезом): центр мойки по ширине от центра шкафа, мм. */
  x: number;
  /** Своя мойка в плане (если не связана с вырезом): по ширине шкафа и в глубину, мм. */
  width: number;
  depth: number;
  /** Глубина чаши от верха столешницы, мм. */
  bowlDepth: number;
  /** Связь с вырезом «мойка» столешницы: положение и размер — по вырезу. */
  link?: { countertopId: Id; cutoutId: Id };
  /** Фильтр под мойкой, измельчитель. */
  filter?: boolean;
  disposer?: boolean;
  /** Свои объёмы вместо примера: box — свой, null — убран пользователем. */
  volumes?: Partial<Record<SinkVolumeKind, SinkBox | null>>;
  /** Пользователь сверил размеры мойки и объёмов с паспортами. Нет — «монтаж не проверен». */
  verified?: boolean;
  /** Мойка выбрана в мастере кухни: монтаж (вырез столешницы этого типа) и сдвиг выреза вдоль ряда (крыло над соседним шкафом). */
  mount?: SinkMount;
  shift?: number;
  /** Мойка из мастера: форма и конфигурация чаш (нет — прежняя: прямоугольная, bowls чаш поровну). Крыло — по сдвигу выреза. */
  shape?: SinkShape;
  preset?: SinkPreset;
}

/** П-образная выемка ящика под мойкой: от задней стенки короба вперёд на depth, сверху вниз на height; x — центр от центра шкафа. */
export interface DrawerNotch {
  x: number;
  width: number;
  height: number;
  depth: number;
}

export const SINK_VOLUME_NAMES: Record<SinkVolumeKind | 'bowl' | 'pipe', string> = {
  bowl: 'Чаша мойки',
  siphon: 'Сифон',
  hoses: 'Шланги смесителя',
  filter: 'Фильтр',
  disposer: 'Измельчитель',
  pipe: 'Выход трубы',
};

/** Мойка по умолчанию: одна чаша, по центру шкафа, глубина чаши 180 — пример, сверять с паспортом мойки. */
export function defaultSink(width: number): SinkSpec {
  return { bowls: 1, x: 0, width: Math.min(500, Math.max(300, width - 100)), depth: 450, bowlDepth: 180 };
}

/** Шкаф может быть «под мойку»: обычный нижний (не угловой Г и не нестандартный корпус). */
export const canHostSink = (c: { corner?: unknown; shape?: unknown }, tier?: string) => !c.corner && !c.shape && tier !== 'upper' && tier !== 'tall';

// ───────────── мойка, которой ещё нет: подбор шкафа под неё (мастер «Собрать кухню») ─────────────

/** Вид будущей мойки: одна чаша, с крылом, полторы, две, угловая. */
export type SinkKind = 'single' | 'wing' | 'one_and_half' | 'double' | 'corner';
export type SinkMount = 'inset' | 'overlay' | 'undermount' | 'flush';
export const SINK_KIND_NAMES: Record<SinkKind, string> = { single: 'Одна чаша', wing: 'Чаша с крылом', one_and_half: 'Полторы чаши', double: 'Две чаши', corner: 'Угловая' };
export const SINK_MOUNT_NAMES: Record<SinkMount, string> = { inset: 'Врезная', overlay: 'Накладная', undermount: 'Подстольная', flush: 'Вровень со столешницей' };

/** Ответ «какая мойка нужна»: bowl — ширина основной чаши изнутри (нет — «не знаю», типовая), mount — монтаж (нет — врезная). */
export interface SinkChoice {
  kind: SinkKind;
  bowl?: number;
  mount?: SinkMount;
  /** Форма (нет — прямоугольная; угловая конфигурация — угловая форма). */
  shape?: SinkShape;
  /** Крыло: с какой стороны (нет — справа, как раньше). */
  wingSide?: 'left' | 'right';
  /** Конкретная модель: наружные размеры мойки, мм (нет — типовые по чаше). */
  width?: number;
  depth?: number;
}

/**
 * Допустимая мойка в мастере (ТЗ «Регрессии» §18.5): форма и конфигурация чаш раздельно, у каждой — свои размеры и монтаж.
 * id — устойчивый ключ (у перенесённых из прежних ответов — вид чаш: 'single', 'double'…).
 */
export interface SinkOption {
  id: string;
  shape: SinkShape;
  kind: SinkKind;
  wingSide?: 'left' | 'right';
  bowl?: number;
  mount: SinkMount;
  width?: number;
  depth?: number;
  /** Мойка уже куплена — размеры реальные, программа их не меняет. */
  purchased?: boolean;
}
/** Режим выбора мойки: конкретная модель / подобрать из разрешённых / автоматически. */
export type SinkMode = 'exact' | 'allowed' | 'auto';

/** Форма по умолчанию для вида чаш (угловая конфигурация — угловая форма). */
export const shapeForKind = (k: SinkKind): SinkShape => (k === 'corner' ? 'corner' : 'rect');

/** Короткое название мойки: «Прямоугольная, полторы чаши, крыло слева · 780×500». */
export function sinkOptionName(o: Pick<SinkOption, 'shape' | 'kind' | 'wingSide' | 'width' | 'depth' | 'bowl'>, shapes: Record<SinkShape, string>): string {
  const kind = o.kind === 'wing' ? `чаша с крылом ${o.wingSide === 'left' ? 'слева' : 'справа'}` : SINK_KIND_NAMES[o.kind].toLowerCase();
  const sh = o.kind === 'corner' ? shapes.corner : `${shapes[o.shape]}, ${kind}`;
  return sh + (o.width && o.depth ? ` · ${o.width}×${o.depth}` : o.bowl ? ` · чаша ${o.bowl}` : '');
}

/** Пресет чаш мойки-объекта по виду (крыло — одна чаша + крыло). */
export const presetOfKind = (k: SinkKind): SinkPreset => (k === 'double' ? 'double' : k === 'one_and_half' ? 'one_and_half' : k === 'corner' ? 'corner' : 'single');

/** Ширины шкафа под мойку по порядку. */
export const SINK_CABINET_WIDTHS = [450, 500, 600, 800, 900];
/** Типовая основная чаша по виду (когда размер не знают). */
const TYPICAL_BOWL: Record<SinkKind, number> = { single: 450, wing: 400, one_and_half: 340, double: 340, corner: 400 };
/** Типовая чаша по форме (круглая — диаметр, квадратная — сторона, овальная — ширина). */
const TYPICAL_SHAPE_BOWL: Partial<Record<SinkShape, number>> = { round: 450, square: 400, oval: 480 };
/** Малая чаша у «полторы», перегородка между чашами, крыло, борт врезной/накладной, борт подстольной под столешницей. */
const SMALL_BOWL = 160;
const BETWEEN = 20;
const WING = 400;
const RIM = 45;
const FLANGE = 30;
/** Чаши мойки — между боковинами шкафа (2 × 16) с запасом на крепёж. */
const SIDES = 32 + 28;
/** Чаша мойки спереди назад изнутри (типовая). */
const BOWL_DEPTH = 400;

/** Ширина всех чаш изнутри. */
export function sinkInnerWidth(c: SinkChoice): number {
  // конкретная модель: чаши — внутри наружного размера (борт врезной / накладной / вровень, фланец подстольной)
  if (c.width) return Math.max(200, c.width - 2 * ((c.mount ?? 'inset') === 'undermount' ? 0 : RIM) - (c.kind === 'wing' ? WING : 0));
  const b = c.bowl ?? (c.shape && TYPICAL_SHAPE_BOWL[c.shape]) ?? TYPICAL_BOWL[c.kind];
  if (c.kind === 'double') return 2 * b + BETWEEN;
  if (c.kind === 'one_and_half') return b + BETWEEN + SMALL_BOWL;
  return b;
}

/**
 * Шкаф под мойку: ширина (из типовых 450 / 500 / 600 / 800 / 900), вырез столешницы и пояснение. Угловая — угловой шкаф
 * (width 0: ширину задаёт угловой модуль). Правило: чаши помещаются между боковинами (+ крепёж); подстольная — ещё борт
 * с клипсами под столешницей; накладная — ложится на шкаф вместо столешницы, ширина шкафа = ширине мойки. Крыло лежит
 * над соседним шкафом и шире шкафа не делает.
 */
export function sinkCabinetFor(c: SinkChoice): {
  width: number;
  cutout: { width: number; depth: number };
  bowls: 1 | 2;
  wingShift: number;
  why: string;
  /** Форма выреза: круглая / овальная — по форме мойки, остальные — прямоугольный. */
  cutShape: 'rect' | 'round' | 'oval';
  shape: SinkShape;
  preset: SinkPreset;
} {
  const shape: SinkShape = c.kind === 'corner' ? 'corner' : (c.shape ?? 'rect');
  const inner = sinkInnerWidth(c);
  const mount = c.mount ?? 'inset';
  const need = mount === 'undermount' ? inner + 2 * FLANGE + SIDES : mount === 'overlay' ? inner + 2 * RIM + 30 : inner + SIDES;
  const width = c.kind === 'corner' ? 0 : (SINK_CABINET_WIDTHS.find((w) => w >= need) ?? 900);
  // подстольная с крылом не бывает: крыло — часть врезной / накладной / вровень
  const wing = c.kind === 'wing' && mount !== 'undermount' ? WING : 0;
  // глубина: своя у модели; круглая — как ширина чаши; иначе типовая чаша
  const bowlD = shape === 'round' ? inner : shape === 'square' ? Math.min(inner, BOWL_DEPTH + 40) : BOWL_DEPTH;
  const outD = c.depth ?? bowlD + 2 * RIM;
  const cut =
    mount === 'undermount'
      ? { width: inner, depth: c.depth ? c.depth - 2 * FLANGE : bowlD }
      : { width: (c.width ?? inner + 2 * RIM + wing) - 20, depth: outD - 20 };
  const bowls = c.kind === 'double' || c.kind === 'one_and_half' ? 2 : 1;
  const what = c.width ? `мойка ${c.width}×${c.depth ?? outD} мм` : c.bowl ? `чаша ${c.bowl} мм` : `типовая чаша ${(c.shape && TYPICAL_SHAPE_BOWL[c.shape]) ?? TYPICAL_BOWL[c.kind]} мм`;
  const why =
    c.kind === 'corner'
      ? 'Угловая мойка ставится в угловой шкаф — в Г-образной кухне программа возьмёт угловой под мойку.'
      : mount === 'overlay'
        ? `${SINK_KIND_NAMES[c.kind]}, ${what}: накладная мойка ложится на шкаф вместо столешницы — шкаф ${width} мм, мойку брать той же ширины.`
        : `${SINK_KIND_NAMES[c.kind]}, ${what}: чаши ${inner} мм${mount === 'undermount' ? ' + борт с креплениями под столешницей' : mount === 'flush' ? ' (борт утоплен в столешницу — фрезеровка уступа по контуру)' : ''} должны пройти между боковинами — шкаф ${width} мм.${wing ? ' Крыло ляжет над соседним шкафом.' : ''}`;
  // вырез с крылом — центр сдвинут на половину крыла: чаша над своим шкафом
  const cutShape = shape === 'round' && !wing ? 'round' : shape === 'oval' && !wing ? 'oval' : 'rect';
  // круглая: вырез — круг по меньшему размеру
  const cutout = cutShape === 'round' ? { width: Math.min(cut.width, cut.depth), depth: Math.min(cut.width, cut.depth) } : cut;
  const side = c.wingSide === 'left' ? -1 : 1;
  return { width, cutout, bowls, wingShift: (side * wing) / 2, why, cutShape, shape, preset: presetOfKind(c.kind) };
}

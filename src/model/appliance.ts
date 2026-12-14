// Установочные параметры встраиваемой техники (ТЗ 04, раздел 6): что за прибор, какая ниша ему нужна, зазоры,
// вентиляция, двери и крепление фасада — и откуда эти данные. Проверка «прибор в нише» → valid / warning-unverified / invalid.
// Примерные значения редактора — только для предварительного планирования, не норма: зелёный статус — лишь по данным
// паспорта (или введённым пользователем) при соблюдении всех известных условий.
// Только данные — без React, Konva, three.
import { catalogEntry } from './catalog';
import type { NicheKind } from './cabinet';
import type { FurnitureItem } from './types';

/** Источник данных: паспорт модели / ввёл пользователь / пример редактора / неизвестно. */
export type Evidence = 'verified-manual' | 'user-supplied' | 'generic-example' | 'unknown';
export type ApplianceCategory = 'fridge' | 'fridge-freezer' | 'oven' | 'microwave' | 'dishwasher' | 'hob' | 'cooker' | 'washer' | 'dryer' | 'hood' | 'other';
/** Встраивание: полностью (мебельный фасад), частично (видна панель), отдельностоящий. */
export type Installation = 'built-in' | 'semi' | 'freestanding';
export type ClearSide = 'left' | 'right' | 'top' | 'bottom' | 'rear' | 'front';
export type FitStatus = 'valid' | 'warning-unverified' | 'invalid';
export interface Dims3 {
  width: number;
  height: number;
  depth: number;
}

export interface ApplianceInstallSpec {
  /** Устойчивый id записи (в библиотеке и в проекте). */
  applianceId: string;
  category: ApplianceCategory;
  installation: Installation;
  manufacturer?: string;
  model?: string;
  referenceUrl?: string;
  evidence: Evidence;
  /** Габарит прибора (в предмете — его ширина/высота/глубина; здесь копия для библиотеки). */
  body?: Dims3;
  /** Требуемая чистая ниша: наименьшая и (если указана) наибольшая. */
  nicheMin?: Partial<Dims3>;
  nicheMax?: Partial<Dims3>;
  /** Зазоры вокруг прибора, мм (не задан ≠ 0). */
  clearance?: Partial<Record<ClearSide, number>>;
  ventilation?: { inletAreaCm2?: number; outletAreaCm2?: number; route?: string };
  door?: {
    hinge?: 'left' | 'right' | 'reversible';
    minOpeningAngleDeg?: number;
    /** Крепление мебельного фасада: на дверь прибора, по направляющей, нет фасада, неизвестно. */
    frontMount?: 'door-on-door' | 'sliding-rail' | 'none' | 'unknown';
    /** Двери прибора: одна, две одна над другой (холодильник/морозильник), рядом (Side-by-Side). */
    layout?: 'single' | 'top-bottom' | 'side-by-side';
    /** Граница дверей «одна над другой» — от низа прибора, мм. */
    split?: number;
  };
  service?: { extractionDepth?: number; rearAccess?: boolean };
  /** Стиральная/сушильная: колонна разрешена паспортом (с комплектом креплений). */
  stack?: { allowed?: boolean; kit?: string };
  /** Наименьшее расстояние «вытяжка — варочная поверхность» по инструкции модели, мм, по источнику нагрева (§8.4). */
  hoodMinClearance?: Partial<Record<import('./kitchenAppliance').HeatSource, number>>;
  /** Вырез в столешнице по данным модели (варочная панель), мм; не задан — неизвестен (§7.3). */
  cutout?: { width: number; depth: number };
  /** Воздуховод вытяжки: сечение и смещение центра от центра вытяжки, мм (§8.3). */
  duct?: { width: number; depth: number; x?: number };
  notes?: string[];
}

export const EVIDENCE_NAMES: Record<Evidence, string> = {
  'verified-manual': 'по инструкции модели',
  'user-supplied': 'введено мной',
  'generic-example': 'пример редактора',
  unknown: 'неизвестно',
};
export const CATEGORY_NAMES: Record<ApplianceCategory, string> = {
  fridge: 'холодильник',
  'fridge-freezer': 'холодильник с морозильником',
  oven: 'духовка',
  microwave: 'микроволновка',
  dishwasher: 'посудомойка',
  hob: 'варочная панель',
  cooker: 'плита с духовкой',
  washer: 'стиральная машина',
  dryer: 'сушильная машина',
  hood: 'вытяжка',
  other: 'другое',
};
export const INSTALL_NAMES: Record<Installation, string> = { 'built-in': 'полностью встраиваемая', semi: 'частично встраиваемая', freestanding: 'отдельностоящая' };
export const SIDE_NAMES: Record<ClearSide, string> = { left: 'слева', right: 'справа', top: 'сверху', bottom: 'снизу', rear: 'сзади', front: 'спереди' };

/** Категория и встраивание по типу из каталога (нет — не техника). */
export function applianceBase(f: Pick<FurnitureItem, 'type'>): { category: ApplianceCategory; installation: Installation } | null {
  const sym = catalogEntry(f.type)?.symbol;
  switch (sym) {
    case 'oven':
      return { category: 'oven', installation: 'built-in' };
    case 'microwave':
      return { category: 'microwave', installation: f.type === 'microwaveBuiltIn' ? 'built-in' : 'freestanding' };
    case 'dishwasher':
      return { category: 'dishwasher', installation: f.type === 'dishwasherBuiltIn' ? 'built-in' : 'freestanding' };
    case 'fridge':
      return { category: 'fridge-freezer', installation: f.type === 'fridgeUnitBuiltIn' ? 'built-in' : 'freestanding' };
    case 'washer':
      return { category: 'washer', installation: 'freestanding' };
    case 'dryer':
      return { category: 'dryer', installation: 'freestanding' };
    case 'hobInduction':
    case 'hobElectric':
      return { category: 'hob', installation: 'built-in' };
    case 'hood':
      return { category: 'hood', installation: 'built-in' };
    case 'stove':
      return { category: 'cooker', installation: 'freestanding' };
    default:
      return null;
  }
}

/**
 * Пример редактора (generic-example): требуемая ниша от габарита прибора. Только для предварительного планирования —
 * у конкретной модели свои числа. Встраиваемая духовка/СВЧ: лицевая панель шире ниши.
 */
function exampleNiche(cat: ApplianceCategory, inst: Installation, b: Dims3): Partial<Dims3> | undefined {
  if (inst === 'freestanding') return undefined; // нужна ниша = габарит + зазоры, которых пример не знает
  switch (cat) {
    case 'oven':
      return { width: b.width - 35, height: b.height - 10, depth: b.depth - 10 };
    case 'microwave':
      return { width: b.width - 35, height: b.height - 18, depth: b.depth - 50 };
    case 'dishwasher':
      return { width: b.width + 2, height: b.height, depth: b.depth - 10 };
    case 'fridge':
    case 'fridge-freezer':
      return { width: b.width, height: b.height + 5, depth: b.depth };
    default:
      return undefined;
  }
}

/** Установочные данные прибора: свои (в предмете) или пример редактора по типу. null — не техника. */
export function installSpecOf(a: Pick<FurnitureItem, 'type' | 'width' | 'height' | 'depth'> & { install?: ApplianceInstallSpec }): ApplianceInstallSpec | null {
  if (a.install) return { ...a.install, body: { width: a.width, height: a.height, depth: a.depth } };
  const base = applianceBase(a);
  if (!base) return null;
  const body = { width: a.width, height: a.height, depth: a.depth };
  return {
    applianceId: `example-${a.type}`,
    ...base,
    evidence: 'generic-example',
    body,
    nicheMin: exampleNiche(base.category, base.installation, body),
    ...(base.category === 'fridge-freezer' && base.installation === 'built-in' ? { door: { frontMount: 'unknown' as const, layout: 'single' as const } } : {}),
  };
}

/** Какие ниши принимают прибор. */
export function nicheKindsFor(s: ApplianceInstallSpec): NicheKind[] {
  const cat = s.category;
  if (cat === 'fridge' || cat === 'fridge-freezer') return s.installation === 'freestanding' ? ['fridgeFree', 'any'] : ['fridge', 'any'];
  if (cat === 'washer' || cat === 'dryer') return ['washer', 'any'];
  if (cat === 'oven' || cat === 'microwave' || cat === 'dishwasher') return [cat, 'any'];
  return [];
}

/** Ниша, в которой проверяем: чистые размеры проёма и закрыта ли она мебельным фасадом. */
export interface NicheBox extends Dims3 {
  kind: NicheKind;
  /** За фасадом шкафа (посудомойка, встроенный холодильник). */
  covered: boolean;
}

export interface FitProblem {
  text: string;
  /** Нехватка (или лишнее) в мм, если вычислимо. */
  mm?: number;
}
export interface FitResult {
  status: FitStatus;
  /** Почему нельзя (status invalid). */
  problems: FitProblem[];
  /** Что не подтверждено (status warning-unverified). */
  unverified: string[];
  /** Требуемая ниша, по которой проверяли (null — не задана, сравнение по габариту + зазорам). */
  need: Partial<Dims3> | null;
}

const DIM_NAMES: Record<keyof Dims3, string> = { width: 'ширине', height: 'высоте', depth: 'глубине' };
const r = (v: number) => Math.round(v);

/** Проверить прибор в нише. Ничего не исправляет. */
/** storage — прибор в нише «только хранение» (не включается): вентиляция, воздушные зазоры и фасад на двери не нужны, только габарит. */
export function checkFit(s: ApplianceInstallSpec, body: Dims3, n: NicheBox, opts: { storage?: boolean } = {}): FitResult {
  const storage = !!opts.storage;
  const problems: FitProblem[] = [];
  const unverified: string[] = [];
  const kinds = nicheKindsFor(s);
  if (!kinds.includes(n.kind)) {
    problems.push({ text: `ниша не для этого прибора (${CATEGORY_NAMES[s.category]}, ${INSTALL_NAMES[s.installation]})` });
  }
  // мебельный фасад крепится к двери прибора — у холодильника и посудомойки (у машинки в шкафу дверь шкафа своя)
  const onDoor = s.category === 'fridge' || s.category === 'fridge-freezer' || s.category === 'dishwasher';
  if (n.covered && onDoor && s.installation === 'freestanding' && !storage) {
    problems.push({ text: 'отдельностоящий прибор нельзя закрывать мебельным фасадом — нужна открытая ниша-обрамление' });
  }
  const cl = storage ? {} : (s.clearance ?? {});
  const need: Partial<Dims3> | null = !storage && s.nicheMin && Object.values(s.nicheMin).some((x) => x !== undefined) ? s.nicheMin : null;
  // требуемый размер: из паспорта (ниша) или габарит + известные зазоры
  const req: Dims3 = {
    width: need?.width ?? body.width + (cl.left ?? 0) + (cl.right ?? 0),
    height: need?.height ?? body.height + (cl.top ?? 0) + (cl.bottom ?? 0),
    depth: need?.depth ?? body.depth + (cl.rear ?? 0),
  };
  for (const k of ['width', 'height', 'depth'] as const) {
    const short = req[k] - n[k];
    if (short > 0.5) problems.push({ text: `не хватает ${r(short)} мм по ${DIM_NAMES[k]} (нужно ${r(req[k])}, ниша ${r(n[k])})`, mm: r(short) });
    const max = s.nicheMax?.[k];
    if (max !== undefined && n[k] - max > 0.5) problems.push({ text: `ниша больше допустимой на ${r(n[k] - max)} мм по ${DIM_NAMES[k]} (не больше ${r(max)})`, mm: r(n[k] - max) });
  }
  // что не подтверждено
  if (s.evidence === 'generic-example') unverified.push('размеры ниши — пример редактора, не паспорт модели');
  if (s.evidence === 'unknown') unverified.push('источник данных не указан');
  if (!need && !storage) unverified.push(`требуемая ниша не задана — сравнение по габариту прибора${Object.keys(cl).length ? ' и зазорам' : ''}`);
  const fridge = s.category === 'fridge' || s.category === 'fridge-freezer';
  if ((fridge || s.category === 'oven') && !storage) {
    const v = s.ventilation;
    if (!v || (v.inletAreaCm2 === undefined && v.outletAreaCm2 === undefined && !v.route)) unverified.push('вентиляция не задана — уточните монтажную схему');
  }
  if (s.installation === 'freestanding' && !storage) {
    const sides: ClearSide[] = fridge ? ['left', 'right', 'top', 'rear'] : ['top', 'rear'];
    const miss = sides.filter((k) => cl[k] === undefined);
    if (miss.length) unverified.push(`воздушные зазоры не заданы: ${miss.map((k) => SIDE_NAMES[k]).join(', ')}`);
  }
  if (n.covered && onDoor && s.installation !== 'freestanding' && !storage) {
    const m = s.door?.frontMount;
    if (s.installation === 'built-in' && (!m || m === 'unknown')) unverified.push('крепление мебельного фасада не задано');
    if (m === 'none') problems.push({ text: 'у прибора нет крепления мебельного фасада — его нельзя закрыть дверью шкафа' });
    if (s.installation === 'semi') unverified.push('частично встраиваемый: фасад ниже панели управления — проверьте по паспорту');
  }
  if ((s.category === 'washer' || s.category === 'dryer') && !storage && s.evidence !== 'verified-manual') unverified.push('масса, опора и подводы — по инструкции машины');
  const status: FitStatus = problems.length ? 'invalid' : unverified.length ? 'warning-unverified' : 'valid';
  return { status, problems, unverified, need };
}

/** Колонна стиральной и сушильной: допустима только по паспорту обеих машин. */
export function stackVerdict(a: ApplianceInstallSpec, b: ApplianceInstallSpec): { ok: boolean; text: string } {
  const sure = (s: ApplianceInstallSpec) => s.stack?.allowed === true && (s.evidence === 'verified-manual' || s.evidence === 'user-supplied');
  if (sure(a) && sure(b)) return { ok: true, text: `Колонна по паспорту${a.stack?.kit || b.stack?.kit ? ` (комплект: ${a.stack?.kit ?? b.stack?.kit})` : ''}` };
  if (a.stack?.allowed === false || b.stack?.allowed === false) return { ok: false, text: 'Паспорт не разрешает ставить эти машины колонной' };
  return { ok: false, text: 'Требуется проверить совместимость комплекта и монтажных креплений' };
}

/** Новая запись для своих данных (из предмета): «введено мной», без придуманных чисел. */
export function userSpecFrom(a: Pick<FurnitureItem, 'type' | 'width' | 'height' | 'depth'> & { install?: ApplianceInstallSpec }, id: string): ApplianceInstallSpec {
  const cur = installSpecOf(a);
  const base = applianceBase(a) ?? { category: 'other' as const, installation: 'built-in' as const };
  return {
    applianceId: id,
    category: cur?.category ?? base.category,
    installation: cur?.installation ?? base.installation,
    evidence: 'user-supplied',
    body: { width: a.width, height: a.height, depth: a.depth },
    ...(cur && cur.evidence !== 'generic-example' ? { nicheMin: cur.nicheMin, nicheMax: cur.nicheMax, clearance: cur.clearance, ventilation: cur.ventilation, door: cur.door, service: cur.service, stack: cur.stack, manufacturer: cur.manufacturer, model: cur.model, referenceUrl: cur.referenceUrl, notes: cur.notes } : {}),
  };
}

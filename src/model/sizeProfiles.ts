// Профили размеров кухни (ТЗ «Мебель → Кухня» v1.1, §2). Ровно три: «Стандарт программы» (прежние размеры редактора,
// не правится), «Стандарт Украины» (по умолчанию в новых проектах; проектные значения, не норматив), «Мой стандарт» (правится,
// хранится в проекте). Профиль — шаблон только при создании модуля: его размеры копируются в предмет (createdFromProfileId),
// уже поставленная мебель от смены профиля не меняется. Глубины — внешние, ВМЕСТЕ с фасадом. Без React и стора.
import { cabinetOf, defaultCabinet, type CabinetSpec } from './cabinet';
import type { CatalogItem } from './catalog';
import type { FurnitureItem } from './types';

export type ProfileId = 'program' | 'ukraine' | 'custom';

/** Значения профиля, мм (поля — как в ТЗ §4 KitchenProfile). */
export interface KitchenProfile {
  /** Нижний: корпус без ножек и столешницы. */
  baseBodyHeight: number;
  /** Ножки / цоколь. */
  legsHeight: number;
  /** Нижний: внешняя глубина с фасадом. */
  baseOuterDepth: number;
  facadeThickness: number;
  countertopDepth: number;
  countertopThickness: number;
  /** Отступ задней грани нижнего шкафа от стены (сервисная зона). */
  baseRearServiceGap: number;
  /** Верхний: внешняя глубина с фасадом, высота, низ от чистого пола. */
  wallOuterDepth: number;
  wallHeight: number;
  wallBottomZ: number;
  mezzanineHeight: number;
  /** Пенал: внешняя глубина с фасадом и высота (с опорами). */
  tallOuterDepth: number;
  tallHeight: number;
  /** Дополнительно: боковины/верх/низ, задняя стенка, зазор между фасадами, отступ цоколя внутрь. */
  panelThickness: number;
  backPanelThickness: number;
  facadeGap: number;
  toeKickInset: number;
}

export type ProfileKey = keyof KitchenProfile;

/** «Стандарт программы» — размеры редактора до профилей (нижние 600×600×850, верхние 350, пеналы 600×2100). */
export const PROGRAM: KitchenProfile = {
  baseBodyHeight: 750,
  legsHeight: 100,
  baseOuterDepth: 600,
  facadeThickness: 18,
  countertopDepth: 620,
  countertopThickness: 38,
  baseRearServiceGap: 0,
  wallOuterDepth: 350,
  wallHeight: 720,
  wallBottomZ: 1400,
  mezzanineHeight: 360,
  tallOuterDepth: 600,
  tallHeight: 2100,
  panelThickness: 16,
  backPanelThickness: 4,
  facadeGap: 2,
  toeKickInset: 50,
};

/** «Стандарт Украины» — распространённые проектные размеры, не ДСТУ: 60 + 500 + 40 = 600. */
export const UKRAINE: KitchenProfile = {
  ...PROGRAM,
  baseBodyHeight: 720,
  baseOuterDepth: 500,
  countertopDepth: 600,
  baseRearServiceGap: 60,
  wallOuterDepth: 320,
  tallOuterDepth: 570,
  tallHeight: 2140,
};

export const PROFILE_IDS: ProfileId[] = ['program', 'ukraine', 'custom'];
export const PROFILE_NAMES: Record<ProfileId, string> = { program: 'Стандарт программы', ukraine: 'Стандарт Украины', custom: 'Мой стандарт' };
export const PROFILE_NOTES: Record<ProfileId, string> = {
  program: 'Исходные размеры редактора: нижний 750 + ножки 100 = 850, глубина 600 с фасадом, столешница 620 × 38, верхние 350 × 720 на 1400, пенал 600 × 2100. Не правится.',
  ukraine:
    'Распространённые проектные размеры — предложение редактора, а не обязательный стандарт: нижний 720 + ножки 100 = 820, глубина 500 с фасадом, шкаф отступает от стены на 60, столешница 600 × 38 (свес 40), верхние 320 × 720 на 1400, пенал 570 × 2140.',
  custom: 'Свои значения. Хранится в проекте. Вычисляемые величины (высота нижнего, рабочая поверхность, свес) пересчитываются сами.',
};
export const DEFAULT_PROFILE: ProfileId = 'ukraine';
/** Версия кухонной схемы проекта (settings.kitchenSchemaVersion). */
export const KITCHEN_SCHEMA_VERSION = 1;

/** Подписи полей «Моего стандарта»: основные и дополнительные (раскрывающийся блок). */
export const PROFILE_FIELDS: { key: ProfileKey; label: string; extra?: boolean }[] = [
  { key: 'baseBodyHeight', label: 'Нижний: высота корпуса' },
  { key: 'legsHeight', label: 'Ножки / цоколь' },
  { key: 'baseOuterDepth', label: 'Нижний: глубина с фасадом' },
  { key: 'facadeThickness', label: 'Толщина фасада' },
  { key: 'countertopDepth', label: 'Столешница: глубина' },
  { key: 'countertopThickness', label: 'Столешница: толщина' },
  { key: 'baseRearServiceGap', label: 'Отступ шкафа от стены' },
  { key: 'wallOuterDepth', label: 'Верхний: глубина с фасадом' },
  { key: 'wallHeight', label: 'Верхний: высота' },
  { key: 'wallBottomZ', label: 'Верхний: низ от пола' },
  { key: 'mezzanineHeight', label: 'Антресоль: высота' },
  { key: 'tallOuterDepth', label: 'Пенал: глубина с фасадом' },
  { key: 'tallHeight', label: 'Пенал: высота' },
  { key: 'panelThickness', label: 'Боковины, верх, низ', extra: true },
  { key: 'backPanelThickness', label: 'Задняя стенка', extra: true },
  { key: 'facadeGap', label: 'Зазор между фасадами', extra: true },
  { key: 'toeKickInset', label: 'Отступ цоколя внутрь', extra: true },
];

/** Вычисляемые величины профиля (§2.2). */
export interface ProfileComputed {
  baseTotalHeight: number;
  baseBodyDepth: number;
  worktopZ: number;
  countertopFrontOverhang: number;
  wallGapAboveWorktop: number;
}

export function profileComputed(p: KitchenProfile): ProfileComputed {
  const baseTotalHeight = p.baseBodyHeight + p.legsHeight;
  const worktopZ = baseTotalHeight + p.countertopThickness;
  return {
    baseTotalHeight,
    baseBodyDepth: p.baseOuterDepth - p.facadeThickness,
    worktopZ,
    countertopFrontOverhang: p.countertopDepth - p.baseRearServiceGap - p.baseOuterDepth,
    wallGapAboveWorktop: p.wallBottomZ - worktopZ,
  };
}

export const lowerHeight = (p: KitchenProfile) => p.baseBodyHeight + p.legsHeight;
/** Высота рабочей поверхности: корпус + основание + столешница. */
export const worktopHeight = (p: KitchenProfile) => profileComputed(p).worktopZ;

/** Проверка значений «Моего стандарта»: что недопустимо (ошибка) и что требует подтверждения (утопленная столешница). */
export function profileProblems(p: KitchenProfile): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const f of PROFILE_FIELDS) {
    const v = p[f.key];
    const zeroOk = f.key === 'baseRearServiceGap' || f.key === 'legsHeight' || f.key === 'toeKickInset' || f.key === 'facadeGap';
    if (!Number.isFinite(v) || v < 0 || (!zeroOk && v === 0)) errors.push(`${f.label}: введите положительный размер`);
  }
  if (p.facadeThickness >= p.baseOuterDepth) errors.push('Фасад толще глубины нижнего шкафа');
  const c = profileComputed(p);
  if (c.countertopFrontOverhang < 0) warnings.push(`Столешница утоплена: шкаф выступает за неё на ${-c.countertopFrontOverhang} мм`);
  if (c.wallGapAboveWorktop < 0) warnings.push(`Верхние шкафы ниже рабочей поверхности на ${-c.wallGapAboveWorktop} мм`);
  return { errors, warnings };
}

/**
 * Правка поля «Моего стандарта» со связями §2.4: свес — вычисляемый; правка свеса пересчитывает отступ от стены
 * (не меньше 0), правка отступа — свес (может стать отрицательным → предупреждение в profileProblems).
 */
export function editProfile(p: KitchenProfile, key: ProfileKey | 'countertopFrontOverhang', value: number): KitchenProfile {
  if (key === 'countertopFrontOverhang') return { ...p, baseRearServiceGap: Math.max(0, p.countertopDepth - p.baseOuterDepth - value) };
  return { ...p, [key]: value };
}

export interface ResolvedProfile {
  id: ProfileId;
  name: string;
  values: KitchenProfile;
  editable: boolean;
}

/** Профиль по id (настройки проекта). Неизвестный id — «Стандарт Украины». */
export function resolveProfile(id: string | undefined, custom?: Partial<KitchenProfile>): ResolvedProfile {
  const pid: ProfileId = id === 'program' || id === 'custom' ? id : 'ukraine';
  const values = pid === 'program' ? PROGRAM : pid === 'custom' ? { ...UKRAINE, ...(custom ?? {}) } : UKRAINE;
  return { id: pid, name: PROFILE_NAMES[pid], values, editable: pid === 'custom' };
}

// ---------- миграция настроек проектов до ТЗ v1.1 ----------

/** Значения прежних профилей (этап G, 17.11.2026): глубины корпуса без фасада 18. Только для переноса в «Мой стандарт». */
const OLD_SERIES: Record<string, Partial<KitchenProfile>> = {
  vlada: { baseBodyHeight: 710, legsHeight: 100, baseOuterDepth: 460, wallOuterDepth: 320, wallHeight: 720, tallOuterDepth: 570, tallHeight: 2132 },
  'flat-lux': { baseBodyHeight: 720, legsHeight: 100, baseOuterDepth: 500, wallOuterDepth: 300, wallHeight: 720, tallOuterDepth: 570, tallHeight: 2340 },
};

/** Старый «Мой профиль» (поля этапа G) → поля KitchenProfile. */
function fromOldMy(my: Record<string, unknown>): Partial<KitchenProfile> {
  const n = (k: string) => (typeof my[k] === 'number' && Number.isFinite(my[k] as number) ? (my[k] as number) : undefined);
  const out: Partial<KitchenProfile> = {};
  const set = (k: ProfileKey, v: number | undefined) => v !== undefined && (out[k] = v);
  set('baseBodyHeight', n('lowerBody'));
  set('legsHeight', n('base'));
  set('baseOuterDepth', n('lowerDepth') !== undefined ? n('lowerDepth')! + 18 : undefined);
  set('wallOuterDepth', n('upperDepth') !== undefined ? n('upperDepth')! + 18 : undefined);
  set('wallHeight', n('upperHeight'));
  set('wallBottomZ', n('upperElevation'));
  set('mezzanineHeight', n('mezzanine'));
  set('tallOuterDepth', n('tallDepth') !== undefined ? n('tallDepth')! + 18 : undefined);
  set('tallHeight', n('tallHeight'));
  set('countertopThickness', n('ctThickness'));
  set('countertopDepth', n('ctDepth'));
  return out;
}

/**
 * Настройки профиля из файла: прежние id (ua, legacy, my, vlada, flat-lux) → program / ukraine / custom. Мебель не трогается.
 * hasKitchen — в проекте уже есть кухонные модули (проект до профилей открывается со «Стандартом программы»).
 */
export function migrateProfileSettings(raw: Record<string, unknown>, hasKitchen: boolean): { kitchenProfile: ProfileId; customProfile?: KitchenProfile } {
  const id = raw.kitchenProfile;
  const custom = raw.customProfile && typeof raw.customProfile === 'object' ? { ...UKRAINE, ...(raw.customProfile as Partial<KitchenProfile>) } : undefined;
  const oldMy = raw.myProfile && typeof raw.myProfile === 'object' ? fromOldMy(raw.myProfile as Record<string, unknown>) : undefined;
  const withCustom = (c?: KitchenProfile) => (c ? { customProfile: c } : {});
  if (id === 'program' || id === 'ukraine' || id === 'custom') return { kitchenProfile: id, ...withCustom(custom ?? (oldMy ? { ...UKRAINE, ...oldMy } : undefined)) };
  if (id === undefined) return { kitchenProfile: hasKitchen ? 'program' : 'ukraine', ...withCustom(custom) };
  if (id === 'legacy') return { kitchenProfile: 'program', ...withCustom(custom ?? (oldMy ? { ...UKRAINE, ...oldMy } : undefined)) };
  if (id === 'ua') return { kitchenProfile: 'ukraine', ...withCustom(custom ?? (oldMy ? { ...UKRAINE, ...oldMy } : undefined)) };
  if (id === 'my') return { kitchenProfile: 'custom', customProfile: custom ?? { ...UKRAINE, ...(oldMy ?? {}) } };
  if (typeof id === 'string' && OLD_SERIES[id]) return { kitchenProfile: 'custom', customProfile: custom ?? { ...UKRAINE, ...(oldMy ?? {}), ...OLD_SERIES[id] } };
  return { kitchenProfile: 'ukraine', ...withCustom(custom) };
}

// ---------- размеры новых модулей ----------

type Size = Pick<CatalogItem, 'width' | 'depth' | 'height' | 'elevation'>;
type Kind = 'lower' | 'upper' | 'tall' | 'hob' | null;

/** К какой группе профиля относится позиция каталога (null — профиль её не касается: техника, мебель комнат). */
export function profileKind(e: Pick<CatalogItem, 'type' | 'category' | 'symbol'>): Kind {
  if ((e.type === 'hobInduction' || e.type === 'hobElectric' || e.type === 'plumbing.sink') && e.category === 'Бытовая техника') return 'hob';
  if (e.category === 'Кухня — нижние') return 'lower';
  if (e.category === 'Кухня — высокие') return 'tall';
  if (e.category === 'Кухня — верхние' && e.type !== 'kitchenShelf' && e.type !== 'hood') return 'upper';
  return null;
}

/** Угловые и нестандартные позиции: ширина и глубина задают область на плане — профиль меняет высоту и глубину плеч. */
const KEEP_PLAN = new Set(['kitchen-corner', 'kitchenUpperCorner', 'kitchen-upper-diagonal', 'kitchen-tall-corner', 'base.corner.diagonal', 'base.corner.diagonal.sink', 'base.corner.sink', 'tall.corner.l']);

/** Размеры позиции каталога по профилю (что профиль не задаёт — как в каталоге). */
export function profiledSize(e: Pick<CatalogItem, 'type' | 'category' | 'symbol'> & Size, p: KitchenProfile): Size {
  const k = profileKind(e);
  const keep = KEEP_PLAN.has(e.type);
  switch (k) {
    case 'lower':
      return { width: e.width, depth: keep ? e.depth : p.baseOuterDepth, height: lowerHeight(p), elevation: 0 };
    case 'upper':
      // антресоль — своя высота, над верхним рядом (§3.3; дальше Z задаётся вручную)
      if (e.type === 'wall.mezzanine') return { width: e.width, depth: p.wallOuterDepth, height: p.mezzanineHeight, elevation: p.wallBottomZ + p.wallHeight };
      return { width: e.width, depth: keep ? e.depth : p.wallOuterDepth, height: p.wallHeight, elevation: p.wallBottomZ };
    case 'tall':
      // обрамление обычного холодильника: высота и ширина — от прибора и панелей, не от профиля (§3.7)
      if (e.type === 'tall.fridge.freestanding') return { width: e.width, depth: p.tallOuterDepth, height: e.height, elevation: 0 };
      return { width: e.width, depth: keep ? e.depth : p.tallOuterDepth, height: p.tallHeight, elevation: 0 };
    case 'hob':
      // варочная и мойка — по верхней поверхности столешницы (§7.3, §9): верх = рабочая поверхность
      return { ...e, elevation: profileComputed(p).worktopZ - e.height };
    default:
      return e;
  }
}

/** Отступ задней грани от стены для новой позиции: только нижние (§2.2); верхние и пеналы — у стены. */
export function profiledWallGap(e: Pick<CatalogItem, 'type' | 'category' | 'symbol'>, p: KitchenProfile): number {
  return profileKind(e) === 'lower' ? p.baseRearServiceGap : 0;
}

/** Конструкция по профилю: основание, глубины плеч углового; толщины — только для новых (full). */
export function profiledCabinet(f: FurnitureItem, c: CabinetSpec, e: Pick<CatalogItem, 'type' | 'category' | 'symbol'>, p: KitchenProfile, full = false): CabinetSpec {
  const k = profileKind(e);
  if (!k || k === 'hob') return c;
  let next = c;
  if ((k === 'lower' || k === 'tall') && next.base.kind !== 'none') next = { ...next, base: { ...next.base, height: p.legsHeight, ...(full ? { setback: p.toeKickInset } : {}) } };
  if (full) next = { ...next, body: p.panelThickness, back: p.backPanelThickness, facade: p.facadeThickness, gap: p.facadeGap };
  const d = k === 'upper' ? p.wallOuterDepth : k === 'tall' ? p.tallOuterDepth : p.baseOuterDepth;
  if (next.corner) {
    const dd = Math.min(d, f.width - 100, f.depth - 100);
    next = { ...next, corner: { ...next.corner, depthBack: dd, depthSide: dd } };
  }
  // диагональный угол: глубина плеч — по профилю (§3.7: 500 / 320 / 570)
  if (next.shape?.kind === 'diagonal' && KEEP_PLAN.has(e.type)) {
    const dd = Math.min(d, f.width - 100, f.depth - 100);
    next = { ...next, shape: { ...next.shape, size: dd, size2: dd } };
  }
  return next;
}

/** Новый предмет из каталога по профилю: размеры, конструкция, отступ от стены и источник (снимок профиля в экземпляре). */
export function applyProfileToNew(f: FurnitureItem, e: CatalogItem, prof: ResolvedProfile): FurnitureItem {
  const p = prof.values;
  const s = profiledSize(e, p);
  const kind = profileKind(e);
  const sized: FurnitureItem = { ...f, depth: s.depth, height: s.height, elevation: s.elevation };
  if (!kind || kind === 'hob') return sized;
  const gap = profiledWallGap(e, p);
  const tagged: FurnitureItem = { ...sized, createdFromProfileId: prof.id, ...(gap > 0 ? { wallGap: gap } : {}) };
  const c = f.cabinet ?? cabinetOf(tagged) ?? null;
  if (!c) return tagged;
  const base = f.cabinet ?? defaultCabinet(tagged);
  return { ...tagged, cabinet: profiledCabinet(tagged, base, e, p, true) };
}

/** Какие размеры предмета пользователь поменял после создания (для «Применить профиль» и сметы). */
export const DIMENSION_KEYS = ['width', 'depth', 'height', 'elevation', 'wallGap'] as const;
export function withOverrides(prev: FurnitureItem, next: FurnitureItem): FurnitureItem {
  if (!prev.createdFromProfileId) return next;
  const changed = DIMENSION_KEYS.filter((k) => Math.abs((next[k] ?? 0) - (prev[k] ?? 0)) > 0.01);
  if (!changed.length) return next;
  const set = new Set([...(prev.dimensionOverrides ?? []), ...changed]);
  return { ...next, dimensionOverrides: [...set] };
}

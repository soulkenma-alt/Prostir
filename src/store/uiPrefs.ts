// Удобства интерфейса, которые помнит браузер (не проект; вид окон — только до перезагрузки страницы): последняя категория каталога, закрепление, ширина, свёрнутая панель.
// Хранилище может быть недоступно (приватное окно, file://) — тогда просто значения по умолчанию.

/** Категории полосы слева. «Отделка»: finish — «Материалы», f* — остальные разделы бокового меню отделки. */
export type CatalogId = 'select' | 'plan' | 'openings' | 'furniture' | 'eng' | 'finish' | 'fcolor' | 'froller' | 'fstyle' | 'ffloor' | 'fwalls' | 'fceiling' | 'fzones' | 'flayout';
const CATALOG_IDS: readonly CatalogId[] = ['select', 'plan', 'openings', 'furniture', 'eng', 'finish', 'fcolor', 'froller', 'fstyle', 'ffloor', 'fwalls', 'fceiling', 'fzones', 'flayout'];

export interface UiPrefs {
  lastCatalog: CatalogId;
  catalogPinned: boolean;
  catalogWidth: number;
  /** Своя ширина правой панели, px (0 — по ширине окна). */
  panelWidth: number;
  panelCollapsed: boolean;
  kitchenPlace: 'single' | 'run' | 'build';
  /** Расширенный режим интерфейса (простой — без «Дополнительного»). */
  advanced: boolean;
  /** Пройденные уроки. */
  lessonsDone: string[];
  /** Урок при первом запуске уже предлагали. */
  tourOffered: boolean;
  /** Первый экран при запуске, когда план уже есть (false — только для пустого). */
  startScreen?: boolean;
  /** Избранные материалы (декор) в выборе материала — ТЗ 29.11 п. 49. */
  favMaterials?: string[];
  /** Последние свои цвета (до 8). */
  recentColors?: string[];
  /** «Мои цвета» — сохранённые пользователем (меню «Отделка» → «Цвет»). */
  myColors?: string[];
  /** Материалы / технический вид (п. 56). */
  finishView?: 'materials' | 'technical';
  /** Каталог мебели (ТЗ v2 §4): представление и раскрытые ветки (id узлов дерева). */
  catalogView?: 'rooms' | 'types';
  catalogOpen?: string[];
  /** Каталог страницами: выбранный раздел у каждого узла. */
  catalogSel?: Record<string, string>;
  /** Инженерия: раскрытые группы меню (ТЗ v2 §11). */
  engOpen?: string[];
  /** Схема шкафа: «Показывать размеры» (нет — показывать). Только вид: шкаф не меняется. */
  cabDims?: boolean;
  /** Техника сверху (ТВ, чайник, монитор) садится на мебель под ней (нет — да; Alt — на пол). 14.12.2026 */
  onFurniture?: boolean;
  /** Диагонали выбранной комнаты на плане (нет — скрыты). 20.12.2026 */
  roomDiagonals?: boolean;
  /** Ставить воду, слив и розетку вместе с сантехникой и стиральной (нет — да). 22.12.2026 */
  autoFixtures?: boolean;
}

const KEY = 'planner.ui';
export const CATALOG_MIN_W = 220;
export const CATALOG_MAX_W = 480;
/** Правая панель свойств: пределы своей ширины (ТЗ «Регрессии» §12). */
export const PANEL_MIN_W = 260;
export const PANEL_MAX_W = 600;
const DEFAULTS: UiPrefs = {
  lastCatalog: 'furniture',
  catalogPinned: false,
  catalogWidth: 280,
  panelWidth: 0,
  panelCollapsed: false,
  kitchenPlace: 'single',
  advanced: true,
  lessonsDone: [],
  tourOffered: false,
};

/** Что остаётся после перезагрузки страницы: личные настройки, цвета, избранное и пройденные уроки. Вид окон и меню — с начала (23.12.2026). */
const PERSONAL: readonly (keyof UiPrefs)[] = ['advanced', 'lessonsDone', 'tourOffered', 'startScreen', 'favMaterials', 'recentColors', 'myColors', 'autoFixtures'];

export function loadPrefs(): UiPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    const p = raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<UiPrefs>) } : DEFAULTS;
    const pw = Number(p.panelWidth) || 0;
    // рулетка переехала в «Выбор» (29.11.2026): старое 'measure' и неизвестные значения → 'select'
    const lastCatalog: CatalogId = CATALOG_IDS.includes(p.lastCatalog) ? p.lastCatalog : (p.lastCatalog as string) === 'measure' ? 'select' : DEFAULTS.lastCatalog;
    return {
      ...p,
      lastCatalog,
      catalogWidth: Math.min(CATALOG_MAX_W, Math.max(CATALOG_MIN_W, Number(p.catalogWidth) || DEFAULTS.catalogWidth)),
      panelWidth: pw ? Math.min(PANEL_MAX_W, Math.max(PANEL_MIN_W, pw)) : 0,
    };
  } catch {
    return DEFAULTS;
  }
}

export function savePrefs(patch: Partial<UiPrefs>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadPrefs(), ...patch }));
  } catch {
    /* без хранилища — не помним */
  }
}

/** Начальный вид: каталоги закрыты и не закреплены, панели обычной ширины, разделы меню — как при первом запуске. */
export function resetView(): void {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const old = JSON.parse(raw) as Partial<UiPrefs>;
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(PERSONAL.filter((k) => old[k] !== undefined).map((k) => [k, old[k]]))));
  } catch {
    /* без хранилища — и так с начала */
  }
}
// один раз на загрузку страницы, до того как вид прочитают стор и каталоги
resetView();

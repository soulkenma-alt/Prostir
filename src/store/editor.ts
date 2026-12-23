import { getDerived } from '../geometry/derived';
import type { PipeOfferState } from '../commands/pipeActions';
import type { FixtureOfferState } from '../commands/fixtureActions';
import { fitFullWall } from '../geometry/walls/windowCorner';
import { profileComputed, resolveProfile, type ResolvedProfile } from '../model/sizeProfiles';
import { rehostFinishes } from '../model/finishOptions';
import { syncWindowLinked } from '../geometry/walls/windowLink';
import { syncMounted } from '../geometry/furniture/fixtureMount';
import { create } from 'zustand';
import type { KitchenBuildSpec } from '../model/kitchenLayout';
import type { FinishMaterial } from '../model/finish';
import { docChange, docOf, pushCommand, sameDoc, type Command } from '../commands/command';
import { getActiveVariant, createProject, defaultOpening, replaceActiveVariant, uid } from '../model/factory';
import type { MyModule } from '../io/myModules';
import type { RollerTemplate } from '../io/rollerTemplates';
import type { PartLook } from '../model/partLooks';

/** Пипетка: сначала берёт цвет (look пуст), потом кладёт его; валик — шаблон. */
export type Brush = { kind: 'pipette'; look?: PartLook; label?: string; source?: string } | { kind: 'roller'; template: RollerTemplate };
import { captureFridges, fitFridgeHousings, syncHosted } from '../model/niches';
import { seatCounterItems } from '../geometry/kitchen/counterSeat';
import { syncCountertops } from '../geometry/kitchen/countertopLink';
import { syncFillers } from '../geometry/kitchen/fillers';
import { syncRecess } from '../model/recess';
import { syncSideExit } from '../geometry/eng/sideWall';
import { syncOnBox } from '../geometry/eng/boxHost';
import { offOpenings } from '../geometry/eng/openingClash';
import { syncFixturePoints } from '../geometry/eng/fixturePoints';
import { ownGeometryChange, shareBaseOpenings, shareGeometry } from '../model/variants';
import { assignNewToLayer } from '../model/userLayers';
import type { CatalogItem, KitchenModuleKind } from '../model/catalog';
import { recenterLabels, type WallAnchor } from '../model/ops';
import { ensureRoomLabels, ensureZoneLabels, relabelAfterEdit } from '../model/roomOps';
import { furnitureCrossedByWalls } from '../geometry/crossing';
import { followBoxes } from '../model/items';
import { followTees } from '../geometry/walls/tees';
import type {
  DuctBox,
  FurnitureItem,
  Id,
  KitchenTier,
  LayerId,
  LayerState,
  Opening,
  Point,
  Project,
  ProjectSettings,
  Underlay,
  Variant,
  WallKind,
  EngPoint,
  EngSystem,
  RouteLevel,
  RouteShape,
} from '../model/types';
import type { SnapResult } from '../geometry/snap';
import { bounds } from '../geometry/polygon';
import { blockersFor, type Blockers } from '../geometry/walls/constraints';
import { loadPrefs, savePrefs, type CatalogId } from './uiPrefs';

export type { CatalogId } from './uiPrefs';

export type Workspace = 'design' | 'finish';
/** Инструменты, доступные в «Отделке»: выбор, рука, рулетка, участок пола. */
export const FINISH_TOOLS: readonly ToolId[] = ['select', 'surface', 'marquee', 'pan', 'measure', 'floorArea', 'ceilingArea'];
export type ViewMode = '2d' | '3d' | 'elevation';
/** Развёртка: помещение (по метке; нет — по точке внутри), сторона стены, одна стена или все стены помещения подряд. */
/** Развёртка: поставить отверстие / нишу кликом или нарисовать контур по точкам (новое или у выбранного отверстия). */
export type ElevDraw = { mode: 'place'; niche: boolean } | { mode: 'outline'; niche?: boolean; openingId?: Id } | { mode: 'region' };

export interface ElevationTarget {
  roomLabel: Id | null;
  roomPoint: Point;
  wallId: Id | null;
  side: 'min' | 'max';
  all: boolean;
}
export type ToolId =
  | 'select'
  | 'wall'
  | 'rect'
  | 'split'
  | 'splitRoom'
  | 'parallel'
  | 'calibrate'
  | 'pan'
  | 'opening'
  | 'furniture'
  | 'kitchen'
  | 'measure'
  | 'box'
  | 'countertop'
  | 'point'
  | 'route'
  | 'heat'
  | 'floorArea'
  | 'ceilingArea'
  | 'floorLevel'
  | 'ceilingLevel'
  | 'surface'
  | 'marquee';

export type Selection =
  | { kind: 'none' }
  | { kind: 'walls'; ids: Id[] }
  | { kind: 'node'; id: Id }
  | { kind: 'room'; point: Point }
  | { kind: 'opening'; id: Id }
  /** Мебель; part — выбранная деталь конструкции (полка, дверь, ящик…). */
  | { kind: 'furniture'; ids: Id[]; part?: string }
  /** Короб; vertex / edge — выбранная вершина или сторона (у одного короба). */
  | { kind: 'box'; ids: Id[]; vertex?: number; edge?: number }
  /** Столешница; part — выбранная вершина, сторона или вырез. */
  | { kind: 'points'; ids: Id[] }
  /** Трасса; vertex — выбранная вершина. */
  | { kind: 'route'; id: Id; vertex?: number; segment?: number }
  | { kind: 'heat'; id: Id }
  /** Отделочный материал (из библиотеки «Отделка»; на плане не виден). */
  | { kind: 'material'; id: Id }
  | { kind: 'countertop'; id: Id; part?: { kind: 'vertex' | 'edge'; index: number } | { kind: 'cutout'; id: Id } };

/** Что под курсором (лёгкая подсветка «что выберется»). */
export type Hover =
  | { kind: 'room'; key: string }
  | { kind: 'wall'; id: Id }
  | { kind: 'opening'; id: Id }
  | { kind: 'furniture'; id: Id }
  | { kind: 'box'; id: Id }
  | { kind: 'countertop'; id: Id }
  | { kind: 'point'; id: Id }
  | { kind: 'route'; id: Id }
  | { kind: 'heat'; id: Id }
  /** Отделочный материал (из библиотеки «Отделка»; на плане не виден). */
  | { kind: 'material'; id: Id }
  | { kind: 'rotate' }
  | null;

/** screen = world · scale + (x, y). scale — пикселей на мм. */
export interface View {
  scale: number;
  x: number;
  y: number;
}

export interface OverlayLabel {
  at: Point;
  text: string;
  /** Угол текста, радианы. */
  angle?: number;
}

/** Временная графика инструментов. */
export interface Overlay {
  previewVariant?: Variant;
  snap?: SnapResult | null;
  guides?: { from: Point; to: Point }[];
  markers?: Point[];
  labels?: OverlayLabel[];
  outline?: Point[];
  /** Открытая ломаная (трасса в процессе рисования) — не замыкается. */
  path?: Point[];
  /** Начальная точка, в которую можно замкнуть контур (подсвечивается). */
  closeTarget?: Point;
  /** Проёмы-призраки (ещё не поставленные). */
  previewOpenings?: Opening[];
  /** Магнитное выравнивание: линии и углы, с которыми совпало (яркая подсветка). */
  alignGuides?: { from: Point; to: Point }[];
  alignTargets?: Point[];
  /** Короб-призрак. */
  previewBoxes?: DuctBox[];
  /** Мебель-призрак. */
  previewFurniture?: FurnitureItem[];
  /** Размерные линии (расстояния до стен и предметов). */
  dims?: { from: Point; to: Point; text: string }[];
  /** Инженерная точка-призрак. */
  previewPoints?: EngPoint[];
  /** Спинкой к стене: подсвеченный участок стены за спинкой и подпись «спинкой к стене». */
  backWall?: { a: Point; b: Point; out: Point; gap?: number };
  /** Пометки ориентации (спинка, стрелка к фасаду) у переносимой мебели. */
  orient?: FurnitureItem[];
  /** «Собрать кухню» вручную: стены, которые можно выбрать, выбранные (с номером) и под курсором. */
  wallPick?: { faces: { a: Point; b: Point }[]; picked: { a: Point; b: Point; n: number; out: Point }[]; hover?: { a: Point; b: Point; picked: boolean; out: Point } };
}

export interface ToolStatus {
  hint: string;
  /** Инструмент ждёт ввода длины с клавиатуры / с экранной клавиатуры. */
  acceptsLength: boolean;
  lengthPrompt?: string;
  /** Текущее значение (по курсору) — подставляется в поле ввода, чтобы его можно было поправить. */
  lengthInitial?: string;
  /** Есть что завершить (кнопка «Готово» на телефоне). */
  canFinish?: boolean;
  /** Шаг построения для строки над планом («Укажите первую точку», «Обведите участок», «Замкните контур») и сколько точек поставлено. */
  step?: { text: string; points: number };
}

export type Dialog =
  | {
      kind: 'number';
      title: string;
      initial?: string;
      withAngle?: boolean;
      /** Разрешить ввод двух размеров «Ш x Д». */
      allowTimes?: boolean;
      onSubmit: (value: string, second?: string) => void;
    }
  | { kind: 'text'; title: string; initial: string; onSubmit: (value: string) => void; message?: string; label?: string; confirmText?: string }
  | { kind: 'confirm'; title: string; message: string; onConfirm: () => void }
  | {
      /** Несколько вариантов ответа (вместо системного confirm). keep — не закрывать кликом мимо и Esc (нужен ответ). */
      kind: 'choice';
      title: string;
      message: string;
      options: { label: string; primary?: boolean; hint?: string; run: () => void }[];
      keep?: boolean;
      /** Сравнение слоёв «Сейчас / После замены» (смена покрытия пола) — таблицей под сообщением. */
      compare?: LayerCompare[];
    }
  | {
      kind: 'checklist';
      title: string;
      message: string;
      items: { id: string; label: string; checked: boolean; hint?: string; disabled?: boolean; group?: string }[];
      /** Заголовки групп (по item.group) с кнопками «Выбрать все» / «Снять все» (стили интерьера, 15.12.2026). */
      groupButtons?: boolean;
      confirmText?: string;
      /** Поле названия над списком (например, «Мои модули»); значение — вторым аргументом. */
      name?: { label: string; initial: string };
      /** Ничего не отмечено — кнопка недоступна. */
      needOne?: boolean;
      /** Отмеченное сочетание не допускается: текст причины (кнопка недоступна); null — можно. */
      problem?: (checkedIds: string[]) => string | null;
      onConfirm: (checkedIds: string[], name?: string) => void;
    };

export interface ContextMenuState {
  x: number;
  y: number;
  world: Point;
  /** Открыто кнопкой «…» — меню для текущего выделения, без поиска под пальцем. */
  fromSelection?: boolean;
}

interface EditorState {
  project: Project;
  past: Command[];
  future: Command[];
  /** Состояние до начала перетаскивания; пока не null — изменения не в истории. */
  previewBase: Project | null;

  view: View;
  viewSize: { w: number; h: number };
  tool: ToolId;
  /** zone — «Граница» рисует границу зоны внутри комнаты. */
  newWall: { kind: WallKind; thickness: number; zone?: boolean };
  selection: Selection;
  overlay: Overlay;
  toolStatus: ToolStatus;
  cursor: Point | null;
  lengthInput: string | null;
  spaceDown: boolean;
  contextMenu: ContextMenuState | null;
  dialog: Dialog | null;
  panelOpen: boolean;
  /** Телефон: открытая нижняя панель — наполовину или почти на весь экран (закрыта — видна только шапка). */
  sheet: 'half' | 'full';
  /** Только чертёж или 3D: панели спрятаны (кнопка у угла чертежа). */
  fullscreen: boolean;
  /** Телефон: «Свободно» — следующий перенос мебели без привязки, разворота и выталкивания (как Alt); сбрасывается после него. */
  freeMove: boolean;
  autosavedAt: number | null;
  /**
   * Автосохранение приостановлено: при запуске сохранённое не прочиталось — пока пользователь не решит,
   * поверх ничего не пишем. unavailable — браузер не дал прочитать хранилище; invalid — данные не проходят проверку
   * (kept — их копия отложена отдельно).
   */
  autosaveBlocked: { kind: 'unavailable' | 'invalid' | 'conflict'; detail: string; kept?: boolean } | null;
  /** Режим «Скорректировать исходную планировку»: правка перегородок и проёмов исходного варианта разрешена (вне истории). */
  baselineEdit: boolean;
  /** Показать на плане демонтаж / монтаж относительно исходной планировки (вне истории). */
  rebuildView: boolean;
  /** Какую мебель показывать при «Демонтаж / монтаж» (п. 17; вне истории). */
  rebuildFurn: Record<import('../model/furnitureStatus').FurnStatus, boolean>;
  message: { text: string; at: number } | null;
  /** Что мешало последней отклонённой правке (подсветка на плане, «Открепить»); сбрасывается любой правкой. */
  blockers: Blockers | null;
  /** Подогнать вид под план, когда станет известен размер холста. */
  needsFit: boolean;
  /** Опорная точка при изменении длины/угла стены: A, B или центр. */
  wallAnchor: WallAnchor;
  /** Шаблон проёма для инструмента «Проём». */
  openingTemplate: Omit<Opening, 'id' | 'wallId' | 'offset'>;
  /** Размер нового проёма не меняли вручную: дверь подбирается по комнатам (ванная 600, кухня 700, балкон — балконная). */
  openingAuto: boolean;
  /** «Заполнить окнами»: больше нуля — у выбранных стен раздел открыт сразу (счётчик — заново при каждом входе). */
  fillOpen: number;
  /** Выбранный в библиотеке предмет для расстановки. */
  furnitureTemplate: CatalogItem | null;
  /**
   * Новый, ещё не поставленный предмет (режим добавления): панель правит его, а не выбранный на плане.
   * id — DRAFT_ID; при установке получает свой id и сохраняет всё заданное.
   */
  furnitureDraft: FurnitureItem | null;
  /** Выбранная деталь на чертеже нового предмета. */
  draftPart: string | undefined;
  /** Настройки кухонного ряда. */
  kitchen: { tier: KitchenTier; kind: KitchenModuleKind; width: number };
  /** Как ставить модули из «Мебель → Кухня»: по одному или в ряд от угла (инструмент «Кухня»). */
  kitchenPlace: 'single' | 'run' | 'build';
  /** «Собрать кухню»: выбранные стены и параметры (пока идёт сборка; не в истории). */
  kitchenBuild: KitchenBuildSpec | null;
  /** «Собрать кухню» с опросом и вариантами (ТЗ «Умная кухня», этап 2); не в истории и не в проекте. */
  kitchenWizard: import('../commands/kitchenWizardActions').KitchenWizardState | null;
  /** Ждём клик по стене: «Параллельно стене» для выбранной мебели. */
  pickWall: 'parallel' | null;
  /** Ждём клик по линии плана: «Шов сюда» для покрытия id с отступом offset мм (14.12.2026). */
  seamPick: { id: Id; offset: number } | null;
  /** Предпросмотр пересчёта столешницы по модулям (id) — на плане призрак, в панели список изменений. */
  ctRebuild: Id | null;
  /** Свес столешницы «по нижним модулям», мм; null — по профилю (Украина 40, программа 20). */
  ctOverhang: number | null;
  hover: Hover;
  /** Шаблон короба для инструмента «Короб». */
  /** role: колонна (round — круглая) или балка (width — ширина, depth — насколько выступает вниз от потолка); нет — короб. */
  boxTemplate: { shape: 'rect' | 'poly'; width: number; depth: number; height: number | null; series?: boolean; role?: 'column' | 'beam'; round?: boolean };
  /**
   * Каталог слева (рядом с полосой значков): открытая категория, закреплён ли, ширина.
   * Незакреплённый лежит поверх плана; закреплённый — рядом с планом.
   */
  catalog: CatalogId | null;
  catalogPinned: boolean;
  catalogWidth: number;
  /** Вкладка каталога «Инженерия»: точки или щиток (группы). */
  engTab: 'points' | 'groups' | 'heat' | 'routes';
  /** Новый тёплый пол: кабель или маты, вся комната или свой контур. */
  heatTemplate: { kind: 'cable' | 'mat' | 'water'; mode: 'room' | 'contour' };
  /** Правая панель свёрнута (компьютер). */
  panelCollapsed: boolean;
  /** Своя ширина правой панели, px (0 — по ширине окна); помнит браузер. */
  panelUserWidth: number;
  /** Рабочее пространство (ТЗ 29.11 п. 5): проектирование — форма и расстановка; отделка — только выбор и материалы. */
  workspace: Workspace;
  /** План (2D), объёмный вид (3D) или развёртка стены; вид камеры и показ стен в 3D. */
  viewMode: ViewMode;
  /** Что показывает развёртка (нет — по выбранному или первой комнате). */
  elevation: ElevationTarget | null;
  elevDraw: ElevDraw | null;
  /** Широкая панель свойств (конструктор мебели). */
  panelWide: boolean;
  /** Активный свой слой: новые объекты попадают в него (null — без слоя). Окно «Слои». */
  activeUserLayer: Id | null;
  layersOpen: boolean;
  /** «Мои модули» (свои шаблоны мебели, из браузера). */
  myModules: MyModule[];
  /** Шаблоны валика (браузер, io/rollerTemplates.ts). */
  rollerTemplates: RollerTemplate[];
  /** Пипетка / валик в «Отделке»: клик по объекту красит его, пока не Esc / ПКМ (commands/brushActions.ts). */
  brush: Brush | null;
  /** Счётчик правок «Моих цветов» (они в localStorage) — чтобы палитра перерисовалась. */
  myColorsRev?: number;
  /** Показ: материалы (цвет, рисунки) или технический вид (без рисунков, ясные контуры, подписи материалов) — ТЗ 29.11 п. 56; модель не меняется. */
  finishView: 'materials' | 'technical';
  view3d: {
    /** Место, открытое на плане перед 3D (центр и высота видимой области, мм): 3D начинается с него; null — как оставили. */
    from?: { x: number; y: number; h: number } | null;
    camera: 'persp' | 'iso' | 'top' | 'front' | 'back' | 'left' | 'right' | 'wall';
    /** «Сбросить ракурс» (растёт при каждом нажатии): стандартный вид текущего режима. */
    reset: number;
    /** «На стену»: стена, на которую смотрит камера. */
    wall: Id | null;
    walls: 'solid' | 'transparent' | 'hidden';
    /** Открыть дверцы и выдвинуть ящики (выбранной мебели или всей), угол дверей; скрыть фасады. */
    open: boolean;
    angle: number;
    hideFronts: boolean;
    /** У кого открыто / скрыты фасады; null и нет — у всей мебели (ui/view3dOpen.ts). */
    openFor?: Id[] | null;
    hideFor?: Id[] | null;
    /** Открыть двери и створки окон. */
    openings?: boolean;
    /** Показать потолок (отделка потолка) при виде снаружи; изнутри комнаты он виден всегда. */
    ceiling?: boolean;
    /** Подписи инженерии («Горячая», «Радиатор»…); нет — показаны. */
    engLabels?: boolean;
    /** Камера на выбранный объект (0 — весь план; растёт при каждом нажатии). */
    focus: number;
    /** Показана только эта комната (точка внутри неё); null — вся квартира. */
    room: Point | null;
  };
  /** Инженерия: выбранный тип точки, библиотека точек, щиток (группы), параметры новой трассы. */
  pointTemplate: string | null;
  /** «Свой блок…» (розеток, с выключателями): состав для следующих точек, по карточке каталога. */
  socketTemplate: Record<string, Partial<Pick<EngPoint, 'type' | 'sockets' | 'socketsVertical' | 'power' | 'frame' | 'form' | 'size' | 'connection' | 'portSide' | 'ports'>>>;
  routeTemplate: { system: EngSystem | 'auto'; level: RouteLevel; levelHeight: number; closed: boolean; groupId: Id | null; shape: RouteShape };
  /** Окно настроек (⚙) и список проверок (⚠). */
  settingsOpen: boolean;
  /** Открыто первое окно «С чего начать» — предложение урока ждёт. */
  startOpen: boolean;
  /** Окно «Экспорт PNG». */
  exportOpen: boolean;
  /** Окно «Резервные версии». */
  backupsOpen: boolean;
  warningsOpen: boolean;
  /** Пункт проверки, выбранный в списке ⚠: его зона подсвечивается на плане несколько секунд. */
  warnFocus: string | null;
  /** Выбранный кухонный ряд: стена, её сторона и угол начала. */
  kitchenRun: { wallId: Id; side: 'min' | 'max'; fromStart: boolean } | null;
  /** Окно «Как пользоваться?»: вкладка и инструмент, справку которого раскрыть. */
  help: { tab: 'lessons' | 'tools' | 'keys'; tool?: ToolId } | null;
  /** Идущий урок: id и номер шага. */
  lesson: { id: string; step: number } | null;
  /** Простой режим: «Дополнительное» и подсказки клавиш скрыты. */
  advanced: boolean;
  /** «Мои материалы» (из браузера) и открытая вкладка библиотеки отделки. */
  myMaterials: FinishMaterial[];
  finishTab: 'floor' | 'wall' | 'ceiling' | 'layer';
  /** Какое покрытие пола раскрыто в свойствах комнаты. */
  floorFocus: string | null;
  /** Открытая из «Зон отделки» область: стена — карточка области, потолок — зона (подсветка и раскрытие). */
  finishFocus: Id | null;
  /** Какой раздел пола раскрыть при переходе ("layout" — из каталога «Раскладка»). */
  floorOpen: string | null;
  /** «Отделка»: какой раздел комнаты раскрыть (Пол / Стены / Потолок) — меню слева и «Выбор поверхности». */
  finishSection: 'floor' | 'walls' | 'ceiling' | null;
  /** Отмеченные комнаты в «Отделке» (метки) — одна отделка на несколько комнат; справа — что на них положить (11.12.2026). */
  finishMarked: Id[];
  /** Предложенные розетки и выводы — ждут «Поставить» (вне истории). */
  fixtureOffer: FixtureOfferState | null;
  /** Предложенные трубы — ждут «Проложить» (вне истории). */
  pipeOffer: PipeOfferState | null;
  /** «Отделка»: сторона стены, выбранная «Выбором поверхности» (панель стены открывается на ней). */
  wallSide: { wallId: Id; side: 'min' | 'max' } | null;
  /** «Отделка»: сторону стены открыли из комнаты — «← К комнате» возвращает к ней (точка метки). */
  finishBack: { point: Point; name: string; wallId: Id } | null;
  /** Окно сметы открыто (кнопка «₴ Смета» и раздел «Смета» меню отделки). */
  estimateOpen: boolean;
  /** Окно «Обмер комнаты» (точка внутри комнаты); нет — закрыто. 20.12.2026 */
  measureRoom: Point | null;
  /** Диагонали выбранной комнаты на плане. */
  roomDiagonals: boolean;
  /** Фильтр, группировка, вид и прокрутка сметы — помнятся при переходе в карточку материала и обратно. */
  estimateView: { room: Id | null; mode: 'rooms' | 'total'; layout: 'table' | 'list' | null; scroll: number; part?: 'all' | 'finish' | 'furniture' | 'tech' };
  /** Карточка материала открыта из сметы — в ней ссылка «← К смете». */
  estimateBack: boolean;
}

const COALESCE_MS = 1200;
let lastPush: { key: string; at: number } | null = null;

export const useEditor = create<EditorState>(() => {
  const project = createProject();
  const prefs = loadPrefs();
  return {
    project,
    past: [],
    future: [],
    previewBase: null,
    view: { scale: 0.1, x: 80, y: 80 },
    viewSize: { w: 800, h: 600 },
    tool: 'select',
    newWall: { kind: 'bearing', thickness: project.settings.defaultThickness.bearing },
    selection: { kind: 'none' },
    overlay: {},
    toolStatus: { hint: '', acceptsLength: false },
    cursor: null,
    lengthInput: null,
    spaceDown: false,
    contextMenu: null,
    dialog: null,
    panelOpen: false,
    sheet: 'half',
    fullscreen: false,
    freeMove: false,
    autosavedAt: null,
    autosaveBlocked: null,
    baselineEdit: false,
    rebuildView: false,
    rebuildFurn: { keep: true, move: true, remove: true, new: true },
    message: null,
    blockers: null,
    needsFit: true,
    wallAnchor: 'start',
    openingTemplate: defaultOpening('door'),
    openingAuto: true,
    fillOpen: 0,
    furnitureTemplate: null,
    furnitureDraft: null,
    draftPart: undefined,
    kitchen: { tier: 'lower', kind: 'cabinet', width: 600 },
    kitchenPlace: prefs.kitchenPlace,
    ctOverhang: null,
    kitchenRun: null,
    kitchenBuild: null,
    kitchenWizard: null,
    pickWall: null,
    seamPick: null,
    ctRebuild: null,
    hover: null,
    boxTemplate: { shape: 'rect', width: 300, depth: 300, height: null },
    catalog: prefs.catalogPinned ? prefs.lastCatalog : null,
    catalogPinned: prefs.catalogPinned,
    catalogWidth: prefs.catalogWidth,
    engTab: 'points',
    heatTemplate: { kind: 'cable', mode: 'room' },
    panelCollapsed: prefs.panelCollapsed,
    panelUserWidth: prefs.panelWidth,
    workspace: 'design',
    viewMode: '2d',
    elevation: null,
    elevDraw: null,
    panelWide: false,
    activeUserLayer: null,
    layersOpen: false,
    myModules: [],
    rollerTemplates: [],
    brush: null,
    finishView: prefs.finishView ?? 'materials',
    view3d: { camera: 'persp', walls: 'solid', open: false, angle: 90, hideFronts: false, focus: 0, room: null, reset: 0, wall: null },
    pointTemplate: null,
    socketTemplate: {},
    routeTemplate: { system: 'auto', level: 'ceiling', levelHeight: 1000, closed: false, groupId: null, shape: 'line' },
    settingsOpen: false,
    startOpen: true,
    exportOpen: false,
    backupsOpen: false,
    warningsOpen: false,
    warnFocus: null,
    help: null,
    lesson: null,
    advanced: prefs.advanced,
    myMaterials: [],
    finishTab: 'floor',
    floorFocus: null,
    finishFocus: null,
    floorOpen: null,
    finishSection: null,
    finishMarked: [],
    fixtureOffer: null,
    pipeOffer: null,
    wallSide: null,
    finishBack: null,
    estimateOpen: false,
    measureRoom: null,
    roomDiagonals: loadPrefs().roomDiagonals ?? false,
    estimateView: { room: null, mode: 'rooms', layout: null, scroll: 0 },
    estimateBack: false,
  };
});

const set = useEditor.setState;
const get = useEditor.getState;

/** Открыть категорию каталога слева (повторный клик по той же — закрыть). Активный инструмент не меняется. */
export function toggleCatalog(id: CatalogId, forceOpen = false): void {
  const open = forceOpen || get().catalog !== id;
  // телефон: каталог открывается на половину экрана, панель свойств сворачивается (выбор остаётся)
  const phone = typeof window !== 'undefined' && window.innerWidth <= 760;
  set(open && phone && get().catalog !== id ? { catalog: id, sheet: 'half', panelOpen: false } : { catalog: open ? id : null });
  if (open) savePrefs({ lastCatalog: id });
}

/** Закрыть каталог; инструмент остаётся. */
export function closeCatalog(): void {
  set({ catalog: null });
}

export function setCatalogPinned(catalogPinned: boolean): void {
  set({ catalogPinned });
  savePrefs({ catalogPinned });
}

export function setCatalogWidth(catalogWidth: number, persist = true): void {
  set({ catalogWidth });
  if (persist) savePrefs({ catalogWidth });
}

/** Ширина правой панели (перетаскивание края); 0 — вернуть по ширине окна. */
export function setPanelWidth(panelUserWidth: number, persist = true): void {
  set({ panelUserWidth });
  if (persist) savePrefs({ panelWidth: panelUserWidth });
}

export function setPanelCollapsed(panelCollapsed: boolean): void {
  set({ panelCollapsed });
  savePrefs({ panelCollapsed });
}

export const activeVariant = (): Variant => getActiveVariant(get().project);

// ───────────── История ─────────────

/**
 * Записывает переход base → after одной командой.
 * coalesceKey — склеивать частые одинаковые правки (ползунок прозрачности).
 */
function pushDoc(label: string, base: Project, after: Project, coalesceKey?: string): void {
  const s = get();
  const doc = docOf(after);
  if (sameDoc(docOf(base), doc)) {
    set({ project: { ...s.project, ...docOf(base) }, previewBase: null });
    return;
  }
  const now = Date.now();
  let past = s.past;
  let before = docOf(base);
  if (coalesceKey && lastPush && lastPush.key === coalesceKey && now - lastPush.at < COALESCE_MS && s.future.length === 0 && past.length > 0) {
    const last = past[past.length - 1];
    before = docOf(last.revert(base));
    past = past.slice(0, -1);
  }
  lastPush = coalesceKey ? { key: coalesceKey, at: now } : null;
  const cmd = docChange(label, before, doc);
  const h = pushCommand({ past, future: s.future }, cmd);
  set({ project: { ...s.project, ...doc }, previewBase: null, past: h.past, future: h.future, blockers: null });
}

/** Зафиксировать новый активный вариант (через команду). */
export function commitVariant(label: string, v: Variant, coalesceKey?: string): void {
  const s = get();
  const base = s.previewBase ?? s.project;
  // короба в углах едут вместе с углами; метки комнат — к центрам
  // новые объекты — в активный свой слой
  const moved = assignNewToLayer(
    getActiveVariant(base),
    followBoxes(getActiveVariant(base), followTees(getActiveVariant(base), v)),
    s.activeUserLayer && base.userLayers?.some((l) => l.id === s.activeUserLayer) ? s.activeUserLayer : null,
  );
  // встроенная техника стоит в нишах своих шкафов
  // несущие стены и короба разносятся по вариантам ниже (shareGeometry); перегородки, границы, проёмы — свои у варианта
  const prev = getActiveVariant(base);
  const settled = (x: Variant) => offOpenings(syncOnBox(x), prev);
  // холодильник внутри обрамления без привязки (обрамление поставили поверх) — в нишу, дальше подгонка
  // стол-подоконник и шторы — за своим окном
  // мойка и варочная панель — по фактической столешнице (иначе грани совпадают и в 3D мерцают)
  // смеситель — за своей раковиной / ванной
  // витраж «на всю стену» — по грани стены (стену передвинули — окно за ней)
  const fitted = fitFullWall(moved, getDerived(moved).geom);
  // вода и слив — за своей ванной, раковиной, унитазом
  // утопленный в стену шкаф счётчика — по толщине своей стены
  // светильник, розетка, которых накрыл новый или передвинутый проём, — рядом с ним; люк — за своим коробом
  let next = syncRecess(
    settled(syncFixturePoints(prev, syncMounted(syncWindowLinked(prev, seatCounterItems(syncCountertops(prev, syncFillers(prev, syncHosted(fitFridgeHousings(captureFridges(fitted)))), uid)))))),
  );
  if (prev.walls !== next.walls || prev.nodes !== next.nodes) {
    // разделение — название у большей части, объединение — у большей из прежних комнат
    next = relabelAfterEdit(prev, next);
    // отделка стен — за стенами (разделение, слияние), у действующего и сохранённых вариантов отделки
    next = rehostFinishes(prev, next, uid);
    const crossed = furnitureCrossedByWalls(prev, next);
    if (crossed.length) {
      const names = [...new Set(crossed.map((f) => f.name))];
      flash(`Стена проходит через мебель: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ' …' : ''}`);
    }
  }
  // трубы вбок — до своей боковой стены
  next = syncSideExit(next);
  const final = ensureZoneLabels(ensureRoomLabels(recenterLabels(next)));
  // исходная планировка защищена: свои перегородки, границы и проёмы меняются только в режиме корректировки
  if (base.baselineVariantId === prev.id && !s.baselineEdit) {
    const what = ownGeometryChange(prev, final);
    if (what) {
      pushDoc(label, base, base); // вернуть как было (в т.ч. предпросмотр перетаскивания)
      flash(`Исходная планировка защищена (${what}) — «Скорректировать» в меню варианта`);
      return;
    }
  }
  // несущие стены и короба — общая основа всех вариантов; перегородки, границы и проёмы — свои
  let shared = shareGeometry(replaceActiveVariant(base, final), base.activeVariantId, prev);
  // исправление проёма в несущей стене исходной — во все варианты, где его не меняли (решение 11.12.2026)
  if (base.baselineVariantId === prev.id && shared.variants.length > 1) {
    const r = shareBaseOpenings(shared, prev, final);
    shared = r.project;
    if (r.skipped.length) flash(`Проём в несущей стене не перенесён в: ${r.skipped.join(', ')} — там он изменён по-своему`);
  }
  pushDoc(label, base, shared, coalesceKey);
}

/** Изменить проект целиком (варианты: создать, удалить, переименовать) — с отменой. */
export function commitProject(label: string, next: Project): void {
  const s = get();
  pushDoc(label, s.previewBase ?? s.project, next);
}

/** Переключить вариант (без записи в историю). */
export function switchVariant(id: Id): void {
  const s = get();
  if (!s.project.variants.some((v) => v.id === id)) return;
  cancelPreview();
  set({ project: { ...get().project, activeVariantId: id }, selection: { kind: 'none' }, hover: null, baselineEdit: false });
}

export function commitUnderlay(label: string, u: Underlay | null, coalesceKey?: string): void {
  const s = get();
  const base = s.previewBase ?? s.project;
  pushDoc(label, base, { ...base, underlay: u }, coalesceKey);
}

/** Живой предпросмотр (перетаскивание) без записи в историю. */
export function previewVariant(v: Variant): void {
  const s = get();
  set({
    previewBase: s.previewBase ?? s.project,
    project: replaceActiveVariant(s.project, syncOnBox(syncFixturePoints(getActiveVariant(s.previewBase ?? s.project), seatCounterItems(syncHosted(fitFridgeHousings(v)))))),
  });
}

export function previewUnderlay(u: Underlay | null): void {
  const s = get();
  set({ previewBase: s.previewBase ?? s.project, project: { ...s.project, underlay: u } });
}

export function cancelPreview(): void {
  const s = get();
  if (s.previewBase) set({ project: { ...s.project, ...docOf(s.previewBase) }, previewBase: null });
}

function sanitizeSelection(): void {
  const s = get();
  const v = getActiveVariant(s.project);
  const sel = s.selection;
  if (sel.kind === 'walls') {
    const ids = sel.ids.filter((id) => v.walls[id]);
    set({ selection: ids.length ? { kind: 'walls', ids } : { kind: 'none' } });
  } else if (sel.kind === 'node' && !v.nodes[sel.id]) set({ selection: { kind: 'none' } });
  else if (sel.kind === 'opening' && !v.openings[sel.id]) set({ selection: { kind: 'none' } });
  else if (sel.kind === 'box') {
    const ids = sel.ids.filter((id) => v.boxes[id]);
    set({ selection: ids.length ? { kind: 'box', ids } : { kind: 'none' } });
  } else if (sel.kind === 'furniture') {
    const ids = sel.ids.filter((id) => v.furniture[id]);
    set({ selection: ids.length ? { kind: 'furniture', ids } : { kind: 'none' } });
  } else if (sel.kind === 'points') {
    const ids = sel.ids.filter((id) => v.points?.[id]);
    set({ selection: ids.length ? { kind: 'points', ids } : { kind: 'none' } });
  } else if (sel.kind === 'route') {
    const r = v.routes?.[sel.id];
    if (!r) set({ selection: { kind: 'none' } });
    else if (sel.vertex !== undefined && sel.vertex >= r.points.length) set({ selection: { kind: 'route', id: sel.id } });
  } else if (sel.kind === 'countertop') {
    const c = v.countertops?.[sel.id];
    if (!c) set({ selection: { kind: 'none' } });
    else if (sel.part && (sel.part.kind === 'cutout' ? !c.cutouts.some((x) => x.id === (sel.part as { id: Id }).id) : sel.part.index >= c.points.length)) {
      set({ selection: { kind: 'countertop', id: sel.id } });
    }
  }
}

export function undo(): void {
  cancelPreview();
  const s = get();
  const cmd = s.past[s.past.length - 1];
  if (!cmd) return;
  lastPush = null;
  set({ project: cmd.revert(s.project), past: s.past.slice(0, -1), future: [...s.future, cmd], blockers: null });
  sanitizeSelection();
  flash(`Отменено: ${cmd.label}`);
}

export function redo(): void {
  cancelPreview();
  const s = get();
  const cmd = s.future[s.future.length - 1];
  if (!cmd) return;
  lastPush = null;
  set({ project: cmd.apply(s.project), future: s.future.slice(0, -1), past: [...s.past, cmd], blockers: null });
  sanitizeSelection();
  flash(`Повторено: ${cmd.label}`);
}

export function loadProject(loaded: Project): void {
  lastPush = null;
  // у каждой комнаты — метка (нужна для порядка и типа); вне истории
  const p = { ...loaded, variants: loaded.variants.map(ensureRoomLabels) };
  set({
    project: p,
    past: [],
    future: [],
    previewBase: null,
    selection: { kind: 'none' },
    overlay: {},
    lengthInput: null,
    newWall: { kind: 'bearing', thickness: p.settings.defaultThickness.bearing },
    needsFit: true,
    baselineEdit: false,
    fixtureOffer: null,
    pipeOffer: null,
  });
}

// ───────────── Настройки (вне истории) ─────────────

export function setSettings(patch: Partial<ProjectSettings>): void {
  const s = get();
  set({ project: { ...s.project, settings: { ...s.project.settings, ...patch } } });
}

export function setLayer(id: LayerId, patch: Partial<LayerState>): void {
  const s = get();
  const layers = { ...s.project.layers, [id]: { ...s.project.layers[id], ...patch } };
  set({ project: { ...s.project, layers } });
  if (s.previewBase) set({ previewBase: { ...s.previewBase, layers } });
}

export function setProjectName(name: string): void {
  const s = get();
  set({ project: { ...s.project, name } });
}

export function setSelection(selection: Selection): void {
  const r = get().ctRebuild;
  // предпросмотр пересчёта столешницы — пока выбрана она
  set({
    selection,
    ...(r && !(selection.kind === 'countertop' && selection.id === r) ? { ctRebuild: null } : {}),
    ...(selection.kind !== 'material' && get().estimateBack ? { estimateBack: false } : {}),
  });
}

/** id нового, ещё не поставленного предмета (режим добавления). */
export const DRAFT_ID = '__draft__';

/** Предмет по id: новый (черновик) или поставленный в активном варианте. */
export function itemById(id: Id): FurnitureItem | undefined {
  const s = useEditor.getState();
  if (id === DRAFT_ID) return s.furnitureDraft ?? undefined;
  return getActiveVariant(s.project).furniture[id];
}

/** Выбрать деталь на чертеже шкафа (у нового предмета — без выделения на плане). */
export function pickCabinetPart(id: Id, part: string | undefined): void {
  if (id === DRAFT_ID) set({ draftPart: part });
  else set({ selection: { kind: 'furniture', ids: [id], ...(part ? { part } : {}) } });
}

/** Вопрос окном приложения (вместо window.confirm): варианты ответа кнопками. */
export function askChoice(title: string, message: string, options: { label: string; primary?: boolean; hint?: string; run: () => void }[], keep = false, compare?: LayerCompare[]): void {
  set({ dialog: { kind: 'choice', title, message, options, keep, ...(compare ? { compare } : {}) } });
}

/** Слой в сравнении: название, толщина; mark — новый / убран / изменён (подсветка). */
export interface CompareRow {
  name: string;
  mm: number;
  mark?: 'new' | 'gone' | 'changed';
}
/** Сравнение конструкции пола одной комнаты: слои сверху вниз, итог, перепад чистого пола. */
export interface LayerCompare {
  title: string;
  before: CompareRow[];
  after: CompareRow[];
  dh: number;
}

/** Подтверждение окном приложения: «Отмена» / confirmText. */
export function askConfirm(title: string, message: string, onConfirm: () => void, confirmText = 'Да'): void {
  askChoice(title, message, [
    { label: 'Отмена', run: () => {} },
    { label: confirmText, primary: true, run: onConfirm },
  ]);
}

export function flash(text: string): void {
  set({ message: { text, at: Date.now() } });
}

/** В «Отделке» форму и расстановку не меняем: true — правка отклонена (с сообщением). */
export function designOnly(what = 'Это'): boolean {
  if (get().workspace !== 'finish') return false;
  flash(`${what} — в «Проектировании». В «Отделке» объекты только выбираются, меняются материалы`);
  return true;
}

/** Сообщение «Нельзя: …» и подсветка того, что мешает (если правку отклонил решатель закреплений). */
export function flashBlocked(text: string): void {
  set({ message: { text, at: Date.now() }, blockers: blockersFor(text) });
}

// ───────────── Вид ─────────────

export const MIN_SCALE = 0.004;
export const MAX_SCALE = 5;

export function worldToScreen(p: Point, view = get().view): Point {
  return { x: p.x * view.scale + view.x, y: p.y * view.scale + view.y };
}

export function screenToWorld(p: Point, view = get().view): Point {
  return { x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale };
}

export function zoomAt(screen: Point, factor: number): void {
  const { view } = get();
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * factor));
  const k = scale / view.scale;
  set({ view: { scale, x: screen.x - (screen.x - view.x) * k, y: screen.y - (screen.y - view.y) * k } });
}

export function panBy(dx: number, dy: number): void {
  const { view } = get();
  set({ view: { ...view, x: view.x + dx, y: view.y + dy } });
}

/** Сдвинуть план так, чтобы точка мира оказалась в центре; при мелком масштабе — приблизить. */
export function centerOn(p: Point, minScale = 0.12): void {
  const { view, viewSize } = get();
  const scale = Math.min(MAX_SCALE, Math.max(view.scale, minScale));
  set({ view: { scale, x: viewSize.w / 2 - p.x * scale, y: viewSize.h / 2 - p.y * scale } });
}

/** Показать весь план (и подложку). */
/** Масштаб, при котором весь план вписан в видимую область (100 % у кнопок масштаба), и центр плана. */
/** Поля «Весь план»: сверху — ряд кнопок у угла чертежа, стены под них не заходят. */
const FIT = { top: 64, side: 32, bottom: 32 };

/** Сколько слева закрыто каталогом, который лежит поверх чертежа (не закреплён рядом), px. */
export function coveredLeft(): number {
  const st = get();
  const phone = typeof window === 'undefined' || window.innerWidth <= 760;
  const over = !phone && st.catalog && !st.catalogPinned ? st.catalogWidth : 0;
  // на узком окне каталог занимает почти весь чертёж — вписывать в щель незачем
  return st.viewSize.w - over >= 400 ? over : 0;
}

export function fitScale(left = 0): { scale: number; cx: number; cy: number } | null {
  const s = get();
  const v = getActiveVariant(s.project);
  const pts: Point[] = Object.values(v.nodes).map((n) => ({ x: n.x, y: n.y }));
  // узлы — по внутренней грани: толщина стен уходит наружу
  const t = Math.max(0, ...Object.values(v.walls).map((w) => w.thickness));
  const u = s.project.underlay;
  if (u && s.project.layers.underlay.visible) pts.push({ x: u.x, y: u.y }, { x: u.x + u.widthPx * u.scale, y: u.y + u.heightPx * u.scale });
  if (pts.length === 0) return null;
  const { w, h } = s.viewSize;
  const b = bounds(pts);
  const bw = Math.max(b.maxX - b.minX, 1000) + 2 * t;
  const bh = Math.max(b.maxY - b.minY, 1000) + 2 * t;
  const scale = Math.min((w - left - 2 * FIT.side) / bw, (h - FIT.top - FIT.bottom) / bh);
  return { scale: Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale)), cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2 };
}

/** Кнопки «−» / «+»: шаг масштаба к центру видимой области. */
export function zoomStep(dir: 1 | -1): void {
  const { w, h } = get().viewSize;
  zoomAt({ x: w / 2, y: h / 2 }, dir > 0 ? 1.25 : 1 / 1.25);
}

export function fitView(): void {
  const { w, h } = get().viewSize;
  const left = coveredLeft();
  const f = fitScale(left);
  set({ view: f ? { scale: f.scale, x: (w + left) / 2 - f.cx * f.scale, y: (h + FIT.top - FIT.bottom) / 2 - f.cy * f.scale } : { scale: 0.1, x: w / 2 - 300, y: h / 2 - 200 } });
}

/** Профиль размеров новых кухонных модулей из настроек проекта (model/sizeProfiles.ts). */
/** Свес столешницы для «по модулям / по кухне»: заданный в каталоге или по профилю (не меньше 0). */
export function ctOverhangNow(): number {
  const o = get().ctOverhang;
  return o ?? Math.max(0, profileComputed(activeProfile().values).countertopFrontOverhang);
}

export function activeProfile(): ResolvedProfile {
  const st = useEditor.getState().project.settings;
  return resolveProfile(st.kitchenProfile, st.customProfile);
}

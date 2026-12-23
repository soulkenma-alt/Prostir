import type { Finishes, FinishMaterial } from './finish';
import type { FinishOptions } from './finishOptions';
import type { CabinetSpec } from './cabinet';
import type { ApplianceInstallSpec } from './appliance';
import type { KitchenLayout } from './kitchenLayout';
// Модель проекта. Все размеры — в миллиметрах. Без зависимостей от React/Konva.

import type { RoomTypeId } from './roomTypes';

export type Id = string;

export interface Point {
  x: number;
  y: number;
}

export interface WallNode {
  id: Id;
  x: number;
  y: number;
  /**
   * Фиксация угла 90°: 'on' — закреплён вручную, 'off' — откреплён вручную,
   * нет — по общей настройке (прямой угол закреплён, если включена «Жёсткая фиксация 90°»).
   */
  lock?: 'on' | 'off';
}

/** virtual — условная граница: делит пространство на комнаты, но не стена (толщина 0, пунктир). */
export type WallKind = 'bearing' | 'partition' | 'virtual';

/**
 * Куда от опорной линии (startNode → endNode) уходит толщина.
 * «left» — в сторону нормали n = (-dy, dx), «right» — в противоположную, «center» — поровну.
 */
export type WallAlignment = 'left' | 'right' | 'center';

export interface Wall {
  id: Id;
  startNodeId: Id;
  endNodeId: Id;
  thickness: number;
  kind: WallKind;
  alignment: WallAlignment;
  /**
   * Сдвиг граней вдоль нормали стены (мм; нет — 0). Нужен для ступеньки толщины «внутрь»:
   * участок толще соседнего, наружная грань заподлицо с ним, лишнее уходит в комнату.
   */
  offset?: number;
  /** Под демонтаж: на плане штрих с крестами, комнаты не делит, в 3D и проверках её нет. */
  demolish?: boolean;
  /** Торец, добавленный при демонтаже участка пары (убирается, если демонтаж снят). */
  demoCap?: boolean;
  /** Граница зоны внутри комнаты (только у kind 'virtual'): делит комнату на зоны, но не на комнаты. */
  zone?: boolean;
  /** Длина закреплена: правка других стен её не меняет (если нельзя — правка отклоняется). */
  lockLength?: boolean;
  /** Закреплена параллельно / перпендикулярно другой стене. */
  rel?: { kind: 'parallel' | 'perp'; to: Id };
  /** Высота стены — понадобится для 3D и сметы. */
  height: number;
}

/** Зона внутри комнаты (кухонная, гостиная…): название по точке внутри зоны. */
export interface ZoneLabel {
  id: Id;
  name: string;
  anchor: Point;
  /** Покрытие пола — место под смету (пока не заполняется). */
  floor?: string;
}

/** Название комнаты привязано к точке внутри контура, а не к самому контуру. */
export interface RoomLabel {
  id: Id;
  name: string;
  anchor: Point;
  /** Тип помещения (цвет на плане); если не задан — по названию. */
  type?: RoomTypeId;
  /** «Входит в состав» — id метки основной комнаты. */
  partOf?: Id | null;
  /** Отметка пола комнаты без отделки, мм от плиты перекрытия (нет — 0). */
  floorBase?: number;
  /** Высота потолка комнаты, мм от плиты перекрытия (нет — по высоте стен). */
  ceilingHeight?: number;
}

/** Перепад внутри комнаты: подиум / ступенька / приямок или опущенная часть потолка (geometry/levels.ts). */
export interface LevelZone {
  id: Id;
  surface: 'floor' | 'ceiling';
  name?: string;
  contour: Point[];
  /** Пол: выше (+) или ниже (−) пола комнаты; потолок: на сколько ниже потолка комнаты, мм. */
  delta: number;
}

/** hole — отверстие в стене (сквозное или ниша, см. Opening.cut), не проход: ни двери, ни подоконника. */
export type OpeningKind = 'door' | 'window' | 'passage' | 'hole';

/**
 * Форма отверстия в плоскости стены (ТЗ 29.11, п. 21). Размер — width × height проёма (у круга — диаметр = width = height),
 * положение — offset (центр вдоль стены) и sill (низ от чистого пола). Контур произвольной формы — в осях стены:
 * x — вдоль стены от левого края блока (0…width), y — вверх от низа (0…height); при смене ширины/высоты масштабируется.
 */
export type OpeningProfile =
  { shape: 'rectangle' } | { shape: 'circle' } | { shape: 'arch'; /** высота дуги, мм; нет — полукруг (width / 2) */ rise?: number } | { shape: 'polygon'; points: { x: number; y: number }[] };

/** Сквозное отверстие или несквозная ниша с одной стороны стены (грань min / max) на глубину depth. */
export type OpeningCut = { kind: 'through' } | { kind: 'recess'; side: 'min' | 'max'; depth: number };

/** Балконная дверь в составе оконного блока. */
/** Створка окна (21.12.2026): глухая, поворотная, поворотно-откидная, откидная, раздвижная; 'door' — балконная дверь в ряду (от пола). */
export type SashType = 'fixed' | 'turn' | 'tiltTurn' | 'tilt' | 'slide' | 'door';
export interface WindowSash {
  type: SashType;
  /** Петли (поворотная, поворотно-откидная, дверь) или куда уезжает (раздвижная): у начального / конечного края по направлению стены. */
  hinge?: 'start' | 'end';
  /** Своя ширина, мм; нет — поровну с остальными без своей. */
  width?: number;
  /** Штульп: с предыдущей створкой без стойки (обе открываются). */
  shtulp?: boolean;
  /** Дверь: своя высота от пола; нет — до верха среднего ряда. */
  height?: number;
}
/** Фрамуга (верхний ряд) или нижняя часть: свои створки, высота ряда. */
export interface WindowRow {
  height: number;
  sashes: WindowSash[];
}
/** Остекление окна: средний ряд, фрамуги, «на всю стену». Нет — по числу створок (`sections`) и `balconyDoor`, как раньше. */
export interface WindowGlazing {
  sashes: WindowSash[];
  top?: WindowRow | null;
  bottom?: WindowRow | null;
  /** Витраж на всю стену: ширина — вся грань стены со стороны комнаты, следует за стеной. */
  fullWall?: boolean;
}

export interface BalconyDoor {
  /** С какого края блока (по направлению стены) стоит дверь. */
  side: 'start' | 'end';
  width: number;
  height: number;
}

/** Проём в стене: дверь, окно (с балконной дверью) или проём без заполнения. */
/**
 * Механизм открывания двери: распашная, двустворчатая, раздвижная, пенал, складная, маятниковая.
 * 'hidden' и 'glass' — из старых файлов (тогда вид был типом): читаются как распашная + вид полотна.
 */
export type DoorType = 'single' | 'double' | 'sliding' | 'pocket' | 'folding' | 'pendulum' | 'hidden' | 'glass' | 'balcony' | 'balconyDouble';
/** Вид полотна — независимо от механизма: обычное, стеклянное, скрытое (под покраску, без наличников). */
export type DoorLeafStyle = 'solid' | 'glass' | 'hidden';

export interface Opening {
  id: Id;
  kind: OpeningKind;
  wallId: Id;
  /** Центр всего блока: расстояние вдоль опорной линии от начала стены, мм. */
  offset: number;
  /** Ширина двери / проёма / оконной части. */
  width: number;
  height: number;
  /** Низ проёма от пола (подоконник для окна, 0 для двери). */
  sill: number;
  /** Петли двери (и балконной двери): у начального или конечного края по направлению стены. */
  hinge: 'start' | 'end';
  /** Куда открывается: в сторону грани max (нормаль стены) или min. */
  swing: 'max' | 'min';
  /** Входная дверь. */
  entrance: boolean;
  /** Окно: число створок 1–4. */
  sections: number;
  balconyDoor: BalconyDoor | null;
  /** Смета (21.12.2026): цена за шт., ссылка, куплено — как у мебели. */
  price?: number;
  url?: string;
  paid?: boolean;
  /** Окно: створки по отдельности, фрамуги, двери в ряду (21.12.2026). С ним `width` — весь блок, `balconyDoor` не используется. */
  glazing?: WindowGlazing;
  /** Сторона стены, от которой считаются привязочные размеры; нет — автоматически (со стороны комнаты). */
  dimSide?: 'min' | 'max';
  /** Форма проёма (по высоте): прямоугольный, арка, скруглённые углы. */
  shape?: 'rect' | 'arch' | 'rounded';
  /** Арка: высота начала арки (пяты) от пола, мм. */
  springHeight?: number;
  /** Скругление: радиус углов, мм. */
  cornerRadius?: number;
  /** Дверь: тип (нет — распашная). Для раздвижной/пенала hinge — куда уезжает полотно. */
  doorType?: DoorType;
  /** Двустворчатая: доля первой створки (0.5 — равные, 0.33 — полуторная). */
  leafRatio?: number;
  /** Складная: число панелей (2 — книжка, 4+ — гармошка). */
  folds?: number;
  /** Вид полотна (нет — по старому doorType или обычное). */
  leafStyle?: DoorLeafStyle;
  /** Материал полотна (id из model/materials). */
  leafMaterial?: string;
  /** Коробка, наличники, подоконник: не заданное — типовое значение с пометкой «Требует уточнения» (`openingTrim`). */
  trim?: OpeningTrimSpec;
  /** Вторая дверь в этом же проёме (22.12.2026): у другой грани толстой стены, открывается от первой (`secondDoor`). */
  second?: { hinge: 'start' | 'end'; leafStyle?: DoorLeafStyle; leafMaterial?: string };
  /** Отверстие (kind 'hole'): форма; нет — прямоугольник. */
  profile?: OpeningProfile;
  /** Отверстие: сквозное (нет значения) или ниша. */
  cut?: OpeningCut;
}

/** Выступающие части проёма. Все размеры в мм; нет значения — типовое (не выдаётся за точное). */
export interface OpeningTrimSpec {
  /** Наличник: ширина (вдоль стены) и толщина (выступ от грани стены). */
  casingWidth?: number;
  casingThickness?: number;
  /** С каких сторон стены наличник: обе / изнутри (со стороны комнаты) / снаружи / нет. */
  casingSides?: 'both' | 'inside' | 'outside' | 'none';
  /** Глубина дверной коробки; больше толщины стены — коробка выступает, наличник на ней. */
  frameDepth?: number;
  /** Подоконник: выступ внутрь от грани стены и толщина (низ = высота подоконника − толщина). */
  sillDepth?: number;
  sillThickness?: number;
  /** Откосы (13.12.2026): отделка — нет / штукатурка + покраска / ПВХ-панели / гипсокартон; глубина — от грани комнаты до рамы (коробки). */
  reveal?: RevealKind;
  revealDepth?: number;
  /** Место в толще стены (20.12.2026): от какой грани отсчитан revealDepth; нет — от грани комнаты. */
  revealSide?: 'min' | 'max';
}

export type RevealKind = 'none' | 'plaster' | 'pvc' | 'drywall';

export type KitchenTier = 'lower' | 'upper';

/**
 * Предмет мебели. Локальные оси: x — по ширине, y — по глубине;
 * спинка на y = −depth/2, фасад на y = +depth/2. Поворот — градусы по часовой стрелке на экране.
 */
export interface FurnitureItem {
  id: Id;
  /** Смета (12.12.2026): цена за штуку, ₴ — пусто = не задана (не 0); ссылка на товар. */
  price?: number;
  url?: string;
  /** Смета (14.12.2026): уже куплено — для «Куплено / Осталось». */
  paid?: boolean;
  /** Комплект фурнитуры для сметы (model/estimateSettings.ts; нет — по умолчанию). 14.12.2026 */
  hwKit?: string;
  /** Ключ из каталога (определяет обозначение на плане). */
  type: string;
  name: string;
  /** Центр, мм. */
  x: number;
  y: number;
  rotation: number;
  width: number;
  depth: number;
  height: number;
  /** Низ предмета от пола (верхние шкафы — 1400). */
  elevation: number;
  /** Глубина зоны открывания перед фасадом (дверцы, ящики), мм; 0 — нет. */
  clearance: number;
  /** Кухонный модуль: нижний или верхний ряд. */
  tier?: KitchenTier;
  /** Свой слой пользователя. */
  layer?: Id;
  /** Встроенная техника: в какой нише какого шкафа стоит (положение берётся из ниши). */
  host?: { cabinetId: Id; sectionId: Id; nicheId: Id };
  /** Конструкция корпусной мебели (секции, полки, фасады, ящики, ручки); нет — по умолчанию для типа. */
  cabinet?: CabinetSpec;
  /** Встраиваемая техника: установочные данные модели (ниша, зазоры, вентиляция, фасад) и их источник; нет — пример по типу. */
  install?: ApplianceInstallSpec;
  /** Техника «только хранение» (не включается): не нужны розетка, вентиляция и воздушные зазоры — проверяется только габарит. */
  storageOnly?: boolean;
  /** Показать в 3D шнур питания от прибора до его розетки (нет — не рисуется). Только рисунок. */
  cord?: boolean;
  /** Тёплый пол под предметом: true — можно (на ножках), false — нельзя; нет — по типу (`heatObstacle`). */
  overHeat?: boolean;
  /** Кухонный модуль: из какого профиля созданы размеры (снимок; legacy — до профилей). */
  createdFromProfileId?: 'program' | 'ukraine' | 'custom' | 'legacy';
  /** Размеры, изменённые пользователем после создания (width, depth, height, elevation, wallGap). */
  dimensionOverrides?: string[];
  /** Отступ задней грани от стены (сервисная зона за нижним шкафом), мм; нет — 0 (спинкой к стене). */
  wallGap?: number;
  /**
   * Свес столешницы за спиной и по торцам шкафа, мм (остров, полуостров: место для ног у стульев, небольшой свес со всех сторон);
   * нет — только передний свес по профилю (21.12.2026).
   */
  counterOver?: { back?: number; left?: number; right?: number };
  /** Плита / варочная панель: источник нагрева (§7.2, §7.3); нет — по карточке. */
  heatSource?: import('./kitchenAppliance').HeatSource;
  /** Варочная / плита: число зон нагрева (конфорок) 1–5; нет — по ширине (300 — две, Domino; иначе четыре). */
  hobZones?: number;
  /** Вытяжка: конструкция (§8.1); нет — купольная. */
  hoodKind?: import('./kitchenAppliance').HoodKind;
  /** Шкаф под вытяжку: режим монтажа (§8.2). */
  housingMode?: import('./kitchenAppliance').HousingMode;
  /** Связанный предмет: вытяжка ↔ шкаф под неё, мойка ↔ тумба. */
  linkedId?: Id;
  /** Мойка-объект (`plumbing.sink`): чаши, монтаж, вырез. */
  sinkObj?: import('./kitchenAppliance').SinkObjectSpec;
  /** Над прибором — варочная поверхность (посудомойка под варочной): вырез в столешнице под варочную. */
  hobAbove?: boolean;
  /** Обрамление холодильника / шкаф встроенного: подгонка под холодильник (зазоры, закрепления, петли); нет — автоматически. */
  fridgeFit?: import('./fridgeFit').FridgeFitSpec;
  /** Холодильник: петли двери, если смотреть на него спереди; нет — из данных модели, иначе справа. */
  doorHinge?: 'left' | 'right';
  /** Форма зеркально: левое — справа (geometry/furniture/mirror.ts); у шкафов отражается сама конструкция. */
  mirror?: true;
  /** Уже куплен (нет — планируется к покупке). */
  bought?: boolean;
  /**
   * Закреплён при подборе кухни (ТЗ «Регрессии» §29): положение — остаётся на месте, новые модули вокруг; размеры и конструкция —
   * сборщик их не меняет (без положения — переставляет как есть). Не путать с закреплением размеров деталей шкафа.
   */
  kitchenLock?: import('./ownership').KitchenLock;
  /** Добор, привязанный к шкафу (§31): стоит у его стороны и следует за ним; fill — по ширине зазора до стены / соседа. */
  fillerLink?: { cabinetId: Id; side: 'left' | 'right'; fill?: boolean };
  /** Стороны шкафа, где зазор оставлен свободным осознанно (не предлагать добор). */
  gapsOk?: ('left' | 'right')[];
  /** Купленный: в упаковке / собран / установлен (нет — в упаковке). */
  assembly?: import('./ownership').Assembly;
  /** Использовать в компоновке или пока не решено (нет — использовать). */
  intent?: import('./ownership').Intent;
  /** Фото предмета (справка; размеры по нему вводит пользователь), JPEG dataURL до 1024 px. */
  photo?: string;
  /** Снимок конструкции при «Собрать кухню» (`furnitureSig`): отличается — изменён вручную, пересборка спросит. */
  kitchenSig?: string;
  /** Параметрическая (не корпусная) мебель: семейство, конфигурация, свои параметры и состояния; нет — по карточке каталога. */
  param?: import('./param').ParamSpec;
  /** Комплект (постоянная группа): предметы с одним groupId выбираются, двигаются и поворачиваются вместе. */
  groupId?: Id;
  /** Привязан к окну / балконной двери (стол-подоконник, шторы): едет вместе с проёмом. */
  opening?: import('./param').OpeningLink;
  /** Смеситель на раковине / борту ванны (id хозяина): при записи едет за ним (geometry/fixtureMount.ts). */
  mountOn?: Id;
  /** Техника сверху (13.12.2026): место на хозяине — в его осях (тумба, стол) или смещение от первой вершины столешницы; rot — поворот относительно хозяина (у столешницы — свой). */
  mountAt?: { x: number; y: number; rot: number };
}

/** Вырез в столешнице. Привязан к стороне столешницы: едет вместе с ней при правке формы. */
export interface CountertopCutout {
  id: Id;
  kind: 'sink' | 'hob' | 'other';
  /** oval — эллипс width × depth (овальная мойка). */
  shape: 'rect' | 'round' | 'oval';
  /** Сторона столешницы (индекс ребра points[i] → points[i+1]). */
  edge: number;
  /** Центр выреза вдоль стороны от её начала, мм. */
  along: number;
  /** От стороны до ближнего края выреза (внутрь столешницы), мм. */
  inset: number;
  /** Вдоль стороны и поперёк, мм (у круглого — диаметр = width). */
  width: number;
  depth: number;
  /** Мойка: врезная, накладная, подстольная — пока не решено, можно не указывать. */
  mount?: 'inset' | 'overlay' | 'undermount' | 'flush';
}

/**
 * Столешница — самостоятельный контур (не зависит от шкафов).
 * Стороны и углы можно закреплять: положение стороны (линия на месте, длина меняется),
 * длину стороны, угол 90°.
 */
export interface Countertop {
  id: Id;
  /** Смета (12.12.2026): цена за всю столешницу, ₴ — пусто = не задана (не 0); ссылка на товар. */
  price?: number;
  url?: string;
  /** Смета (14.12.2026): уже куплено — для «Куплено / Осталось». */
  paid?: boolean;
  /** Раскрой по плитам (14.12.2026): выбранный вариант (`SlabVariant.key`) и свои места прямых швов по куску (мм от начала куска). */
  slabPlan?: { key: string; seams?: Record<string, number[]> };
  name: string;
  /** Замкнутый контур, мм. */
  points: Point[];
  thickness: number;
  /** Низ столешницы от пола. */
  elevation: number;
  /** Для каждой стороны i (points[i] → points[i+1]). */
  edgeLocks: { pos?: boolean; len?: boolean }[];
  /** Для каждой вершины: закреплён / откреплён вручную; null — как в общей настройке «углы 90°». */
  cornerLocks: ('on' | 'off' | null)[];
  cutouts: CountertopCutout[];
  /** Свой слой пользователя. */
  layer?: Id;
  /** Материал (model/materials.ts): камень, дерево, бетон… Главнее своего цвета. */
  material?: string;
  /** Свой цвет (#rrggbb) — действует, когда материал не выбран. */
  color?: string;
  /** Построена по нижним модулям: из каких, со свесом, и контур на момент построения (по нему видно ручные правки). Нет — ручная. */
  source?: CountertopSource;
  /** Связь со шкафами (ТЗ «Регрессии» §30): нет — независимая (пересчёт по кнопке). */
  link?: import('../geometry/kitchen/countertopLink').CtLink;
  /** Стыки плит (конструктивно две плиты) и декоративные швы (одна плита, только линия). */
  seams?: CountertopSeam[];
}

export interface CountertopSource {
  /** Модули под столешницей (нижние шкафы, доборы, техника под столешницу). */
  items: Id[];
  /** Свес спереди, мм. */
  overhang: number;
  /** Контур, каким его построили (или последний раз пересчитали). */
  points: Point[];
  /** Группа кухни. */
  kitchen?: Id;
  /** Вырез — за каким модулем следует: точка центра в осях модуля. */
  anchors?: Record<Id, { item: Id; at: Point }>;
  /** Вырезы, поставленные сборкой кухни (мойка, варочная). Пока вырезы те же — столешницу можно пересобрать вместе с кухней. */
  autoCuts?: Id[];
}

/**
 * Шов на столешнице: от вершины (внутренний угол) по продолжению стороны, или поперёк стороны на расстоянии от её начала.
 * joint — стык двух плит (конструктивное разделение); visual — линия на одной плите.
 */
export interface CountertopSeam {
  id: Id;
  kind: 'joint' | 'visual';
  at: { vertex: number; dir: 0 | 1 } | { edge: number; along: number };
}

/** Системы инженерии: силовая электрика, слаботочка, климат/тёплый пол, вода и канализация. */
export type EngSystem = 'power' | 'light' | 'lowvoltage' | 'climate' | 'cold' | 'hot' | 'drain' | 'gas' | 'heat' | 'vent' | 'freon';

/** Точка на стене: привязка как у проёма — стена, сторона (грань) и положение вдоль опорной линии. */
export interface WallHost {
  wallId: Id;
  side: 'min' | 'max';
  offset: number;
  /** Точка в откосе проёма (13.12.2026): торец start / end, depth — от грани комнаты вглубь. Нет проёма — как обычная на грани. */
  reveal?: { openingId: Id; end: 'start' | 'end'; depth: number };
}

/**
 * Инженерная точка: розетка, выключатель, светильник, вывод воды и т.п.
 * На стене — host (едет вместе со стеной); иначе свободная (x, y) — светильник на потолке, трап в полу.
 */
export interface EngPoint {
  id: Id;
  /** Смета (12.12.2026): цена за штуку, ₴ — пусто = не задана (не 0); ссылка на товар. */
  price?: number;
  url?: string;
  /** Смета (14.12.2026): уже куплено — для «Куплено / Осталось». */
  paid?: boolean;
  /** Ключ из каталога точек (обозначение, система, высота по умолчанию). */
  type: string;
  /** Подпись (например «Плита 7 кВт», «ТВ»). */
  label?: string;
  x: number;
  y: number;
  /** Поворот значка: «спинкой» к стене. */
  rotation: number;
  host: WallHost | null;
  /** Высота центра от пола, мм. */
  height: number;
  /** Высота подобрана автоматически по месту (над столешницей, над тумбой); при ручной правке — false. */
  heightAuto?: boolean;
  /** Группа электрики (линия на щитке). */
  groupId?: Id;
  /** Мощность, Вт (для суммы по группе). */
  power?: number;
  /** Свой слой пользователя. */
  layer?: Id;
  /** Блок в общей рамке: гнёзда слева направо; нет — по типу (model/socketBlock.ts). */
  sockets?: SocketModule[];
  /** Что включает каждая клавиша — свои подписи, по номеру клавиши; нет — по привязанным светильникам (`keyText`). */
  keyLabels?: Record<number, string>;
  /** Рамка столбиком. */
  socketsVertical?: boolean;
  /** Свой размер рамки (22.12.2026); нет — обычный (`frameOf` в model/socketBlock.ts). */
  frame?: SocketFrame;
  /** Радиатор / конвектор: размеры прибора, мм (нет — по каталогу). */
  size?: { width: number; height: number; depth?: number };
  /** Щит или шкаф утоплен в стену: на сколько, мм (model/recess.ts); нет — висит на стене. */
  recess?: number;
  /** Радиатор, полотенцесушитель: подключение (боковое, нижнее, диагональное; электрический). */
  connection?: 'side' | 'bottom' | 'diagonal' | 'electric' | 'center' | 'saddle' | 'top' | 'updown' | 'downup' | 'through';
  /** Вид прибора или шкафа (geometry/eng/deviceForms.ts); нет — обычный. */
  form?: string;
  /** Свои места выводов (geometry/eng/devicePorts.ts): x — от середины прибора вдоль стены, z — от высоты точки. */
  ports?: Record<string, { x: number; z: number }>;
  /** Радиатор, полотенцесушитель: куда уходят трубы — в пол, в боковую стену, открыто к стояку (нет — назад в стену). */
  exit?: 'floor' | 'side' | 'open';
  /** До боковых стен от середины прибора, мм: считается при каждой правке (geometry/eng/sideWall.ts), только при exit 'side'. */
  sideAt?: { left: number; right: number; /** Прибор в нише: на каком расстоянии от её дна идут трубы, мм. */ gap?: number };
  /** С какой стороны выводы, если стоять лицом к стене; нет — справа (geometry/eng/devicePorts.ts). */
  portSide?: 'left' | 'right';
  /** Дверца щита, шкафа счётчиков, люка (geometry/eng/boxDoor.ts); нет — одна, с ручкой. */
  door?: { leaves?: 1 | 2; kind?: 'handle' | 'push' | 'hidden'; hinge?: 'left' | 'right' };
  /** Люк на коробе (geometry/eng/boxHost.ts): сторона короба и расстояние вдоль неё до середины люка, мм — едет за коробом. */
  onBox?: { id: Id; edge: number; at: number };
  /** Вода, канализация: диаметр трубы, мм. */
  diameter?: number;
  /** Прибор, к которому идёт вывод (подпись: «мойка», «ПММ»). */
  appliance?: string;
  /** Светильник: какие выключатели и клавиши им управляют (model/lightSwitch.ts; проходные — два). */
  control?: LightLink[];
  /** Сколько ламп в светильнике — делятся между клавишами. */
  lamps?: number;
  /** Мастер-выключатель: светильники, которые он не гасит. */
  masterSkip?: Id[];
  /** Вывод к прибору (geometry/eng/fixturePoints.ts): едет за ним; own — место задано вручную или вывод уже был. */
  serves?: { itemId: Id; key: string; own?: boolean };
}

/** Связь светильника с клавишей; lamps — сколько его ламп включает эта клавиша (нет — все). */
export interface LightLink {
  switchId: Id;
  key: number;
  lamps?: number;
}

/** Рамка на одно гнездо: ширина и высота, мм; step — между центрами соседних гнёзд (рамка на несколько длиннее на шаг за каждое). */
export interface SocketFrame {
  w: number;
  h: number;
  step: number;
}

/** Гнездо в рамке блока розеток. */
export type SocketModule = 'power' | 'usb' | 'lan' | 'tv' | 'blank' | 'switch1' | 'switch2' | 'switchPass' | 'dimmer' | 'master';

/** Уровень прокладки трассы: под потолком, в полу (стяжке) или своя высота. */
export type RouteLevel = 'ceiling' | 'floor' | 'custom';

/**
 * Трасса кабеля или трубы — ломаная по плану. Вершины могут быть привязаны к точкам (attach[i]):
 * к ним добавляются спуски/подъёмы с уровня прокладки до высоты точки.
 * closed — замкнутый контур (зона тёплого пола).
 */
/** Как рисуется трасса между вершинами: прямыми участками или плавной кривой. */
export type RouteShape = 'line' | 'curve';

/** Как вести трубы системы (23.12.2026, geometry/eng/pipes.ts); нет поля — обычное значение. */
export interface PipeSetup {
  /** Путь: вдоль стен (нет поля), углом, углом в другую сторону, напрямик. */
  path?: 'corner' | 'flip' | 'direct';
  /** Каждому прибору — своя труба; нет — одна от прибора к прибору. */
  scheme?: 'star';
  /** Высота: в полу, под потолком, на высоте выводов, своя; нет поля — обычная для системы (`usualLevel` в geometry/eng/pipes). */
  level?: 'floor' | 'ceiling' | 'port' | 'custom';
  height?: number;
  /** Общий стояк, котёл или бойлер для всех приборов; нет — ближайший к каждому. */
  sourceId?: Id;
}

export interface EngRoute {
  id: Id;
  /** Смета (12.12.2026): цена за метр (длина с запасом), ₴ — пусто = не задана (не 0); ссылка на товар. */
  price?: number;
  url?: string;
  /** Смета (14.12.2026): уже куплено — для «Куплено / Осталось». */
  paid?: boolean;
  system: EngSystem;
  points: Point[];
  attach: (Id | null)[];
  level: RouteLevel;
  levelHeight?: number;
  groupId?: Id;
  closed?: boolean;
  /** Зона тёплого пола (замкнутый контур с площадью), а не кабель/труба. */
  zone?: boolean;
  /** Проложена автоматически (по группе / от стояка). */
  auto?: boolean;
  /** Отопление, полотенцесушитель: обратная труба; нет — подача. */
  line?: 'return';
  /** Форма: ломаная через вершины (по умолчанию) или плавная кривая. */
  shape?: RouteShape;
  label?: string;
  /** Свой слой пользователя. */
  layer?: Id;
  /** Канализация: уклон, % (нет — рекомендуемый по диаметру, geometry/drainSlope.ts). */
  slope?: number;
}

/**
 * Электрический тёплый пол: зона в комнате. Площадь — вся свободная площадь комнаты (или свой контур) минус отступы
 * от стен и места под мебелью и коробами; раскладка кабеля змейкой или матами считается из этих данных.
 */
export interface HeatZone {
  id: Id;
  name?: string;
  /** Точка внутри комнаты — по ней находится комната (стены можно править, зона остаётся в комнате). */
  at: Point;
  /** Свой контур; нет — вся свободная площадь комнаты. */
  contour?: Point[];
  /** Кабель, маты или вода (трубы от коллектора отопления, 23.12.2026). */
  kind: 'cable' | 'mat' | 'water';
  /** Удельная мощность, Вт/м²; у водяного — теплоотдача. */
  power: number;
  /** Кабель: погонная мощность, Вт/м. */
  cablePower: number;
  /** Кабель и труба: шаг укладки, мм; нет — по мощности (погонная / удельная), у воды — 150. */
  step?: number;
  /** Мат: ширина, мм. */
  matWidth: number;
  /** Отступ от стен и от мебели/коробов, мм. */
  wallGap: number;
  objGap: number;
  /** Направление укладки, °; нет — вдоль длинной стороны комнаты. */
  angle?: number;
  /** Терморегулятор (инженерная точка). */
  thermostatId?: Id;
  /** Вода: коллектор или котёл, от которого идут трубы; нет — ближайший. */
  manifoldId?: Id;
  /** Смета: цена за метр кабеля или трубы, за м² матов. */
  price?: number;
  url?: string;
  paid?: boolean;
  /** Датчик температуры пола; нет — между витками у начала укладки. */
  sensor?: Point;
  /** Группа щитка: мощность пола входит в неё. */
  groupId?: Id;
  layer?: Id;
}

/** Группа электрики — линия на щитке с автоматом. */
export interface CircuitGroup {
  id: Id;
  name: string;
  /** Номинал автомата, А. */
  breaker: number;
  curve: 'B' | 'C' | 'D';
  /** УЗО / дифавтомат, мА; 0 — нет. */
  rcd: number;
  /** Сечение кабеля, мм². */
  cable: number;
  color: string;
}

/** Короб / шахта / стояк: сплошной объект у стен, вычитается из площади комнаты. */
export interface DuctBox {
  id: Id;
  name: string;
  /** rect — прямоугольник (x, y, rotation, width, depth); poly — произвольный контур points. */
  shape: 'rect' | 'poly';
  x: number;
  y: number;
  rotation: number;
  width: number;
  depth: number;
  points: Point[];
  /** Высота, мм; null — до потолка. */
  height: number | null;
  /** Низ короба от пола, мм (нет — 0: стоит на полу). */
  elevation?: number;
  /** Что это: колонна или балка (нет — короб / шахта). У балки width — длина, depth — ширина сечения. */
  role?: 'column' | 'beam';
  /** Круглый (shape 'rect'): диаметр = width = depth. */
  round?: boolean;
}

export interface Variant {
  id: Id;
  name: string;
  nodes: Record<Id, WallNode>;
  walls: Record<Id, Wall>;
  roomLabels: Record<Id, RoomLabel>;
  /** Названия зон внутри комнат (границы зон — стены 'virtual' с zone). */
  zoneLabels?: Record<Id, ZoneLabel>;
  /** Перепады пола и потолка внутри комнат. */
  levelZones?: Record<Id, LevelZone>;
  openings: Record<Id, Opening>;
  furniture: Record<Id, FurnitureItem>;
  boxes: Record<Id, DuctBox>;
  countertops: Record<Id, Countertop>;
  points: Record<Id, EngPoint>;
  routes: Record<Id, EngRoute>;
  /** Как вести трубы каждой системы. */
  pipeSetup?: Partial<Record<EngSystem, PipeSetup>>;
  groups: Record<Id, CircuitGroup>;
  /** Порядок групп на щитке. */
  groupOrder: Id[];
  /** Тёплый пол (электрический). */
  heating?: Record<Id, HeatZone>;
  /** Ручной порядок комнат — id их меток (RoomLabel). */
  roomOrder: Id[];
  /** Отделка: пол, стороны стен, потолки (формат v6). */
  finishes: Finishes;
  /** Кухни, собранные «Собрать кухню»: только ссылки на стены и мебель (необязательно; без формата — старые проекты без групп). */
  kitchens?: Record<Id, KitchenLayout>;
  /** Купленная мебель, не размещённая на плане («Моя кухонная мебель»): не рисуется, не в проверках и 3D. */
  unplaced?: Record<Id, FurnitureItem>;
  /** Варианты отделки этой планировки (model/finishOptions.ts); нет — один «Отделка 1» из текущих данных. */
  finishOptions?: FinishOptions;
}

export interface Underlay {
  imageId: Id;
  dataUrl: string;
  widthPx: number;
  heightPx: number;
  /** Положение левого верхнего угла картинки, мм. */
  x: number;
  y: number;
  /** Масштаб: мм на пиксель картинки. */
  scale: number;
  opacity: number;
}

/** Слои плана. Двери и окна — часть слоя стен. Позже добавятся electric, plumbing. */
export type LayerId = 'underlay' | 'walls' | 'rooms' | 'finish' | 'furniture' | 'electric' | 'plumbing' | 'heating' | 'radiators' | 'vent' | 'dimensions';

/** Свой слой пользователя: группа мебели, столешниц, точек и трасс. */
export interface UserLayer {
  id: Id;
  name: string;
  visible: boolean;
  locked: boolean;
}

export interface LayerState {
  visible: boolean;
  locked: boolean;
}

export type LengthUnit = 'mm' | 'cm' | 'm';

export type DrawMode = 'inner' | 'center';

export type DimMode = 'all' | 'selected' | 'none';

export interface ProjectSettings {
  unit: LengthUnit;
  gridStep: number;
  snapGrid: boolean;
  snapAngle: boolean;
  snapObjects: boolean;
  /** inner — рисуем по внутренней грани, center — по оси стены. */
  drawMode: DrawMode;
  defaultThickness: Record<WallKind, number>;
  defaultHeight: number;
  showOuterDimensions: boolean;
  /** Перетаскивание стены в любую сторону (иначе — только перпендикулярно). */
  wallMoveFree: boolean;
  /** При перетаскивании отрывать стену от соседних. */
  wallMoveDetach: boolean;
  /** Проход: от passageComfort — без замечаний, от passageMin — «узковато», меньше — «тесно», мм. */
  passageComfort: number;
  passageMin: number;
  /** Жёсткая фиксация прямых углов (90°) при правке стен. */
  lock90: boolean;
  /** Мебель не заходит в другую мебель, короба и стены (выталкивается). Alt — временно без ограничений. */
  furnitureLimits: boolean;
  /** Высоты точек по умолчанию, мм. */
  engHeights: { socket: number; switch: number; kitchenSocket: number };
  /** Рамка новых розеток и выключателей, если серия нестандартная; нет — обычная. */
  engFrame?: SocketFrame;
  /** Высоту приборов показывать и вводить до их низа (нет — низ) или до верха. */
  heightFrom?: 'bottom' | 'top';
  /** Трассы: уровень под потолком (от потолка вниз) и в полу (от пола вверх), мм; запас длины, %. */
  routeCeilingGap: number;
  routeFloorLevel: number;
  routeReserve: number;
  /** Размеры проёмов, коробов, мебели и точек: все / только выбранного / скрыть. Длины стен видны всегда. */
  dimMode: DimMode;
  /** Открывание дверей мебели на плане (дуги). */
  showFurnitureOpening: boolean;
  /** Высота горизонтального сечения плана от пола, мм: отверстия и ниши, которые его не пересекают, — пунктиром. */
  planCutHeight: number;
  /** Порядок списка комнат. */
  roomSort: 'manual' | 'name' | 'area';
  /** Отображение (ТЗ v2 §15): названия и площади комнат на плане (нет — показывать), заливка комнат — по типу или белая (нет — по типу). */
  showRoomNames?: boolean;
  showRoomAreas?: boolean;
  /** Подписи уровней пола и потолка и перепады на плане (нет — показывать). */
  showLevels?: boolean;
  roomFill?: 'type' | 'white';
  /** Рост жильцов, мм (для проверки открытых фасадов в проходе); пусто — не задан. */
  userHeights: number[];
  /** Запас над головой, мм. */
  headMargin: number;
  /** Профиль размеров новых кухонных модулей (model/sizeProfiles.ts): program / ukraine / custom; нет — ukraine. */
  kitchenProfile?: import('./sizeProfiles').ProfileId;
  /** «Мой стандарт» — единственный редактируемый профиль. */
  customProfile?: import('./sizeProfiles').KitchenProfile;
  /** Смета мебели и столешниц: листы, фурнитура, плиты (model/estimateSettings.ts). 14.12.2026 */
  estimate?: import('./estimateSettings').EstimateSettings;
  /** Версия кухонной схемы проекта (ТЗ «Мебель → Кухня» v1.1). */
  kitchenSchemaVersion?: number;
}

export interface Project {
  /** Язык, на котором программа дала названия (нет — русский); при открытии на другом языке они переводятся (i18n/relabel.ts). */
  lang?: 'uk' | 'en';
  /** Названия до смены языка: новое → прежнее, язык прежних. */
  langBack?: { lang: 'ru' | 'uk' | 'en'; names: Record<string, string> };
  formatVersion: number;
  id: Id;
  name: string;
  settings: ProjectSettings;
  layers: Record<LayerId, LayerState>;
  /** Свои слои (общие для всех вариантов). */
  userLayers: UserLayer[];
  underlay: Underlay | null;
  variants: Variant[];
  activeVariantId: Id;
  /** Отделочные материалы проекта: свои и правленые стандартные (общие для вариантов, формат v6). */
  materials: Record<Id, FinishMaterial>;
  /**
   * «Исходная планировка» (29.11.2026): вариант с фактическим обмерным планом. Его перегородки, границы и проёмы защищены
   * (правка — только в режиме «Скорректировать исходную»); с ним сравниваются остальные варианты. Нет — не зафиксирована.
   */
  baselineVariantId?: Id;
}

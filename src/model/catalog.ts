import type { CabinetSpec } from './cabinet';
// Библиотека мебели и оборудования. Размеры — типовые, мм (Ш × Г × В).
import type { KitchenTier } from './types';

/** Условное обозначение на плане (рисуется в render/furnitureSymbols). */
export type SymbolKind =
  | 'bed'
  | 'sofa'
  | 'armchair'
  | 'table'
  | 'tableRound'
  | 'chair'
  | 'desk'
  | 'wardrobe'
  | 'chest'
  | 'nightstand'
  | 'tvStand'
  | 'washer'
  | 'fridge'
  | 'bath'
  | 'shower'
  | 'toilet'
  | 'washbasin'
  | 'stove'
  | 'dishwasher'
  | 'kitchenCabinet'
  | 'kitchenSink'
  | 'sinkBowl'
  | 'kitchenHob'
  | 'kitchenUpper'
  | 'kitchenCorner'
  | 'kitchenTall'
  | 'kitchenDrawers'
  | 'kitchenBottle'
  | 'kitchenOpen'
  | 'kitchenAppliance'
  /** Модуль под посудомойку: на плане — сама машина в нише (ПМ). */
  | 'kitchenDishwasher'
  | 'hobInduction'
  | 'hobElectric'
  | 'oven'
  | 'hood'
  | 'microwave'
  | 'dryer'
  | 'fridgeBuiltIn'
  | 'cornerSofa'
  | 'coffeeTable'
  | 'shelving'
  | 'shoeCabinet'
  | 'bench'
  | 'crib'
  | 'dresser'
  | 'installation'
  | 'bidet'
  | 'towelRail'
  | 'box';

export interface CatalogItem {
  type: string;
  name: string;
  category: string;
  symbol: SymbolKind;
  width: number;
  depth: number;
  height: number;
  elevation: number;
  /** Зона открывания перед фасадом; 0 — нет. */
  clearance: number;
  /** Проверять ли проход перед предметом. */
  passage: boolean;
  tier?: KitchenTier;
  /** Не показывать в библиотеке: заменён моделью с готовыми конфигурациями; нужен для старых проектов. */
  hidden?: boolean;
  /** Своя конструкция (для «Моих модулей»). */
  cabinet?: CabinetSpec;
  /** Синонимы для поиска (§3.1, §12.1). */
  synonyms?: string[];
  /** Параметрическая мебель: семейство и конфигурация по умолчанию (geometry/families). */
  param?: { family: string; config: string };
  /** Показывать карточку ещё и в этих категориях (тот же тип: «Кровать-домик» — в Спальне и Детской). */
  alsoIn?: string[];
  /** Подкатегория внутри категории (заголовок группы карточек). */
  sub?: string;
  /** Подраздел «Шкафы и хранение» (п. 24): назначается по типу в `STORAGE_OF`, не по названию. */
  storage?: StorageGroup;
}

/** Категория раздела «Шкафы и хранение»: свои шкафы + `alsoIn` некухонной мебели для хранения. */
export const STORAGE_CATEGORY = 'Шкафы и гардеробные';
export type StorageGroup =
  'straight' | 'corner' | 'builtIn' | 'slope' | 'sliding' | 'showcase' | 'tall' | 'walkIn' | 'chest' | 'stand' | 'shoe' | 'shelving' | 'shelf' | 'bath' | 'overWasher' | 'balcony';
/** Подразделы по ТЗ п. 24 в его порядке; три последних — «Специализированные шкафы». */
export const STORAGE_GROUPS: { id: StorageGroup; title: string; special?: boolean }[] = [
  { id: 'straight', title: 'Прямые шкафы' },
  { id: 'corner', title: 'Угловые шкафы' },
  { id: 'builtIn', title: 'Встроенные шкафы' },
  { id: 'slope', title: 'Шкафы со скосом' },
  { id: 'sliding', title: 'Шкафы-купе' },
  { id: 'showcase', title: 'Шкафы-витрины' },
  { id: 'tall', title: 'Пеналы' },
  { id: 'walkIn', title: 'Гардеробные системы' },
  { id: 'chest', title: 'Комоды' },
  { id: 'stand', title: 'Тумбы' },
  { id: 'shoe', title: 'Обувницы' },
  { id: 'shelving', title: 'Стеллажи' },
  { id: 'shelf', title: 'Полки' },
  { id: 'bath', title: 'Для ванной', special: true },
  { id: 'overWasher', title: 'Над стиральной машиной', special: true },
  { id: 'balcony', title: 'Для балкона', special: true },
];
/** Классификация по типу записи (метаданные, п. 24). Кухонные модули сюда не входят. */
const STORAGE_OF: Record<string, StorageGroup> = {
  wardrobe: 'straight',
  hallWardrobe: 'straight',
  'kids.wardrobe': 'straight',
  bookcase: 'straight',
  'wardrobe.corner': 'corner',
  'wardrobe.builtIn': 'builtIn',
  'wardrobe.slope': 'slope',
  wardrobeSliding: 'sliding',
  'wardrobe.showcase': 'showcase',
  'bath.tall': 'tall',
  'wardrobe.walkIn': 'walkIn',
  'walkIn.L': 'walkIn',
  'walkIn.Lrod': 'walkIn',
  'walkIn.U': 'walkIn',
  'walkIn.parallel': 'walkIn',
  chest: 'chest',
  'kids.changing': 'chest',
  nightstand: 'stand',
  tvStand: 'stand',
  'tvStand.wall': 'stand',
  'nightstand.small': 'stand',
  'nightstand.wall': 'stand',
  shoeCabinet: 'shoe',
  'hall.cornerShoe': 'shoe',
  shelving: 'shelving',
  'kids.toyShelf': 'shelving',
  'shelf.bath': 'shelf',
  'shelf.niche': 'shelf',
  vanity: 'bath',
  'bath.mirrorCabinet': 'bath',
  'bath.overWasher': 'overWasher',
  'balcony.cabinet': 'balcony',
  'office.pedestal': 'stand',
  'hall.set': 'straight',
};

const item = (type: string, name: string, category: string, symbol: SymbolKind, [width, depth, height]: [number, number, number], clearance = 0, extra: Partial<CatalogItem> = {}): CatalogItem => ({
  type,
  name,
  category,
  symbol,
  width,
  depth,
  height,
  elevation: 0,
  clearance,
  passage: true,
  ...extra,
});

/** Навесное (не стоит на полу) — не мешает проходу и не проверяется на него. */
const hang = (elevation: number): Partial<CatalogItem> => ({ elevation, passage: false });

export const CATALOG: CatalogItem[] = [
  // ── Кухня — нижние модули (ширина меняется в свойствах: 300…800)
  // ── Кухня (ТЗ «Мебель → Кухня» §3): один тип конструкции — одна карточка; наполнение — пресеты и свойства.
  // Размеры здесь — каталожные («Стандарт программы»); новые модули берут глубину/высоту из выбранного профиля.
  // Нижние: прямые
  item('kitchen-cabinet', 'Нижний шкаф', 'Кухня — нижние', 'kitchenCabinet', [600, 600, 850], 500, { tier: 'lower', synonyms: ['ящики', 'дверь', 'тумба'] }),
  item('kitchen-sink', 'Тумба под мойку', 'Кухня — нижние', 'kitchenSink', [800, 600, 850], 500, { tier: 'lower', synonyms: ['мойка', 'раковина'] }),
  item('kitchen-hob', 'Шкаф под варочную панель', 'Кухня — нижние', 'kitchenHob', [600, 600, 850], 600, { tier: 'lower', synonyms: ['варочная', 'плита', 'индукционная', 'газовая'] }),
  item('kitchen-appliance', 'Шкаф под духовку', 'Кухня — нижние', 'kitchenAppliance', [600, 600, 850], 600, { tier: 'lower', synonyms: ['духовой шкаф', 'духовка'] }),
  item('base.dishwasher', 'Модуль под посудомойку', 'Кухня — нижние', 'kitchenDishwasher', [600, 600, 850], 600, {
    tier: 'lower',
    synonyms: ['посудомойка', 'посудомоечная', 'пмм', 'под посудомойку'],
  }),
  item('base.appliance', 'Ниша под другую технику', 'Кухня — нижние', 'kitchenAppliance', [600, 600, 850], 600, { tier: 'lower', synonyms: ['ниша', 'встроенная техника'] }),
  item('kitchen-bottle', 'Бутылочница', 'Кухня — нижние', 'kitchenBottle', [300, 600, 850], 500, { tier: 'lower', synonyms: ['карго', 'узкий'] }),
  item('kitchen-open', 'Открытая секция', 'Кухня — нижние', 'kitchenOpen', [300, 600, 850], 0, { tier: 'lower', synonyms: ['полки'] }),
  // Нижние: угловые
  item('kitchen-corner', 'Угловой Г-образный', 'Кухня — нижние', 'kitchenCorner', [900, 900, 850], 500, { tier: 'lower', synonyms: ['угол', 'карусель'] }),
  item('base.corner.diagonal', 'Угловой диагональный', 'Кухня — нижние', 'kitchenCabinet', [900, 900, 850], 500, { tier: 'lower', synonyms: ['угол', 'скошенный'] }),
  item('kitchen-corner-blind', 'Угловой «глухой угол»', 'Кухня — нижние', 'kitchenCabinet', [1000, 600, 850], 500, { tier: 'lower', synonyms: ['слепой угол', 'угол', 'magic corner', 'lemans'] }),
  item('base.corner.sink', 'Угловой Г под мойку', 'Кухня — нижние', 'kitchenCorner', [900, 900, 850], 500, { tier: 'lower', synonyms: ['мойка', 'угол'] }),
  item('base.corner.blind.sink', 'Глухой угол под мойку', 'Кухня — нижние', 'kitchenCabinet', [1150, 600, 850], 500, { tier: 'lower', synonyms: ['мойка', 'угол', 'слепой угол', 'глухой угол'] }),
  item('base.corner.diagonal.sink', 'Диагональный под мойку', 'Кухня — нижние', 'kitchenCabinet', [900, 900, 850], 500, { tier: 'lower', synonyms: ['мойка', 'угол', 'скос'] }),
  // Нижние: торцевые
  item('kitchen-end-trapezoid', 'Торец скошенный', 'Кухня — нижние', 'kitchenCabinet', [400, 600, 850], 400, { tier: 'lower', synonyms: ['трапеция', 'скос'] }),
  item('kitchen-end-radius', 'Торец радиусный', 'Кухня — нижние', 'kitchenOpen', [300, 600, 850], 0, { tier: 'lower', synonyms: ['радиус', 'полукруглый'] }),
  item('base.end.open', 'Торец открытый', 'Кухня — нижние', 'kitchenOpen', [300, 600, 850], 0, { tier: 'lower', synonyms: ['стеллаж', 'открытый'] }),
  // скрытые: заменены пресетами «Нижнего шкафа»; нужны для старых проектов
  item('kitchen-drawers', 'Шкаф с ящиками', 'Кухня — нижние', 'kitchenDrawers', [600, 600, 850], 500, { tier: 'lower', hidden: true }),
  item('kitchen-drawers-2', 'Шкаф с 2 ящиками', 'Кухня — нижние', 'kitchenDrawers', [600, 600, 850], 500, { tier: 'lower', hidden: true }),
  item('kitchen-drawers-4', 'Шкаф с 4 ящиками', 'Кухня — нижние', 'kitchenDrawers', [600, 600, 850], 500, { tier: 'lower', hidden: true }),
  item('kitchen-drawer-door', 'Шкаф: ящик сверху + дверь', 'Кухня — нижние', 'kitchenCabinet', [600, 600, 850], 500, { tier: 'lower', hidden: true }),
  // доборы — не карточки шкафов (§10.3): создаются сборкой кухни
  item('kitchen-filler', 'Добор', 'Кухня — нижние', 'box', [50, 600, 850], 0, { tier: 'lower' }),
  // ТЗ v2 §6: монтажные элементы, острова и полуострова
  item('filler.panel', 'Декоративная боковая панель', 'Кухня — нижние', 'box', [18, 600, 850], 0, { tier: 'lower', synonyms: ['панель', 'опорная', 'боковина', 'декоративная'] }),
  item('filler.plinth', 'Цоколь', 'Кухня — нижние', 'box', [600, 16, 100], 0, { tier: 'lower', passage: false, synonyms: ['плинтус', 'цоколь', 'подиум'] }),
  item('base.island', 'Кухонный остров', 'Кухня — нижние', 'kitchenCabinet', [1200, 900, 900], 500, { tier: 'lower', synonyms: ['остров', 'island'] }),
  item('base.peninsula', 'Полуостров', 'Кухня — нижние', 'kitchenCabinet', [1200, 600, 900], 500, { tier: 'lower', synonyms: ['полуостров', 'барная стойка'] }),
  // Верхние: прямые
  item('kitchenUpper', 'Верхний шкаф', 'Кухня — верхние', 'kitchenUpper', [600, 350, 720], 0, { elevation: 1400, passage: false, tier: 'upper', synonyms: ['навесной', 'подъёмник'] }),
  item('kitchenShelf', 'Открытая полка', 'Кухня — верхние', 'kitchenOpen', [600, 300, 300], 0, { elevation: 1500, passage: false, tier: 'upper', synonyms: ['полка'] }),
  item('wall.mezzanine', 'Антресоль', 'Кухня — верхние', 'kitchenUpper', [600, 350, 360], 0, { elevation: 2120, passage: false, tier: 'upper', synonyms: ['антресоль', 'над холодильником'] }),
  item('wall.hood.housing', 'Шкаф под вытяжку', 'Кухня — верхние', 'kitchenUpper', [600, 350, 720], 0, {
    elevation: 1400,
    passage: false,
    tier: 'upper',
    synonyms: ['вытяжка', 'телескопическая', 'встраиваемая'],
  }),
  // Верхние: угловые
  item('kitchenUpperCorner', 'Верхний угловой Г-образный', 'Кухня — верхние', 'kitchenCorner', [600, 600, 720], 0, { elevation: 1400, passage: false, tier: 'upper', synonyms: ['угол'] }),
  item('kitchen-upper-diagonal', 'Верхний угловой диагональный', 'Кухня — верхние', 'kitchenUpper', [600, 600, 720], 0, {
    elevation: 1400,
    passage: false,
    tier: 'upper',
    synonyms: ['угол', 'скошенный'],
  }),
  item('wall.corner.blind', 'Верхний «глухой угол»', 'Кухня — верхние', 'kitchenUpper', [800, 350, 720], 0, { elevation: 1400, passage: false, tier: 'upper', synonyms: ['слепой угол', 'угол'] }),
  // Верхние: торцевые
  item('wall.end.chamfer', 'Верхний торец скошенный', 'Кухня — верхние', 'kitchenUpper', [300, 350, 720], 0, { elevation: 1400, passage: false, tier: 'upper', synonyms: ['трапеция', 'скос'] }),
  item('kitchen-upper-radius', 'Верхний торец радиусный', 'Кухня — верхние', 'kitchenUpper', [300, 350, 720], 0, { elevation: 1400, passage: false, tier: 'upper', synonyms: ['радиус'] }),
  item('wall.end.open', 'Верхний торец открытый', 'Кухня — верхние', 'kitchenOpen', [300, 350, 720], 0, { elevation: 1400, passage: false, tier: 'upper', synonyms: ['открытый', 'полки'] }),
  item('kitchen-filler-upper', 'Добор верхний', 'Кухня — верхние', 'box', [50, 350, 720], 0, { elevation: 1400, passage: false, tier: 'upper' }),
  // вытяжка — прибор («Техника → Вытяжки»); старая карточка в верхних — для старых проектов
  item('hood', 'Вытяжка', 'Кухня — верхние', 'hood', [600, 500, 400], 0, { elevation: 1650, passage: false, tier: 'upper', hidden: true }),
  // Высокие: прямые
  item('kitchenTall', 'Пенал', 'Кухня — высокие', 'kitchenTall', [600, 600, 2100], 500, { synonyms: ['высокий шкаф'] }),
  item('kitchenTallOven', 'Пенал под духовку и СВЧ', 'Кухня — высокие', 'kitchenAppliance', [600, 600, 2100], 600, { synonyms: ['духовка', 'микроволновка', 'свч'] }),
  item('fridgeBuiltIn', 'Пенал под встраиваемый холодильник', 'Кухня — высокие', 'fridgeBuiltIn', [600, 600, 2100], 600, { synonyms: ['холодильник', 'встроенный холодильник'] }),
  item('tall.fridge.freestanding', 'Обрамление обычного холодильника', 'Кухня — высокие', 'fridgeBuiltIn', [632, 600, 2016], 0, { synonyms: ['холодильник', 'обрамление', 'пенал холодильник'] }),
  // Высокие: угловые
  item('tall.corner.l', 'Высокий угловой Г-образный', 'Кухня — высокие', 'kitchenCorner', [900, 900, 2100], 500, { synonyms: ['угол', 'пенал угловой'] }),
  item('kitchen-tall-corner', 'Высокий угловой диагональный', 'Кухня — высокие', 'kitchenTall', [900, 900, 2100], 500, { synonyms: ['угол', 'скошенный'] }),
  item('tall.corner.blind', 'Высокий «глухой угол»', 'Кухня — высокие', 'kitchenTall', [1000, 600, 2100], 500, { synonyms: ['слепой угол', 'глухой', 'угол'] }),
  // Высокие: торцевые
  item('tall.end.chamfer', 'Высокий торец скошенный', 'Кухня — высокие', 'kitchenTall', [400, 600, 2100], 400, { synonyms: ['трапеция', 'скос'] }),
  item('tall.end.radius', 'Высокий торец радиусный', 'Кухня — высокие', 'kitchenOpen', [300, 600, 2100], 0, { synonyms: ['радиус'] }),
  item('tall.end.open', 'Высокий торец открытый', 'Кухня — высокие', 'kitchenOpen', [300, 600, 2100], 0, { synonyms: ['стеллаж', 'открытый'] }),
  // ── Бытовая техника
  item('hobInduction', 'Индукционная варочная панель', 'Бытовая техника', 'hobInduction', [600, 520, 50], 0, { ...hang(850), synonyms: ['варочная', 'индукция'] }),
  item('hobElectric', 'Электрическая варочная панель', 'Бытовая техника', 'hobElectric', [600, 520, 50], 0, { ...hang(850), synonyms: ['варочная', 'стеклокерамика'] }),
  item('stove', 'Плита с духовкой', 'Бытовая техника', 'stove', [600, 600, 850], 600, { synonyms: ['плита', 'газовая', 'электрическая', 'индукционная', 'отдельностоящая'] }),
  item('oven', 'Духовой шкаф (встраиваемый)', 'Бытовая техника', 'oven', [595, 560, 595], 600),
  item('microwaveBuiltIn', 'Микроволновка встраиваемая', 'Бытовая техника', 'microwave', [595, 400, 380], 0),
  item('dishwasherBuiltIn', 'Посудомойка встраиваемая', 'Бытовая техника', 'dishwasher', [598, 560, 815], 0),
  item('fridgeUnitBuiltIn', 'Холодильник встраиваемый', 'Бытовая техника', 'fridge', [560, 550, 1770], 0),
  item('plumbing.sink', 'Мойка', 'Бытовая техника', 'sinkBowl', [780, 480, 200], 0, { ...hang(658), synonyms: ['мойка', 'раковина', 'чаша', 'две чаши'] }),
  item('hoodApp', 'Вытяжка', 'Бытовая техника', 'hood', [600, 500, 400], 0, { ...hang(1650), synonyms: ['вытяжка', 'купольная', 'телескопическая', 'островная', 'наклонная'] }),
  item('fridge', 'Холодильник', 'Бытовая техника', 'fridge', [600, 650, 2000], 600),
  item('fridgeWide', 'Холодильник широкий', 'Бытовая техника', 'fridge', [900, 700, 1800], 900),
  // старый составной шаблон «пенал + холодильник» (§7.6): теперь пенал «Кухня — высокие» + прибор «Холодильник встраиваемый»
  item('fridgeBuiltInApp', 'Встроенный холодильник', 'Бытовая техника', 'fridgeBuiltIn', [600, 600, 2100], 600, { hidden: true }),
  item('dishwasher', 'Посудомоечная машина', 'Бытовая техника', 'dishwasher', [600, 600, 850], 600),
  item('dishwasher45', 'Посудомоечная машина 45', 'Бытовая техника', 'dishwasher', [450, 600, 850], 600),
  item('washer', 'Стиральная машина', 'Бытовая техника', 'washer', [600, 600, 850], 600),
  item('dryer', 'Сушильная машина', 'Бытовая техника', 'dryer', [600, 600, 850], 600),
  item('microwave', 'Микроволновая печь', 'Бытовая техника', 'microwave', [500, 400, 300], 0, hang(900)),
  item('appliance.freezer', 'Морозильник', 'Бытовая техника', 'fridge', [600, 650, 1850], 0, { synonyms: ['морозильная камера', 'морозилка'] }),
  item('appliance.wine', 'Винный шкаф', 'Бытовая техника', 'fridge', [600, 580, 820], 0, { synonyms: ['вино', 'винный холодильник'] }),
  item('appliance.coffee', 'Кофемашина встраиваемая', 'Бытовая техника', 'microwave', [595, 560, 455], 0, { synonyms: ['кофе', 'кофеварка'] }),
  item('plumbing.faucet', 'Смеситель кухонный', 'Бытовая техника', 'box', [60, 220, 350], 0, { ...hang(900), synonyms: ['смеситель', 'кран'] }),
  // ── Гостиная (параметрическая мебель: размеры, подлокотники, механизм — параметры; варианты — конфигурации)
  item('sofa', 'Прямой диван', 'Гостиная', 'sofa', [2200, 950, 850], 0, {
    param: { family: 'sofa', config: 'straight' },
    sub: 'Диваны и кресла',
    synonyms: ['диван', 'софа', 'трёхместный', 'двухместный'],
  }),
  item('cornerSofa', 'Г-образный диван', 'Гостиная', 'cornerSofa', [2600, 1650, 850], 0, {
    param: { family: 'sofa', config: 'corner' },
    sub: 'Диваны и кресла',
    synonyms: ['угловой диван', 'диван с оттоманкой', 'угол'],
  }),
  item('sofa.radius', 'Радиусный диван', 'Гостиная', 'sofa', [2800, 1300, 800], 0, {
    param: { family: 'sofa', config: 'radius' },
    sub: 'Диваны и кресла',
    synonyms: ['полукруглый', 'дуга', 'изогнутый'],
  }),
  item('sofa.bed', 'Диван-кровать', 'Гостиная', 'sofa', [2200, 1000, 900], 0, {
    param: { family: 'sofa', config: 'sofaBed' },
    sub: 'Диваны и кресла',
    synonyms: ['раскладной', 'еврокнижка', 'аккордеон', 'дельфин', 'клик-кляк', 'спальное место'],
  }),
  item('armchair', 'Кресло', 'Гостиная', 'armchair', [800, 820, 850], 0, { param: { family: 'armchair', config: 'classic' }, sub: 'Диваны и кресла', synonyms: ['кресло', 'мягкое'] }),
  // старые карточки-размеры: тот же прямой диван (нужны для старых проектов)
  item('sofa240', 'Диван большой', 'Гостиная', 'sofa', [2400, 950, 850], 0, { param: { family: 'sofa', config: 'straight' }, hidden: true }),
  item('sofaSmall', 'Диван малый', 'Гостиная', 'sofa', [1600, 850, 850], 0, { param: { family: 'sofa', config: 'straight' }, hidden: true }),
  item('coffeeTable', 'Журнальный столик', 'Гостиная', 'coffeeTable', [1000, 600, 450], 0, {
    param: { family: 'table', config: 'coffeeRect' },
    passage: false,
    sub: 'Столики и хранение',
    synonyms: ['кофейный', 'матрёшка'],
  }),
  item('table.side', 'Приставной столик', 'Гостиная', 'tableRound', [450, 450, 550], 0, {
    param: { family: 'table', config: 'round' },
    passage: false,
    sub: 'Столики и хранение',
    synonyms: ['кофейный', 'прикроватный'],
  }),
  item('pouf', 'Пуф', 'Гостиная', 'bench', [450, 450, 420], 0, { param: { family: 'bench', config: 'soft' }, passage: false, sub: 'Диваны и кресла', synonyms: ['пуфик', 'оттоманка'] }),
  item('shelf.wall', 'Настенная полка', 'Гостиная', 'box', [800, 250, 25], 0, { param: { family: 'shelf', config: 'wall' }, ...hang(1400), sub: 'Столики и хранение', synonyms: ['полка'] }),
  item('tvStand', 'ТВ-тумба', 'Гостиная', 'tvStand', [1500, 400, 500], 500, { sub: 'Столики и хранение', synonyms: ['тумба под телевизор', 'тв'] }),
  item('tvStand.wall', 'ТВ-тумба подвесная', 'Гостиная', 'tvStand', [1600, 350, 350], 500, { ...hang(450), sub: 'Столики и хранение', synonyms: ['подвесная тумба', 'консоль под телевизор'] }),
  item('shelving', 'Стеллаж', 'Гостиная', 'shelving', [800, 350, 2000], 0, { sub: 'Столики и хранение' }),
  item('bookcase', 'Книжный шкаф', 'Гостиная', 'wardrobe', [900, 400, 2000], 400, { sub: 'Столики и хранение' }),
  // ── Спальня (кровати — одна модель: размер матраса и механизм — параметры, варианты — конфигурации)
  item('bed160', 'Кровать', 'Спальня', 'bed', [1700, 2110, 1000], 0, {
    param: { family: 'bed', config: 'base' },
    sub: 'Кровати',
    synonyms: ['двуспальная', 'полуторная', 'односпальная', '160', '180', '140', '120', '90', 'матрас'],
  }),
  item('bed.soft', 'Кровать с мягким изголовьем', 'Спальня', 'bed', [1700, 2150, 1150], 0, { param: { family: 'bed', config: 'soft' }, sub: 'Кровати', synonyms: ['мягкая', 'изголовье', 'обивка'] }),
  item('bed.lift', 'Кровать с подъёмным механизмом', 'Спальня', 'bed', [1700, 2150, 1100], 0, {
    param: { family: 'bed', config: 'lift' },
    sub: 'Кровати',
    synonyms: ['подъёмная', 'газлифт', 'бельевой короб', 'хранение'],
  }),
  item('bed.drawers', 'Кровать с ящиками', 'Спальня', 'bed', [1700, 2110, 1000], 0, { param: { family: 'bed', config: 'drawers' }, sub: 'Кровати', synonyms: ['ящики', 'хранение'] }),
  item('bed.trundle', 'Выдвижная кровать', 'Спальня', 'bed', [1000, 2110, 900], 0, {
    param: { family: 'bed', config: 'trundle' },
    sub: 'Кровати',
    alsoIn: ['Детская'],
    synonyms: ['выкатная', 'второе место', 'гостевая'],
  }),
  item('bed.house', 'Кровать-домик', 'Спальня', 'bed', [1000, 2000, 1700], 0, {
    param: { family: 'bed', config: 'house' },
    sub: 'Кровати',
    alsoIn: ['Детская'],
    synonyms: ['домик', 'монтессори', 'детская'],
  }),
  item('bed180', 'Кровать 180', 'Спальня', 'bed', [1800, 2000, 450], 0, { param: { family: 'bed', config: 'base' }, hidden: true }),
  item('bed140', 'Кровать 140', 'Спальня', 'bed', [1400, 2000, 450], 0, { param: { family: 'bed', config: 'base' }, hidden: true }),
  item('bed120', 'Кровать полуторная', 'Спальня', 'bed', [1200, 2000, 450], 0, { param: { family: 'bed', config: 'base' }, hidden: true }),
  item('bed90', 'Кровать односпальная', 'Спальня', 'bed', [900, 2000, 450], 0, { param: { family: 'bed', config: 'base' }, hidden: true }),
  item('nightstand', 'Тумба прикроватная', 'Спальня', 'nightstand', [450, 400, 550], 500, { passage: false, sub: 'Тумбы и комоды', synonyms: ['тумбочка'] }),
  item('nightstand.small', 'Тумба прикроватная малая', 'Спальня', 'nightstand', [350, 300, 450], 500, { passage: false, sub: 'Тумбы и комоды', synonyms: ['тумбочка', 'маленькая'] }),
  item('nightstand.wall', 'Тумба прикроватная подвесная', 'Спальня', 'nightstand', [400, 300, 200], 500, { ...hang(450), sub: 'Тумбы и комоды', synonyms: ['тумбочка', 'консоль', 'парящая'] }),
  item('table.bedside', 'Прикроватный столик', 'Спальня', 'tableRound', [400, 400, 550], 0, {
    param: { family: 'table', config: 'round' },
    passage: false,
    sub: 'Тумбы и комоды',
    synonyms: ['столик', 'прикроватный', 'кофейный'],
  }),
  item('dresser', 'Туалетный столик', 'Спальня', 'dresser', [1000, 450, 750], 0, { sub: 'Тумбы и комоды' }),
  item('chest', 'Комод с ящиками', 'Спальня', 'chest', [800, 450, 850], 500, { sub: 'Тумбы и комоды' }),
  item('chestTall', 'Комод высокий (6 ящиков)', 'Спальня', 'chest', [600, 450, 1200], 500, { hidden: true }),
  item('chestWide', 'Комод широкий', 'Спальня', 'chest', [1200, 450, 850], 500, { hidden: true }),
  // ── Детская
  item('kidsBed', 'Детская кровать', 'Детская', 'bed', [900, 1700, 800], 0, { param: { family: 'bed', config: 'kids' }, sub: 'Кровати', synonyms: ['кровать', 'бортики'] }),
  item('bunk', 'Двухъярусная кровать', 'Детская', 'bed', [1000, 2000, 1800], 0, { param: { family: 'bunk', config: 'bunk' }, sub: 'Кровати', synonyms: ['двухъярусная', 'ярусы', 'лестница'] }),
  item('bunk.loft', 'Кровать-чердак', 'Детская', 'bed', [1000, 2000, 1950], 0, { param: { family: 'bunk', config: 'loft' }, sub: 'Кровати', synonyms: ['чердак', 'стол под кроватью', 'антресоль'] }),
  item('kids.sofaBed', 'Детская кровать-диван', 'Детская', 'sofa', [1500, 850, 750], 0, {
    param: { family: 'sofa', config: 'kidsSofaBed' },
    sub: 'Кровати',
    synonyms: ['диван', 'раскладной', 'детский диван'],
  }),
  item('kids.cot', 'Детская кроватка', 'Детская', 'crib', [660, 1260, 950], 0, {
    param: { family: 'cot', config: 'classic' },
    sub: 'Для малышей',
    synonyms: ['кроватка', 'новорождённый', 'младенец', 'трансформер'],
  }),
  item('kids.changing', 'Пеленальный комод', 'Детская', 'chest', [800, 500, 900], 500, { sub: 'Для малышей', synonyms: ['пеленальный', 'комод', 'пеленальная доска'] }),
  item('kidsDesk', 'Детский письменный стол', 'Детская', 'desk', [1000, 600, 650], 0, {
    param: { family: 'table', config: 'kidsDesk' },
    sub: 'Учёба',
    synonyms: ['парта', 'растущий стол', 'регулировка'],
  }),
  item('kids.twinDesk', 'Стол для двоих', 'Детская', 'desk', [1600, 650, 700], 0, { param: { family: 'table', config: 'twinDesk' }, sub: 'Учёба', synonyms: ['двое детей', 'двойной стол'] }),
  item('kids.chair', 'Детский стул', 'Детская', 'chair', [380, 420, 700], 0, { param: { family: 'chair', config: 'kids' }, passage: false, sub: 'Учёба', synonyms: ['растущий стул', 'стульчик'] }),
  item('kids.wardrobe', 'Детский шкаф', 'Детская', 'wardrobe', [800, 500, 1600], 500, { sub: 'Хранение', synonyms: ['шкаф', 'одежда'] }),
  item('kids.toyShelf', 'Стеллаж для игрушек', 'Детская', 'shelving', [900, 350, 1000], 0, { sub: 'Хранение', synonyms: ['стеллаж', 'контейнеры', 'игрушки'] }),
  item('kids.toyBox', 'Ящик для игрушек', 'Детская', 'box', [700, 400, 450], 0, {
    param: { family: 'toyBox', config: 'lid' },
    passage: false,
    sub: 'Хранение',
    synonyms: ['сундук', 'игрушки', 'корзина'],
  }),
  item('kids.sport', 'Спортивный уголок', 'Детская', 'shelving', [800, 1300, 2400], 0, {
    param: { family: 'sport', config: 'complex' },
    sub: 'Игры и спорт',
    synonyms: ['шведская стенка', 'турник', 'кольца', 'канат'],
  }),
  // старое: колыбель / манеж (не согласовано как новая карточка; в проектах остаётся)
  item('crib', 'Колыбель / манеж', 'Детская', 'crib', [600, 1200, 900], 0, { hidden: true }),
  // ── Шкафы и гардеробные (корпусная мебель — конструктор шкафов: секции, двери, наполнение, материалы)
  item('wardrobe', 'Прямой шкаф', 'Шкафы и гардеробные', 'wardrobe', [1000, 600, 2200], 500, { synonyms: ['шкаф', 'платяной', 'распашной', 'гардероб'] }),
  item('wardrobe.builtIn', 'Встроенный шкаф', 'Шкафы и гардеробные', 'wardrobe', [1800, 600, 2600], 500, { synonyms: ['встроенный', 'в нишу', 'до потолка'] }),
  item('wardrobe.corner', 'Угловой шкаф', 'Шкафы и гардеробные', 'kitchenCorner', [1200, 1200, 2200], 500, { synonyms: ['угловой', 'угол', 'Г-образный'] }),
  item('wardrobe.slope', 'Шкаф со скосом', 'Шкафы и гардеробные', 'wardrobe', [1200, 600, 2200], 500, { synonyms: ['скос', 'мансарда', 'под лестницу', 'наклонный'] }),
  item('wardrobe.walkIn', 'Гардеробная система', 'Шкафы и гардеробные', 'wardrobe', [2000, 500, 2400], 0, { synonyms: ['гардеробная', 'открытая система', 'штанги', 'корзины', 'с задней стенкой'] }),
  // гардеробные комплектом (13.12.2026): размер — комната-гардеробная, стороны глубиной 500
  item('walkIn.L', 'Гардеробная Г-образная (угол с полками)', 'Шкафы и гардеробные', 'box', [2000, 1800, 2400], 0, { synonyms: ['гардеробная', 'г-образная', 'угловая'] }),
  item('walkIn.Lrod', 'Гардеробная Г-образная (угол со штангой)', 'Шкафы и гардеробные', 'box', [2000, 1800, 2400], 0, { synonyms: ['гардеробная', 'г-образная', 'угловая', 'штанга'] }),
  item('walkIn.U', 'Гардеробная П-образная', 'Шкафы и гардеробные', 'box', [2400, 1800, 2400], 0, { synonyms: ['гардеробная', 'п-образная'] }),
  item('walkIn.parallel', 'Гардеробная: две стороны', 'Шкафы и гардеробные', 'box', [2000, 1800, 2400], 0, { synonyms: ['гардеробная', 'параллельная', 'две стороны', 'коридор'] }),
  item('wardrobeSliding', 'Шкаф-купе', 'Шкафы и гардеробные', 'wardrobe', [2000, 600, 2400], 0, { synonyms: ['купе', 'раздвижные двери', 'зеркальный'] }),
  item('wardrobe.showcase', 'Шкаф-витрина', 'Шкафы и гардеробные', 'wardrobe', [900, 400, 1900], 400, { synonyms: ['витрина', 'стеклянные двери', 'сервант', 'посуда'] }),
  item('wardrobe3', 'Шкаф 3-дверный', 'Шкафы и гардеробные', 'wardrobe', [1500, 600, 2200], 500, { hidden: true }),
  item('wardrobeDrawers', 'Шкаф с ящиками внизу', 'Шкафы и гардеробные', 'wardrobe', [1000, 600, 2200], 500, { hidden: true }),
  item('wardrobe2', 'Шкаф большой', 'Шкафы и гардеробные', 'wardrobe', [1800, 600, 2400], 500, { hidden: true }),
  // ── Прихожая
  item('hallWardrobe', 'Шкаф в прихожую', 'Прихожая', 'wardrobe', [1200, 450, 2200], 450, { synonyms: ['шкаф', 'верхняя одежда'] }),
  item('shoeCabinet', 'Обувница', 'Прихожая', 'shoeCabinet', [800, 300, 1000], 400, { synonyms: ['обувь', 'откидная', 'тумба'] }),
  item('hall.cornerShoe', 'Угловая обувница', 'Прихожая', 'shoeCabinet', [600, 600, 1000], 400, { synonyms: ['угловая', 'обувь'] }),
  item('bench', 'Банкетка', 'Прихожая', 'bench', [800, 400, 450], 0, { param: { family: 'bench', config: 'soft' }, passage: false, synonyms: ['пуф', 'скамья', 'сиденье'] }),
  item('hanger', 'Вешалка', 'Прихожая', 'shelving', [900, 300, 400], 0, { param: { family: 'hanger', config: 'wall' }, ...hang(1550), synonyms: ['крючки', 'вешалка', 'стойка'] }),
  item('hall.set', 'Прихожая-комплект', 'Прихожая', 'box', [2200, 450, 2200], 0, { synonyms: ['комплект', 'набор', 'прихожая'] }),
  item('hall.keyBox', 'Ключница', 'Прихожая', 'box', [300, 70, 350], 0, { param: { family: 'keyBox', config: 'box' }, ...hang(1400), synonyms: ['ключи', 'ключница'] }),
  item('hall.console', 'Консоль', 'Прихожая', 'table', [1000, 350, 800], 0, { param: { family: 'table', config: 'console' }, passage: false, synonyms: ['консоль', 'узкий стол', 'столик'] }),
  // ── Столы
  item('table', 'Прямоугольный стол', 'Столы', 'table', [1200, 800, 750], 0, { param: { family: 'table', config: 'rect' }, passage: false, synonyms: ['обеденный', 'кухонный'] }),
  item('tableRound', 'Круглый стол', 'Столы', 'tableRound', [1000, 1000, 750], 0, { param: { family: 'table', config: 'round' }, passage: false, synonyms: ['обеденный', 'круглый'] }),
  item('table.oval', 'Овальный стол', 'Столы', 'tableRound', [1600, 900, 750], 0, { param: { family: 'table', config: 'oval' }, passage: false, synonyms: ['овальный'] }),
  item('table.square', 'Квадратный стол', 'Столы', 'table', [900, 900, 750], 0, { param: { family: 'table', config: 'square' }, passage: false, synonyms: ['квадратный'] }),
  item('table.extendable', 'Раскладной стол', 'Столы', 'table', [1400, 850, 750], 0, {
    param: { family: 'table', config: 'extendable' },
    passage: false,
    synonyms: ['раздвижной', 'трансформер', 'вставка'],
  }),
  item('table.bar', 'Барный стол', 'Столы', 'table', [1200, 500, 1050], 0, { param: { family: 'table', config: 'bar' }, passage: false, synonyms: ['барная стойка', 'высокий'] }),
  item('table.stepDown', 'Стол с понижением', 'Столы', 'table', [1138, 650, 850], 0, {
    param: { family: 'stepTable', config: 'panel' },
    passage: false,
    synonyms: ['понижение', 'step-down', 'продолжение столешницы', 'обеденная зона', 'остров', 'полуостров'],
  }),
  item('desk', 'Письменный стол', 'Столы', 'desk', [1200, 600, 750], 0, { param: { family: 'table', config: 'desk' }, synonyms: ['компьютерный', 'рабочий', 'тумба'] }),
  item('office.pedestal', 'Тумба офисная', 'Столы', 'nightstand', [400, 500, 600], 500, { synonyms: ['тумба', 'подкатная', 'кабинет'] }),
  item('table.corner', 'Угловой стол', 'Столы', 'desk', [1500, 1200, 750], 0, { param: { family: 'table', config: 'corner' }, synonyms: ['угловой', 'Г-образный', 'компьютерный'] }),
  item('table.adjustable', 'Стол с регулировкой высоты', 'Столы', 'desk', [1400, 700, 750], 0, { param: { family: 'table', config: 'adjustable' }, synonyms: ['подъёмный', 'стоя', 'электрический'] }),
  item('table.sill', 'Стол-подоконник', 'Столы', 'desk', [1600, 450, 850], 0, { param: { family: 'table', config: 'sill' }, synonyms: ['подоконник', 'у окна'] }),
  item('table.wallFold', 'Складной настенный стол', 'Столы', 'table', [800, 500, 750], 0, {
    param: { family: 'table', config: 'wallFold' },
    passage: false,
    synonyms: ['откидной', 'настенный', 'складной'],
  }),
  item('table160', 'Стол обеденный большой', 'Столы', 'table', [1600, 900, 750], 0, { param: { family: 'table', config: 'rect' }, passage: false, hidden: true }),
  item('tableRound110', 'Стол круглый большой', 'Столы', 'tableRound', [1100, 1100, 750], 0, { param: { family: 'table', config: 'round' }, passage: false, hidden: true }),
  item('deskPc', 'Компьютерный стол', 'Столы', 'desk', [1400, 700, 750], 0, { param: { family: 'table', config: 'desk' }, hidden: true }),
  // ── Стулья
  item('chair', 'Обеденный стул', 'Стулья', 'chair', [450, 520, 900], 0, { param: { family: 'chair', config: 'dining' }, passage: false, synonyms: ['стул'] }),
  item('chair.stool', 'Табурет', 'Стулья', 'chair', [380, 380, 460], 0, { param: { family: 'chair', config: 'stool' }, passage: false, synonyms: ['табуретка'] }),
  item('chair.bar', 'Барный стул', 'Стулья', 'chair', [420, 420, 1000], 0, { param: { family: 'chair', config: 'bar' }, passage: false, synonyms: ['высокий стул'] }),
  item('chair.halfBar', 'Полубарный стул', 'Стулья', 'chair', [420, 440, 900], 0, { param: { family: 'chair', config: 'halfBar' }, passage: false, synonyms: ['полубарный'] }),
  item('officeChair', 'Офисное кресло', 'Стулья', 'armchair', [650, 650, 1150], 0, { param: { family: 'chair', config: 'office' }, passage: false, synonyms: ['компьютерное кресло', 'на колёсиках'] }),
  // ── Зеркала (одна модель: форма, установка и подсветка — параметры)
  item('mirror', 'Зеркало', 'Зеркала', 'box', [600, 30, 900], 0, { param: { family: 'mirror', config: 'wall' }, ...hang(1000), synonyms: ['настенное', 'прямоугольное'] }),
  item('mirror.round', 'Круглое зеркало', 'Зеркала', 'box', [700, 30, 700], 0, { param: { family: 'mirror', config: 'round' }, ...hang(1100), synonyms: ['круглое'] }),
  item('mirror.oval', 'Овальное зеркало', 'Зеркала', 'box', [550, 30, 800], 0, { param: { family: 'mirror', config: 'oval' }, ...hang(1050), synonyms: ['овальное'] }),
  item('mirror.arched', 'Арочное зеркало', 'Зеркала', 'box', [700, 35, 1100], 0, { param: { family: 'mirror', config: 'arched' }, ...hang(900), synonyms: ['арка'] }),
  item('mirror.floor', 'Напольное зеркало', 'Зеркала', 'box', [600, 400, 1700], 0, { param: { family: 'mirror', config: 'floor' }, passage: false, synonyms: ['напольное', 'в полный рост'] }),
  item('mirror.lit', 'Зеркало с подсветкой', 'Зеркала', 'box', [800, 40, 700], 0, { param: { family: 'mirror', config: 'lit' }, ...hang(1050), synonyms: ['подсветка', 'LED'] }),
  item('mirror.overSink', 'Зеркало над раковиной', 'Зеркала', 'box', [600, 40, 700], 0, {
    param: { family: 'mirror', config: 'overSink' },
    ...hang(1150),
    alsoIn: ['Ванная и сантехника'],
    synonyms: ['ванная', 'раковина'],
  }),
  // ── Техника вне кухонных модулей (13.12.2026): семейство gadget, вид — «Готовые: N» под плиткой
  item('tech.tv', 'Телевизор', 'Техника', 'box', [1235, 250, 780], 0, { param: { family: 'gadget', config: 'tv55' }, passage: false, sub: 'Техника', synonyms: ['телевизор','тв','tv','плазма','smart'] }),
  item('tech.soundbar', 'Саундбар', 'Техника', 'box', [900, 100, 70], 0, { param: { family: 'gadget', config: 'soundbar' }, passage: false, sub: 'Техника', synonyms: ['саундбар','акустика'] }),
  item('tech.speaker', 'Колонки', 'Техника', 'box', [220, 300, 1000], 0, { param: { family: 'gadget', config: 'speaker' }, sub: 'Техника', synonyms: ['колонка','акустика','динамик'] }),
  item('tech.console', 'Приставка', 'Техника', 'box', [300, 260, 90], 0, { param: { family: 'gadget', config: 'console' }, passage: false, sub: 'Техника', synonyms: ['приставка','playstation','xbox','тв-бокс'] }),
  item('tech.projector', 'Проектор', 'Техника', 'box', [320, 260, 120], 0, { param: { family: 'gadget', config: 'projector' }, elevation: 2350, passage: false, sub: 'Техника', synonyms: ['проектор','кинотеатр'] }),
  item('tech.projScreen', 'Экран для проектора', 'Техника', 'box', [2200, 80, 1300], 0, { param: { family: 'gadget', config: 'projScreen' }, elevation: 1000, passage: false, sub: 'Техника', synonyms: ['экран','проектор'] }),
  item('tech.pc', 'Компьютер (системный блок)', 'Техника', 'box', [200, 450, 450], 0, { param: { family: 'gadget', config: 'pc' }, sub: 'Техника', synonyms: ['компьютер','пк','системный блок'] }),
  item('tech.monitor', 'Монитор', 'Техника', 'box', [615, 220, 520], 0, { param: { family: 'gadget', config: 'monitor' }, passage: false, sub: 'Техника', synonyms: ['монитор','экран'] }),
  item('tech.laptop', 'Ноутбук', 'Техника', 'box', [360, 250, 240], 0, { param: { family: 'gadget', config: 'laptop' }, passage: false, sub: 'Техника', synonyms: ['ноутбук','лэптоп'] }),
  item('tech.printer', 'Принтер / МФУ', 'Техника', 'box', [420, 360, 250], 0, { param: { family: 'gadget', config: 'printer' }, passage: false, sub: 'Техника', synonyms: ['принтер','мфу','сканер'] }),
  item('tech.router', 'Роутер', 'Техника', 'box', [220, 140, 170], 0, { param: { family: 'gadget', config: 'router' }, passage: false, sub: 'Техника', synonyms: ['роутер','wi-fi','модем'] }),
  item('tech.inverter', 'Инвертор с АВР', 'Техника', 'box', [380, 150, 520], 0, { param: { family: 'gadget', config: 'inverter' }, elevation: 1200, passage: false, sub: 'Техника', synonyms: ['инвертор','авр','блэкаут','резервное питание','переключатель'] }),
  item('tech.battery', 'Аккумулятор', 'Техника', 'box', [450, 250, 550], 0, { param: { family: 'gadget', config: 'battery' }, sub: 'Техника', synonyms: ['аккумулятор','акб','батарея'] }),
  item('tech.powerStation', 'Зарядная станция', 'Техника', 'box', [380, 260, 300], 0, { param: { family: 'gadget', config: 'powerStation' }, sub: 'Техника', synonyms: ['зарядная станция','ecoflow','электростанция','павербанк'] }),
  item('tech.ups', 'ИБП', 'Техника', 'box', [150, 400, 230], 0, { param: { family: 'gadget', config: 'ups' }, sub: 'Техника', synonyms: ['ибп','ups','бесперебойник'] }),
  item('tech.ac', 'Кондиционер (внутренний блок)', 'Техника', 'box', [850, 220, 300], 0, { param: { family: 'gadget', config: 'ac' }, elevation: 2050, passage: false, sub: 'Техника', synonyms: ['кондиционер','сплит','внутренний блок'] }),
  item('tech.humidifier', 'Увлажнитель', 'Техника', 'box', [250, 250, 400], 0, { param: { family: 'gadget', config: 'humidifier' }, sub: 'Техника', synonyms: ['увлажнитель'] }),
  item('tech.purifier', 'Очиститель воздуха', 'Техника', 'box', [300, 300, 650], 0, { param: { family: 'gadget', config: 'purifier' }, sub: 'Техника', synonyms: ['очиститель','фильтр воздуха'] }),
  item('tech.dehumidifier', 'Осушитель', 'Техника', 'box', [350, 250, 550], 0, { param: { family: 'gadget', config: 'dehumidifier' }, sub: 'Техника', synonyms: ['осушитель'] }),
  item('tech.fan', 'Вентилятор', 'Техника', 'box', [400, 400, 1200], 0, { param: { family: 'gadget', config: 'fanFloor' }, sub: 'Техника', synonyms: ['вентилятор'] }),
  item('tech.heater', 'Электрообогреватель', 'Техника', 'box', [800, 90, 450], 0, { param: { family: 'gadget', config: 'convector' }, elevation: 150, passage: false, sub: 'Техника', synonyms: ['обогреватель','конвектор','масляный','ик-панель','инфракрасный'] }),
  item('tech.boiler', 'Бойлер', 'Техника', 'box', [450, 470, 800], 0, { param: { family: 'gadget', config: 'boiler' }, elevation: 1300, passage: false, sub: 'Техника', synonyms: ['бойлер','водонагреватель','накопительный'] }),
  item('tech.waterHeater', 'Проточный водонагреватель', 'Техника', 'box', [220, 100, 360], 0, { param: { family: 'gadget', config: 'waterHeater' }, elevation: 1200, passage: false, sub: 'Техника', synonyms: ['проточный','водонагреватель','колонка'] }),
  item('tech.radiator', 'Радиатор (батарея)', 'Техника', 'box', [800, 100, 500], 0, { param: { family: 'gadget', config: 'radiator' }, elevation: 150, passage: false, sub: 'Техника', synonyms: ['радиатор','батарея','отопление'] }),
  item('tech.vacuum', 'Пылесос', 'Техника', 'box', [300, 450, 300], 0, { param: { family: 'gadget', config: 'vacuum' }, sub: 'Техника', synonyms: ['пылесос'] }),
  item('tech.robot', 'Робот-пылесос', 'Техника', 'box', [350, 500, 450], 0, { param: { family: 'gadget', config: 'robot' }, sub: 'Техника', synonyms: ['робот','робот-пылесос','база'] }),
  item('tech.stickVac', 'Вертикальный пылесос', 'Техника', 'box', [300, 300, 1200], 0, { param: { family: 'gadget', config: 'stickVac' }, sub: 'Техника', synonyms: ['вертикальный','беспроводной','док-станция'] }),
  item('tech.ironing', 'Гладильная доска', 'Техника', 'box', [1300, 400, 900], 0, { param: { family: 'gadget', config: 'ironing' }, sub: 'Техника', synonyms: ['гладильная','утюг'] }),
  item('tech.laundryColumn', 'Колонна стиральная + сушильная', 'Техника', 'box', [600, 650, 1750], 0, { param: { family: 'gadget', config: 'laundryColumn' }, sub: 'Техника', synonyms: ['колонна','стиральная','сушильная'] }),
  item('tech.kettle', 'Чайник', 'Техника', 'box', [220, 170, 250], 0, { param: { family: 'gadget', config: 'kettle' }, passage: false, sub: 'Техника', synonyms: ['чайник'] }),
  item('tech.multicooker', 'Мультиварка', 'Техника', 'box', [300, 300, 250], 0, { param: { family: 'gadget', config: 'multicooker' }, passage: false, sub: 'Техника', synonyms: ['мультиварка','пароварка'] }),
  item('tech.toaster', 'Тостер', 'Техника', 'box', [300, 180, 200], 0, { param: { family: 'gadget', config: 'toaster' }, passage: false, sub: 'Техника', synonyms: ['тостер'] }),
  item('tech.blender', 'Блендер', 'Техника', 'box', [180, 180, 420], 0, { param: { family: 'gadget', config: 'blender' }, passage: false, sub: 'Техника', synonyms: ['блендер'] }),
  item('tech.mixer', 'Кухонная машина', 'Техника', 'box', [380, 250, 350], 0, { param: { family: 'gadget', config: 'mixer' }, passage: false, sub: 'Техника', synonyms: ['миксер','кухонная машина','комбайн'] }),
  // ── Ванная и сантехника
  item('bath', 'Прямая ванна', 'Ванная и сантехника', 'bath', [1700, 750, 600], 0, { param: { family: 'bath', config: 'straight' }, sub: 'Ванны и душ', synonyms: ['ванна', 'акриловая', 'чугунная'] }),
  item('bathCorner', 'Угловая ванна', 'Ванная и сантехника', 'bath', [1500, 1500, 600], 0, { param: { family: 'bath', config: 'corner' }, sub: 'Ванны и душ', synonyms: ['угловая', 'асимметричная'] }),
  item('bath.free', 'Отдельностоящая ванна', 'Ванная и сантехника', 'bath', [1700, 800, 620], 0, {
    param: { family: 'bath', config: 'freestanding' },
    sub: 'Ванны и душ',
    synonyms: ['отдельностоящая', 'на ножках', 'овальная'],
  }),
  item('shower', 'Душевой поддон', 'Ванная и сантехника', 'shower', [900, 900, 150], 0, { param: { family: 'shower', config: 'tray' }, sub: 'Ванны и душ', synonyms: ['поддон', 'душ'] }),
  item('shower.cabin', 'Душевая кабина', 'Ванная и сантехника', 'shower', [900, 900, 2150], 0, { param: { family: 'shower', config: 'cabin' }, sub: 'Ванны и душ', synonyms: ['кабина', 'бокс'] }),
  item('shower.walkIn', 'Walk-in душевая', 'Ванная и сантехника', 'shower', [1200, 900, 2000], 0, {
    param: { family: 'shower', config: 'walkIn' },
    sub: 'Ванны и душ',
    synonyms: ['walk-in', 'без поддона', 'трап', 'стеклянная стенка'],
  }),
  item('shower.enclosure', 'Душевое ограждение с дверью', 'Ванная и сантехника', 'shower', [1200, 900, 2150], 0, {
    param: { family: 'shower', config: 'enclosure' },
    sub: 'Ванны и душ',
    synonyms: ['ограждение', 'душевая дверь'],
  }),
  item('showerSystem', 'Душевая система', 'Ванная и сантехника', 'box', [300, 450, 1200], 0, {
    param: { family: 'showerSystem', config: 'column' },
    ...hang(900),
    sub: 'Ванны и душ',
    synonyms: ['стойка', 'тропический душ', 'смеситель', 'лейка', 'гигиенический', 'потолочный'],
  }),
  item('glassPanel', 'Стеклянная перегородка', 'Ванная и сантехника', 'box', [900, 40, 2000], 0, {
    param: { family: 'glassPanel', config: 'partition' },
    passage: false,
    sub: 'Ванны и душ',
    synonyms: ['стекло', 'перегородка', 'шторка'],
  }),
  // Шторки и ограждения (13.12.2026): не препятствие; распашная стеклянная дверь — зона открывания с ⚠
  item('screen.bath', 'Шторка на ванну', 'Ванная и сантехника', 'box', [800, 40, 1400], 0, {
    param: { family: 'screen', config: 'bathFixed' },
    elevation: 600,
    passage: false,
    sub: 'Шторки и ограждения',
    synonyms: ['шторка', 'стекло на ванну', 'ограждение ванны', 'распашная', 'складная', 'раздвижная'],
  }),
  item('screen.shower', 'Ограждение душа', 'Ванная и сантехника', 'box', [1000, 40, 2000], 0, {
    param: { family: 'screen', config: 'niche' },
    passage: false,
    sub: 'Шторки и ограждения',
    synonyms: ['ограждение', 'душ без поддона', 'walk-in', 'стеклянная дверь', 'угловое', 'п-образное', 'трап'],
  }),
  item('screen.curtain', 'Штора для ванной на штанге', 'Ванная и сантехника', 'box', [1700, 60, 2000], 0, {
    param: { family: 'screen', config: 'curtain' },
    passage: false,
    sub: 'Шторки и ограждения',
    synonyms: ['штора', 'тканевая', 'карниз', 'штанга', 'овальная', 'г-образная'],
  }),
  item('toilet', 'Напольный унитаз', 'Ванная и сантехника', 'toilet', [380, 650, 780], 0, { param: { family: 'toilet', config: 'floor' }, sub: 'Сантехника', synonyms: ['унитаз', 'компакт'] }),
  item('toilet.wall', 'Подвесной унитаз', 'Ванная и сантехника', 'toilet', [360, 540, 400], 0, {
    param: { family: 'toilet', config: 'wall' },
    sub: 'Сантехника',
    synonyms: ['подвесной', 'инсталляция'],
  }),
  item('toilet.urinal', 'Писсуар', 'Ванная и сантехника', 'toilet', [360, 320, 650], 0, { param: { family: 'toilet', config: 'urinal' }, elevation: 500, passage: false, sub: 'Сантехника', synonyms: ['писсуар'] }),
  item('bidet', 'Биде', 'Ванная и сантехника', 'bidet', [380, 560, 400], 0, { param: { family: 'toilet', config: 'bidet' }, sub: 'Сантехника', synonyms: ['биде'] }),
  item('installation', 'Инсталляция для унитаза', 'Ванная и сантехника', 'installation', [500, 200, 1120], 0, { passage: false, sub: 'Сантехника' }),
  item('basin.overlay', 'Накладная раковина', 'Ванная и сантехника', 'washbasin', [500, 400, 150], 0, {
    param: { family: 'basin', config: 'overlay' },
    ...hang(850),
    sub: 'Раковины и тумбы',
    synonyms: ['раковина', 'чаша', 'на столешницу'],
  }),
  item('basin.inset', 'Встраиваемая раковина', 'Ванная и сантехника', 'washbasin', [550, 420, 40], 0, {
    param: { family: 'basin', config: 'inset' },
    ...hang(860),
    sub: 'Раковины и тумбы',
    synonyms: ['врезная', 'встраиваемая'],
  }),
  item('washbasin', 'Раковина на пьедестале', 'Ванная и сантехника', 'washbasin', [600, 470, 850], 0, {
    param: { family: 'basin', config: 'pedestal' },
    sub: 'Раковины и тумбы',
    synonyms: ['умывальник', 'пьедестал', 'тюльпан'],
  }),
  item('vanity', 'Тумба под раковину', 'Ванная и сантехника', 'washbasin', [800, 460, 850], 500, { sub: 'Раковины и тумбы', synonyms: ['тумба', 'мойдодыр', 'умывальник'] }),
  item('bath.tall', 'Шкаф-пенал', 'Ванная и сантехника', 'wardrobe', [400, 350, 1800], 400, { sub: 'Хранение', synonyms: ['пенал', 'узкий шкаф'] }),
  item('bath.mirrorCabinet', 'Зеркальный шкаф', 'Ванная и сантехника', 'kitchenUpper', [600, 150, 700], 0, { ...hang(1150), sub: 'Хранение', synonyms: ['зеркальный шкафчик', 'над раковиной'] }),
  item('bath.overWasher', 'Шкаф над стиральной машиной', 'Ванная и сантехника', 'kitchenUpper', [600, 300, 700], 0, { ...hang(1300), sub: 'Хранение', synonyms: ['над стиральной', 'навесной'] }),
  item('shelf.bath', 'Полка для ванной', 'Ванная и сантехника', 'box', [600, 150, 290], 0, {
    param: { family: 'shelf', config: 'bath' },
    ...hang(1200),
    sub: 'Хранение',
    synonyms: ['полка', 'стеклянная'],
  }),
  item('shelf.niche', 'Ниша с полками', 'Ванная и сантехника', 'box', [600, 20, 900], 0, { param: { family: 'shelf', config: 'niche' }, ...hang(900), sub: 'Хранение', synonyms: ['ниша', 'в стене'] }),
  item('faucet.basin', 'Смеситель для раковины', 'Ванная и сантехника', 'box', [50, 170, 180], 0, {
    param: { family: 'faucet', config: 'basinDeck' },
    ...hang(850),
    sub: 'Сантехника',
    synonyms: ['смеситель', 'кран'],
  }),
  item('faucet.bath', 'Смеситель для ванны', 'Ванная и сантехника', 'box', [320, 180, 120], 0, {
    param: { family: 'faucet', config: 'bathWall' },
    ...hang(750),
    sub: 'Сантехника',
    synonyms: ['смеситель', 'душ', 'кран', 'лейка'],
  }),
  item('towelRail', 'Полотенцесушитель', 'Ванная и сантехника', 'towelRail', [500, 100, 800], 0, {
    param: { family: 'towelRail', config: 'ladder' },
    ...hang(900),
    sub: 'Сантехника',
    synonyms: ['сушитель', 'водяной', 'электрический'],
  }),
  // старые карточки-размеры
  item('bath150', 'Ванна 150', 'Ванная и сантехника', 'bath', [1500, 700, 600], 0, { param: { family: 'bath', config: 'straight' }, hidden: true }),
  item('shower80', 'Душевой поддон 80', 'Ванная и сантехника', 'shower', [800, 800, 150], 0, { param: { family: 'shower', config: 'tray' }, hidden: true }),
  item('shower120', 'Душевой поддон 120×90', 'Ванная и сантехника', 'shower', [1200, 900, 150], 0, { param: { family: 'shower', config: 'tray' }, hidden: true }),
  // ── Балкон и лоджия
  item('balcony.table', 'Складной балконный стол', 'Балкон и лоджия', 'table', [700, 400, 750], 0, {
    param: { family: 'table', config: 'balcony' },
    passage: false,
    synonyms: ['откидной', 'полукруглый', 'балкон'],
  }),
  item('balcony.cabinet', 'Балконный шкаф', 'Балкон и лоджия', 'wardrobe', [800, 400, 1800], 400, { synonyms: ['шкаф', 'хранение', 'балкон', 'лоджия'] }),
  item('balcony.dryer', 'Сушилка для белья', 'Балкон и лоджия', 'box', [1800, 600, 950], 0, { param: { family: 'dryerRack', config: 'floor' }, synonyms: ['сушилка', 'бельё', 'лиана'] }),
  // ── Декор
  item('rug', 'Ковёр', 'Декор', 'box', [2000, 1400, 10], 0, { param: { family: 'rug', config: 'rect' }, passage: false, synonyms: ['ковёр', 'палас', 'дорожка'] }),
  item('curtain', 'Шторы', 'Декор', 'box', [1800, 150, 2600], 0, { param: { family: 'curtain', config: 'straight' }, passage: false, synonyms: ['шторы', 'занавески', 'тюль', 'римские', 'рулонные'] }),
  item('picture', 'Картина', 'Декор', 'box', [500, 30, 700], 0, { param: { family: 'picture', config: 'portrait' }, ...hang(1300), synonyms: ['картина', 'постер', 'фото', 'рамка'] }),
  item('clock', 'Настенные часы', 'Декор', 'box', [350, 50, 350], 0, { param: { family: 'clock', config: 'round' }, ...hang(1700), synonyms: ['часы'] }),
  item('plant', 'Растение в горшке', 'Декор', 'box', [600, 600, 1400], 0, {
    param: { family: 'plant', config: 'floor' },
    passage: false,
    synonyms: ['цветок', 'растение', 'горшок', 'кашпо', 'пальма'],
  }),
];

/** Стандартные ширины кухонных модулей. */
export const KITCHEN_WIDTHS = [200, 300, 400, 450, 500, 600, 700, 800];

export type KitchenModuleKind = 'cabinet' | 'sink' | 'hob' | 'dishwasher' | 'oven';

export const KITCHEN_MODULE_NAMES: Record<KitchenModuleKind, string> = {
  cabinet: 'Шкаф',
  sink: 'Мойка',
  hob: 'Варочная',
  dishwasher: 'Посудомойка',
  oven: 'Духовка',
};

/** Кухонный модуль заданной ширины. */
export function kitchenModule(tier: KitchenTier, width: number, kind: KitchenModuleKind = 'cabinet'): CatalogItem {
  if (tier === 'upper') {
    return {
      type: 'kitchenUpper',
      name: `Верхний модуль ${width}`,
      category: 'Кухня',
      symbol: 'kitchenUpper',
      width,
      depth: 350,
      height: 720,
      elevation: 1400,
      clearance: 0,
      passage: false,
      tier,
    };
  }
  const symbol: SymbolKind = kind === 'sink' ? 'kitchenSink' : kind === 'hob' ? 'kitchenHob' : kind === 'dishwasher' ? 'dishwasher' : 'kitchenCabinet';
  return {
    type: `kitchen-${kind}`,
    name: `${KITCHEN_MODULE_NAMES[kind]} ${width}`,
    category: 'Кухня',
    symbol,
    width,
    depth: 600,
    height: 850,
    elevation: 0,
    clearance: kind === 'dishwasher' || kind === 'oven' ? 600 : 500,
    passage: true,
    tier,
  };
}

const BY_TYPE = new Map(CATALOG.map((c) => [c.type, c]));

/** Описание из каталога по типу (для кухонных модулей — собирается). */
export function catalogEntry(type: string): CatalogItem | null {
  const hit = BY_TYPE.get(type);
  if (hit) return hit;
  if (type === 'kitchenUpper') return kitchenModule('upper', 600);
  const m = /^kitchen-(\w+)$/.exec(type);
  if (m) return kitchenModule('lower', 600, m[1] as KitchenModuleKind);
  return null;
}

export const CATEGORIES = [...new Set(CATALOG.map((c) => c.category))];

/** Стиральная и сушильная машины — общая бытовая техника; остальная техника из каталога — кухонная. */
const HOME_APPLIANCES = ['washer', 'dryer'];

/** Предмет раздела «Мебель → Кухня»: модули (нижние, верхние, высокие) и кухонная техника. */
export function isKitchenEntry(c: Pick<CatalogItem, 'type' | 'category'>): boolean {
  return c.category.startsWith('Кухня') || (c.category === 'Бытовая техника' && !HOME_APPLIANCES.includes(c.type));
}

// «Шкафы и хранение»: та же запись получает подраздел и показывается ещё и там (alsoIn) — без копий в CATALOG; в помещении остаётся
for (const c of CATALOG) {
  const g = STORAGE_OF[c.type];
  if (!g || isKitchenEntry(c)) continue;
  c.storage = g;
  if (c.category !== STORAGE_CATEGORY && !c.alsoIn?.includes(STORAGE_CATEGORY)) c.alsoIn = [...(c.alsoIn ?? []), STORAGE_CATEGORY];
}

/** Раздел «Шкафы и хранение» по подразделам ТЗ (п. 24): видимые некухонные записи с `storage`, пустые подразделы пропускаются. */
export function storageGroups(): { group: (typeof STORAGE_GROUPS)[number]; items: CatalogItem[] }[] {
  const items = CATALOG.filter((c) => !c.hidden && c.storage && !isKitchenEntry(c));
  return STORAGE_GROUPS.map((group) => ({ group, items: items.filter((c) => c.storage === group.id) })).filter((x) => x.items.length > 0);
}

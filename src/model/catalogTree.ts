// Дерево каталога мебели (ТЗ v2 §4–6): два представления — «По помещениям» и «По типу».
// Это слой ПОВЕРХ единой базы `CATALOG` (model/catalog.ts): узел-семейство ссылается на запись по `type`, одна запись может
// стоять в нескольких ветках (несколько путей, без копий). Пресеты — из той же базы: готовые конфигурации шкафов
// (`presetsFor`, cabinetPresets.ts) и конфигурации параметрических семейств (`param` → geometry/families) — UI берёт их по `type`.
// Классификация — явными списками по `type`, не по ключевым словам. id узлов — стабильные (раскрытие помнится по id).
// Модель без React — дерево можно проверить тестом (catalogTree.test.ts).
import { CATALOG, STORAGE_GROUPS, catalogEntry, type CatalogItem, type StorageGroup } from './catalog';

export type CatalogNodeKind = 'view' | 'category' | 'subcategory' | 'family' | 'tool';
/** Инструменты в дереве (§6: инструменты отдельно от объектов). */
export type CatalogTool = 'kitchen.build' | 'kitchen.countertop' | 'my';

export interface CatalogNode {
  id: string;
  label: string;
  kind: CatalogNodeKind;
  children?: CatalogNode[];
  /** Семейство: запись каталога. */
  type?: string;
  tool?: CatalogTool;
  hint?: string;
}

export type CatalogView = 'rooms' | 'types';

const fam = (prefix: string, type: string): CatalogNode => ({ id: `${prefix}/${type}`, label: catalogEntry(type)?.name ?? type, kind: 'family', type });
const sub = (prefix: string, id: string, label: string, types: string[]): CatalogNode => {
  const p = `${prefix}/${id}`;
  return { id: p, label, kind: 'subcategory', children: types.map((t) => fam(p, t)) };
};
const cat = (prefix: string, id: string, label: string, children: (p: string) => CatalogNode[], hint?: string): CatalogNode => {
  const p = `${prefix}/${id}`;
  return { id: p, label, kind: 'category', children: children(p), hint };
};
/** Категория без подкатегорий — сразу семейства. */
const flat = (prefix: string, id: string, label: string, types: string[], hint?: string): CatalogNode => cat(prefix, id, label, (p) => types.map((t) => fam(p, t)), hint);
const tool = (prefix: string, t: CatalogTool, label: string, hint: string): CatalogNode => ({ id: `${prefix}/${t}`, label, kind: 'tool', tool: t, hint });

// ── общие наборы (одна запись — несколько путей) ──
const BASE = {
  storage: ['kitchen-cabinet', 'kitchen-bottle', 'kitchen-open'],
  equipment: ['kitchen-hob', 'kitchen-sink', 'kitchen-appliance', 'base.dishwasher', 'base.appliance'],
  corner: ['kitchen-corner', 'base.corner.diagonal', 'kitchen-corner-blind', 'base.corner.sink', 'base.corner.blind.sink', 'base.corner.diagonal.sink'],
  end: ['kitchen-end-trapezoid', 'kitchen-end-radius', 'base.end.open'],
};
const WALL = {
  storage: ['kitchenUpper', 'kitchenShelf', 'wall.mezzanine'],
  equipment: ['wall.hood.housing'],
  corner: ['kitchenUpperCorner', 'kitchen-upper-diagonal', 'wall.corner.blind'],
  end: ['wall.end.chamfer', 'kitchen-upper-radius', 'wall.end.open'],
};
const TALL = {
  storage: ['kitchenTall'],
  equipment: ['kitchenTallOven', 'fridgeBuiltIn', 'tall.fridge.freestanding'],
  corner: ['tall.corner.l', 'kitchen-tall-corner', 'tall.corner.blind'],
  end: ['tall.end.chamfer', 'tall.end.radius', 'tall.end.open'],
};
/** Комбинированные модули — пресеты универсального редактора (§6): ПММ + хранение, духовка/СВЧ + хранение, мойка + хранение, несколько приборов, свой. */
const COMBO = ['base.dishwasher', 'kitchen-appliance', 'kitchenTallOven', 'kitchen-sink', 'base.appliance'];
const MOUNT = ['kitchen-filler', 'kitchen-filler-upper', 'filler.panel', 'filler.plinth', 'tall.fridge.freestanding'];
const TECH = {
  cooking: ['hobInduction', 'hobElectric', 'stove', 'oven', 'microwaveBuiltIn', 'microwave'],
  cooling: ['fridge', 'fridgeWide', 'fridgeUnitBuiltIn', 'appliance.freezer', 'appliance.wine'],
  washing: ['dishwasherBuiltIn', 'dishwasher', 'dishwasher45'],
  vent: ['hoodApp'],
  extra: ['appliance.coffee'],
  laundry: ['washer', 'dryer', 'tech.laundryColumn'],
  // 13.12.2026: техника вне кухни
  media: ['tech.tv', 'tech.soundbar', 'tech.speaker', 'tech.console', 'tech.projector', 'tech.projScreen', 'tech.pc', 'tech.monitor', 'tech.laptop', 'tech.printer', 'tech.router'],
  power: ['tech.inverter', 'tech.battery', 'tech.powerStation', 'tech.ups'],
  climate: ['tech.ac', 'tech.heater', 'tech.radiator', 'tech.humidifier', 'tech.purifier', 'tech.dehumidifier', 'tech.fan', 'tech.boiler', 'tech.waterHeater'],
  cleaning: ['tech.vacuum', 'tech.robot', 'tech.stickVac', 'tech.ironing'],
  small: ['tech.kettle', 'appliance.coffee', 'microwave', 'tech.multicooker', 'tech.toaster', 'tech.blender', 'tech.mixer'],
};
const SINKS = ['plumbing.sink', 'plumbing.faucet', 'kitchen-sink', 'base.corner.sink', 'base.corner.blind.sink', 'base.corner.diagonal.sink'];
const ISLANDS = ['base.island', 'base.peninsula', 'table.stepDown'];
const DINING = ['table', 'table.stepDown', 'tableRound', 'table.oval', 'table.square', 'table.extendable', 'table.bar', 'chair', 'chair.stool', 'chair.bar', 'chair.halfBar'];
const SOFAS = ['sofa', 'cornerSofa', 'sofa.radius', 'sofa.bed'];
const BEDS = ['bed160', 'bed.soft', 'bed.lift', 'bed.drawers', 'bed.trundle', 'bed.house'];
const KIDS_BEDS = ['kidsBed', 'bunk', 'bunk.loft', 'kids.sofaBed', 'bed.trundle', 'bed.house'];
const MIRRORS = ['mirror', 'mirror.round', 'mirror.oval', 'mirror.arched', 'mirror.floor', 'mirror.lit', 'mirror.overSink'];
const BATHS = ['bath', 'bathCorner', 'bath.free'];
const SHOWERS = ['shower', 'shower.cabin', 'shower.walkIn', 'shower.enclosure'];
/** Шторки и ограждения — отдельный раздел (ставятся и на ванну, и на душ без поддона; 13.12.2026). */
const SCREENS = ['screen.bath', 'screen.shower', 'screen.curtain', 'glassPanel'];
const BASINS = ['basin.overlay', 'basin.inset', 'washbasin'];
/** Смесители — с душевыми стойками, гигиеническим душем и лейками (там их ищут). */
const FAUCETS = ['faucet.basin', 'faucet.bath', 'showerSystem'];
const DESKS = ['desk', 'table.corner', 'table.adjustable', 'table.sill', 'table.wallFold'];

/** Кухонные модули: одинаково в «Кухне» (по помещениям) и в «Кухонных модулях» (по типу). */
const kitchenModules = (p: string): CatalogNode[] => [
  cat(p, 'base', 'Нижние шкафы', (q) => [sub(q, 'storage', 'Хранение', BASE.storage), sub(q, 'equipment', 'Под оборудование', BASE.equipment), sub(q, 'corner', 'Угловые', BASE.corner), sub(q, 'end', 'Торцевые', BASE.end)]),
  cat(p, 'wall', 'Верхние шкафы', (q) => [sub(q, 'storage', 'Хранение', WALL.storage), sub(q, 'equipment', 'Под вытяжку и СВЧ', WALL.equipment), sub(q, 'corner', 'Угловые', WALL.corner), sub(q, 'end', 'Торцевые', WALL.end)]),
  cat(p, 'tall', 'Высокие шкафы и пеналы', (q) => [sub(q, 'storage', 'Хранение', TALL.storage), sub(q, 'equipment', 'Под технику', TALL.equipment), sub(q, 'corner', 'Угловые', TALL.corner), sub(q, 'end', 'Торцевые', TALL.end)]),
  flat(p, 'combo', 'Комбинированные модули', COMBO, 'ПММ + хранение, духовка или СВЧ + хранение, мойка + хранение, несколько приборов, свой модуль'),
  flat(p, 'mount', 'Монтажные элементы', MOUNT, 'Доборы, боковые и декоративные панели, цоколи, обрамления'),
];

const techNodes = (p: string, laundry: boolean): CatalogNode[] => [
  sub(p, 'cooking', 'Приготовление', TECH.cooking),
  sub(p, 'cooling', 'Охлаждение', TECH.cooling),
  sub(p, 'washing', 'Мойка посуды', TECH.washing),
  sub(p, 'vent', 'Вентиляция', TECH.vent),
  sub(p, 'extra', 'Дополнительная', TECH.extra),
  sub(p, 'small', 'Мелкая техника на столешнице', TECH.small),
  ...(laundry
    ? [
        sub(p, 'laundry', 'Стирка и сушка', TECH.laundry),
        sub(p, 'media', 'ТВ и компьютер', TECH.media),
        sub(p, 'power', 'Электропитание (блэкаут)', TECH.power),
        sub(p, 'climate', 'Климат и отопление', TECH.climate),
        sub(p, 'cleaning', 'Уборка', TECH.cleaning),
      ]
    : []),
];

function byRooms(): CatalogNode {
  const p = 'rooms';
  return {
    id: p,
    label: 'По помещениям',
    kind: 'view',
    children: [
      cat(p, 'kitchen', 'Кухня', (q) => [
        tool(q, 'kitchen.build', 'Собрать кухню', 'Мастер с вопросами: прямая, Г- или П-образная кухня по выбранным стенам; вдоль стены и от угла'),
        ...kitchenModules(q),
        cat(q, 'tech', 'Техника', (r) => techNodes(r, false)),
        flat(q, 'sinks', 'Мойки и смесители', SINKS),
        tool(q, 'kitchen.countertop', 'Столешницы', 'По нижним модулям или своим контуром — только для кухни'),
        flat(q, 'islands', 'Острова и полуострова', ISLANDS),
        flat(q, 'dining', 'Обеденная зона', DINING),
      ]),
      cat(p, 'living', 'Гостиная', (q) => [
        sub(q, 'sofas', 'Диваны', SOFAS),
        sub(q, 'armchairs', 'Кресла', ['armchair']),
        sub(q, 'poufs', 'Пуфы', ['pouf']),
        sub(q, 'tables', 'Журнальные и приставные столики', ['coffeeTable', 'table.side']),
        sub(q, 'tv', 'ТВ-тумбы и телевизор', ['tvStand', 'tvStand.wall', 'tech.tv', 'tech.soundbar']),
        sub(q, 'cabinets', 'Шкафы и витрины', ['wardrobe', 'wardrobe.showcase', 'bookcase']),
        sub(q, 'shelving', 'Стеллажи', ['shelving']),
        sub(q, 'shelves', 'Полки', ['shelf.wall']),
        sub(q, 'textile', 'Ковры и шторы', ['rug', 'curtain']),
      ]),
      cat(p, 'bedroom', 'Спальня', (q) => [
        sub(q, 'beds', 'Кровати', BEDS),
        sub(q, 'nightstands', 'Прикроватные тумбы и столики', ['nightstand', 'nightstand.small', 'nightstand.wall', 'table.bedside']),
        sub(q, 'tv', 'ТВ-тумбы и телевизор', ['tvStand', 'tvStand.wall', 'tech.tv']),
        sub(q, 'chests', 'Комоды', ['chest']),
        sub(q, 'wardrobes', 'Шкафы и гардеробные', ['wardrobe', 'wardrobeSliding', 'wardrobe.corner', 'wardrobe.builtIn', 'wardrobe.slope', 'wardrobe.walkIn', 'walkIn.L', 'walkIn.Lrod', 'walkIn.U', 'walkIn.parallel']),
        sub(q, 'dressers', 'Туалетные столики', ['dresser']),
        sub(q, 'mirrors', 'Зеркала', MIRRORS.filter((t) => t !== 'mirror.overSink')),
      ]),
      cat(p, 'kids', 'Детская', (q) => [
        sub(q, 'beds', 'Кровати', [...KIDS_BEDS, 'kids.cot']),
        sub(q, 'desks', 'Письменные столы', ['kidsDesk', 'kids.twinDesk']),
        sub(q, 'chairs', 'Стулья', ['kids.chair']),
        sub(q, 'wardrobes', 'Шкафы', ['kids.wardrobe']),
        sub(q, 'chests', 'Комоды', ['kids.changing', 'chest']),
        sub(q, 'toys', 'Хранение игрушек', ['kids.toyBox', 'kids.toyShelf']),
        sub(q, 'shelving', 'Стеллажи', ['shelving']),
        sub(q, 'sport', 'Спортивные и игровые элементы', ['kids.sport']),
      ]),
      cat(p, 'hall', 'Прихожая', (q) => [
        sub(q, 'wardrobes', 'Шкафы', ['hallWardrobe', 'wardrobeSliding', 'wardrobe.corner', 'hall.set']),
        sub(q, 'shoes', 'Обувницы', ['shoeCabinet', 'hall.cornerShoe']),
        sub(q, 'hangers', 'Вешалки', ['hanger', 'hall.keyBox']),
        sub(q, 'benches', 'Банкетки', ['bench']),
        sub(q, 'consoles', 'Консоли', ['hall.console']),
        sub(q, 'mirrors', 'Зеркала', ['mirror', 'mirror.floor']),
      ]),
      cat(p, 'bath', 'Ванная', (q) => [
        sub(q, 'baths', 'Ванны', BATHS),
        sub(q, 'showers', 'Душевые', SHOWERS),
        sub(q, 'screens', 'Шторки и ограждения', SCREENS),
        sub(q, 'toilets', 'Унитазы', ['toilet', 'toilet.wall', 'toilet.urinal']),
        sub(q, 'bidets', 'Биде', ['bidet']),
        sub(q, 'basins', 'Раковины', BASINS),
        sub(q, 'furniture', 'Мебель', ['vanity', 'bath.tall', 'bath.mirrorCabinet', 'bath.overWasher', 'shelf.bath', 'shelf.niche', 'mirror.overSink']),
        sub(q, 'faucets', 'Смесители', FAUCETS),
        sub(q, 'laundry', 'Стиральные и сушильные машины', TECH.laundry),
        sub(q, 'mount', 'Монтажные элементы', ['installation', 'towelRail']),
      ]),
      cat(p, 'office', 'Кабинет', (q) => [
        sub(q, 'desks', 'Рабочие столы', DESKS),
        sub(q, 'chairs', 'Офисные кресла', ['officeChair']),
        sub(q, 'pedestals', 'Тумбы', ['office.pedestal']),
        sub(q, 'bookcases', 'Книжные шкафы и стеллажи', ['bookcase', 'shelving']),
      ]),
      cat(p, 'balcony', 'Балкон', (q) => [
        sub(q, 'tables', 'Столы', ['balcony.table']),
        sub(q, 'chairs', 'Стулья', ['chair', 'chair.stool']),
        sub(q, 'armchairs', 'Кресла', ['armchair']),
        sub(q, 'cabinets', 'Шкафы', ['balcony.cabinet']),
        sub(q, 'shelving', 'Стеллажи', ['shelving']),
        sub(q, 'dryers', 'Сушилки', ['balcony.dryer']),
      ]),
      // техника по всей квартире (13.12.2026): то, что есть почти в любом доме
      cat(p, 'appliances', 'Техника для дома', (q) => [
        sub(q, 'media', 'ТВ и компьютер', TECH.media),
        sub(q, 'power', 'Электропитание (блэкаут)', TECH.power),
        sub(q, 'climate', 'Климат и отопление', TECH.climate),
        sub(q, 'cleaning', 'Уборка', TECH.cleaning),
        sub(q, 'laundry', 'Стирка и сушка', TECH.laundry),
      ]),
      tool(p, 'my', 'Мои модули', 'Свои шаблоны и группы мебели'),
    ],
  };
}

/** Подразделы «Шкафы и хранение» — по метаданным записи (`CatalogItem.storage`), не по названию. */
function storageNodes(p: string): CatalogNode[] {
  const by = new Map<StorageGroup, string[]>();
  for (const c of CATALOG) if (!c.hidden && c.storage) by.set(c.storage, [...(by.get(c.storage) ?? []), c.type]);
  return STORAGE_GROUPS.filter((g) => by.has(g.id)).map((g) => sub(p, g.id, g.special ? `Специализированные: ${g.title.toLowerCase()}` : g.title, by.get(g.id)!));
}

function byTypes(): CatalogNode {
  const p = 'types';
  return {
    id: p,
    label: 'По типу',
    kind: 'view',
    children: [
      cat(p, 'kitchen', 'Кухонные модули', (q) => [tool(q, 'kitchen.build', 'Собрать кухню', 'Мастер: вдоль стены, от угла, Г- и П-образная'), ...kitchenModules(q), flat(q, 'islands', 'Острова и полуострова', ISLANDS), tool(q, 'kitchen.countertop', 'Столешницы', 'По нижним модулям или своим контуром')]),
      cat(p, 'storage', 'Шкафы и хранение', storageNodes),
      cat(p, 'soft', 'Мягкая мебель', (q) => [sub(q, 'sofas', 'Диваны', SOFAS), sub(q, 'armchairs', 'Кресла', ['armchair']), sub(q, 'poufs', 'Пуфы и банкетки', ['pouf', 'bench'])]),
      cat(p, 'beds', 'Кровати', (q) => [sub(q, 'adult', 'Взрослые', BEDS), sub(q, 'kids', 'Детские', ['kidsBed', 'bunk', 'bunk.loft', 'kids.sofaBed']), sub(q, 'baby', 'Для малышей', ['kids.cot'])]),
      cat(p, 'tables', 'Столы', (q) => [
        sub(q, 'dining', 'Обеденные', ['table', 'tableRound', 'table.oval', 'table.square', 'table.extendable']),
        sub(q, 'bar', 'Барные', ['table.bar']),
        sub(q, 'work', 'Письменные и рабочие', [...DESKS, 'kidsDesk', 'kids.twinDesk']),
        sub(q, 'coffee', 'Журнальные, приставные и прикроватные', ['coffeeTable', 'table.side', 'table.bedside']),
        sub(q, 'console', 'Консоли и туалетные', ['hall.console', 'dresser']),
        sub(q, 'folding', 'Складные', ['balcony.table']),
      ]),
      flat(p, 'chairs', 'Стулья и табуреты', ['chair', 'chair.stool', 'chair.bar', 'chair.halfBar', 'kids.chair']),
      flat(p, 'office', 'Офисные кресла', ['officeChair']),
      cat(p, 'appliances', 'Техника', (q) => techNodes(q, true)),
      cat(p, 'plumbing', 'Сантехника', (q) => [
        sub(q, 'baths', 'Ванны', BATHS),
        sub(q, 'showers', 'Душевые', SHOWERS),
        sub(q, 'screens', 'Шторки и ограждения', SCREENS),
        sub(q, 'toilets', 'Унитазы и биде', ['toilet', 'toilet.wall', 'bidet', 'toilet.urinal']),
        sub(q, 'basins', 'Раковины', BASINS),
        sub(q, 'sinks', 'Кухонные мойки', ['plumbing.sink']),
        sub(q, 'faucets', 'Смесители', ['plumbing.faucet', ...FAUCETS]),
        sub(q, 'mount', 'Монтажные элементы', ['installation', 'towelRail']),
      ]),
      flat(p, 'mirrors', 'Зеркала', MIRRORS),
      flat(p, 'sport', 'Спортивные и игровые элементы', ['kids.sport', 'kids.toyBox', 'kids.toyShelf']),
      flat(p, 'decor', 'Декор и аксессуары', ['rug', 'curtain', 'picture', 'clock', 'plant', 'hanger', 'hall.keyBox', 'shelf.wall', 'balcony.dryer']),
      tool(p, 'my', 'Мои модули', 'Свои шаблоны и группы мебели'),
    ],
  };
}

let trees: Record<CatalogView, CatalogNode> | null = null;
/** Дерево представления (строится один раз). */
export function catalogTree(view: CatalogView): CatalogNode {
  trees ??= { rooms: byRooms(), types: byTypes() };
  return trees[view];
}

/** Все узлы дерева по порядку обхода (для тестов и поиска). */
export function walk(n: CatalogNode, out: CatalogNode[] = []): CatalogNode[] {
  out.push(n);
  for (const c of n.children ?? []) walk(c, out);
  return out;
}

/**
 * Поиск (§4): узлы, у которых в поддереве есть подходящая запись; `match` — по записи каталога.
 * Возвращает отфильтрованную копию дерева и id ветвей, которые нужно раскрыть.
 */
export function filterTree(n: CatalogNode, match: (c: CatalogItem) => boolean): { node: CatalogNode | null; open: string[] } {
  if (n.kind === 'family') {
    const c = n.type ? catalogEntry(n.type) : undefined;
    return { node: c && match(c) ? n : null, open: [] };
  }
  if (n.kind === 'tool') return { node: null, open: [] };
  const open: string[] = [];
  const children: CatalogNode[] = [];
  for (const ch of n.children ?? []) {
    const r = filterTree(ch, match);
    if (r.node) {
      children.push(r.node);
      open.push(...r.open);
    }
  }
  if (!children.length) return { node: null, open: [] };
  return { node: { ...n, children }, open: [n.id, ...open] };
}

/** Путь до узла (крошки): цепочка подписей от представления. */
export function pathTo(root: CatalogNode, id: string): CatalogNode[] {
  const rec = (n: CatalogNode, acc: CatalogNode[]): CatalogNode[] | null => {
    const here = [...acc, n];
    if (n.id === id) return here;
    for (const c of n.children ?? []) {
      const r = rec(c, here);
      if (r) return r;
    }
    return null;
  };
  return rec(root, []) ?? [];
}

/**
 * Старые (скрытые) записи → новая позиция (ТЗ v2 §4: «явная таблица старых и новых ID»). Старые проекты открываются как есть
 * (предмет хранит прежний `type`); в каталоге вместо них — семейство и пресет.
 */
export const LEGACY_TYPES: Record<string, { type: string; preset?: string }> = {
  'kitchen-drawers': { type: 'kitchen-cabinet', preset: 'three_drawers' },
  'kitchen-drawers-2': { type: 'kitchen-cabinet', preset: 'two_drawers' },
  'kitchen-drawers-4': { type: 'kitchen-cabinet', preset: 'four_drawers' },
  'kitchen-drawer-door': { type: 'kitchen-cabinet', preset: 'top_drawer_and_door' },
  hood: { type: 'hoodApp' },
  fridgeBuiltInApp: { type: 'fridgeBuiltIn' },
  sofa240: { type: 'sofa', preset: 'straight' },
  sofaSmall: { type: 'sofa', preset: 'straight' },
  bed180: { type: 'bed160', preset: 'base' },
  bed140: { type: 'bed160', preset: 'base' },
  bed120: { type: 'bed160', preset: 'base' },
  bed90: { type: 'bed160', preset: 'base' },
  chestTall: { type: 'chest', preset: 'c6' },
  chestWide: { type: 'chest', preset: 'c23' },
  crib: { type: 'kids.cot', preset: 'classic' },
  wardrobe3: { type: 'wardrobe' },
  wardrobeDrawers: { type: 'wardrobe' },
  wardrobe2: { type: 'wardrobe' },
  table160: { type: 'table', preset: 'rect' },
  tableRound110: { type: 'tableRound', preset: 'round' },
  deskPc: { type: 'desk', preset: 'desk' },
  bath150: { type: 'bath', preset: 'straight' },
  shower80: { type: 'shower', preset: 'tray' },
  shower120: { type: 'shower', preset: 'tray' },
};

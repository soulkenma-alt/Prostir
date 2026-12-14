// Страницы каталога мебели (12.12.2026, вместо аккордеона): помещение (или тип) открывается целиком в окне каталога,
// сверху — переключатели разделов (до двух рядов), ниже — плитки выбранного; глубже двух рядов — заголовки групп без сворачивания.
// Кухня перегруппирована: «Шкафы» (хранение, угловые, торцевые по ярусам; монтажные) отдельно от «Под технику» и «Техники».
// Виды одной мебели (кресло без подлокотников, сушилка настенная…) — отдельные плитки (`VARIANT_TILES`).
// Без React: страницы и плитки проверяются тестом (pageModel.test.ts).
import { familyOf } from '../../geometry/families';
import { catalogEntry, type CatalogItem } from '../../model/catalog';
import type { CatalogNode } from '../../model/catalogTree';

const leaf = (n: CatalogNode | undefined, label: string, children?: CatalogNode[]): CatalogNode | null => (n ? { ...n, label, ...(children ? { children } : {}) } : null);
const isNode = (x: CatalogNode | null): x is CatalogNode => !!x;

/** Раздел кухни по-новому: «Шкафы · Под технику · Техника · Мойки · Столешницы · Острова · Обеденная зона»; «Собрать кухню» — первым (кнопка). */
export function kitchenPage(k: CatalogNode): CatalogNode {
  const kid = (s: string) => k.children?.find((c) => c.id === `${k.id}/${s}`);
  const tier = (s: string) => kid(s)?.children ?? [];
  const noEquip = (s: string) => tier(s).filter((c) => !c.id.endsWith('/equipment'));
  const equip = (s: string) => tier(s).find((c) => c.id.endsWith('/equipment'));
  const cabinets: CatalogNode = {
    id: `${k.id}/cabinets`,
    label: 'Шкафы',
    kind: 'category',
    children: [leaf(kid('base'), 'Нижние', noEquip('base')), leaf(kid('wall'), 'Верхние', noEquip('wall')), leaf(kid('tall'), 'Высокие', noEquip('tall')), leaf(kid('mount'), 'Монтажные')].filter(
      isNode,
    ),
  };
  const forTech: CatalogNode = {
    id: `${k.id}/forTech`,
    label: 'Под технику',
    kind: 'category',
    hint: 'Шкафы под варочную, мойку, духовку, посудомойку, вытяжку, холодильник',
    children: [leaf(equip('base'), 'Нижние'), leaf(equip('wall'), 'Верхние'), leaf(equip('tall'), 'Высокие'), leaf(kid('combo'), 'Комбинированные')].filter(isNode),
  };
  const rest = [
    leaf(kid('tech'), 'Техника'),
    leaf(kid('sinks'), 'Мойки'),
    leaf(kid('kitchen.countertop'), 'Столешницы'),
    leaf(kid('islands'), 'Острова'),
    leaf(kid('dining'), 'Обеденная зона'),
  ].filter(isNode);
  return { ...k, children: [...[kid('kitchen.build')].filter((x): x is CatalogNode => !!x), cabinets, forTech, ...rest] };
}

export const isKitchenId = (id: string) => id === 'rooms/kitchen' || id === 'types/kitchen';
/** Страница раздела: кухня — перегруппированная, остальное — как в дереве. */
export const pageOf = (n: CatalogNode): CatalogNode => (isKitchenId(n.id) ? kitchenPage(n) : n);

/** Виды мебели отдельными плитками: тип → [конфигурация семейства, подпись плитки]. Шкафы — нет (их «Готовые» остаются списком). */
export const VARIANT_TILES: Record<string, [string, string][]> = {
  armchair: [
    ['classic', 'Кресло с подлокотниками'],
    ['noArms', 'Кресло без подлокотников'],
    ['wing', 'Кресло с «ушами»'],
    ['lounge', 'Кресло низкое'],
    ['recliner', 'Кресло-реклайнер'],
    ['rocking', 'Кресло-качалка'],
    ['bag', 'Кресло-мешок'],
    ['egg', 'Подвесное кресло'],
  ],
  bench: [
    ['soft', 'Банкетка мягкая'],
    ['shoe', 'Банкетка с полкой для обуви'],
    ['drawers', 'Банкетка с ящиками'],
    ['wood', 'Скамья деревянная'],
    ['back', 'Банкетка со спинкой'],
    ['chest', 'Банкетка-сундук'],
    ['bedEnd', 'Банкетка у кровати'],
  ],
  pouf: [
    ['soft', 'Пуф квадратный'],
    ['round', 'Пуф круглый'],
  ],
  coffeeTable: [
    ['coffeeRect', 'Журнальный столик'],
    ['coffeeRound', 'Журнальный столик круглый'],
    ['coffeeOval', 'Журнальный столик овальный'],
    ['coffeeShelf', 'Журнальный столик с полкой'],
    ['coffeeNest', 'Столики-матрёшки'],
  ],
  'table.side': [
    ['round', 'Приставной столик'],
    ['sideC', 'Столик для дивана (С-образный)'],
  ],
  'shelf.wall': [
    ['wall', 'Настенная полка'],
    ['floating', 'Полка скрытого крепления'],
    ['corner', 'Угловая полка'],
    ['tiers', 'Полка в несколько ярусов'],
    ['box', 'Полка-куб'],
  ],
  showerSystem: [
    ['column', 'Душевая стойка с верхним душем'],
    ['hidden', 'Душ скрытого монтажа'],
    ['rainWall', 'Тропический душ на кронштейне'],
    ['rainCeiling', 'Тропический душ из потолка'],
    ['handBar', 'Лейка на штанге'],
    ['hygienic', 'Гигиенический душ'],
  ],
  'balcony.dryer': [
    ['floor', 'Сушилка напольная'],
    ['wall', 'Сушилка настенная'],
    ['ceiling', 'Сушилка потолочная (лиана)'],
  ],
  towelRail: [
    ['ladder', 'Полотенцесушитель-лесенка'],
    ['m', 'Полотенцесушитель М-образный'],
    ['u', 'Полотенцесушитель П-образный'],
    ['electric', 'Полотенцесушитель электрический'],
  ],
  hanger: [
    ['wall', 'Вешалка настенная'],
    ['panel', 'Вешалка-панель'],
    ['floor', 'Вешалка напольная'],
    ['rack', 'Вешалка с полками'],
  ],
  glassPanel: [
    ['partition', 'Стеклянная перегородка'],
    ['bathScreen', 'Шторка на ванну'],
    ['framed', 'Перегородка в раме'],
  ],
  curtain: [
    ['straight', 'Шторы'],
    ['tulle', 'Тюль'],
    ['roman', 'Римские шторы'],
    ['roller', 'Рулонные шторы'],
  ],
  rug: [
    ['rect', 'Ковёр'],
    ['round', 'Ковёр круглый'],
    ['oval', 'Ковёр овальный'],
  ],
  picture: [
    ['portrait', 'Картина вертикальная'],
    ['landscape', 'Картина горизонтальная'],
    ['canvas', 'Холст без рамы'],
  ],
  plant: [
    ['floor', 'Растение напольное'],
    ['table', 'Растение настольное'],
    ['palm', 'Пальма в кашпо'],
  ],
  'kids.toyBox': [
    ['lid', 'Ящик для игрушек'],
    ['open', 'Ящик на колёсах'],
    ['bench', 'Ящик-скамья'],
  ],
  'kids.sport': [
    ['wall', 'Шведская стенка'],
    ['complex', 'Спортивный уголок'],
    ['spacer', 'Спортивный уголок распорный'],
  ],
  'faucet.basin': [
    ['basinDeck', 'Смеситель на раковину'],
    ['basinTall', 'Смеситель высокий (для чаши)'],
    ['basinWall', 'Смеситель из стены'],
  ],
  'faucet.bath': [
    ['bathWall', 'Смеситель для ванны с лейкой'],
    ['bathDeck', 'Смеситель на борт ванны'],
    ['bathFloor', 'Смеситель напольный'],
  ],
};

/**
 * Одна плитка на тип мебели (13.12.2026, решение пользователя): «Журнальный столик», «Обеденный стол», «Письменный стол»…
 * Формы и устройство — «Готовые: N» под плиткой и «Конфигурация» после установки. Группа плитки — семейство + вид:
 * записи каталога одной группы (круглый, овальный, большой стол…) сливаются в одну плитку.
 */
const CONFIG_GROUP: Record<string, Record<string, string>> = {
  table: {
    rect: 'dining', round: 'dining', oval: 'dining', square: 'dining', extendable: 'dining',
    desk: 'desk', corner: 'desk', adjustable: 'desk', kidsDesk: 'kidsDesk', twinDesk: 'kidsDesk',
    coffeeRect: 'coffee', coffeeRound: 'coffee', coffeeOval: 'coffee', coffeeShelf: 'coffee', coffeeNest: 'coffee', sideC: 'side',
  },
  chair: { dining: 'chair', stool: 'chair', bar: 'bar', halfBar: 'bar' },
  bed: { kids: 'kids' },
  sofa: { kidsSofaBed: 'kids' },
  shower: { tray: 'tray', cabin: 'cabin', walkIn: 'screen', enclosure: 'screen' },
  toilet: { bidet: 'bidet', bidetWall: 'bidet', urinal: 'urinal' },
  faucet: { basinDeck: 'basin', basinTall: 'basin', basinWall: 'basin', bathWall: 'bath', bathDeck: 'bath', bathFloor: 'bath' },
  showerSystem: { hygienic: 'hygienic' },
  bench: { round: 'pouf' },
  gadget: {
    tv32: 'tv', tv43: 'tv', tv55: 'tv', tv65: 'tv', tv75: 'tv', tv55wall: 'tv', tv65wall: 'tv', tv75wall: 'tv',
    speaker: 'speaker', speakerShelf: 'speaker', monitor: 'monitor', monitor2: 'monitor', fanFloor: 'fan', fanTower: 'fan',
    convector: 'heater', oilHeater: 'heater', irPanel: 'heater', boiler: 'boiler', boilerFlat: 'boiler',
  },
  screen: {
    bathFixed: 'bath', bathSwing: 'bath', bathFolding: 'bath', bathSliding: 'bath',
    walkIn: 'shower', niche: 'shower', nicheSliding: 'shower', corner: 'shower', u: 'shower',
    curtain: 'curtain', curtainL: 'curtain', curtainU: 'curtain', curtainOval: 'curtain',
  },
};
/** Свои группы записей по типу (пуф — семейство банкетки, приставной столик — стол…). */
const TYPE_GROUP: Record<string, string> = { 'table.bedside': 'table:bedside', pouf: 'bench:pouf', 'table.side': 'table:side', coffeeTable: 'table:coffee', 'kids.chair': 'chair:kids', officeChair: 'chair:office' };
/** Подпись слитой плитки. */
const TILE_NAMES: Record<string, string> = {
  'table:dining': 'Обеденный стол',
  'table:desk': 'Письменный стол',
  'table:coffee': 'Журнальный столик',
  'table:side': 'Приставной столик',
  'chair:chair': 'Стул или табурет',
  'chair:bar': 'Барный стул',
  'bed:main': 'Кровать',
  'sofa:main': 'Диван',
  'armchair:main': 'Кресло',
  'bath:main': 'Ванна',
  'shower:tray': 'Душевой поддон',
  'shower:cabin': 'Душевая кабина',
  'toilet:main': 'Унитаз',
  'toilet:bidet': 'Биде',
  'toilet:urinal': 'Писсуар',
  'basin:main': 'Раковина',
  'mirror:main': 'Зеркало',
  'faucet:basin': 'Смеситель для раковины',
  'faucet:bath': 'Смеситель для ванны',
  'showerSystem:main': 'Душевая стойка, верхний душ, лейка',
};

/** Группа плитки записи каталога (одна плитка на группу). */
/** Семейства, где каждая конфигурация — свой вид (техника): без своей группы конфигурация — отдельная плитка. */
const SELF_GROUP = new Set(['gadget']);
const cfgGroup = (fam: string, cfg: string) => `${fam}:${CONFIG_GROUP[fam]?.[cfg] ?? (SELF_GROUP.has(fam) ? cfg : 'main')}`;

export function tileGroup(c: Pick<CatalogItem, 'type' | 'param'>): string {
  if (TYPE_GROUP[c.type]) return TYPE_GROUP[c.type];
  if (!c.param) return c.type;
  return cfgGroup(c.param.family, c.param.config);
}

/** Конфигурации семейства, попадающие в плитку этой группы («Готовые: N»). */
export function groupConfigs(c: Pick<CatalogItem, 'type' | 'param'>): string[] {
  if (!c.param) return [];
  const fam = familyOf(c.param.family);
  if (!fam) return [];
  const g = tileGroup(c);
  // своя конфигурация записи — всегда; остальные — той же группы (особые подборки — только своя)
  return fam.configs.filter((cfg) => cfg.id === c.param!.config || (cfgGroup(c.param!.family, cfg.id) === g && !cfg.group)).map((cfg) => cfg.id);
}

/** Ключи крепления: виды, различающиеся только ими и размером, — одна форма (выбор в «Размерах», 14.12.2026). */
export const MOUNT_KEYS = ['sit', 'wall'];
export const MOUNT_NAMES: Record<string, string> = { top: 'на тумбе / столе', floor: 'на полу', wall: 'на стене' };

/** Признак формы конфигурации: её значения без крепления. Одинаковый — виды отличаются только размером / креплением. */
export function formKey(cfg: { v: Record<string, unknown> }): string {
  return JSON.stringify(
    Object.keys(cfg.v)
      .filter((k) => !MOUNT_KEYS.includes(k))
      .sort()
      .map((k) => [k, cfg.v[k]]),
  );
}

/** «Готовые» типа: по одной конфигурации на форму (у формы текущей конфигурации — она сама). */
export function formConfigs(c: Pick<CatalogItem, 'type' | 'param'>, current?: string): string[] {
  const fam = c.param ? familyOf(c.param.family) : undefined;
  if (!fam) return [];
  const ids = groupConfigs(c);
  const cfgs = ids.map((id) => fam.configs.find((x) => x.id === id)!).filter(Boolean);
  const cur = current ? fam.configs.find((x) => x.id === current) : undefined;
  const seen = new Map<string, string>();
  for (const x of cfgs) {
    const k = formKey(x);
    if (!seen.has(k) || (cur && x.id === cur.id)) seen.set(k, x.id);
  }
  return cfgs.filter((x) => seen.get(formKey(x)) === x.id).map((x) => x.id);
}

/** Виды той же формы, что cfgId (типовые размеры и крепления) — из конфигураций типа. */
export function sizeVariants(c: Pick<CatalogItem, 'type' | 'param'>, cfgId: string): string[] {
  const fam = c.param ? familyOf(c.param.family) : undefined;
  const me = fam?.configs.find((x) => x.id === cfgId);
  if (!fam || !me) return [];
  const ids = new Set([...groupConfigs(c), cfgId]);
  return fam.configs.filter((x) => ids.has(x.id) && formKey(x) === formKey(me)).map((x) => x.id);
}

/** Плитки семейства: одна запись (виды — в «Готовых»). */
export function tilesFor(type: string): CatalogItem[] {
  const c = catalogEntry(type);
  return c ? [c] : [];
}

/** Ключ плитки (тип + вид) — для React, подсветки выбранной и снятия дублей в одной сетке. */
export const tileKey = (c: CatalogItem) => `${c.type}:${c.param?.config ?? ''}`;

/** Плитки сетки: одна на группу (первая запись группы, подпись — по группе). */
export function gridTiles(types: string[]): CatalogItem[] {
  const seen = new Set<string>();
  const out: CatalogItem[] = [];
  for (const t of types)
    for (const c of tilesFor(t)) {
      const g = tileGroup(c);
      if (seen.has(g)) continue;
      seen.add(g);
      out.push(TILE_NAMES[g] ? { ...c, name: TILE_NAMES[g] } : c);
    }
  return out;
}

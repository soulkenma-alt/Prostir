// Библиотека инженерных точек: электрика, свет, слаботочка, климат, вода, канализация, узлы.
import type { EngSystem, LayerId } from './types';

export type PointMount = 'wall' | 'ceiling' | 'floor';

/** Условные обозначения (ДСТУ Б А.2.4-… / ГОСТ 21.210, 21.614, 21.601). */
export type PointSymbol =
  | 'socket'
  | 'socketDouble'
  | 'socketTriple'
  | 'socketIP'
  | 'socketPower'
  | 'switch1'
  | 'switch2'
  | 'switchPass'
  | 'dimmer'
  | 'lightCeiling'
  | 'lightPendant'
  | 'lightSpot'
  | 'lightWall'
  | 'output'
  | 'panel'
  | 'junction'
  | 'lowSocket'
  | 'lvPanel'
  | 'thermostat'
  | 'ac'
  | 'acOut'
  | 'fan'
  | 'water'
  | 'riser'
  | 'floorDrain'
  | 'meter'
  | 'cabinet'
  | 'manifold'
  | 'boiler'
  | 'filter'
  | 'valve'
  | 'towelRail'
  | 'radiator'
  | 'convector'
  | 'vent'
  | 'mixer';

/** Высота по умолчанию: число (мм) или из настроек проекта. */
export type HeightRule = number | 'socket' | 'switch' | 'ceiling';

export interface PointType {
  type: string;
  name: string;
  category: string;
  system: EngSystem;
  symbol: PointSymbol;
  mount: PointMount;
  height: HeightRule;
  /** Мощность по умолчанию, Вт. */
  power?: number;
  /** Короткая подпись в значке (LAN, TV, В1, Т3, К1…). */
  tag?: string;
  /** Источник трасс: щиток, стояк, коллектор — от него прокладывается автотрасса. */
  source?: boolean;
  /** Не показывать в библиотеке (получается сам из другой точки). */
  hidden?: boolean;
  /** Радиатор / конвектор: размеры по умолчанию, мм. */
  size?: { width: number; height: number };
  /** Вода / канализация: диаметр по умолчанию, мм. */
  diameter?: number;
}

const P = (type: string, name: string, category: string, system: EngSystem, symbol: PointSymbol, mount: PointMount, height: HeightRule, extra: Partial<PointType> = {}): PointType => ({
  type,
  name,
  category,
  system,
  symbol,
  mount,
  height,
  ...extra,
});

export const POINT_CATALOG: PointType[] = [
  // ── Розетки
  P('socket', 'Розетка', 'Розетки', 'power', 'socket', 'wall', 'socket', { power: 300 }),
  P('socketDouble', 'Розетка двойная', 'Розетки', 'power', 'socketDouble', 'wall', 'socket', { power: 600 }),
  P('socketTriple', 'Розетка тройная', 'Розетки', 'power', 'socketTriple', 'wall', 'socket', { power: 900 }),
  P('socketLan', 'Розетка + интернет', 'Розетки', 'power', 'socket', 'wall', 'socket', { power: 300, tag: 'LAN' }),
  P('socketDoubleLan', 'Розетка двойная + интернет', 'Розетки', 'power', 'socketDouble', 'wall', 'socket', { power: 600, tag: 'LAN' }),
  P('socketBlock', 'Свой блок розеток…', 'Розетки', 'power', 'socketDouble', 'wall', 'socket', { power: 600 }),
  P('socketIP', 'Розетка влагозащищённая IP44', 'Розетки', 'power', 'socketIP', 'wall', 'socket', { power: 300 }),
  P('socketPower', 'Силовая розетка (плита)', 'Розетки', 'power', 'socketPower', 'wall', 600, { power: 7000 }),
  // ── Выключатели
  P('switch1', 'Выключатель одноклавишный', 'Выключатели', 'light', 'switch1', 'wall', 'switch'),
  P('switch2', 'Выключатель двухклавишный', 'Выключатели', 'light', 'switch2', 'wall', 'switch'),
  P('switchPass', 'Выключатель проходной', 'Выключатели', 'light', 'switchPass', 'wall', 'switch'),
  P('dimmer', 'Диммер', 'Выключатели', 'light', 'dimmer', 'wall', 'switch'),
  P('switchMaster', 'Мастер-выключатель (весь свет)', 'Выключатели', 'light', 'switch1', 'wall', 'switch', { tag: 'М' }),
  P('switchBlock', 'Свой блок с выключателями…', 'Выключатели', 'light', 'switch2', 'wall', 'switch'),
  // ── Освещение
  P('lightCeiling', 'Светильник потолочный', 'Освещение', 'light', 'lightCeiling', 'ceiling', 'ceiling', { power: 100 }),
  P('lightPendant', 'Подвесной светильник', 'Освещение', 'light', 'lightPendant', 'ceiling', 'ceiling', { power: 100 }),
  P('lightSpot', 'Точечный светильник', 'Освещение', 'light', 'lightSpot', 'ceiling', 'ceiling', { power: 10 }),
  P('lightWall', 'Бра (настенный)', 'Освещение', 'light', 'lightWall', 'wall', 1800, { power: 60 }),
  P('lightStrip', 'Подсветка (LED-лента)', 'Освещение', 'light', 'lightWall', 'wall', 1400, { power: 20 }),
  // ── Выводы и щиток
  P('outHob', 'Вывод под варочную панель', 'Выводы и щиток', 'power', 'output', 'wall', 600, { power: 7000, tag: 'ВП' }),
  P('outOven', 'Вывод под духовку', 'Выводы и щиток', 'power', 'output', 'wall', 300, { power: 3500, tag: 'Д' }),
  P('outDishwasher', 'Вывод под посудомойку', 'Выводы и щиток', 'power', 'output', 'wall', 300, { power: 2000, tag: 'ПММ' }),
  P('outWasher', 'Вывод под стиральную машину', 'Выводы и щиток', 'power', 'output', 'wall', 1000, { power: 2200, tag: 'СМ' }),
  P('outBoiler', 'Вывод под бойлер', 'Выводы и щиток', 'power', 'output', 'wall', 1700, { power: 2000, tag: 'Б' }),
  P('outHood', 'Вывод под вытяжку', 'Выводы и щиток', 'power', 'output', 'wall', 2000, { power: 200, tag: 'В' }),
  P('outInverter', 'Вывод под инвертор (АВР)', 'Выводы и щиток', 'power', 'output', 'wall', 1200, { power: 3000, tag: 'ИНВ' }),
  P('output', 'Вывод кабеля (другое)', 'Выводы и щиток', 'power', 'output', 'wall', 600, { power: 1000 }),
  P('panel', 'Электрощит', 'Выводы и щиток', 'power', 'panel', 'wall', 1700, { source: true }),
  P('meterPower', 'Счётчик электроэнергии', 'Выводы и щиток', 'power', 'meter', 'wall', 1500),
  P('meterBox', 'Щит учёта со счётчиком', 'Выводы и щиток', 'power', 'cabinet', 'wall', 1400),
  P('junction', 'Распаечная коробка', 'Выводы и щиток', 'power', 'junction', 'wall', 'ceiling'),
  // ── Слаботочные
  P('lan', 'Интернет (RJ45)', 'Слаботочные', 'lowvoltage', 'lowSocket', 'wall', 'socket', { tag: 'LAN' }),
  P('tv', 'ТВ-розетка', 'Слаботочные', 'lowvoltage', 'lowSocket', 'wall', 'socket', { tag: 'TV' }),
  P('lowBlock', 'Свой блок слаботочных', 'Слаботочные', 'lowvoltage', 'lowSocket', 'wall', 'socket', { hidden: true }),
  P('intercom', 'Домофон', 'Слаботочные', 'lowvoltage', 'lowSocket', 'wall', 1500, { tag: 'Д' }),
  P('lvPanel', 'Слаботочный щит', 'Слаботочные', 'lowvoltage', 'lvPanel', 'wall', 1700, { source: true }),
  // ── Климат и вентиляция
  P('ac', 'Кондиционер, внутренний блок', 'Климат и вентиляция', 'climate', 'ac', 'wall', 2300, { power: 1500 }),
  P('fan', 'Вытяжной вентилятор', 'Климат и вентиляция', 'climate', 'fan', 'wall', 2200, { power: 50 }),
  P('acOutdoor', 'Кондиционер, наружный блок', 'Климат и вентиляция', 'freon', 'acOut', 'wall', 2000, { source: true }),
  P('ventHood', 'Воздуховод вытяжки', 'Климат и вентиляция', 'vent', 'water', 'wall', 2150, { tag: 'ВВ', diameter: 125 }),
  P('ventDuct', 'Вентиляционный канал', 'Климат и вентиляция', 'vent', 'vent', 'wall', 2300, { tag: 'ВК', source: true }),
  // ── Отопление (свой слой «Отопление»)
  P('radiator', 'Радиатор', 'Отопление', 'heat', 'radiator', 'wall', 150, { size: { width: 800, height: 500 } }),
  P('convector', 'Конвектор', 'Отопление', 'heat', 'convector', 'floor', 0, { size: { width: 1200, height: 100 } }),
  P('heatSupply', 'Подача отопления', 'Отопление', 'heat', 'water', 'wall', 600, { tag: 'Т1', diameter: 20 }),
  P('heatReturn', 'Обратка отопления', 'Отопление', 'heat', 'water', 'wall', 200, { tag: 'Т2', diameter: 20 }),
  P('heatBoiler', 'Котёл отопления', 'Отопление', 'heat', 'boiler', 'wall', 1400, { source: true }),
  P('riserHeat', 'Стояк отопления (подача)', 'Отопление', 'heat', 'riser', 'floor', 0, { tag: 'Т1', source: true }),
  P('riserHeatBack', 'Стояк отопления (обратка)', 'Отопление', 'heat', 'riser', 'floor', 0, { tag: 'Т2', source: true }),
  P('heatManifold', 'Коллектор отопления', 'Отопление', 'heat', 'manifold', 'wall', 500, { source: true }),
  P('thermostatRad', 'Терморегулятор отопления', 'Отопление', 'heat', 'thermostat', 'wall', 'switch'),
  // ── Тёплый пол (зона — инструмент «Тёплый пол»)
  P('thermostat', 'Терморегулятор тёплого пола', 'Тёплый пол', 'climate', 'thermostat', 'wall', 'switch', { power: 0 }),
  // ── Водоснабжение
  P('cold', 'Вывод холодной воды', 'Водоснабжение', 'cold', 'water', 'wall', 500, { tag: 'В1', diameter: 20 }),
  P('hot', 'Вывод горячей воды', 'Водоснабжение', 'hot', 'water', 'wall', 500, { tag: 'Т3', diameter: 20 }),
  P('mixer', 'Смеситель (холодная и горячая)', 'Водоснабжение', 'cold', 'mixer', 'wall', 1000, { tag: 'СМ', diameter: 15 }),
  P('coldToilet', 'Холодная под унитаз', 'Водоснабжение', 'cold', 'water', 'wall', 200, { tag: 'В1', diameter: 15 }),
  P('coldWasher', 'Холодная под стиральную', 'Водоснабжение', 'cold', 'water', 'wall', 800, { tag: 'В1', diameter: 20 }),
  P('coldDishwasher', 'Холодная под посудомойку', 'Водоснабжение', 'cold', 'water', 'wall', 500, { tag: 'В1', diameter: 20 }),
  P('coldBath', 'Холодная, смеситель ванны', 'Водоснабжение', 'cold', 'water', 'wall', 800, { tag: 'В1', diameter: 20 }),
  P('hotBath', 'Горячая, смеситель ванны', 'Водоснабжение', 'hot', 'water', 'wall', 800, { tag: 'Т3', diameter: 20 }),
  P('coldShower', 'Холодная для душа', 'Водоснабжение', 'cold', 'water', 'wall', 1100, { tag: 'В1', diameter: 20 }),
  P('hotShower', 'Горячая для душа', 'Водоснабжение', 'hot', 'water', 'wall', 1100, { tag: 'Т3', diameter: 20 }),
  P('towelRail', 'Полотенцесушитель', 'Водоснабжение', 'hot', 'towelRail', 'wall', 900),
  // ── Канализация
  P('drain50', 'Канализация Ø50 (мойка, раковина)', 'Канализация', 'drain', 'water', 'wall', 500, { tag: 'К1', diameter: 50 }),
  P('drain110', 'Канализация Ø110 (унитаз)', 'Канализация', 'drain', 'water', 'wall', 125, { tag: 'К1', diameter: 110 }),
  P('drainWasher', 'Слив стиральной машины', 'Канализация', 'drain', 'water', 'wall', 600, { tag: 'К1', diameter: 50 }),
  P('drainBath', 'Слив ванны / душа', 'Канализация', 'drain', 'water', 'floor', 0, { tag: 'К1', diameter: 50 }),
  P('floorDrain', 'Трап', 'Канализация', 'drain', 'floorDrain', 'floor', 0),
  // ── Узлы и стояки
  P('riserCold', 'Стояк холодной воды', 'Узлы и стояки', 'cold', 'riser', 'floor', 0, { tag: 'В1', source: true }),
  P('riserHot', 'Стояк горячей воды', 'Узлы и стояки', 'hot', 'riser', 'floor', 0, { tag: 'Т3', source: true }),
  P('riserDrain', 'Стояк канализации Ø110', 'Узлы и стояки', 'drain', 'riser', 'floor', 0, { tag: 'К1', source: true }),
  P('meterCold', 'Счётчик холодной воды', 'Узлы и стояки', 'cold', 'meter', 'wall', 600),
  P('meterHot', 'Счётчик горячей воды', 'Узлы и стояки', 'hot', 'meter', 'wall', 600),
  P('waterBox', 'Шкаф для счётчиков воды', 'Узлы и стояки', 'cold', 'cabinet', 'wall', 300),
  P('hatch', 'Люк ревизионный', 'Узлы и стояки', 'cold', 'cabinet', 'wall', 300),
  P('manifold', 'Коллектор воды', 'Узлы и стояки', 'cold', 'manifold', 'wall', 600, { source: true }),
  P('boiler', 'Бойлер', 'Узлы и стояки', 'hot', 'boiler', 'wall', 1700, { source: true }),
  P('filter', 'Фильтр', 'Узлы и стояки', 'cold', 'filter', 'wall', 600),
  P('valve', 'Кран', 'Узлы и стояки', 'cold', 'valve', 'wall', 600),
  // ── Газ (газовая варочная / плита; ТЗ «Регрессии» — решение 26.11.2026)
  P('gasOutlet', 'Вывод газа (плита, варочная)', 'Газ', 'gas', 'valve', 'wall', 600, { tag: 'Г' }),
  P('gasRiser', 'Стояк газа', 'Газ', 'gas', 'riser', 'floor', 0, { tag: 'Г1', source: true }),
  P('gasMeter', 'Счётчик газа', 'Газ', 'gas', 'meter', 'wall', 1600, { tag: 'Г' }),
  P('gasBox', 'Шкаф для счётчика газа', 'Газ', 'gas', 'cabinet', 'wall', 1500),
];

export const POINT_CATEGORIES = [...new Set(POINT_CATALOG.map((p) => p.category))];

export function pointType(type: string): PointType | undefined {
  return POINT_CATALOG.find((p) => p.type === type);
}

export const SYSTEM_NAMES: Record<EngSystem, string> = {
  power: 'Розетки и техника',
  light: 'Освещение',
  lowvoltage: 'Интернет, ТВ, домофон',
  climate: 'Кабель к кондиционеру и вентилятору',
  cold: 'Холодная вода',
  hot: 'Горячая вода',
  drain: 'Канализация',
  gas: 'Газ',
  heat: 'Отопление',
  vent: 'Вентиляция',
  freon: 'Трасса кондиционера',
};

export const SYSTEM_COLORS: Record<EngSystem, string> = {
  power: '#d12f2f',
  light: '#d98a00',
  lowvoltage: '#7b4fd1',
  climate: '#e2602a',
  cold: '#1e6fff',
  hot: '#e0322b',
  drain: '#7a5c3a',
  gas: '#c9a100',
  heat: '#b8327a',
  vent: '#0b7f8a',
  freon: '#2e8b57',
};

/** Цвет трассы. Обратка — цветом своей системы с синими кольцами (на плане — с синим пунктиром): с холодной водой не спутать. */
export const routeColor = (r: { system: EngSystem }): string => SYSTEM_COLORS[r.system];
export const RETURN_RING = SYSTEM_COLORS.cold;
/** Точки обратки отопления. */
export const isReturnPoint = (type: string): boolean => type === 'heatReturn' || type === 'riserHeatBack';

/** Слой, к которому относится система. */
export function systemLayer(s: EngSystem): LayerId {
  if (s === 'heat') return 'radiators';
  if (s === 'vent' || s === 'freon') return 'vent';
  return s === 'cold' || s === 'hot' || s === 'drain' || s === 'gas' ? 'plumbing' : 'electric';
}

/** Стандартные номиналы автоматов, А. */
export const BREAKERS = [6, 10, 16, 20, 25, 32, 40];
/** Сечения кабеля, мм². */
export const CABLES = [1.5, 2.5, 4, 6];
export const GROUP_COLORS = ['#d12f2f', '#1e8a3a', '#1e6fff', '#d98a00', '#7b4fd1', '#0f9aa8', '#b8327a', '#5f646c'];

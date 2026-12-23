// Какие коммуникации нужны предмету (22–23.12.2026): вода, слив, электричество, газ, отопление. Только список с типовыми местами;
// где именно встанет вывод и как он следует за предметом — fixturePoints.ts.
import { cabinetOf, type NicheKind } from '../../model/cabinet';
import { catalogEntry } from '../../model/catalog';
import { heatSourceOf, isCooktop, isHob } from '../../model/kitchenAppliance';
import { wallHostAt } from '../../model/eng';
import { cabinetNiches, nicheTaken } from '../../model/niches';
import type { FurnitureItem, Variant } from '../../model/types';
import { ctxOf, paramOf } from '../families';
import { footprint, toWorld } from '../furniture/furniture';
import { pointInPolygon } from '../polygon';
import { besideSpots, isSinkCabinet } from './cooker';

export interface FixtureNeed {
  key: string;
  type: string;
  /** Место в осях предмета: x — вдоль спинки; y нет — на стене за спинкой, есть — под предметом или над ним (без стены). */
  x: number;
  y?: number;
  /** Лучше на стене у короткой стороны предмета (−x, у отражённого +x), вот здесь вдоль неё; стены там нет — за спинкой. */
  end?: number;
  /** Подпись вывода, когда по типу не видно, что это. */
  label?: string;
  height: number;
  /** Мощность, если у типа вывода она не та, Вт. */
  power?: number;
  /** Переносная техника на шнуре: подойдёт любая розетка рядом; нет стены — ничего не ставится. */
  shared?: boolean;
  /** Один на комнату (вытяжной вентилятор): у другого прибора уже есть — не нужен. */
  room?: boolean;
}

/** Горячая слева, холодная справа, по 75 мм от оси (межосевое 150). */
const HALF = 75;
const hotCold = (x: number, height: number, hot = 'hot', cold = 'cold', k = ''): FixtureNeed[] => [
  { key: `hot${k}`, type: hot, x: x - HALF, height },
  { key: `cold${k}`, type: cold, x: x + HALF, height },
];
/** Вытяжной вентилятор комнаты — под потолком над прибором; один на комнату. */
const FAN: FixtureNeed = { key: 'fan', type: 'fan', x: 0, height: 2300, room: true };
const sinkNeeds = (x = 0): FixtureNeed[] => [...hotCold(x, 550), { key: 'drain', type: 'drain50', x, height: 500 }];

const family = (f: FurnitureItem) => paramOf(f)?.family;

/** Тумба и то, что на ней, — один прибор: выводы у кого-то одного. lower — под кем, upper — кто сверху. */
const PAIRS: { lower: (f: FurnitureItem) => boolean; upper: (f: FurnitureItem) => boolean }[] = [
  { lower: isSinkCabinet, upper: (f) => f.type === 'plumbing.sink' },
  { lower: (f) => f.type === 'vanity', upper: (f) => family(f) === 'basin' },
  { lower: (f) => f.type === 'installation', upper: (f) => family(f) === 'toilet' },
];

const over = (a: FurnitureItem, b: FurnitureItem) => pointInPolygon(a, footprint(b)) || pointInPolygon(b, footprint(a));
const served = (v: Variant, f: FurnitureItem) => Object.values(v.points ?? {}).some((p) => p.serves?.itemId === f.id);

/** Выводы уже у парного предмета (раковина на тумбе, унитаз на инсталляции) — этому не нужны. */
function pairHasThem(v: Variant, f: FurnitureItem): boolean {
  if (served(v, f)) return false;
  for (const { lower, upper } of PAIRS) {
    const [isLower, isUpper] = [lower(f), upper(f)];
    if (!isLower && !isUpper) continue;
    const other = Object.values(v.furniture).find((o) => o.id !== f.id && (isLower ? upper(o) : lower(o)) && over(f, o));
    if (other && (isLower || served(v, other))) return true;
  }
  return false;
}

/** С таким отступом от стены за прибором помещаются вилка и шланги (профиль «Украина» — 60 мм), мм. */
const REAR_ROOM = 50;
/** Свободно от спинки прибора до стены; стены за ним нет — 0. */
function rearGap(v: Variant | undefined, f: FurnitureItem): number {
  const back = toWorld(f, { x: 0, y: -f.depth / 2 });
  const hit = v && wallHostAt(v, back, 300);
  if (!hit) return 0;
  const out = toWorld(f, { x: 0, y: -f.depth / 2 - 1 });
  return Math.max(0, (hit.pos.x - back.x) * (out.x - back.x) + (hit.pos.y - back.y) * (out.y - back.y));
}

/** Над предметом столешница или шкаф — стена сразу над ним занята. */
const coveredAbove = (v: Variant, f: FurnitureItem): boolean =>
  Object.values(v.countertops ?? {}).some((c) => pointInPolygon(f, c.points)) ||
  Object.values(v.furniture).some((o) => o.id !== f.id && o.elevation >= f.elevation + f.height - 30 && o.elevation < f.elevation + f.height + 250 && pointInPolygon(f, footprint(o)));

/** Соседний нижний шкаф: вплотную к стене за встроенной машиной и духовкой выводам нет места — ставятся сбоку (под мойкой — лучше всего). 0 — соседа нет. */
function sideCabinet(v: Variant | undefined, f: FurnitureItem): -1 | 0 | 1 {
  if (!v) return 0;
  let any: -1 | 0 | 1 = 0;
  for (const s of [-1, 1] as const) {
    const at = toWorld(f, { x: s * (f.width / 2 + 150), y: 0 });
    const o = Object.values(v.furniture).find((c) => c.id !== f.id && c.id !== f.host?.cabinetId && !!cabinetOf(c) && c.elevation < 300 && c.height < 1000 && pointInPolygon(at, footprint(c)));
    if (o && isSinkCabinet(o)) return s;
    if (o && !any && !/dishwasher|appliance/.test(o.type)) any = s;
  }
  return any;
}

const LABEL: Record<string, string> = {
  'appliance.freezer': 'Морозильник',
  'appliance.wine': 'Винный шкаф',
  'appliance.coffee': 'Кофемашина',
  microwave: 'Микроволновка',
  microwaveBuiltIn: 'Микроволновка',
};

/** Кухонная и стиральная техника — по обозначению в каталоге. */
function applianceNeeds(f: FurnitureItem, v?: Variant): FixtureNeed[] {
  const { width: W, elevation: z, height: H } = f;
  const top = Math.round(z + H);
  if (f.storageOnly) return [];
  const heat = heatSourceOf(f);
  const gas = heat === 'gas' || heat === 'mixed';
  const gasNeeds: FixtureNeed[] = [{ key: 'gas', type: 'gasOutlet', x: 150, height: 600 }];
  const spark: FixtureNeed = { key: 'spark', type: 'socket', label: 'Электроподжиг', x: -150, height: 300 };
  const side = () => {
    const s = rearGap(v, f) >= REAR_ROOM ? 0 : sideCabinet(v, f);
    return (k: number) => (s ? s * (W / 2 + 80 + k * 60) : (k - 1) * 150);
  };
  switch (catalogEntry(f.type)?.symbol) {
    case 'hobInduction':
    case 'hobElectric': {
      // под варочной духовка или посудомойка вплотную к стене — вывод в соседнем шкафу
      const under = v && Object.values(v.furniture).find((o) => !!cabinetOf(o) && o.elevation < 300 && over(o, f));
      const busy = under && (!!under.hobAbove || Object.values(v.furniture).some((o) => o.host?.cabinetId === under.id));
      const spot = busy && rearGap(v, under) < REAR_ROOM ? besideSpots(v, under)[0] : undefined;
      if (spot !== undefined && !gas) return [{ key: 'power', type: 'outHob', x: spot, height: 600 }];
      return [...(gas ? gasNeeds : []), heat === 'gas' ? spark : { key: 'power', type: 'outHob', x: 0, height: 600 }];
    }
    case 'stove': {
      // за плитой ничего не ставим (cooker.ts); розетка — не ближе полуметра от газа, по другую сторону
      const spots = besideSpots(v, f);
      const first = spots[0] ?? 0;
      const second = spots.find((x) => Math.abs(x - first) >= 500) ?? first + 150 * (Math.sign(first) || 1);
      const power: FixtureNeed = { key: 'power', type: 'socketPower', x: gas ? second : first, height: 300 };
      return [...(gas ? [{ ...gasNeeds[0], x: first }] : []), heat === 'gas' ? { ...spark, x: second } : power];
    }
    case 'oven':
      // духовка в пенале — вывод под ней, в нижнем шкафу — за ней (есть отступ от стены) или в соседнем
      return [{ key: 'power', type: 'outOven', x: z > 500 ? 0 : side()(1), height: z > 500 ? Math.round(z - 150) : 300 }];
    case 'microwave': {
      const builtIn = f.type !== 'microwave';
      return [{ key: 'power', type: 'socket', label: LABEL[f.type], x: 0, height: builtIn ? Math.min(2300, top + 100) : z >= 800 ? 1100 : Math.round(z + 150), ...(builtIn ? {} : { shared: true }) }];
    }
    case 'dishwasher': {
      const x = side();
      return [
        { key: 'cold', type: 'coldDishwasher', x: x(0), height: 500 },
        { key: 'drain', type: 'drain50', label: 'Слив посудомойки', x: x(1), height: 400 },
        { key: 'power', type: 'outDishwasher', x: x(2), height: 250 },
      ];
    }
    case 'fridge':
      // встроенный — над холодильником: за ним розетке нет места
      return [{ key: 'power', type: 'socket', label: LABEL[f.type] ?? 'Холодильник', x: 0, height: f.type === 'fridgeUnitBuiltIn' ? Math.min(2300, top + 100) : 300 }];
    case 'hood':
      return f.hoodKind === 'island'
        ? [
            { key: 'power', type: 'outHood', x: 0, y: 0, height: top },
            { key: 'duct', type: 'ventHood', x: 150, y: 0, height: top },
          ]
        : [
            { key: 'power', type: 'outHood', x: 0, height: Math.min(2400, top + 50) },
            { key: 'duct', type: 'ventHood', x: Math.min(200, W / 4), height: Math.min(2400, top + 100) },
          ];
    case 'dryer':
      return [{ key: 'power', type: 'socketIP', label: 'Сушильная машина', x: 150, height: Math.max(1000, top + 150) }];
    case 'washer': {
      const power: FixtureNeed = { key: 'power', type: 'outWasher', x: 150, height: Math.max(1000, top + 150) };
      const water = (x: (k: number) => number, cold: number, drain: number): FixtureNeed[] => [
        { key: 'cold', type: 'coldWasher', x: x(0), height: cold },
        { key: 'drain', type: 'drainWasher', x: x(1), height: drain },
      ];
      const behind = (k: number) => (k - 1) * 150;
      // вплотную к стене за машиной нет места кранам: над ней, а под столешницей — в соседнем шкафу
      if (rearGap(v, f) >= REAR_ROOM) return [...water(behind, 800, 600), power];
      if (v && coveredAbove(v, f)) return [...water(side(), 500, 400), power];
      return [...water(behind, top + 80, top + 80), power];
    }
  }
  return [];
}

/** Прибор, под который ниша шкафа. */
const NICHE_FOR: Partial<Record<NicheKind, string>> = {
  oven: 'oven',
  microwave: 'microwaveBuiltIn',
  dishwasher: 'dishwasherBuiltIn',
  fridge: 'fridgeUnitBuiltIn',
  fridgeFree: 'fridge',
  washer: 'washer',
};
const isHobCabinet = (f: FurnitureItem, v?: Variant) =>
  f.type === 'kitchen-hob' || !!f.hobAbove || (f.type === 'kitchen-appliance' && !Object.values(v?.furniture ?? {}).some((o) => isCooktop(o) || o.type === 'kitchen-hob' || o.hobAbove));
const nicheKey = (id: string) => `n:${id}:`;
const hasKeys = (v: Variant | undefined, id: string, prefix: string) => Object.values(v?.points ?? {}).some((p) => p.serves?.itemId === id && p.serves.key.startsWith(prefix));

/** Шкаф под технику, самой техники в нём нет: выводы — у шкафа. Прибор поставили позже — возьмёт их (cabinetServes). */
function cabinetNeeds(f: FurnitureItem, v?: Variant): FixtureNeed[] {
  const c = cabinetOf(f);
  if (!c) return [];
  const out: FixtureNeed[] = [];
  const keyed = (list: FixtureNeed[], prefix: string, x = 0) => out.push(...list.map((n) => ({ ...n, key: prefix + n.key, x: n.x + x })));
  if (isHobCabinet(f, v) && (hasKeys(v, f.id, 'hob:') || !Object.values(v?.furniture ?? {}).some((o) => isCooktop(o) && over(o, f))))
    keyed([{ key: 'power', type: 'outHob', x: ((f.type === 'kitchen-appliance' || f.hobAbove) && rearGap(v, f) < REAR_ROOM && v ? besideSpots(v, f)[0] : 0) ?? 0, height: 600 }], 'hob:');
  for (const g of cabinetNiches(f, c)) {
    const type = NICHE_FOR[g.niche.kind];
    if (!type || (v && !hasKeys(v, f.id, nicheKey(g.niche.id)) && nicheTaken(v, f.id, g.niche.id))) continue;
    const cx = (g.x0 + g.x1) / 2;
    const at = toWorld(f, { x: cx, y: 0 });
    keyed(applianceNeeds({ ...f, type, x: at.x, y: at.y, width: g.x1 - g.x0, height: g.z1 - g.z0, elevation: f.elevation + g.z0 }, v), nicheKey(g.niche.id), cx);
  }
  return out;
}

/** К шкафу этого прибора выводы уже подведены. */
function cabinetServes(f: FurnitureItem, v?: Variant): boolean {
  if (!v || served(v, f)) return false;
  if (f.host) return hasKeys(v, f.host.cabinetId, nicheKey(f.host.nicheId));
  return isHob(f) && Object.values(v.furniture).some((o) => hasKeys(v, o.id, 'hob:') && over(f, o));
}

/** Техника вне кухни (семейство gadget): что закреплено на месте — свои выводы, переносное — розетка рядом. */
function gadgetNeeds(f: FurnitureItem): FixtureNeed[] {
  const c = ctxOf(f)!;
  const { width: W, elevation: z, height: H } = f;
  const middle = Math.round(z + H / 2);
  const power = (type: string, x: number, height: number, extra: Partial<FixtureNeed> = {}): FixtureNeed => ({ key: 'power', type, x, height, ...extra });
  switch (paramOf(f)!.config) {
    case 'ac':
      return [power('ac', W / 2 - 100, middle)];
    case 'boiler':
    case 'boilerFlat':
      return [...hotCold(0, Math.max(100, z - 100)), power('outBoiler', W / 2 + 100, middle)];
    case 'waterHeater':
      return [...hotCold(0, Math.max(100, z - 100)), power('outBoiler', W / 2 + 100, middle, { label: 'Водонагреватель', power: 3500 })];
    case 'inverter':
      return [power('outInverter', 0, Math.max(100, z - 100))];
    case 'irPanel':
      return [power('output', 0, middle, { label: 'ИК-панель' })];
    case 'convector':
      return [power('socket', W / 2 + 100, 300, { label: 'Обогреватель' })];
    case 'projector':
      return [power('output', 0, Math.round(z + H), { y: 0, label: 'Проектор', power: 300 })];
    case 'radiator':
      return [
        { key: 'supply', type: 'heatSupply', x: W / 2 + 40, height: Math.round(z + H - 50) },
        { key: 'return', type: 'heatReturn', x: W / 2 + 40, height: Math.round(z + 50) },
      ];
    case 'laundryColumn':
      return [
        { key: 'cold', type: 'coldWasher', x: -150, height: 800 },
        { key: 'drain', type: 'drainWasher', x: 0, height: 600 },
        power('outWasher', 150, Math.max(1000, z + 1000)),
        { key: 'power2', type: 'socketIP', label: 'Сушильная машина', x: 260, height: Math.max(1000, z + 1000) },
      ];
  }
  if (!c.b('cord')) return [];
  if (c.s('kind') === 'tv') return [power('socketDoubleLan', 0, c.b('wall') ? middle : Math.round(z + 150), { label: 'Телевизор' })];
  return [power('socket', 0, c.s('sit') !== 'top' ? 300 : z >= 800 ? 1100 : Math.round(z + 150), { shared: true })];
}

/** Что подвести к предмету; пусто — коммуникации не нужны. v — план: соседи и парные предметы (раковина на тумбе). */
export function fixtureNeeds(f: FurnitureItem, v?: Variant): FixtureNeed[] {
  const list = needsOf(f, v);
  if (!f.mirror) return list;
  // форма отражена — выводы тоже, но горячая по-прежнему слева от холодной
  const pair = (n: FixtureNeed) => list.find((q) => q.key === (n.key.startsWith('hot') ? n.key.replace('hot', 'cold') : n.key.replace('cold', 'hot'))) ?? n;
  return list.map((n) => ({ ...n, x: -pair(n).x, ...(n.end !== undefined ? { end: -n.end } : {}) }));
}
function needsOf(f: FurnitureItem, v?: Variant): FixtureNeed[] {
  const p = paramOf(f);
  const c = p ? ctxOf(f) : null;
  const { width: W } = f;
  if (v && pairHasThem(v, f)) return [];
  if (p && c)
    switch (p.family) {
      case 'bath': {
        // слив — как нарисован у ванны; смеситель — у короткой стороны, где слив (22.12.2026); нет там стены — над сливом за спинкой
        const x = -W / 2 + c.n('rim') + 120;
        return [{ key: 'drain', type: 'drainBath', x, y: 0, height: 0 }, ...hotCold(x, 800, 'hotBath', 'coldBath').map((n) => ({ ...n, end: x - n.x })), FAN];
      }
      case 'shower':
        return [{ key: 'drain', type: c.s('tray') === 'none' ? 'floorDrain' : 'drainBath', x: 0, y: 0, height: 0 }, ...hotCold(0, 1100, 'hotShower', 'coldShower'), FAN];
      case 'basin': {
        const xs = c.n('bowls') === 2 ? [-W / 4, W / 4] : [0];
        return xs.flatMap((x, i) => [...hotCold(x, 550, 'hot', 'cold', i ? '2' : ''), { key: i ? 'drain2' : 'drain', type: 'drain50', x, height: 500 }]);
      }
      case 'towelRail': {
        // стояки прибора — над выводами; электрическому нужен только кабель
        const x = W / 2 - c.n('tube') / 2;
        const height = Math.max(100, f.elevation - 50);
        if (c.b('electric')) return [{ key: 'power', type: 'output', label: 'Полотенцесушитель', x, height }];
        return [
          { key: 'hot', type: 'hot', label: 'Подача', x: -x, height },
          { key: 'back', type: 'hot', label: 'Обратка', x, height },
        ];
      }
      case 'toilet': {
        if (c.b('bidet')) return [...hotCold(0, 250), { key: 'drain', type: 'drain50', x: 0, height: 100 }];
        if (c.b('urinal'))
          return [
            { key: 'cold', type: 'coldToilet', x: 0, height: 1200 },
            { key: 'drain', type: 'drain50', x: 0, height: 500 },
          ];
        return [...toiletNeeds(c.b('frame')), FAN];
      }
      case 'showerSystem':
      case 'faucet': {
        // у ванны, душа и раковины своя вода уже есть; гигиенический душ — всегда своя
        const hygienic = c.s('mode') === 'hygienic';
        if (f.mountOn || (p.family === 'faucet' && !['wall', 'floor'].includes(c.s('place')))) return [];
        if (!hygienic && v && Object.values(v.furniture).some((o) => ['bath', 'shower', 'basin'].includes(family(o) ?? '') && near(f, o))) return [];
        if (c.s('place') === 'floor') return hotCold(0, 0).map((n) => ({ ...n, y: 0 }));
        return hotCold(0, hygienic || p.family === 'faucet' ? Math.round(f.elevation + f.height / 2) : 1100);
      }
      case 'gadget':
        return gadgetNeeds(f);
      case 'mirror':
        return p.config === 'lit' ? [{ key: 'power', type: 'output', label: 'Подсветка зеркала', x: 0, height: Math.round(f.elevation + f.height / 2), power: 50 }] : [];
      case 'table':
        return p.config === 'adjustable' ? [{ key: 'power', type: 'socket', label: 'Стол', x: 0, height: 300, shared: true }] : [];
      default:
        return [];
    }
  if (f.type === 'installation') return [...toiletNeeds(true), FAN];
  // «Не под мойку» — обычный шкаф: вода нужна мойке, стоящей на нём, а не ему
  if (f.type === 'vanity' || f.type === 'plumbing.sink' || (isSinkCabinet(f) && !f.cabinet?.sinkOff)) return [...sinkNeeds(), ...cabinetNeeds(f, v)];
  if (cabinetOf(f)) return cabinetNeeds(f, v);
  return cabinetServes(f, v) ? [] : applianceNeeds(f, v);
}

/** Бачок в стене (инсталляция) — вода к бачку сверху. */
const toiletNeeds = (hidden: boolean): FixtureNeed[] => [
  { key: 'cold', type: 'coldToilet', x: 150, height: hidden ? 1000 : 200 },
  { key: 'drain', type: 'drain110', x: 0, height: hidden ? 165 : 125 },
];

/** Центр a — над b или не дальше 300 мм от него. */
const near = (a: FurnitureItem, b: FurnitureItem) => pointInPolygon(a, footprint({ ...b, width: b.width + 600, depth: b.depth + 600 }));

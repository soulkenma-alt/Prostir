// Как инженерная точка выглядит и называется (22.12.2026) — одно для плана, 3D и развёртки. Крупные приборы (радиатор, щит,
// бойлер, кондиционер) — настоящим габаритом; у воды, сливов, выводов и приборов — короткое имя рядом со значком.
import { pointType } from './engCatalog';
import { shownHeight, type HeightFrom } from './pointSize';
import type { EngPoint } from './types';

/** Габарит прибора, мм: w — вдоль стены, d — от стены, h — высота; gap — зазор до стены; z0 — низ относительно высоты точки. */
export interface PointBody {
  w: number;
  d: number;
  h: number;
  gap: number;
  z0: number;
  round?: boolean;
}

const mid = (w: number, d: number, h: number, extra: Partial<PointBody> = {}): PointBody => ({ w, d, h, gap: 0, z0: -h / 2, ...extra });
const BODIES: Record<string, PointBody> = {
  panel: mid(340, 95, 460),
  lvPanel: mid(340, 95, 460),
  // щит учёта и шкафы счётчиков — обычные размеры, свои вводятся в свойствах
  meterBox: mid(300, 140, 400),
  waterBox: mid(450, 120, 650),
  gasBox: mid(230, 200, 290),
  ac: mid(800, 210, 290),
  boiler: mid(450, 450, 800, { gap: 20, round: true }),
  manifold: mid(400, 90, 300),
  towelRail: mid(500, 80, 800, { gap: 20 }),
};

/** Габарит прибора; null — мелочь или вывод, на плане условным значком. */
export function pointBody(p: Pick<EngPoint, 'type' | 'size' | 'recess'>): PointBody | null {
  const t = pointType(p.type);
  if (t?.size) {
    const s = p.size ?? t.size;
    // радиатор и конвектор: высота точки — до низа прибора
    return t.symbol === 'convector' ? { w: s.width, d: 200, h: s.height, gap: 40, z0: 0 } : { w: s.width, d: 100, h: s.height, gap: 40, z0: 0 };
  }
  const b = BODIES[p.type];
  if (!b || !(isBox(p.type) || p.type === 'towelRail')) return b ?? null;
  const own = p.size ? { ...b, w: p.size.width, h: p.size.height, z0: -p.size.height / 2, d: p.size.depth ?? b.d } : b;
  // утоплен: корпус за гранью стены, снаружи — рамка с дверцей и то, что не вошло
  return p.recess ? { ...own, gap: -p.recess, d: Math.max(own.d, p.recess + FRAME_LIP) } : own;
}

/** На сколько рамка утопленного шкафа выступает из стены, мм. */
const FRAME_LIP = 10;

/** Щиты и шкафы: размер бывает разный — задаётся в свойствах. */
export const isBox = (type: string): boolean => ['panel', 'lvPanel', 'meterBox', 'waterBox', 'gasBox'].includes(type);

/** Ближний к стене край габарита в осях точки: у стены — за зазором, свободный прибор — серединой на точке. */
export const bodyFrom = (b: PointBody, hosted: boolean): number => (hosted ? b.gap : -b.d / 2);

/** Имя у значка на плане и в 3D. Нет записи — значок понятен сам (розетка, выключатель, светильник). */
const SHORT: Record<string, string> = {
  socketPower: 'Плита',
  lightStrip: 'Подсветка',
  outHob: 'Варочная',
  outOven: 'Духовка',
  outDishwasher: 'Посудомойка',
  outWasher: 'Стиральная',
  outBoiler: 'Бойлер',
  outHood: 'Вытяжка',
  outInverter: 'Инвертор',
  output: 'Вывод кабеля',
  panel: 'Электрощит',
  meterPower: 'Электросчётчик',
  meterBox: 'Щит учёта',
  junction: 'Распайка',
  intercom: 'Домофон',
  lvPanel: 'Слаботочный щит',
  ac: 'Кондиционер',
  fan: 'Вентилятор',
  ventDuct: 'Вентканал',
  radiator: 'Радиатор',
  convector: 'Конвектор',
  thermostatRad: 'Терморегулятор',
  thermostat: 'Терморегулятор',
  cold: 'Холодная',
  hot: 'Горячая',
  mixer: 'Смеситель',
  coldToilet: 'Холодная',
  coldWasher: 'Холодная',
  coldDishwasher: 'Холодная',
  coldBath: 'Холодная',
  hotBath: 'Горячая',
  coldShower: 'Холодная',
  hotShower: 'Горячая',
  towelRail: 'Полотенцесушитель',
  floorDrain: 'Трап',
  riserCold: 'Стояк холодной',
  riserHot: 'Стояк горячей',
  riserDrain: 'Стояк канализации',
  meterCold: 'Счётчик холодной',
  meterHot: 'Счётчик горячей',
  waterBox: 'Шкаф счётчиков воды',
  manifold: 'Коллектор',
  boiler: 'Бойлер',
  filter: 'Фильтр',
  valve: 'Кран',
  gasOutlet: 'Газ',
  gasRiser: 'Стояк газа',
  gasMeter: 'Счётчик газа',
  gasBox: 'Шкаф счётчика газа',
};

/** Короткое имя: своя подпись, иначе что это (слив — с диаметром); пусто — значок говорит сам. */
export function pointShort(p: Pick<EngPoint, 'type' | 'label' | 'diameter'>): string {
  if (p.label) return p.label;
  const t = pointType(p.type);
  if (t?.system === 'drain' && t.symbol === 'water') return `Слив Ø${p.diameter ?? t.diameter ?? 50}`;
  return SHORT[p.type] ?? '';
}

/** Имя и высота одной строкой; у напольного на полу высота не нужна. */
export function pointCaption(p: EngPoint, len: (mm: number) => string, names = true, from: HeightFrom = 'bottom'): string {
  const t = pointType(p.type);
  const h = shownHeight(p, from);
  const b = t?.size ? pointBody(p) : null;
  const name = names ? `${pointShort(p)}${b ? ` ${len(b.w)}` : ''}`.trim() : '';
  const height = (t?.mount === 'floor' && p.height < 1) || t?.symbol === 'riser' ? '' : `h ${len(h)}`;
  return [name, height].filter(Boolean).join(name && b ? ', ' : ' ') || name || pointShort(p);
}

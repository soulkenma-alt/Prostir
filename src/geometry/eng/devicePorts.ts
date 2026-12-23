// Выводы приборов в стене (22–23.12.2026): радиатор, полотенцесушитель, бойлер, котёл, шкафы счётчиков и щиты. Считаются по размеру
// и подключению прибора и едут вместе с ним, поэтому есть и у приборов из старых проектов. Свои места — `EngPoint.ports`.
// Точные расстояния — в паспорте прибора. Без React и Konva.
import { pointType } from '../../model/engCatalog';
import { bodyFrom, pointBody } from '../../model/pointLook';
import { pointBox } from '../../model/pointSize';
import type { EngPoint, EngRoute, EngSystem } from '../../model/types';
import { formOf } from './deviceForms';

export type PortKey = 'supply' | 'return' | 'power' | 'cold' | 'hot' | 'gas' | 'coldIn' | 'coldOut' | 'hotIn' | 'hotOut' | 'gasIn' | 'gasOut' | 'powerIn' | 'powerOut' | 'freon' | 'condensate';
const NAMES: Record<PortKey, string> = {
  supply: 'Подача',
  return: 'Обратка',
  power: 'Кабель',
  cold: 'Холодная вода',
  hot: 'Горячая вода',
  gas: 'Газ',
  coldIn: 'Холодная — ввод',
  coldOut: 'Холодная — в квартиру',
  hotIn: 'Горячая — ввод',
  hotOut: 'Горячая — в квартиру',
  gasIn: 'Газ — ввод',
  gasOut: 'Газ — в квартиру',
  powerIn: 'Кабель — ввод',
  powerOut: 'Кабели — в квартиру',
  freon: 'Трасса к наружному блоку',
  condensate: 'Конденсат',
};

export interface DevicePort {
  key: PortKey;
  name: string;
  /** Чьим цветом рисовать; обратка (key 'return') — ещё и с синими кольцами. */
  system: EngSystem;
  /** Вывод в стене: x — вдоль стены от середины прибора (вправо, если стоять к ней лицом), z — от высоты точки. */
  x: number;
  z: number;
  /** Где труба входит в прибор. */
  fx: number;
  fz: number;
  /** Где труба меняет высоту вдоль стены; нет — у самого вывода (x). */
  mx?: number;
}

export type Connection = NonNullable<EngPoint['connection']>;
export type PortPoint = Pick<EngPoint, 'type' | 'height'> & Partial<Pick<EngPoint, 'size' | 'connection' | 'portSide' | 'form' | 'ports' | 'exit' | 'sideAt' | 'serves'>>;
/** Вывод сбоку от прибора, под прибором, мм; у шкафа — от его стенки. */
const ASIDE = 60;
const BELOW = 50;
const BOX_OUT = 40;
/** Боковые и нижние патрубки: от верха и низа, от края. */
const INSET = 30;

const BOX_KEYS: Record<string, PortKey[]> = {
  waterBox: ['coldIn', 'coldOut', 'hotIn', 'hotOut'],
  gasBox: ['gasIn', 'gasOut'],
  meterBox: ['powerIn', 'powerOut'],
  panel: ['powerIn', 'powerOut'],
  lvPanel: ['powerIn', 'powerOut'],
};
const heats = (type: string): boolean => type === 'towelRail' || pointType(type)?.symbol === 'radiator';
export const hasPorts = (type: string): boolean => heats(type) || type === 'boiler' || type === 'heatBoiler' || type === 'ac' || !!BOX_KEYS[type];

/** Как можно подключить прибор. */
export function connectionsFor(type: string): { value: Connection; label: string }[] {
  if (BOX_KEYS[type])
    return [
      { value: 'bottom', label: 'Всё снизу' },
      { value: 'top', label: 'Всё сверху' },
      { value: 'updown', label: 'Ввод снизу, выход сверху' },
      { value: 'downup', label: 'Ввод сверху, выход снизу' },
      { value: 'through', label: 'Насквозь, с боков' },
    ];
  if (!heats(type)) return [];
  return [
    { value: 'side', label: 'Боковое, с одной стороны' },
    { value: 'diagonal', label: 'Диагональное' },
    { value: 'saddle', label: 'Нижнее, с двух сторон' },
    { value: 'bottom', label: type === 'towelRail' ? 'Снизу, под стойками' : 'Нижнее, у края' },
    { value: 'center', label: 'Нижнее, по центру' },
    ...(type === 'towelRail' ? [{ value: 'electric' as const, label: 'Электрический' }] : []),
  ];
}
export const connectionOf = (p: Omit<PortPoint, 'height'>): Connection =>
  p.connection ??
  (p.type === 'towelRail' ? (formOf(p)?.connection ?? 'bottom') : ['gasBox', 'panel', 'lvPanel', 'meterBox'].includes(p.type) ? 'top' : heats(p.type) ? (formOf(p)?.connection ?? 'side') : 'bottom');

const systemOf = (key: PortKey, type: string): EngSystem => {
  if (key === 'freon') return 'freon';
  if (key === 'condensate') return 'drain';
  // отопление — своим цветом; полотенцесушитель — от горячей воды. Обратка — с синими кольцами
  if (key === 'supply' || key === 'return') return pointType(type)?.system === 'heat' ? 'heat' : 'hot';
  if (key.startsWith('power')) return type === 'lvPanel' ? 'lowvoltage' : 'power';
  return key.startsWith('cold') ? 'cold' : key.startsWith('hot') ? 'hot' : 'gas';
};

export function devicePorts(p: PortPoint): DevicePort[] {
  if (!hasPorts(p.type) || (p.type === 'ac' && p.serves)) return [];
  const exit = exitOf(p);
  if (exit === 'open') return aside(p);
  if (exit === 'side' && p.sideAt) {
    // по стене до боковой стены; свою высоту вывода можно задать
    const k = p.portSide === 'left' ? -1 : 1;
    const x = k < 0 ? -p.sideAt.left : p.sideAt.right;
    return aside(p).map((q) => ({ ...q, mx: q.x, x, z: p.ports?.[q.key]?.z ?? q.z }));
  }
  const own = p.ports;
  const list = typical(p).map((q) => (own?.[q.key] ? { ...q, ...own[q.key] } : q));
  if (!toFloor(p)) return list;
  // в пол: трубы стоят рядом, верхняя — дальше от прибора, чтобы не задеть нижнюю
  const [a, b] = list;
  const same = b && !own && Math.abs(a.x - b.x) < 30;
  return list.map((q) => ({ ...q, x: same && q === a ? q.x + Math.sign(q.x || 1) * 50 : q.x, z: -p.height }));
}

/** Обе трубы в одну сторону вдоль стены: та, что с дальнего края, идёт под прибором, чтобы не проходить сквозь него. */
function aside(p: PortPoint): DevicePort[] {
  const s = p.portSide === 'left' ? -1 : 1;
  const { lo } = pointBox(p);
  const list = typical(p);
  const far = Math.max(lo - 80, 25 - p.height);
  const lower = list.length > 1 && list.every((q) => q.fz === lo) ? list.reduce((a, b) => (a.fx * s < b.fx * s ? a : b)) : null;
  return list.map((q) => {
    // патрубки снизу: ближняя труба выше, дальняя ниже
    if (q.fz === lo) return { ...q, z: q === lower ? far : Math.max(far + 25, lo - 35) };
    return Math.sign(q.fx) === s ? q : { ...q, z: far };
  });
}

/** Куда уходят трубы прибора; нет — назад в стену. */
export const exitOf = (p: Omit<PortPoint, 'height'>): EngPoint['exit'] => (heats(p.type) && connectionOf(p) !== 'electric' ? p.exit : undefined);
/** Трубы прибора уходят в пол, а не в стену. */
export const toFloor = (p: Omit<PortPoint, 'height'>): boolean => exitOf(p) === 'floor';
/** На каком расстоянии от стены идут трубы прибора, мм. */
export function pipeGap(p: Pick<EngPoint, 'type'> & Partial<Pick<EngPoint, 'size' | 'recess' | 'form' | 'exit' | 'connection' | 'sideAt'>>): number {
  const b = pointBody(p);
  if (p.sideAt?.gap !== undefined && exitOf(p)) return p.sideAt.gap;
  return b ? bodyFrom(b, true) + (p.type === 'towelRail' ? 40 : Math.min(60, b.d / 2)) : 0;
}

function typical(p: PortPoint): DevicePort[] {
  const { w, lo, hi } = pointBox(p);
  const s = p.portSide === 'left' ? -1 : 1;
  const how = connectionOf(p);
  const port = (key: PortKey, x: number, z: number, fx: number, fz: number): DevicePort => ({ key, name: NAMES[key], system: systemOf(key, p.type), x, z, fx, fz });
  // под прибором, но не ниже 30 мм от пола
  const under = (gap: number) => Math.min(lo, Math.max(lo - gap, 30 - p.height));
  const below = (key: PortKey, x: number) => port(key, x, under(BELOW), x, lo);
  if (p.type === 'boiler') {
    const k = Math.min(100, w / 2 - 40);
    return [below('hot', -k), below('cold', k)];
  }
  if (p.type === 'ac') {
    // выводы за корпусом, у правого нижнего угла: медные трубы и шланг конденсата
    const at = (key: PortKey, x: number, z: number) => port(key, s * x, z, s * x, z);
    return [at('freon', w / 2 - 110, lo + 60), at('condensate', w / 2 - 50, lo + 40)];
  }
  if (p.type === 'heatBoiler') {
    const keys: PortKey[] = formOf(p)?.id === 'electric' ? ['supply', 'hot', 'power', 'cold', 'return'] : ['supply', 'hot', 'gas', 'cold', 'return'];
    const step = Math.min(65, (w - 60) / 4);
    return keys.map((key, i) => below(key, (i - 2) * step));
  }
  const box = BOX_KEYS[p.type];
  if (box) {
    const keys = p.type === 'waterBox' && formOf(p)?.id === 'cold' ? box.slice(0, 2) : box;
    const n = keys.length;
    const step = Math.min(80, (w - 60) / Math.max(1, n - 1));
    return keys.map((key, i) => {
      const into = key.endsWith('In');
      if (how === 'through') {
        // каждая труба — на своей высоте: ввод с одной стороны, выход напротив
        const z = (lo + hi) / 2 + (n > 2 ? (i < 2 ? 80 : -80) : 0);
        const k = into ? -s : s;
        return port(key, k * (w / 2 + BOX_OUT), z, (k * w) / 2, z);
      }
      const x = s * (i - (n - 1) / 2) * step;
      const up = how === 'top' || (how === 'updown' && !into) || (how === 'downup' && into);
      return up ? port(key, x, hi + BOX_OUT, x, hi) : port(key, x, under(BOX_OUT), x, lo);
    });
  }
  const atSide = (key: PortKey, k: number, z: number) => port(key, k * (w / 2 + ASIDE), z, (k * w) / 2, z);
  if (how === 'electric') return [below('power', s * (w / 2 - 14))];
  if (how === 'center') return [below('supply', -25 * s), below('return', 25 * s)];
  if (how === 'bottom') {
    const [a, b] = p.type === 'towelRail' ? [s * (14 - w / 2), s * (w / 2 - 14)] : [s * (w / 2 - 80), s * (w / 2 - 30)];
    return [below('supply', a), below('return', b)];
  }
  if (how === 'saddle') return [atSide('supply', s, lo + INSET), atSide('return', -s, lo + INSET)];
  return [atSide('supply', s, hi - INSET), atSide('return', how === 'diagonal' ? -s : s, lo + INSET)];
}

/** Коротко для чертежа: «выводы h 100», «выводы h 180 и 620»; у шкафов — только в свойствах. */
export function portsText(p: PortPoint, len: (mm: number) => string): string {
  const list = heats(p.type) ? devicePorts(p) : [];
  if (!list.length) return '';
  if (toFloor(p)) return 'трубы в пол';
  if (exitOf(p) === 'open') return 'трубы открыто';
  const hs = [...new Set(list.map((q) => Math.round(p.height + q.z)))].sort((a, b) => a - b);
  return `${list.length > 1 ? (exitOf(p) === 'side' ? 'выводы вбок' : 'выводы') : 'вывод кабеля'} h ${hs.map(len).join(' и ')}`;
}

/** К какому выводу прибора приходит труба этой трассы; first — трасса от прибора начинается. null — к самой точке. */
export function routePort(p: PortPoint, r: Pick<EngRoute, 'system' | 'line'>, first: boolean): DevicePort | null {
  if (!hasPorts(p.type)) return null;
  const back = r.line === 'return';
  const want: PortKey[] =
    r.system === 'heat'
      ? [back ? 'return' : 'supply']
      : r.system === 'hot'
        ? [back ? 'return' : 'supply', first ? 'hotOut' : 'hotIn', 'hot']
        : r.system === 'cold'
          ? [first ? 'coldOut' : 'coldIn', 'cold']
          : r.system === 'gas'
            ? [first ? 'gasOut' : 'gasIn', 'gas']
            : r.system === 'freon'
              ? ['freon']
              : r.system === 'drain'
                ? ['condensate']
                : [];
  // у котла «подача» — отопление: горячая вода берётся из своего вывода
  const keys = r.system === 'hot' && p.type === 'heatBoiler' ? (['hot'] as PortKey[]) : want;
  const all = devicePorts(p);
  for (const k of keys) {
    const q = all.find((x) => x.key === k);
    if (q) return q;
  }
  return null;
}

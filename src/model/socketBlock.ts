// Блок розеток в общей рамке (22.12.2026): сколько гнёзд, какие, в каком порядке, вдоль стены или столбиком.
// Готовые розетки каталога — тот же состав, но без своих данных; изменённый состав — тип 'socketBlock' (есть розетка или
// USB), 'switchBlock' (выключатели без розеток) или 'lowBlock' (только интернет, ТВ). Без React и Konva.
import type { EngPoint, SocketFrame, SocketModule } from './types';
import { pointType } from './engCatalog';

export const MAX_SOCKETS = 6;

export const SOCKET_MODULES: { id: SocketModule; name: string; short: string }[] = [
  { id: 'power', name: 'Розетка', short: '' },
  { id: 'usb', name: 'USB-зарядка', short: 'USB' },
  { id: 'lan', name: 'Интернет', short: 'LAN' },
  { id: 'tv', name: 'ТВ', short: 'TV' },
  { id: 'blank', name: 'Заглушка', short: '' },
  { id: 'switch1', name: 'Выключатель', short: '' },
  { id: 'switch2', name: 'Двухклавишный', short: '' },
  { id: 'switchPass', name: 'Проходной', short: '' },
  { id: 'dimmer', name: 'Диммер', short: '' },
  { id: 'master', name: 'Мастер', short: 'М' },
];

/** Клавиш у выключателя в гнезде; 0 — не выключатель. */
export const moduleKeys = (m: SocketModule): number => (m === 'switch2' ? 2 : m === 'switch1' || m === 'switchPass' || m === 'dimmer' || m === 'master' ? 1 : 0);

const STANDARD: Record<string, SocketModule[]> = {
  socket: ['power'],
  socketDouble: ['power', 'power'],
  socketTriple: ['power', 'power', 'power'],
  socketLan: ['power', 'lan'],
  socketDoubleLan: ['power', 'power', 'lan'],
  lan: ['lan'],
  tv: ['tv'],
  switch1: ['switch1'],
  switch2: ['switch2'],
  switchPass: ['switchPass'],
  dimmer: ['dimmer'],
  switchMaster: ['master'],
};
/** Что стоит в рамке, пока свой состав не задан. */
const DEFAULTS: Record<string, SocketModule[]> = { ...STANDARD, socketIP: ['power'], socketBlock: ['power', 'power', 'lan'], lowBlock: ['lan', 'tv'], switchBlock: ['switch1', 'switch1'] };
const BLOCKS = new Set(['socketBlock', 'lowBlock', 'switchBlock']);

type BlockPoint = Pick<EngPoint, 'type' | 'sockets'>;

/** Гнёзда слева направо (в столбике — сверху вниз); null — точка без рамки. */
export const socketsOf = (p: BlockPoint): SocketModule[] | null => (DEFAULTS[p.type] ? (p.sockets?.length ? p.sockets : DEFAULTS[p.type]) : null);

/** Состав рамки можно менять (влагозащищённая и силовая — отдельные приборы). */
export const socketsEditable = (p: BlockPoint): boolean => p.type !== 'socketIP' && !!DEFAULTS[p.type];

/** К точке идёт слаботочный кабель. */
export const hasLowVoltage = (p: BlockPoint): boolean => !!socketsOf(p)?.some((m) => m === 'lan' || m === 'tv');

const powerOf = (ms: SocketModule[]) => ms.reduce((s, m) => s + (m === 'power' ? 300 : m === 'usb' ? 20 : 0), 0);

/** Новый состав рамки: тип точки (совпал с готовой розеткой — её тип), состав и мощность, если её не меняли вручную. */
export function withSockets(p: Pick<EngPoint, 'type' | 'sockets' | 'power' | 'socketsVertical'>, list: SocketModule[], vertical = !!p.socketsVertical): Partial<EngPoint> {
  const next = list.slice(0, MAX_SOCKETS);
  if (!next.length) return {};
  const std = vertical ? undefined : Object.keys(STANDARD).find((k) => STANDARD[k].join() === next.join());
  const type = std ?? (next.some((m) => m === 'power' || m === 'usb') ? 'socketBlock' : next.some((m) => moduleKeys(m)) ? 'switchBlock' : 'lowBlock');
  const own = p.power !== undefined && p.power !== powerOf(socketsOf(p) ?? []) && p.power !== pointType(p.type)?.power;
  return {
    type,
    sockets: std ? undefined : next,
    socketsVertical: vertical && next.length > 1 ? true : undefined,
    ...(own ? {} : { power: powerOf(next) || undefined }),
  };
}

/** Клавиши выключателей в рамке по порядку гнёзд: номер клавиши → гнездо. */
export const keySlots = (p: BlockPoint): { key: number; post: number; module: SocketModule }[] => {
  let key = 0;
  return (socketsOf(p) ?? []).flatMap((module, post) => Array.from({ length: moduleKeys(module) }, () => ({ key: ++key, post, module })));
};

/**
 * Куда перешли клавиши после правки рамки: from[i] — какое прежнее гнездо стоит теперь на месте i (null — новое).
 * Прежняя клавиша → новая; нет в ответе — выключатель убрали.
 */
export function movedKeys(before: BlockPoint, after: BlockPoint, from: (number | null)[]): Map<number, number> {
  const out = new Map<number, number>();
  const next = keySlots(after);
  const nth = (list: ReturnType<typeof keySlots>, k: (typeof list)[number]) => k.key - list.find((x) => x.post === k.post)!.key;
  const prev = keySlots(before);
  for (const k of prev) {
    const same = next.filter((x) => from[x.post] === k.post);
    // двухклавишный стал одноклавишным — свет второй клавиши остаётся на единственной
    if (same.length) out.set(k.key, same[Math.min(nth(prev, k), same.length - 1)].key);
  }
  return out;
}

/** Состав словами: «2 розетки + интернет». */
export function socketsText(ms: SocketModule[]): string {
  const n = (id: SocketModule) => ms.filter((m) => m === id).length;
  const times = (k: number, one: string) => (k > 1 ? `${one} ×${k}` : one);
  const pw = n('power');
  return [
    pw ? (pw === 1 ? 'розетка' : `${pw} ${pw < 5 ? 'розетки' : 'розеток'}`) : '',
    n('usb') ? times(n('usb'), 'USB') : '',
    n('lan') ? times(n('lan'), 'интернет') : '',
    n('tv') ? times(n('tv'), 'ТВ') : '',
    n('switch1') ? times(n('switch1'), 'выключатель') : '',
    n('switch2') ? times(n('switch2'), 'двухклавишный выключатель') : '',
    n('master') ? times(n('master'), 'мастер-выключатель') : '',
    n('switchPass') ? times(n('switchPass'), 'проходной выключатель') : '',
    n('dimmer') ? times(n('dimmer'), 'диммер') : '',
    n('blank') ? times(n('blank'), 'заглушка') : '',
  ]
    .filter(Boolean)
    .join(' + ');
}

/** Название точки: у своего блока — с составом. */
export function pointName(p: BlockPoint): string {
  const ms = BLOCKS.has(p.type) ? socketsOf(p) : null;
  return ms ? `Блок: ${socketsText(ms)}` : (pointType(p.type)?.name ?? p.type);
}

/** Значок гнезда на плане и подпись к нему: у каждого гнезда свой (22.12.2026). */
export const MODULE_SYMBOL: Record<Exclude<SocketModule, 'blank'>, { symbol: 'socket' | 'lowSocket' | 'switch1' | 'switch2' | 'switchPass' | 'dimmer'; tag?: string }> = {
  power: { symbol: 'socket' },
  usb: { symbol: 'lowSocket', tag: 'USB' },
  lan: { symbol: 'lowSocket', tag: 'LAN' },
  tv: { symbol: 'lowSocket', tag: 'TV' },
  switch1: { symbol: 'switch1' },
  switch2: { symbol: 'switch2' },
  switchPass: { symbol: 'switchPass' },
  dimmer: { symbol: 'dimmer' },
  master: { symbol: 'switch1', tag: 'М' },
};

/** Обычная рамка: 82 × 82, между центрами гнёзд 71 мм. */
export const STD_FRAME: SocketFrame = { w: 82, h: 82, step: 71 };
/** Силовая розетка — накладной корпус. */
const POWER_FRAME: SocketFrame = { w: 100, h: 100, step: 71 };
/** Частые размеры рамки на одно гнездо. */
export const FRAME_PRESETS: [number, number][] = [
  [80, 80],
  [82, 82],
  [86, 86],
  [90, 90],
];
export type FramedPoint = Pick<EngPoint, 'type' | 'sockets' | 'socketsVertical' | 'frame'>;

const defaultFrame = (type: string): SocketFrame => (type === 'socketPower' ? POWER_FRAME : STD_FRAME);
/** Рамка на одно гнездо: своя или обычная. */
export const frameOf = (p: Pick<EngPoint, 'type' | 'frame'>): SocketFrame => p.frame ?? defaultFrame(p.type);
/** Что записать в точку: размер в разумных пределах; обычный не хранится. */
export function cleanFrame(type: string, f: SocketFrame): SocketFrame | undefined {
  const lim = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(x * 10) / 10));
  const g = { w: lim(f.w, 40, 400), h: lim(f.h, 40, 400), step: lim(f.step, 40, 200) };
  const d = defaultFrame(type);
  return g.w === d.w && g.h === d.h && g.step === d.step ? undefined : g;
}

export function frameSize(n: number, vertical = false, f: SocketFrame = STD_FRAME): { width: number; height: number } {
  const more = f.step * (n - 1);
  return vertical ? { width: f.w, height: f.h + more } : { width: f.w + more, height: f.h };
}
/** Рамка точки на стене; null — прибор без общей рамки (вывод, щиток…). */
export function pointFrame(p: FramedPoint): { width: number; height: number } | null {
  const ms = socketsOf(p);
  if (ms) return frameSize(ms.length, p.socketsVertical, frameOf(p));
  return p.type === 'socketPower' ? frameSize(1, false, frameOf(p)) : null;
}

/** Шаг значков гнёзд на плане, мм: мелко — чтобы значки не слились, крупно — настоящий. */
export const planStep = (scale: number): number => Math.max(14 / scale, STD_FRAME.step);


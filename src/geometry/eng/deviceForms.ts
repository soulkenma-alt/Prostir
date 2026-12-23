// Виды приборов и шкафов (23.12.2026): форма, обычный размер и обычное подключение. Дальше всё меняется в свойствах числом.
// `deviceFront` — вид спереди прямоугольниками: один для значка, развёртки и 3D. Без React и Konva.
import type { EngPoint } from '../../model/types';
import { doorFrame, doorOf, hasDoor, leavesOf } from './boxDoor';

export interface DeviceForm {
  id: string;
  name: string;
  size: { width: number; height: number; depth?: number };
  connection?: EngPoint['connection'];
}

const f = (id: string, name: string, width: number, height: number, depth?: number, connection?: EngPoint['connection']): DeviceForm => ({
  id,
  name,
  size: { width, height, ...(depth ? { depth } : {}) },
  ...(connection ? { connection } : {}),
});

/** Первый вид — тот, что у точки без `form`. */
export const DEVICE_FORMS: Record<string, DeviceForm[]> = {
  towelRail: [
    f('ladder', 'Лесенка', 500, 800, 80, 'bottom'),
    f('tall', 'Высокая лесенка', 400, 1200, 80, 'bottom'),
    f('shelf', 'Лесенка с полкой', 500, 800, 220, 'bottom'),
    f('snake', 'Змеевик', 500, 800, 80, 'side'),
    f('m', 'М-образный', 600, 500, 80, 'side'),
    f('u', 'П-образный', 500, 320, 80, 'side'),
    f('electric', 'Электрический', 500, 800, 80, 'electric'),
  ],
  radiator: [
    f('sections', 'Секционный', 800, 500, 100, 'side'),
    f('panel', 'Панельный', 800, 500, 100, 'bottom'),
    f('low', 'Низкий панельный', 1200, 300, 100, 'bottom'),
    f('tube', 'Трубчатый', 800, 600, 100, 'side'),
    f('vertical', 'Вертикальный', 450, 1800, 90, 'center'),
  ],
  boiler: [f('round', 'Круглый', 450, 800, 450), f('flat', 'Плоский', 500, 900, 270), f('horizontal', 'Горизонтальный', 900, 450, 450), f('small', 'Малый под мойку', 300, 350, 300)],
  heatBoiler: [f('gas', 'Газовый', 420, 720, 320), f('electric', 'Электрический', 400, 700, 250)],
  waterBox: [f('both', 'Холодная и горячая', 450, 650, 120), f('cold', 'Только холодная', 400, 400, 120), f('manifold', 'С коллектором', 700, 700, 120)],
  hatch: [
    f('h3040', '300 × 400', 300, 400, 100),
    f('h2030', '200 × 300', 200, 300, 100),
    f('h4040', '400 × 400', 400, 400, 100),
    f('h4060', '400 × 600', 400, 600, 100),
    f('h6060', '600 × 600', 600, 600, 100),
    f('h6080', '600 × 800', 600, 800, 100),
  ],
  gasBox: [f('g25', 'Счётчик G2,5', 230, 290, 200), f('g4', 'Счётчик G4', 350, 450, 230)],
  meterBox: [f('phase1', '1 фаза', 300, 400, 140), f('phase3', '3 фазы', 400, 600, 170)],
  panel: [f('m18', 'Обычный', 340, 460, 95), f('m12', '12 модулей', 300, 250, 95), f('m24', '24 модуля', 300, 390, 95), f('m36', '36 модулей', 300, 520, 95), f('m54', '54 модуля', 410, 520, 95)],
  lvPanel: [f('mid', 'Средний', 340, 460, 95), f('small', 'Малый', 300, 300, 95), f('big', 'Большой', 400, 600, 120)],
  manifold: [f('o4', '4 отвода', 400, 300, 90), f('o2', '2 отвода', 250, 300, 90), f('o6', '6 отводов', 500, 300, 90), f('o8', '8 отводов', 600, 300, 90)],
  heatManifold: [
    f('o4', '4 контура', 450, 450, 100),
    f('o2', '2 контура', 350, 450, 100),
    f('o6', '6 контуров', 550, 450, 100),
    f('o8', '8 контуров', 650, 450, 100),
    f('o10', '10 контуров', 750, 450, 100),
  ],
};

export const formsOf = (type: string): DeviceForm[] => DEVICE_FORMS[type] ?? [];
/** Вид точки; своего нет — первый (электрический полотенцесушитель прежних проектов узнаётся по подключению). */
export const formOf = (p: Pick<EngPoint, 'type'> & Partial<Pick<EngPoint, 'form' | 'connection'>>): DeviceForm | undefined => {
  const list = formsOf(p.type);
  return list.find((x) => x.id === p.form) ?? (p.type === 'towelRail' && p.connection === 'electric' ? list.find((x) => x.id === 'electric') : list[0]);
};
/** Сколько отводов у коллектора. */
export const outletsOf = (p: Pick<EngPoint, 'type' | 'form'>): number => Number(/^o(\d+)$/.exec(formOf(p)?.id ?? '')?.[1] ?? 4);

/** Прямоугольник вида спереди: x — от середины прибора, z — от его низа, мм. */
export interface FrontRect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** Трубы полотенцесушителя или секции радиатора. */
export function deviceFront(p: Pick<EngPoint, 'type'> & Partial<Pick<EngPoint, 'form' | 'portSide' | 'connection' | 'door'>>, w: number, h: number): FrontRect[] {
  const out: FrontRect[] = [];
  if (hasDoor(p.type)) {
    // створки дверцы
    const d = doorOf(p);
    const e = doorFrame(d);
    return leavesOf(d, e.side - w / 2, w / 2 - e.side).map((l) => ({ x0: l.x0, x1: l.x1, z0: e.end, z1: h - e.end }));
  }
  const add = (x0: number, x1: number, z0: number, z1: number) => out.push({ x0, x1, z0, z1 });
  const id = formOf(p)?.id;
  if (p.type === 'towelRail') {
    const bars = id === 'u' ? 2 : id === 'm' ? 4 : id === 'snake' ? Math.max(4, 2 * Math.round(h / 260)) : 0;
    if (bars) {
      // одна труба: чётное число колен — оба конца со стороны выводов
      const s = p.portSide === 'left' ? -1 : 1;
      const T = 14;
      const z = (i: number) => 30 + ((h - 60) * i) / (bars - 1);
      for (let i = 0; i < bars; i++) add(-w / 2, w / 2, z(i) - T, z(i) + T);
      for (let i = 0; i + 1 < bars; i++) {
        const x = (i % 2 ? s : -s) * (w / 2 - T);
        add(x - T, x + T, z(i) + T, z(i + 1) - T);
      }
      return out;
    }
    add(-w / 2, 28 - w / 2, 0, h);
    add(w / 2 - 28, w / 2, 0, h);
    const n = Math.max(3, Math.round((h - 100) / 140) + 1);
    for (let i = 0; i < n; i++) add(28 - w / 2, w / 2 - 28, 40 + (i * (h - 100)) / (n - 1), 60 + (i * (h - 100)) / (n - 1));
    return out;
  }
  if (p.type === 'radiator') {
    if (id === 'panel' || id === 'low') {
      add(-w / 2, w / 2, 0, h);
      return out;
    }
    const step = id === 'tube' ? 46 : id === 'vertical' ? 70 : 80;
    const gap = id === 'tube' ? 10 : id === 'vertical' ? 6 : 4;
    const n = Math.max(2, Math.round(w / step));
    for (let i = 0; i < n; i++) add(-w / 2 + (i * w) / n + gap, -w / 2 + ((i + 1) * w) / n - gap, 0, h);
  }
  return out;
}

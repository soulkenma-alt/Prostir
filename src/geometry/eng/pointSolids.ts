// Вид инженерных точек в 3D (22.12.2026): розетки, выключатели, выводы — настоящей формы и размера, а не цветным кубиком.
// Местные оси: x — вдоль стены, y — от стены в комнату, z — вверх от центра точки. Детали — призмы (контур в плане × высота),
// круг на лицевой стороне — ступеньками. Слои по y отличаются не меньше чем на 1 мм, чтобы грани не мерцали. Без React и Konva.
import { pointType, SYSTEM_COLORS, type PointType } from '../../model/engCatalog';
import { frameOf, frameSize, type FramedPoint, socketsOf, STD_FRAME } from '../../model/socketBlock';
import { devicePorts, type PortPoint } from './devicePorts';
import { bodyFrom, pointBody, type PointBody } from '../../model/pointLook';
import type { EngPoint, EngSystem, SocketFrame, SocketModule } from '../../model/types';

export interface PointPart {
  poly: { x: number; y: number }[];
  z0: number;
  z1: number;
  color: string;
  noEdges?: boolean;
}

const WHITE = '#f7f7f5';
const INSERT = '#e6e8ea';
const CUP = '#cfd3d7';
const HOLE = '#2b2f36';
const METAL = '#a9b0b8';

const rect = (x0: number, x1: number, y0: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

class Parts {
  out: PointPart[] = [];
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: string, noEdges = false) {
    this.out.push({ poly: rect(x0, x1, y0, y1), z0, z1, color, ...(noEdges ? { noEdges } : {}) });
  }
  /** Круг на лицевой стороне — полосами. */
  disc(cx: number, cz: number, r: number, y0: number, y1: number, color: string, n = 16) {
    for (let k = 0; k < n; k++) {
      const a = -r + (2 * r * k) / n;
      const b = -r + (2 * r * (k + 1)) / n;
      const m = (a + b) / 2;
      const h = Math.sqrt(r * r - m * m);
      this.box(cx - h, cx + h, y0, y1, cz + a, cz + b, color, true);
    }
  }
  /** Круглая деталь под потолком или на полу; середина — (cx, cy). */
  round(r: number, z0: number, z1: number, color: string, cx = 0, cy = 0) {
    this.out.push({ poly: Array.from({ length: 24 }, (_, i) => ({ x: cx + r * Math.cos((i * Math.PI) / 12), y: cy + r * Math.sin((i * Math.PI) / 12) })), z0, z1, color });
  }
}

/** Рамка на n постов: центры постов по порядку. */
function plate(b: Parts, n: number, vertical = false, f: SocketFrame = STD_FRAME): { x: number; z: number }[] {
  const { width, height } = frameSize(n, vertical, f);
  b.box(-width / 2, width / 2, 0, 9, -height / 2, height / 2, WHITE);
  return Array.from({ length: n }, (_, i) => {
    const k = (i - (n - 1) / 2) * f.step;
    return vertical ? { x: 0, z: -k } : { x: k, z: 0 };
  });
}

function module(b: Parts, cx: number, cz: number, kind: SocketModule) {
  if (kind === 'switch1' || kind === 'switch2' || kind === 'switchPass' || kind === 'master') {
    // клавиши; у проходного — риска-метка внизу
    if (kind === 'switch2') for (const s of [-1, 1]) b.box(cx + (s > 0 ? 1 : -28), cx + (s > 0 ? 28 : -1), 9, 13, cz - 28, cz + 28, INSERT);
    else b.box(cx - 28, cx + 28, 9, 13, cz - 28, cz + 28, INSERT);
    if (kind === 'master') b.disc(cx, cz + 16, 4, 13, 14.2, SYSTEM_COLORS.power, 10);
    if (kind === 'switchPass') b.box(cx - 6, cx + 6, 13, 14.2, cz - 22, cz - 20, HOLE, true);
    return;
  }
  if (kind === 'dimmer') {
    b.disc(cx, cz, 19, 9, 22, INSERT);
    b.box(cx - 1.5, cx + 1.5, 22, 23.5, cz + 6, cz + 17, HOLE, true);
    return;
  }
  b.box(cx - 28, cx + 28, 9, 11, cz - 28, cz + 28, INSERT);
  if (kind === 'power') {
    // стакан, два отверстия и скобы заземления сверху и снизу
    b.disc(cx, cz, 20, 11, 12.2, CUP);
    for (const s of [-1, 1]) {
      b.disc(cx + s * 9.5, cz, 2.8, 12.2, 13.4, HOLE, 6);
      b.box(cx - 3, cx + 3, 12.2, 13.8, cz + s * 17.5 - 2.5, cz + s * 17.5 + 2.5, METAL, true);
    }
  } else if (kind === 'usb') {
    for (const s of [-1, 1]) b.box(cx + s * 9 - 3, cx + s * 9 + 3, 11, 12.2, cz - 7, cz + 7, HOLE, true);
  } else if (kind === 'tv') {
    b.disc(cx, cz, 7, 11, 12.2, METAL, 10);
    b.disc(cx, cz, 3.5, 12.2, 13.4, HOLE, 6);
  } else if (kind === 'lan') {
    // гнездо RJ45: окно с вырезом под защёлку
    b.box(cx - 10, cx + 10, 11, 12.2, cz - 10, cz + 10, WHITE);
    b.box(cx - 6.5, cx + 6.5, 12.2, 13.4, cz - 4, cz + 5, HOLE, true);
    b.box(cx - 3, cx + 3, 12.2, 13.4, cz - 6.5, cz - 4, HOLE, true);
  }
}

/** Крупный прибор: габарит — как на плане (`pointBody`), детали — чтобы узнавался. */
function device(b: Parts, t: PointType, k: PointBody, y0: number, color: string): PointPart[] {
  const [x0, x1, y1, z0, z1] = [-k.w / 2, k.w / 2, y0 + k.d, k.z0, k.z0 + k.h];
  if (t.symbol === 'radiator') {
    // секции по 80 мм между верхним и нижним коллекторами
    const n = Math.max(2, Math.round(k.w / 80));
    const s = k.w / n;
    for (let i = 0; i < n; i++) b.box(x0 + i * s + 4, x0 + (i + 1) * s - 4, y0, y1, z0, z1, WHITE);
    for (const z of [z0 + 25, z1 - 55]) b.box(x0 + 4, x1 - 4, y0 + 25, y1 - 25, z, z + 30, '#e4e6e8', true);
    return b.out;
  }
  if (t.symbol === 'convector') {
    b.box(x0, x1, y0, y1, z0, z1 - 4, INSERT);
    const n = Math.max(4, Math.round(k.w / 40));
    for (let i = 0; i < n; i++) b.box(x0 + (k.w * (i + 0.3)) / n, x0 + (k.w * (i + 0.7)) / n, y0 + 20, y1 - 20, z1 - 4, z1, '#7b838c', true);
    return b.out;
  }
  if (t.symbol === 'towelRail') {
    // лесенка: две стойки и перекладины
    for (const x of [x0, x1 - 28]) b.box(x, x + 28, y0 + 26, y0 + 54, z0, z1, METAL);
    for (let i = 0; i < 6; i++) b.box(x0 + 28, x1 - 28, y0 + 30, y0 + 50, z0 + 40 + (i * (k.h - 100)) / 5, z0 + 60 + (i * (k.h - 100)) / 5, METAL);
    return b.out;
  }
  if (t.symbol === 'boiler') {
    b.round(k.w / 2, z0, z1, WHITE, 0, y0 + k.d / 2);
    b.box(-90, -70, y0 + k.d / 2 - 10, y0 + k.d / 2 + 10, z0 - 70, z0, SYSTEM_COLORS.hot);
    b.box(70, 90, y0 + k.d / 2 - 10, y0 + k.d / 2 + 10, z0 - 70, z0, SYSTEM_COLORS.cold);
    return b.out;
  }
  if (t.symbol === 'ac') {
    b.box(x0, x1, y0, y1, z0 + 40, z1, WHITE);
    b.box(x0 + 15, x1 - 15, y0, y1 - 30, z0, z0 + 40, '#8b939c');
    return b.out;
  }
  if (t.symbol === 'manifold') {
    // шкаф не рисуем: труба с отводами
    b.box(x0, x1, y0 + 25, y0 + 65, z1 - 60, z1 - 20, color);
    for (const s of [-0.36, -0.12, 0.12, 0.36]) {
      b.box(s * k.w - 9, s * k.w + 9, y0 + 36, y0 + 54, z0, z1 - 60, color);
      b.box(s * k.w - 16, s * k.w + 16, y0 + 65, y1, z1 - 56, z1 - 24, METAL);
    }
    return b.out;
  }
  // щит: корпус, дверца с окошком, замок; на электрощите — ряд автоматов за окошком
  b.box(x0, x1, y0, y1 - 5, z0, z1, WHITE);
  b.box(x0 + 20, x1 - 20, y1 - 5, y1, z0 + 25, z1 - 25, INSERT);
  b.box(x1 - 40, x1 - 32, y1, y1 + 10, -25, 25, HOLE);
  if (t.symbol === 'panel') for (let i = 0; i < 8; i++) b.box(x0 + 50 + i * 28, x0 + 74 + i * 28, y1, y1 + 2, 40, 110, i % 4 ? '#5d6772' : color, true);
  if (t.type === 'meterBox') {
    // окошко счётчика и под ним — вводной автомат
    b.box(-60, 60, y1, y1 + 2, z1 - 170, z1 - 70, HOLE, true);
    b.box(-18, 18, y1, y1 + 2, z0 + 60, z0 + 130, color, true);
  }
  return b.out;
}

/** Выводы радиатора и полотенцесушителя: патрубок от прибора, поворот в стену и розетка-накладка; у электрического — вывод кабеля. */
function pipesToWall(b: Parts, p: Omit<PortPoint, 'height'> & { height?: number }, y: number) {
  for (const q of devicePorts({ ...p, height: p.height ?? 1000 })) {
    const r = q.system === 'power' ? 5 : 9;
    const color = SYSTEM_COLORS[q.system];
    if (Math.abs(q.fx - q.x) > 1) b.box(Math.min(q.fx, q.x - r), Math.max(q.fx, q.x + r), y - r, y + r, q.z - r, q.z + r, color);
    else b.box(q.x - r, q.x + r, y - r, y + r, q.z - r, Math.max(q.fz, q.z + r), color);
    b.box(q.x - r, q.x + r, 0, y - r, q.z - r, q.z + r, color);
    b.disc(q.x, q.z, 26, 0, 5, METAL, 12);
  }
}

/** Толщина трассы в 3D, мм (радиус): труба — по диаметру вывода, кабель — тонкий. */
export function pipeRadius(system: EngSystem, ends: (EngPoint | undefined)[]): number {
  if (system === 'drain') return Math.max(25, ...ends.map((p) => (p ? (p.diameter ?? pointType(p.type)?.diameter ?? 0) / 2 : 0)));
  if (system === 'cold' || system === 'hot' || system === 'gas' || system === 'heat') return 11;
  return 6;
}

/** Ломаная трассы — отрезками трубы: горизонтальные — брусками, спуски — круглыми. */
export function pipeParts(path: { x: number; y: number; z: number }[], r: number): Omit<PointPart, 'color'>[] {
  const out: Omit<PointPart, 'color'>[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, c] = [path[i], path[i + 1]];
    const l = Math.hypot(c.x - a.x, c.y - a.y);
    if (l < 1) {
      if (Math.abs(a.z - c.z) < 1) continue;
      out.push({
        poly: Array.from({ length: 10 }, (_, k) => ({ x: a.x + r * Math.cos((k * Math.PI) / 5), y: a.y + r * Math.sin((k * Math.PI) / 5) })),
        z0: Math.min(a.z, c.z),
        z1: Math.max(a.z, c.z),
      });
      continue;
    }
    // на изломах отрезки заходят друг в друга на радиус
    const [ux, uy] = [((c.x - a.x) / l) * r, ((c.y - a.y) / l) * r];
    out.push({
      poly: [
        { x: a.x - ux - uy, y: a.y - uy + ux },
        { x: c.x + ux - uy, y: c.y + uy + ux },
        { x: c.x + ux + uy, y: c.y + uy - ux },
        { x: a.x - ux + uy, y: a.y - uy - ux },
      ],
      z0: a.z - r * 0.9,
      z1: a.z + r * 0.9,
    });
  }
  return out;
}

/** Детали точки; пусто — своего вида нет (тогда — маленькая метка цвета системы). */
export function pointParts(
  t: PointType,
  p: FramedPoint & Partial<Pick<EngPoint, 'size' | 'recess' | 'height' | 'connection' | 'portSide'>> & { host?: unknown } = { type: t.type, host: true },
  H = 2700,
): PointPart[] {
  const b = new Parts();
  const color = SYSTEM_COLORS[t.system];
  const mods = socketsOf(p);
  if (mods) {
    const f = frameOf(p);
    // механизм — под размер рамки: у маленькой меньше, у большой больше
    const k = Math.min(Math.min(f.w, f.h) / STD_FRAME.w, mods.length > 1 ? f.step / STD_FRAME.step : Infinity);
    plate(b, mods.length, p.socketsVertical, f).forEach((c, i) => {
      const one = new Parts();
      module(one, 0, 0, mods[i]);
      b.out.push(...one.out.map((q) => ({ ...q, poly: q.poly.map((v) => ({ x: c.x + v.x * k, y: v.y })), z0: c.z + q.z0 * k, z1: c.z + q.z1 * k })));
    });
    // влагозащищённая — с откинутой вверх крышкой
    if (t.type === 'socketIP') b.box(-34, 34, 9, 50, 34, 39, CUP);
    return b.out;
  }
  const body = pointBody({ type: t.type, size: p.size, recess: p.recess });
  if (body) {
    device(b, t, body, bodyFrom(body, !!p.host), color);
    if (p.host) pipesToWall(b, p, bodyFrom(body, true) + body.d / 2);
    return b.out;
  }
  switch (t.symbol) {
    case 'socketPower':
      b.box(-frameOf(p).w / 2, frameOf(p).w / 2, 0, 32, -frameOf(p).h / 2, frameOf(p).h / 2, WHITE);
      b.disc(0, 0, 32, 32, 33.5, CUP);
      for (const [x, z] of [
        [-13, -7],
        [13, -7],
        [0, 14],
      ])
        b.disc(x, z, 4.5, 33.5, 35, HOLE, 6);
      return b.out;
    case 'thermostat':
      plate(b, 1);
      b.box(-30, 30, 9, 14, -30, 30, INSERT);
      b.box(-22, 22, 14, 15.5, -8, 22, HOLE, true);
      return b.out;
    case 'lowSocket':
      // домофон
      b.box(-60, 60, 0, 25, -90, 90, WHITE);
      b.box(-48, 48, 25, 26.5, 0, 75, HOLE, true);
      return b.out;
    case 'output':
      // вывод кабеля: круглая крышка и хвост кабеля
      b.disc(0, 0, 38, 0, 6, WHITE);
      b.disc(0, 0, 6, 6, 60, HOLE, 6);
      return b.out;
    case 'junction':
      b.disc(0, 0, 42, 0, 8, WHITE);
      return b.out;
    case 'vent':
      // решётка канала
      b.box(-100, 100, 0, 8, -100, 100, WHITE);
      for (let k = -3; k <= 3; k++) b.box(-84, 84, 8, 9.5, k * 24 - 5, k * 24 + 5, HOLE, true);
      return b.out;
    case 'meter':
      if (t.type === 'meterPower') {
        // электросчётчик: прямоугольный корпус, экран и крышка клемм
        b.box(-65, 65, 0, 60, -85, 85, WHITE);
        b.box(-45, 45, 60, 62, 20, 60, HOLE, true);
        b.box(-60, 60, 60, 66, -80, -40, INSERT, true);
        return b.out;
      }
      if (t.type === 'gasMeter') {
        // газовый: корпус коробкой, два патрубка сверху, счётное окошко
        b.box(-100, 100, 20, 160, -110, 90, WHITE);
        for (const x of [-55, 55]) b.round(14, 90, 130, color, x, 90);
        b.box(-50, 50, 160, 162, 20, 55, HOLE, true);
        return b.out;
      }
      // водяной: корпус с циферблатом на трубе
      b.box(-95, 95, 24, 46, -11, 11, color);
      b.disc(0, 0, 42, 20, 78, WHITE);
      b.box(-24, 24, 78, 79.5, 2, 18, HOLE, true);
      return b.out;
    case 'filter':
      b.box(-60, 60, 15, 55, 60, 95, color);
      b.round(38, -150, 60, '#dfe9f2', 0, 40);
      return b.out;
    case 'valve':
      // кран: труба и рычаг
      b.disc(0, 0, 13, 0, 55, METAL, 10);
      b.box(-18, 18, 20, 50, -18, 18, METAL);
      b.box(-8, 62, 52, 60, -7, 7, color);
      return b.out;
    case 'mixer':
      // настенный смеситель: подводы горячей и холодной, корпус, излив
      b.disc(-75, 0, 26, 0, 12, SYSTEM_COLORS.hot);
      b.disc(75, 0, 26, 0, 12, SYSTEM_COLORS.cold);
      b.box(-95, 95, 25, 60, -18, 18, METAL);
      b.box(-14, 14, 60, 210, -14, 4, METAL);
      b.box(-9, 9, 40, 90, 18, 34, METAL);
      return b.out;
    case 'riser':
      // стояк — труба от пола до потолка
      b.round(t.system === 'drain' ? 55 : 16, 0, H, color);
      return b.out;
    case 'floorDrain':
      b.box(-60, 60, -60, 60, 0, 6, METAL);
      for (let k = -2; k <= 2; k++) b.box(-44, 44, k * 18 - 3, k * 18 + 3, 6, 7.5, HOLE, true);
      return b.out;
    case 'lightCeiling':
      b.round(170, -60, 0, '#fffbe8');
      return b.out;
    case 'lightPendant':
      b.round(45, -20, 0, METAL);
      b.round(4, -500, -20, HOLE);
      b.round(150, -650, -500, '#fff3cf');
      return b.out;
    case 'lightSpot':
      b.round(42, -8, 0, WHITE);
      b.round(28, -10, -8, '#fff3cf');
      return b.out;
    case 'lightWall':
      if (t.type === 'lightStrip') {
        b.box(-300, 300, 0, 14, -7, 7, '#fff3cf');
        return b.out;
      }
      b.box(-40, 40, 0, 20, -40, 40, METAL);
      b.box(-60, 60, 20, 130, -80, 80, '#fff3cf');
      return b.out;
    case 'fan':
      b.box(-75, 75, 0, 25, -75, 75, WHITE);
      b.disc(0, 0, 55, 25, 27, CUP, 20);
      return b.out;
    case 'water': {
      if (t.mount !== 'wall') {
        // выпуск из пола
        b.round((t.diameter ?? 50) / 2 + 12, 0, 5, METAL);
        b.round((t.diameter ?? 50) / 2, 5, 60, color);
        return b.out;
      }
      const r = t.diameter && t.diameter >= 40 ? t.diameter / 2 : 11;
      b.disc(0, 0, r + 9, 0, 5, METAL);
      b.disc(0, 0, r, 5, 45, color, 12);
      return b.out;
    }
    default:
      break;
  }
  return [];
}

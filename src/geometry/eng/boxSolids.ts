// Щиты, шкафы счётчиков и люки в 3D (23.12.2026): закрытые — корпус с дверцей, открытые — видно, что внутри.
// Оси те же, что в pointSolids: x — вдоль стены, y — от стены в комнату, z — от высоты точки.
import { SYSTEM_COLORS } from '../../model/engCatalog';
import type { PointBody } from '../../model/pointLook';
import { doorFrame, doorOf, leafAt, leavesOf } from './boxDoor';
import { outletsOf } from './deviceForms';
import { devicePorts, type DevicePort, type PortPoint } from './devicePorts';
import { HOLE, INSERT, METAL, Parts, WHITE } from './solidKit';

export interface BoxOpen {
  /** Угол открытой дверцы, °; 0 — закрыта. */
  deg: number;
  /** Без дверец — видно наполнение. */
  noDoors?: boolean;
}

/** Толщина стенки корпуса и дверцы, мм. */
const T = 12;
const LEAF = 8;
const DARK = '#6f7780';

export function boxParts(b: Parts, p: Omit<PortPoint, 'height'> & { height?: number }, k: PointBody, y0: number, o: BoxOpen): void {
  const d = doorOf(p);
  const [x0, x1, z0, z1] = [-k.w / 2, k.w / 2, k.z0, k.z0 + k.h];
  // скрытая — вровень с отделкой стены, а не выступает рамкой
  const front = d.kind === 'hidden' && y0 < 0 ? Math.min(5, y0 + k.d) : y0 + k.d;
  const fr = doorFrame(d);
  const opened = o.deg > 0 || !!o.noDoors;
  if (!opened) b.box(x0, x1, y0, front - LEAF, z0, z1, WHITE);
  else {
    b.box(x0, x1, y0, y0 + 6, z0, z1, INSERT);
    b.box(x0, x0 + T, y0 + 6, front - LEAF, z0, z1, WHITE);
    b.box(x1 - T, x1, y0 + 6, front - LEAF, z0, z1, WHITE);
    b.box(x0 + T, x1 - T, y0 + 6, front - LEAF, z0, z0 + T, WHITE);
    b.box(x0 + T, x1 - T, y0 + 6, front - LEAF, z1 - T, z1, WHITE);
    inside(b, p, { x0: x0 + T, x1: x1 - T, y0: y0 + 6, y1: front - LEAF - 4, z0: z0 + T, z1: z1 - T });
  }
  // рамка вокруг дверцы
  if (d.kind !== 'hidden') {
    for (const [a, c] of [
      [x0, x0 + fr.side],
      [x1 - fr.side, x1],
    ])
      b.box(a, c, front - LEAF, front - 2, z0, z1, WHITE);
    for (const [a, c] of [
      [z0, z0 + fr.end],
      [z1 - fr.end, z1],
    ])
      b.box(x0 + fr.side, x1 - fr.side, front - LEAF, front - 2, a, c, WHITE);
  }
  if (o.noDoors) return;
  for (const l of leavesOf(d, x0 + fr.side + 1, x1 - fr.side - 1)) {
    const at = leafAt(l, front, o.deg);
    const w = l.x1 - l.x0;
    const plate = (r0: number, r1: number, a: number, c: number, za: number, zb: number, color: string, extra: { wall?: boolean; noEdges?: boolean } = {}) =>
      b.out.push({ poly: [at(r0, a), at(r1, a), at(r1, c), at(r0, c)], z0: za, z1: zb, color, ...extra });
    plate(0, w, 0, LEAF, z0 + fr.end + 1, z1 - fr.end - 1, INSERT, d.kind === 'hidden' ? { wall: true } : {});
    if (d.kind === 'handle') plate(w - 20, w - 12, -10, 0, -25, 25, HOLE);
    // окошки на дверце щитов — у одной створки, скрытую не портят
    if (d.kind === 'hidden' || d.leaves === 2) continue;
    const mid = w / 2;
    if (p.type === 'panel') {
      const n = Math.min(8, Math.floor((w - 60) / 28));
      for (let i = 0; i < n; i++) plate(30 + i * 28, 54 + i * 28, -2, 0, 40, 110, i % 4 ? '#5d6772' : SYSTEM_COLORS.power, { noEdges: true });
    }
    if (p.type === 'meterBox') plate(mid - 60, mid + 60, -2, 0, z1 - 170, z1 - 70, HOLE, { noEdges: true });
  }
}

interface Room {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

/** Что внутри: счётчики на трубах, автоматы на рейках, коллектор; у люка — труба с краном в глубине. */
function inside(b: Parts, p: Omit<PortPoint, 'height'> & { height?: number }, r: Room): void {
  const [w, h, deep] = [r.x1 - r.x0, r.z1 - r.z0, r.y1 - r.y0];
  if (deep < 20) return;
  const cy = r.y0 + Math.min(deep / 2, 45);
  if (p.type === 'panel' || p.type === 'meterBox') {
    let top = r.z1 - 25;
    if (p.type === 'meterBox') {
      // счётчик сверху, под ним — автоматы
      const mw = Math.min(130, w - 30);
      const mh = Math.min(170, h * 0.5);
      b.box(-mw / 2, mw / 2, r.y0, r.y0 + Math.min(60, deep - 8), top - mh, top, WHITE);
      b.box(-mw / 2 + 18, mw / 2 - 18, r.y0 + Math.min(60, deep - 8), r.y0 + Math.min(62, deep - 6), top - mh * 0.45, top - mh * 0.2, HOLE, true);
      top -= mh + 20;
    }
    const rows = Math.max(1, Math.floor((top - r.z0 - 10) / 125));
    const n = Math.floor((w - 30) / 18);
    for (let i = 0; i < rows; i++) {
      const z = top - 45 - i * 125;
      if (z - 45 < r.z0) break;
      b.box(r.x0 + 6, r.x1 - 6, r.y0, r.y0 + 8, z - 17, z + 17, METAL, true);
      for (let m = 0; m < n; m++) {
        const a = (m - n / 2) * 18;
        b.box(a + 0.7, a + 17.3, r.y0 + 8, r.y0 + Math.min(55, deep - 6), z - 42, z + 42, WHITE);
        b.box(a + 5, a + 13, r.y0 + Math.min(55, deep - 6), r.y0 + Math.min(62, deep - 2), z - 9, z + 9, i === 0 && m < 2 ? SYSTEM_COLORS.power : DARK, true);
      }
    }
    return;
  }
  if (p.type === 'lvPanel') {
    // роутер, патч-панель и блок питания
    b.box(r.x0 + 25, r.x1 - 25, r.y0, r.y0 + Math.min(35, deep - 5), r.z1 - 95, r.z1 - 55, HOLE);
    for (let i = 0; i < 5; i++) b.box(r.x0 + 40 + i * 14, r.x0 + 46 + i * 14, r.y0 + Math.min(35, deep - 5), r.y0 + Math.min(36.5, deep - 3), r.z1 - 78, r.z1 - 72, '#55c27a', true);
    const z = (r.z0 + r.z1) / 2 - 10;
    b.box(r.x0 + 25, r.x1 - 25, r.y0, r.y0 + Math.min(30, deep - 5), z - 22, z + 22, METAL);
    const n = Math.max(4, Math.floor((w - 70) / 22));
    for (let i = 0; i < n; i++) {
      const x = r.x0 + 35 + (i * (w - 70)) / n;
      b.box(x, x + 12, r.y0 + Math.min(30, deep - 5), r.y0 + Math.min(31.5, deep - 3), z - 7, z + 7, HOLE, true);
    }
    b.box(-45, 45, r.y0, r.y0 + Math.min(30, deep - 5), r.z0 + 15, r.z0 + 60, WHITE);
    return;
  }
  if (p.type === 'hatch') {
    // за люком — стояк с краном
    const x = r.x0 + w * 0.35;
    const y = r.y0 + Math.min(30, deep / 2);
    b.pipe(x, y, r.z0, r.z1, 13, SYSTEM_COLORS.cold);
    valve(b, x, y, (r.z0 + r.z1) / 2, SYSTEM_COLORS.cold);
    if (w > 220) b.pipe(r.x0 + w * 0.68, y, r.z0, r.z1, 13, SYSTEM_COLORS.hot);
    return;
  }
  // вода и газ: ввод — кран — счётчик — выход, каждая пара своей петлёй
  const ports = devicePorts({ ...p, height: p.height ?? 1000 });
  for (let i = 0; i + 1 < ports.length; i += 2) meterLoop(b, ports[i], ports[i + 1], r, cy, p.type === 'gasBox');
  if (p.type === 'waterBox' && p.form === 'manifold') {
    const n = Math.max(4, outletsOf(p));
    for (const [z, c] of [
      [r.z1 - 60, SYSTEM_COLORS.cold],
      [r.z1 - 170, SYSTEM_COLORS.hot],
    ] as const) {
      b.tube(r.x0 + 30, r.x1 - 30, cy, z, 15, c);
      for (let i = 0; i < n; i++) {
        const x = r.x0 + 30 + ((i + 0.5) * (w - 60)) / n;
        b.pipe(x, cy, z - 60, z, 9, c);
        b.box(x - 10, x + 10, cy - 10, cy + 10, z - 42, z - 24, METAL, true);
      }
    }
  }
}

/** Кран на вертикальной трубе. */
function valve(b: Parts, x: number, y: number, z: number, color: string): void {
  b.pipe(x, y, z - 18, z + 18, 17, METAL);
  b.box(x - 6, x + 34, y + 17, y + 23, z - 6, z + 6, color);
}

function meterLoop(b: Parts, a: DevicePort, c: DevicePort, r: Room, cy: number, gas: boolean): void {
  const color = SYSTEM_COLORS[a.system];
  const R = gas ? 12 : 10;
  const into = (x: number) => Math.max(r.x0 + R, Math.min(r.x1 - R, x));
  const [xa, xc] = [into(a.fx), into(c.fx)];
  const zOf = (z: number) => Math.max(r.z0, Math.min(r.z1, z));
  const side = Math.abs(a.fz - c.fz) < 1 && Math.sign(a.fx) !== Math.sign(c.fx) && a.fz > r.z0 && a.fz < r.z1;
  const h = r.z1 - r.z0;
  const low = zOf(a.fz) < (r.z0 + r.z1) / 2;
  const same = low === zOf(c.fz) < (r.z0 + r.z1) / 2;
  // насквозь — прямо; оба конца снизу — петля в нижней части, оба сверху — в верхней
  const zc = side ? a.fz : same ? (low ? r.z0 + h * (gas ? 0.6 : 0.5) : r.z1 - h * (gas ? 0.6 : 0.5)) : (r.z0 + r.z1) / 2;
  if (!side) for (const [x, z] of [[xa, a.fz] as const, [xc, c.fz] as const]) b.pipe(x, cy, zOf(z), zc, R, color);
  b.tube(xa, xc, cy, zc, R, color);
  if (!side) for (const x of [xa, xc]) b.joint(x, cy, zc, R * 1.15, color);
  const front = Math.min(r.y1, cy + (gas ? 80 : 38));
  if (gas) {
    // газовый счётчик висит на двух патрубках
    const [gw, gh] = [Math.min(190, r.x1 - r.x0 - 20), Math.min(180, h * 0.62)];
    const z1 = low && same ? zc - 25 : zc - 10;
    b.box(-gw / 2, gw / 2, r.y0 + 4, front, Math.max(r.z0 + 4, z1 - gh), z1, WHITE);
    b.box(-gw * 0.28, gw * 0.28, front, front + 2, z1 - gh * 0.42, z1 - gh * 0.2, HOLE, true);
    return;
  }
  // счётчик — на вводе, кран — перед ним
  const [mx, mz] = side ? [(xa + xc) / 2, zc] : [xa, (zOf(a.fz) + zc) / 2 + Math.sign(zc - zOf(a.fz)) * h * 0.08];
  b.disc(mx, mz, 33, cy - 12, front, WHITE);
  b.disc(mx, mz, 24, front, front + 1.5, color, 12);
  b.box(mx - 15, mx + 15, front + 1.5, front + 3, mz - 5, mz + 7, HOLE, true);
  if (!side) for (const [x, z] of [[xa, zOf(a.fz)] as const, [xc, zOf(c.fz)] as const]) valve(b, x, cy, z + Math.sign(zc - z) * Math.min(45, h * 0.12), color);
}

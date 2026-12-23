// Узнаваемый вид в 3D для техники и мебели без конструктора (не корпусной): стиральная машина с круглым люком, плита с конфорками,
// диван с подлокотниками и подушками, стол на ножках, кровать с изголовьем, ванна с чашей, унитаз… Только 3D: на плане и в проверках
// предмет — по-прежнему габарит Ш×Г×В. Детали — в осях предмета (x — ширина, y — к фасаду, спинка на −depth/2), z — от низа предмета.
// Без React и Konva.
import type { FurnitureItem, Point } from '../../model/types';
import { catalogEntry } from '../../model/catalog';
import { openMicrowave, openStoveOven, porthole } from './applianceDoors';
import { applianceBase } from '../../model/appliance';
import { defaultSinkObject, hobZoneSpots, hobZonesOf, sinkBowls, sinkOutline, sinkWingRect } from '../../model/kitchenAppliance';

/** Толщина бортика мойки-объекта (как SINK_RIM в counterSeat). */
const SINK_RIM_T = 12;

export interface ItemPart {
  /** Ключ детали (для выбора; «handle»/«tap» — выступающая мелочь, может выходить за габарит). */
  key: string;
  poly: Point[];
  holes?: Point[][];
  z0: number;
  z1: number;
  color: string;
  opacity?: number;
  /** Без рёбер в 3D (круг ступеньками). */
  noEdges?: boolean;
  /** Материал (рисунок и глянец в 3D). */
  material?: string;
  /** На плане не рисовать (мелочь под другими деталями). */
  noPlan?: boolean;
}

export interface ItemLine {
  pts: { x: number; y: number; z: number }[];
  color: string;
  closed?: boolean;
}

export interface ItemSolid {
  parts: ItemPart[];
  lines: ItemLine[];
}

const C = {
  white: '#f3f4f2',
  enamel: '#f7f7f5',
  ceramic: '#fbfbfa',
  steel: '#c4c8cd',
  steelDark: '#9aa0a6',
  dark: '#2a2d31',
  glass: '#1d2025',
  plinth: '#55595f',
  wood: '#b9a07a', // как столешница по умолчанию
  woodLight: '#d2b994',
  fabric: '#8793a6',
  fabricLight: '#a3aec0',
  linen: '#eef0f2',
  blanket: '#8fa3c0',
  pillow: '#fafafa',
  chrome: '#cdd1d6',
};

export const rectPts = (x0: number, x1: number, y0: number, y1: number): Point[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

export function ellipsePts(cx: number, cy: number, rx: number, ry: number, n = 28): Point[] {
  const out: Point[] = [];
  for (let k = 0; k < n; k++) {
    const a = (2 * Math.PI * k) / n;
    out.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
  }
  return out;
}

/** Прямоугольник со скруглёнными углами (r ограничен половиной меньшей стороны). */
export function roundRectPts(x0: number, x1: number, y0: number, y1: number, r: number, n = 6): Point[] {
  const rr = Math.max(0, Math.min(r, (x1 - x0) / 2 - 0.5, (y1 - y0) / 2 - 0.5));
  if (rr < 1) return rectPts(x0, x1, y0, y1);
  const out: Point[] = [];
  const corner = (cx: number, cy: number, a0: number) => {
    for (let k = 0; k <= n; k++) {
      const a = a0 + (Math.PI / 2) * (k / n);
      out.push({ x: cx + rr * Math.cos(a), y: cy + rr * Math.sin(a) });
    }
  };
  corner(x1 - rr, y0 + rr, -Math.PI / 2);
  corner(x1 - rr, y1 - rr, 0);
  corner(x0 + rr, y1 - rr, Math.PI / 2);
  corner(x0 + rr, y0 + rr, Math.PI);
  return out;
}

export class Builder {
  parts: ItemPart[] = [];
  lines: ItemLine[] = [];
  box(key: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: string, opacity?: number) {
    if (x1 - x0 > 0.5 && y1 - y0 > 0.5 && z1 - z0 > 0.5)
      this.parts.push({
        key,
        poly: rectPts(x0, x1, y0, y1),
        z0,
        z1,
        color,
        ...(opacity !== undefined ? { opacity } : {}),
      });
  }
  poly(key: string, poly: Point[], z0: number, z1: number, color: string, holes?: Point[][]) {
    if (z1 - z0 > 0.5)
      this.parts.push({
        key,
        poly,
        ...(holes ? { holes } : {}),
        z0,
        z1,
        color,
      });
  }
  /** Круг на фасаде (плоскость y): ступеньками по высоте — призмы только вертикальные. */
  discFront(key: string, cx: number, cz: number, r: number, y0: number, y1: number, color: string, step = 6) {
    for (let z = cz - r; z < cz + r - 0.5; z += step) {
      const zm = Math.min(z + step, cz + r);
      const zc = (z + zm) / 2 - cz;
      const half = Math.sqrt(Math.max(0, r * r - zc * zc));
      if (half > 0.5) this.parts.push({ key, poly: rectPts(cx - half, cx + half, y0, y1), z0: z, z1: zm, color, noEdges: true });
    }
  }
  circleFront(cx: number, cz: number, r: number, y: number, color: string) {
    const pts = [];
    for (let k = 0; k < 32; k++) {
      const a = (2 * Math.PI * k) / 32;
      pts.push({ x: cx + r * Math.cos(a), y, z: cz + r * Math.sin(a) });
    }
    this.lines.push({ pts, color, closed: true });
  }
  circleTop(cx: number, cy: number, r: number, z: number, color: string) {
    this.lines.push({
      pts: ellipsePts(cx, cy, r, r, 32).map((p) => ({ ...p, z })),
      color,
      closed: true,
    });
  }
  /** Ножки по углам (квадратные, со сдвигом inset от краёв). */
  legs(x0: number, x1: number, y0: number, y1: number, s: number, inset: number, z0: number, z1: number, color: string) {
    for (const x of [x0 + inset, x1 - inset - s]) for (const y of [y0 + inset, y1 - inset - s]) this.box('leg', x, x + s, y, y + s, z0, z1, color);
  }
}

/** Детали предмета в 3D; null — рисовать простым габаритом. open — дверь техники открыта («Открыть дверцы»: встроенная посудомойка). */
export function itemSolid(f: FurnitureItem, opts: { open?: boolean } = {}): ItemSolid | null {
  const sym = catalogEntry(f.type)?.symbol;
  if (!sym) return null;
  const W = f.width;
  const D = f.depth;
  const H = f.height;
  const xL = -W / 2;
  const xR = W / 2;
  const yB = -D / 2;
  const yF = D / 2;
  const b = new Builder();
  const base = applianceBase(f);
  // смесители (кухня, раковина, ванна) — основание, корпус, излив и рычаг; спинка — к стене
  if (f.type === 'plumbing.faucet' || f.type.startsWith('faucet.')) {
    const wallMount = f.type === 'faucet.bath';
    if (wallMount) {
      b.box('tap', xL + 20, xR - 20, yB, yB + 40, H / 2 - 30, H / 2 + 30, C.chrome);
      b.box('tap', -15, 15, yB + 40, yF - 10, H / 2 - 15, H / 2 + 15, C.chrome);
      b.box('tap', -25, 25, yB + 30, yB + 60, H / 2 + 30, H, C.chrome);
    } else {
      const r = Math.min(W, 60) / 2;
      b.box('tap', -r, r, yB, yB + 2 * r, 0, 30, C.chrome);
      b.box('tap', -r * 0.6, r * 0.6, yB + r * 0.4, yB + r * 1.6, 30, H - 30, C.chrome);
      b.box('tap', -r * 0.45, r * 0.45, yB + r * 0.4, yF, H - 40, H - 15, C.chrome);
      b.box('tap', -6, 6, yB, yB + r, H - 30, H, C.chrome);
    }
    return b;
  }
  switch (sym) {
    case 'washer':
    case 'dryer': {
      // корпус, панель управления сверху, круглый люк: хромированное кольцо и тёмное стекло
      b.box('body', xL, xR, yB, yF - 10, 0, H, C.white);
      b.box('panel', xL, xR, yF - 10, yF, H - 120, H, C.white);
      b.box('display', xL + W * 0.42, xL + W * 0.66, yF - 10, yF + 1, H - 95, H - 45, C.dark);
      b.box('handle', xL + 50, xL + 100, yF, yF + 15, H - 95, H - 45, C.steel);
      b.box('front', xL, xR, yF - 10, yF, 0, H - 125, C.white);
      const r = Math.min(W * 0.34, (H - 125) * 0.4, 230);
      const cz = (H - 125) / 2 + 10;
      porthole(b, r, cz, yF, sym === 'dryer' ? 0.62 : 0.72, !!opts.open);
      return b;
    }
    case 'dishwasher': {
      if (base?.installation === 'built-in') return builtInDishwasher(b, W, D, H, !!opts.open);
      if (opts.open) {
        // та же машина, но корпус и дверца — белые
        builtInDishwasher(b, W, D, H, true);
        for (const p of b.parts) if (p.key === 'body' || p.key === 'top' || p.key === 'door') p.color = C.white;
        return b;
      }
      b.box('body', xL, xR, yB, yF - 20, 80, H, C.white);
      b.box('plinth', xL, xR, yB, yF - 60, 0, 80, C.plinth);
      b.box('door', xL, xR, yF - 20, yF, 80, H - 90, C.enamel);
      b.box('panel', xL, xR, yF - 20, yF, H - 90, H, C.dark);
      b.box('handle', xL + W * 0.3, xR - W * 0.3, yF, yF + 25, H - 130, H - 110, C.steel);
      return b;
    }
    case 'stove': {
      // плита: цоколь, духовка со стеклом и ручкой, панель с ручками, стеклокерамика с конфорками
      b.box('plinth', xL, xR, yB, yF - 40, 0, 80, C.plinth);
      if (opts.open) {
        openStoveOven(b, xL, xR, yB, yF - 20, 80, H - 200);
        b.box('body', xL, xR, yB, yF - 20, H - 200, H - 30, C.white);
      } else {
        b.box('body', xL, xR, yB, yF - 20, 80, H - 30, C.white);
        b.box('oven', xL + 25, xR - 25, yF - 20, yF, 120, H - 200, C.glass);
        b.box('frame', xL, xR, yF - 20, yF - 2, 80, H - 200, C.white);
        b.box('handle', xL + 70, xR - 70, yF, yF + 30, H - 235, H - 220, C.steel);
      }
      b.box('panel', xL, xR, yF - 20, yF, H - 190, H - 30, C.white);
      for (let k = 0; k < 4; k++) b.box('handle', xL + W * (0.2 + 0.2 * k) - 18, xL + W * (0.2 + 0.2 * k) + 18, yF, yF + 18, H - 128, H - 92, C.dark);
      b.box('top', xL, xR, yB, yF, H - 30, H, C.glass);
      burners(b, 0, 0, W, D, H + 0.5, '#7a4a3e', hobZonesOf(f));
      return b;
    }
    case 'hobInduction':
    case 'hobElectric': {
      b.box('body', xL + 20, xR - 20, yB + 20, yF - 20, 0, H - 6, C.plinth);
      b.box('glass', xL, xR, yB, yF, H - 6, H, C.glass);
      burners(b, 0, 0, W, D, H + 0.5, sym === 'hobInduction' ? '#8a9099' : '#7a4a3e', hobZonesOf(f));
      return b;
    }
    case 'microwave': {
      if (base?.installation === 'built-in') return null; // встроенная — отдельно (лицевая панель + корпус по нише)
      if (opts.open) {
        openMicrowave(b, W, H, yB, yF);
        return b;
      }
      b.box('body', xL, xR, yB, yF - 10, 0, H, C.white);
      b.box('window', xL + 25, xL + W * 0.7, yF - 10, yF, 35, H - 35, C.glass);
      b.box('frame', xL, xR, yF - 10, yF - 1, 0, H, C.white);
      b.box('panel', xL + W * 0.74, xR - 20, yF - 10, yF, 35, H - 35, '#d6d9de');
      return b;
    }
    case 'oven': {
      if (f.host) return null; // в нише шкафа — лицевая панель и корпус по нише
      b.box('body', xL + 15, xR - 15, yB, yF - 20, 0, H, C.steelDark);
      b.box('glass', xL, xR, yF - 20, yF, 0, H - 110, C.glass);
      b.box('panel', xL, xR, yF - 20, yF, H - 110, H, C.steel);
      b.box('handle', xL + 60, xR - 60, yF, yF + 30, H - 150, H - 135, C.steel);
      return b;
    }
    case 'hood': {
      // каминная (наклонная, островная — тоже купол + короб воздуховода); встроенная и под шкаф — плоский корпус
      const flat = f.host || f.hoodKind === 'telescopic' || f.hoodKind === 'fully_integrated' || f.hoodKind === 'under_cabinet';
      const canopy = Math.min(H, flat ? H : 110);
      b.box('canopy', xL, xR, yB, yF, 0, canopy, C.steel);
      b.box('filter', xL + 30, xR - 30, yB + 30, yF - 30, -0.5, 0.5, C.steelDark);
      if (!flat && H > canopy + 20) {
        const cw = Math.min(280, W * 0.45);
        const island = f.hoodKind === 'island';
        b.box('duct', -cw / 2, cw / 2, island ? -cw / 2 : yB, island ? cw / 2 : yB + Math.min(D, 260), canopy, H, '#b8bcc2');
      }
      return b;
    }
    case 'sinkBowl': {
      // мойка-объект: бортик, чаши по форме и конфигурации (те же, что на плане), крыло
      // чаша — полая (дно и стенки), низ на глубине чаши; бортик — по форме; смеситель на бортике за первой чашей
      const spec = f.sinkObj ?? defaultSinkObject();
      const outer = sinkOutline(spec, W, D);
      const boxes = sinkBowls(spec, W, D);
      const bowls = boxes.map((q) => (q.r ? ellipsePts((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, (q.x1 - q.x0) / 2, (q.y1 - q.y0) / 2, 40) : roundRectPts(q.x0, q.x1, q.y0, q.y1, 50)));
      const rim = H - SINK_RIM_T;
      const bottom = Math.max(0, rim - Math.min(spec.bowlDepth || rim, rim));
      const T = 3;
      b.poly('rim', outer, rim, H, C.steel, bowls);
      for (const [i, q] of bowls.entries()) {
        const c = boxes[i];
        const inner = c.r ? ellipsePts((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2, (c.x1 - c.x0) / 2 - T, (c.y1 - c.y0) / 2 - T, 40) : roundRectPts(c.x0 + T, c.x1 - T, c.y0 + T, c.y1 - T, 47);
        b.poly(`bowl${i}`, q, bottom, bottom + T, '#a9b0b7');
        b.poly(`wall${i}`, q, bottom + T, rim, '#bfc5cb', [inner]);
        b.circleTop((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2, 35, bottom + T + 0.5, C.dark);
      }
      const wr = sinkWingRect(spec, W, D);
      if (wr) for (let k = 1; k < 6; k++) b.lines.push({ pts: [0, 1].map((j) => ({ x: wr.x0 + ((wr.x1 - wr.x0) * k) / 6, y: j ? wr.y1 - 20 : wr.y0 + 20, z: H + 0.5 })), color: C.steelDark });
      // смеситель: на бортике позади первой чаши, излив — к центру чаши
      const c0 = boxes[0];
      if (c0) {
        const tx = (c0.x0 + c0.x1) / 2;
        const ty = c0.y0 - 20;
        b.box('tap', tx - 22, tx + 22, ty - 18, ty + 18, H, H + 30, C.chrome);
        b.box('tap', tx - 14, tx + 14, ty - 14, ty + 14, H + 30, H + 290, C.chrome);
        b.box('tap', tx - 11, tx + 11, ty - 14, ty + Math.min(190, (c0.y1 - c0.y0) / 2 + 20), H + 262, H + 286, C.chrome);
      }
      return b;
    }
    case 'sofa':
    case 'armchair': {
      if (f.type === 'officeChair') return officeChair(b, W, D, H);
      const arm = Math.min(220, W * (sym === 'armchair' ? 0.18 : 0.1));
      const back = Math.min(230, D * 0.26);
      const seatTop = Math.min(H * 0.53, 460);
      b.legs(xL, xR, yB, yF, 45, 30, 0, 80, C.wood);
      b.box('base', xL + arm, xR - arm, yB + back, yF, 80, seatTop - 90, C.fabric);
      b.box('back', xL, xR, yB, yB + back, 80, H, C.fabric);
      b.box('arm', xL, xL + arm, yB + back, yF, 80, Math.min(H, seatTop + 180), C.fabric);
      b.box('arm', xR - arm, xR, yB + back, yF, 80, Math.min(H, seatTop + 180), C.fabric);
      const n = W - 2 * arm > 1700 ? 3 : W - 2 * arm > 1100 ? 2 : 1;
      const cw = (W - 2 * arm) / n;
      for (let k = 0; k < n; k++) {
        const x0 = xL + arm + cw * k;
        b.box('seat', x0 + 6, x0 + cw - 6, yB + back, yF - 10, seatTop - 90, seatTop, C.fabricLight);
        b.box('cushion', x0 + 10, x0 + cw - 10, yB + back, yB + back + 130, seatTop, H - 50, C.fabricLight);
      }
      return b;
    }
    case 'cornerSofa': {
      // Г-образный: длинная часть по спинке, короткая — по левому краю (как на плане)
      const seat = Math.min(900, D * 0.6);
      const back = Math.min(230, seat * 0.26);
      const arm = Math.min(200, W * 0.08);
      const seatTop = Math.min(H * 0.53, 460);
      const L = (inset: number, armR: number, armF: number): Point[] => [
        { x: xL + inset, y: yB + inset },
        { x: xR - armR, y: yB + inset },
        { x: xR - armR, y: yB + seat },
        { x: xL + seat, y: yB + seat },
        { x: xL + seat, y: yF - armF },
        { x: xL + inset, y: yF - armF },
      ];
      b.legs(xL, xR, yB, yB + seat, 45, 30, 0, 80, C.wood);
      b.box('leg', xL + 30, xL + 75, yF - 75, yF - 30, 0, 80, C.wood);
      b.box('leg', xL + seat - 75, xL + seat - 30, yF - 75, yF - 30, 0, 80, C.wood);
      b.poly('base', L(back, arm, arm), 80, seatTop - 90, C.fabric);
      b.poly('seat', L(back, arm, arm), seatTop - 90, seatTop, C.fabricLight);
      b.box('back', xL, xR, yB, yB + back, 80, H, C.fabric);
      b.box('back', xL, xL + back, yB + back, yF, 80, H, C.fabric);
      b.box('arm', xR - arm, xR, yB + back, yB + seat, 80, Math.min(H, seatTop + 180), C.fabric);
      b.box('arm', xL + back, xL + seat, yF - arm, yF, 80, Math.min(H, seatTop + 180), C.fabric);
      b.box('cushion', xL + back + 130, xR - arm - 10, yB + back, yB + back + 130, seatTop, H - 50, C.fabricLight);
      b.box('cushion', xL + back, xL + back + 130, yB + back, yF - arm - 10, seatTop, H - 50, C.fabricLight);
      return b;
    }
    case 'coffeeTable':
    case 'table':
    case 'bench': {
      const top = sym === 'bench' ? 90 : 30;
      if (sym === 'bench') {
        b.box('frame', xL, xR, yB, yF, H - 90, H - 50, C.wood);
        b.box('cushion', xL + 10, xR - 10, yB + 10, yF - 10, H - 50, H, C.fabricLight);
      } else b.box('top', xL, xR, yB, yF, H - top, H, sym === 'coffeeTable' ? C.woodLight : C.wood);
      b.legs(xL, xR, yB, yF, sym === 'coffeeTable' ? 40 : 50, sym === 'table' ? 50 : 30, 0, H - top, C.wood);
      if (sym === 'coffeeTable') b.box('shelf', xL + 40, xR - 40, yB + 40, yF - 40, 90, 110, C.woodLight);
      return b;
    }
    case 'tableRound': {
      const r = Math.min(W, D) / 2;
      b.poly('top', ellipsePts(0, 0, W / 2, D / 2, 40), H - 30, H, C.wood);
      b.poly('leg', ellipsePts(0, 0, 45, 45, 16), 50, H - 30, C.wood);
      b.poly('base', ellipsePts(0, 0, r * 0.45, r * 0.45, 24), 0, 50, C.wood);
      return b;
    }
    case 'desk': {
      b.box('top', xL, xR, yB, yF, H - 30, H, C.woodLight);
      b.box('side', xL, xL + 25, yB, yF, 0, H - 30, C.woodLight);
      b.box('side', xR - 25, xR, yB, yF, 0, H - 30, C.woodLight);
      b.box('panel', xL + 25, xR - 25, yB + 20, yB + 40, H - 420, H - 30, C.woodLight);
      return b;
    }
    case 'dresser': {
      b.box('top', xL, xR, yB, yF, H - 30, H, C.woodLight);
      b.box('drawer', xL + 20, xR - 20, yB + 20, yF - 5, H - 170, H - 30, C.woodLight);
      b.box('handle', -60, 60, yF - 5, yF + 15, H - 110, H - 95, C.steelDark);
      b.legs(xL, xR, yB, yF, 40, 20, 0, H - 170, C.wood);
      return b;
    }
    case 'chair': {
      const seat = Math.min(470, H * 0.52);
      b.legs(xL, xR, yB, yF, 35, 15, 0, seat - 40, C.wood);
      b.box('seat', xL, xR, yB, yF, seat - 40, seat, C.woodLight);
      b.box('post', xL + 15, xL + 50, yB + 15, yB + 50, seat, H, C.wood);
      b.box('post', xR - 50, xR - 15, yB + 15, yB + 50, seat, H, C.wood);
      b.box('back', xL + 50, xR - 50, yB + 20, yB + 45, H - 230, H - 20, C.woodLight);
      return b;
    }
    case 'bed': {
      // основание, матрас, одеяло, подушки; изголовье выше габарита (габарит — по матрасу)
      const head = 60;
      const frame = Math.min(H - 150, 280);
      b.legs(xL, xR, yB, yF, 50, 20, 0, 60, C.wood);
      b.box('frame', xL, xR, yB + head, yF, 60, frame, C.wood);
      b.box('head', xL, xR, yB, yB + head, 0, H + 500, C.wood);
      b.box('mattress', xL + 20, xR - 20, yB + head + 10, yF - 20, frame, H, C.linen);
      b.box('blanket', xL + 10, xR - 10, yB + head + D * 0.3, yF - 10, H, H + 25, C.blanket);
      const n = W >= 1200 ? 2 : 1;
      const pw = (W - 80) / n;
      for (let k = 0; k < n; k++) b.box('pillow', xL + 40 + pw * k + 15, xL + 40 + pw * (k + 1) - 15, yB + head + 50, yB + head + 50 + Math.min(380, D * 0.18), H, H + 110, C.pillow);
      return b;
    }
    case 'crib': {
      const rail = 30;
      b.box('mattress', xL + rail, xR - rail, yB + rail, yF - rail, 260, 330, C.linen);
      b.box('bottom', xL + rail, xR - rail, yB + rail, yF - rail, 240, 260, C.woodLight);
      b.legs(xL, xR, yB, yF, 40, 0, 0, H, C.woodLight);
      for (const [x0, x1, y0, y1] of [
        [xL + 40, xR - 40, yB, yB + rail],
        [xL + 40, xR - 40, yF - rail, yF],
        [xL, xL + rail, yB + 40, yF - 40],
        [xR - rail, xR, yB + 40, yF - 40],
      ]) {
        b.box('rail', x0, x1, y0, y1, H - 40, H, C.woodLight);
        b.box('rail', x0, x1, y0, y1, 300, 330, C.woodLight);
        // прутья через 80 мм
        const along = x1 - x0 > y1 - y0;
        const len = along ? x1 - x0 : y1 - y0;
        for (let s = 60; s < len - 20; s += 80) {
          const a = (along ? x0 : y0) + s;
          if (along) b.box('bar', a - 10, a + 10, y0 + 5, y1 - 5, 330, H - 40, C.woodLight);
          else b.box('bar', x0 + 5, x1 - 5, a - 10, a + 10, 330, H - 40, C.woodLight);
        }
      }
      return b;
    }
    case 'bath': {
      const outer = roundRectPts(xL, xR, yB, yF, 30);
      const inner = roundRectPts(xL + 70, xR - 70, yB + 70, yF - 70, Math.min(W, D) * 0.3);
      b.poly('base', outer, 0, 160, C.ceramic);
      b.poly('shell', outer, 160, H, C.ceramic, [inner]);
      b.circleTop(xL + W * 0.15, 0, 25, 161, C.steelDark);
      b.box('tap', xL + 20, xL + 60, -25, 25, H, H + 90, C.chrome);
      b.box('tap', xL + 20, xL + 160, -12, 12, H + 70, H + 90, C.chrome);
      return b;
    }
    case 'shower': {
      const outer = roundRectPts(xL, xR, yB, yF, 20);
      const inner = roundRectPts(xL + 40, xR - 40, yB + 40, yF - 40, 30);
      b.poly('base', outer, 0, Math.max(1, H - 30), C.ceramic);
      b.poly('rim', outer, Math.max(1, H - 30), H, C.ceramic, [inner]);
      b.circleTop(0, 0, 45, H - 29, C.steelDark);
      return b;
    }
    case 'toilet':
    case 'bidet': {
      // бачок у стены (у унитаза), чаша на ножке, сиденье
      const tank = sym === 'toilet' ? Math.min(180, D * 0.28) : 0;
      const cy = yB + tank + (D - tank) / 2;
      const rx = W / 2 - 10;
      const ry = (D - tank) / 2 - 5;
      b.poly('foot', ellipsePts(0, cy - ry * 0.2, rx * 0.55, ry * 0.6), 0, H * 0.7, C.ceramic);
      b.poly('bowl', ellipsePts(0, cy, rx, ry), H * 0.7, H - 25, C.ceramic, [ellipsePts(0, cy + 10, rx - 40, ry - 50)]);
      b.poly('seat', ellipsePts(0, cy, rx, ry), H - 25, H, sym === 'toilet' ? C.white : C.ceramic, [ellipsePts(0, cy + 10, rx - 60, ry - 70)]);
      if (tank) {
        b.box('neck', xL + 70, xR - 70, yB + 40, yB + tank + 30, H * 0.5, H - 25, C.ceramic);
        b.box('tank', xL + 10, xR - 10, yB, yB + tank, H - 25, H + 380, C.ceramic);
        b.box('tap', -30, 30, yB + tank / 2 - 30, yB + tank / 2 + 30, H + 380, H + 390, C.chrome);
      } else b.box('tap', -20, 20, yB + 20, yB + 60, H, H + 80, C.chrome);
      return b;
    }
    case 'installation': {
      // стальная рама: стойки, опоры, поперечины, бачок, кнопка смыва
      const frame = '#9aa0a6';
      for (const x of [xL, xR - 40]) b.box('frame', x, x + 40, yB, yB + 40, 0, H, frame);
      for (const x of [xL, xR - 40]) b.box('frame', x, x + 40, yB, yF - 10, 0, 40, frame);
      for (const z of [180, 400, H - 40]) b.box('frame', xL + 40, xR - 40, yB, yB + 40, z, z + 40, frame);
      b.box('tank', xL + 70, xR - 70, yB + 10, yF - 20, Math.min(H - 380, 780), H - 60, '#3a7bd5');
      b.box('button', -120, 120, yF - 20, yF, Math.min(H - 200, 980), Math.min(H - 50, 1130), '#e8eaec');
      return b;
    }
    case 'fridge': {
      // встраиваемый холодильник вне ниши: корпус, две двери с зазором (отдельностоящие — fridgeSolid)
      const split = Math.min(H * 0.32, 650);
      b.box('body', xL, xR, yB, yF - 20, 0, H, C.white);
      b.box('door', xL, xR, yF - 20, yF, 0, H - split - 4, C.enamel);
      b.box('door', xL, xR, yF - 20, yF, H - split, H, C.enamel);
      b.box('handle', xR - 60, xR - 40, yF, yF + 25, H - split - 300, H - split - 60, C.steel);
      b.box('handle', xR - 60, xR - 40, yF, yF + 25, H - split + 40, H - split + 260, C.steel);
      return b;
    }
    case 'washbasin': {
      // умывальник на пьедестале (тумба с умывальником — корпусная, рисуется конструктором)
      const top = 160;
      const outer = roundRectPts(xL, xR, yB, yF, 60);
      const inner = roundRectPts(xL + 50, xR - 50, yB + 90, yF - 40, 80);
      b.poly('basin', outer, H - top, H - top + 30, C.ceramic);
      b.poly('rim', outer, H - top + 30, H, C.ceramic, [inner]);
      b.box('pedestal', -90, 90, yB, yB + Math.min(220, D * 0.5), 0, H - top, C.ceramic);
      b.poly('tap', ellipsePts(0, yB + 50, 20, 20, 12), H, H + 110, C.chrome);
      b.box('tap', -10, 10, yB + 50, yB + 160, H + 90, H + 110, C.chrome);
      return b;
    }
    case 'towelRail': {
      const r = 15;
      for (const x of [xL + 25, xR - 25]) b.poly('tube', ellipsePts(x, 0, r, r, 12), 0, H, C.chrome);
      for (let z = 120; z + 22 <= H - 10; z += 110) b.box('bar', xL + 25, xR - 25, -11, 11, z, z + 22, C.chrome);
      return b;
    }
    default:
      return null;
  }
}

/** Конфорки по числу зон (по умолчанию четыре: большая и малая по диагонали) — та же раскладка, что на плане. */
function burners(b: Builder, cx: number, cy: number, W: number, D: number, z: number, color: string, n = 4): void {
  for (const { x, y, r: rr } of hobZoneSpots(n, W, D)) {
    b.circleTop(cx + x, cy + y, rr, z, color);
    b.circleTop(cx + x, cy + y, rr * 0.6, z, color);
  }
}

function officeChair(b: Builder, W: number, D: number, H: number): ItemSolid {
  const yB = -D / 2;
  // крестовина из пяти лучей, газлифт, сиденье, спинка
  for (let k = 0; k < 5; k++) {
    const a = (2 * Math.PI * k) / 5 - Math.PI / 2;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const L = Math.min(W, D) / 2 - 10;
    const nx = -uy * 18;
    const ny = ux * 18;
    b.poly(
      'base',
      [
        { x: nx, y: ny },
        { x: ux * L + nx, y: uy * L + ny },
        { x: ux * L - nx, y: uy * L - ny },
        { x: -nx, y: -ny },
      ],
      40,
      80,
      '#3b3f46',
    );
  }
  b.poly('pole', ellipsePts(0, 0, 25, 25, 12), 80, 420, C.steelDark);
  b.poly('seat', roundRectPts(-W * 0.4, W * 0.4, -D * 0.32, D * 0.42, 60), 420, 500, '#3b3f46');
  b.box('back', -W * 0.33, W * 0.33, yB + 20, yB + 80, 560, H, '#3b3f46');
  b.box('back', -25, 25, yB + 80, -D * 0.32, 440, 600, C.steelDark);
  return b;
}

/**
 * Встраиваемая посудомойка: бак (боковины, верх, дно с цоколем, задняя), дверь из нержавейки с панелью управления по верхней кромке,
 * внутри — коромысло и две корзины с прутьями. Открыта — дверь лежит перед машиной внутренней стороной вверх, над откинутым фасадом шкафа.
 */
function builtInDishwasher(b: Builder, W: number, D: number, H: number, open: boolean): Builder {
  const xL = -W / 2;
  const xR = W / 2;
  const yB = -D / 2;
  const yF = D / 2;
  const DT = 22; // дверь
  const DZ = Math.min(90, H * 0.12); // низ двери (ось откидывания), под ней — цоколь машины
  const T = 12; // стенки бака
  const yD = yF - DT;
  const tub = '#d3d7dc';
  b.box('body', xL, xL + T, yB, yD, 0, H, C.steel);
  b.box('body', xR - T, xR, yB, yD, 0, H, C.steel);
  b.box('top', xL + T, xR - T, yB, yD, H - T, H, C.steel);
  b.box('back', xL + T, xR - T, yB, yB + T, DZ, H - T, tub);
  b.box('base', xL + T, xR - T, yB, yD - 30, 0, DZ, C.plinth);
  b.box('plinth', xL + T, xR - T, yD - 30, yD, 0, DZ - 5, C.plinth);
  b.box('tub', xL + T, xR - T, yB + T, yD, DZ, DZ + 6, tub);
  // коромысло
  b.box('arm', xL + 70, xR - 70, -15, 15, DZ + 30, DZ + 40, C.steelDark);
  const rack = (key: string, z0: number, h: number) => {
    const x0 = xL + T + 14;
    const x1 = xR - T - 14;
    const y0 = yB + T + 20;
    const y1 = yD - 12;
    const ring = (z: number) => b.poly(key, rectPts(x0, x1, y0, y1), z, z + 5, '#eceef0', [rectPts(x0 + 5, x1 - 5, y0 + 5, y1 - 5)]);
    ring(z0);
    ring(z0 + h - 5);
    for (const [x, y] of [
      [x0, y0],
      [x1 - 5, y0],
      [x0, y1 - 5],
      [x1 - 5, y1 - 5],
    ])
      b.box(key, x, x + 5, y, y + 5, z0, z0 + h, '#eceef0');
    // прутья дна и держатели посуды
    for (let x = x0 + 40; x < x1 - 20; x += 40) {
      b.lines.push({
        pts: [
          { x, y: y0, z: z0 + 3 },
          { x, y: y1, z: z0 + 3 },
        ],
        color: '#b9bec4',
      });
      b.lines.push({
        pts: [
          { x, y: (y0 + y1) / 2, z: z0 + 3 },
          { x, y: (y0 + y1) / 2, z: z0 + h * 0.7 },
        ],
        color: '#b9bec4',
      });
    }
  };
  rack('rackLow', DZ + 55, 170);
  rack('rackUp', Math.max(DZ + 260, H * 0.55), 120);
  if (open) {
    // дверь откинута вниз: лежит перед машиной над фасадом шкафа (фасад — снаружи двери, т. е. под ней)
    const zd = DZ + 30;
    const L = H - DZ;
    b.box('door', xL, xR, yF, yF + L, zd, zd + DT, C.steel);
    b.box('doorIn', xL + 30, xR - 30, yF + 40, yF + L - 50, zd + DT, zd + DT + 4, tub);
    b.box('panel', xL, xR, yF + L - 45, yF + L, zd + DT, zd + DT + 3, C.dark);
  } else {
    b.box('door', xL, xR, yD, yF, DZ, H - 45, C.steel);
    b.box('panel', xL, xR, yD - 1, yF, H - 45, H, C.dark);
  }
  return b;
}

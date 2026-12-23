// Электрический тёплый пол: обогреваемая площадь (комната или свой контур минус отступы от стен и места под мебелью
// и коробами) и раскладка — кабель змейкой с шагом или маты полосами. Только расчёт, без React/Konva.
import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from 'polygon-clipping';
import { catalogEntry, type SymbolKind } from '../../model/catalog';
import type { EngPoint, FurnitureItem, HeatZone, Id, Point, Variant } from '../../model/types';
import { pointPos } from '../../model/eng';
import { boxOnFloor, boxPolygon } from '../walls/boxes';
import { getDerived, type NamedRoom } from '../derived';
import { footprint } from '../furniture/furniture';
import { roomAt } from '../walls/rooms';
import { alongWalls } from './pipePath';
import { interiorPoint, pointInPolygon, signedArea } from '../polygon';
import { add, dist, normalize, perp, scale, sub } from '../vec';

const rotate = (p: Point, a: number): Point => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });

/** Новая зона: кабель, 150 Вт/м² в ванной, 120 — в остальных; отступы 100 от стен, 50 от мебели. */
export const HEAT_DEFAULTS: Omit<HeatZone, 'id' | 'at' | 'power'> = {
  kind: 'cable',
  cablePower: 18,
  matWidth: 500,
  wallGap: 100,
  objGap: 50,
};

/** Вода: шаг трубы 150 мм, теплоотдача около 80 Вт/м²; длиннее 100 м одной петлёй не кладут. */
export const WATER = { step: 150, power: 80, maxLoop: 100 };

/** Удельная мощность по типу комнаты: ванная/санузел — 150 Вт/м², остальные — 120. */
export function defaultHeatPower(roomType: string | undefined): number {
  return roomType === 'bathroom' || roomType === 'toilet' ? 150 : 120;
}

/** Предметы, которые по умолчанию не мешают тёплому полу (стоят на ножках, лёгкие, висят). */
const FREE_SYMBOLS = new Set<SymbolKind>(['table', 'tableRound', 'chair', 'armchair', 'coffeeTable', 'desk', 'bench', 'towelRail', 'hood', 'microwave', 'kitchenUpper', 'washbasin', 'dresser']);

/** Мешает ли предмет тёплому полу: стоит на полу и не «на ножках» (галочка у предмета важнее типа). */
export function heatObstacle(f: FurnitureItem): boolean {
  if (f.host) return false;
  if (f.elevation >= 100) return false;
  if (f.overHeat !== undefined) return !f.overHeat;
  const e = catalogEntry(f.type);
  return !(e && FREE_SYMBOLS.has(e.symbol));
}

const ring = (pts: Point[]): Ring => pts.map((p) => [p.x, p.y] as [number, number]);
const toPts = (r: Ring): Point[] => r.slice(0, -1).map(([x, y]) => ({ x, y }));

/** Прямоугольник шириной 2g вокруг отрезка и квадраты в концах — «полоса» отступа вдоль контура. */
function strip(a: Point, b: Point, g: number): Ring[] {
  const out: Ring[] = [];
  const L = dist(a, b);
  if (L > 1e-6) {
    const u = normalize(sub(b, a));
    const n = scale(perp(u), g);
    const a0 = sub(a, scale(u, 0));
    out.push(ring([add(a0, n), add(b, n), sub(b, n), sub(a0, n)]));
  }
  // в вершине — восьмиугольник радиуса g (отступ одинаковый и на выпуклых углах)
  const oct: Point[] = [];
  for (let k = 0; k < 8; k++) {
    const t = (k * Math.PI) / 4 + Math.PI / 8;
    oct.push({ x: a.x + (g / Math.cos(Math.PI / 8)) * Math.cos(t), y: a.y + (g / Math.cos(Math.PI / 8)) * Math.sin(t) });
  }
  out.push(ring(oct));
  return out;
}

/** Контур, расширенный на g (контур + полосы вдоль сторон). */
function grown(pts: Point[], g: number): Polygon[] {
  const polys: Polygon[] = [[ring(pts)]];
  if (g > 0) for (let i = 0; i < pts.length; i++) for (const r of strip(pts[i], pts[(i + 1) % pts.length], g)) polys.push([r]);
  return polys;
}

export interface HeatArea {
  room: NamedRoom | null;
  /** Обогреваемая площадь (может быть из нескольких частей), мм. */
  polys: Point[][][];
  /** Площадь, мм². */
  area: number;
  /** Чистовая площадь комнаты, мм². */
  roomArea: number;
}

function multiArea(m: MultiPolygon): number {
  let s = 0;
  for (const poly of m)
    poly.forEach((r, i) => {
      let a = 0;
      for (let k = 0; k + 1 < r.length; k++) a += r[k][0] * r[k + 1][1] - r[k + 1][0] * r[k][1];
      s += (i === 0 ? 1 : -1) * Math.abs(a / 2);
    });
  return s;
}

/** Комната зоны (по точке внутри). */
export function heatRoom(v: Variant, z: Pick<HeatZone, 'at'>): NamedRoom | null {
  const rooms = getDerived(v).rooms;
  return (roomAt(rooms, z.at) as NamedRoom | null) ?? null;
}

/** Обогреваемая площадь зоны. */
export function heatArea(v: Variant, z: HeatZone): HeatArea {
  const room = heatRoom(v, z);
  if (!room) return { room: null, polys: [], area: 0, roomArea: 0 };
  // пол комнаты (с островами-колоннами) …
  let base: MultiPolygon = [[ring(room.contour), ...room.holes.map(ring)]];
  if (z.contour && z.contour.length >= 3) base = polygonClipping.intersection(base, [[ring(z.contour)]]);
  // … минус отступ от стен (полосы вдоль контура комнаты и колонн) …
  const cut: Polygon[] = [];
  for (const r of [room.contour, ...room.holes]) for (let i = 0; i < r.length; i++) for (const s of strip(r[i], r[(i + 1) % r.length], z.wallGap)) cut.push([s]);
  // … и минус места под мебелью и коробами с отступом
  for (const f of Object.values(v.furniture)) {
    if (!heatObstacle(f)) continue;
    const fp = footprint({ ...f, width: f.width + 2 * z.objGap, depth: f.depth + 2 * z.objGap });
    cut.push([ring(fp)]);
  }
  for (const b of Object.values(v.boxes)) if (boxOnFloor(b)) cut.push(...grown(boxPolygon(b), z.objGap));
  let res = base;
  if (cut.length) res = polygonClipping.difference(base, ...cut.map((c) => [c] as MultiPolygon));
  // клочки меньше 0,01 м² не греем
  res = res.filter((p) => multiArea([p]) >= 1e4);
  return { room, polys: res.map((p) => p.map(toPts)), area: multiArea(res), roomArea: room.area };
}

/** Шаг укладки кабеля, мм: погонная мощность / удельная (18 Вт/м при 150 Вт/м² — 120 мм), не меньше 50. */
export function heatStep(z: HeatZone): number {
  if (z.step && z.step > 0) return z.step;
  if (z.kind === 'water') return WATER.step;
  return Math.max(50, Math.round((1000 * z.cablePower) / Math.max(z.power, 1) / 5) * 5);
}

/** Направление укладки, рад: своё или вдоль самой длинной стороны комнаты. */
export function heatAngle(z: HeatZone, room: NamedRoom | null): number {
  if (z.angle !== undefined) return (z.angle * Math.PI) / 180;
  if (!room) return 0;
  const c = room.contour;
  let best = 0;
  let bl = -1;
  for (let i = 0; i < c.length; i++) {
    const L = dist(c[i], c[(i + 1) % c.length]);
    if (L > bl) {
      bl = L;
      best = Math.atan2(c[(i + 1) % c.length].y - c[i].y, c[(i + 1) % c.length].x - c[i].x);
    }
  }
  return best;
}

/** Отрезки, по которым горизонталь y пересекает многоугольники (чётно-нечётно). */
function scan(polys: Point[][][], y: number): [number, number][] {
  const xs: number[] = [];
  for (const poly of polys)
    for (const r of poly)
      for (let i = 0; i < r.length; i++) {
        const a = r[i];
        const b = r[(i + 1) % r.length];
        if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
      }
  xs.sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 1) out.push([xs[i], xs[i + 1]]);
  return out;
}

const intersect = (a: [number, number][], b: [number, number][]): [number, number][] => {
  const out: [number, number][] = [];
  for (const [a0, a1] of a)
    for (const [b0, b1] of b) {
      const lo = Math.max(a0, b0);
      const hi = Math.min(a1, b1);
      if (hi - lo > 1) out.push([lo, hi]);
    }
  return out;
};

export interface HeatLayout {
  area: HeatArea;
  /** Кабель: ветки змейки (ломаные), мм. */
  paths: Point[][];
  /** Маты: полосы (прямоугольники), мм. */
  mats: Point[][];
  step: number;
  /** Вода: перемычки между ветками и трубы к коллектору (подача, обратка). */
  leads: { points: Point[]; line?: 'return' }[];
  /** Вода: от чего идут трубы — коллектор или котёл. */
  source: EngPoint | null;
  /** Длина кабеля или трубы, м / площадь матов, м² (маты). */
  cableLength: number;
  matArea: number;
  /** Мощность, Вт; водяной пол электричества не берёт — 0. */
  power: number;
  /** Теплоотдача водяного пола, Вт. */
  heat: number;
  /** Начало укладки (холодный конец) и место датчика. */
  start: Point | null;
  sensor: Point | null;
}

/** Откуда может идти водяной пол: коллектор отопления, без него — котёл. К общему стояку дома его не подключают. */
export function heatSources(v: Variant): EngPoint[] {
  const all = Object.values(v.points ?? {});
  const main = all.filter((p) => p.type === 'heatManifold');
  return main.length ? main : all.filter((p) => p.type === 'heatBoiler');
}

/** Одна петля трубы: ветки змейки друг за другом, концы — к коллектору вдоль стен. */
function waterLoop(v: Variant, z: HeatZone, paths: Point[][]): { paths: Point[][]; leads: HeatLayout['leads']; source: EngPoint | null } {
  if (!paths.length) return { paths, leads: [], source: null };
  const at = (p: EngPoint): Point => {
    const q = pointPos(v, p);
    return { x: q.x, y: q.y };
  };
  const list = heatSources(v);
  const source = list.find((p) => p.id === z.manifoldId) ?? list.reduce<EngPoint | null>((m, p) => (!m || dist(at(p), paths[0][0]) < dist(at(m), paths[0][0]) ? p : m), null);
  const left = [...paths];
  const out: Point[][] = [];
  const leads: HeatLayout['leads'] = [];
  let cur = source ? at(source) : paths[0][0];
  while (left.length) {
    // ближняя ветка, ближним концом
    let best = 0;
    let back = false;
    let bd = Infinity;
    left.forEach((p, i) =>
      [p[0], p[p.length - 1]].forEach((q, k) => {
        if (dist(q, cur) < bd - 1e-6) [best, back, bd] = [i, k === 1, dist(q, cur)];
      }),
    );
    const [p] = left.splice(best, 1);
    const seq = back ? [...p].reverse() : p;
    if (out.length) leads.push({ points: [cur, seq[0]] });
    out.push(seq);
    cur = seq[seq.length - 1];
  }
  if (source) {
    const s = at(source);
    const way = (a: Point, b: Point, inset: number) => [a, ...(alongWalls(v, a, b, inset) ?? []), b];
    leads.unshift({ points: way(s, out[0][0], 40) });
    leads.push({ points: way(cur, s, 70), line: 'return' });
  }
  return { paths: out, leads, source };
}

const layoutCache = new WeakMap<HeatZone, { v: Variant; out: HeatLayout }>();

/** Раскладка зоны: змейка кабеля с шагом или полосы матов, длина, мощность, начало и датчик. */
export function heatLayout(v: Variant, z: HeatZone): HeatLayout {
  const hit = layoutCache.get(z);
  if (hit && hit.v === v) return hit.out;
  const area = heatArea(v, z);
  const th = heatAngle(z, area.room);
  // локальные оси: укладка вдоль x
  const toL = (p: Point) => rotate(p, -th);
  const toW = (p: Point) => rotate(p, th);
  const local = area.polys.map((poly) => poly.map((r) => r.map(toL)));
  const ys = local.flatMap((poly) => poly[0].map((p) => p.y));
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const step = heatStep(z);
  let paths: Point[][] = [];
  const mats: Point[][] = [];
  let cable = 0;
  let matArea = 0;
  if (ys.length && z.kind !== 'mat') {
    // строки змейки: от края на полшага
    const rows: { y: number; iv: [number, number][] }[] = [];
    for (let y = y0 + step / 2; y < y1 - step / 4; y += step) rows.push({ y, iv: scan(local, y) });
    const used = rows.map((r) => r.iv.map(() => false));
    for (let k = 0; k < rows.length; k++) {
      for (let j = 0; j < rows[k].iv.length; j++) {
        if (used[k][j]) continue;
        // новая ветка: слева направо, дальше вниз змейкой, пока следующая строка рядом
        used[k][j] = true;
        let [a, b] = rows[k].iv[j];
        const pts: Point[] = [
          { x: a, y: rows[k].y },
          { x: b, y: rows[k].y },
        ];
        let right = true;
        for (let r = k + 1; r < rows.length; r++) {
          const endX = right ? b : a;
          let pick = -1;
          let pd = Infinity;
          rows[r].iv.forEach(([c, d], i) => {
            if (used[r][i]) return;
            const near = right ? d : c;
            const dd = Math.abs(near - endX);
            if (dd < pd && dd <= 3 * step) {
              pd = dd;
              pick = i;
            }
          });
          if (pick < 0) break;
          used[r][pick] = true;
          [a, b] = rows[r].iv[pick];
          right = !right;
          // поворот: вниз на шаг, затем по строке в обратную сторону
          if (right) pts.push({ x: a, y: rows[r].y }, { x: b, y: rows[r].y });
          else pts.push({ x: b, y: rows[r].y }, { x: a, y: rows[r].y });
        }
        const w = pts.map(toW);
        for (let i = 0; i + 1 < w.length; i++) cable += dist(w[i], w[i + 1]);
        paths.push(w);
      }
    }
  } else if (ys.length) {
    // маты: полосы ширины matWidth; длина — там, где полоса целиком помещается
    const W = z.matWidth;
    for (let y = y0; y + W <= y1 + 1; y += W) {
      const top = scan(local, y + 1);
      const mid = scan(local, y + W / 2);
      const bot = scan(local, y + W - 1);
      for (const [a, b] of intersect(intersect(top, mid), bot)) {
        mats.push(
          [
            { x: a, y },
            { x: b, y },
            { x: b, y: y + W },
            { x: a, y: y + W },
          ].map(toW),
        );
        matArea += ((b - a) * W) / 1e6;
      }
    }
  }
  const water = z.kind === 'water' ? waterLoop(v, z, paths) : null;
  if (water) paths = water.paths;
  const leads = water?.leads ?? [];
  for (const l of leads) for (let i = 0; i + 1 < l.points.length; i++) cable += dist(l.points[i], l.points[i + 1]);
  const cableLength = cable / 1000;
  const power = water ? 0 : z.kind === 'cable' ? cableLength * z.cablePower : matArea * z.power;
  const heat = water ? (area.area / 1e6) * z.power : 0;
  // начало укладки — ближе к терморегулятору; датчик — между первыми витками, на 0,5 м от начала
  const th0 = z.thermostatId ? v.points[z.thermostatId] : undefined;
  let start: Point | null = null;
  let sensor: Point | null = null;
  if (z.kind !== 'mat' && paths.length) {
    const ends = paths.flatMap((p) => [p[0], p[p.length - 1]]);
    start = water ? paths[0][0] : th0 ? ends.reduce((m, q) => (dist(q, th0) < dist(m, th0) ? q : m)) : paths[0][0];
    const p = paths.find((q) => q[0] === start || q[q.length - 1] === start)!;
    const seq = p[0] === start ? p : [...p].reverse();
    if (seq.length >= 2) {
      const u = normalize(sub(seq[1], seq[0]));
      const along = Math.min(500, dist(seq[0], seq[1]) / 2);
      const side = seq.length >= 3 ? normalize(sub(seq[2], seq[1])) : perp(u);
      sensor = add(add(seq[0], scale(u, along)), scale(side, step / 2));
    }
  } else if (mats.length) {
    const m = mats[0];
    start = th0 ? m.reduce((a, q) => (dist(q, th0) < dist(a, th0) ? q : a)) : m[0];
    sensor = { x: (m[0].x + m[2].x) / 2, y: (m[0].y + m[2].y) / 2 };
  }
  const out: HeatLayout = { area, paths, mats, step, cableLength, matArea, power, heat, leads, source: water?.source ?? null, start, sensor: z.sensor ?? sensor };
  layoutCache.set(z, { v, out });
  return out;
}

/** Суммарная мощность тёплого пола в группе щитка, Вт. */
export function heatGroupPower(v: Variant, groupId: Id): number {
  return Object.values(v.heating ?? {})
    .filter((z) => z.groupId === groupId)
    .reduce((s, z) => s + heatLayout(v, z).power, 0);
}

/**
 * Где подписать зону (и куда кликать, чтобы её выбрать): под названием комнаты (на 3 строки ниже, иначе выше),
 * если там обогреваемая площадь; иначе внутри самой большой части.
 */
export function heatLabelPoint(v: Variant, z: HeatZone, scale = 0): Point {
  const a = heatLayout(v, z).area;
  const inArea = (p: Point) => a.polys.some((poly) => pointInPolygon(p, poly[0]) && !poly.slice(1).some((h) => pointInPolygon(p, h)));
  if (a.room && scale > 0) {
    for (const dy of [44, -44, 64, -64]) {
      const p = { x: a.room.labelPoint.x, y: a.room.labelPoint.y + dy / scale };
      if (inArea(p)) return p;
    }
  }
  let best: Point[] | null = null;
  let ba = 0;
  for (const poly of a.polys) {
    const s = Math.abs(signedArea(poly[0]));
    if (s > ba) {
      ba = s;
      best = poly[0];
    }
  }
  return best ? interiorPoint(best) : z.at;
}

/** Подпись зоны: «♨ 4,8 м² · 720 Вт». */
export function heatLabel(v: Variant, z: HeatZone): string {
  const L = heatLayout(v, z);
  const last = z.kind === 'water' ? `труба ${Math.round(L.cableLength)} м` : `${Math.round(L.power)} Вт`;
  return `♨ ${(Math.round(L.area.area / 1e4) / 100).toString().replace('.', ',')} м² · ${last}`;
}

/** Зона тёплого пола под подписью (клик по подписи выбирает зону). */
export function hitHeatLabel(v: Variant, p: Point, scale: number): Id | null {
  for (const z of Object.values(v.heating ?? {})) {
    const c = heatLabelPoint(v, z, scale);
    const w = (heatLabel(v, z).length * 6.5) / scale / 2 + 4 / scale;
    if (Math.abs(p.x - c.x) <= w && Math.abs(p.y - c.y) <= 11 / scale) return z.id;
  }
  return null;
}

// Реальные зоны открывания корпусной мебели: сектор, который заметает дверь (и её ручка),
// выдвинутый ящик с ручкой, откинутый вниз фасад. Глухие панели, купе, подъёмники и сам корпус зоной не считаются.
import { cabinetOf, type CabinetSpec } from '../../model/cabinet';
import type { FurnitureItem, Point } from '../../model/types';
import { cabinetParts, CLOSED, type CabinetPart } from './cabinetParts';
import { toWorld } from './furniture';

export interface OpeningZone {
  /** Ключ фасада (деталь конструкции). */
  key: string;
  name: string;
  kind: 'door' | 'drawer' | 'flap';
  /** Многоугольники зоны в мировых координатах (выпуклые). */
  polys: Point[][];
  /** По высоте, мм от пола. */
  z0: number;
  z1: number;
}

const bbox = (poly: Point[]) => {
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

const isFace = (p: CabinetPart) => !p.key.includes(':frame') && !p.key.includes(':glass') && !p.key.includes(':handle');

/** Зоны открывания предмета (пусто — не корпусная мебель или открывать нечего). */
/** Наклон откидной секции обувницы, °. */
export const SHOE_TILT = 28;
/** Обувница: откидные секции наклоняются, а не откидываются плашмя. */
export const isShoeCabinet = (f: Pick<FurnitureItem, 'type'>) => f.type === 'shoeCabinet' || f.type === 'hall.cornerShoe' || f.type.includes('shoe');
export function openingZones(f: FurnitureItem, spec?: CabinetSpec | null, opts: { doorAngle?: number; reach?: number } = {}): OpeningZone[] {
  const c = spec ?? cabinetOf(f);
  if (!c) return [];
  // reach — доля хода ящика / откидного фасада (0,5 — «наполовину»); doorAngle — до какого угла открыта дверь
  const reach = opts.reach ?? 1;
  const closed = cabinetParts(f, c, CLOSED);
  const opened = cabinetParts(f, c, { doorAngle: opts.doorAngle ?? 90, drawers: 0, hideFronts: false });
  const openedByKey = new Map(opened.map((p) => [p.key, p]));
  const W = (q: Point) => toWorld(f, q);
  const zones: OpeningZone[] = [];
  // ручки, выступающие за лицо фасада
  const handleOf = (key: string) => closed.find((p) => p.key === `${key}:handle`);

  for (const d of closed) {
    if (!isFace(d)) continue;
    if (d.role === 'door') {
      const o = openedByKey.get(d.key);
      if (!o) continue;
      // петля — вершина, оставшаяся на месте (у купе её нет — зоны нет); створка книжки — своя ось (петля в углу)
      const fixed = d.pivot ?? d.poly.find((q) => o.poly.some((r) => Math.hypot(r.x - q.x, r.y - q.y) < 0.5));
      if (!fixed) continue;
      // ось зоны — у лицевой кромки со стороны петли: накладная петля выводит дверь вперёд, открытое полотно стоит перед своей
      // боковиной и не заходит толщиной на фасад соседа (ТЗ UX-кухни §16: при оси у задней кромки дверь у соседа или стены
      // «не открывалась полностью» на ровном месте). Створка книжки — своя ось (pivot).
      const lip = d.pivot ? undefined : d.poly.filter((q) => Math.hypot(q.x - fixed.x, q.y - fixed.y) > 1 && Math.hypot(q.x - fixed.x, q.y - fixed.y) < 60);
      const hinge = lip?.length ? lip.reduce((a, q) => (Math.hypot(q.x - fixed.x, q.y - fixed.y) > Math.hypot(a.x - fixed.x, a.y - fixed.y) ? q : a)) : fixed;
      const far = (poly: Point[], from: Point) => poly.reduce((a, q) => (Math.hypot(q.x - from.x, q.y - from.y) > Math.hypot(a.x - from.x, a.y - from.y) ? q : a));
      const p0 = far(d.poly, hinge);
      const p1 = far(o.poly, fixed);
      const a0 = Math.atan2(p0.y - hinge.y, p0.x - hinge.x);
      // направление — по фактическому открыванию (от неподвижной вершины), угол — заданный
      let turn = Math.atan2(p1.y - fixed.y, p1.x - fixed.x) - Math.atan2(far(d.poly, fixed).y - fixed.y, far(d.poly, fixed).x - fixed.x);
      while (turn > Math.PI) turn -= 2 * Math.PI;
      while (turn < -Math.PI) turn += 2 * Math.PI;
      let da = d.pivot ? turn : Math.sign(turn) * (((opts.doorAngle ?? 90) * Math.PI) / 180);
      if (d.pivot && d.sweep) da = d.sweep * Math.min(1, (opts.doorAngle ?? 90) / 90);
      const r = Math.hypot(p0.x - hinge.x, p0.y - hinge.y);
      const sector: Point[] = [hinge];
      for (let i = 0; i <= 12; i++) {
        const a = a0 + (da * i) / 12;
        sector.push({ x: hinge.x + r * Math.cos(a), y: hinge.y + r * Math.sin(a) });
      }
      const polys = [sector.map(W)];
      // створка книжки: сложенная, она уходит вместе с первой — её место после открывания
      if (d.pivot) polys.push(o.poly.map(W));
      // ручка открытой двери торчит вбок — ей тоже нужно место (стена, пенал, холодильник рядом)
      const h = openedByKey.get(`${d.key}:handle`);
      if (h) polys.push(h.poly.map(W));
      zones.push({ key: d.key, name: d.name, kind: 'door', polys, z0: f.elevation + d.z0, z1: f.elevation + d.z1 });
    } else if (d.role === 'drawerFront') {
      // внутренний ящик (за дверью) выдвигается, когда дверь открыта: зона — от его щитка за дверью вперёд на ход ящика
      // (дверь при этом открыта — её сектор отдельно); к какому углу должна открыться дверь — проверка в clearance.ts
      const sec = c.sections.find((s) => s.id === d.sectionId);
      const b = bbox(d.poly);
      const dr = sec?.drawers.find((x) => d.key.endsWith(`:drawer:${x.id}`));
      const ext = drawerTravel(f, c, dr?.depth) * reach + (handleOf(d.key) ? 30 : 0);
      zones.push({ key: d.key, name: d.name, kind: 'drawer', polys: [[{ x: b.x0, y: b.y1 }, { x: b.x1, y: b.y1 }, { x: b.x1, y: b.y1 + ext }, { x: b.x0, y: b.y1 + ext }].map(W)], z0: f.elevation + d.z0, z1: f.elevation + d.z1 });
    } else if (d.role === 'flap' && !d.key.endsWith(':blind')) {
      const sec = c.sections.find((s) => s.id === d.sectionId);
      if ((d.opening ?? sec?.opening) !== 'down') continue; // вверх / подъёмник — над модулем, не перед ним
      const b = bbox(d.poly);
      // обувница: секция наклоняется на ~${SHOE_TILT}° вокруг низа — вылет верха h·sin, по всей высоте секции (13.12.2026)
      const tilt = isShoeCabinet(f);
      const hgt = tilt ? (d.z1 - d.z0) * Math.sin((SHOE_TILT * Math.PI) / 180) : (d.z1 - d.z0) * reach;
      zones.push({ key: d.key, name: d.name, kind: 'flap', polys: [[{ x: b.x0, y: b.y1 }, { x: b.x1, y: b.y1 }, { x: b.x1, y: b.y1 + hgt }, { x: b.x0, y: b.y1 + hgt }].map(W)], z0: f.elevation + d.z0, z1: f.elevation + (tilt ? d.z1 : d.z0 + 60) });
    }
  }
  return zones;
}

/** Ход ящика: глубина короба (по умолчанию — корпус без 50 мм), полное выдвижение. */
export function drawerTravel(f: Pick<FurnitureItem, 'depth'>, c: CabinetSpec, depth?: number): number {
  const body = f.depth - c.facade - (c.backKind === 'none' ? 0 : c.back);
  return Math.max(150, Math.min(body - 20, depth ?? body - 50));
}

/** Части фасадов, перед которыми нужен проход (открывающиеся), в локальных осях: [x0, x1]. Только для обычного корпуса. */
export function openableSpans(f: FurnitureItem, c: CabinetSpec): [number, number][] {
  if (c.shape || c.corner) return [];
  return cabinetParts(f, c, CLOSED)
    .filter((p) => isFace(p) && (p.role === 'door' || p.role === 'drawerFront' || (p.role === 'flap' && !p.key.endsWith(':blind'))))
    .map((p) => {
      const b = bbox(p.poly);
      return [b.x0, b.x1] as [number, number];
    });
}

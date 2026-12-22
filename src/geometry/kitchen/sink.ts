// Шкаф под мойку: где мойка (своё положение или вырез столешницы), защищённые объёмы под ней и проверки —
// чаша против корпуса, объёмы против полок и ящиков (ящик — на всём ходе, шаг 20 мм), есть ли коммуникации.
// Ничего не двигает сам: сдвинули вырез или изменили чашу — пересчёт и предупреждения, трубы и сантехника на месте.
import { cabinetOf, frameOf, type CabinetSpec } from '../../model/cabinet';
import { pointType } from '../../model/engCatalog';
import { pointPos } from '../../model/eng';
import { SINK_VOLUME_NAMES, type SinkBox, type SinkSpec, type SinkVolumeKind } from '../../model/sink';
import type { Countertop, FurnitureItem, Id, Point, Variant } from '../../model/types';
import { cabinetParts, CLOSED, type CabinetPart } from '../furniture/cabinetParts';
import { cutoutPolygon, FLUSH_REBATE } from './countertop';
import { roundRectPts } from '../furniture/itemSolids';
import { sinkBowls } from '../../model/kitchenAppliance';
import { toLocal } from '../furniture/furniture';

type Item = Pick<FurnitureItem, 'x' | 'y' | 'rotation' | 'width' | 'depth' | 'height' | 'elevation'>;

/** Столешница по умолчанию, если мойка не связана с вырезом (верх = верх шкафа + 38), мм. */
const CT_DEFAULT = 38;

export interface SinkPlace {
  /** Центр и размер мойки в осях шкафа, мм. */
  x: number;
  y: number;
  width: number;
  depth: number;
  /** Верх столешницы от пола (в осях шкафа: от низа предмета). */
  top: number;
  /** Связь с вырезом: есть и найдена / была, но выреза нет / нет связи. */
  link: 'ok' | 'missing' | 'none';
  countertop?: Countertop;
}

/** Где мойка: по связанному вырезу столешницы, иначе — своё положение из SinkSpec. */
export function sinkPlace(v: Pick<Variant, 'countertops'> | null, f: Item, sink: SinkSpec): SinkPlace {
  const own = (link: SinkPlace['link']): SinkPlace => ({ x: sink.x, y: 0, width: sink.width, depth: sink.depth, top: f.height + CT_DEFAULT, link });
  if (!sink.link) return own('none');
  const ct = v?.countertops?.[sink.link.countertopId];
  const cut = ct?.cutouts.find((x) => x.id === sink.link!.cutoutId);
  if (!ct || !cut) return own('missing');
  const loc = cutoutPolygon(ct, cut).map((p) => toLocal(f, p));
  const xs = loc.map((q) => q.x);
  const ys = loc.map((q) => q.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, width: x1 - x0, depth: y1 - y0, top: ct.elevation + ct.thickness - f.elevation, link: 'ok', countertop: ct };
}

export interface SinkVolume {
  key: string;
  kind: SinkVolumeKind | 'bowl' | 'pipe';
  name: string;
  box: SinkBox;
  /** example — пример редактора (не паспорт), manual — задан пользователем, points — по точкам сантехники плана, sink — сама мойка. */
  source: 'example' | 'manual' | 'points' | 'sink';
}

type Bowl = SinkBox & { r?: number };

/** Крыло мойки из мастера: со стороны, куда сдвинут вырез (крыло над соседним шкафом); нет сдвига — нет крыла. */
function wingOf(pl: SinkPlace, sink: SinkSpec): 'left' | 'right' | 'none' {
  if (!sink.shift) return 'none';
  const s = pl.link === 'ok' ? pl.x : sink.x + sink.shift;
  return Math.abs(s) < 20 ? 'none' : s < 0 ? 'left' : 'right';
}

/**
 * Чаши мойки. Мойка из мастера (есть форма или конфигурация) — по форме и конфигурации, как у мойки-объекта (`sinkBowls`):
 * круглая, овальная, квадратная, полторы чаши, крыло. Прежние — 1–2 чаши поровну с перемычкой 40.
 */
function bowls(pl: SinkPlace, sink: SinkSpec): Bowl[] {
  if (sink.shape || sink.preset) {
    const z0 = pl.top - sink.bowlDepth;
    // крыло (ширина — двойной сдвиг выреза) — плоская часть борта; чаши — в остальной части, над своим шкафом
    const wing = wingOf(pl, sink);
    const ws = wing === 'none' ? 0 : Math.abs(sink.shift ?? 0) * 2;
    const cx = pl.x + (wing === 'left' ? ws / 2 : wing === 'right' ? -ws / 2 : 0);
    const W = pl.width + 30 - ws;
    const D = pl.depth + 30;
    return sinkBowls({ preset: sink.preset ?? (sink.bowls === 2 ? 'double' : 'single'), shape: sink.shape, bowlDepth: sink.bowlDepth }, W, D).map((b) => ({
      x0: cx + b.x0,
      x1: cx + b.x1,
      y0: pl.y + b.y0,
      y1: pl.y + b.y1,
      z0,
      z1: pl.top,
      ...(b.r ? { r: b.r } : {}),
    }));
  }
  const z0 = pl.top - sink.bowlDepth;
  const y0 = pl.y - pl.depth / 2 + 25;
  const y1 = pl.y + pl.depth / 2 - 25;
  const x0 = pl.x - pl.width / 2 + 25;
  const x1 = pl.x + pl.width / 2 - 25;
  if (sink.bowls === 1) return [{ x0, x1, y0, y1, z0, z1: pl.top }];
  const m = (x0 + x1) / 2;
  return [
    { x0, x1: m - 20, y0, y1, z0, z1: pl.top },
    { x0: m + 20, x1, y0, y1, z0, z1: pl.top },
  ];
}

/** Объёмы-примеры редактора (не паспорт): сифон под первой чашей до задней стенки, шланги у задней стенки, фильтр сбоку, измельчитель под чашей. */
export function exampleVolume(kind: SinkVolumeKind, f: Item, c: CabinetSpec, pl: SinkPlace, sink: SinkSpec): SinkBox {
  const fr = frameOf(f, c);
  const b = bowls(pl, sink)[0];
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  const yIn = fr.yBack + c.back;
  const bottom = b.z0;
  switch (kind) {
    case 'siphon':
      return { x0: cx - 100, x1: cx + 100, y0: yIn + 5, y1: cy + 70, z0: Math.max(fr.z0, bottom - 320), z1: bottom };
    case 'hoses':
      return { x0: pl.x - 150, x1: pl.x + 150, y0: yIn + 5, y1: yIn + 110, z0: Math.max(fr.z0, bottom - 250), z1: pl.top - 40 };
    case 'filter': {
      const x1 = fr.x1 - 20;
      return { x0: x1 - 220, x1, y0: yIn + 5, y1: yIn + 140, z0: fr.z0 + 5, z1: fr.z0 + 420 };
    }
    case 'disposer':
      return { x0: cx - 95, x1: cx + 95, y0: cy - 95, y1: cy + 95, z0: Math.max(fr.z0, bottom - 360), z1: bottom };
  }
}

/** Выходы труб из точек сантехники плана (ХВС, ГВС, канализация) у этого шкафа: от стены внутрь 90 мм, ±60 по высоте. */
export function pipeVolumes(v: Variant | null, f: Item): SinkVolume[] {
  if (!v?.points) return [];
  const out: SinkVolume[] = [];
  for (const p of Object.values(v.points)) {
    const sys = pointType(p.type)?.system;
    if (sys !== 'cold' && sys !== 'hot' && sys !== 'drain') continue;
    const q = toLocal(f, pointPos(v, p));
    if (Math.abs(q.x) > f.width / 2 + 50 || q.y < -f.depth / 2 - 200 || q.y > f.depth / 2) continue;
    const z = p.height - f.elevation;
    const y0 = -f.depth / 2;
    out.push({ key: `pipe:${p.id}`, kind: 'pipe', name: `${SINK_VOLUME_NAMES.pipe}: ${pointType(p.type)?.name ?? ''}`.trim(), source: 'points', box: { x0: q.x - 60, x1: q.x + 60, y0, y1: y0 + 110, z0: z - 60, z1: z + 60 } });
  }
  return out;
}

/** Все защищённые объёмы шкафа под мойку. */
export function sinkVolumes(v: Variant | null, f: Item, c: CabinetSpec): SinkVolume[] {
  const sink = c.sink;
  if (!sink) return [];
  const pl = sinkPlace(v, f, sink);
  const out: SinkVolume[] = bowls(pl, sink).map((box, i) => ({ key: `bowl:${i}`, kind: 'bowl' as const, name: sink.bowls === 2 ? `${SINK_VOLUME_NAMES.bowl} ${i + 1}` : SINK_VOLUME_NAMES.bowl, box, source: 'sink' as const }));
  const kinds: SinkVolumeKind[] = ['siphon', 'hoses', ...(sink.filter ? (['filter'] as const) : []), ...(sink.disposer ? (['disposer'] as const) : [])];
  for (const k of kinds) {
    const own = sink.volumes?.[k];
    if (own === null) continue;
    out.push({ key: k, kind: k, name: SINK_VOLUME_NAMES[k], box: own ?? exampleVolume(k, f, c, pl, sink), source: own ? 'manual' : 'example' });
  }
  return [...out, ...pipeVolumes(v, f)];
}

// ───────────── проверки ─────────────

const boxOf = (p: CabinetPart) => {
  const xs = p.poly.map((q) => q.x);
  const ys = p.poly.map((q) => q.y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), z0: p.z0, z1: p.z1 };
};
const meets = (a: SinkBox, b: SinkBox) =>
  Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 1;

export interface SinkIssue {
  key: string;
  level: 'critical' | 'note';
  text: string;
}

/** Ход ящика: выдвижение (0…1) с шагом 20 мм по глубине короба. */
const STEP = 20;

/**
 * Проверки шкафа под мойку. v — вариант (вырез столешницы, точки сантехники); без него — по своему положению мойки.
 */
export function sinkIssues(v: Variant | null, f: FurnitureItem): SinkIssue[] {
  const c = cabinetOf(f);
  const sink = c?.sink;
  if (!c || !sink) return [];
  const out: SinkIssue[] = [];
  const pl = sinkPlace(v, f, sink);
  if (pl.link === 'missing') out.push({ key: 'link', level: 'note', text: 'вырез мойки в столешнице не найден — мойка по своим размерам; свяжите заново или удалите назначение' });
  // мойка с крылом: крыло лежит над соседним шкафом — за ширину шкафа не должны выходить только чаши
  const bs = bowls(pl, sink);
  const span = wingOf(pl, sink) !== 'none' ? { x0: Math.min(...bs.map((b) => b.x0)) - 25, x1: Math.max(...bs.map((b) => b.x1)) + 25 } : { x0: pl.x - pl.width / 2, x1: pl.x + pl.width / 2 };
  if (span.x0 < -f.width / 2 - 1 || span.x1 > f.width / 2 + 1)
    out.push({ key: 'outside', level: 'critical', text: 'мойка (вырез) выходит за ширину шкафа под мойку — сдвиньте вырез или поставьте мойку на другой шкаф' });
  const vols = sinkVolumes(v, f, c);
  const parts = cabinetParts(f, c, CLOSED);
  // чаша против корпуса: крышка, царги, перегородки
  for (const b of vols.filter((x) => x.kind === 'bowl')) {
    const hit = parts.find((p) => (p.role === 'top' || p.role === 'rail' || p.role === 'partition' || p.role === 'side') && meets(b.box, boxOf(p)));
    if (hit) out.push({ key: `bowl-body-${b.key}`, level: 'critical', text: `${b.name.toLowerCase()} задевает деталь корпуса «${hit.name}» — нужен шкаф без крышки (царги), другая мойка или другая глубина чаши` });
  }
  // объёмы против полок и закрытых фасадов внутри (полки, перегородки)
  for (const vol of vols) {
    const sh = parts.find((p) => (p.role === 'shelf' || (p.role === 'partition' && p.key.includes(':divider:'))) && meets(vol.box, boxOf(p)));
    if (sh) out.push({ key: `shelf-${vol.key}-${sh.key}`, level: 'critical', text: `${sh.name} проходит через ${vol.name.toLowerCase()} — уберите или опустите полку` });
  }
  // ящики — на всём ходе: короб, выемка, вёдра против объёмов
  const drawers = new Map<string, { name: string; travel: number }>();
  for (const p of parts) {
    const m = /^(sec:[^:]+:drawer:[^:]+):box/.exec(p.key);
    if (m && !drawers.has(m[1])) drawers.set(m[1], { name: p.name.replace(/^Короб ящика/, 'Ящик').replace(/^Дно ящика/, 'Ящик'), travel: 0 });
  }
  if (drawers.size) {
    const front = new Map<string, number>(); // глубина выдвижения каждого ящика при drawers = 1
    const full = cabinetParts(f, c, { ...CLOSED, drawers: 1, hideFronts: true });
    for (const [dk] of drawers) {
      const a = parts.find((p) => p.key.startsWith(`${dk}:box`))!;
      const b = full.find((p) => p.key === a.key);
      front.set(dk, b ? Math.min(...b.poly.map((q) => q.y)) - Math.min(...a.poly.map((q) => q.y)) : 0);
    }
    const maxTravel = Math.max(...front.values(), 0);
    const steps = Math.max(1, Math.ceil(maxTravel / STEP));
    const found = new Set<string>();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ps = cabinetParts(f, c, { ...CLOSED, drawers: t, hideFronts: true });
      for (const [dk, d] of drawers) {
        if (found.has(dk)) continue;
        const own = ps.filter((p) => p.key.startsWith(`${dk}:box`));
        for (const vol of vols) {
          if (vol.kind === 'bowl' && vol.box.z0 >= f.height) continue;
          const hit = own.find((p) => meets(vol.box, boxOf(p)));
          if (!hit) continue;
          found.add(dk);
          const at = Math.round((front.get(dk) ?? 0) * t);
          const where = at < 1 ? 'в закрытом положении' : `при выдвижении на ${at} мм`;
          const notch = hit.name.startsWith('П-выемка');
          out.push({
            key: `drawer-${dk}-${vol.key}`,
            level: 'critical',
            text: `${d.name}: ${notch ? 'стенка П-выемки' : 'короб'} задевает ${vol.name.toLowerCase()} ${where} — ${notch ? 'увеличьте выемку или сдвиньте её' : 'сделайте П-образную выемку, опустите ящик или замените дверцами'}`,
          });
          break;
        }
      }
    }
  }
  // коммуникации и паспорт
  if (!vols.some((x) => x.kind === 'pipe'))
    out.push({ key: 'no-pipes', level: 'note', text: 'коммуникации не указаны — точек воды и канализации у этого шкафа на плане нет; пересечения с трубами не проверены' });
  if (!sink.verified) {
    const ex = vols.filter((x) => x.source === 'example').map((x) => x.name.toLowerCase());
    out.push({ key: 'unverified', level: 'note', text: `монтаж мойки не проверен${ex.length ? `: ${ex.join(', ')} — пример редактора` : ''}; сверьте размеры с паспортами мойки и сифона` });
  }
  return out;
}

/**
 * Выемка ящика вокруг объёмов на его высоте (сифон, шланги, фильтр, измельчитель, трубы) + запас 30 мм — для «По сифону».
 * zBottom…zTop — короб ящика (от пола в осях шкафа). Чаша — не в выемку: ящик должен быть ниже неё.
 */
export function notchAround(v: Parameters<typeof sinkVolumes>[0], f: Item, c: CabinetSpec, zBottom: number, zTop: number): { x: number; width: number; height: number; depth: number } | null {
  const vols = sinkVolumes(v, f, c).filter((x) => x.kind !== 'bowl' && Math.min(x.box.z1, zTop) - Math.max(x.box.z0, zBottom) > 1);
  if (!vols.length) return null;
  const fr = frameOf(f, c);
  const x0 = Math.min(...vols.map((x) => x.box.x0)) - 30;
  const x1 = Math.max(...vols.map((x) => x.box.x1)) + 30;
  const y1 = Math.max(...vols.map((x) => x.box.y1)) + 30;
  const z0 = Math.min(...vols.map((x) => x.box.z0)) - 30;
  return { x: Math.round((x0 + x1) / 2), width: Math.round(x1 - x0), height: Math.max(40, Math.round(zTop - z0)), depth: Math.round(y1 - (fr.yBack + c.back)) };
}

/** Ид вырезов «мойка» столешниц над шкафом (центр выреза — в контуре шкафа). */
export function sinkCutoutsOver(v: Pick<Variant, 'countertops'>, f: Item): { countertopId: Id; cutoutId: Id }[] {
  const out: { countertopId: Id; cutoutId: Id }[] = [];
  for (const ct of Object.values(v.countertops ?? {}))
    for (const cut of ct.cutouts) {
      if (cut.kind !== 'sink') continue;
      const poly = cutoutPolygon(ct, cut).map((p) => toLocal(f, p));
      const c: Point = { x: poly.reduce((s, q) => s + q.x, 0) / poly.length, y: poly.reduce((s, q) => s + q.y, 0) / poly.length };
      if (Math.abs(c.x) <= f.width / 2 && Math.abs(c.y) <= f.depth / 2) out.push({ countertopId: ct.id, cutoutId: cut.id });
    }
  return out;
}

// ───────────── вид мойки в 3D ─────────────

/** Деталь мойки шкафа в осях шкафа (z — от низа предмета). */
export interface SinkSolidPart {
  key: string;
  poly: Point[];
  holes?: Point[][];
  z0: number;
  z1: number;
  color: string;
}

/** Контур борта по форме мойки: круглая и овальная — скруглённый, трапециевидная — передний край уже, остальные — прямоугольник. */
function rimOutline(shape: SinkSpec['shape'], x0: number, x1: number, y0: number, y1: number): Point[] {
  if (shape === 'round' || shape === 'oval') return roundRectPts(x0, x1, y0, y1, Math.min(x1 - x0, y1 - y0) / 2, 10);
  if (shape === 'trapezoid') {
    const k = (x1 - x0) * 0.12;
    return [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1 - k, y: y1 },
      { x: x0 + k, y: y1 },
    ];
  }
  return rectPts(x0, x1, y0, y1);
}

/** Нахлёст бортика на столешницу вокруг выреза, толщина бортика и стенок чаши, зазор до столешницы (без общих граней — без мерцания). */
const RIM_OVER = 15;
const RIM_T = 6;
const WALL_T = 2;
const SEAT = 0.5;
const STEEL = '#c3c8ce';
const BOWL_IN = '#aeb4bb';

const rectPts = (x0: number, x1: number, y0: number, y1: number): Point[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

/**
 * Мойка шкафа непрозрачными деталями (ТЗ «Регрессии», мерцание): бортик (на столешнице — врезная и накладная, под ней — подстольная)
 * и чаши — стенки и дно. Раньше чаша была полупрозрачной коробкой поверх полупрозрачных объёмов сифона и шлангов: при движении камеры
 * порядок прозрачных граней менялся — мерцание. Грани мойки не совпадают с гранями столешницы (зазор 0,5 мм).
 */
export function sinkSolidParts(v: Pick<Variant, 'countertops'> | null, f: Item, sink: SinkSpec): SinkSolidPart[] {
  const pl = sinkPlace(v, f, sink);
  const bs = bowls(pl, sink);
  const thick = pl.countertop?.thickness ?? CT_DEFAULT;
  const under = sink.mount === 'undermount';
  const flush = sink.mount === 'flush';
  // вровень: борт в уступе столешницы, верх борта на 0,5 мм ниже её верха
  const rimZ0 = under ? pl.top - thick - SEAT - RIM_T : flush ? pl.top - SEAT - RIM_T : pl.top + SEAT;
  const rimZ1 = rimZ0 + RIM_T;
  const out: SinkSolidPart[] = [];
  const o = under ? 30 : flush ? FLUSH_REBATE - 1 : RIM_OVER;
  const bowlPts = (b: Bowl, inset = 0) => (b.r ? roundRectPts(b.x0 + inset, b.x1 - inset, b.y0 + inset, b.y1 - inset, Math.max(1, b.r - inset), 8) : rectPts(b.x0 + inset, b.x1 - inset, b.y0 + inset, b.y1 - inset));
  out.push({
    key: 'sink:rim',
    poly: rimOutline(sink.shape, pl.x - pl.width / 2 - o, pl.x + pl.width / 2 + o, pl.y - pl.depth / 2 - o, pl.y + pl.depth / 2 + o),
    holes: bs.map((b) => bowlPts(b)),
    z0: rimZ0,
    z1: rimZ1,
    color: STEEL,
  });
  bs.forEach((b, i) => {
    const k = `sink:bowl:${i}`;
    const z1 = rimZ0;
    if (b.r) {
      // круглая / овальная чаша: дно и стенка-кольцо
      out.push({ key: `${k}:bottom`, poly: bowlPts(b), z0: b.z0, z1: b.z0 + WALL_T, color: BOWL_IN });
      out.push({ key: `${k}:wall`, poly: bowlPts(b), holes: [bowlPts(b, WALL_T)], z0: b.z0 + WALL_T, z1, color: BOWL_IN });
      const cx = (b.x0 + b.x1) / 2;
      const cy = (b.y0 + b.y1) / 2;
      out.push({ key: `${k}:drain`, poly: rectPts(cx - 35, cx + 35, cy - 35, cy + 35), z0: b.z0 + WALL_T + SEAT, z1: b.z0 + WALL_T + SEAT + 1, color: '#7d838a' });
      return;
    }
    out.push({ key: `${k}:bottom`, poly: rectPts(b.x0, b.x1, b.y0, b.y1), z0: b.z0, z1: b.z0 + WALL_T, color: BOWL_IN });
    out.push({ key: `${k}:wall-l`, poly: rectPts(b.x0, b.x0 + WALL_T, b.y0, b.y1), z0: b.z0 + WALL_T, z1, color: BOWL_IN });
    out.push({ key: `${k}:wall-r`, poly: rectPts(b.x1 - WALL_T, b.x1, b.y0, b.y1), z0: b.z0 + WALL_T, z1, color: BOWL_IN });
    out.push({ key: `${k}:wall-b`, poly: rectPts(b.x0 + WALL_T, b.x1 - WALL_T, b.y0, b.y0 + WALL_T), z0: b.z0 + WALL_T, z1, color: BOWL_IN });
    out.push({ key: `${k}:wall-f`, poly: rectPts(b.x0 + WALL_T, b.x1 - WALL_T, b.y1 - WALL_T, b.y1), z0: b.z0 + WALL_T, z1, color: BOWL_IN });
    // слив
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    out.push({ key: `${k}:drain`, poly: rectPts(cx - 35, cx + 35, cy - 35, cy + 35), z0: b.z0 + WALL_T + SEAT, z1: b.z0 + WALL_T + SEAT + 1, color: '#7d838a' });
  });
  return out;
}

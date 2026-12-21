// Детали корпусной мебели из параметров (model/cabinet.ts). Всё в локальных осях предмета:
// x — по ширине (−W/2…W/2), y — к фасаду (задняя грань −D/2, фасад +D/2), z — от низа предмета.
import { colLayout, treeZones } from '../../model/sectionTree';
import type { ZoneSpec } from '../../model/cabinet';
import { spanError, spanSections, spanSuffix } from '../../model/frontSpans';
import {
  cornerDepths,
  drawerHeights,
  frameOf,
  backPanelT,
  panelLook,
  panelT,
  rodLevel,
  sectionSpans,
  shelfLevels,
  type CabinetSpec,
  type HandleSpec,
  type OpenKind,
  type PanelKey,
  type SectionSpec,
} from '../../model/cabinet';
import { stackLayout, zoneFacadeKey } from '../../model/cabinetStack';
import { materialColor } from '../../model/materials';
import { lineIntersection } from '../segment';
import { pointInPolygon } from '../polygon';
import type { FurnitureItem, Point } from '../../model/types';
import { withMechanism } from '../kitchen/mechanism';
import { lightParts, slopeCut, topperParts } from './cabinetExtras';
import { applyLooks } from '../../model/partLooks';
import type { DrawerNotch } from '../../model/sink';
import { dwHinge, dwLayout } from '../../model/dishwasherModule';

export type PartRole =
  | 'side'
  | 'bottom'
  | 'top'
  | 'rail'
  | 'back'
  | 'partition'
  | 'plinth'
  | 'leg'
  | 'shelf'
  | 'rod'
  | 'basket'
  | 'door'
  | 'flap'
  | 'drawerFront'
  | 'drawerBox'
  | 'handle'
  | 'gola'
  | 'glass'
  /** Ниша под технику (тёмный фон). */
  | 'niche';

export interface CabinetPart {
  /** Устойчивый ключ детали: «sec:<id>:shelf:<id>», «sec:<id>:door:0», «body:left» … — по нему выбирается деталь. */
  key: string;
  role: PartRole;
  /** Подпись для пользователя. */
  name: string;
  /** Контур в плане (локальные оси) и высота. */
  poly: Point[];
  z0: number;
  z1: number;
  color: string;
  opacity?: number;
  sectionId?: string;
  /** Материал (декор) — для 3D-рисунка; цвет — основной цвет материала. */
  material?: string;
  /** Откидной фасад: куда открывается (зоны открывания). */
  opening?: OpenKind;
  /**
   * Своя ось поворота для зоны открывания (локальные оси): створка двери-книжки складывается вокруг петли в углу —
   * неподвижной вершины у неё нет. sweep — угол складывания, рад (со знаком).
   */
  pivot?: Point;
  sweep?: number;
}

export interface OpenState {
  /** Угол открывания дверей, градусы (0 — закрыты). */
  doorAngle: number;
  /** Насколько выдвинуты ящики, 0…1. */
  drawers: number;
  /** Скрыть фасады (показать наполнение). */
  hideFronts: boolean;
}

export const CLOSED: OpenState = { doorAngle: 0, drawers: 0, hideFronts: false };

const rect = (x0: number, x1: number, y0: number, y1: number): Point[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

/** Поворот точек вокруг (cx, cy) на угол a (рад) в плане. */
const rot = (pts: Point[], cx: number, cy: number, a: number): Point[] =>
  pts.map((p) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    return { x: cx + dx * Math.cos(a) - dy * Math.sin(a), y: cy + dx * Math.sin(a) + dy * Math.cos(a) };
  });

const HANDLE_COLOR_DARK = '#3d4249';

/** Все детали предмета (с угловым механизмом, если он задан и помещается — geometry/mechanism.ts). */
export function cabinetParts(f: Pick<FurnitureItem, 'width' | 'depth' | 'height' | 'tier'>, c: CabinetSpec, open: OpenState = CLOSED): CabinetPart[] {
  // пеленальный бортик: корпус ниже на его высоту
  const h = c.topper ? Math.max(100, f.height - c.topper) : f.height;
  const ff = h === f.height ? f : { ...f, height: h };
  let parts = cabinetPartsRaw(ff, c, open);
  if (c.spans?.length) parts = spanFrontParts(ff, c, open, parts);
  if (c.dishwasher) parts = dishwasherParts(ff, c, open, parts);
  if (c.mechanism) parts = withMechanism(ff, c, open, parts);
  if (c.light) parts = [...parts, ...lightParts(ff, c)];
  if (c.topper) parts = [...parts, ...topperParts(f, c, h)];
  if (c.slope) parts = slopeCut(f, c, parts);
  if (c.looks) parts = applyLooks(parts, c.looks);
  parts = reachableHandles(parts, (f as Partial<FurnitureItem>).elevation ?? 0);
  return numberTopDown(parts);
}

/** Ручка двери — на удобной высоте от пола, мм (13.12.2026: у высоких шкафов ручки были вверху двери). */
export const HANDLE_REACH = 1050;

/**
 * Ручки высоких дверей (дверь проходит через 1000…1300 от пола), стоящие выше 1300, — на HANDLE_REACH от пола.
 * Ручка «снизу» и двери антресолей / верхних шкафов не трогаются.
 */
function reachableHandles(parts: CabinetPart[], elev: number): CabinetPart[] {
  const doors = new Map(parts.filter((p) => p.role === 'door').map((p) => [p.key, p]));
  if (!doors.size) return parts;
  return parts.map((p) => {
    if (p.role !== 'handle' || !p.key.endsWith(':handle')) return p;
    const d = doors.get(p.key.slice(0, -':handle'.length));
    if (!d || elev + d.z0 > 1000 || elev + d.z1 < 1300) return p;
    const c = (p.z0 + p.z1) / 2;
    if (elev + c <= 1300) return p;
    const half = (p.z1 - p.z0) / 2;
    const target = Math.max(d.z0 + half + 50, Math.min(d.z1 - half - 50, HANDLE_REACH - elev));
    const dz = target - c;
    return { ...p, z0: p.z0 + dz, z1: p.z1 + dz };
  });
}

/**
 * Нумерация ящиков и полок сверху вниз (12.12.2026, просьба пользователя: «сверху вниз, слева направо»; секции и так слева направо).
 * В каждой секции (и плече углового — по хвосту названия «(…)») ящики — по верху фасада, полки — по высоте; короб ящика — тот же номер, что фасад.
 */
const NUM = /^(Ящик|Полка|Короб ящика) \d+(.*)$/;
function numberTopDown(parts: CabinetPart[]): CabinetPart[] {
  const drawerId = (key: string) => /:drawer:([^:]+)/.exec(key)?.[1];
  const rank = new Map<string, number>();
  const groups = new Map<string, { id: string; z: number }[]>();
  for (const p of parts) {
    const m = NUM.exec(p.name);
    if (!m || m[1] === 'Короб ящика') continue;
    const kind = m[1];
    const id = kind === 'Ящик' ? drawerId(p.key) : p.key;
    if (!id || (kind === 'Ящик' && p.role !== 'drawerFront')) continue;
    const g = `${p.sectionId ?? ''}|${kind}|${m[2]}`;
    const list = groups.get(g) ?? [];
    if (!list.some((x) => x.id === id)) list.push({ id, z: p.z1 });
    groups.set(g, list);
  }
  for (const [g, list] of groups) {
    list.sort((a, b) => b.z - a.z);
    list.forEach((x, i) => rank.set(`${g.split('|')[1]}|${x.id}`, i + 1));
  }
  if (!rank.size) return parts;
  return parts.map((p) => {
    const m = NUM.exec(p.name);
    if (!m) return p;
    const n = m[1] === 'Полка' ? rank.get(`Полка|${p.key}`) : rank.get(`Ящик|${drawerId(p.key)}`);
    return n ? { ...p, name: `${m[1]} ${n}${m[2]}` } : p;
  });
}

/** Детали корпуса без механизма. */
export function cabinetPartsRaw(f: Pick<FurnitureItem, 'width' | 'depth' | 'height' | 'tier'>, c: CabinetSpec, open: OpenState = CLOSED): CabinetPart[] {
  if (c.corner?.kind === 'L') return cornerParts(f, c, open);
  if (c.shape) return shapeParts(f, c, open);
  const fr = frameOf(f, c);
  const t = c.body;
  const out: CabinetPart[] = [];
  const BODY_ROLES = new Set<PartRole>(['side', 'bottom', 'top', 'rail', 'partition', 'plinth', 'shelf']);
  // деталь со своим материалом (корпус «по деталям») — общий материал к ней не применяется
  const add = (p: CabinetPart) => {
    if (p.z1 - p.z0 > 0.1) out.push(BODY_ROLES.has(p.role) && !('material' in p) && c.bodyMaterial ? { ...p, material: c.bodyMaterial } : p);
  };
  const backT = c.backKind === 'none' ? 0 : c.back;
  const yIn = fr.yBack + (c.backKind === 'overlay' ? backT : 0);
  const B = materialColor(c.bodyMaterial, c.bodyColor);
  /** Цвет и материал детали корпуса k: свои или общие. */
  const look = (k: PanelKey, base = B): Pick<CabinetPart, 'color' | 'material'> => {
    const l = panelLook(c, k);
    if (!l) return { color: base };
    return l.material ? { color: materialColor(l.material, base), material: l.material } : { color: l.color!, material: undefined };
  };
  const tL = panelT(c, 'left');
  const tR = panelT(c, 'right');
  const tB = panelT(c, 'bottom');
  const tT = panelT(c, 'top');

  // основание
  if (c.base.kind === 'plinth' && fr.b0 > 0) {
    const y1 = fr.yFront - c.base.setback;
    add({ key: 'base:plinth', role: 'plinth', name: 'Цоколь', poly: rect(-fr.W / 2 + t, fr.W / 2 - t, y1 - t, y1), z0: 0, z1: fr.b0, color: B });
  } else if (c.base.kind === 'legs' && fr.b0 > 0) {
    const s = 40;
    const ys = [yIn + 40, fr.yFront - c.base.setback - s];
    const xs = [-fr.W / 2 + 40, fr.W / 2 - 40 - s];
    let i = 0;
    for (const x of xs) for (const y of ys) add({ key: `base:leg${i++}`, role: 'leg', name: 'Опора', poly: rect(x, x + s, y, y + s), z0: 0, z1: fr.b0, color: '#3d4249' });
  }

  // корпус
  if (tL > 0) add({ key: 'body:left', role: 'side', name: 'Боковина левая', poly: rect(-fr.W / 2, -fr.W / 2 + tL, yIn, fr.yFront), z0: fr.b0, z1: fr.H, ...look('left') });
  if (tR > 0) add({ key: 'body:right', role: 'side', name: 'Боковина правая', poly: rect(fr.W / 2 - tR, fr.W / 2, yIn, fr.yFront), z0: fr.b0, z1: fr.H, ...look('right') });
  if (tB > 0) add({ key: 'body:bottom', role: 'bottom', name: 'Дно', poly: rect(fr.x0, fr.x1, yIn, fr.yFront), z0: fr.b0, z1: fr.b0 + tB, ...look('bottom') });
  if (tT > 0 && c.topKind === 'full') add({ key: 'body:top', role: 'top', name: 'Крышка', poly: rect(fr.x0, fr.x1, yIn, fr.yFront), z0: fr.H - tT, z1: fr.H, ...look('top') });
  else if (tT > 0 && c.sink) {
    // под мойкой царги на ребро (вертикально, 100) — чаша проходит между ними
    add({ key: 'body:railFront', role: 'rail', name: 'Царга передняя (на ребро)', poly: rect(fr.x0, fr.x1, fr.yFront - tT, fr.yFront), z0: fr.H - 100, z1: fr.H, ...look('top') });
    add({ key: 'body:railBack', role: 'rail', name: 'Царга задняя (на ребро)', poly: rect(fr.x0, fr.x1, yIn, yIn + tT), z0: fr.H - 100, z1: fr.H, ...look('top') });
  } else if (tT > 0) {
    add({ key: 'body:railFront', role: 'rail', name: 'Царга передняя', poly: rect(fr.x0, fr.x1, fr.yFront - 100, fr.yFront), z0: fr.H - tT, z1: fr.H, ...look('top') });
    add({ key: 'body:railBack', role: 'rail', name: 'Царга задняя', poly: rect(fr.x0, fr.x1, yIn, yIn + 100), z0: fr.H - tT, z1: fr.H, ...look('top') });
  }
  if (backT > 0) {
    const yb = c.backKind === 'groove' ? fr.yBack + 10 : fr.yBack;
    const [bx0, bx1] = c.backKind === 'groove' ? [fr.x0 - 6, fr.x1 + 6] : [-fr.W / 2, fr.W / 2];
    add({
      key: 'body:back',
      role: 'back',
      name: 'Задняя стенка',
      poly: rect(bx0, bx1, yb, yb + backT),
      z0: fr.b0 + (c.backKind === 'groove' ? Math.max(0, tB - 6) : 0),
      z1: fr.H - (c.backKind === 'groove' ? Math.max(0, tT - 6) : 0),
      // ДСП как корпус — цвет и материал корпуса (своя отделка детали главнее)
      ...(c.backBoard && !panelLook(c, 'back') ? { color: B, ...(c.bodyMaterial ? { material: c.bodyMaterial } : {}) } : look('back', '#d9d3c8')),
    });
  }

  // декоративная задняя панель в цвет фасада — от пола до верха, во всю ширину (закрывает и цоколь сзади)
  const bp = backPanelT(c);
  if (bp > 0)
    add({
      key: 'body:backPanel',
      role: 'side',
      name: 'Задняя декоративная панель',
      poly: rect(-fr.W / 2, fr.W / 2, -fr.D / 2, -fr.D / 2 + bp),
      z0: 0,
      z1: fr.H,
      color: materialColor(c.facadeMaterial, c.facadeColor),
      ...(c.facadeMaterial ? { material: c.facadeMaterial } : {}),
    });

  const spans = sectionSpans(c, fr);
  const innerH = fr.z1 - fr.z0;
  const yShelf0 = yIn + (c.backKind === 'groove' ? 10 + backT : 0);
  const gola = c.handle.kind === 'gola';
  const golaH = gola ? 30 : 0;

  // перегородки
  for (let i = 1; i < spans.length; i++) {
    const x0 = spans[i - 1].x1;
    add({ key: `body:partition${i}`, role: 'partition', name: `Перегородка ${i}`, poly: rect(x0, x0 + t, yIn, fr.yFront), z0: fr.z0, z1: fr.z1, color: B });
  }

  // профиль Gola — реальная деталь (С-профиль под крышкой по всей ширине)
  if (gola) {
    add({ key: 'handle:gola', role: 'gola', name: 'Профиль Gola', poly: rect(-fr.W / 2, fr.W / 2, fr.yFront - 26, fr.yFront), z0: fr.H - golaH - 26, z1: fr.H - golaH, color: '#b9bec5' });
  }

  c.sections.forEach((sec, si) => {
    // sp, fx0, fx1 — диапазон текущей части секции; колонки зоны «split» временно их сужают
    let sp = spans[si];
    const pfx = `sec:${sec.id}`;
    // полки
    const levels = shelfLevels(sec, innerH, t);
    sec.shelves.forEach((sh, k) => {
      const th = sh.thickness ?? t;
      const depth = sh.depth ?? fr.yFront - c.shelfInset - yShelf0;
      add({
        key: `${pfx}:shelf:${sh.id}`,
        role: 'shelf',
        name: `Полка ${k + 1}`,
        poly: rect(sp.x0, sp.x1, yShelf0, Math.min(fr.yFront, yShelf0 + depth)),
        z0: fr.z0 + levels[k] - th,
        z1: fr.z0 + levels[k],
        color: B,
        sectionId: sec.id,
      });
    });
    if (sec.rod) {
      const zr = fr.z0 + rodLevel(sec, innerH, t);
      const yc = (yShelf0 + fr.yFront) / 2;
      add({ key: `${pfx}:rod`, role: 'rod', name: 'Штанга', poly: rect(sp.x0, sp.x1, yc - 12, yc + 12), z0: zr - 25, z1: zr, color: '#9aa1aa', sectionId: sec.id });
    }
    // вертикальные перегородки внутри секции
    (sec.dividers ?? []).forEach((dv, k) => {
      const cx = Math.max(sp.x0 + t / 2, Math.min(sp.x1 - t / 2, sp.x0 + dv.x));
      const z0 = fr.z0 + Math.max(0, Math.min(dv.z0, dv.z1));
      const z1 = fr.z0 + Math.min(innerH, Math.max(dv.z0, dv.z1));
      add({
        key: `${pfx}:divider:${dv.id}`,
        role: 'partition',
        name: `Перегородка в секции ${k + 1}`,
        poly: rect(cx - t / 2, cx + t / 2, yShelf0, fr.yFront - c.shelfInset),
        z0,
        z1,
        color: B,
        sectionId: sec.id,
      });
    });
    // выдвижные сетчатые корзины: каркас (дно + 4 бортика), выдвигаются вместе с ящиками
    (sec.baskets ?? []).forEach((bk, k) => {
      const depth = fr.yFront - c.shelfInset - yShelf0 - 10;
      const out0 = open.drawers * depth * 0.85;
      const bx0 = sp.x0 + 12;
      const bx1 = sp.x1 - 12;
      const by0 = yShelf0 + 10 + out0;
      const by1 = by0 + depth;
      const z0 = fr.z0 + Math.max(0, bk.z);
      const z1 = Math.min(fr.z1, z0 + bk.height);
      const wire = { role: 'basket' as const, color: '#aeb4bc', sectionId: sec.id, name: `Корзина ${k + 1}` };
      add({ ...wire, key: `${pfx}:basket:${bk.id}`, poly: rect(bx0, bx1, by0, by1), z0, z1: z0 + 4 });
      add({ ...wire, key: `${pfx}:basket:${bk.id}:l`, poly: rect(bx0, bx0 + 4, by0, by1), z0, z1 });
      add({ ...wire, key: `${pfx}:basket:${bk.id}:r`, poly: rect(bx1 - 4, bx1, by0, by1), z0, z1 });
      add({ ...wire, key: `${pfx}:basket:${bk.id}:b`, poly: rect(bx0, bx1, by0, by0 + 4), z0, z1 });
      add({ ...wire, key: `${pfx}:basket:${bk.id}:f`, poly: rect(bx0, bx1, by1 - 4, by1), z0, z1 });
    });
    if (sec.front === 'open' && !sec.zones) return;

    // фасадная зона секции (накладные фасады перекрывают боковины и половину перегородок)
    let fx0 = (si === 0 ? -fr.W / 2 : sp.x0 - t / 2) + c.gap / 2;
    let fx1 = (si === spans.length - 1 ? fr.W / 2 : sp.x1 + t / 2) - c.gap / 2;
    const fz0 = fr.b0 + c.gap / 2;
    const fz1 = fr.H - c.gap / 2 - golaH;
    const yF0 = fr.yFront;
    const yF1 = fr.yFront + c.facade;
    const handle: HandleSpec = { ...c.handle, ...(sec.handle ?? {}) };

    if (sec.zones) {
      zoneFronts();
      return;
    }

    // ящики снизу
    // внутренние ящики (за дверью): свой щиток в цвет корпуса, двери закрывают всю высоту
    const inner = !!sec.drawersInside && sec.front !== 'drawers';
    const dh = drawerHeights(sec, inner ? innerH : fz1 - fz0, c.gap);
    // ящики сверху (над дверью) — стопка от верха фасадной зоны, двери под ней
    const onTop = !!sec.drawersOnTop && sec.front === 'doors' && !inner && dh.length > 0;
    const drawersH = dh.reduce((a, b) => a + b, 0) + c.gap * Math.max(0, dh.length - 1);
    let z = onTop ? fz1 - drawersH : fz0;
    let doorTop = fz1;
    let zi = fr.z0 + 5;
    sec.drawers.forEach((dr, k) => {
      const h = dh[k];
      const out0 = open.drawers * Math.min(fr.yFront - yIn - 20, dr.depth ?? fr.yFront - yShelf0 - 30); // полное выдвижение на глубину короба
      if (inner) {
        const yI1 = fr.yFront - 22 + out0;
        add({ key: `${pfx}:drawer:${dr.id}`, role: 'drawerFront', name: `Внутренний ящик ${k + 1}`, poly: rect(sp.x0 + 3, sp.x1 - 3, yI1 - t, yI1), z0: zi, z1: zi + h, color: B, sectionId: sec.id });
        const bx0 = sp.x0 + 16;
        const bx1 = sp.x1 - 16;
        const by0 = yShelf0 + 30 + out0;
        const by1 = yI1 - t;
        for (const [nm, poly] of [
          ['лев', rect(bx0, bx0 + 12, by0, by1)],
          ['прав', rect(bx1 - 12, bx1, by0, by1)],
          ['зад', rect(bx0, bx1, by0, by0 + 12)],
          ['низ', rect(bx0, bx1, by0, by1)],
        ] as const)
          add({
            key: `${pfx}:drawer:${dr.id}:box${nm}`,
            role: 'drawerBox',
            name: `Короб ящика ${k + 1}`,
            poly,
            z0: zi + 10,
            z1: nm === 'низ' ? zi + 18 : zi + Math.max(40, h - 30),
            color: '#d8dbe0',
            sectionId: sec.id,
          });
        zi += h + c.gap;
        return;
      }
      const zTop = z + h;
      outerDrawer(dr, k, z, zTop);
      z = zTop + c.gap;
    });
    function outerDrawer(dr: { id: string; fill: string; depth?: number; notch?: DrawerNotch }, k: number, z: number, zTop: number) {
      const out0 = open.drawers * Math.min(fr.yFront - yIn - 20, dr.depth ?? fr.yFront - yShelf0 - 30);
      if (!open.hideFronts) {
        facadePanel(c, sec, `drawer:${dr.id}`, `${pfx}:drawer:${dr.id}`, `Ящик ${k + 1}`, 'drawerFront', fx0, fx1, z, zTop, yF0 + out0, yF1 + out0).forEach(add);
        handleParts(ownHandle(handle, sec, `drawer:${dr.id}`), `${pfx}:drawer:${dr.id}`, fx0, fx1, z, zTop, yF1 + out0, 'drawer').forEach(add);
      }
      // короб ящика — внутреннее наполнение
      const bx0 = sp.x0 + 13;
      const bx1 = sp.x1 - 13;
      const by0 = Math.max(yShelf0 + 10, fr.yFront - (dr.depth ?? fr.yFront - yShelf0 - 30)) + out0;
      const by1 = fr.yFront + out0;
      const bz0 = Math.max(fr.z0, z + 15);
      const bz1 = Math.max(bz0 + 40, zTop - 40);
      const boxPart = (nm: string, name: string, poly: Point[], z0: number, z1: number) =>
        add({ key: `${pfx}:drawer:${dr.id}:box${nm}`, role: 'drawerBox', name, poly, z0, z1, color: '#d8dbe0', sectionId: sec.id });
      boxPart('лев', `Короб ящика ${k + 1}`, rect(bx0, bx0 + 12, by0, by1), bz0, bz1);
      boxPart('прав', `Короб ящика ${k + 1}`, rect(bx1 - 12, bx1, by0, by1), bz0, bz1);
      // П-образная выемка вокруг сифона — от задней стенки вперёд на depth. На всю высоту короба (обычный П-ящик) — в плане
      // буква П, дно тоже с вырезом; ниже — карман сверху, дно ящика под ним остаётся.
      const nt = dr.notch;
      const nx0 = nt ? Math.max(bx0 + 32, nt.x - nt.width / 2) : 0;
      const nx1 = nt ? Math.min(bx1 - 32, nt.x + nt.width / 2) : 0;
      const nd = nt ? Math.min(nt.depth, by1 - by0 - 60) : 0;
      if (nt && nx1 - nx0 > 40 && nd > 20) {
        const full = nt.height >= bz1 - bz0 - 8;
        const nzB = full ? bz0 : Math.max(bz0 + 30, bz1 - nt.height);
        const pn = `П-выемка ящика ${k + 1}`;
        const kb = `Короб ящика ${k + 1}`;
        boxPart('зад1', kb, rect(bx0, nx0, by0, by0 + 12), bz0, bz1);
        boxPart('зад2', kb, rect(nx1, bx1, by0, by0 + 12), bz0, bz1);
        if (full) {
          boxPart('bottom', `Дно ящика ${k + 1}`, rect(bx0, nx0, by0, by1), bz0, bz0 + 8);
          boxPart('bottom2', `Дно ящика ${k + 1}`, rect(nx1, bx1, by0, by1), bz0, bz0 + 8);
          boxPart('bottom3', `Дно ящика ${k + 1}`, rect(nx0, nx1, by0 + nd, by1), bz0, bz0 + 8);
        } else {
          boxPart('bottom', `Дно ящика ${k + 1}`, rect(bx0, bx1, by0, by1), bz0, bz0 + 8);
          boxPart('задН', kb, rect(nx0, nx1, by0, by0 + 12), bz0, nzB);
          boxPart('выемД', pn, rect(nx0, nx1, by0, by0 + nd), nzB - 8, nzB);
        }
        boxPart('выемЛ', pn, rect(nx0, nx0 + 12, by0, by0 + nd), nzB, bz1);
        boxPart('выемП', pn, rect(nx1 - 12, nx1, by0, by0 + nd), nzB, bz1);
        boxPart('выемФ', pn, rect(nx0, nx1, by0 + nd - 12, by0 + nd), nzB, bz1);
      } else {
        boxPart('bottom', `Дно ящика ${k + 1}`, rect(bx0, bx1, by0, by1), bz0, bz0 + 8);
        boxPart('зад', `Короб ящика ${k + 1}`, rect(bx0, bx1, by0, by0 + 12), bz0, bz1);
      }
      if (dr.fill === 'waste') {
        // сортировка мусора: два ведра в передней части короба (за выемкой)
        const yb0 = (nt ? by0 + nd : by0) + 15;
        const yb1 = by1 - 15;
        const mid = (bx0 + bx1) / 2;
        if (yb1 - yb0 > 100)
          for (const [i, [a, b]] of [
            [bx0 + 20, mid - 5],
            [mid + 5, bx1 - 20],
          ].entries())
            boxPart(`ведро${i}`, 'Ведро сортировки', rect(a, b, yb0, yb1), bz0 + 8, Math.max(bz0 + 60, bz1 - 10));
      } else if (dr.fill !== 'none') {
        // органайзер / корзина / разделители — перегородки внутри короба
        const n = dr.fill === 'dividers' ? 2 : 3;
        for (let i = 1; i <= n; i++) {
          const xx = bx0 + ((bx1 - bx0) * i) / (n + 1);
          add({
            key: `${pfx}:drawer:${dr.id}:div${i}`,
            role: 'drawerBox',
            name: 'Разделитель',
            poly: rect(xx - 4, xx + 4, by0, by1),
            z0: bz0 + 8,
            z1: Math.min(bz1, bz0 + 70),
            color: '#c7cbd1',
            sectionId: sec.id,
          });
        }
      }
    }
    if (onTop) {
      doorTop = fz1 - drawersH - c.gap;
      z = fz0;
    }

    // ниши под технику: полки-опоры снизу и сверху, тёмный фон у открытых (духовка, СВЧ)
    const openNiches: [number, number][] = [];
    for (const n of sec.niches ?? []) {
      const r = nicheParts(n);
      if (r) openNiches.push(r);
    }
    function nicheParts(n: { id: string; kind: keyof typeof NICHE_LABEL; bottom: number; height: number }): [number, number] | null {
      const nz0 = fz0 + n.bottom;
      const nz1 = nz0 + n.height;
      const covered = n.kind === 'dishwasher' || n.kind === 'fridge' || n.kind === 'washer';
      if (nz0 > fr.z0 + 5)
        add({ key: `${pfx}:niche:${n.id}:bottom`, role: 'shelf', name: 'Полка под техникой', poly: rect(sp.x0, sp.x1, yShelf0, fr.yFront), z0: nz0 - t, z1: nz0, color: B, sectionId: sec.id });
      if (nz1 < fr.z1 - 5)
        add({ key: `${pfx}:niche:${n.id}:top`, role: 'shelf', name: 'Полка над техникой', poly: rect(sp.x0, sp.x1, yShelf0, fr.yFront), z0: nz1, z1: nz1 + t, color: B, sectionId: sec.id });
      if (!covered) {
        add({
          key: `${pfx}:niche:${n.id}`,
          role: 'niche',
          name: `Ниша: ${NICHE_LABEL[n.kind]}`,
          poly: rect(sp.x0, sp.x1, yShelf0, yShelf0 + 4),
          z0: nz0,
          z1: nz1,
          color: '#3a3d42',
          sectionId: sec.id,
        });
        return [nz0 - c.gap / 2, nz1 + c.gap / 2];
      }
      return null;
    }

    if (sec.front === 'drawers' || z >= doorTop - 50) return;
    if (open.hideFronts) return;
    if (sec.front === 'blind') {
      // глухая панель (слепая часть углового модуля)
      facadePanel(c, sec, 'blind', `${pfx}:blind`, 'Глухая панель', 'flap', fx0, fx1, z, fz1, yF0, yF1).forEach(add);
      return;
    }
    if (sec.front === 'flap') {
      flapParts(`${pfx}:flap`, 'flap', sec.opening, z, fz1);
      return;
    }
    function flapParts(key: string, suffix: string, op: OpenKind, fzBottom: number, fzTop: number) {
      const z = fzBottom;
      let poly = rect(fx0, fx1, yF0, yF1);
      let z0 = z;
      let z1 = fzTop;
      const fz1 = fzTop;
      if (open.doorAngle > 0) {
        if (op === 'lift') {
          z0 += (fz1 - z) * 0.9;
          z1 += (fz1 - z) * 0.9;
        } else {
          // откидная: лежит горизонтально перед корпусом (вверх — у верхнего края, вниз — у нижнего)
          const hgt = fz1 - z;
          poly = rect(fx0, fx1, yF1, yF1 + hgt);
          if (op === 'up') {
            z0 = fz1;
            z1 = fz1 + c.facade;
          } else {
            z0 = z;
            z1 = z + c.facade;
          }
        }
      }
      const look = facadeLook(c, sec, suffix);
      const glass = look.style === 'glass';
      add({
        key,
        role: 'flap',
        name: op === 'lift' ? 'Фасад (подъёмник)' : 'Фасад откидной',
        poly,
        z0,
        z1,
        color: glass ? '#bfe0f5' : look.color,
        material: glass ? undefined : look.material,
        opacity: glass ? 0.5 : undefined,
        sectionId: sec.id,
        opening: op,
      });
      if (open.doorAngle === 0) handleParts(ownHandle(handle, sec, suffix), key, fx0, fx1, z, fz1, yF1, op === 'down' ? 'flapDown' : 'flapUp').forEach(add);
    }

    // двери: ряды по высоте (нижний — остаток, верхние — sec.rows), в ряду 1 или 2 двери (доля первой — doorSplit)
    const n = sec.doors;
    const rows = sec.rows ?? [];
    const zRows: [number, number][] = [];
    let zTop = doorTop;
    for (const h of [...rows].reverse()) {
      zRows.unshift([zTop - h, zTop]);
      zTop -= h + c.gap;
    }
    zRows.unshift([z, zTop]);
    if (openNiches.length) {
      // открытые ниши вырезают фасад: двери — на свободных участках между ними
      const free: [number, number][] = [];
      let cur = z;
      for (const [a, b] of [...openNiches].sort((p1, p2) => p1[0] - p2[0])) {
        if (a - cur > 80) free.push([cur, Math.min(a, doorTop)]);
        cur = Math.max(cur, b);
      }
      if (doorTop - cur > 80) free.push([cur, doorTop]);
      zRows.splice(0, zRows.length, ...free);
    }
    zRows.forEach(([rz0, rz1], r) => {
      if (rz1 - rz0 < 50) return;
      doorParts(n, sec.opening, sec.doorSplit, rz0, rz1, r > 0, (k) => (r === 0 ? `door:${k}` : `door:r${r}:${k}`), r > 0 ? ` (ряд ${r + 1})` : '');
    });

    function doorParts(n: 1 | 2, opening: OpenKind, doorSplit: number | undefined, rz0: number, rz1: number, upperRow: boolean, suffixOf: (k: number) => string, nameTail: string) {
      const split = n === 2 ? Math.min(0.85, Math.max(0.15, doorSplit ?? 0.5)) : 1;
      const total = fx1 - fx0 - (n - 1) * c.gap;
      for (let k = 0; k < n; k++) {
        const dw = n === 2 ? (k === 0 ? total * split : total * (1 - split)) : total;
        const x0 = k === 0 ? fx0 : fx0 + total * split + c.gap;
        const x1 = x0 + dw;
        const hingeLeft = n === 2 ? k === 0 : opening !== 'right';
        const suffix = suffixOf(k);
        const key = `${pfx}:${suffix}`;
        const sliding = opening === 'sliding';
        const yOff = sliding && k === 1 ? c.facade + 4 : 0;
        const nm = (n === 2 ? (k === 0 ? 'Дверь левая' : 'Дверь правая') : 'Дверь') + nameTail;
        const own = ownHandle(handle, sec, suffix);
        const h = upperRow ? { ...own, place: 'bottom' as const } : own;
        const parts: CabinetPart[] = [
          ...facadePanel(c, sec, suffix, key, nm, 'door', x0, x1, rz0, rz1, yF0 + yOff, yF1 + yOff),
          ...(sliding ? [] : handleParts(h, key, x0, x1, rz0, rz1, yF1 + yOff + facadeRelief(c, sec, suffix), hingeLeft ? 'doorL' : 'doorR')),
        ];
        if (open.doorAngle > 0 && !sliding) {
          // поворот вокруг петли наружу (к +y)
          const ang = ((hingeLeft ? 1 : -1) * open.doorAngle * Math.PI) / 180;
          const hx = hingeLeft ? x0 : x1;
          for (const p of parts) p.poly = rot(p.poly, hx, yF0, ang);
        } else if (open.doorAngle > 0 && sliding && k === 1) {
          for (const p of parts) p.poly = p.poly.map((q) => ({ x: q.x - dw * 0.9, y: q.y }));
        }
        parts.forEach(add);
      }
    }

    /** Фасады по зонам секции (снизу вверх): ящики, двери, откидные, глухие панели, ниши; открытая часть — без фасада. */
    function zoneFronts() {
      const doorCount = treeZones(sec.zones!).filter((z) => z.kind === 'door').length;
      let drawerNo = 0;
      let doorNo = 0;
      stack(sec.zones!, fz0, fz1 - fz0);
      /** Зоны снизу вверх в диапазоне [zb, zb + H] по высоте и [fx0, fx1] по ширине; «split» — колонки (рекурсивно). */
      function stack(zones: ZoneSpec[], zb: number, H: number) {
        const L = stackLayout(zones, H, c.gap);
        for (const b of L.boxes) {
          const z = b.zone;
          const a = zb + b.z0;
          const e = zb + b.z1;
          if (e - a < 1) continue;
          if (z.kind === 'split' && z.cols?.length) {
            splitCols(z, a, e);
            continue;
          }
          // ниша — по положению зоны (у двери с нишей за ней — от низа двери, своя высота)
          const nn = z.nicheId ? sec.niches?.find((x) => x.id === z.nicheId) : undefined;
          if (nn) nicheParts({ ...nn, bottom: a - fz0, height: z.kind === 'niche' ? b.z1 - b.z0 : nn.height });
          if (z.kind === 'drawer') {
            outerDrawer({ id: z.id, fill: z.fill ?? 'none', depth: z.depth, notch: z.notch }, drawerNo++, a, e);
            continue;
          }
          if (open.hideFronts) continue;
          if (z.kind === 'door') {
            doorNo++;
            doorParts(z.doors ?? 1, z.opening ?? 'left', z.doorSplit, a, e, doorNo > 1, (k) => zoneFacadeKey(z, k), doorCount > 1 ? ` ${doorNo}` : '');
          } else if (z.kind === 'flap') flapParts(`${pfx}:${zoneFacadeKey(z)}`, zoneFacadeKey(z), z.opening ?? 'up', a, e);
          else if (z.kind === 'blind') facadePanel(c, sec, zoneFacadeKey(z), `${pfx}:${zoneFacadeKey(z)}`, 'Глухая панель', 'flap', fx0, fx1, a, e, yF0, yF1).forEach(add);
        }
      }
      /** Колонки зоны «split»: стойка корпуса между колонками, у каждой — свои зоны в своём диапазоне ширины. */
      function splitCols(z: ZoneSpec, a: number, e: number) {
        const save = { sp, fx0, fx1 };
        const C = colLayout(z.cols!, save.fx1 - save.fx0, c.gap);
        const n = C.boxes.length;
        const mids = C.boxes.slice(0, -1).map((b, i) => save.fx0 + (b.x1 + C.boxes[i + 1].x0) / 2);
        mids.forEach((xb, i) => {
          const zz0 = Math.max(fr.z0, a - c.gap / 2);
          const zz1 = Math.min(fr.z1, e + c.gap / 2);
          if (zz1 - zz0 > 1)
            add({
              key: `${pfx}:col:${z.id}:post${i + 1}`,
              role: 'partition',
              name: `Стойка между колонками ${i + 1}`,
              poly: rect(xb - t / 2, xb + t / 2, yIn, fr.yFront),
              z0: zz0,
              z1: zz1,
              color: B,
              sectionId: sec.id,
            });
        });
        C.boxes.forEach((b, i) => {
          fx0 = save.fx0 + b.x0;
          fx1 = save.fx0 + b.x1;
          sp = { x0: i === 0 ? save.sp.x0 : mids[i - 1] + t / 2, x1: i === n - 1 ? save.sp.x1 : mids[i] - t / 2 };
          stack(b.col.zones, a, e - a);
        });
        ({ sp, fx0, fx1 } = save);
      }
    }
  });
  return out;
}

/**
 * Модуль под посудомойку (п. 39–42): над, под и за нишей машины корпуса нет — дно, верх/царги, задняя стенка и опоры только у хранения
 * (машина стоит на полу, сверху столешница). Общий фасад — одна панель во всю ширину вместо фасадов секций: откидной (на двери машины)
 * или распашная дверь (петли — dwHinge), ручка — общая.
 */
function dishwasherParts(f: Pick<FurnitureItem, 'width' | 'depth' | 'height'>, c: CabinetSpec, open: OpenState, parts: CabinetPart[]): CabinetPart[] {
  const L = dwLayout(f, c);
  const d = c.dishwasher;
  if (!L || !d) return parts;
  const [lo, hi] = L.zone;
  const CUT = new Set<PartRole>(['bottom', 'top', 'rail', 'back']);
  const xr = (p: CabinetPart) => [Math.min(...p.poly.map((q) => q.x)), Math.max(...p.poly.map((q) => q.x))];
  let out: CabinetPart[] = [];
  for (const p of parts) {
    if (p.key.startsWith('body:') && CUT.has(p.role)) {
      // прямоугольник детали без полосы машины (полоса — у края модуля, остаётся одна часть)
      const [a, b] = xr(p);
      // остаётся бо́льшая из частей по сторонам полосы (паз задней стенки может выходить за край на 6 мм)
      const l: [number, number] = [a, Math.min(b, lo)];
      const r: [number, number] = [Math.max(a, hi), b];
      const keep = l[1] - l[0] >= r[1] - r[0] ? l : r;
      if (keep[1] - keep[0] < 1) continue;
      out.push({ ...p, poly: p.poly.map((q) => ({ x: q.x <= (a + b) / 2 ? keep[0] : keep[1], y: q.y })) });
      continue;
    }
    if (p.role === 'leg') {
      const [a, b] = xr(p);
      if ((a + b) / 2 > lo && (a + b) / 2 < hi) continue;
    }
    out.push(p);
  }
  if (d.front !== 'common-flap' && d.front !== 'common-door') return out;
  // общий фасад: снять фасады секций (двери, откидные, наружные ящики — с рамками, стеклом и ручками), внутренние ящики остаются
  const fronts = out
    .filter(
      (p) =>
        (p.role === 'door' || p.role === 'flap' || (p.role === 'drawerFront' && !p.name.startsWith('Внутренний'))) &&
        !p.key.includes(':frame') &&
        !p.key.includes(':glass') &&
        !p.key.endsWith(':handle'),
    )
    .map((p) => p.key);
  out = out.filter((p) => !fronts.some((k) => p.key === k || p.key.startsWith(`${k}:`)));
  if (open.hideFronts) return out;
  const fr = frameOf(f, c);
  const golaH = c.handle.kind === 'gola' ? 30 : 0;
  const fx0 = -fr.W / 2 + c.gap / 2;
  const fx1 = fr.W / 2 - c.gap / 2;
  const fz0 = fr.b0 + c.gap / 2;
  const fz1 = fr.H - c.gap / 2 - golaH;
  const yF0 = fr.yFront;
  const yF1 = fr.yFront + c.facade;
  const sec = L.dw;
  const key = `sec:${sec.id}:common`;
  const handle = ownHandle({ ...c.handle, ...(sec.handle ?? {}) }, sec, 'common');
  if (d.front === 'common-flap') {
    if (open.doorAngle > 0) {
      // откинут вместе с дверью машины: лежит перед модулем у низа
      const look = facadeLook(c, sec, 'common');
      out.push({
        key,
        role: 'flap',
        name: 'Общий фасад (на двери посудомойки)',
        poly: rect(fx0, fx1, yF1, yF1 + (fz1 - fz0)),
        z0: fz0,
        z1: fz0 + c.facade,
        color: look.color,
        material: look.material,
        sectionId: sec.id,
        opening: 'down',
      });
    } else {
      for (const p of facadePanel(c, sec, 'common', key, 'Общий фасад (на двери посудомойки)', 'flap', fx0, fx1, fz0, fz1, yF0, yF1)) out.push({ ...p, opening: 'down' });
      out.push(...handleParts(handle, key, fx0, fx1, fz0, fz1, yF1 + facadeRelief(c, sec, 'common'), 'flapDown'));
    }
    return out;
  }
  const hingeLeft = dwHinge(d) === 'left';
  const door = [
    ...facadePanel(c, sec, 'common', key, 'Общая дверь', 'door', fx0, fx1, fz0, fz1, yF0, yF1),
    ...handleParts(handle, key, fx0, fx1, fz0, fz1, yF1 + facadeRelief(c, sec, 'common'), hingeLeft ? 'doorL' : 'doorR'),
  ];
  if (open.doorAngle > 0) {
    const ang = ((hingeLeft ? 1 : -1) * open.doorAngle * Math.PI) / 180;
    for (const p of door) p.poly = rot(p.poly, hingeLeft ? fx0 : fx1, yF0, ang);
  }
  out.push(...door);
  return out;
}

const FRONT_ROLES = new Set<PartRole>(['door', 'flap', 'drawerFront']);
/** Лицевая деталь фасада (без рамок, стекла, ручек; не внутренний ящик). */
const mainFront = (p: CabinetPart) => FRONT_ROLES.has(p.role) && !p.name.startsWith('Внутренний') && !/:(frame|glass|handle)/.test(p.key);

/**
 * Общие фасады на несколько секций (model/frontSpans.ts): фасады этих секций в пределах высоты общего снимаются
 * (вместе с рамками, стеклом и ручками), вместо них — одна дверь, две двери или откидной во всю ширину закрытых фасадов.
 */
function spanFrontParts(f: Pick<FurnitureItem, 'width' | 'depth' | 'height' | 'tier'>, c: CabinetSpec, open: OpenState, parts: CabinetPart[]): CabinetPart[] {
  if (c.corner || c.shape) return parts;
  const isClosed = open.doorAngle === 0 && open.drawers === 0 && !open.hideFronts;
  const closed = isClosed ? parts : cabinetPartsRaw(f, c, CLOSED);
  const fr = frameOf(f, c);
  const yF0 = fr.yFront;
  const yF1 = fr.yFront + c.facade;
  let out = parts;
  for (const sp of c.spans ?? []) {
    if (spanError(c, sp)) continue;
    const idx = spanSections(c, sp);
    const ids = new Set(idx.map((i) => c.sections[i].id));
    const lo = sp.z0 ?? -Infinity;
    const hi = sp.z1 ?? Infinity;
    const covered = closed.filter((p) => p.sectionId && ids.has(p.sectionId) && mainFront(p) && (p.z0 + p.z1) / 2 > lo && (p.z0 + p.z1) / 2 < hi);
    if (!covered.length) continue;
    const xs = covered.flatMap((p) => p.poly.map((q) => q.x));
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const z0 = Math.min(...covered.map((p) => p.z0));
    const z1 = Math.max(...covered.map((p) => p.z1));
    const keys = covered.map((p) => p.key);
    out = out.filter((p) => !((FRONT_ROLES.has(p.role) || p.role === 'glass' || p.role === 'handle') && keys.some((k) => p.key === k || p.key.startsWith(`${k}:`))));
    if (open.hideFronts) continue;
    const sec = c.sections[idx[0]];
    const suffix = spanSuffix(sp.id);
    const base = `span:${sp.id}`;
    const handle = ownHandle({ ...c.handle, ...(sec.handle ?? {}) }, sec, suffix);
    const relief = facadeRelief(c, sec, suffix);
    if (sp.kind === 'flap') {
      const op = sp.opening === 'down' || sp.opening === 'lift' ? sp.opening : 'up';
      const key = `${base}:flap`;
      if (open.doorAngle > 0) {
        const look = facadeLook(c, sec, suffix);
        if (op === 'lift') {
          const dz = (z1 - z0) * 0.9;
          for (const p of facadePanel(c, sec, suffix, key, 'Общий фасад (подъёмник)', 'flap', x0, x1, z0 + dz, z1 + dz, yF0, yF1)) out.push({ ...p, opening: op });
        } else {
          const zz = op === 'up' ? z1 : z0;
          out.push({
            key,
            role: 'flap',
            name: 'Общий фасад откидной',
            poly: rect(x0, x1, yF1, yF1 + (z1 - z0)),
            z0: zz,
            z1: zz + c.facade,
            color: look.color,
            material: look.material,
            sectionId: sec.id,
            opening: op,
          });
        }
      } else {
        for (const p of facadePanel(c, sec, suffix, key, op === 'lift' ? 'Общий фасад (подъёмник)' : 'Общий фасад откидной', 'flap', x0, x1, z0, z1, yF0, yF1)) out.push({ ...p, opening: op });
        out.push(...handleParts(handle, key, x0, x1, z0, z1, yF1 + relief, op === 'down' ? 'flapDown' : 'flapUp'));
      }
      continue;
    }
    const n = sp.kind === 'doors' ? 2 : 1;
    const split = n === 2 ? Math.min(0.85, Math.max(0.15, sp.split ?? 0.5)) : 1;
    const total = x1 - x0 - (n - 1) * c.gap;
    const sliding = sp.opening === 'sliding';
    for (let k = 0; k < n; k++) {
      const dw = n === 2 ? (k === 0 ? total * split : total * (1 - split)) : total;
      const dx0 = k === 0 ? x0 : x0 + total * split + c.gap;
      const dx1 = dx0 + dw;
      const hingeLeft = n === 2 ? k === 0 : sp.opening !== 'right';
      const key = `${base}:door:${k}`;
      const yOff = sliding && k === 1 ? c.facade + 4 : 0;
      const nm = n === 2 ? (k === 0 ? 'Общая дверь левая' : 'Общая дверь правая') : 'Общая дверь';
      const door: CabinetPart[] = [
        ...facadePanel(c, sec, suffix, key, nm, 'door', dx0, dx1, z0, z1, yF0 + yOff, yF1 + yOff),
        ...(sliding ? [] : handleParts(handle, key, dx0, dx1, z0, z1, yF1 + yOff + relief, hingeLeft ? 'doorL' : 'doorR')),
      ];
      if (open.doorAngle > 0 && !sliding) {
        const ang = ((hingeLeft ? 1 : -1) * open.doorAngle * Math.PI) / 180;
        for (const p of door) p.poly = rot(p.poly, hingeLeft ? dx0 : dx1, yF0, ang);
      } else if (open.doorAngle > 0 && sliding && k === 1) {
        for (const p of door) p.poly = p.poly.map((q) => ({ x: q.x - dw * 0.9, y: q.y }));
      }
      out.push(...door);
    }
  }
  return out;
}

/** Свои настройки фасада или общие: цвет, материал, вид. */
export function facadeLook(c: CabinetSpec, sec: SectionSpec, suffix: string) {
  const ov = sec.facades?.[suffix] ?? {};
  const material = ov.material ?? (ov.color ? undefined : c.facadeMaterial);
  return {
    color: ov.material ? materialColor(ov.material, c.facadeColor) : (ov.color ?? materialColor(c.facadeMaterial, c.facadeColor)),
    material,
    style: ov.style ?? sec.style,
    glassShare: Math.min(0.9, Math.max(0.2, ov.glassShare ?? 0.6)),
  };
}

/** Насколько рамка выступает над фасадом (ручка ставится поверх неё). */
function facadeRelief(c: CabinetSpec, sec: SectionSpec, suffix: string): number {
  const st = facadeLook(c, sec, suffix).style;
  return st === 'frame' || st === 'panel' || st === 'combo' ? 6 : 0;
}

/** Полотно фасада: глухое, стекло, рамка/филёнка или комбинированное (стекло сверху, глухое снизу). */
function facadePanel(
  c: CabinetSpec,
  sec: SectionSpec,
  suffix: string,
  key: string,
  name: string,
  role: PartRole,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y0: number,
  y1: number,
): CabinetPart[] {
  const look = facadeLook(c, sec, suffix);
  const poly = rect(x0, x1, y0, y1);
  const GLASS = '#bfe0f5';
  const out: CabinetPart[] = [];
  const frame = (zf0: number, zf1: number, tag: string, topOnly = false) => {
    const w = 60;
    const parts: [string, Point[], number, number][] = [
      ['l', rect(x0, x0 + w, y1, y1 + 6), zf0, zf1],
      ['r', rect(x1 - w, x1, y1, y1 + 6), zf0, zf1],
      ['t', rect(x0 + w, x1 - w, y1, y1 + 6), zf1 - w, zf1],
    ];
    if (!topOnly) parts.push(['b', rect(x0 + w, x1 - w, y1, y1 + 6), zf0, zf0 + w]);
    for (const [nm, p, a, b] of parts) out.push({ key: `${key}:frame${tag}${nm}`, role, name: 'Рамка фасада', poly: p, z0: a, z1: b, color: look.color, material: look.material, sectionId: sec.id });
  };
  if (look.style === 'glass') out.push({ key, role, name, poly, z0, z1, color: GLASS, opacity: 0.5, sectionId: sec.id });
  else if (look.style === 'combo') {
    const zs = z1 - (z1 - z0) * look.glassShare;
    out.push({ key, role, name, poly, z0, z1: zs, color: look.color, material: look.material, sectionId: sec.id });
    out.push({ key: `${key}:glass`, role: 'glass', name: `${name} — стекло`, poly, z0: zs, z1, color: GLASS, opacity: 0.5, sectionId: sec.id });
    frame(zs, z1, 'g', true);
    out.push({ key: `${key}:frameMid`, role, name: 'Рамка фасада', poly: rect(x0, x1, y1, y1 + 6), z0: zs - 30, z1: zs + 30, color: look.color, material: look.material, sectionId: sec.id });
  } else {
    out.push({ key, role, name, poly, z0, z1, color: look.color, material: look.material, sectionId: sec.id });
    if (look.style === 'frame' || look.style === 'panel') frame(z0, z1, '');
  }
  return out;
}

type HandleOn = 'doorL' | 'doorR' | 'drawer' | 'flapUp' | 'flapDown';

/** Ручка/профиль на фасаде [x0..x1]×[z0..z1] с лицом в плоскости y = yFace. hinge-сторона двери — противоположна ручке. */
/** Ручка фасада: своя у фасада (sec.facades[suffix].handle) поверх ручки секции и шкафа. */
function ownHandle(h: HandleSpec, sec: SectionSpec, suffix: string): HandleSpec {
  const o = sec.facades?.[suffix]?.handle;
  return o ? { ...h, ...o } : h;
}

function handleParts(h: HandleSpec, key: string, x0: number, x1: number, z0: number, z1: number, yFace: number, on: HandleOn): CabinetPart[] {
  const out: CabinetPart[] = [];
  const kk = `${key}:handle`;
  const nm = 'Ручка';
  const col = h.color || HANDLE_COLOR_DARK;
  const W = x1 - x0;
  const H = z1 - z0;
  // по горизонтали: у двери — у края со стороны ручки, у ящика/откидного — по центру
  const cx = on === 'doorL' ? x1 - h.offsetEdge : on === 'doorR' ? x0 + h.offsetEdge : (x0 + x1) / 2;
  // по вертикали: у ящика и откидного вниз (петли снизу) — у верхнего края, откидного вверх (петли сверху) — у нижнего, у двери — по месту
  const cz =
    on === 'drawer' || on === 'flapDown'
      ? z1 - Math.min(h.offsetY, H / 2)
      : on === 'flapUp'
        ? z0 + Math.min(h.offsetY, H / 2)
        : h.place === 'top'
          ? z1 - h.offsetY - (h.orientation === 'vertical' ? h.length / 2 : 0)
          : h.place === 'bottom'
            ? z0 + h.offsetY + (h.orientation === 'vertical' ? h.length / 2 : 0)
            : (z0 + z1) / 2;
  const vertical = (on === 'doorL' || on === 'doorR') && h.orientation === 'vertical';
  const L = Math.min(h.length, vertical ? H - 20 : W - 20);
  switch (h.kind) {
    case 'none':
    case 'gola':
      return out;
    case 'bar':
      if (vertical) out.push({ key: kk, role: 'handle', name: nm, poly: rect(cx - 6, cx + 6, yFace + 10, yFace + 28), z0: cz - L / 2, z1: cz + L / 2, color: col });
      else out.push({ key: kk, role: 'handle', name: nm, poly: rect(cx - L / 2, cx + L / 2, yFace + 10, yFace + 28), z0: cz - 6, z1: cz + 6, color: col });
      break;
    case 'knob':
      out.push({ key: kk, role: 'handle', name: 'Ручка-кнопка', poly: rect(cx - 12, cx + 12, yFace, yFace + 28), z0: cz - 12, z1: cz + 12, color: col });
      break;
    case 'edge': {
      // торцевая: по верхнему краю (у двери — у края со стороны ручки, вертикально)
      if (on === 'doorL' || on === 'doorR') {
        const ex = on === 'doorL' ? x1 - 3 : x0;
        out.push({ key: kk, role: 'handle', name: 'Торцевая ручка', poly: rect(ex, ex + 3, yFace - 5, yFace + 18), z0: cz - L / 2, z1: cz + L / 2, color: col });
      } else out.push({ key: kk, role: 'handle', name: 'Торцевая ручка', poly: rect((x0 + x1) / 2 - L / 2, (x0 + x1) / 2 + L / 2, yFace - 5, yFace + 18), z0: z1 - 3, z1: z1, color: col });
      break;
    }
    case 'integrated':
      out.push({ key: kk, role: 'handle', name: 'Интегрированная ручка', poly: rect(x0, x1, yFace - 12, yFace), z0: z1 - 30, z1: z1 - 2, color: '#8c9198' });
      break;
    case 'profileV': {
      const ex = on === 'doorR' ? x0 : x1 - 20;
      out.push({ key: kk, role: 'handle', name: 'Вертикальный профиль', poly: rect(ex, ex + 20, yFace, yFace + 22), z0, z1, color: '#b9bec5' });
      break;
    }
    case 'profileH':
      out.push({ key: kk, role: 'handle', name: 'Горизонтальный профиль', poly: rect(x0, x1, yFace, yFace + 22), z0: z1 - 20, z1, color: '#b9bec5' });
      break;
    case 'inset':
      out.push({
        key: kk,
        role: 'handle',
        name: 'Врезная ручка',
        poly: vertical ? rect(cx - 10, cx + 10, yFace - 8, yFace + 1) : rect(cx - L / 2, cx + L / 2, yFace - 8, yFace + 1),
        z0: vertical ? cz - L / 2 : cz - 10,
        z1: vertical ? cz + L / 2 : cz + 10,
        color: '#5f646c',
      });
      break;
  }
  return out;
}

export type { SectionSpec };

/**
 * Г-образный угловой модуль. Строим для стены слева (side 'left'), для 'right' — зеркалим по x.
 * Плечо вдоль задней стены (A): длина W, глубина depthBack — y ∈ [−D/2, −D/2 + depthBack];
 * боковое плечо (B): длина D, глубина depthSide — x ∈ [−W/2, −W/2 + depthSide]. Глубины — корпус + фасад.
 * Фасады — на внутренних гранях плеч: у плеча A — секция 0, у плеча B — секция 1 (старый формат: обе в секции 0,
 * ключи «door:0» / «door:1»). Зоны плеча — снизу вверх, как у прямого шкафа; петли «right» — у торца плеча, «left» — у угла.
 * Полки — Г-образные (полки секции 0).
 */
function cornerParts(f: Pick<FurnitureItem, 'width' | 'depth' | 'height'>, c: CabinetSpec, open: OpenState): CabinetPart[] {
  const corner = c.corner!;
  const W = f.width;
  const D = f.depth;
  const H = f.height;
  const t = c.body;
  const fac = c.facade;
  const { back: depthA, side: depthB } = cornerDepths(f, c);
  const legA = depthA - fac; // глубина корпуса плеча вдоль задней стены (без фасада)
  const legB = depthB - fac; // глубина корпуса бокового плеча
  const b0 = c.base.kind === 'none' ? 0 : Math.min(c.base.height, H / 2);
  const out: CabinetPart[] = [];
  const add = (p: CabinetPart) => {
    if (p.z1 - p.z0 > 0.1) out.push(p);
  };
  const B = materialColor(c.bodyMaterial, c.bodyColor);
  const xL = -W / 2;
  const yB = -D / 2;
  // контур корпуса (Г) и он же — с отступом для полок
  const lPoly = (inset: number): Point[] => [
    { x: xL + t, y: yB + c.back },
    { x: W / 2 - t, y: yB + c.back },
    { x: W / 2 - t, y: yB + legA - inset },
    { x: xL + legB - inset, y: yB + legA - inset },
    { x: xL + legB - inset, y: D / 2 - t },
    { x: xL + t, y: D / 2 - t },
  ];
  if (c.base.kind === 'legs' && b0 > 0) {
    const s = 40;
    [
      [xL + 40, yB + 40],
      [W / 2 - 80, yB + 40],
      [W / 2 - 80, yB + legA - 90],
      [xL + legB - 90, D / 2 - 80],
      [xL + 40, D / 2 - 80],
    ].forEach(([x, y], i) => add({ key: `base:leg${i}`, role: 'leg', name: 'Опора', poly: rect(x, x + s, y, y + s), z0: 0, z1: b0, color: '#3d4249' }));
  } else if (c.base.kind === 'plinth' && b0 > 0) {
    add({
      key: 'base:plinthA',
      role: 'plinth',
      name: 'Цоколь',
      poly: rect(xL + legB - c.base.setback - t, W / 2 - t, yB + legA - c.base.setback - t, yB + legA - c.base.setback),
      z0: 0,
      z1: b0,
      color: B,
    });
    add({
      key: 'base:plinthB',
      role: 'plinth',
      name: 'Цоколь',
      poly: rect(xL + legB - c.base.setback - t, xL + legB - c.base.setback, yB + legA - c.base.setback, D / 2 - t),
      z0: 0,
      z1: b0,
      color: B,
    });
  }
  // боковины-торцы, задние стенки, дно и крышка (Г-образные)
  add({ key: 'body:right', role: 'side', name: 'Торец плеча вдоль стены', poly: rect(W / 2 - t, W / 2, yB, yB + legA), z0: b0, z1: H, color: B });
  add({ key: 'body:left', role: 'side', name: 'Торец бокового плеча', poly: rect(xL, xL + legB, D / 2 - t, D / 2), z0: b0, z1: H, color: B });
  add({ key: 'body:back', role: 'back', name: 'Задняя стенка', poly: rect(xL, W / 2 - t, yB, yB + c.back), z0: b0, z1: H, color: '#d9d3c8' });
  add({ key: 'body:back2', role: 'back', name: 'Задняя стенка (бок)', poly: rect(xL, xL + t, yB + c.back, D / 2 - t), z0: b0, z1: H, color: B });
  add({ key: 'body:bottom', role: 'bottom', name: 'Дно', poly: lPoly(0), z0: b0, z1: b0 + t, color: B });
  if (c.topKind === 'full') add({ key: 'body:top', role: 'top', name: 'Крышка', poly: lPoly(0), z0: H - t, z1: H, color: B });
  else {
    add({ key: 'body:railFront', role: 'rail', name: 'Царга', poly: rect(xL + legB - 100, W / 2 - t, yB + legA - 100, yB + legA), z0: H - t, z1: H, color: B });
    add({ key: 'body:railBack', role: 'rail', name: 'Царга', poly: rect(xL + legB - 100, xL + legB, yB + legA, D / 2 - t), z0: H - t, z1: H, color: B });
  }
  // полки: Г-образные (общие для плеч — полки секции 0) или свои в каждом плече (corner.shelves 'legs'):
  // плечо вдоль стены — вместе с угловым квадратом (полки секции 0), боковое — без него (полки секции 1)
  const sec = c.sections[0];
  const innerH = H - t - (b0 + t);
  const perLeg = corner.shelves === 'legs' && c.sections.length > 1;
  const shelfPolys: [SectionSpec, Point[], string][] = !sec
    ? []
    : perLeg
      ? [
          [sec, rect(xL + t, W / 2 - t, yB + c.back, yB + legA - c.shelfInset), ' (вдоль стены)'],
          [c.sections[1], rect(xL + t, xL + legB - c.shelfInset, yB + legA + 2, D / 2 - t), ' (боковое плечо)'],
        ]
      : [[sec, lPoly(c.shelfInset), '']];
  for (const [s, poly, tail] of shelfPolys) {
    const levels = shelfLevels(s, innerH, t);
    s.shelves.forEach((sh, k) =>
      add({ key: `sec:${s.id}:shelf:${sh.id}`, role: 'shelf', name: `Полка ${k + 1}${tail}`, poly, z0: b0 + t + levels[k] - (sh.thickness ?? t), z1: b0 + t + levels[k], color: B, sectionId: s.id }),
    );
  }
  // фасады плеч: A — на грани y = yA (вдоль x, наружу +y); B — на грани x = xB (вдоль y, наружу +x)
  const g = c.gap / 2;
  const fz0 = b0 + g;
  const fz1 = H - g - (c.handle.kind === 'gola' ? 30 : 0);
  const yA = yB + legA;
  const xB = xL + legB;
  const secB = c.sections[1];
  // планка у угла: фасады обоих плеч начинаются на F дальше от угла (неподвижные панели в цвет фасада)
  const F = Math.max(0, Math.min(corner.filler ?? 0, 300));
  type Leg = { sec: SectionSpec; legacy: string; u0: number; u1: number; map: (q: Point) => Point; name: string; key: string };
  const legs: Leg[] = sec
    ? [
        { sec, legacy: 'door:0', u0: xL + legB + fac + g + F, u1: W / 2 - g, map: (q) => ({ x: q.x, y: yA + q.y }), name: 'вдоль стены', key: 'A' },
        { sec: secB ?? sec, legacy: secB ? 'door:0' : 'door:1', u0: yA + g + F, u1: D / 2 - g, map: (q) => ({ x: xB + q.y, y: q.x }), name: 'боковое', key: 'B' },
      ]
    : [];
  if (F > 0 && !open.hideFronts)
    for (const leg of legs) {
      const u0 = leg.u0 - F;
      if (F - 2 * g > 1)
        add({
          ...facadePanel(c, leg.sec, 'filler', `corner:filler${leg.key}`, 'Планка у угла', 'flap', u0, leg.u0 - 2 * g, fz0, fz1, 0, fac)[0],
          poly: rect(u0, leg.u0 - 2 * g, 0, fac).map(leg.map),
          sectionId: leg.sec.id,
        });
    }
  const ang = (open.doorAngle * Math.PI) / 180;
  // дверь-книжка (петли у угла у двери плеча — уже не книжка): одна створка на петлях у торца плеча, вторая соединена с ней петлёй в углу; открывается целиком —
  // свободная створка (с ручкой) складывается на первую, обе поворачиваются вокруг петли у торца
  const singleDoor = (s: SectionSpec) => s.front !== 'open' && (!s.zones || (s.zones.length === 1 && s.zones[0].kind === 'door' && (s.zones[0].doors ?? 1) === 1 && s.zones[0].opening !== 'left'));
  const fold = cornerFolds(c) && legs.length === 2 && F === 0 && legs.every((l) => singleDoor(l.sec));
  if (fold && !open.hideFronts) {
    const hi = corner.foldHinge === 'B' ? 1 : 0;
    const J: Point = { x: xB + fac, y: yA + fac }; // петля между створками — наружный угол фасадов
    // петля на корпусе — у торца; ось у лицевой кромки (накладная петля выводит дверь вперёд): сложенная пара не заходит за торец на фасад соседа
    const P: Point = hi === 0 ? { x: legs[0].u1, y: yA + fac } : { x: xB + fac, y: legs[1].u1 };
    const pairSign = hi === 0 ? -1 : 1;
    const foldSign = hi === 0 ? -1 : 1;
    const phi = Math.min(ang, Math.PI / 2);
    legs.forEach((leg, i) => {
      const s = leg.sec;
      const pfx = `sec:${s.id}`;
      let suffix = leg.legacy;
      let a = fz0;
      let e = fz1;
      if (s.zones) {
        const box = stackLayout(s.zones, fz1 - fz0, c.gap).boxes[0];
        suffix = zoneFacadeKey(s.zones[0], 0);
        a = fz0 + box.z0;
        e = fz0 + box.z1;
      }
      const key = `${pfx}:${suffix}`;
      const free = i !== hi;
      const handle: HandleSpec = { ...c.handle, ...(s.handle ?? {}) };
      const parts = [
        ...facadePanel(c, s, suffix, key, `Дверь-книжка (${leg.name}${free ? ', с ручкой' : ', на петлях'})`, 'door', leg.u0, leg.u1, a, e, 0, fac),
        ...(free ? handleParts(handle, key, leg.u0, leg.u1, a, e, fac, 'doorL') : []),
      ];
      for (const p of parts) {
        let poly = p.poly.map(leg.map);
        if (free && phi > 0) poly = rot(poly, J.x, J.y, foldSign * phi);
        if (ang > 0) poly = rot(poly, P.x, P.y, pairSign * ang);
        add({ ...p, poly, sectionId: s.id, ...(free && p.role === 'door' ? { pivot: J, sweep: (foldSign * Math.PI) / 2 } : {}) });
      }
    });
  }
  for (const leg of fold ? [] : legs) {
    const s = leg.sec;
    const handle: HandleSpec = { ...c.handle, ...(s.handle ?? {}) };
    const pfx = `sec:${s.id}`;
    const emit = (parts: CabinetPart[], hingeU: number | null, sign: number) => {
      for (const p of parts) {
        let poly = p.poly;
        if (hingeU !== null && ang > 0) poly = rot(poly, hingeU, 0, sign * ang);
        add({ ...p, poly: poly.map(leg.map), sectionId: s.id });
      }
    };
    // дверь в координатах плеча (u — вдоль грани от угла к торцу, v — наружу): петли у торца (atEnd) или у угла
    const door = (suffix: string, name: string, u0: number, u1: number, z0: number, z1: number, atEnd: boolean) => {
      const key = `${pfx}:${suffix}`;
      emit([...facadePanel(c, s, suffix, key, name, 'door', u0, u1, z0, z1, 0, fac), ...handleParts(handle, key, u0, u1, z0, z1, fac, atEnd ? 'doorR' : 'doorL')], atEnd ? u1 : u0, atEnd ? -1 : 1);
    };
    const panel = (suffix: string, name: string, role: PartRole, z0: number, z1: number) => emit(facadePanel(c, s, suffix, `${pfx}:${suffix}`, name, role, leg.u0, leg.u1, z0, z1, 0, fac), null, 0);
    if (!s.zones) {
      if (s.front === 'open' || open.hideFronts) continue;
      // старый формат: одна дверь плеча на всю высоту, петли у торца
      door(leg.legacy, `Дверь (${leg.name})`, leg.u0, leg.u1, fz0, fz1, true);
      continue;
    }
    const L = stackLayout(s.zones, fz1 - fz0, c.gap);
    let doorNo = 0;
    let drawerNo = 0;
    const doorCount = s.zones.filter((z) => z.kind === 'door').length;
    // глубина корпуса этого плеча (от грани фасада внутрь, без задней стенки) — ход ящика прямой, поперёк грани
    const legDepth = (leg.sec === sec ? legA : legB) - c.back;
    for (const b of L.boxes) {
      const z = b.zone;
      const a = fz0 + b.z0;
      const e = fz0 + b.z1;
      if (e - a < 1) continue;
      if (z.kind === 'drawer') {
        // ящик плеча: фасад на грани, короб внутри плеча вне углового квадрата (ширина — по проёму плеча)
        const k = ++drawerNo;
        const boxDepth = Math.max(100, Math.min(legDepth - 20, z.depth ?? legDepth - 30));
        const out0 = open.drawers * boxDepth;
        const key = `${pfx}:drawer:${z.id}`;
        const nm = `Ящик ${k} (${leg.name})`;
        // фасад бокового плеча заходит на торец соседнего фасада (у двери это не мешает) — ящик должен пройти мимо него:
        // фасад ящика начинается за плоскостью соседнего фасада, щель закрывает неподвижная планка
        const du0 = leg.key === 'B' ? Math.max(leg.u0, yA + fac + 2 * g) : leg.u0;
        if (!open.hideFronts) {
          emit([...facadePanel(c, s, zoneFacadeKey(z), key, nm, 'drawerFront', du0, leg.u1, a, e, out0, fac + out0), ...handleParts(handle, key, du0, leg.u1, a, e, fac + out0, 'drawer')], null, 0);
          if (du0 - leg.u0 > 2 * g + 1) emit(facadePanel(c, s, zoneFacadeKey(z), `${pfx}:filler:${z.id}`, 'Планка у угла', 'flap', leg.u0, du0 - 2 * g, a, e, 0, fac), null, 0);
        }
        const bu0 = du0 + 13 - g;
        const bu1 = leg.u1 - t - 13 + g;
        const bv0 = -boxDepth + out0;
        const bv1 = out0;
        const bz0 = Math.max(b0 + t, a + 15);
        const bz1 = Math.max(bz0 + 40, e - 40);
        const box = { role: 'drawerBox' as const, name: `Короб ящика ${k} (${leg.name})`, color: '#d8dbe0' };
        emit(
          [
            { ...box, key: `${key}:boxлев`, poly: rect(bu0, bu0 + 12, bv0, bv1), z0: bz0, z1: bz1 },
            { ...box, key: `${key}:boxправ`, poly: rect(bu1 - 12, bu1, bv0, bv1), z0: bz0, z1: bz1 },
            { ...box, key: `${key}:boxзад`, poly: rect(bu0, bu1, bv0, bv0 + 12), z0: bz0, z1: bz1 },
            { ...box, key: `${key}:boxbottom`, name: `Дно ящика ${k} (${leg.name})`, poly: rect(bu0, bu1, bv0, bv1), z0: bz0, z1: bz0 + 8 },
          ],
          null,
          0,
        );
        continue;
      }
      if (open.hideFronts) continue;
      if (z.kind === 'door') {
        const tail = doorCount > 1 ? ` ${++doorNo}` : '';
        const atEnd = (z.opening ?? 'right') !== 'left';
        if ((z.doors ?? 1) === 2) {
          const mid = leg.u0 + (leg.u1 - leg.u0) * (z.doorSplit ?? 0.5);
          door(zoneFacadeKey(z, 0), `Дверь${tail} (${leg.name}, у угла)`, leg.u0, mid - g, a, e, false);
          door(zoneFacadeKey(z, 1), `Дверь${tail} (${leg.name}, у торца)`, mid + g, leg.u1, a, e, true);
        } else door(zoneFacadeKey(z, 0), `Дверь${tail} (${leg.name})`, leg.u0, leg.u1, a, e, atEnd);
      } else if (z.kind === 'flap') panel(zoneFacadeKey(z), `Откидной фасад (${leg.name})`, 'flap', a, e);
      else if (z.kind === 'blind') panel(zoneFacadeKey(z), `Глухая панель (${leg.name})`, 'flap', a, e);
    }
  }
  if (c.handle.kind === 'gola') {
    add({ key: 'handle:gola', role: 'gola', name: 'Профиль Gola', poly: rect(xL + legB - 26, W / 2, yB + legA - 26, yB + legA), z0: H - 56, z1: H - 30, color: '#b9bec5' });
    add({ key: 'handle:gola2', role: 'gola', name: 'Профиль Gola', poly: rect(xL + legB - 26, xL + legB, yB + legA, D / 2), z0: H - 56, z1: H - 30, color: '#b9bec5' });
  }
  if (corner.side === 'right')
    for (const p of out) {
      p.poly = p.poly.map((q) => ({ x: -q.x, y: q.y })).reverse();
      if (p.pivot) p.pivot = { x: -p.pivot.x, y: p.pivot.y };
      if (p.sweep) p.sweep = -p.sweep;
    }
  return out;
}

/** Г-образный угловой: дверь-книжка (по умолчанию) или две отдельные двери. Книжка — если у плеч по одной двери и нет планки у угла. */
export function cornerFolds(c: CabinetSpec): boolean {
  return !!c.corner && c.corner.door !== 'separate';
}

/** Контур Г-образного корпуса в осях предмета (с фасадами) — для плана, выбора и столкновений. */
export function cornerOutline(f: Pick<FurnitureItem, 'width' | 'depth'>, c: CabinetSpec): Point[] {
  return cornerL(f, c, 0);
}

/**
 * Контур Г-образного КОРПУСА без фасадов (торцы и задние стенки включены) — для плана. Дно (`body:bottom`) уже на толщину
 * торцов, поэтому контуром его брать нельзя: фасады, доходящие до торца, казались выступающими за корпус.
 */
export function cornerBodyOutline(f: Pick<FurnitureItem, 'width' | 'depth'>, c: CabinetSpec): Point[] {
  return cornerL(f, c, c.facade);
}

function cornerL(f: Pick<FurnitureItem, 'width' | 'depth'>, c: CabinetSpec, fac: number): Point[] {
  const d = cornerDepths(f, c);
  const back = d.back - fac;
  const side = d.side - fac;
  const xL = -f.width / 2;
  const yB = -f.depth / 2;
  let poly = [
    { x: xL, y: yB },
    { x: f.width / 2, y: yB },
    { x: f.width / 2, y: yB + back },
    { x: xL + side, y: yB + back },
    { x: xL + side, y: f.depth / 2 },
    { x: xL, y: f.depth / 2 },
  ];
  if (c.corner!.side === 'right') poly = poly.map((q) => ({ x: -q.x, y: q.y })).reverse();
  return poly;
}

/** Контур нестандартного корпуса и индексы рёбер-фасадов (ребро 0 — всегда задняя стенка у стены). */
export function shapeOutline(f: Pick<FurnitureItem, 'width' | 'depth'>, c: CabinetSpec): { poly: Point[]; fronts: number[] } {
  const sh = c.shape!;
  const W = f.width;
  const D = f.depth;
  const xL = -W / 2;
  const xR = W / 2;
  const yB = -D / 2;
  const yF = D / 2;
  let poly: Point[];
  let fronts: number[];
  if (sh.kind === 'trapezoid') {
    // торец со стороны среза узкий: фасад — скошенная грань от переднего угла к узкому торцу
    const e = Math.min(Math.max(80, sh.size), D - 50);
    poly = [
      { x: xL, y: yB },
      { x: xR, y: yB },
      { x: xR, y: yB + e },
      { x: xL, y: yF },
    ];
    fronts = [2];
  } else if (sh.kind === 'diagonal') {
    // угловой со скошенным фасадом: стены сзади и с противоположной срезу стороны.
    // size — глубина плеча вдоль задней стены (у торца), size2 — бокового (нет — та же, прежний формат)
    const legacy = sh.size2 === undefined;
    const legA = legacy ? Math.min(Math.max(150, sh.size), W - 50, D - 50) : Math.min(Math.max(150, sh.size), D - 50);
    const legB = legacy ? legA : Math.min(Math.max(150, sh.size2!), W - 50);
    poly = [
      { x: xL, y: yB },
      { x: xR, y: yB },
      { x: xR, y: yB + legA },
      { x: xL + legB, y: yF },
      { x: xL, y: yF },
    ];
    fronts = [2];
  } else {
    // радиусный торец: передний угол со стороны среза скруглён, открытые полки
    const R = Math.min(Math.max(50, sh.size), W, D);
    poly = [
      { x: xL, y: yB },
      { x: xR, y: yB },
      { x: xR, y: yF - R },
    ];
    for (let i = 1; i < 12; i++) {
      const a = (i / 12) * (Math.PI / 2);
      poly.push({ x: xR - R + R * Math.cos(a), y: yF - R + R * Math.sin(a) });
    }
    poly.push({ x: xR - R, y: yF }, { x: xL, y: yF });
    fronts = [];
  }
  if (sh.side === 'left') {
    // зеркально: обход меняется, задняя стенка остаётся ребром 0
    const m = poly.map((q) => ({ x: -q.x, y: q.y }));
    const n = m.length;
    poly = [m[1], m[0], ...m.slice(2).reverse()];
    // ребро i исходного (кроме 0) → ребро n − i
    fronts = fronts.map((i) => n - i);
  }
  return { poly, fronts };
}

/** Направления ребра: вдоль и нормаль внутрь многоугольника. */
function edgeFrame(poly: Point[], a: Point, b: Point) {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  let nIn = { x: -u.y, y: u.x };
  const m = { x: (a.x + b.x) / 2 + nIn.x, y: (a.y + b.y) / 2 + nIn.y };
  if (!pointInPolygon(m, poly)) nIn = { x: -nIn.x, y: -nIn.y };
  return { L, u, nIn };
}

/** Сдвинуть рёбра-фасады внутрь на d (контур корпуса за фасадом). */
function insetEdges(poly: Point[], edges: number[], d: number): Point[] {
  const n = poly.length;
  const out = poly.map((p) => ({ ...p }));
  for (const i of edges) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const { u, nIn } = edgeFrame(poly, a, b);
    const a2 = { x: a.x + nIn.x * d, y: a.y + nIn.y * d };
    const prev = poly[(i - 1 + n) % n];
    const next = poly[(i + 2) % n];
    out[i] = lineIntersection(a2, u, prev, { x: a.x - prev.x, y: a.y - prev.y }) ?? a2;
    out[(i + 1) % n] = lineIntersection(a2, u, b, { x: next.x - b.x, y: next.y - b.y }) ?? { x: b.x + nIn.x * d, y: b.y + nIn.y * d };
  }
  return out;
}

/** Трапеция, скошенный угловой, радиусный торец: корпус по контуру, фасады на скошенной грани. */
function shapeParts(f: Pick<FurnitureItem, 'width' | 'depth' | 'height'>, c: CabinetSpec, open: OpenState): CabinetPart[] {
  const { poly, fronts } = shapeOutline(f, c);
  const H = f.height;
  const t = c.body;
  const fac = c.facade;
  const b0 = c.base.kind === 'none' ? 0 : Math.min(c.base.height, H / 2);
  const B = materialColor(c.bodyMaterial, c.bodyColor);
  const sec = c.sections[0];
  const hasFront = fronts.length > 0 && !!sec && sec.front !== 'open';
  const body = hasFront ? insetEdges(poly, fronts, fac) : poly;
  const out: CabinetPart[] = [];
  const BODY: PartRole[] = ['side', 'bottom', 'top', 'shelf', 'plinth'];
  const add = (p: CabinetPart) => {
    if (p.z1 - p.z0 > 0.1) out.push(BODY.includes(p.role) && c.bodyMaterial && !p.material ? { ...p, material: c.bodyMaterial } : p);
  };
  const n = body.length;
  // основание
  if (c.base.kind === 'legs' && b0 > 0) {
    const cx = body.reduce((s2, q) => s2 + q.x, 0) / n;
    const cy = body.reduce((s2, q) => s2 + q.y, 0) / n;
    body.forEach((q, i) => {
      if (n > 6 && i % 3) return;
      const x = q.x + (cx - q.x) * 0.12;
      const y = q.y + (cy - q.y) * 0.12;
      add({ key: `base:leg${i}`, role: 'leg', name: 'Опора', poly: rect(x - 20, x + 20, y - 20, y + 20), z0: 0, z1: b0, color: '#3d4249' });
    });
  } else if (c.base.kind === 'plinth' && b0 > 0) {
    add({ key: 'base:plinth', role: 'plinth', name: 'Цоколь', poly: body, z0: 0, z1: b0, color: B });
  }
  add({ key: 'body:bottom', role: 'bottom', name: 'Дно', poly: body, z0: b0, z1: b0 + t, color: B });
  add({ key: 'body:top', role: 'top', name: 'Крышка', poly: body, z0: H - t, z1: H, color: B });
  // стенки по рёбрам: ребро 0 — задняя (ХДФ), фасадные пропускаем, у радиусного открыт перед
  const openFront = c.shape?.kind === 'radius';
  for (let i = 0; i < n; i++) {
    if (fronts.includes(i)) continue;
    const a = body[i];
    const b = body[(i + 1) % n];
    const { nIn } = edgeFrame(body, a, b);
    if (openFront && i !== 0 && i !== 1 && i !== n - 1) continue; // у радиусного — только задняя и две боковины
    const th = i === 0 ? c.back : t;
    const q = [a, b, { x: b.x + nIn.x * th, y: b.y + nIn.y * th }, { x: a.x + nIn.x * th, y: a.y + nIn.y * th }];
    add({ key: i === 0 ? 'body:back' : `body:side${i}`, role: i === 0 ? 'back' : 'side', name: i === 0 ? 'Задняя стенка' : 'Боковина', poly: q, z0: b0, z1: H, color: i === 0 ? '#d9d3c8' : B });
  }
  // полки поровну по контуру корпуса
  if (sec) {
    const innerH = H - t - (b0 + t);
    shelfLevels(sec, innerH, t).forEach((lv, k) =>
      add({ key: `sec:${sec.id}:shelf:${sec.shelves[k].id}`, role: 'shelf', name: `Полка ${k + 1}`, poly: body, z0: b0 + t + lv - t, z1: b0 + t + lv, color: B, sectionId: sec.id }),
    );
  }
  // фасады на скошенной грани (1 или 2 двери)
  if (hasFront && !open.hideFronts) {
    const fi = fronts[0];
    const a = poly[fi];
    const b = poly[(fi + 1) % poly.length];
    const { L, u, nIn } = edgeFrame(poly, a, b);
    const nOut = { x: -nIn.x, y: -nIn.y };
    // локальная рамка фасада: x — вдоль грани, y — наружу (лицо фасада y = 0, корпус y = −fac)
    const toW = (q: Point): Point => ({ x: a.x + u.x * q.x + nOut.x * q.y, y: a.y + u.y * q.x + nOut.y * q.y });
    const g = c.gap / 2;
    const fz0 = b0 + g;
    const fz1 = H - g - (c.handle.kind === 'gola' ? 30 : 0);
    const nd = sec.doors;
    const dw = (L - 2 * g - (nd - 1) * c.gap) / nd;
    const handle: HandleSpec = { ...c.handle, ...(sec.handle ?? {}) };
    for (let k = 0; k < nd; k++) {
      const x0 = g + k * (dw + c.gap);
      const x1 = x0 + dw;
      const hingeLeft = nd === 2 ? k === 0 : sec.opening !== 'right';
      const suffix = `door:${k}`;
      const key = `sec:${sec.id}:${suffix}`;
      const parts = [
        ...facadePanel(c, sec, suffix, key, nd === 2 ? (k === 0 ? 'Дверь левая' : 'Дверь правая') : 'Дверь', 'door', x0, x1, fz0, fz1, -fac, 0),
        ...handleParts(handle, key, x0, x1, fz0, fz1, facadeRelief(c, sec, suffix), hingeLeft ? 'doorL' : 'doorR'),
      ];
      if (open.doorAngle > 0) {
        const ang = ((hingeLeft ? 1 : -1) * open.doorAngle * Math.PI) / 180;
        for (const p of parts) p.poly = rot(p.poly, hingeLeft ? x0 : x1, -fac, ang);
      }
      for (const p of parts) add({ ...p, poly: p.poly.map(toW) });
    }
  }
  return out;
}

const NICHE_LABEL: Record<string, string> = {
  oven: 'духовка',
  microwave: 'микроволновка',
  dishwasher: 'посудомойка',
  fridge: 'холодильник',
  fridgeFree: 'холодильник (обрамление)',
  washer: 'стиральная/сушильная',
  any: 'техника',
};

/** Ключи фасадов секции (как в sec.facades: «door:0», «door:r1:0», «flap», «blind», «drawer:<id>»), по построенным деталям. */
export function facadeSuffixes(f: Pick<FurnitureItem, 'width' | 'depth' | 'height' | 'tier'>, c: CabinetSpec, sid: string): string[] {
  const pfx = `sec:${sid}:`;
  const sec = c.sections.find((s) => s.id === sid);
  const out = new Set<string>();
  for (const p of cabinetParts(f, c)) {
    if (!p.key.startsWith(pfx) || (p.role !== 'door' && p.role !== 'flap' && p.role !== 'drawerFront')) continue;
    if (p.role === 'drawerFront' && sec?.drawersInside && sec.front !== 'drawers') continue;
    const m = /^(door:r\d+:\d|door:\d|door@[^:]+:\d|flap@[^:]+|blind@[^:]+|flap|blind|drawer:[^:]+)/.exec(p.key.slice(pfx.length));
    if (m) out.add(m[1]);
  }
  return [...out];
}

/**
 * Развёртка Г-образного углового для схемы: оба плеча — в одной плоскости, как их видит стоящий перед углом.
 * Плечо вдоль стены — по x как есть; боковое — рядом (со стороны угла), его длина откладывается от угла наружу.
 * Угловой квадрат за фасадами не виден — детали плеча вдоль стены начинаются от стыка. Возвращает горизонтальный
 * отрезок [s0, s1] и «глубину» (чем больше — тем ближе к смотрящему) для детали, и пределы всей развёртки.
 */
export function cornerUnfold(f: Pick<FurnitureItem, 'width' | 'depth'>, c: CabinetSpec) {
  const { back: depthA, side: depthB } = cornerDepths(f, c);
  const fac = c.facade;
  const W = f.width;
  const D = f.depth;
  const xB = -W / 2 + depthB - fac;
  const yA = -D / 2 + depthA - fac;
  const right = c.corner!.side === 'right';
  /** Развёртка без зеркала: боковое плечо — левее стыка xB. */
  const unf = { s0: xB - (D / 2 - yA), s1: W / 2 };
  const m = (s: number) => (right ? -s : s);
  const secB = c.sections.length > 1 ? c.sections[1].id : null;
  /** Деталь бокового плеча: по секции (ручки выступают за грань — по контуру не понять), у старого формата — дверь «door:1». */
  const ofB = (p: Pick<CabinetPart, 'key' | 'sectionId'>) => (secB !== null && p.sectionId === secB) || p.key === 'corner:fillerB' || (secB === null && /:door:1(:|$)/.test(p.key));
  const project = (p: Pick<CabinetPart, 'poly' | 'key' | 'sectionId'>): { x0: number; x1: number; y1: number; leg: 'A' | 'B' | 'both' } => {
    const pts = right ? p.poly.map((q) => ({ x: -q.x, y: q.y })) : p.poly;
    const xs = pts.map((q) => q.x);
    const ys = pts.map((q) => q.y);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    let leg: 'A' | 'B' | 'both';
    let a: number;
    let b: number;
    let depth: number;
    if (pts.length === 6) {
      // Г-образная деталь (дно, крышка, общая полка) — через оба плеча
      leg = 'both';
      a = xB - (y1 - yA);
      b = x1;
      depth = yA - 1; // за фасадами плеч
    } else if (ofB(p) || (!p.sectionId && x1 <= xB + fac + 1 && y0 >= yA - 1)) {
      leg = 'B';
      a = xB - (y1 - yA);
      b = xB - (y0 - yA);
      depth = x1 - xB + yA; // смотрим вдоль −x: ближе тот, у кого больше x
    } else {
      leg = 'A';
      a = Math.max(x0, xB);
      b = Math.max(x1, xB);
      depth = y1;
    }
    const [s0, s1] = right ? [-b, -a] : [a, b];
    return { x0: s0, x1: s1, y1: depth, leg };
  };
  return { xB: m(xB), s0: Math.min(m(unf.s0), m(unf.s1)), s1: Math.max(m(unf.s0), m(unf.s1)), right, project, legBEnd: m(unf.s0), legAEnd: m(unf.s1) };
}

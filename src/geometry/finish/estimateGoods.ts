import { pointFrame, pointName } from '../../model/socketBlock';
import { blockWidth, countsText, windowCells } from '../../model/windowLayout';
import { openingGeom, wallPoint } from '../walls/openings';
import { openingName } from '../../model/items';
import type { Opening } from '../../model/types';
// Смета: мебель, техника, сантехника, столешницы, электрика (12.12.2026). Цена и ссылка хранятся у самого предмета
// (FurnitureItem / Countertop / EngPoint / EngRoute: price, url) — одно значение и в свойствах, и в смете.
// Одинаковые предметы (тип, название, размер, цена, ссылка) — одной строкой «× N»; цена строки правит все её предметы.
// Пустая цена — «не задана» (≠ 0), в сумму не входит. Без React/Konva.
import { applianceBase } from '../../model/appliance';
import { catalogEntry } from '../../model/catalog';
import { pointType, SYSTEM_NAMES } from '../../model/engCatalog';
import type { FurnitureItem, Id, Point, Variant } from '../../model/types';
import { getDerived } from '../derived';
import { heatLayout } from '../eng/heating';
import { routeLength, type EngSettings } from '../eng/eng';
import { pointInPolygon } from '../polygon';

export type GoodsSection = 'furniture' | 'appliance' | 'plumbing' | 'countertop' | 'electric' | 'openings';
export const GOODS_ORDER: GoodsSection[] = ['openings', 'furniture', 'appliance', 'plumbing', 'countertop', 'electric'];
export const GOODS_NAMES: Record<GoodsSection, string> = {
  furniture: 'Мебель',
  appliance: 'Бытовая техника',
  plumbing: 'Сантехника и трубы',
  countertop: 'Столешницы',
  electric: 'Электрика',
  openings: 'Окна и двери',
};

/** Что правит цена строки: предметы мебели, столешницы, точки или трассы. */
const goodsName = (o: Opening): string =>
  o.kind === 'door' && o.entrance ? 'Входная дверь' : o.kind === 'door' && o.doorType === 'balcony' ? 'Балконная дверь' : o.kind === 'door' && o.doorType === 'balconyDouble' ? 'Балконная дверь двустворчатая' : openingName(o, true);

/** Трубы и приборы на них (отопление, воздуховоды, медь кондиционера) — в «Сантехнике и трубах», а не в электрике. */
const isPipe = (s: string): boolean => ['cold', 'hot', 'drain', 'gas', 'heat', 'vent', 'freon'].includes(s);

export type GoodsTarget = 'furniture' | 'countertop' | 'point' | 'route' | 'opening' | 'heat';

/** Одинаковые окна и двери — вид, размер, створки (одна строка сметы). */
export const openingGoodsKey = (o: Opening): string => `op:${o.kind}:${o.doorType ?? ''}:${o.entrance ? 'e' : ''}${o.second ? '2' : ''}:${Math.round(blockWidth(o))}x${Math.round(o.height)}:${o.kind === 'window' ? countsText(o) : ''}`;

export interface GoodsRow {
  key: string;
  section: GoodsSection;
  target: GoodsTarget;
  ids: Id[];
  room: string;
  roomName: string;
  name: string;
  /** Размер / сечение — мелко под названием. */
  detail: string;
  qty: number;
  unit: 'шт.' | 'м' | 'м²';
  price?: number;
  cost?: number;
  url?: string;
  /** Куплено (14.12.2026). */
  paid?: boolean;
}

export interface GoodsEstimate {
  rows: GoodsRow[];
  total: number;
  /** Из них куплено, ₴. */
  paidTotal: number;
  missing: number;
}

const PLUMBING_CATEGORY = 'Ванная и сантехника';

/** Раздел сметы предмета мебели. */
export function goodsSectionOf(f: Pick<FurnitureItem, 'type'>): GoodsSection {
  const c = catalogEntry(f.type);
  if (c?.category === 'Бытовая техника' || applianceBase(f)) return 'appliance';
  if (c?.category === PLUMBING_CATEGORY || /^(plumbing|faucet|sink|bath|shower|toilet|washbasin|bidet)/i.test(f.type)) return 'plumbing';
  return 'furniture';
}

/** «Такие же» предметы: тип, название и размер (для «то же для всех таких»). */
export const sameKey = (f: Pick<FurnitureItem, 'type' | 'name' | 'width' | 'depth' | 'height'>) => `${f.type}|${f.name}|${f.width}×${f.depth}×${f.height}`;

const centroid = (pts: Point[]): Point => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });

/** Строки сметы по предметам варианта. room — метка помещения (null — все); по помещению — по центру предмета. */
export function buildGoods(v: Variant, settings: EngSettings, room: Id | null = null): GoodsEstimate {
  const rooms = getDerived(v).rooms.filter((r) => r.labelId);
  const roomAt = (p: Point) => rooms.find((r) => pointInPolygon(p, r.contour));
  const rows = new Map<string, GoodsRow>();
  const put = (section: GoodsSection, target: GoodsTarget, id: Id, at: Point, group: string, name: string, detail: string, qty: number, unit: GoodsRow['unit'], price?: number, url?: string, paid?: boolean) => {
    const r = roomAt(at);
    const rid = r?.labelId ?? '';
    if (room !== null && rid !== room) return;
    const key = `${section}|${rid}|${group}|${price ?? ''}|${url ?? ''}|${paid ? 'paid' : ''}`;
    const x = rows.get(key);
    if (x) {
      x.ids.push(id);
      x.qty = Math.round((x.qty + qty) * 100) / 100;
    } else
      rows.set(key, {
        key,
        section,
        target,
        ids: [id],
        room: rid,
        roomName: r?.displayName ?? 'Вне помещений',
        name,
        detail,
        qty,
        unit,
        ...(price !== undefined ? { price } : {}),
        ...(url ? { url } : {}),
        ...(paid ? { paid } : {}),
      });
  };

  for (const f of Object.values(v.furniture)) {
    put(goodsSectionOf(f), 'furniture', f.id, f, sameKey(f), f.name, `${f.width}×${f.depth}×${f.height}`, 1, 'шт.', f.price, f.url, f.paid);
  }
  for (const c of Object.values(v.countertops)) {
    if (c.points.length < 3) continue;
    let area = 0;
    for (let i = 0; i < c.points.length; i++) {
      const a = c.points[i];
      const b = c.points[(i + 1) % c.points.length];
      area += a.x * b.y - b.x * a.y;
    }
    // каждая столешница своя (контур у каждой свой) — отдельной строкой
    put('countertop', 'countertop', c.id, centroid(c.points), c.id, c.name || 'Столешница', `${(Math.abs(area) / 2e6).toFixed(2).replace('.', ',')} м², ${c.thickness} мм`, 1, 'шт.', c.price, c.url, c.paid);
  }
  // окна и двери (21.12.2026): у окна — сколько глухих и открывающихся створок, от этого цена
  const g = getDerived(v).geom;
  for (const o of Object.values(v.openings)) {
    if (o.kind !== 'window' && o.kind !== 'door') continue;
    const og = openingGeom(g, o);
    if (!og) continue;
    const room = og.inside === 'max' ? 1 : -1;
    const mid = (og.s0 + og.s1) / 2;
    const at = wallPoint(og, mid, (og.inside === 'max' ? og.oMax : og.oMin) + room * 50);
    const size = `${Math.round(blockWidth(o))}×${Math.round(o.kind === 'window' ? o.sill + o.height - Math.min(o.sill, ...windowCells(o).map((c) => c.z0)) : o.height)}`;
    const detail = o.kind === 'window' ? `${size}, ${countsText(o)}` : o.second ? `${size}, две двери в проёме` : size;
    put('openings', 'opening', o.id, at, openingGoodsKey(o), goodsName(o), detail, 1, 'шт.', o.price, o.url, o.paid);
  }
  for (const pt of Object.values(v.points)) {
    const t = pointType(pt.type);
    const water = t && isPipe(t.system);
    put(water ? 'plumbing' : 'electric', 'point', pt.id, pt, `pt:${pt.type}${pt.sockets ? `:${[...pt.sockets].sort().join()}` : ''}${pt.frame ? `:${pt.frame.w}x${pt.frame.h}x${pt.frame.step}` : ''}`, pointName(pt), pt.frame ? `рамка ${pointFrame(pt)!.width}×${pointFrame(pt)!.height}` : '', 1, 'шт.', pt.price, pt.url, pt.paid);
  }
  for (const r of Object.values(v.routes)) {
    if (r.zone || r.points.length < 2) continue;
    const g = r.groupId ? v.groups[r.groupId] : undefined;
    const water = isPipe(r.system);
    const name = r.system === 'freon' ? 'Медные трубы кондиционера' : r.system === 'vent' ? 'Воздуховод' : water ? `Труба: ${SYSTEM_NAMES[r.system].toLowerCase()}` : g ? `Кабель ${g.cable} мм²` : `Кабель: ${SYSTEM_NAMES[r.system].toLowerCase()}`;
    const len = Math.round((routeLength(v, r, settings).total / 1000) * 100) / 100;
    put(water ? 'plumbing' : 'electric', 'route', r.id, r.points[0], `rt:${name}`, name, 'длина с запасом и спусками', len, 'м', r.price, r.url, r.paid);
  }
  // тёплый пол: кабель и труба — метрами, маты — площадью
  for (const z of Object.values(v.heating ?? {})) {
    const L = heatLayout(v, z);
    const [name, unit] = z.kind === 'mat' ? (['Маты тёплого пола', 'м²'] as const) : [z.kind === 'water' ? 'Труба водяного тёплого пола' : 'Кабель тёплого пола', 'м' as const];
    const qty = Math.round((z.kind === 'mat' ? L.matArea : L.cableLength) * 100) / 100;
    if (qty) put(z.kind === 'water' ? 'plumbing' : 'electric', 'heat', z.id, z.at, `ht:${z.kind}`, name, z.kind === 'mat' ? `${z.power} Вт/м²` : `шаг ${L.step} мм`, qty, unit, z.price, z.url, z.paid);
  }

  const list = [...rows.values()];
  let total = 0;
  let paidTotal = 0;
  let missing = 0;
  for (const r of list) {
    if (r.price === undefined) {
      missing++;
      continue;
    }
    r.cost = Math.round(r.qty * r.price * 100) / 100;
    total += r.cost;
    if (r.paid) paidTotal += r.cost;
  }
  list.sort((a, b) => GOODS_ORDER.indexOf(a.section) - GOODS_ORDER.indexOf(b.section) || a.roomName.localeCompare(b.roomName, 'ru', { numeric: true }) || a.name.localeCompare(b.name, 'ru'));
  return { rows: list, total, paidTotal, missing };
}

/** Сводно: строки помещений одного раздела, названия, цены и ссылки — вместе. */
export function mergeGoods(rows: GoodsRow[]): GoodsRow[] {
  const m = new Map<string, GoodsRow>();
  for (const r of rows) {
    const k = `${r.section}|${r.target}|${r.name}|${r.detail}|${r.price ?? ''}|${r.url ?? ''}|${r.paid ? 'paid' : ''}`;
    const x = m.get(k);
    if (!x) m.set(k, { ...r, ids: [...r.ids], roomName: '' });
    else {
      x.ids.push(...r.ids);
      x.qty = Math.round((x.qty + r.qty) * 100) / 100;
      x.cost = x.cost !== undefined && r.cost !== undefined ? Math.round((x.cost + r.cost) * 100) / 100 : undefined;
    }
  }
  return [...m.values()];
}

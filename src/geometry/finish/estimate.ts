// Смета отделки (п. 57): площади пола, стен, потолка; количество материалов (по раскладке, полосам обоев, расходу),
// запас, плинтусы, пороги, сопутствующие (клей, затирка, грунт), работы и доп. расходы; цены — из материалов,
// пустая цена — «не задана» (≠ 0), такие строки не входят в сумму и считаются отдельно. Без React/Konva.
import { allRevealPieces, insideSide, REVEAL_NAMES } from '../walls/openingTrim';
import { getDerived } from '../derived';
import type { RevealKind } from '../../model/types';
import { getMaterial } from '../../model/finishCatalog';
import type { EstimateExtra, FinishCategory, FinishMaterial } from '../../model/finish';
import type { Id, Project, Variant } from '../../model/types';
import { ceilingInfo, ceilingLines } from './ceiling';
import { GOODS_NAMES, type GoodsEstimate } from './estimateGoods';
import { finishRoom, floorPieces } from './floorFinish';
import { floorLayoutOf } from './floorLayout';
import { skirtingOf, thresholdsOf } from './skirting';
import { roomByLabel, wallSideRooms } from '../walls/surfaces';
import { packRolls, quantityFor, wallpaperNote, wallPieces, wallQuantity, type Quantity } from './wallFinish';

export type EstimateSection = 'floor' | 'wall' | 'ceiling' | 'trim' | 'related';

export const SECTION_NAMES: Record<EstimateSection, string> = { floor: 'Пол', wall: 'Стены', ceiling: 'Потолок', trim: 'Плинтусы и пороги', related: 'Сопутствующие' };

export interface EstimateRow {
  key: string;
  section: EstimateSection;
  /** Метка помещения ('' — вне помещений) и его название. */
  room: string;
  roomName: string;
  materialId?: Id;
  name: string;
  /** Площадь, мм² (у погонажа и штучного — 0). */
  area: number;
  qty: number;
  unit: FinishMaterial['unit'];
  packs?: number;
  /** Цена за единицу или за упаковку (по материалу); нет — не задана. */
  price?: number;
  priceFor?: 'unit' | 'pack';
  cost?: number;
  note: string;
  usage?: Quantity['usage'];
  /** Обои: куски раскроя всех стен строки и число полос (общий раскрой по рулонам). */
  pieces?: number[];
  strips?: number;
  /** Ссылка на товар — из материала. */
  url?: string;
  /** Материал куплен (14.12.2026). */
  paid?: boolean;
}

export interface Estimate {
  rows: EstimateRow[];
  extras: (EstimateExtra & { amount: number; cost?: number })[];
  floorArea: number;
  wallArea: number;
  ceilingArea: number;
  skirting: number;
  materials: number;
  works: number;
  other: number;
  total: number;
  /** Из них куплено / оплачено, ₴. */
  paid: number;
  /** Строк без цены (материалы, работы, расходы). */
  missing: number;
}

const TILE: FinishCategory[] = ['ceramic', 'porcelain', 'stone'];
const PAINT: FinishCategory[] = ['paint', 'ceilingPaint', 'decorPlaster'];

const packsOf = (m: FinishMaterial | undefined, q: Quantity): number | undefined => (m?.pack && (q.unit === m.unit || m.unit === 'm2') ? Math.ceil(q.qty / m.pack - 1e-9) : undefined);

function costOf(m: FinishMaterial | undefined, qty: number, packs?: number): number | undefined {
  if (m?.price === undefined) return undefined;
  if (m.priceFor === 'pack') return (packs ?? (m.pack ? Math.ceil(qty / m.pack - 1e-9) : qty)) * m.price;
  return qty * m.price;
}

/** Смета варианта. room — метка помещения (null — все). */
export function buildEstimate(v: Variant, p: Pick<Project, 'materials'>, room: Id | null = null): Estimate {
  const rows = new Map<string, EstimateRow>();
  const add = (section: EstimateSection, roomId: string, roomName: string, materialId: Id | undefined, q: Quantity, name?: string) => {
    if (room !== null && roomId !== room) return;
    const m = getMaterial(p, materialId);
    const key = `${section}|${roomId}|${materialId ?? ''}|${name ?? ''}`;
    const r = rows.get(key);
    if (r && r.pieces && q.pieces && m?.length) {
      // обои нескольких стен — общий раскрой: обрезки одной стены идут на короткие куски другой
      r.area += q.area;
      r.pieces = [...r.pieces, ...q.pieces];
      r.strips = (r.strips ?? 0) + (q.strips ?? 0);
      const bins = packRolls(r.pieces, m.length);
      r.qty = Math.ceil(bins * (1 + (m.waste ?? 0) / 100) - 1e-9);
      r.note = wallpaperNote(r.pieces, r.strips, bins, m.length, m.match === 'free' ? 0 : (m.repeat ?? 0));
    } else if (r) {
      r.area += q.area;
      r.qty = Math.round((r.qty + q.qty) * 100) / 100;
      if (r.usage && q.usage) {
        // краска / штукатурка нескольких стен — одна сумма по норме
        r.usage = { ...r.usage, qty: Math.round((r.usage.qty + q.usage.qty) * 100) / 100 };
        r.note = `≈ ${r.usage.qty.toString().replace('.', ',')} ${r.usage.unit === 'kg' ? 'кг' : 'л'} по норме расхода`;
      } else if (q.note && !r.note.includes(q.note)) r.note = r.note ? `${r.note}; ${q.note}` : q.note;
    } else
      rows.set(key, {
        key,
        section,
        room: roomId,
        roomName,
        materialId,
        name: name ?? m?.name ?? 'материал не выбран',
        area: q.area,
        qty: q.qty,
        unit: q.unit,
        note: q.note,
        ...(q.usage ? { usage: q.usage } : {}),
        ...(q.pieces ? { pieces: q.pieces, strips: q.strips } : {}),
      });
  };
  /** Клей, затирка, грунт — по площади, если у основного материала их нет в слоях. */
  const related = (roomId: string, roomName: string, m: FinishMaterial | undefined, area: number, skip: Set<string> = new Set()) => {
    if (!m || area <= 0) return;
    const one = (id: Id) => {
      if (skip.has(id)) return;
      add('related', roomId, roomName, id, quantityFor(getMaterial(p, id), [], area, 1));
    };
    if (TILE.includes(m.category)) {
      one('std-tileAdhesive');
      one('std-grout');
    }
    if (PAINT.includes(m.category)) one('std-primer');
  };

  // ── пол
  const pieces = floorPieces(v);
  let floorArea = 0;
  let skirtingLen = 0;
  for (const f of Object.values(v.finishes.floors)) {
    const own = pieces.filter((x) => x.finishId === f.id);
    if (!own.length) continue;
    const area = own.reduce((s, x) => s + x.area, 0);
    const r = finishRoom(v, f);
    const rid = r?.labelId ?? '';
    const rname = r?.displayName ?? '—';
    if (room === null || rid === room) floorArea += area;
    const polys = own.flatMap((x) => x.polys);
    const m = getMaterial(p, f.materialId);
    const lay = f.layout ? floorLayoutOf(v, p, f.id) : null;
    if (lay && m) {
      const qty = m.unit === 'pcs' ? lay.withReserve : Math.round(lay.withReserve * lay.elementM2 * 100) / 100;
      add('floor', rid, rname, f.materialId, { area, qty, unit: m.unit === 'pcs' ? 'pcs' : 'm2', note: `${lay.withReserve} шт. по раскладке, запас ${lay.reserve}%` });
      if (TILE.includes(m.category)) add('related', rid, rname, 'std-tileCross', { area: 0, qty: lay.withReserve, unit: 'pcs', note: 'по крестику на плитку' });
    } else add('floor', rid, rname, f.materialId, quantityFor(m, polys, area));
    const inLayers = new Set<string>();
    for (const l of f.layers) {
      // подложка без материала — всё равно в смете (стандартная), 14.12.2026
      if (l.kind === 'underlay' && !l.materialId) {
        add('related', rid, rname, 'std-underlay', { ...quantityFor(getMaterial(p, 'std-underlay'), [], area), note: `слой ${l.thickness} мм (материал не выбран — стандартная)` });
        continue;
      }
      if (l.kind === 'finish' || !l.materialId) continue;
      inLayers.add(l.materialId);
      const lm = getMaterial(p, l.materialId);
      const q = quantityFor(lm, [], area);
      add('related', rid, rname, l.materialId, { ...q, note: [q.note, `слой ${l.thickness} мм`].filter(Boolean).join(', ') });
    }
    related(rid, rname, m, area, inLayers);
    const sk = skirtingOf(v, p, f);
    if (sk && sk.length > 0) {
      if (room === null || rid === room) skirtingLen += sk.length;
      const sm = getMaterial(p, sk.materialId);
      const q: Quantity =
        sk.pieces !== undefined
          ? { area: 0, qty: sk.pieces, unit: 'pcs', note: `${(sk.length / 1000).toFixed(2).replace('.', ',')} м` }
          : { area: 0, qty: Math.round((sk.length / 1000) * (1 + (sm?.waste ?? 5) / 100) * 100) / 100, unit: 'm', note: '' };
      add('trim', rid, rname, sk.materialId, q, sm ? undefined : 'Плинтус (материал не выбран)');
    }
  }
  for (const t of thresholdsOf(v)) {
    const r = Object.values(v.finishes.floors)
      .map((f) => finishRoom(v, f))
      .find((x) => x?.displayName === t.rooms[0]);
    const tm = getMaterial(p, t.materialId);
    add('trim', r?.labelId ?? '', t.rooms[0], t.materialId, { area: 0, qty: 1, unit: 'pcs', note: `${t.rooms[0]} — ${t.rooms[1]}` }, tm ? undefined : 'Порог (материал не выбран)');
  }

  // ── стены
  const sides = wallSideRooms(v);
  const wp = wallPieces(v);
  const wallRooms = new Map<string, { name: string; tile: boolean; h: number }>();
  let wallArea = 0;
  for (const w of Object.values(v.finishes.walls)) {
    const pc = wp.get(w.id);
    const q = wallQuantity(v, p, w.id);
    if (!pc || !q || pc.area <= 0) continue;
    const r = (sides.get(`${w.wallId}:${w.side}`) ?? [])[0];
    const rid = r?.labelId ?? '';
    const rname = r?.displayName ?? 'Снаружи';
    if (room === null || rid === room) wallArea += pc.area;
    add('wall', rid, rname, w.materialId, q);
    related(rid, rname, getMaterial(p, w.materialId), pc.area);
    const wm = getMaterial(p, w.materialId);
    if (wm && TILE.includes(wm.category) && wm.length && wm.width) add('related', rid, rname, 'std-tileCross', { area: 0, qty: Math.ceil(pc.area / (wm.length * wm.width)), unit: 'pcs', note: 'по крестику на плитку' });
    if (wm && (wm.category === 'drywall' || /гкл|гипсокартон/i.test(wm.name))) add('related', rid, rname, 'std-drywallGlue', quantityFor(getMaterial(p, 'std-drywallGlue'), [], pc.area));
    if (rid) {
      const wr = wallRooms.get(rid) ?? wallRooms.set(rid, { name: rname, tile: false, h: 0 }).get(rid)!;
      wr.tile ||= !!wm && TILE.includes(wm.category);
      wr.h = Math.max(wr.h, pc.frame.height);
    }
  }

  // ── наружные углы комнат с отделкой стен (14.12.2026): уголок по высоте стены
  for (const [rid, info] of wallRooms) {
    const r = getDerived(v).rooms.find((x) => x.labelId === rid);
    if (!r) continue;
    const n = outerCorners(r.contour);
    if (!n) continue;
    const h = Math.round(info.h || 2700);
    add('related', rid, info.name, info.tile ? 'std-cornerTile' : 'std-cornerPerf', { area: 0, qty: Math.round(((n * h) / 1000) * 1.05 * 100) / 100, unit: 'm', note: `наружных углов: ${n}, по высоте ${h} мм` });
  }

  // ── откосы (13.12.2026): площадь по виду отделки и уголок по кромкам; комната — со стороны откоса
  const revRooms = wallSideRooms(v);
  const revBy = new Map<string, { rid: string; rname: string; kind: RevealKind; area: number; edge: number; n: number }>();
  for (const r of allRevealPieces(v)) {
    const o = v.openings[r.openingId];
    const kind = o?.trim?.reveal;
    if (!o || !kind || kind === 'none') continue;
    const side = insideSide(o, getDerived(v).roomSides.get(o.wallId));
    const rm = (revRooms.get(`${o.wallId}:${side}`) ?? [])[0];
    const rid = rm?.labelId ?? '';
    const k = `${rid}|${kind}`;
    const cur = revBy.get(k) ?? { rid, rname: rm?.displayName ?? '—', kind, area: 0, edge: 0, n: 0 };
    cur.area += r.area;
    // наружная кромка откоса (уголок): бока — по высоте, верх — по ширине
    cur.edge += r.edge;
    if (r.at === 'top') cur.n++;
    revBy.set(k, cur);
  }
  for (const r of revBy.values()) {
    if (room === null || r.rid === room) wallArea += r.area;
    add('wall', r.rid, r.rname, undefined, { area: r.area, qty: Math.round((r.area / 1e6) * 100) / 100, unit: 'm2', note: `проёмов: ${r.n}` }, `Откосы: ${REVEAL_NAMES[r.kind].toLowerCase()}`);
    add('trim', r.rid, r.rname, undefined, { area: 0, qty: Math.round((r.edge / 1000) * 1.05 * 100) / 100, unit: 'm', note: 'по кромкам откосов, запас 5%' }, r.kind === 'pvc' ? 'Уголок ПВХ для откосов' : 'Уголок перфорированный для откосов');
  }

  // ── потолок
  let ceilingArea = 0;
  for (const c of Object.values(v.finishes.ceilings)) {
    const r = roomByLabel(v, c.labelId);
    const info = ceilingInfo(v, c);
    if (!r || !info) continue;
    const rid = r.labelId ?? '';
    if (room === null || rid === room) ceilingArea += info.roomArea;
    // каркас и профиль потолка (14.12.2026)
    const cm = getMaterial(p, c.materialId);
    const A = info.roomArea / 1e6;
    const P = info.perimeter / 1000;
    const r2 = (x: number) => Math.round(x * 100) / 100;
    if (cm?.category === 'drywall') {
      add('related', rid, r.displayName, 'std-ceilingProfile', { area: 0, qty: r2(A * 3.3), unit: 'm', note: 'шаг 600 мм, ≈ 3,3 м на м²' });
      add('related', rid, r.displayName, 'std-ceilingGuide', { area: 0, qty: r2(P * 1.05), unit: 'm', note: 'по периметру' });
      add('related', rid, r.displayName, 'std-hanger', { area: 0, qty: Math.ceil(A * 1.7), unit: 'pcs', note: '600 × 1000 мм' });
    } else if (cm?.category === 'rackCeiling') {
      add('related', rid, r.displayName, 'std-rackStringer', { area: 0, qty: r2(A * 1.0), unit: 'm', note: 'шаг 1000 мм' });
      add('related', rid, r.displayName, 'std-hanger', { area: 0, qty: Math.ceil(A * 1.2), unit: 'pcs', note: '' });
    } else if (cm?.category === 'stretch') add('related', rid, r.displayName, 'std-stretchProfile', { area: 0, qty: r2(P * 1.05), unit: 'm', note: 'по периметру' });
    for (const l of ceilingLines(v, p, c)) {
      add(l.q.area ? 'ceiling' : 'trim', rid, r.displayName, l.materialId, l.q, getMaterial(p, l.materialId) ? undefined : `${l.name} (материал не выбран)`);
      if (l.q.area) related(rid, r.displayName, getMaterial(p, l.materialId), l.q.area);
    }
  }

  // ── цены
  const list = [...rows.values()];
  let materials = 0;
  let paid = 0;
  let missing = 0;
  for (const r of list) {
    const m = getMaterial(p, r.materialId);
    r.packs = packsOf(m, { area: r.area, qty: r.qty, unit: r.unit, note: '' });
    r.price = m?.price;
    r.priceFor = m?.priceFor ?? 'unit';
    r.cost = costOf(m, r.qty, r.packs);
    if (m?.url) r.url = m.url;
    if (m?.paid) r.paid = true;
    if (r.cost === undefined) missing++;
    else {
      materials += r.cost;
      if (r.paid) paid += r.cost;
    }
  }
  const order: EstimateSection[] = ['floor', 'wall', 'ceiling', 'trim', 'related'];
  list.sort((a, b) => a.roomName.localeCompare(b.roomName, 'ru', { numeric: true }) || order.indexOf(a.section) - order.indexOf(b.section) || a.name.localeCompare(b.name, 'ru'));

  // ── работы и доп. расходы
  const by = { floor: floorArea / 1e6, wall: wallArea / 1e6, ceiling: ceilingArea / 1e6, skirting: skirtingLen / 1000 };
  let works = 0;
  let other = 0;
  const extras = (v.finishes.extras ?? []).map((e) => {
    const amount = e.qtyFrom ? Math.round(by[e.qtyFrom] * 100) / 100 : (e.qty ?? 0);
    const cost = e.price === undefined ? undefined : amount * e.price;
    if (cost === undefined) missing++;
    else if (e.kind === 'work') works += cost;
    else other += cost;
    if (cost !== undefined && e.paid) paid += cost;
    return { ...e, amount, ...(cost !== undefined ? { cost } : {}) };
  });
  return { rows: list, extras, floorArea, wallArea, ceilingArea, skirting: skirtingLen, materials, works, other, total: materials + works + other, paid, missing };
}

/** Наружные углы контура комнаты (внутренний угол больше 180°). */
function outerCorners(c: { x: number; y: number }[]): number {
  let a2 = 0;
  for (let i = 0; i < c.length; i++) a2 += c[i].x * c[(i + 1) % c.length].y - c[(i + 1) % c.length].x * c[i].y;
  const sign = Math.sign(a2);
  let n = 0;
  for (let i = 0; i < c.length; i++) {
    const p = c[(i + c.length - 1) % c.length];
    const q = c[i];
    const r = c[(i + 1) % c.length];
    const cross = (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
    if (cross * sign < -1e-6 * Math.hypot(q.x - p.x, q.y - p.y) * Math.hypot(r.x - q.x, r.y - q.y)) n++;
  }
  return n;
}

const UNIT: Record<FinishMaterial['unit'], string> = { m2: 'м²', pcs: 'шт.', roll: 'рул.', m: 'м', kg: 'кг', l: 'л' };
const n2 = (x: number | undefined) => (x === undefined ? '' : (Math.round(x * 100) / 100).toString().replace('.', ','));

/** Таблица сметы текстом: TSV (вставка в таблицу) или CSV с «;» (Excel в русской локали). */
export function estimateTable(e: Estimate, sep: '\t' | ';', goods?: GoodsEstimate): string {
  const esc = (s: string) => (sep === ';' && /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s.replace(/[\t\n]/g, ' '));
  const head = ['Помещение', 'Раздел', 'Материал', 'Площадь, м²', 'Кол-во', 'Ед.', 'Упаковок', 'Цена, ₴', 'Сумма, ₴', 'Примечание', 'Ссылка'];
  const lines = [head.join(sep)];
  for (const r of e.rows)
    lines.push(
      [
        r.roomName,
        SECTION_NAMES[r.section],
        r.name,
        r.area ? n2(r.area / 1e6) : '',
        n2(r.qty),
        UNIT[r.unit],
        n2(r.packs),
        r.price === undefined ? 'не задана' : `${n2(r.price)}${r.priceFor === 'pack' ? ' за уп.' : ''}`,
        n2(r.cost),
        r.note,
        r.url ?? '',
      ]
        .map(esc)
        .join(sep),
    );
  for (const x of e.extras)
    lines.push(['', x.kind === 'work' ? 'Работы' : 'Доп. расходы', x.name, '', n2(x.amount), x.unit, '', x.price === undefined ? 'не задана' : n2(x.price), n2(x.cost), '', ''].map(esc).join(sep));
  for (const g of goods?.rows ?? [])
    lines.push([g.roomName, GOODS_NAMES[g.section], g.name, '', n2(g.qty), g.unit, '', g.price === undefined ? 'не задана' : n2(g.price), n2(g.cost), g.detail, g.url ?? ''].map(esc).join(sep));
  const total = e.total + (goods?.total ?? 0);
  const missing = e.missing + (goods?.missing ?? 0);
  lines.push(['', '', 'Итого', '', '', '', '', '', n2(total), missing ? `без цены: ${missing}` : '', ''].map(esc).join(sep));
  return lines.join('\n');
}

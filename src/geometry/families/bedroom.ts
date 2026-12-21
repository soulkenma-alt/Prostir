// Спальня: кровать (базовая, с мягким изголовьем, с подъёмным механизмом, с ящиками, выдвижная, домик).
// Размер матраса — параметр (900…1800 × 1900/2000), не отдельные карточки. Изголовье — у спинки (y = −D/2), изножье — к фасаду.
import { FB, opt, registerFamily, type Ctx, type FieldDef } from './core';
import { rectPts } from '../furniture/itemSolids';

const WOOD = '#b9a07a'; // как столешница по умолчанию (CT_DEFAULT)
const SOFT = '#a3aec0';
const LINEN = '#eef0f2';
const BLANKET = '#8fa3c0';

export const MATTRESS_W = [800, 900, 1200, 1400, 1600, 1800];
export const MATTRESS_L = [1600, 1900, 2000];

export const bedFields: FieldDef[] = [
  { key: 'mattressW', label: 'Матрас: ширина', kind: 'length', section: 'size', min: 600, max: 2200, presets: MATTRESS_W },
  { key: 'mattressL', label: 'Матрас: длина', kind: 'length', section: 'size', min: 1200, max: 2200, presets: MATTRESS_L },
  { key: 'baseH', label: 'Высота основания (верх рамы)', kind: 'length', section: 'size', min: 100, max: 700 },
  { key: 'mattressH', label: 'Высота матраса', kind: 'length', section: 'size', min: 50, max: 400 },
  { key: 'frameT', label: 'Толщина боковин рамы', kind: 'length', section: 'construction', min: 20, max: 150 },
  { key: 'headShape', label: 'Изголовье', kind: 'select', section: 'construction', options: opt(['rect', 'Прямое'], ['rounded', 'Скруглённое'], ['arched', 'Арка'], ['panel', 'Панель с каретной стяжкой'], ['none', 'Без изголовья']) },
  { key: 'headH', label: 'Высота изголовья от пола', kind: 'length', section: 'construction', min: 300, max: 1600, when: (c) => c.s('headShape') !== 'none' },
  { key: 'headT', label: 'Толщина изголовья', kind: 'length', section: 'construction', min: 20, max: 200, when: (c) => c.s('headShape') !== 'none' },
  { key: 'footboard', label: 'Изножье (спинка в ногах)', kind: 'bool', section: 'construction' },
  { key: 'support', label: 'Опора', kind: 'select', section: 'construction', options: opt(['legs', 'Ножки'], ['podium', 'Подиум'], ['box', 'Короб до пола']) },
  { key: 'legH', label: 'Высота ножек', kind: 'length', section: 'construction', min: 0, max: 400, when: (c) => c.s('support') === 'legs' },
  { key: 'frameLook', label: 'Корпус / рама', kind: 'look', section: 'materials', groups: ['Дерево', 'Однотонные', 'Металл'], fallback: WOOD },
  { key: 'softLook', label: 'Обивка изголовья', kind: 'look', section: 'materials', groups: ['Ткань', 'Кожа', 'Однотонные'], fallback: SOFT, when: (c) => c.b('softHead') },
  { key: 'linenLook', label: 'Покрывало', kind: 'look', section: 'materials', groups: ['Ткань', 'Однотонные'], fallback: BLANKET },
  // механизмы
  { key: 'liftDir', label: 'Подъём основания', kind: 'select', section: 'mechanism', options: opt(['foot', 'От изножья'], ['left', 'Сбоку слева'], ['right', 'Сбоку справа']), when: (c) => c.b('lift') },
  { key: 'drawers', label: 'Ящиков с каждой стороны', kind: 'number', section: 'fill', min: 1, max: 4, when: (c) => c.b('withDrawers') },
  { key: 'drawerSide', label: 'Ящики', kind: 'select', section: 'fill', options: opt(['right', 'Справа'], ['left', 'Слева'], ['both', 'С обеих сторон'], ['foot', 'В изножье']), when: (c) => c.b('withDrawers') },
  { key: 'drawerH', label: 'Высота ящика', kind: 'length', section: 'fill', min: 100, max: 400, when: (c) => c.b('withDrawers') },
  { key: 'drawerDepth', label: 'Ход ящика', kind: 'length', section: 'fill', min: 200, max: 900, when: (c) => c.b('withDrawers') },
  { key: 'trundleSide', label: 'Выдвигается', kind: 'select', section: 'mechanism', options: opt(['front', 'Вперёд (из изножья)'], ['right', 'Вправо'], ['left', 'Влево']), when: (c) => c.b('trundle') },
  { key: 'trundleH', label: 'Нижнее место: высота', kind: 'length', section: 'mechanism', min: 120, max: 400, when: (c) => c.b('trundle') },
  { key: 'roofH', label: 'Высота «домика» (конёк)', kind: 'length', section: 'construction', min: 1000, max: 2200, when: (c) => c.b('house') },
  { key: 'rails', label: 'Бортики (защита от падения)', kind: 'select', section: 'construction', options: opt(['none', 'Нет'], ['half', 'Половина длины'], ['full', 'Вся длина'], ['both', 'С обеих сторон']) },
  { key: 'railH', label: 'Высота бортика над матрасом', kind: 'length', section: 'construction', min: 50, max: 400, when: (c) => c.s('rails') !== 'none' },
];

export const BED_DEFAULTS = {
  mattressW: 1600,
  mattressL: 2000,
  baseH: 300,
  mattressH: 200,
  frameT: 50,
  headShape: 'rect',
  headH: 1000,
  headT: 60,
  footboard: false,
  support: 'legs',
  legH: 120,
  liftDir: 'foot',
  drawers: 2,
  drawerSide: 'right',
  drawerH: 180,
  drawerDepth: 500,
  trundleSide: 'front',
  trundleH: 250,
  roofH: 1700,
  rails: 'none',
  railH: 160,
};

const headDepth = (c: Ctx) => (c.s('headShape') === 'none' ? c.n('frameT') : Math.max(c.n('frameT'), c.n('headT')));
/** Размеры кровати по матрасу: Ш = матрас + 2 боковины, Г = изголовье + матрас + изножье. */
export const bedSize = (c: Ctx, over: Record<string, number> = {}) => {
  const g = (k: string) => over[k] ?? c.n(k);
  const head = c.s('headShape') === 'none' ? g('frameT') : Math.max(g('frameT'), g('headT'));
  return { width: Math.round(g('mattressW') + 2 * g('frameT')), depth: Math.round(g('mattressL') + head + g('frameT')) };
};

/** Кровать в прямоугольнике x0..x1 × y0..y1 (на полу, z от 0). Возвращает верх матраса. */
export function buildBed(b: FB, c: Ctx, x0: number, x1: number, y0: number, y1: number, zBase = 0, tag = ''): number {
  const frame = c.look('frameLook', WOOD);
  const soft = c.b('softHead') ? c.look('softLook', SOFT) : frame;
  const ft = c.n('frameT');
  const hd = Math.min(headDepth(c), (y1 - y0) / 3);
  const baseH = c.n('baseH');
  const support = c.s('support');
  const legH = support === 'legs' ? Math.min(c.n('legH'), baseH - 60) : 0;
  const z0 = zBase;
  // опора
  if (support === 'legs') b.legs4('square', x0, x1, y0 + hd, y1, z0 + legH, frame, 20, 50);
  else if (support === 'podium') b.bx(`podium${tag}`, x0 - 60, x1 + 60, y0, y1 + 60, z0, z0 + Math.min(150, baseH - 100), frame);
  const boxBottom = support === 'box' ? z0 : support === 'podium' ? z0 + Math.min(150, baseH - 100) : z0 + legH;
  // рама (царги)
  b.bx(`frame${tag}`, x0, x0 + ft, y0 + hd, y1, boxBottom, z0 + baseH, frame);
  b.bx(`frame${tag}`, x1 - ft, x1, y0 + hd, y1, boxBottom, z0 + baseH, frame);
  b.bx(`frame${tag}`, x0 + ft, x1 - ft, y1 - ft, y1, boxBottom, z0 + baseH, frame);
  if (support === 'box' || c.b('lift')) b.bx(`box${tag}`, x0 + ft, x1 - ft, y0 + hd, y1 - ft, boxBottom, z0 + baseH - 40, frame);
  // матрас и постель
  const mz = z0 + baseH - 40;
  const mTop = mz + c.n('mattressH');
  const mx0 = x0 + ft;
  const mx1 = x1 - ft;
  const my0 = y0 + hd;
  const my1 = y1 - ft;
  b.bx(`mattress${tag}`, mx0, mx1, my0, my1, mz, mTop, { color: LINEN });
  b.bx(`blanket${tag}`, mx0 - 10, mx1 + 10, my0 + (my1 - my0) * 0.3, my1 + 10, mTop - 30, mTop + 15, c.look('linenLook', BLANKET));
  const pillows = mx1 - mx0 > 1100 ? 2 : 1;
  const pw = (mx1 - mx0 - 60) / pillows;
  for (let k = 0; k < pillows; k++) b.bx(`pillow${tag}`, mx0 + 20 + k * (pw + 20), mx0 + 20 + k * (pw + 20) + pw - 20, my0 + 50, my0 + 400, mTop, mTop + 120, { color: '#fafafa' });
  // изголовье
  const shape = c.s('headShape');
  if (shape !== 'none') {
    const hh = Math.max(c.n('headH') - z0 + zBase, baseH + 100);
    const hz1 = z0 + hh;
    if (shape === 'rect' || shape === 'panel') b.bx(`head${tag}`, x0, x1, y0, y0 + hd, z0, hz1, soft);
    else {
      // скругление / арка — ступеньками по высоте (призмы вертикальные)
      const steps = 6;
      const top = shape === 'arched' ? Math.min(400, (x1 - x0) / 3) : 120;
      b.bx(`head${tag}`, x0, x1, y0, y0 + hd, z0, hz1 - top, soft);
      for (let k = 0; k < steps; k++) {
        const t = (k + 1) / steps;
        const inset = shape === 'arched' ? ((x1 - x0) / 2) * (1 - Math.sqrt(1 - (t * 0.95) ** 2)) * 1.0 : 120 * (1 - Math.sqrt(1 - t * t));
        b.bx(`head${tag}`, x0 + inset, x1 - inset, y0, y0 + hd, hz1 - top + (top * k) / steps, hz1 - top + (top * (k + 1)) / steps, soft);
      }
    }
    if (shape === 'panel') for (let k = 1; k < 4; k++) b.lines.push({ pts: [{ x: x0 + 40, y: y0 + hd + 1, z: z0 + baseH + ((hh - baseH) * k) / 4 }, { x: x1 - 40, y: y0 + hd + 1, z: z0 + baseH + ((hh - baseH) * k) / 4 }], color: '#6b7078' });
  }
  if (c.b('footboard')) b.bx(`foot${tag}`, x0, x1, y1 - ft, y1, z0, z0 + baseH + 250, frame);
  // бортики
  const rails = c.s('rails');
  if (rails !== 'none') {
    const rh = c.n('railH');
    const len = rails === 'half' ? (my1 - my0) * 0.5 : my1 - my0;
    for (const side of rails === 'both' ? [-1, 1] : [-1]) {
      const xa = side < 0 ? x0 : x1 - 25;
      b.bx(`rail${tag}`, xa, xa + 25, my0, my0 + len, mTop - 40, mTop + rh, frame);
    }
  }
  return mTop;
}

const bedNotes = (c: Ctx) => {
  const out: { key: string; level: 'critical' | 'note'; text: string }[] = [];
  if (c.s('rails') !== 'none' && c.n('railH') < 160)
    out.push({ key: 'rail', level: 'note', text: `бортик ${Math.round(c.n('railH'))} мм над матрасом — ориентир для детской кровати не меньше 160 мм (сверить с документацией производителя)` });
  return out;
};

/** Матрас — из габарита (пока не задан явно): Ш − 2 боковины, Г − изголовье − изножье. */
export const bedComputed = {
  mattressW: (c: Ctx) => Math.round(c.W - 2 * c.n('frameT')),
  mattressL: (c: Ctx) => Math.round(c.D - headDepth(c) - c.n('frameT')),
  // верх изголовья (у домика — конёк) — это высота предмета
  headH: (c: Ctx) => c.H,
  roofH: (c: Ctx) => c.H,
};

export const bedSizeFor = (c: Ctx, key: string, value: unknown) => {
  if ((key === 'headH' || key === 'roofH') && typeof value === 'number') return { height: Math.round(value) };
  if (!['mattressW', 'mattressL', 'frameT', 'headT', 'headShape'].includes(key) || (typeof value !== 'number' && key !== 'headShape')) return null;
  const over = typeof value === 'number' ? { [key]: value } : {};
  if (key === 'headShape') {
    const head = value === 'none' ? c.n('frameT') : Math.max(c.n('frameT'), c.n('headT'));
    return { depth: Math.round(c.n('mattressL') + head + c.n('frameT')) };
  }
  return bedSize(c, over);
};

registerFamily({
  id: 'bed',
  name: 'Кровать',
  thumb: 'top',
  defaults: BED_DEFAULTS,
  configs: [
    { id: 'base', name: 'Базовая', v: {}, size: { width: 1700, depth: 2110, height: 1000 } },
    { id: 'soft', name: 'С мягким изголовьем', v: { softHead: true, headShape: 'panel', headT: 100, headH: 1150, support: 'box' }, size: { width: 1700, depth: 2150, height: 1150 } },
    { id: 'lift', name: 'С подъёмным механизмом', v: { softHead: true, lift: true, support: 'box', headT: 100, headH: 1100 }, size: { width: 1700, depth: 2150, height: 1100 } },
    { id: 'drawers', name: 'С ящиками', v: { withDrawers: true, support: 'box', baseH: 380 }, size: { width: 1700, depth: 2110, height: 1000 } },
    { id: 'trundle', name: 'Выдвижная', v: { trundle: true, support: 'box', baseH: 450, headH: 900 }, size: { width: 1000, depth: 2110, height: 900 } },
    { id: 'kids', name: 'Детская с бортиками', group: 'kids', v: { rails: 'half', railH: 200, headShape: 'panel', support: 'legs', legH: 100, baseH: 250, mattressH: 120 }, size: { width: 900, depth: 1700, height: 800 } },
    { id: 'house', name: 'Кровать-домик', v: { house: true, headShape: 'none', support: 'legs', legH: 80, baseH: 250, mattressH: 120, rails: 'half' }, size: { width: 1000, depth: 2000, height: 1700 } },
  ],
  fields: bedFields,
  states: [
    { key: 'lift', label: 'Основание', options: opt(['closed', 'Опущено'], ['open', 'Поднято']), when: (c) => c.b('lift') },
    { key: 'drawers', label: 'Ящики', options: opt(['closed', 'Задвинуты'], ['open', 'Выдвинуты']), when: (c) => c.b('withDrawers') },
    { key: 'trundle', label: 'Нижнее место', options: opt(['in', 'Задвинуто'], ['out', 'Выдвинуто']), when: (c) => c.b('trundle') },
  ],
  elements: (c) =>
    c.b('withDrawers')
      ? drawerKeys(c).map((k, i) => ({ key: k.key, name: `Ящик ${i + 1} (${k.side === 'foot' ? 'в изножье' : k.side === 'left' ? 'слева' : 'справа'})`, fields: [{ key: 'frameLook', label: 'Фасад ящика', kind: 'look', section: 'materials', groups: ['Дерево', 'Однотонные'], fallback: WOOD }] }))
      : [],
  sizeFor: bedSizeFor,
  computed: bedComputed,
  notes: bedNotes,
  build: (c) => {
    const b = new FB();
    const { W, D } = c;
    const xL = -W / 2;
    const xR = W / 2;
    const yB = -D / 2;
    const yF = D / 2;
    const frame = c.look('frameLook', WOOD);
    const mTop = buildBed(b, c, xL, xR, yB, yF);
    b.rectOutline(xL, xR, yB, yF);
    // кровать-домик: стойки, коньки и скаты крыши (каркас)
    if (c.b('house')) {
      const roof = Math.max(c.n('roofH'), mTop + 600);
      const s = 45;
      for (const y of [yB, yF - s]) {
        for (const x of [xL, xR - s]) b.bx('post', x, x + s, y, y + s, 0, roof - (W / 2) * 0.9, frame);
        // скаты: ступеньками от стойки до конька
        const n = 8;
        for (let k = 0; k < n; k++) {
          const t0 = k / n;
          const t1 = (k + 1) / n;
          const z0 = roof - (W / 2) * 0.9 + (W / 2) * 0.9 * t0;
          const z1 = roof - (W / 2) * 0.9 + (W / 2) * 0.9 * t1;
          b.bx('roof', xL + (W / 2 - s) * t0, xL + (W / 2 - s) * t0 + s, y, y + s, z0, z1, frame);
          b.bx('roof', xR - (W / 2 - s) * t0 - s, xR - (W / 2 - s) * t0, y, y + s, z0, z1, frame);
        }
      }
      b.bx('ridge', -s / 2, s / 2, yB, yF, roof - s, roof, frame);
      for (const x of [xL, xR - s]) b.bx('beam', x, x + s, yB, yF, roof - (W / 2) * 0.9 - s, roof - (W / 2) * 0.9, frame);
    }
    // подъёмное основание
    if (c.b('lift')) {
      const dir = c.s('liftDir');
      const open = c.st('lift') === 'open';
      const access = 600;
      const zone = dir === 'foot' ? rectPts(xL, xR, yF, yF + access) : dir === 'left' ? rectPts(xL - access, xL, yB, yF) : rectPts(xR, xR + access, yB, yF);
      if (open) {
        // поднятое основание с матрасом: ступеньки наклона (≈ 40°)
        const ft = c.n('frameT');
        const L = dir === 'foot' ? D - headDepth(c) - ft : W - 2 * ft;
        const n = 6;
        for (let k = 0; k < n; k++) {
          const t0 = k / n;
          const t1 = (k + 1) / n;
          const rise = Math.sin((40 * Math.PI) / 180) * L;
          const run = Math.cos((40 * Math.PI) / 180) * L;
          const z0 = c.n('baseH') + rise * t0;
          if (dir === 'foot') b.bx('liftBase', xL + ft, xR - ft, yF - ft - run * t1 - (L - run) * 0, yF - ft - run * t0, z0, z0 + rise / n + c.n('mattressH'), { color: LINEN });
          else {
            const sx = dir === 'left' ? 1 : -1;
            const xa = (dir === 'left' ? xL + ft : xR - ft) + sx * run * t0;
            const xb = (dir === 'left' ? xL + ft : xR - ft) + sx * run * t1;
            b.bx('liftBase', Math.min(xa, xb), Math.max(xa, xb), yB + headDepth(c), yF - ft, z0, z0 + rise / n + c.n('mattressH'), { color: LINEN });
          }
        }
        b.parts = b.parts.filter((p) => !p.key.startsWith('mattress') && !p.key.startsWith('blanket') && !p.key.startsWith('pillow'));
      }
      b.zone({ key: 'lift', name: 'Подход к подъёмному основанию', kind: 'lift', polys: [zone], z0: 0, z1: 900, active: open });
      if (open) b.mark(zone, true, true);
    }
    // ящики
    if (c.b('withDrawers')) {
      const open = c.st('drawers') === 'open';
      const dd = c.n('drawerDepth');
      const dh = Math.min(c.n('drawerH'), c.n('baseH') - 40);
      for (const d of drawerKeys(c)) {
        const look = c.look('frameLook', WOOD, d.key);
        const shift = open ? dd : 0;
        let r: { x0: number; x1: number; y0: number; y1: number };
        let zone: { x0: number; x1: number; y0: number; y1: number };
        if (d.side === 'foot') {
          r = { x0: d.a, x1: d.b, y0: yF - 20 + shift - Math.min(dd, D * 0.4), y1: yF + shift };
          zone = { x0: d.a, x1: d.b, y0: yF, y1: yF + dd };
        } else {
          const sx = d.side === 'right' ? 1 : -1;
          const edge = d.side === 'right' ? xR : xL;
          const x0 = edge + sx * shift;
          const x1 = edge - sx * Math.min(dd, W * 0.4) + sx * shift;
          r = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: d.a, y1: d.b };
          zone = d.side === 'right' ? { x0: xR, x1: xR + dd, y0: d.a, y1: d.b } : { x0: xL - dd, x1: xL, y0: d.a, y1: d.b };
        }
        b.bx(d.key, r.x0, r.x1, r.y0, r.y1, 30, 30 + dh, look);
        const half = d.side === 'foot' ? rectPts(zone.x0, zone.x1, zone.y0, zone.y0 + dd / 2) : d.side === 'right' ? rectPts(zone.x0, zone.x0 + dd / 2, zone.y0, zone.y1) : rectPts(zone.x1 - dd / 2, zone.x1, zone.y0, zone.y1);
        b.zone({ key: d.key, name: `Ящик кровати`, kind: 'drawer', polys: [rectPts(zone.x0, zone.x1, zone.y0, zone.y1)], half: [half], z0: 30, z1: 30 + dh, active: open });
        if (open) b.outline.push(rectPts(r.x0, r.x1, r.y0, r.y1));
      }
    }
    // выдвижное нижнее место
    if (c.b('trundle')) {
      const out = c.st('trundle') === 'out';
      const side = c.s('trundleSide');
      const th = c.n('trundleH');
      const ft = c.n('frameT');
      const along = side === 'front' ? D - headDepth(c) - ft - 40 : W - 2 * ft - 40;
      let r: [number, number, number, number];
      if (side === 'front') r = [xL + ft + 20, xR - ft - 20, out ? yF : yF - along, out ? yF + along : yF];
      else if (side === 'right') r = [out ? xR : xR - along, out ? xR + along : xR, yB + headDepth(c) + 20, yF - ft - 20];
      else r = [out ? xL - along : xL, out ? xL : xL + along, yB + headDepth(c) + 20, yF - ft - 20];
      b.bx('trundle', r[0], r[1], r[2], r[3], 20, th - 120, c.look('frameLook', WOOD));
      b.bx('trundleMat', r[0] + 20, r[1] - 20, r[2] + 20, r[3] - 20, th - 120, th, { color: LINEN });
      const zone = side === 'front' ? rectPts(xL + ft + 20, xR - ft - 20, yF, yF + along) : side === 'right' ? rectPts(xR, xR + along, r[2], r[3]) : rectPts(xL - along, xL, r[2], r[3]);
      b.zone({ key: 'trundle', name: 'Выдвижное спальное место', kind: 'unfold', polys: [zone], z0: 0, z1: th, active: out });
      if (out) b.outline.push(zone);
      else b.mark(zone, true, true);
    }
    return b.done();
  },
});

/** Ящики кровати: ключ, сторона и участок вдоль стороны. */
function drawerKeys(c: Ctx): { key: string; side: 'left' | 'right' | 'foot'; a: number; b: number }[] {
  const { W, D } = c;
  const n = Math.max(1, Math.round(c.n('drawers')));
  const sides = c.s('drawerSide') === 'both' ? (['left', 'right'] as const) : ([c.s('drawerSide', 'right')] as ('left' | 'right' | 'foot')[]);
  const out: { key: string; side: 'left' | 'right' | 'foot'; a: number; b: number }[] = [];
  const hd = headDepth(c);
  for (const side of sides) {
    const a0 = side === 'foot' ? -W / 2 + 60 : -D / 2 + hd + 60;
    const a1 = side === 'foot' ? W / 2 - 60 : D / 2 - 60;
    const len = (a1 - a0) / n;
    for (let k = 0; k < n; k++) out.push({ key: `drawer:${side}:${k}`, side, a: a0 + len * k + 5, b: a0 + len * (k + 1) - 5 });
  }
  return out;
}

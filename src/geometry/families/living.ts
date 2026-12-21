// Гостиная: диваны (прямой, Г-образный, радиусный, диван-кровать) и кресло.
import type { Point } from '../../model/types';
import { FB, opt, registerFamily, ringPieces, type Ctx, type FieldDef } from './core';
import { ellipsePts, rectPts } from '../furniture/itemSolids';

const FABRIC = '#8793a6';
const FABRIC_L = '#a3aec0';
const WOOD = '#b9a07a'; // как столешница по умолчанию (CT_DEFAULT)

const SOFT_GROUPS = ['Ткань', 'Кожа', 'Однотонные'] as const;
const LEG_GROUPS = ['Дерево', 'Металл', 'Однотонные'] as const;

/** Общие поля мягкой мебели (диван и кресло). */
export const softFields = (withArmsChoice: boolean): FieldDef[] => [
  { key: 'seatH', label: 'Высота сиденья', kind: 'length', section: 'size', min: 250, max: 700 },
  { key: 'backT', label: 'Толщина спинки', kind: 'length', section: 'construction', min: 80, max: 400 },
  {
    key: 'backShape',
    label: 'Спинка',
    kind: 'select',
    section: 'construction',
    options: opt(['straight', 'Прямая'], ['cushions', 'Подушки'], ['low', 'Низкая'], ['wing', 'С «ушами»']),
  },
  ...(withArmsChoice
    ? [{ key: 'arms', label: 'Подлокотники', kind: 'select', section: 'construction', options: opt(['both', 'С обеих сторон'], ['left', 'Слева'], ['right', 'Справа'], ['none', 'Без']) } as FieldDef]
    : [{ key: 'armsOn', label: 'Подлокотники', kind: 'bool', section: 'construction' } as FieldDef]),
  { key: 'armW', label: 'Ширина подлокотника', kind: 'length', section: 'construction', min: 40, max: 400, when: (c) => hasArms(c) },
  { key: 'armH', label: 'Высота подлокотника от пола', kind: 'length', section: 'construction', min: 300, max: 900, when: (c) => hasArms(c) },
  {
    key: 'armShape',
    label: 'Форма подлокотника',
    kind: 'select',
    section: 'construction',
    options: opt(['square', 'Прямоугольный'], ['round', 'Скруглённый'], ['slim', 'Тонкий']),
    when: (c) => hasArms(c),
  },
  { key: 'base', label: 'Основание', kind: 'select', section: 'construction', options: opt(['legs', 'Ножки'], ['plinth', 'Цоколь'], ['frame', 'Металлическая рама']) },
  { key: 'legH', label: 'Высота ножек / цоколя', kind: 'length', section: 'construction', min: 0, max: 300 },
  {
    key: 'legKind',
    label: 'Ножки',
    kind: 'select',
    section: 'construction',
    options: opt(['square', 'Квадратные'], ['round', 'Круглые'], ['metal', 'Металлические']),
    when: (c) => c.s('base') === 'legs',
  },
  { key: 'cover', label: 'Обивка', kind: 'look', section: 'materials', groups: [...SOFT_GROUPS], fallback: FABRIC },
  { key: 'cushionLook', label: 'Подушки', kind: 'look', section: 'materials', groups: [...SOFT_GROUPS], fallback: FABRIC_L },
  { key: 'legLook', label: 'Ножки / основание', kind: 'look', section: 'materials', groups: [...LEG_GROUPS], fallback: WOOD },
];

const hasArms = (c: Ctx) => (c.fam.id === 'armchair' ? c.b('armsOn') : c.s('arms') !== 'none');
const armL = (c: Ctx) => (c.fam.id === 'armchair' ? c.b('armsOn') : ['both', 'left'].includes(c.s('arms')));
const armR = (c: Ctx) => (c.fam.id === 'armchair' ? c.b('armsOn') : ['both', 'right'].includes(c.s('arms')));

const SOFT_DEFAULTS = {
  seatH: 440,
  backT: 220,
  backShape: 'cushions',
  arms: 'both',
  armsOn: true,
  armW: 200,
  armH: 620,
  armShape: 'square',
  base: 'legs',
  legH: 100,
  legKind: 'square',
};

/** Низ, сиденье, спинка, подлокотники по прямому участку x0..x1 вдоль спинки (y0 — спинка, y1 — фасад). */
function straightBody(b: FB, c: Ctx, x0: number, x1: number, y0: number, y1: number, arms: { l: boolean; r: boolean }, nSeats: number, tag = '') {
  const H = c.H;
  const legH = c.s('base') === 'legs' ? c.n('legH') : 0;
  const plinth = c.s('base') === 'plinth' ? c.n('legH') : 0;
  const seatH = Math.min(c.n('seatH'), H - 80);
  const backT = Math.min(c.n('backT'), (y1 - y0) * 0.45);
  const armW = c.n('armW');
  const armTop = Math.min(H, c.n('armH'));
  const cover = c.look('cover', FABRIC);
  const legs = c.look('legLook', WOOD);
  const z0 = legH + plinth;
  const ax0 = x0 + (arms.l ? armW : 0);
  const ax1 = x1 - (arms.r ? armW : 0);
  if (c.s('base') === 'legs') b.legs4(c.s('legKind'), x0, x1, y0, y1, legH, legs);
  else if (c.s('base') === 'plinth') b.bx('plinth', x0 + 40, x1 - 40, y0 + 40, y1 - 40, 0, plinth, legs);
  else {
    // металлическая рама: полозья по бокам
    for (const x of [x0 + 20, x1 - 40]) b.bx('frame', x, x + 20, y0 + 20, y1 - 20, 0, Math.max(legH, 60), legs);
  }
  const cushionH = 140;
  const baseTop = Math.max(z0 + 60, seatH - cushionH);
  b.bx(`base${tag}`, ax0, ax1, y0 + backT * 0.6, y1, z0, baseTop, cover);
  // спинка
  const shape = c.s('backShape');
  const backTop = shape === 'low' ? Math.min(H, seatH + 260) : H;
  b.bx(`back${tag}`, x0, x1, y0, y0 + backT * (shape === 'cushions' ? 0.6 : 1), z0, shape === 'cushions' ? Math.max(baseTop + 100, backTop - 120) : backTop, cover);
  if (shape === 'wing') for (const x of [x0, x1 - 120]) b.bx('wing', x, x + 120, y0, y0 + Math.min(450, (y1 - y0) * 0.55), z0, backTop, cover);
  // подлокотники
  const armOne = (xa: number, xb: number) => {
    const sh = c.s('armShape');
    const w = sh === 'slim' ? Math.min(xb - xa, 80) : xb - xa;
    const xx0 = xa === x0 ? xa : xb - w;
    b.bx('arm', xx0, xx0 + w, y0 + backT * 0.6, y1, z0, armTop - (sh === 'round' ? 60 : 0), cover);
    if (sh === 'round') b.bx('arm', xx0 + 15, xx0 + w - 15, y0 + backT * 0.6 + 15, y1 - 15, armTop - 60, armTop, cover);
  };
  if (arms.l) armOne(x0, x0 + armW);
  if (arms.r) armOne(x1 - armW, x1);
  // подушки сидений и спинки — отдельные элементы (у каждой может быть свой материал)
  const n = Math.max(1, Math.round(nSeats));
  const cw = (ax1 - ax0) / n;
  for (let k = 0; k < n; k++) {
    const el = `seat${tag}:${k}`;
    const look = c.look('cushionLook', FABRIC_L, el);
    const xa = ax0 + cw * k;
    b.bx(el, xa + 5, xa + cw - 5, y0 + backT, y1 - 10, baseTop, seatH, look);
    if (shape === 'cushions')
      b.bx(`backc${tag}:${k}`, xa + 10, xa + cw - 10, y0 + backT * 0.6, y0 + backT * 0.6 + 140, seatH, Math.max(seatH + 150, backTop - 40), c.look('cushionLook', FABRIC_L, `backc${tag}:${k}`));
  }
  // декоративные подушки
  const pillows = Math.round(c.n('pillows'));
  for (let k = 0; k < pillows; k++) {
    const px = ax0 + ((ax1 - ax0) * (k + 0.5)) / pillows;
    b.bx(`pillow${tag}`, px - 200, px + 200, y0 + backT + 20, y0 + backT + 140, seatH, seatH + 380, c.look('cushionLook', FABRIC_L));
  }
  return { seatH, backT, ax0, ax1, z0 };
}

registerFamily({
  id: 'sofa',
  name: 'Диван',
  thumb: 'top',
  defaults: {
    ...SOFT_DEFAULTS,
    seats: 3,
    pillows: 0,
    cornerSide: 'left',
    mainD: 950,
    sideW: 950,
    bodyD: 950,
    mechanism: 'eurobook',
    sleepL: 1450,
  },
  configs: [
    { id: 'straight', name: 'Прямой', v: { shape: 'straight' }, size: { width: 2200, depth: 950, height: 850 } },
    { id: 'corner', name: 'Г-образный', v: { shape: 'corner' }, size: { width: 2600, depth: 1650, height: 850 } },
    { id: 'radius', name: 'Радиусный', v: { shape: 'radius', seats: 4 }, size: { width: 2800, depth: 1300, height: 800 } },
    { id: 'kidsSofaBed', name: 'Детский диван-кровать', group: 'kids', v: { shape: 'straight', bed: true, backShape: 'straight', seats: 2 }, size: { width: 1500, depth: 850, height: 750 } },
    { id: 'sofaBed', name: 'Диван-кровать', v: { shape: 'straight', bed: true, backShape: 'straight' }, size: { width: 2200, depth: 1000, height: 900 } },
  ],
  fields: [
    { key: 'seats', label: 'Посадочных мест', kind: 'number', section: 'size', min: 1, max: 7 },
    ...softFields(true),
    { key: 'cornerSide', label: 'Угол', kind: 'select', section: 'construction', options: opt(['left', 'Слева'], ['right', 'Справа']), when: (c) => c.s('shape') === 'corner' },
    { key: 'mainD', label: 'Глубина основной части', kind: 'length', section: 'size', min: 600, max: 1400, when: (c) => c.s('shape') === 'corner' },
    { key: 'sideW', label: 'Ширина боковой секции', kind: 'length', section: 'size', min: 600, max: 1600, when: (c) => c.s('shape') === 'corner', hint: 'Длина боковой секции — глубина дивана' },
    { key: 'bodyD', label: 'Глубина корпуса (по дуге)', kind: 'length', section: 'size', min: 600, max: 1400, when: (c) => c.s('shape') === 'radius' },
    { key: 'pillows', label: 'Декоративных подушек', kind: 'number', section: 'fill', min: 0, max: 8 },
    {
      key: 'mechanism',
      label: 'Механизм',
      kind: 'select',
      section: 'mechanism',
      options: opt(['eurobook', 'Еврокнижка'], ['accordion', 'Аккордеон'], ['dolphin', 'Дельфин'], ['click', 'Клик-кляк']),
      when: (c) => c.b('bed'),
    },
    { key: 'sleepL', label: 'Спальное место: длина (от спинки вперёд)', kind: 'length', section: 'mechanism', min: 1000, max: 2400, when: (c) => c.b('bed') },
  ],
  states: [{ key: 'unfold', label: 'Положение', options: opt(['folded', 'Сложен'], ['unfolded', 'Разложен']), when: (c) => c.b('bed') }],
  elements: (c) => {
    const n = Math.max(1, Math.round(c.n('seats')));
    const look = { key: 'cushionLook', label: 'Материал подушки', kind: 'look' as const, section: 'materials' as const, groups: [...SOFT_GROUPS], fallback: FABRIC_L };
    const seats = Array.from({ length: n }, (_, k) => ({ key: `seat:${k}`, name: `Подушка сиденья ${k + 1}`, fields: [look] }));
    return c.s('shape') === 'corner'
      ? seats
      : [...seats, ...(c.s('backShape') === 'cushions' ? Array.from({ length: n }, (_, k) => ({ key: `backc:${k}`, name: `Подушка спинки ${k + 1}`, fields: [look] })) : [])];
  },
  sizeFor: (c, key, value) => {
    // число мест — ширина по 600–650 мм на место (если диван не задан шире вручную)
    if (key === 'seats' && typeof value === 'number' && c.s('shape') === 'straight') {
      const arms = (armL(c) ? c.n('armW') : 0) + (armR(c) ? c.n('armW') : 0);
      return { width: Math.round(value * 620 + arms) };
    }
    return null;
  },
  build: (c) => {
    const b = new FB();
    const { W, D } = c;
    const xL = -W / 2;
    const xR = W / 2;
    const yB = -D / 2;
    const yF = D / 2;
    const shape = c.s('shape', 'straight');
    if (shape === 'corner') {
      // Г: основная часть вдоль спинки (глубина mainD), боковая секция у угла на всю глубину
      // строится для угла слева и зеркалится для угла справа
      const right = c.s('cornerSide') === 'right';
      const mainD = Math.min(c.n('mainD'), D - 300);
      const sideW = Math.min(c.n('sideW'), W - 600);
      const arms = c.s('arms') !== 'none';
      const nMain = Math.max(1, Math.round(c.n('seats')) - 1);
      // основная часть: от боковой секции до дальнего края, подлокотник только на дальнем конце
      straightBody(b, c, xL + sideW, xR, yB, yB + mainD, { l: false, r: arms }, nMain);
      // боковая секция: строится «как прямая» (x — вдоль глубины предмета) и поворачивается к стене слева
      const sb = new FB();
      straightBody(sb, c, yB, yF, xL, xL + sideW, { l: false, r: arms }, 1, 's');
      for (const p of sb.parts) b.parts.push({ ...p, poly: p.poly.map((q) => ({ x: q.y, y: q.x })).reverse() });
      // спинка в самом углу (вдоль задней стены над боковой секцией)
      b.bx('back', xL, xL + sideW, yB, yB + c.n('backT') * 0.6, c.s('base') === 'legs' ? c.n('legH') : c.n('legH'), c.H - (c.s('backShape') === 'cushions' ? 120 : 0), c.look('cover', FABRIC));
      b.outline = [rectPts(xL + sideW, xR, yB, yB + mainD), rectPts(xL, xL + sideW, yB, yF)];
      if (right) {
        const mx = (poly: Point[]) => poly.map((q) => ({ x: -q.x, y: q.y })).reverse();
        for (const p of b.parts) p.poly = mx(p.poly);
        b.outline = b.outline.map(normRect);
        b.outline = b.outline.map((o) => normRect(o.map((q) => ({ x: -q.x, y: q.y }))));
      }
      return b.done();
    }
    if (shape === 'radius') {
      const t = Math.min(c.n('bodyD'), D);
      const { th, R, cy } = arcFit(W, D, t);
      const n = Math.max(6, Math.round((th * 180) / Math.PI / 6));
      const a0 = -Math.PI / 2 - th;
      const a1 = -Math.PI / 2 + th;
      const cover = c.look('cover', FABRIC);
      const legs = c.look('legLook', WOOD);
      const legH = c.s('base') === 'legs' ? c.n('legH') : c.s('base') === 'plinth' ? c.n('legH') : 60;
      const seatH = Math.min(c.n('seatH'), c.H - 80);
      const backT = c.n('backT');
      const shapeB = c.s('backShape');
      const backTop = shapeB === 'low' ? Math.min(c.H, seatH + 260) : c.H;
      const armW = c.n('armW');
      const armA = Math.min(th * 0.4, armW / R);
      const hasL = ['both', 'left'].includes(c.s('arms'));
      const hasR = ['both', 'right'].includes(c.s('arms'));
      const s0 = a0 + (hasL ? armA : 0);
      const s1 = a1 - (hasR ? armA : 0);
      for (const p of ringPieces(0, cy, R - t + 40, R - 40, a0, a1, n)) b.pl('plinth', p, 0, legH, legs);
      for (const p of ringPieces(0, cy, R - t, R - backT, s0, s1, n)) b.pl('base', p, legH, seatH - 140, cover);
      const seats = Math.max(1, Math.round(c.n('seats')));
      for (let k = 0; k < seats; k++) {
        const ta = s0 + ((s1 - s0) * k) / seats + 0.004;
        const tb = s0 + ((s1 - s0) * (k + 1)) / seats - 0.004;
        for (const p of ringPieces(0, cy, R - t + 10, R - backT, ta, tb, Math.max(2, Math.round(n / seats)))) b.pl(`seat:${k}`, p, seatH - 140, seatH, c.look('cushionLook', FABRIC_L, `seat:${k}`));
      }
      for (const p of ringPieces(0, cy, R - backT, R, a0, a1, n)) b.pl('back', p, legH, backTop, cover);
      if (hasL) for (const p of ringPieces(0, cy, R - t, R - backT, a0, a0 + armA, 2)) b.pl('arm', p, legH, c.n('armH'), cover);
      if (hasR) for (const p of ringPieces(0, cy, R - t, R - backT, a1 - armA, a1, 2)) b.pl('arm', p, legH, c.n('armH'), cover);
      b.outline = ringPieces(0, cy, R - t, R, a0, a1, n);
      return b.done();
    }
    // прямой и диван-кровать
    const bed = c.b('bed');
    const open = bed && c.st('unfold') === 'unfolded';
    const sleepL = Math.max(D, c.n('sleepL'));
    const ext = yB + sleepL + 50; // передний край разложенного
    if (open) {
      // разложен: спальное место на уровне сиденья от спинки (кроме «клик-кляк» — спинка ложится назад внутри габарита)
      const legs = c.look('legLook', WOOD);
      const cover = c.look('cover', FABRIC);
      const armW = c.n('armW');
      const ax0 = xL + (armL(c) ? armW : 0);
      const ax1 = xR - (armR(c) ? armW : 0);
      const seatH = Math.min(c.n('seatH'), c.H - 80);
      const mech = c.s('mechanism');
      b.legs4(c.s('legKind'), xL, xR, yB, yF, c.n('legH'), legs);
      b.bx('base', ax0, ax1, yB + 60, ext, c.n('legH'), seatH - 140, cover);
      // спальное место: секции подушек (у еврокнижки и аккордеона — 2–3 части поперёк)
      const parts = mech === 'accordion' ? 3 : 2;
      for (let k = 0; k < parts; k++) {
        const y0 = yB + 60 + ((ext - yB - 60) * k) / parts;
        const y1 = yB + 60 + ((ext - yB - 60) * (k + 1)) / parts;
        b.bx(`berth:${k}`, ax0 + 5, ax1 - 5, y0 + 3, y1 - 3, seatH - 140, seatH, c.look('cushionLook', FABRIC_L, `seat:${k}`));
      }
      b.bx('back', xL, xR, yB, yB + 60, c.n('legH'), seatH + 120, cover);
      if (armL(c)) b.bx('arm', xL, xL + armW, yB + 60, yF, c.n('legH'), c.n('armH'), cover);
      if (armR(c)) b.bx('arm', xR - armW, xR, yB + 60, yF, c.n('legH'), c.n('armH'), cover);
      b.rectOutline(xL, xR, yB, yF);
      if (ext > yF + 1) b.rectOutline(ax0, ax1, yF - 1, ext);
      return b.done();
    }
    straightBody(b, c, xL, xR, yB, yF, { l: armL(c), r: armR(c) }, c.n('seats'));
    b.rectOutline(xL, xR, yB, yF);
    if (bed && ext > yF + 1) {
      const ax0 = xL + (armL(c) ? c.n('armW') : 0);
      const ax1 = xR - (armR(c) ? c.n('armW') : 0);
      b.zone({
        key: 'unfold',
        name: 'Спальное место (разложенный диван)',
        kind: 'unfold',
        polys: [rectPts(ax0, ax1, yF, ext)],
        half: [rectPts(ax0, ax1, yF, yF + (ext - yF) / 2)],
        z0: 0,
        z1: c.n('seatH'),
        active: false,
      });
      b.mark(
        [
          { x: ax0, y: ext },
          { x: ax1, y: ext },
        ],
        true,
      );
      b.mark(
        [
          { x: ax0, y: yF },
          { x: ax0, y: ext },
        ],
        true,
      );
      b.mark(
        [
          { x: ax1, y: yF },
          { x: ax1, y: ext },
        ],
        true,
      );
    }
    return b.done();
  },
});

/** Прямоугольник по углам (в порядке обхода). */
const normRect = (r: Point[]): Point[] => {
  const xs = r.map((q) => q.x);
  const ys = r.map((q) => q.y);
  return rectPts(Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys));
};

/**
 * Радиусный диван: дуга, вогнутая к фасаду. Внешняя дуга касается спинки (y = −D/2), концы на x = ±W/2,
 * передний край внутренней дуги на концах — y = D/2. Полуугол th (до 90°), радиус R, центр (0, cy).
 */
export function arcFit(W: number, D: number, t: number): { th: number; R: number; cy: number } {
  const f = (th: number) => (W / 2) * Math.tan(th / 2) + t * Math.cos(th) - D;
  let lo = 0.05;
  let hi = Math.PI / 2;
  let th = hi;
  if (f(hi) > 0 && f(lo) < 0) {
    for (let k = 0; k < 50; k++) {
      th = (lo + hi) / 2;
      if (f(th) > 0) hi = th;
      else lo = th;
    }
  } else if (f(lo) >= 0) th = lo;
  const R = W / 2 / Math.sin(th);
  return { th, R, cy: R - D / 2 };
}

registerFamily({
  id: 'armchair',
  name: 'Кресло',
  thumb: 'top',
  defaults: { ...SOFT_DEFAULTS, armW: 160, armH: 600, backShape: 'straight', seats: 1, pillows: 0 },
  configs: [
    { id: 'classic', name: 'С подлокотниками', v: {}, size: { width: 800, depth: 820, height: 850 } },
    { id: 'noArms', name: 'Без подлокотников', v: { armsOn: false }, size: { width: 650, depth: 780, height: 820 } },
    { id: 'wing', name: 'С «ушами»', v: { backShape: 'wing' }, size: { width: 800, depth: 850, height: 1050 } },
    { id: 'lounge', name: 'Низкое', v: { backShape: 'low', seatH: 400, base: 'frame' }, size: { width: 750, depth: 800, height: 700 } },
    { id: 'recliner', name: 'Реклайнер', v: { kind: 'recliner', armW: 220, armH: 640, backShape: 'cushions', base: 'plinth', legH: 60 }, size: { width: 900, depth: 950, height: 1050 } },
    { id: 'rocking', name: 'Качалка', v: { kind: 'rocking' }, size: { width: 650, depth: 1000, height: 1000 } },
    { id: 'bag', name: 'Мешок', v: { kind: 'bag' }, size: { width: 900, depth: 900, height: 800 } },
    { id: 'egg', name: 'Подвесное на стойке', v: { kind: 'egg' }, size: { width: 1050, depth: 1050, height: 1950 } },
  ],
  fields: softFields(false),
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const kind = c.s('kind');
    const cover = c.look('cover', FABRIC);
    const wood = c.look('legLook', WOOD);
    if (kind === 'bag') {
      // кресло-мешок: низкая подушка и приподнятая спинка-«горб»
      b.cyl('seat', 0, D * 0.05, W / 2, D * 0.45, 0, H * 0.45, cover);
      b.cyl('back', 0, -D * 0.2, W * 0.4, D * 0.28, H * 0.45, H, cover);
      b.outline.push(ellipsePts(0, 0, W / 2, D / 2));
      return b.done();
    }
    if (kind === 'egg') {
      // подвесное: круглое основание, дуга-стойка сзади, кокон на подвесе
      const r = Math.min(W, D) / 2;
      b.cyl('base', 0, 0, r * 0.55, r * 0.55, 0, 30, wood);
      b.bx('stand', -25, 25, -D / 2, -D / 2 + 50, 0, H, wood);
      b.bx('arm', -25, 25, -D / 2, 0, H - 50, H, wood);
      b.bx('chain', -8, 8, -8, 8, H * 0.62, H - 50, wood);
      b.cyl('cocoon', 0, D * 0.05, r * 0.8, r * 0.75, 350, H * 0.62, c.look('frameLook', '#c9b28e'));
      b.cyl('seat', 0, D * 0.12, r * 0.62, r * 0.55, 380, 520, cover);
      b.outline.push(ellipsePts(0, 0, W / 2, D / 2));
      return b.done();
    }
    if (kind === 'rocking') {
      // качалка: полозья, сиденье, наклонная спинка (ступеньками), подлокотники
      const seatH = Math.min(c.n('seatH'), H - 300);
      for (const x of [-W / 2 + 20, W / 2 - 40]) b.bx('runner', x, x + 20, -D / 2, D / 2, 0, 60, wood);
      for (const x of [-W / 2 + 40, W / 2 - 80]) for (const y of [-D * 0.25, D * 0.2]) b.bx('leg', x, x + 40, y, y + 40, 60, seatH - 60, wood);
      b.bx('seat', -W / 2 + 40, W / 2 - 40, -D * 0.3, D * 0.28, seatH - 60, seatH, cover);
      const steps = 4;
      for (let k = 0; k < steps; k++) {
        const z0 = seatH + ((H - seatH) * k) / steps;
        const y = -D * 0.3 - (D * 0.2 * (k + 1)) / steps;
        b.bx('back', -W / 2 + 50, W / 2 - 50, y, y + 60, z0, z0 + (H - seatH) / steps, cover);
      }
      for (const x of [-W / 2, W / 2 - 45]) b.bx('arm', x, x + 45, -D * 0.3, D * 0.25, seatH + 180, seatH + 220, wood);
      b.rectOutline(-W / 2, W / 2, -D / 2, D / 2);
      b.zone({ key: 'rock', name: 'Раскачивание', kind: 'unfold', polys: [rectPts(-W / 2, W / 2, D / 2, D / 2 + 150)], z0: 0, z1: 200, active: false });
      return b.done();
    }
    straightBody(b, c, -W / 2, W / 2, -D / 2, D / 2, { l: c.b('armsOn'), r: c.b('armsOn') }, 1);
    b.rectOutline(-W / 2, W / 2, -D / 2, D / 2);
    if (kind === 'recliner') {
      // реклайнер: подножка выдвигается вперёд на ~500 мм — место перед креслом
      const ax = W / 2 - c.n('armW');
      b.zone({ key: 'unfold', name: 'Подножка (разложенный реклайнер)', kind: 'unfold', polys: [rectPts(-ax, ax, D / 2, D / 2 + 500)], z0: 0, z1: c.n('seatH'), active: false });
      b.mark(
        [
          { x: -ax, y: D / 2 + 500 },
          { x: ax, y: D / 2 + 500 },
        ],
        true,
      );
    }
    return b.done();
  },
});

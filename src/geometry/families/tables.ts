// Столы (прямоугольный, круглый, овальный, квадратный, раскладной, барный, письменный, угловой, с регулировкой высоты,
// стол-подоконник, складной настенный, консоль) и стулья (обеденный, табурет, барный, полубарный, офисное кресло, детский).
import type { Point } from '../../model/types';
import { ellipsePts, rectPts, roundRectPts } from '../furniture/itemSolids';
import { FB, opt, registerFamily, type FieldDef, type Look } from './core';

const WOOD = '#b9a07a'; // как столешница по умолчанию (CT_DEFAULT)
const METAL = '#2b2d30';
const FABRIC = '#8793a6';

const TOP_GROUPS = ['Дерево', 'Однотонные', 'Камень', 'Стекло', 'Пластик'] as const;

/** Полукруг (половина эллипса у спинки): выпуклый. */
const semiPts = (x0: number, x1: number, y0: number, y1: number, n = 16): Point[] => {
  const cx = (x0 + x1) / 2;
  const rx = (x1 - x0) / 2;
  const ry = y1 - y0;
  const out: Point[] = [];
  for (let k = 0; k <= n; k++) {
    const a = Math.PI - (Math.PI * k) / n;
    out.push({ x: cx + rx * Math.cos(a), y: y0 + ry * Math.sin(a) });
  }
  return out;
};

/** Столешница заданной формы в прямоугольнике. */
function topPoly(shape: string, x0: number, x1: number, y0: number, y1: number, r = 0): Point[] {
  if (shape === 'round' || shape === 'oval') return ellipsePts((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, 36);
  if (shape === 'semi') return semiPts(x0, x1, y0, y1);
  return r > 1 ? roundRectPts(x0, x1, y0, y1, r) : rectPts(x0, x1, y0, y1);
}

/** Опоры под столешницей x0..x1 × y0..y1 (верх опор — zTop). */
function supports(b: FB, kind: string, x0: number, x1: number, y0: number, y1: number, zTop: number, l: Look, round: boolean) {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  switch (kind) {
    case 'pedestal': {
      b.cyl('leg', cx, cy, 45, 45, 30, zTop, l);
      if (round) b.cyl('foot', cx, cy, Math.min(260, (x1 - x0) / 3), Math.min(260, (y1 - y0) / 3), 0, 30, l);
      else b.bx('foot', cx - Math.min(300, (x1 - x0) / 3), cx + Math.min(300, (x1 - x0) / 3), cy - 40, cy + 40, 0, 30, l);
      return;
    }
    case 'frame': {
      // П-образные металлические опоры по бокам
      for (const x of [x0 + 40, x1 - 80]) {
        b.bx('leg', x, x + 40, y0 + 40, y0 + 80, 0, zTop, l);
        b.bx('leg', x, x + 40, y1 - 80, y1 - 40, 0, zTop, l);
        b.bx('leg', x, x + 40, y0 + 40, y1 - 40, 0, 40, l);
      }
      return;
    }
    case 'trestle': {
      for (const x of [x0 + 120, x1 - 180]) {
        b.bx('leg', x, x + 60, cy - 30, cy + 30, 40, zTop, l);
        b.bx('foot', x - 20, x + 80, y0 + 60, y1 - 60, 0, 40, l);
      }
      b.bx('rail', x0 + 150, x1 - 150, cy - 20, cy + 20, zTop * 0.35, zTop * 0.35 + 40, l);
      return;
    }
    case 'panels': {
      for (const x of [x0 + 20, x1 - 45]) b.bx('leg', x, x + 25, y0 + 20, y1 - 20, 0, zTop, l);
      b.bx('modesty', x0 + 45, x1 - 45, y0 + 20, y0 + 40, zTop * 0.45, zTop, l);
      return;
    }
    case 'wall':
      // консоли-кронштейны у стены
      for (const x of [x0 + 80, x1 - 110]) b.bx('bracket', x, x + 30, y0, y0 + Math.min(350, (y1 - y0) * 0.8), zTop - 220, zTop, l);
      return;
    case 'none':
      return;
    default: {
      // четыре ножки (у круглого — по окружности)
      if (round) {
        const rx = (x1 - x0) / 2 - 90;
        const ry = (y1 - y0) / 2 - 90;
        for (let k = 0; k < 4; k++) {
          const a = Math.PI / 4 + (k * Math.PI) / 2;
          b.cyl('leg', cx + rx * Math.cos(a), cy + ry * Math.sin(a), 22, 22, 0, zTop, l, { noPlan: true });
        }
      } else b.legs4(kind === 'metal' ? 'metal' : 'square', x0, x1, y0, y1, zTop, l, 50, 50);
    }
  }
}

registerFamily({
  id: 'table',
  name: 'Стол',
  thumb: 'top',
  defaults: {
    shape: 'rect',
    topT: 30,
    legs: 'four',
    corner: 4,
    inserts: 1,
    insertL: 450,
    sideW: 600,
    cornerSide: 'left',
    hMin: 650,
    hMax: 1250,
    footrest: false,
    drawersBox: false,
    overhang: 0,
  },
  configs: [
    { id: 'rect', name: 'Прямоугольный', v: {}, size: { width: 1200, depth: 800, height: 750 } },
    { id: 'round', name: 'Круглый', v: { shape: 'round', legs: 'pedestal' }, size: { width: 1000, depth: 1000, height: 750 } },
    { id: 'oval', name: 'Овальный', v: { shape: 'oval' }, size: { width: 1600, depth: 900, height: 750 } },
    { id: 'square', name: 'Квадратный', v: {}, size: { width: 900, depth: 900, height: 750 } },
    { id: 'extendable', name: 'Раскладной', v: { extend: true }, size: { width: 1400, depth: 850, height: 750 } },
    { id: 'bar', name: 'Барный', v: { legs: 'pedestal', footrest: true }, size: { width: 1200, depth: 500, height: 1050 } },
    { id: 'desk', name: 'Письменный', v: { legs: 'panels', drawersBox: true }, size: { width: 1200, depth: 600, height: 750 } },
    { id: 'corner', name: 'Угловой', v: { shape: 'corner', legs: 'panels' }, size: { width: 1500, depth: 1200, height: 750 } },
    { id: 'adjustable', name: 'С регулировкой высоты', v: { legs: 'frame', adjustable: true }, size: { width: 1400, depth: 700, height: 750 } },
    { id: 'sill', name: 'Стол-подоконник', v: { legs: 'wall', sill: true, topT: 40 }, size: { width: 1600, depth: 450, height: 850 } },
    { id: 'wallFold', name: 'Складной настенный', v: { legs: 'wall', fold: true, topT: 25 }, size: { width: 800, depth: 500, height: 750 } },
    { id: 'kidsDesk', name: 'Детский растущий', group: 'kids', v: { legs: 'panels', adjustable: true, hMin: 520, hMax: 760 }, size: { width: 1000, depth: 600, height: 650 } },
    { id: 'twinDesk', name: 'Для двоих', group: 'kids', v: { legs: 'panels', drawersBox: true }, size: { width: 1600, depth: 650, height: 700 } },
    { id: 'balcony', name: 'Балконный откидной', group: 'balcony', v: { legs: 'wall', fold: true, shape: 'semi', topT: 25 }, size: { width: 700, depth: 400, height: 750 } },
    { id: 'console', name: 'Консоль', v: { legs: 'metal', drawersBox: true }, size: { width: 1000, depth: 350, height: 800 } },
    { id: 'coffeeRect', name: 'Журнальный', v: { corner: 20 }, size: { width: 1000, depth: 600, height: 450 } },
    { id: 'coffeeRound', name: 'Журнальный круглый', v: { shape: 'round', legs: 'pedestal' }, size: { width: 800, depth: 800, height: 450 } },
    { id: 'coffeeOval', name: 'Журнальный овальный', v: { shape: 'oval', legs: 'metal' }, size: { width: 1100, depth: 650, height: 420 } },
    { id: 'coffeeShelf', name: 'Журнальный с полкой', v: { lowShelf: true, legs: 'panels' }, size: { width: 1100, depth: 600, height: 450 } },
    { id: 'coffeeNest', name: 'Столики-матрёшки', v: { nest: true, shape: 'round', legs: 'metal' }, size: { width: 900, depth: 600, height: 480 } },
    { id: 'sideC', name: 'С-образный для дивана', v: { cTable: true, legs: 'metal' }, size: { width: 500, depth: 350, height: 620 } },
  ],
  fields: [
    {
      key: 'shape',
      label: 'Форма столешницы',
      kind: 'select',
      section: 'construction',
      options: opt(['rect', 'Прямоугольная'], ['round', 'Круглая'], ['oval', 'Овальная'], ['corner', 'Угловая (Г)'], ['semi', 'Полукруглая']),
    },
    { key: 'corner', label: 'Скругление углов', kind: 'length', section: 'construction', min: 0, max: 300, when: (c) => c.s('shape') === 'rect' },
    { key: 'topT', label: 'Толщина столешницы', kind: 'length', section: 'construction', min: 6, max: 120 },
    {
      key: 'legs',
      label: 'Опоры',
      kind: 'select',
      section: 'construction',
      options: opt(
        ['four', '4 ножки'],
        ['metal', 'Тонкие металлические'],
        ['pedestal', 'Центральная опора'],
        ['frame', 'Рама'],
        ['trestle', 'Козлы'],
        ['panels', 'Боковины'],
        ['wall', 'Кронштейны к стене'],
      ),
    },
    { key: 'cornerSide', label: 'Угол', kind: 'select', section: 'construction', options: opt(['left', 'Слева'], ['right', 'Справа']), when: (c) => c.s('shape') === 'corner' },
    { key: 'sideW', label: 'Ширина боковой части', kind: 'length', section: 'size', min: 300, max: 1200, when: (c) => c.s('shape') === 'corner' },
    { key: 'drawersBox', label: 'Тумба / ящик под столешницей', kind: 'bool', section: 'fill', when: (c) => !c.b('fold') },
    { key: 'footrest', label: 'Подножка', kind: 'bool', section: 'construction' },
    { key: 'inserts', label: 'Вставок', kind: 'number', section: 'mechanism', min: 1, max: 4, when: (c) => c.b('extend') },
    { key: 'insertL', label: 'Длина вставки', kind: 'length', section: 'mechanism', min: 200, max: 800, when: (c) => c.b('extend') },
    { key: 'hMin', label: 'Высота: от', kind: 'length', section: 'mechanism', min: 400, max: 1300, when: (c) => c.b('adjustable') },
    { key: 'hMax', label: 'Высота: до', kind: 'length', section: 'mechanism', min: 500, max: 1400, when: (c) => c.b('adjustable') },
    {
      key: 'overhang',
      label: 'Заход за откосы (с каждой стороны)',
      kind: 'length',
      section: 'size',
      min: 0,
      max: 400,
      when: (c) => c.b('sill'),
      hint: 'Стол привязан к окну: ширина = проём + 2 захода, высота — по подоконнику',
    },
    { key: 'topLook', label: 'Столешница', kind: 'look', section: 'materials', groups: [...TOP_GROUPS], fallback: WOOD },
    { key: 'legLook', label: 'Опоры', kind: 'look', section: 'materials', groups: ['Металл', 'Дерево', 'Однотонные'], fallback: METAL },
  ],
  states: [{ key: 'unfold', label: 'Положение', options: opt(['folded', 'Сложен'], ['unfolded', 'Разложен']), when: (c) => c.b('extend') || c.b('fold') }],
  notes: (c) =>
    c.b('adjustable') && (c.H < c.n('hMin') - 1 || c.H > c.n('hMax') + 1)
      ? [{ key: 'adj', level: 'note', text: `высота ${Math.round(c.H)} мм вне диапазона регулировки ${Math.round(c.n('hMin'))}–${Math.round(c.n('hMax'))}` }]
      : [],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const xL = -W / 2;
    const xR = W / 2;
    const yB = -D / 2;
    const yF = D / 2;
    const top = c.look('topLook', WOOD);
    const legs = c.look('legLook', METAL);
    const t = c.n('topT');
    const shape = c.s('shape');
    const round = shape === 'round' || shape === 'oval';
    if (c.b('nest')) {
      // столики-матрёшки: большой круглый и меньший ниже, частично под ним
      const r1 = Math.min(D / 2, W * 0.36);
      const r2 = r1 * 0.75;
      const x1 = xL + r1;
      const x2 = xR - r2;
      const h2 = H * 0.82;
      b.cyl('top', x1, 0, r1, r1, H - t, H, top);
      b.cyl('top:2', x2, D / 2 - r2 - 5, r2, r2, h2 - t, h2, top);
      for (const [x, y, r, h] of [
        [x1, 0, r1, H - t],
        [x2, D / 2 - r2 - 5, r2, h2 - t],
      ] as const)
        for (let k = 0; k < 3; k++) {
          const a = (k * 2 * Math.PI) / 3 + 0.5;
          b.cyl('leg', x + Math.cos(a) * (r - 30), y + Math.sin(a) * (r - 30), 10, 10, 0, h, legs, { noPlan: true });
        }
      b.outline.push(ellipsePts(x1, 0, r1, r1), ellipsePts(x2, D / 2 - r2 - 5, r2, r2));
      return b.done();
    }
    if (c.b('cTable')) {
      // С-образный: столешница сверху, стойка сбоку, основание задвигается под диван
      b.bx('top', xL, xR, yB, yF, H - t, H, top);
      b.bx('post', xL, xL + 30, yB, yF, 30, H - t, legs);
      b.bx('base', xL, xR, yB, yF, 0, 30, legs);
      b.rectOutline(xL, xR, yB, yF);
      return b.done();
    }
    // складной настенный: сложен — столешница висит вниз у стены
    if (c.b('fold')) {
      const open = c.st('unfold') === 'unfolded';
      b.bx('wallBar', xL, xR, yB, yB + 25, H - 60, H, legs);
      if (open) {
        const poly = topPoly(shape === 'semi' ? 'semi' : 'rect', xL, xR, yB + 25, yF);
        b.pl('top', poly, H - t, H, top);
        b.bx('bracket', -15, 15, yB + 25, yB + D * 0.6, H - 240, H - t, legs);
        b.outline.push(shape === 'semi' ? poly : rectPts(xL, xR, yB, yF));
      } else {
        b.bx('top', xL, xR, yB + 25, yB + 25 + t, H - D, H, top);
        b.outline.push(rectPts(xL, xR, yB, yB + 25 + t));
        const zone = shape === 'semi' ? semiPts(xL, xR, yB + 25 + t, yF) : rectPts(xL, xR, yB + 25 + t, yF);
        b.zone({ key: 'unfold', name: 'Откидная столешница', kind: 'flap', polys: [zone], half: [rectPts(xL, xR, yB + 25 + t, yB + D / 2)], z0: H - D, z1: H, active: false });
        b.mark(zone, true, true);
      }
      return b.done();
    }
    // раскладной: вставки по длине (по ширине предмета), разложенный длиннее
    const open = c.b('extend') && c.st('unfold') === 'unfolded';
    const add = c.b('extend') ? Math.round(c.n('inserts')) * c.n('insertL') : 0;
    const ex0 = open ? xL - add / 2 : xL;
    const ex1 = open ? xR + add / 2 : xR;
    if (shape === 'corner') {
      const right = c.s('cornerSide') === 'right';
      const sw = Math.min(c.n('sideW'), W - 300);
      const mainD = Math.min(Math.max(500, D * 0.5), D - 200);
      let pcs = [rectPts(xL + sw, xR, yB, yB + mainD), rectPts(xL, xL + sw, yB, yF)];
      if (right) pcs = pcs.map((p) => p.map((q) => ({ x: -q.x, y: q.y })).reverse());
      for (const p of pcs) b.pl('top', p, H - t, H, top);
      // боковины: по краям и в углу
      const lx = right ? -1 : 1;
      supports(b, c.s('legs'), Math.min(lx * (xL + sw), lx * xR), Math.max(lx * (xL + sw), lx * xR), yB, yB + mainD, H - t, legs, false);
      supports(b, c.s('legs'), Math.min(lx * xL, lx * (xL + sw)), Math.max(lx * xL, lx * (xL + sw)), yB + mainD, yF, H - t, legs, false);
      b.outline = pcs.map((p) => p);
      if (c.b('drawersBox')) b.bx('drawerBox', right ? xR - sw + 20 : xL + 20, right ? xR - 20 : xL + sw - 20, yF - 450, yF - 20, H - t - 150, H - t, top);
      return b.done();
    }
    const poly = topPoly(shape, ex0, ex1, yB, yF, shape === 'rect' ? c.n('corner') : 0);
    b.pl('top', poly, H - t, H, top);
    if (open && add > 0) {
      // швы вставок
      for (let k = 0; k <= Math.round(c.n('inserts')); k++) {
        const x = xL - add / 2 + W / 2 + k * c.n('insertL');
        if (!round)
          b.mark([
            { x, y: yB },
            { x, y: yF },
          ]);
      }
    }
    supports(b, c.s('legs'), round ? ex0 : ex0, ex1, yB, yF, H - t, legs, round);
    if (c.b('lowShelf')) b.pl('shelf', topPoly(shape, ex0 + 30, ex1 - 30, yB + 20, yF - 20, 0), 110, 130, top);
    if (c.b('drawersBox')) {
      if (c.s('legs') === 'panels') b.bx('drawerBox', xR - 460, xR - 45, yB + 40, yF - 20, 0, H - t, top);
      else b.bx('drawer', xL + 120, xR - 120, Math.max(yB + 20, yF - 120 - Math.min(400, D * 0.7)), yF - 60, H - t - 120, H - t, top);
    }
    if (c.b('footrest')) {
      if (c.s('legs') === 'pedestal')
        b.cyl('footrest', (xL + xR) / 2, 0, Math.min(220, W / 4), Math.min(220, D / 3), 260, 285, legs, {
          holes: [ellipsePts((xL + xR) / 2, 0, Math.min(220, W / 4) - 20, Math.min(220, D / 3) - 20, 28)],
        });
      else b.bx('footrest', xL + 60, xR - 60, yF - 120, yF - 90, 260, 285, legs);
    }
    b.outline.push(round || shape === 'semi' ? poly : rectPts(ex0, ex1, yB, yF));
    if (c.b('extend') && !open && add > 0) {
      const z = [rectPts(xL - add / 2, xL, yB, yF), rectPts(xR, xR + add / 2, yB, yF)];
      b.zone({ key: 'unfold', name: 'Раскладной стол (разложенный)', kind: 'unfold', polys: z, z0: H - 120, z1: H, active: false });
      for (const p of z) b.mark(p, true, true);
    }
    return b.done();
  },
});

// ───────────── Стулья ─────────────

const chairFields: FieldDef[] = [
  { key: 'seatH', label: 'Высота сиденья', kind: 'length', section: 'size', min: 250, max: 900 },
  { key: 'back', label: 'Спинка', kind: 'select', section: 'construction', options: opt(['none', 'Без спинки'], ['low', 'Низкая'], ['high', 'Высокая']) },
  { key: 'arms', label: 'Подлокотники', kind: 'bool', section: 'construction' },
  { key: 'footrest', label: 'Подножка', kind: 'bool', section: 'construction' },
  { key: 'base', label: 'Основание', kind: 'select', section: 'construction', options: opt(['four', '4 ножки'], ['star', 'Крестовина'], ['pedestal', 'Опора с диском'], ['sled', 'Полозья']) },
  { key: 'wheels', label: 'Колёсики', kind: 'bool', section: 'construction', when: (c) => c.s('base') === 'star' },
  { key: 'swivel', label: 'Поворотное сиденье', kind: 'bool', section: 'mechanism', when: (c) => c.s('base') !== 'four' && c.s('base') !== 'sled' },
  { key: 'adjust', label: 'Регулировка высоты', kind: 'bool', section: 'mechanism', when: (c) => c.s('base') === 'star' || c.s('base') === 'pedestal' || c.b('kids') },
  { key: 'hMin', label: 'Сиденье: от', kind: 'length', section: 'mechanism', min: 250, max: 900, when: (c) => c.b('adjust') },
  { key: 'hMax', label: 'Сиденье: до', kind: 'length', section: 'mechanism', min: 300, max: 950, when: (c) => c.b('adjust') },
  { key: 'seatLook', label: 'Сиденье и спинка', kind: 'look', section: 'materials', groups: ['Ткань', 'Кожа', 'Дерево', 'Пластик', 'Однотонные'], fallback: FABRIC },
  { key: 'frameLook', label: 'Каркас / ножки', kind: 'look', section: 'materials', groups: ['Металл', 'Дерево', 'Пластик', 'Однотонные'], fallback: METAL },
];

registerFamily({
  id: 'chair',
  name: 'Стул',
  thumb: 'front',
  defaults: { seatH: 460, back: 'high', arms: false, footrest: false, base: 'four', wheels: false, swivel: false, adjust: false, hMin: 420, hMax: 540 },
  configs: [
    { id: 'dining', name: 'Обеденный стул', v: {}, size: { width: 450, depth: 520, height: 900 } },
    { id: 'stool', name: 'Табурет', v: { back: 'none' }, size: { width: 380, depth: 380, height: 460 } },
    { id: 'bar', name: 'Барный стул', v: { seatH: 760, back: 'low', footrest: true, base: 'pedestal', swivel: true }, size: { width: 420, depth: 420, height: 1000 } },
    { id: 'halfBar', name: 'Полубарный стул', v: { seatH: 650, back: 'low', footrest: true }, size: { width: 420, depth: 440, height: 900 } },
    {
      id: 'office',
      name: 'Офисное кресло',
      v: { seatH: 480, arms: true, base: 'star', wheels: true, swivel: true, adjust: true, hMin: 430, hMax: 550 },
      size: { width: 650, depth: 650, height: 1150 },
    },
    { id: 'kids', name: 'Детский стул', v: { seatH: 340, kids: true, adjust: true, hMin: 260, hMax: 450, footrest: true }, size: { width: 380, depth: 420, height: 700 } },
  ],
  fields: chairFields,
  sizeFor: (c, key, value) => {
    if (key === 'seatH' && typeof value === 'number' && c.s('back') === 'none') return { height: Math.round(value) };
    return null;
  },
  notes: (c) => (c.b('adjust') && (c.n('seatH') < c.n('hMin') - 1 || c.n('seatH') > c.n('hMax') + 1) ? [{ key: 'adj', level: 'note', text: `высота сиденья вне диапазона регулировки` }] : []),
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const xL = -W / 2;
    const xR = W / 2;
    const yB = -D / 2;
    const yF = D / 2;
    const seat = c.look('seatLook', FABRIC);
    const frame = c.look('frameLook', METAL);
    const sh = Math.min(c.n('seatH'), H);
    const base = c.s('base');
    const st = 60; // толщина сиденья
    if (base === 'four') b.legs4('round', xL, xR, yB, yF, sh - st, frame, 25, 34);
    else if (base === 'sled') {
      for (const x of [xL + 30, xR - 50]) {
        b.bx('sled', x, x + 20, yB + 20, yF - 20, 0, 20, frame);
        b.bx('leg', x, x + 20, yB + 40, yB + 60, 0, sh - st, frame);
        b.bx('leg', x, x + 20, yF - 60, yF - 40, 0, sh - st, frame);
      }
    } else if (base === 'pedestal') {
      b.cyl('foot', 0, 0, Math.min(W, D) * 0.42, Math.min(W, D) * 0.42, 0, 25, frame);
      b.cyl('leg', 0, 0, 30, 30, 25, sh - st, frame);
    } else {
      // крестовина: 5 лучей, колёсики
      const r = Math.min(W, D) / 2 - 10;
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
        const ex = r * Math.cos(a);
        const ey = r * Math.sin(a);
        const nx = -Math.sin(a) * 18;
        const ny = Math.cos(a) * 18;
        b.pl(
          'star',
          [
            { x: nx, y: ny },
            { x: ex + nx, y: ey + ny },
            { x: ex - nx, y: ey - ny },
            { x: -nx, y: -ny },
          ],
          50,
          85,
          frame,
        );
        if (c.b('wheels')) b.cyl('wheel', ex, ey, 25, 25, 0, 50, frame, { noPlan: true });
        else b.cyl('glide', ex, ey, 18, 18, 0, 50, frame, { noPlan: true });
      }
      b.cyl('gaslift', 0, 0, 28, 28, 85, sh - st, frame);
    }
    const seatPoly = base === 'pedestal' && c.s('back') === 'none' ? ellipsePts(0, 0, W / 2 - 10, D / 2 - 10, 28) : roundRectPts(xL + 5, xR - 5, yB + 5, yF - 5, 40);
    b.pl('seat', seatPoly, sh - st, sh, seat);
    if (c.s('back') !== 'none') {
      const top = c.s('back') === 'low' ? Math.min(H, sh + 280) : H;
      b.bx('back', xL + 20, xR - 20, yB + 5, yB + 45, sh, top, seat);
      if (base === 'four') for (const x of [xL + 25, xR - 59]) b.bx('frame', x, x + 34, yB + 25, yB + 50, sh - st, Math.min(top, sh + 60), frame);
    }
    if (c.b('arms'))
      for (const x of [xL, xR - 50]) {
        b.bx('arm', x, x + 50, yB + 80, yF - 60, sh + 200, sh + 230, frame);
        b.bx('arm', x + 15, x + 35, yB + 120, yB + 150, sh, sh + 200, frame);
      }
    if (c.b('footrest')) {
      const z = Math.max(150, sh - 450);
      if (base === 'pedestal')
        b.cyl('footrest', 0, 0, Math.min(W, D) * 0.4, Math.min(W, D) * 0.4, z, z + 20, frame, { holes: [ellipsePts(0, 0, Math.min(W, D) * 0.4 - 18, Math.min(W, D) * 0.4 - 18, 28)], noPlan: true });
      else b.bx('footrest', xL + 25, xR - 25, yF - 60, yF - 40, z, z + 20, frame);
    }
    b.outline.push(base === 'star' || (base === 'pedestal' && c.s('back') === 'none') ? ellipsePts(0, 0, W / 2, D / 2, 20) : rectPts(xL, xR, yB, yF));
    return b.done();
  },
});

// ───────────── Стол с понижением (13.12.2026) ─────────────
// Продолжение кухни: вертикальная опорная панель (на неё ложится кухонная столешница), к ней вплотную — столешница стола ниже,
// дальний край стола — на П-образной металлической раме. Без панели — две рамы (стол у острова). Высота предмета — высота панели.
// Оси: x — длина (панель на −W/2), y — ширина стола, z — от пола.

/** Геометрия стола с понижением: отметки, рамы, место для ног (одна функция для формы и проверок). */
export function stepTableLayout(c: { W: number; D: number; H: number; n: (k: string, d?: number) => number; b: (k: string) => boolean }) {
  const panel = c.b('panel');
  const pT = panel ? Math.max(0, c.n('panelT', 38)) : 0;
  const topT = Math.max(6, c.n('topT', 38));
  // с панелью — свой верх стола (не выше панели), без панели — верх стола = высота предмета
  const zTop = panel ? Math.min(c.n('topH', 750), c.H) : c.H;
  const zBot = zTop - topT;
  const x0 = -c.W / 2;
  const tx0 = x0 + pT;
  const tx1 = c.W / 2;
  const tubeL = Math.max(10, c.n('tubeL', 40));
  const inset = Math.max(0, c.n('frameInset', 40));
  // рамы: дальняя всегда, ближняя — только без панели
  const frames = [tx1 - inset - tubeL, ...(panel ? [] : [tx0 + inset])].map((fx0) => ({ fx0, fx1: fx0 + tubeL }));
  const legFrom = panel ? tx0 : frames[1].fx1;
  const legRoom = frames[0].fx0 - legFrom;
  return { panel, pT, topT, zTop, zBot, tx0, tx1, frames, legRoom, knee: zBot };
}

registerFamily({
  id: 'stepTable',
  name: 'Стол с понижением',
  thumb: 'top',
  defaults: { panel: true, topH: 750, topT: 38, chamfer: 2, panelT: 38, rail: 'top', frameInset: 40, sideInset: 20, tubeL: 40, tubeW: 20, foot: 5, legMin: 980, kneeMin: 712 },
  configs: [
    { id: 'panel', name: 'С опорной панелью', v: {}, size: { width: 1138, depth: 650, height: 850 } },
    { id: 'twoFrames', name: 'На двух рамах', v: { panel: false }, size: { width: 1100, depth: 650, height: 750 } },
  ],
  fields: [
    { key: 'topH', label: 'Высота стола (верх)', kind: 'length', section: 'size', min: 500, max: 1100, when: (c) => c.b('panel'), hint: 'Высота предмета — высота опорной панели (кухонная столешница ложится на неё)' },
    { key: 'panel', label: 'Опорная панель у кухни', kind: 'bool', section: 'construction', hint: 'Без панели стол стоит на двух П-рамах' },
    { key: 'panelT', label: 'Толщина панели', kind: 'length', section: 'construction', min: 10, max: 100, when: (c) => c.b('panel') },
    { key: 'topT', label: 'Толщина столешницы', kind: 'length', section: 'construction', min: 6, max: 120 },
    { key: 'chamfer', label: 'Фаска по кромкам', kind: 'length', section: 'construction', min: 0, max: 10 },
    {
      key: 'rail',
      label: 'Перекладина рамы',
      kind: 'select',
      section: 'construction',
      options: opt(['top', 'Под столешницей'], ['bottom', 'У пола'], ['both', 'Обе (замкнутая рама)']),
    },
    { key: 'frameInset', label: 'Отступ рамы от торца', kind: 'length', section: 'construction', min: 0, max: 300 },
    { key: 'sideInset', label: 'Отступ стоек от боковых краёв', kind: 'length', section: 'construction', min: 0, max: 200 },
    { key: 'tubeL', label: 'Труба рамы: вдоль стола', kind: 'length', section: 'extra', min: 10, max: 100, hint: 'Сечение профильной трубы 40 × 20: 40 — вдоль длины стола, 20 — поперёк' },
    { key: 'tubeW', label: 'Труба рамы: поперёк', kind: 'length', section: 'extra', min: 10, max: 100 },
    { key: 'foot', label: 'Подпятники', kind: 'length', section: 'extra', min: 0, max: 50, hint: 'Входят в высоту рамы: верх стола не меняется' },
    { key: 'legMin', label: 'Место для ног по длине не меньше', kind: 'length', section: 'extra', min: 0, max: 2000 },
    { key: 'kneeMin', label: 'Высота под столом не меньше', kind: 'length', section: 'extra', min: 0, max: 1000 },
    { key: 'topLook', label: 'Столешница', kind: 'look', section: 'materials', groups: [...TOP_GROUPS], fallback: WOOD },
    { key: 'panelLook', label: 'Опорная панель', kind: 'look', section: 'materials', groups: [...TOP_GROUPS], fallback: WOOD, when: (c) => c.b('panel') },
    { key: 'legLook', label: 'Рама', kind: 'look', section: 'materials', groups: ['Металл', 'Дерево', 'Однотонные'], fallback: METAL },
  ],
  notes: (c) => {
    const L = stepTableLayout(c);
    const out: { key: string; level: 'critical' | 'note'; text: string }[] = [];
    const lm = c.n('legMin', 980);
    const km = c.n('kneeMin', 712);
    if (L.legRoom < lm) out.push({ key: 'legroom', level: 'note', text: `место для ног по длине ${Math.round(L.legRoom)} мм — меньше ${Math.round(lm)}` });
    if (L.knee < km) out.push({ key: 'knee', level: 'note', text: `высота под столом ${Math.round(L.knee)} мм — меньше ${Math.round(km)}` });
    return out;
  },
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const L = stepTableLayout(c);
    const top = c.look('topLook', WOOD);
    const frame = c.look('legLook', METAL);
    const foot = { color: '#3a3c40' };
    const y0 = -D / 2;
    const y1 = D / 2;
    if (L.panel) b.bx('panel', -W / 2, L.tx0, y0, y1, 0, H, c.look('panelLook', WOOD));
    // столешница; фаска — ступенька по наружным кромкам (у панели кромка без фаски)
    const ch = Math.min(Math.max(0, c.n('chamfer', 2)), L.topT / 2);
    b.bx('top', L.tx0, L.tx1, y0, y1, L.zBot, L.zTop - ch, top);
    if (ch > 0.5) b.pl('top', rectPts(L.tx0 + (L.panel ? 0 : ch), L.tx1 - ch, y0 + ch, y1 - ch), L.zTop - ch, L.zTop, top);
    // П-рамы: две стойки, перекладина под столешницей и/или у пола, подпятники
    const si = Math.max(0, c.n('sideInset', 20));
    const tw = Math.max(10, c.n('tubeW', 20));
    const ft = Math.max(0, c.n('foot', 5));
    const rail = c.s('rail', 'top');
    const ya = y0 + si;
    const yb = y1 - si;
    for (const { fx0, fx1 } of L.frames) {
      const zLo = ft + (rail !== 'top' ? tw : 0);
      const zHi = L.zBot - (rail !== 'bottom' ? tw : 0);
      for (const [ly0, ly1] of [
        [ya, ya + tw],
        [yb - tw, yb],
      ]) {
        b.bx('leg', fx0, fx1, ly0, ly1, ft, zHi, frame);
        if (ft > 0.5) b.bx('foot', fx0 + 2, fx1 - 2, ly0 + 1, ly1 - 1, 0, ft, foot);
      }
      if (rail !== 'bottom') b.bx('rail', fx0, fx1, ya, yb, zHi, L.zBot, frame);
      if (rail !== 'top') b.bx('rail', fx0, fx1, ya + tw, yb - tw, ft, zLo, frame);
      // на плане рама под столешницей — пунктиром
      b.mark(rectPts(fx0, fx1, ya, yb), true, true);
    }
    b.rectOutline(-W / 2, W / 2, y0, y1);
    return b.done();
  },
});

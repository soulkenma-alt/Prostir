// Прихожая (банкетка, вешалка, ключница), детская (двухъярусная кровать и кровать-чердак, детская кроватка, ящик для игрушек,
// спортивный уголок) и балкон (сушилка для белья). Шкафы, обувницы, комоды, стеллажи — корпусная мебель (конструктор шкафов).
import { ellipsePts, rectPts } from '../furniture/itemSolids';
import { buildBed, BED_DEFAULTS, bedComputed } from './bedroom';
import { FB, opt, registerFamily, type Ctx } from './core';

const WOOD = '#b9a07a'; // как столешница по умолчанию (CT_DEFAULT)
const LIGHT = '#e8dcc8';
const METAL = '#2b2d30';
const FABRIC = '#a3aec0';
const WHITE = '#f3f2ee';

// ───────────── Банкетка ─────────────

registerFamily({
  id: 'bench',
  name: 'Банкетка',
  thumb: 'front',
  defaults: { seat: 'soft', shelf: false, drawers: 0, legs: 'four', seatT: 80, back: false, backH: 350, lid: false, shape: 'rect' },
  configs: [
    { id: 'soft', name: 'Мягкая', v: {}, size: { width: 800, depth: 400, height: 450 } },
    { id: 'shoe', name: 'С полкой для обуви', v: { shelf: true }, size: { width: 900, depth: 350, height: 480 } },
    { id: 'drawers', name: 'С ящиками', v: { drawers: 2, legs: 'plinth' }, size: { width: 1000, depth: 400, height: 480 } },
    { id: 'wood', name: 'Деревянная', v: { seat: 'hard', seatT: 30 }, size: { width: 1000, depth: 350, height: 450 } },
    { id: 'back', name: 'Со спинкой', v: { back: true }, size: { width: 1000, depth: 450, height: 800 } },
    { id: 'chest', name: 'Сундук', v: { legs: 'plinth', lid: true, seatT: 60 }, size: { width: 900, depth: 420, height: 460 } },
    { id: 'bedEnd', name: 'У изножья кровати', v: { legs: 'metal', seatT: 120 }, size: { width: 1400, depth: 420, height: 460 } },
    { id: 'round', name: 'Круглый пуф', v: { shape: 'round', legs: 'plinth', seatT: 120 }, size: { width: 450, depth: 450, height: 420 } },
  ],
  fields: [
    { key: 'seat', label: 'Сиденье', kind: 'select', section: 'construction', options: opt(['soft', 'Мягкое'], ['hard', 'Жёсткое']) },
    { key: 'seatT', label: 'Толщина сиденья', kind: 'length', section: 'construction', min: 20, max: 200 },
    { key: 'legs', label: 'Опора', kind: 'select', section: 'construction', options: opt(['four', 'Ножки'], ['plinth', 'Корпус'], ['metal', 'Металл']) },
    { key: 'back', label: 'Спинка', kind: 'bool', section: 'construction' },
    { key: 'backH', label: 'Высота спинки над сиденьем', kind: 'length', section: 'construction', min: 150, max: 700, when: (c) => c.b('back') },
    { key: 'lid', label: 'Откидное сиденье (сундук)', kind: 'bool', section: 'fill' },
    { key: 'shelf', label: 'Полка для обуви', kind: 'bool', section: 'fill' },
    { key: 'drawers', label: 'Ящиков', kind: 'number', section: 'fill', min: 0, max: 4 },
    { key: 'seatLook', label: 'Сиденье', kind: 'look', section: 'materials', groups: ['Ткань', 'Кожа', 'Дерево', 'Однотонные'], fallback: FABRIC },
    { key: 'frameLook', label: 'Каркас', kind: 'look', section: 'materials', groups: ['Дерево', 'Металл', 'Однотонные'], fallback: WOOD },
  ],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const frame = c.look('frameLook', WOOD);
    const st = c.n('seatT');
    const nd = Math.round(c.n('drawers'));
    if (c.s('shape') === 'round') {
      // круглый пуф: корпус и мягкий верх
      const r = Math.min(W, D) / 2;
      b.cyl('body', 0, 0, r, r, 0, H - st, c.look('seatLook', FABRIC));
      b.cyl('seat', 0, 0, r, r, H - st, H, c.look('seatLook', FABRIC));
      b.outline.push(ellipsePts(0, 0, W / 2, D / 2));
      return b.done();
    }
    // со спинкой: сиденье на высоте H − backH, спинка у задней кромки
    const back = c.b('back');
    const sh = back ? Math.max(300, H - c.n('backH')) : H;
    if (back) b.bx('back', -W / 2, W / 2, -D / 2, -D / 2 + 60, sh, H, c.s('seat') === 'soft' ? c.look('seatLook', FABRIC) : frame);
    if (c.s('legs') === 'plinth' || nd > 0) {
      b.bx('body', -W / 2, W / 2, -D / 2, D / 2, 0, sh - st, frame);
      if (c.b('lid')) b.zone({ key: 'lid', name: 'Крышка сундука', kind: 'lift', polys: [rectPts(-W / 2, W / 2, -D / 2, D / 2)], z0: sh, z1: sh + D, active: false });
      for (let k = 0; k < nd; k++) {
        const w = (W - 40) / nd;
        b.bx(`drawer:${k}`, -W / 2 + 20 + k * w + 2, -W / 2 + 20 + (k + 1) * w - 2, D / 2 - 18, D / 2, 60, H - st - 20, frame);
        b.zone({
          key: `drawer:${k}`,
          name: 'Ящик банкетки',
          kind: 'drawer',
          polys: [rectPts(-W / 2 + 20 + k * w, -W / 2 + 20 + (k + 1) * w, D / 2, D / 2 + D - 60)],
          half: [rectPts(-W / 2 + 20 + k * w, -W / 2 + 20 + (k + 1) * w, D / 2, D / 2 + (D - 60) / 2)],
          z0: 60,
          z1: H - st - 20,
          active: false,
        });
      }
    } else b.legs4(c.s('legs') === 'metal' ? 'metal' : 'square', -W / 2, W / 2, -D / 2, D / 2, sh - st, frame, 20, 40);
    if (c.b('shelf')) b.bx('shelf', -W / 2 + 30, W / 2 - 30, -D / 2 + 20, D / 2 - 20, 80, 100, frame);
    b.bx('seat', -W / 2, W / 2, back ? -D / 2 + 60 : -D / 2, D / 2, sh - st, sh, c.s('seat') === 'soft' ? c.look('seatLook', FABRIC) : frame);
    b.rectOutline(-W / 2, W / 2, -D / 2, D / 2);
    return b.done();
  },
});

// ───────────── Вешалка ─────────────

registerFamily({
  id: 'hanger',
  name: 'Вешалка',
  thumb: 'front',
  defaults: { mount: 'wall', hooks: 5, shelf: true, panel: false },
  configs: [
    { id: 'wall', name: 'Настенная с крючками', v: {}, size: { width: 900, depth: 300, height: 400, elevation: 1550 } },
    { id: 'panel', name: 'Панель с крючками', v: { panel: true }, size: { width: 900, depth: 300, height: 1000, elevation: 1000 } },
    { id: 'floor', name: 'Напольная стойка', v: { mount: 'floor', shelf: false, hooks: 6 }, size: { width: 450, depth: 450, height: 1800, elevation: 0 } },
    { id: 'rack', name: 'Напольная с полками', v: { mount: 'rack', hooks: 0 }, size: { width: 900, depth: 350, height: 1800, elevation: 0 } },
  ],
  fields: [
    { key: 'mount', label: 'Установка', kind: 'select', section: 'construction', options: opt(['wall', 'Настенная'], ['floor', 'Напольная стойка'], ['rack', 'Напольная со штангой и полками']) },
    { key: 'hooks', label: 'Крючков', kind: 'number', section: 'fill', min: 0, max: 12 },
    { key: 'shelf', label: 'Полка сверху', kind: 'bool', section: 'fill', when: (c) => c.s('mount') === 'wall' },
    { key: 'panel', label: 'Панель-основание', kind: 'bool', section: 'construction', when: (c) => c.s('mount') === 'wall' },
    { key: 'bodyLook', label: 'Основание', kind: 'look', section: 'materials', groups: ['Дерево', 'Металл', 'Однотонные'], fallback: WOOD },
    { key: 'hookLook', label: 'Крючки', kind: 'look', section: 'materials', groups: ['Металл'], fallback: METAL },
  ],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const body = c.look('bodyLook', WOOD);
    const hook = c.look('hookLook', METAL);
    const yB = -D / 2;
    const mount = c.s('mount');
    const n = Math.round(c.n('hooks'));
    if (mount === 'floor') {
      b.cyl('pole', 0, 0, 20, 20, 0, H, body);
      b.cyl('foot', 0, 0, W / 2 - 20, D / 2 - 20, 0, 25, body);
      for (let k = 0; k < n; k++) {
        const a = (2 * Math.PI * k) / Math.max(1, n);
        b.bx('hook', Math.cos(a) * 120 - 8, Math.cos(a) * 120 + 8, Math.sin(a) * 120 - 8, Math.sin(a) * 120 + 8, H - 180, H - 150, hook);
      }
      b.outline.push(rectPts(-W / 2, W / 2, -D / 2, D / 2));
      return b.done();
    }
    if (mount === 'rack') {
      for (const x of [-W / 2, W / 2 - 30]) b.bx('post', x, x + 30, yB, D / 2, 0, H, body);
      b.bx('shelf', -W / 2, W / 2, yB, D / 2, 60, 80, body);
      b.bx('shelf', -W / 2, W / 2, yB, D / 2, H - 20, H, body);
      b.tubeX('rod', -W / 2 + 30, W / 2 - 30, 0, H - 120, 12, hook);
      b.rectOutline(-W / 2, W / 2, yB, D / 2);
      return b.done();
    }
    const ph = c.b('panel') ? H : 120;
    b.bx('panel', -W / 2, W / 2, yB, yB + 20, H - ph, H - (c.b('shelf') ? 0 : 0), body);
    for (let k = 0; k < n; k++) {
      const x = -W / 2 + ((k + 0.5) * W) / Math.max(1, n);
      b.bx('hook', x - 8, x + 8, yB + 20, yB + 90, H - ph * 0.5 - 40, H - ph * 0.5, hook);
    }
    if (c.b('shelf')) b.bx('shelf', -W / 2, W / 2, yB, D / 2, H - 20, H, body);
    b.rectOutline(-W / 2, W / 2, yB, D / 2);
    return b.done();
  },
});

// ───────────── Ключница ─────────────

registerFamily({
  id: 'keyBox',
  name: 'Ключница',
  thumb: 'front',
  defaults: { door: true, hooks: 6, shelf: true },
  configs: [
    { id: 'box', name: 'Шкафчик', v: {}, size: { width: 300, depth: 70, height: 350, elevation: 1400 } },
    { id: 'open', name: 'Открытая', v: { door: false, hooks: 4 }, size: { width: 300, depth: 60, height: 150, elevation: 1450 } },
  ],
  fields: [
    { key: 'door', label: 'Дверца', kind: 'bool', section: 'fronts' },
    { key: 'hooks', label: 'Крючков', kind: 'number', section: 'fill', min: 1, max: 16 },
    { key: 'shelf', label: 'Полочка', kind: 'bool', section: 'fill' },
    { key: 'bodyLook', label: 'Корпус', kind: 'look', section: 'materials', groups: ['Дерево', 'Однотонные', 'Металл'], fallback: WOOD },
  ],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const body = c.look('bodyLook', WOOD);
    b.bx('back', -W / 2, W / 2, -D / 2, -D / 2 + 10, 0, H, body);
    const n = Math.round(c.n('hooks'));
    for (let k = 0; k < n; k++) {
      const x = -W / 2 + ((k + 0.5) * W) / n;
      b.bx('hook', x - 4, x + 4, -D / 2 + 10, -D / 2 + 40, H * 0.35, H * 0.35 + 10, { color: METAL });
    }
    if (c.b('shelf')) b.bx('shelf', -W / 2, W / 2, -D / 2, D / 2 - (c.b('door') ? 16 : 0), H * 0.7, H * 0.7 + 12, body);
    if (c.b('door')) {
      for (const x of [-W / 2, W / 2 - 12]) b.bx('side', x, x + 12, -D / 2, D / 2 - 16, 0, H, body);
      b.bx('door', -W / 2, W / 2, D / 2 - 16, D / 2, 0, H, body);
    }
    b.rectOutline(-W / 2, W / 2, -D / 2, D / 2);
    return b.done();
  },
});

// ───────────── Двухъярусная кровать и кровать-чердак ─────────────

const bunkNotes = (c: Ctx) => {
  const out: { key: string; level: 'critical' | 'note'; text: string }[] = [];
  const guard = c.n('guardH');
  if (guard < 160)
    out.push({
      key: 'guard',
      level: 'note',
      text: `ограждение верхнего яруса ${Math.round(guard)} мм над матрасом — ориентир не меньше 160 мм (сверить с документацией производителя; заданный размер не считается безопасным автоматически)`,
    });
  if (c.n('upperZ') - c.n('lowerZ') < 750 && c.b('lower')) out.push({ key: 'gap', level: 'note', text: 'между ярусами меньше 750 мм — сидеть на нижнем ярусе будет тесно' });
  if (c.n('upperZ') > 1600)
    out.push({ key: 'height', level: 'note', text: `верхний ярус на ${Math.round(c.n('upperZ'))} мм — проверьте высоту потолка над ним (ориентир — не меньше 750 мм от матраса до потолка)` });
  return out;
};

registerFamily({
  id: 'bunk',
  name: 'Двухъярусная кровать',
  thumb: 'top',
  defaults: {
    ...BED_DEFAULTS,
    headShape: 'none',
    support: 'box',
    baseH: 300,
    mattressH: 120,
    frameT: 50,
    lower: true,
    under: 'none',
    lowerZ: 300,
    upperZ: 1400,
    ladderSide: 'right',
    ladder: 'vertical',
    guardH: 200,
  },
  configs: [
    { id: 'bunk', name: 'Двухъярусная', v: {}, size: { width: 1000, depth: 2000, height: 1800 } },
    { id: 'loft', name: 'Кровать-чердак', v: { lower: false, under: 'desk', upperZ: 1550, ladder: 'stairs' }, size: { width: 1000, depth: 2000, height: 1950 } },
    { id: 'loftWardrobe', name: 'Чердак со шкафом', v: { lower: false, under: 'wardrobe', upperZ: 1550 }, size: { width: 1000, depth: 2000, height: 1950 } },
  ],
  fields: [
    { key: 'lowerZ', label: 'Нижний ярус: верх рамы', kind: 'length', section: 'size', min: 150, max: 600, when: (c) => c.b('lower') },
    { key: 'upperZ', label: 'Верхний ярус: верх рамы', kind: 'length', section: 'size', min: 1000, max: 1900 },
    { key: 'mattressH', label: 'Высота матраса', kind: 'length', section: 'size', min: 50, max: 250 },
    { key: 'lower', label: 'Нижнее спальное место', kind: 'bool', section: 'construction' },
    {
      key: 'under',
      label: 'Под верхним ярусом',
      kind: 'select',
      section: 'construction',
      options: opt(['none', 'Свободно'], ['desk', 'Стол'], ['wardrobe', 'Шкаф'], ['sofa', 'Диванчик']),
      when: (c) => !c.b('lower'),
    },
    { key: 'ladder', label: 'Лестница', kind: 'select', section: 'construction', options: opt(['vertical', 'Вертикальная'], ['stairs', 'Лестница-комод'], ['slanted', 'Наклонная']) },
    { key: 'ladderSide', label: 'Лестница', kind: 'select', section: 'construction', options: opt(['right', 'Справа'], ['left', 'Слева'], ['end', 'С торца']) },
    { key: 'guardH', label: 'Ограждение над матрасом', kind: 'length', section: 'construction', min: 50, max: 400 },
    { key: 'frameLook', label: 'Каркас', kind: 'look', section: 'materials', groups: ['Дерево', 'Однотонные', 'Металл'], fallback: WOOD },
    { key: 'linenLook', label: 'Покрывала', kind: 'look', section: 'materials', groups: ['Ткань', 'Однотонные'], fallback: '#8fa3c0' },
  ],
  computed: { mattressW: bedComputed.mattressW, mattressL: bedComputed.mattressL },
  notes: bunkNotes,
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const xL = -W / 2;
    const xR = W / 2;
    const yB = -D / 2;
    const yF = D / 2;
    const frame = c.look('frameLook', WOOD);
    const s = 50;
    // стойки
    for (const x of [xL, xR - s]) for (const y of [yB, yF - s]) b.bx('post', x, x + s, y, y + s, 0, H, frame);
    // нижний ярус — та же кровать (без изголовья), поднятая рама верхнего
    if (c.b('lower')) {
      const sub = new FB();
      const cc = Object.create(c) as Ctx;
      // baseH нижнего = lowerZ
      Object.defineProperty(cc, 'n', { value: (k: string, d?: number) => (k === 'baseH' ? c.n('lowerZ') : k === 'legH' ? 0 : c.n(k, d)) });
      Object.defineProperty(cc, 's', { value: (k: string, d?: string) => (k === 'support' ? 'box' : k === 'headShape' ? 'none' : c.s(k, d)) });
      buildBed(sub, cc, xL + s, xR - s, yB + s, yF - s, 0, ':lo');
      b.parts.push(...sub.parts);
    } else {
      const under = c.s('under');
      const uz = c.n('upperZ') - 200;
      if (under === 'desk') {
        b.bx('desk', xL + s, xR - s, yB + s, yB + 650, 720, 750, frame);
        b.bx('deskSide', xL + s, xL + s + 20, yB + s, yB + 650, 0, 720, frame);
      } else if (under === 'wardrobe') b.bx('wardrobe', xL + s, xR - s, yF - 650, yF - s, 0, Math.min(uz, 1300), { color: WHITE });
      else if (under === 'sofa') {
        b.bx('sofa', xL + s, xR - s, yB + s, yF - s, 0, 420, { color: FABRIC });
        b.bx('sofaBack', xL + s, xL + s + 150, yB + s, yF - s, 420, 750, { color: FABRIC });
      }
    }
    // верхний ярус: рама, матрас, ограждение
    const uz = c.n('upperZ');
    const mH = c.n('mattressH');
    b.bx('upperFrame', xL + s, xR - s, yB + s, yF - s, uz - 120, uz - 100, frame);
    for (const [x0, x1] of [
      [xL + s, xL + s + 30],
      [xR - s - 30, xR - s],
    ])
      b.bx('rail', x0, x1, yB + s, yF - s, uz - 160, uz, frame);
    b.bx('upperMat', xL + s + 30, xR - s - 30, yB + s, yF - s, uz - 100, uz - 100 + mH, { color: '#eef0f2' });
    b.bx('upperBlanket', xL + s + 20, xR - s - 20, yB + D * 0.35, yF - s, uz - 100 + mH - 20, uz - 100 + mH + 15, c.look('linenLook', '#8fa3c0'));
    const gTop = uz - 100 + mH + c.n('guardH');
    const side = c.s('ladderSide');
    const ladderW = 450;
    // ограждение вдоль внешней стороны (там, где лестница, — проём)
    const gy0 = yB + s;
    const gy1 = yF - s;
    const opening = side === 'end' ? null : [yF - s - ladderW - 50, yF - s - 50];
    const gx = side === 'left' ? xL : xR - 30;
    if (opening) {
      b.bx('guard', gx, gx + 30, gy0, opening[0], uz, gTop, frame);
      b.bx('guard', gx, gx + 30, opening[1], gy1, uz, gTop, frame);
    } else b.bx('guard', gx, gx + 30, gy0, gy1, uz, gTop, frame);
    b.bx('guard', side === 'left' ? xR - 30 : xL, side === 'left' ? xR : xL + 30, gy0, gy1, uz, gTop, frame);
    b.bx('guard', xL, xR, yB, yB + 30, uz, gTop, frame);
    if (side !== 'end') b.bx('guard', xL, xR, yF - 30, yF, uz, gTop, frame);
    // лестница
    const kind = c.s('ladder');
    const out = kind === 'vertical' ? 60 : kind === 'slanted' ? 400 : 450;
    const lx0 = side === 'left' ? xL - out : xR;
    const lx1 = side === 'left' ? xL : xR + out;
    const ly0 = opening ? opening[0] : xL;
    const ly1 = opening ? opening[1] : xR;
    if (side === 'end') {
      // с торца (у изножья)
      b.bx('ladder', -ladderW / 2, ladderW / 2, yF, yF + out, 0, uz, frame, kind === 'stairs' ? undefined : 0.9);
      b.outline.push(rectPts(-ladderW / 2, ladderW / 2, yF, yF + out));
    } else if (kind === 'stairs') {
      const steps = 4;
      for (let k = 0; k < steps; k++) {
        const t = (k + 1) / steps;
        const xa = side === 'left' ? lx0 + out * (k / steps) : lx0;
        const xb = side === 'left' ? lx1 : lx1 - out * (k / steps);
        b.bx(`step:${k}`, xa, xb, ly0, ly1, (uz * k) / steps, uz * t - 10, frame);
      }
      b.outline.push(rectPts(lx0, lx1, ly0, ly1));
    } else {
      for (const y of [ly0, ly1 - 30]) b.bx('ladder', lx0, lx1, y, y + 30, 0, uz + 200, frame);
      for (let k = 1; k < 6; k++) b.bx('rung', lx0, lx1, ly0 + 30, ly1 - 30, (uz * k) / 6, (uz * k) / 6 + 25, frame);
      b.outline.push(rectPts(lx0, lx1, ly0, ly1));
    }
    b.outline.unshift(rectPts(xL, xR, yB, yF));
    return b.done();
  },
});

// ───────────── Детская кроватка (для новорождённых) ─────────────

registerFamily({
  id: 'cot',
  name: 'Детская кроватка',
  thumb: 'top',
  defaults: { level: 'high', drawer: true, sideDown: false, slats: 60 },
  configs: [
    { id: 'classic', name: 'Классическая', v: {}, size: { width: 660, depth: 1260, height: 950 } },
    { id: 'transformer', name: 'Трансформер с комодом', v: { chest: true }, size: { width: 760, depth: 1900, height: 950 } },
  ],
  fields: [
    { key: 'level', label: 'Уровень дна', kind: 'select', section: 'mechanism', options: opt(['high', 'Верхний (до 6 мес.)'], ['low', 'Нижний']) },
    { key: 'sideDown', label: 'Опускаемая боковина', kind: 'bool', section: 'construction' },
    { key: 'drawer', label: 'Ящик снизу', kind: 'bool', section: 'fill' },
    {
      key: 'slats',
      label: 'Шаг прутьев',
      kind: 'length',
      section: 'construction',
      min: 40,
      max: 100,
      hint: 'Просвет между прутьями ограничивается стандартами безопасности — сверить с документацией производителя',
    },
    { key: 'frameLook', label: 'Каркас', kind: 'look', section: 'materials', groups: ['Дерево', 'Однотонные'], fallback: WHITE },
  ],
  notes: (c) =>
    c.n('slats') - 25 > 65
      ? [{ key: 'slats', level: 'note', text: `просвет между прутьями около ${Math.round(c.n('slats') - 25)} мм — ориентир 45–65 мм (сверить с документацией производителя)` }]
      : [],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const frame = c.look('frameLook', WHITE);
    const chest = c.b('chest');
    const bedD = chest ? D - 500 : D;
    const yB = -D / 2;
    const y1 = yB + bedD;
    const s = 45;
    for (const x of [-W / 2, W / 2 - s]) for (const y of [yB, y1 - s]) b.bx('post', x, x + s, y, y + s, 0, H, frame);
    const bottom = c.s('level') === 'high' ? 500 : 250;
    b.bx('bottom', -W / 2 + s, W / 2 - s, yB + s, y1 - s, bottom - 20, bottom, frame);
    b.bx('mattress', -W / 2 + s, W / 2 - s, yB + s, y1 - s, bottom, bottom + 100, { color: '#eef0f2' });
    const step = c.n('slats');
    const topZ = c.b('sideDown') ? H - 200 : H;
    for (const [y0, y1b] of [
      [yB, yB + 25],
      [y1 - 25, y1],
    ])
      b.bx('end', -W / 2, W / 2, y0, y1b, bottom - 20, H, frame);
    for (const x of [-W / 2 + 10, W / 2 - 35]) {
      b.bx('rail', x, x + 25, yB + s, y1 - s, topZ - 30, topZ, frame);
      b.bx('rail', x, x + 25, yB + s, y1 - s, bottom - 20, bottom + 10, frame);
      for (let y = yB + s + step; y < y1 - s - 10; y += step) b.bx('slat', x + 5, x + 20, y, y + 25, bottom + 10, topZ - 30, frame);
    }
    if (c.b('drawer')) b.bx('drawer', -W / 2 + s, W / 2 - s, yB + s, y1 - s, 40, bottom - 40, frame);
    if (chest) {
      b.bx('chest', -W / 2, W / 2, y1, D / 2, 0, 900, frame);
      b.bx('changing', -W / 2, W / 2, y1, D / 2, Math.min(900, H - 100), Math.min(1000, H), frame);
    }
    b.rectOutline(-W / 2, W / 2, yB, D / 2);
    if (c.b('drawer')) b.zone({ key: 'drawer', name: 'Ящик кроватки', kind: 'drawer', polys: [rectPts(W / 2, W / 2 + W * 0.8, yB + s, y1 - s)], z0: 40, z1: bottom - 40, active: false });
    return b.done();
  },
});

// ───────────── Ящик для игрушек ─────────────

registerFamily({
  id: 'toyBox',
  name: 'Ящик для игрушек',
  thumb: 'front',
  defaults: { lid: 'hinged', wheels: false, soft: false },
  configs: [
    { id: 'lid', name: 'С крышкой', v: {}, size: { width: 700, depth: 400, height: 450 } },
    { id: 'open', name: 'Открытый на колёсах', v: { lid: 'none', wheels: true }, size: { width: 600, depth: 400, height: 350 } },
    { id: 'bench', name: 'Ящик-скамья', v: { soft: true }, size: { width: 900, depth: 400, height: 450 } },
  ],
  fields: [
    { key: 'lid', label: 'Крышка', kind: 'select', section: 'fronts', options: opt(['hinged', 'Откидная (с доводчиком)'], ['none', 'Без крышки']) },
    { key: 'wheels', label: 'Колёсики', kind: 'bool', section: 'construction' },
    { key: 'soft', label: 'Мягкое сиденье на крышке', kind: 'bool', section: 'construction', when: (c) => c.s('lid') !== 'none' },
    { key: 'bodyLook', label: 'Корпус', kind: 'look', section: 'materials', groups: ['Дерево', 'Однотонные', 'Пластик', 'Ткань'], fallback: '#e2b84f' },
  ],
  states: [{ key: 'lid', label: 'Крышка', options: opt(['closed', 'Закрыта'], ['open', 'Открыта']), when: (c) => c.s('lid') !== 'none' }],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const body = c.look('bodyLook', '#e2b84f');
    const z0 = c.b('wheels') ? 50 : 0;
    if (z0) for (const x of [-W / 2 + 40, W / 2 - 40]) for (const y of [-D / 2 + 40, D / 2 - 40]) b.cyl('wheel', x, y, 22, 22, 0, z0, { color: METAL }, { noPlan: true });
    const cap = c.b('soft') && c.s('lid') !== 'none' && c.st('lid') !== 'open' ? 60 : 0;
    const top = c.s('lid') !== 'none' ? H - 25 - cap : H;
    b.pl('box', rectPts(-W / 2, W / 2, -D / 2, D / 2), z0, top, body, { holes: [rectPts(-W / 2 + 15, W / 2 - 15, -D / 2 + 15, D / 2 - 15)] });
    b.bx('bottom', -W / 2 + 15, W / 2 - 15, -D / 2 + 15, D / 2 - 15, z0, z0 + 15, body);
    if (c.s('lid') !== 'none') {
      if (c.st('lid') === 'open') b.bx('lid', -W / 2, W / 2, -D / 2 - 25, -D / 2, top, top + D, body);
      else {
        b.bx('lid', -W / 2, W / 2, -D / 2, D / 2, top, H - cap, body);
        if (c.b('soft')) b.bx('cushion', -W / 2 + 10, W / 2 - 10, -D / 2 + 10, D / 2 - 10, H - cap, H, { color: FABRIC });
      }
    }
    b.rectOutline(-W / 2, W / 2, -D / 2, D / 2);
    return b.done();
  },
});

// ───────────── Спортивный уголок ─────────────

registerFamily({
  id: 'sport',
  name: 'Спортивный уголок',
  thumb: 'front',
  defaults: { mount: 'wall', rings: true, rope: true, ladderRope: false, bar: true, slide: false, mat: true },
  configs: [
    { id: 'wall', name: 'Шведская стенка', v: { rings: false, rope: false, bar: false, mat: false }, size: { width: 800, depth: 150, height: 2400 } },
    { id: 'complex', name: 'С кольцами и канатом', v: {}, size: { width: 800, depth: 1300, height: 2400 } },
    { id: 'spacer', name: 'Распорный (пол–потолок)', v: { mount: 'spacer' }, size: { width: 800, depth: 1300, height: 2600 } },
  ],
  fields: [
    {
      key: 'mount',
      label: 'Крепление',
      kind: 'select',
      section: 'construction',
      options: opt(['wall', 'К стене'], ['spacer', 'Распор пол–потолок']),
      hint: 'Крепление к стене — только к несущей или усиленной стене; распорный — по высоте помещения',
    },
    { key: 'bar', label: 'Турник', kind: 'bool', section: 'fill' },
    { key: 'rings', label: 'Кольца', kind: 'bool', section: 'fill' },
    { key: 'rope', label: 'Канат', kind: 'bool', section: 'fill' },
    { key: 'ladderRope', label: 'Верёвочная лестница', kind: 'bool', section: 'fill' },
    { key: 'slide', label: 'Горка', kind: 'bool', section: 'fill' },
    { key: 'mat', label: 'Мат', kind: 'bool', section: 'fill' },
    { key: 'bodyLook', label: 'Каркас', kind: 'look', section: 'materials', groups: ['Дерево', 'Металл', 'Однотонные'], fallback: LIGHT },
  ],
  notes: () => [{ key: 'mount', level: 'note', text: 'спортивный уголок: крепление и безопасная зона вокруг снарядов — по инструкции производителя' }],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const body = c.look('bodyLook', LIGHT);
    const yB = -D / 2;
    const s = 40;
    for (const x of [-W / 2, W / 2 - s]) b.bx('post', x, x + s, yB, yB + 80, 0, H, body);
    for (let z = 150; z < H - 100; z += 250) b.tubeX('rung', -W / 2 + s, W / 2 - s, yB + 40, z, 16, body);
    const reach = Math.min(D - 100, 1200);
    if (c.b('bar') || c.b('rings') || c.b('rope') || c.b('ladderRope')) {
      // вынос сверху
      for (const x of [-W / 2, W / 2 - s]) b.bx('beam', x, x + s, yB, yB + reach, H - 300, H - 260, body);
      if (c.b('bar')) b.tubeX('bar', -W / 2, W / 2, yB + reach * 0.5, H - 280, 16, { color: METAL });
      if (c.b('rings'))
        for (const x of [-W / 4, W / 4]) {
          b.bx('strap', x - 10, x + 10, yB + reach - 30, yB + reach - 20, 1200, H - 280, { color: METAL });
          b.cyl(
            'ring',
            x,
            yB + reach - 25,
            90,
            90,
            1170,
            1200,
            { color: '#d6b25e' },
            { holes: [((cx, cy) => Array.from({ length: 20 }, (_, k) => ({ x: cx + 70 * Math.cos((2 * Math.PI * k) / 20), y: cy + 70 * Math.sin((2 * Math.PI * k) / 20) })))(x, yB + reach - 25)] },
          );
        }
      if (c.b('rope')) b.cyl('rope', 0, yB + reach - 25, 15, 15, 300, H - 280, { color: '#c9a86b' });
      if (c.b('ladderRope')) for (const x of [-120, 120]) b.bx('ropeLadder', x - 5, x + 5, yB + reach - 60, yB + reach - 50, 300, H - 280, { color: '#c9a86b' });
    }
    if (c.b('slide')) b.bx('slide', -250, 250, yB + 80, yB + Math.min(D, 1500), 0, 60, { color: '#e2b84f' });
    if (c.b('mat')) b.bx('mat', -W / 2, W / 2, yB + 100, yB + Math.min(D, 1100), 0, 50, { color: '#4b5f86' });
    b.rectOutline(-W / 2, W / 2, yB, yB + 80);
    // безопасная зона перед уголком (снаряды раскачиваются)
    b.zone({ key: 'swing', name: 'Зона занятий перед уголком', kind: 'flap', polys: [rectPts(-W / 2 - 200, W / 2 + 200, yB + 80, yB + Math.max(D, 1500))], z0: 0, z1: H, active: false });
    return b.done();
  },
});

// ───────────── Сушилка для белья (балкон) ─────────────

registerFamily({
  id: 'dryerRack',
  name: 'Сушилка для белья',
  thumb: 'front',
  defaults: { mount: 'floor', bars: 10 },
  configs: [
    { id: 'floor', name: 'Напольная раскладная', v: {}, size: { width: 1800, depth: 600, height: 950 } },
    { id: 'wall', name: 'Настенная выдвижная', v: { mount: 'wall', bars: 5 }, size: { width: 800, depth: 500, height: 120, elevation: 1600 } },
    { id: 'ceiling', name: 'Потолочная (лиана)', v: { mount: 'ceiling', bars: 5 }, size: { width: 1500, depth: 500, height: 150, elevation: 2300 } },
  ],
  fields: [
    { key: 'mount', label: 'Установка', kind: 'select', section: 'construction', options: opt(['floor', 'Напольная'], ['wall', 'Настенная'], ['ceiling', 'Потолочная']) },
    { key: 'bars', label: 'Перекладин', kind: 'number', section: 'construction', min: 2, max: 24 },
    { key: 'bodyLook', label: 'Каркас', kind: 'look', section: 'materials', groups: ['Металл', 'Пластик', 'Однотонные'], fallback: '#e9eaeb' },
  ],
  states: [{ key: 'unfold', label: 'Положение', options: opt(['folded', 'Сложена'], ['unfolded', 'Разложена']) }],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const body = c.look('bodyLook', '#e9eaeb');
    const open = c.st('unfold') === 'unfolded';
    const mount = c.s('mount');
    const n = Math.max(2, Math.round(c.n('bars')));
    if (mount === 'floor') {
      const mainW = W / 2;
      if (open) {
        // центральная часть и откидные крылья по бокам
        for (const x of [-mainW / 2, mainW / 2 - 25]) b.bx('frame', x, x + 25, -D / 2, D / 2, 0, H, body);
        for (let k = 0; k < n; k++) b.tubeX('bar', -W / 2, W / 2, -D / 2 + ((k + 0.5) * D) / n, H - 10, 5, body);
        b.rectOutline(-W / 2, W / 2, -D / 2, D / 2);
      } else {
        // сложена: две рамы-ноги и прутья центральной части
        for (const x of [-mainW / 2, mainW / 2 - 25]) b.bx('frame', x, x + 25, -40, 40, 0, H, body);
        b.bx('frame', -mainW / 2, mainW / 2, -40, 40, H - 25, H, body);
        for (let k = 1; k < n; k++) b.bx('bar', -mainW / 2 + (mainW * k) / n - 4, -mainW / 2 + (mainW * k) / n + 4, -30, 30, H * 0.35, H - 25, body);
        b.rectOutline(-mainW / 2, mainW / 2, -40, 40);
        const z = [rectPts(-W / 2, -mainW / 2, -D / 2, D / 2), rectPts(-mainW / 2, mainW / 2, -D / 2, -40), rectPts(-mainW / 2, mainW / 2, 40, D / 2), rectPts(mainW / 2, W / 2, -D / 2, D / 2)];
        b.zone({ key: 'unfold', name: 'Разложенная сушилка', kind: 'unfold', polys: z, z0: 0, z1: H, active: false });
        b.mark(rectPts(-W / 2, W / 2, -D / 2, D / 2), true, true);
      }
      return b.done();
    }
    if (mount === 'wall') {
      b.bx('bracket', -W / 2, W / 2, -D / 2, -D / 2 + 60, 0, H, body);
      if (open) {
        for (let k = 0; k < n; k++) b.tubeX('bar', -W / 2, W / 2, -D / 2 + 60 + ((k + 0.5) * (D - 60)) / n, H / 2, 6, body);
        for (const x of [-W / 2, W / 2 - 20]) b.bx('arm', x, x + 20, -D / 2, D / 2, 0, 30, body);
        b.rectOutline(-W / 2, W / 2, -D / 2, D / 2);
      } else {
        b.rectOutline(-W / 2, W / 2, -D / 2, -D / 2 + 60);
        b.zone({ key: 'unfold', name: 'Выдвинутая сушилка', kind: 'unfold', polys: [rectPts(-W / 2, W / 2, -D / 2 + 60, D / 2)], z0: 0, z1: H, active: false });
      }
      return b.done();
    }
    // потолочная: кронштейны у потолка, перекладины опускаются
    const drop = open ? 900 : 0;
    for (const x of [-W / 2, W / 2 - 40]) b.bx('bracket', x, x + 40, -D / 2, D / 2, H - 40, H, body);
    for (let k = 0; k < n; k++) b.tubeX('bar', -W / 2 + 40, W / 2 - 40, -D / 2 + ((k + 0.5) * D) / n, H - 60 - drop * (0.6 + (0.4 * k) / n), 8, body);
    b.rectOutline(-W / 2, W / 2, -D / 2, D / 2);
    return b.done();
  },
});

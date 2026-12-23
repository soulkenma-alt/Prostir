// Зеркало (одна модель: форма, установка и подсветка — независимые параметры) и ванная: ванна, душевой поддон / кабина /
// walk-in, унитаз и биде, раковина, полотенцесушитель, стеклянная перегородка, полки и ниши, душевая система.
import type { Point } from '../../model/types';
import { leafAt, leavesOf, type BoxDoorKind } from '../eng/boxDoor';
import { ellipsePts, rectPts, roundRectPts } from '../furniture/itemSolids';
import { FB, opt, registerFamily, type Ctx, type Look } from './core';

const CERAMIC = '#fbfbfa';
const CHROME = '#cdd1d6';
const GLASS = '#cfe3e8';
const MIRROR = '#c9d4da';
const WOOD = '#b9a07a'; // как столешница по умолчанию (CT_DEFAULT)
const LED = '#fff3c4';

/** Фигура в плоскости x–z (лицо предмета), толщина — по y: ступеньками по высоте (призмы вертикальные). */
export function faceShape(b: FB, key: string, shape: string, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, l: Look, opacity?: number) {
  const w = x1 - x0;
  const h = z1 - z0;
  const cx = (x0 + x1) / 2;
  if (shape === 'rect' || w < 2 || h < 2) {
    b.bx(key, x0, x1, y0, y1, z0, z1, l, opacity);
    return;
  }
  const n = 14;
  const slices: [number, number, number][] = []; // z0, z1, половина ширины
  if (shape === 'round' || shape === 'oval') {
    const cz = (z0 + z1) / 2;
    const rz = h / 2;
    for (let k = 0; k < n; k++) {
      const za = z0 + (h * k) / n;
      const zb = z0 + (h * (k + 1)) / n;
      const zm = (za + zb) / 2 - cz;
      slices.push([za, zb, (w / 2) * Math.sqrt(Math.max(0, 1 - (zm / rz) ** 2))]);
    }
  } else {
    // арка: прямоугольник снизу, полукруг (по ширине) сверху
    const r = Math.min(w / 2, h);
    const zs = z1 - r;
    if (zs > z0 + 1) slices.push([z0, zs, w / 2]);
    for (let k = 0; k < n / 2; k++) {
      const za = zs + (r * k) / (n / 2);
      const zb = zs + (r * (k + 1)) / (n / 2);
      const zm = (za + zb) / 2 - zs;
      slices.push([za, zb, (w / 2) * Math.sqrt(Math.max(0, 1 - (zm / r) ** 2))]);
    }
  }
  // на плане — один (самый широкий) срез, остальные совпадают с ним по контуру
  const widest = slices.reduce((m, s, i) => (s[2] > slices[m][2] ? i : m), 0);
  slices.forEach(([za, zb, hw], i) => {
    if (hw > 1)
      b.parts.push({
        key,
        poly: rectPts(cx - hw, cx + hw, y0, y1),
        z0: za,
        z1: zb,
        color: l.color,
        ...(l.material ? { material: l.material } : {}),
        ...(opacity !== undefined ? { opacity } : {}),
        noEdges: true,
        ...(i !== widest ? { noPlan: true } : {}),
      });
  });
}

// ───────────── Зеркало ─────────────

registerFamily({
  id: 'mirror',
  name: 'Зеркало',
  thumb: 'front',
  defaults: { shape: 'rect', mount: 'wall', frame: 'thin', frameW: 25, led: false, ledPos: 'back' },
  configs: [
    { id: 'wall', name: 'Настенное', v: {}, size: { width: 600, depth: 30, height: 900, elevation: 1000 } },
    { id: 'round', name: 'Круглое', v: { shape: 'round' }, size: { width: 700, depth: 30, height: 700, elevation: 1100 } },
    { id: 'oval', name: 'Овальное', v: { shape: 'oval' }, size: { width: 550, depth: 30, height: 800, elevation: 1050 } },
    { id: 'arched', name: 'Арочное', v: { shape: 'arched', frame: 'wide', frameW: 40 }, size: { width: 700, depth: 35, height: 1100, elevation: 900 } },
    { id: 'floor', name: 'Напольное', v: { mount: 'floor', frame: 'wide', frameW: 45 }, size: { width: 600, depth: 400, height: 1700, elevation: 0 } },
    { id: 'lit', name: 'С подсветкой', v: { led: true, frame: 'none' }, size: { width: 800, depth: 40, height: 700, elevation: 1050 } },
    { id: 'overSink', name: 'Над раковиной', v: { led: true, ledPos: 'top', frame: 'none' }, size: { width: 600, depth: 40, height: 700, elevation: 1150 } },
  ],
  fields: [
    { key: 'shape', label: 'Форма', kind: 'select', section: 'construction', options: opt(['rect', 'Прямоугольное'], ['round', 'Круглое'], ['oval', 'Овальное'], ['arched', 'Арка']) },
    { key: 'orient', label: 'Ориентация', kind: 'select', section: 'size', options: opt(['v', 'Вертикальная'], ['h', 'Горизонтальная']), when: (c) => c.s('shape') !== 'round' },
    { key: 'mount', label: 'Установка', kind: 'select', section: 'construction', options: opt(['wall', 'На стене'], ['floor', 'Напольное (на опоре)']) },
    { key: 'frame', label: 'Рама', kind: 'select', section: 'construction', options: opt(['none', 'Без рамы'], ['thin', 'Тонкая'], ['wide', 'Широкая']) },
    { key: 'frameW', label: 'Ширина рамы', kind: 'length', section: 'construction', min: 5, max: 200, when: (c) => c.s('frame') !== 'none' },
    { key: 'led', label: 'LED-подсветка', kind: 'bool', section: 'extra' },
    { key: 'ledPos', label: 'Подсветка', kind: 'select', section: 'extra', options: opt(['back', 'Контурная сзади'], ['front', 'По периметру спереди'], ['top', 'Сверху']), when: (c) => c.b('led') },
    { key: 'frameLook', label: 'Рама', kind: 'look', section: 'materials', groups: ['Металл', 'Дерево', 'Однотонные'], fallback: '#2b2d30', when: (c) => c.s('frame') !== 'none' },
    { key: 'glassLook', label: 'Зеркало', kind: 'look', section: 'materials', groups: ['Зеркало'], fallback: MIRROR },
  ],
  computed: { orient: (c: Ctx) => (c.W > c.H ? 'h' : 'v') },
  sizeFor: (c, key, value) => {
    if (key === 'orient' && value !== (c.W > c.H ? 'h' : 'v')) return { width: c.H, height: c.W };
    if (key === 'shape' && value === 'round') return { height: c.W };
    return null;
  },
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const xL = -W / 2;
    const xR = W / 2;
    const yB = -D / 2;
    const yF = D / 2;
    const shape = c.s('shape');
    const floor = c.s('mount') === 'floor';
    const thick = Math.min(floor ? 40 : D, 45);
    const y0 = floor ? -thick / 2 : yB; // напольное — на опоре в середине глубины
    const y1 = y0 + thick;
    const fw = c.s('frame') === 'none' ? 0 : c.n('frameW');
    const z0 = floor ? 30 : 0;
    const frameL = c.look('frameLook', '#2b2d30');
    if (fw > 0) faceShape(b, 'frame', shape, xL, xR, z0, H, y0, y1 - 4, frameL);
    faceShape(b, 'glass', shape, xL + fw, xR - fw, z0 + fw, H - fw, fw > 0 ? y1 - 6 : y0, y1, c.look('glassLook', MIRROR));
    if (c.b('led')) {
      const pos = c.s('ledPos');
      if (pos === 'top') b.bx('led', xL + W * 0.2, xR - W * 0.2, y1, y1 + 40, H - 30, H, { color: LED });
      else if (pos === 'front') faceShape(b, 'led', shape, xL + fw + 25, xR - fw - 25, z0 + fw + 25, H - fw - 25, y1, y1 + 1.5, { color: LED }, 0.8);
      else faceShape(b, 'led', shape, xL - 25, xR + 25, z0 - 25, H + 25, y0 - 2, y0, { color: LED }, 0.55);
    }
    if (floor) {
      // опора: задняя стойка-подпорка за зеркалом (спереди её не видно) и ножки вперёд-назад
      b.bx('stand', -20, 20, yB + 20, y0, 0, H * 0.55, frameL);
      b.bx('stand', xL + 30, xL + 60, yB + 20, yF - 20, 0, 30, frameL);
      b.bx('stand', xR - 60, xR - 30, yB + 20, yF - 20, 0, 30, frameL);
      b.rectOutline(xL, xR, yB, yF);
    } else b.rectOutline(xL, xR, yB, yF);
    return b.done();
  },
});

// ───────────── Ванна ─────────────

/** Угловая ванна: две стороны вдоль стен (спинка и левая), лицевая — дуга от правого заднего угла до левого переднего. */
function cornerBathPts(x0: number, x1: number, y0: number, y1: number, cut: number, n = 16): Point[] {
  // прямые участки по стенам длиной cut, дальше дуга (выпуклая)
  const out: Point[] = [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
  ];
  const rx = x1 - x0 - cut;
  const ry = y1 - y0 - cut;
  for (let k = 0; k <= n; k++) {
    const a = (Math.PI / 2) * (k / n);
    out.push({ x: x0 + cut + rx * Math.cos(a), y: y0 + cut + ry * Math.sin(a) });
  }
  out.push({ x: x0, y: y1 });
  // убрать дубли (cut = 0)
  return out.filter((p, i) => i === 0 || Math.hypot(p.x - out[i - 1].x, p.y - out[i - 1].y) > 0.5);
}

const hasScreen = (c: Ctx) => c.b('screen') && c.s('shape') !== 'oval';
const hasHatch = (c: Ctx) => hasScreen(c) && c.s('shape') === 'rect' && c.s('hatch') !== 'none' && c.H >= 300;

/** Ванна с люком в экране: борт, чаша и облицовка — отдельно, за дверцей видны сифон и трубы. */
function hatchScreen(b: FB, c: Ctx, outer: Point[], inner: Point[], legH: number, body: Look, screen: Look) {
  const { W, D, H } = c;
  const [xL, xR, yB, yF, rim] = [-W / 2, W / 2, -D / 2, D / 2, c.n('rim')];
  const T = 15;
  const top = H - 40;
  const floor = Math.max(legH + 10, H - 420);
  const shell = roundRectPts(xL + rim - 12, xR - rim + 12, yB + rim - 12, yF - rim + 12, Math.min(210, D / 3));
  b.pl('body', outer, top, H - 2, body, { holes: [inner] });
  b.pl('body', shell, floor, top, body, { holes: [inner] });
  b.pl('bottom', shell, floor - 12, floor, body);
  // торцы и спинка закрыты, как и были; спереди — облицовка до пола
  b.bx('body', xL, xR, yB, yB + T, legH, top, body);
  b.bx('body', xL, xL + T, yB + T, yF - T, legH, top, body);
  b.bx('body', xR - T, xR, yB + T, yF - T, legH, top, body);
  const w = Math.min(c.n('hatchW'), W - 100);
  const h = Math.min(c.n('hatchH'), top - 60);
  const at = c.s('hatchAt');
  const x0 = at === 'left' ? xL + 80 : at === 'right' ? xR - 80 - w : -w / 2;
  const hx = Math.max(xL + 40, Math.min(xR - 40 - w, x0));
  const z0 = Math.max(20, Math.min(60, (top - h) / 2));
  // у обычной дверцы видна рамка, скрытая — вровень с облицовкой
  const kind = c.s('hatchDoor') as BoxDoorKind;
  const yS = kind === 'hidden' ? yF : yF - 3;
  b.bx('screen', xL, hx, yF - T, yS, 0, top, screen);
  b.bx('screen', hx + w, xR, yF - T, yS, 0, top, screen);
  b.bx('screen', hx, hx + w, yF - T, yS, 0, z0, screen);
  b.bx('screen', hx, hx + w, yF - T, yS, z0 + h, top, screen);
  // сифон под сливом и труба в стену
  const dx = xL + rim + 120;
  b.cyl('trap', dx, 0, 30, 30, Math.max(30, floor - 90), floor - 12, { color: '#d8dbde' }, { noPlan: true });
  const zs = Math.max(40, floor - 75);
  b.bx('trap', dx - 20, dx + 20, yB + T, 0, zs, zs + 40, { color: '#d8dbde' });
  const look = kind === 'hidden' ? screen : { color: '#f4f5f6' };
  const deg = c.st('hatch') === 'open' ? 95 : 0;
  for (const l of leavesOf({ leaves: c.s('hatch') === 'two' ? 2 : 1, kind, hinge: c.s('hatchHinge') as 'left' | 'right' }, hx + 3, hx + w - 3)) {
    const p = leafAt(l, yF, deg);
    const lw = l.x1 - l.x0;
    b.pl('hatch', [p(0, 0), p(lw, 0), p(lw, 14), p(0, 14)], z0 + 3, z0 + h - 3, look, { noPlan: true });
    if (kind === 'handle') b.pl('handle', [p(lw - 34, -14), p(lw - 24, -14), p(lw - 24, 0), p(lw - 34, 0)], z0 + h / 2 - 50, z0 + h / 2 + 50, { color: '#5b6067' }, { noPlan: true });
  }
}

registerFamily({
  id: 'bath',
  name: 'Ванна',
  thumb: 'top',
  defaults: { shape: 'rect', screen: true, rim: 60, cornerSide: 'left', legs: false, hatch: 'none', hatchDoor: 'push', hatchHinge: 'left', hatchAt: 'left', hatchW: 400, hatchH: 400 },
  configs: [
    { id: 'straight', name: 'Прямая', v: {}, size: { width: 1700, depth: 750, height: 600 } },
    { id: 'hatch', name: 'С люком в экране', v: { hatch: 'one' }, size: { width: 1700, depth: 750, height: 600 } },
    { id: 'corner', name: 'Угловая', v: { shape: 'corner' }, size: { width: 1500, depth: 1500, height: 600 } },
    { id: 'freestanding', name: 'Отдельностоящая', v: { shape: 'oval', screen: false, legs: true }, size: { width: 1700, depth: 800, height: 620 } },
  ],
  fields: [
    { key: 'shape', label: 'Форма', kind: 'select', section: 'construction', options: opt(['rect', 'Прямоугольная'], ['corner', 'Угловая'], ['oval', 'Овальная']) },
    { key: 'cornerSide', label: 'Угол', kind: 'select', section: 'construction', options: opt(['left', 'Слева'], ['right', 'Справа']), when: (c) => c.s('shape') === 'corner' },
    { key: 'screen', label: 'Экран (облицовка спереди)', kind: 'bool', section: 'construction', when: (c) => c.s('shape') !== 'oval' },
    { key: 'hatch', label: 'Люк к трубам в экране', kind: 'select', section: 'construction', options: opt(['none', 'Нет'], ['one', 'Одна дверца'], ['two', 'Две дверцы']), when: hasScreen },
    { key: 'hatchDoor', label: 'Дверца люка', kind: 'select', section: 'construction', options: opt(['push', 'На магните'], ['handle', 'С ручкой'], ['hidden', 'Скрытая, под плитку']), when: hasHatch },
    { key: 'hatchHinge', label: 'Петли дверцы', kind: 'select', section: 'construction', options: opt(['left', 'Слева'], ['right', 'Справа']), when: (c) => hasHatch(c) && c.s('hatch') === 'one' },
    { key: 'hatchAt', label: 'Где люк', kind: 'select', section: 'construction', options: opt(['left', 'Слева'], ['center', 'Посередине'], ['right', 'Справа']), when: hasHatch },
    { key: 'hatchW', label: 'Ширина люка', kind: 'length', section: 'construction', min: 150, max: 1200, when: hasHatch },
    { key: 'hatchH', label: 'Высота люка', kind: 'length', section: 'construction', min: 150, max: 600, when: hasHatch },
    { key: 'legs', label: 'На ножках', kind: 'bool', section: 'construction' },
    { key: 'rim', label: 'Ширина борта', kind: 'length', section: 'construction', min: 20, max: 150 },
    { key: 'bodyLook', label: 'Ванна', kind: 'look', section: 'materials', groups: ['Пластик', 'Керамика', 'Камень', 'Металл'], fallback: CERAMIC },
    { key: 'screenLook', label: 'Экран', kind: 'look', section: 'materials', groups: ['Керамика', 'Камень', 'Пластик', 'Дерево', 'Однотонные'], fallback: CERAMIC, when: hasScreen },
  ],
  states: [{ key: 'hatch', label: 'Люк', options: opt(['closed', 'Закрыт'], ['open', 'Открыт']), when: hasHatch }],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const xL = -W / 2;
    const xR = W / 2;
    const yB = -D / 2;
    const yF = D / 2;
    const body = c.look('bodyLook', CERAMIC);
    const rim = c.n('rim');
    const shape = c.s('shape');
    const legH = c.b('legs') ? 100 : 0;
    let outer: Point[];
    let inner: Point[];
    if (shape === 'corner') {
      const cut = Math.min(W, D) * 0.18;
      outer = cornerBathPts(xL, xR, yB, yF, cut);
      inner = cornerBathPts(xL + rim, xR - rim * 1.6, yB + rim, yF - rim * 1.6, cut * 0.6);
      if (c.s('cornerSide') === 'right') {
        outer = outer.map((p) => ({ x: -p.x, y: p.y })).reverse();
        inner = inner.map((p) => ({ x: -p.x, y: p.y })).reverse();
      }
    } else if (shape === 'oval') {
      outer = ellipsePts(0, 0, W / 2, D / 2, 40);
      inner = ellipsePts(0, 0, W / 2 - rim, D / 2 - rim, 40);
    } else {
      outer = rectPts(xL, xR, yB, yF);
      inner = roundRectPts(xL + rim, xR - rim, yB + rim, yF - rim, Math.min(200, D / 3));
    }
    if (legH)
      for (const [x, y] of [
        [xL + W * 0.18, yB + D * 0.25],
        [xR - W * 0.18, yB + D * 0.25],
        [xL + W * 0.18, yF - D * 0.25],
        [xR - W * 0.18, yF - D * 0.25],
      ])
        b.cyl('leg', x, y, 25, 25, 0, legH, { color: CHROME }, { noPlan: true });
    const screenL = c.look('screenLook', body.color);
    if (hasHatch(c)) hatchScreen(b, c, outer, inner, legH, body, screenL);
    else {
      // экран — своим материалом: лицевая полоса корпуса
      const own = hasScreen(c) && shape === 'rect' && !!(screenL.material || screenL.color !== body.color);
      b.pl('body', own ? rectPts(xL, xR, yB, yF - 15) : outer, legH, H - 2, body, { holes: [inner] });
      if (own) {
        b.bx('screen', xL, xR, yF - 15, yF, legH, H - 40, screenL);
        b.bx('body', xL, xR, yF - 15, yF, H - 40, H - 2, body);
      }
      b.pl('bottom', inner, legH, Math.max(legH + 10, H - 420), body);
    }
    b.cyl('drain', xL + rim + 120, 0, 25, 25, Math.max(legH + 10, H - 420), Math.max(legH + 12, H - 418), { color: CHROME }, { noPlan: true });
    if (hasScreen(c) && !hasHatch(c)) b.bx('screen', xL + (shape === 'corner' ? W * 0.3 : 0), xR, yF - 15, yF, 0, legH, screenL);
    // на плане — чаша и слив (обозначение ванны), иначе виден только прямоугольник
    b.mark(inner, false, true);
    b.mark(ellipsePts(xL + rim + 120, 0, 30, 30, 12), false, true);
    b.outline.push(outer);
    return b.done();
  },
});

// ───────────── Душ: поддон, кабина, walk-in ─────────────

registerFamily({
  id: 'shower',
  name: 'Душ',
  thumb: 'top',
  defaults: { tray: 'square', trayH: 150, walls: 'none', door: 'swing', doorSide: 'left', doorW: 600, glassH: 2000, glassLook: 'glass-clear', profileLook: 'chrome' },
  configs: [
    { id: 'tray', name: 'Душевой поддон', v: {}, size: { width: 900, depth: 900, height: 150 } },
    { id: 'cabin', name: 'Душевая кабина', v: { tray: 'quarter', walls: 'cabin', door: 'sliding' }, size: { width: 900, depth: 900, height: 2150 } },
    { id: 'walkIn', name: 'Walk-in', v: { tray: 'none', walls: 'panel', door: 'none' }, size: { width: 1200, depth: 900, height: 2000 } },
    { id: 'enclosure', name: 'Ограждение с дверью', v: { walls: 'front', door: 'swing' }, size: { width: 1200, depth: 900, height: 2150 } },
  ],
  fields: [
    {
      key: 'tray',
      label: 'Поддон',
      kind: 'select',
      section: 'construction',
      options: opt(['square', 'Прямоугольный'], ['quarter', 'Четверть круга'], ['pentagon', 'Пятиугольный'], ['none', 'Без поддона (трап в полу)']),
    },
    { key: 'trayH', label: 'Высота поддона', kind: 'length', section: 'construction', min: 20, max: 400, when: (c) => c.s('tray') !== 'none' },
    {
      key: 'walls',
      label: 'Ограждение',
      kind: 'select',
      section: 'construction',
      options: opt(['none', 'Нет'], ['panel', 'Одна стеклянная панель'], ['front', 'Спереди (дверь)'], ['cabin', 'Кабина с крышей']),
    },
    { key: 'glassH', label: 'Высота стекла', kind: 'length', section: 'size', min: 1500, max: 2400, when: (c) => c.s('walls') !== 'none' },
    {
      key: 'door',
      label: 'Дверь',
      kind: 'select',
      section: 'fronts',
      options: opt(['swing', 'Распашная'], ['sliding', 'Раздвижная'], ['pivot', 'Маятниковая'], ['folding', 'Складная'], ['none', 'Без двери']),
      when: (c) => c.s('walls') === 'front' || c.s('walls') === 'cabin',
    },
    {
      key: 'doorSide',
      label: 'Петли / открывание',
      kind: 'select',
      section: 'fronts',
      options: opt(['left', 'Слева'], ['right', 'Справа']),
      when: (c) => ['swing', 'pivot', 'folding'].includes(c.s('door')) && c.s('walls') !== 'none' && c.s('walls') !== 'panel',
    },
    { key: 'doorW', label: 'Ширина двери', kind: 'length', section: 'fronts', min: 400, max: 1000, when: (c) => c.s('door') !== 'none' && (c.s('walls') === 'front' || c.s('walls') === 'cabin') },
    { key: 'glassLook', label: 'Стекло', kind: 'look', section: 'materials', groups: ['Стекло'], fallback: GLASS },
    { key: 'profileLook', label: 'Профиль', kind: 'look', section: 'materials', groups: ['Металл'], fallback: CHROME },
    { key: 'trayLook', label: 'Поддон', kind: 'look', section: 'materials', groups: ['Пластик', 'Керамика', 'Камень'], fallback: CERAMIC },
  ],
  states: [
    {
      key: 'door',
      label: 'Дверь',
      options: opt(['closed', 'Закрыта'], ['open', 'Открыта']),
      when: (c) => ['swing', 'pivot', 'folding'].includes(c.s('door')) && (c.s('walls') === 'front' || c.s('walls') === 'cabin'),
    },
  ],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const xL = -W / 2;
    const xR = W / 2;
    const yB = -D / 2;
    const yF = D / 2;
    const trayKind = c.s('tray');
    const th = trayKind === 'none' ? 0 : Math.min(c.n('trayH'), H);
    const glass = c.look('glassLook', GLASS);
    const prof = c.look('profileLook', CHROME);
    const tray = c.look('trayLook', CERAMIC);
    let outline: Point[] = rectPts(xL, xR, yB, yF);
    if (trayKind === 'quarter') outline = cornerBathPts(xL, xR, yB, yF, 0);
    else if (trayKind === 'pentagon')
      outline = [
        { x: xL, y: yB },
        { x: xR, y: yB },
        { x: xR, y: yF - D * 0.4 },
        { x: xR - W * 0.4, y: yF },
        { x: xL, y: yF },
      ];
    if (th > 0) {
      b.pl('tray', outline, 0, th, tray);
      b.cyl('drain', 0, 0, 45, 45, th, th + 1, { color: CHROME }, { noPlan: true });
    } else b.bx('drain', -300, 300, yB + 60, yB + 100, 0, 3, { color: CHROME });
    const gh = Math.min(c.n('glassH'), H - th);
    const g0 = th;
    const g1 = th + gh;
    const walls = c.s('walls');
    const T = 8;
    const door = c.s('door');
    const right = c.s('doorSide') === 'right';
    const open = c.st('door') === 'open';
    if (walls === 'panel') {
      // walk-in: одна панель вдоль левого края, стойка к потолку условно
      const len = Math.min(D, Math.max(700, D * 0.8));
      b.bx('glass', xL, xL + T, yB, yB + len, g0, g1, glass, 0.35);
      b.bx('profile', xL, xL + T + 10, yB, yB + 20, g0, g1, prof);
      b.bx('bar', xL, xL + T, yB, yB + len, g1 - 20, g1, prof);
    } else if (walls === 'front' || walls === 'cabin') {
      const dw = door === 'none' ? 0 : Math.min(c.n('doorW'), W - 100);
      // лицевое стекло: неподвижная часть + дверь
      const curved = trayKind === 'quarter';
      if (curved) {
        // четверть круга — стекло ступеньками по дуге
        const n = 10;
        for (let k = 0; k < n; k++) {
          const a0 = (Math.PI / 2) * (k / n);
          const a1 = (Math.PI / 2) * ((k + 1) / n);
          const p0 = { x: xL + W * Math.cos(a0), y: yB + D * Math.sin(a0) };
          const p1 = { x: xL + W * Math.cos(a1), y: yB + D * Math.sin(a1) };
          const nx = -(p1.y - p0.y);
          const ny = p1.x - p0.x;
          const l = Math.hypot(nx, ny) || 1;
          const o = { x: (nx / l) * T, y: (ny / l) * T };
          const slide = door === 'sliding' && k >= 3 && k < 7;
          b.pl(slide ? 'door' : 'glass', [p0, p1, { x: p1.x + o.x, y: p1.y + o.y }, { x: p0.x + o.x, y: p0.y + o.y }], g0, g1, glass, { opacity: 0.35 });
        }
      } else {
        const dx0 = right ? xR - dw : xL;
        const dx1 = dx0 + dw;
        // неподвижные части
        if (dx0 > xL + 1) b.bx('glass', xL, dx0, yF - T, yF, g0, g1, glass, 0.35);
        if (dx1 < xR - 1) b.bx('glass', dx1, xR, yF - T, yF, g0, g1, glass, 0.35);
        if (dw > 0) {
          if (door === 'sliding')
            b.bx('door', dx0 + (right ? -dw * 0.5 : dw * 0.5) * (open ? 1 : 0), dx1 + (right ? -dw * 0.5 : dw * 0.5) * (open ? 1 : 0), yF - 2 * T - 10, yF - T - 10, g0, g1, glass, 0.4);
          else if (open && door !== 'folding') {
            // открыта наружу на 90° вокруг петли
            const hx = right ? dx1 : dx0;
            b.bx('door', right ? hx - T : hx, right ? hx : hx + T, yF, yF + dw, g0, g1, glass, 0.4);
          } else if (open) {
            const hx = right ? dx1 : dx0;
            b.bx('door', right ? hx - dw / 2 : hx, right ? hx : hx + dw / 2, yF, yF + T * 3, g0, g1, glass, 0.4);
          } else b.bx('door', dx0, dx1, yF - T, yF, g0, g1, glass, 0.4);
          // зона открывания распашной / маятниковой / складной
          if (door === 'swing' || door === 'pivot' || door === 'folding') {
            const r = door === 'folding' ? dw / 2 : dw;
            const hx = right ? dx1 : dx0;
            const sx = right ? -1 : 1;
            const sector: Point[] = [{ x: hx, y: yF }];
            for (let k = 0; k <= 8; k++) {
              const a = (Math.PI / 2) * (k / 8);
              sector.push({ x: hx + sx * r * Math.cos(a), y: yF + r * Math.sin(a) });
            }
            const conv = sx > 0 ? sector : [...sector].reverse();
            b.zone({
              key: 'door',
              name: 'Дверь душевой',
              kind: 'door',
              polys: [conv],
              half: [rectPts(Math.min(hx, hx + sx * r), Math.max(hx, hx + sx * r), yF, yF + r * 0.7)],
              z0: g0,
              z1: g1,
              active: open,
            });
            if (!open) b.mark(sector.slice(1), true);
          }
        }
      }
      if (walls === 'cabin') {
        // кабина: задние стенки и крыша
        b.bx('panel', xL, xR, yB, yB + 10, g0, g1, { color: '#eef1f3' });
        b.bx('panel', xL, xL + 10, yB, yF, g0, g1, { color: '#eef1f3' });
        b.pl('roof', outline, g1 - 20, g1, { color: '#e3e7ea' });
        b.bx('column', xL + 40, xL + 140, yB + 10, yB + 30, th + 600, g1 - 100, prof);
      }
    }
    b.outline.push(outline);
    return b.done();
  },
});

// ───────────── Унитаз, биде ─────────────

registerFamily({
  id: 'toilet',
  name: 'Унитаз',
  thumb: 'top',
  defaults: { mount: 'floor', kind: 'compact', bowlH: 400, tank: true, bidet: false, frame: false, urinal: false, corner: false, rails: false },
  configs: [
    { id: 'floor', name: 'Напольный компакт', v: {}, size: { width: 380, depth: 650, height: 780 } },
    { id: 'backToWall', name: 'Приставной (к стене, скрытый бачок)', v: { kind: 'backToWall', tank: false, frame: true }, size: { width: 360, depth: 560, height: 400 } },
    { id: 'mono', name: 'Моноблок', v: { kind: 'mono' }, size: { width: 380, depth: 700, height: 800 } },
    { id: 'wall', name: 'Подвесной', v: { mount: 'wall', tank: false, frame: true }, size: { width: 360, depth: 540, height: 400 } },
    { id: 'wallShort', name: 'Подвесной укороченный (480)', v: { mount: 'wall', tank: false, frame: true }, size: { width: 350, depth: 480, height: 400 } },
    { id: 'corner', name: 'Угловой', v: { corner: true }, size: { width: 520, depth: 700, height: 780 } },
    { id: 'kids', name: 'Детский', v: { bowlH: 300 }, size: { width: 320, depth: 520, height: 620 } },
    { id: 'accessible', name: 'Для маломобильных (высокий, с поручнями)', v: { bowlH: 480, rails: true }, size: { width: 400, depth: 700, height: 820 } },
    { id: 'bidet', name: 'Биде напольное', v: { bidet: true, tank: false }, size: { width: 380, depth: 560, height: 400 } },
    { id: 'bidetWall', name: 'Биде подвесное', v: { bidet: true, tank: false, mount: 'wall', frame: true }, size: { width: 360, depth: 520, height: 400 } },
    { id: 'urinal', name: 'Писсуар', v: { urinal: true, mount: 'wall', tank: false }, size: { width: 360, depth: 320, height: 650 } },
  ],
  fields: [
    { key: 'mount', label: 'Установка', kind: 'select', section: 'construction', options: opt(['floor', 'Напольный'], ['wall', 'Подвесной']) },
    {
      key: 'kind',
      label: 'Вид',
      kind: 'select',
      section: 'construction',
      options: opt(['compact', 'Компакт (бачок на полке)'], ['backToWall', 'Приставной (бачок в стене)'], ['mono', 'Моноблок']),
      when: (c) => c.s('mount') === 'floor' && !c.b('bidet') && !c.b('urinal'),
    },
    { key: 'bowlH', label: 'Высота чаши', kind: 'length', section: 'size', min: 250, max: 550, when: (c) => !c.b('urinal') },
    { key: 'tank', label: 'Бачок на унитазе', kind: 'bool', section: 'construction', when: (c) => c.s('mount') === 'floor' && !c.b('bidet') && !c.b('urinal') && c.s('kind') !== 'backToWall' },
    { key: 'frame', label: 'Кнопка смыва на стене (инсталляция)', kind: 'bool', section: 'construction', when: (c) => c.s('mount') === 'wall' || c.s('kind') === 'backToWall' },
    { key: 'rails', label: 'Поручни по бокам', kind: 'bool', section: 'extra' },
    { key: 'bodyLook', label: 'Керамика', kind: 'look', section: 'materials', groups: ['Керамика'], fallback: CERAMIC },
  ],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const yB = -D / 2;
    const yF = D / 2;
    const body = c.look('bodyLook', CERAMIC);
    if (c.b('urinal')) {
      // писсуар: чаша на стене, низ ~ 0,45 высоты от пола
      b.pl('bowl', roundRectPts(-W / 2, W / 2, yB, yF, 80), 0, H, body);
      b.cyl('flush', 0, yB + 20, 20, 20, H, H + 120, { color: CHROME }, { noPlan: true });
      b.rectOutline(-W / 2, W / 2, yB, yF);
      return b.done();
    }
    const bh = Math.min(c.n('bowlH'), H);
    const wall = c.s('mount') === 'wall';
    const kind = c.s('kind');
    const tank = c.b('tank') && !wall && !c.b('bidet') && kind !== 'backToWall';
    const tankD = tank ? (kind === 'mono' ? 200 : 180) : 0;
    const corner = c.b('corner');
    const bowl = ellipsePts(0, yB + tankD + (D - tankD) * 0.55, Math.min(W, 380) / 2, (D - tankD) * 0.45, 28);
    const back = rectPts(-Math.min(W, 380) * 0.3, Math.min(W, 380) * 0.3, yB + tankD, yB + tankD + (D - tankD) * 0.4);
    const z0 = wall ? bh - 330 : 0;
    b.pl('bowl', bowl, z0, bh - 20, body);
    b.pl('bowlBack', back, z0, bh - 20, body);
    b.pl('seat', ellipsePts(0, yB + tankD + (D - tankD) * 0.55, Math.min(W, 380) / 2 - 5, (D - tankD) * 0.43, 28), bh - 20, bh, c.b('bidet') ? body : { color: '#ffffff' }, {
      holes: [ellipsePts(0, yB + tankD + (D - tankD) * 0.58, Math.min(W, 380) / 2 - 70, (D - tankD) * 0.3, 24)],
    });
    if (tank) {
      // угловой — треугольный бачок в углу
      if (corner) b.pl('tank', [{ x: -W / 2, y: yB }, { x: W / 2, y: yB }, { x: 0, y: yB + tankD + 40 }], bh - 20, H, body);
      else b.bx('tank', -W / 2 + 10, W / 2 - 10, yB, yB + tankD, kind === 'mono' ? z0 : bh - 20, H, body);
    }
    if ((wall || kind === 'backToWall') && c.b('frame')) b.bx('flush', -110, 110, yB, yB + 12, 950, 1100, { color: '#e9eaeb' });
    if (c.b('bidet')) b.cyl('tap', 0, yB + 60, 18, 18, bh, bh + 120, { color: CHROME }, { noPlan: true });
    if (c.b('rails'))
      // откидные поручни по бокам (в габарите предмета)
      for (const x of [-W / 2, W / 2 - 30]) b.bx('rail', x, x + 30, yB + 100, Math.min(yF, yB + 700), Math.min(H - 30, 700), Math.min(H, 730), { color: CHROME });
    b.rectOutline(-W / 2, W / 2, yB, yF);
    return b.done();
  },
});

// ───────────── Раковина ─────────────
// Стандарты как у кухонной мойки (13.12.2026): монтаж, ширины 400…1200 («Готовые»), форма, крыло, место смесителя, одна или две чаши.
// Раковина садится на тумбу (`mountOn`, fixtureMount.ts): накладная — на верх, мебельная — во всю тумбу, встраиваемая/полувстраиваемая/подстольная — чашей в тумбу.

/** Монтаж, при котором чаша уходит в тумбу под раковиной (верх тумбы под ней выпиливают). */
export const BASIN_INTO = new Set(['inset', 'semi', 'under', 'vanity']);
/** Раковина ставится на тумбу (остальные — на стену / пьедестал). */
export const BASIN_ON_VANITY = new Set(['overlay', 'inset', 'semi', 'under', 'vanity']);
/** Над тумбой выступает (мм): накладная — вся, остальные — бортик; подстольная — 0 (под столешницей). */
export function basinAbove(mount: string, H: number): number {
  return mount === 'overlay' ? H : mount === 'under' ? 0 : 20;
}

/** Чаши раковины в её осях (прямоугольники; у круглой/овальной — описанный). Крыло — сбоку, чаша сдвинута к другой стороне. */
export function basinBowls(W: number, D: number, o: { wing?: string; bowls?: number; shape?: string; mount?: string }): { x0: number; x1: number; y0: number; y1: number }[] {
  const rim = o.mount === 'vanity' ? 35 : 25;
  const y0 = -D / 2 + (o.mount === 'semi' ? 60 : 70);
  const y1 = D / 2 - rim;
  let x0 = -W / 2 + rim;
  let x1 = W / 2 - rim;
  const wing = o.wing === 'left' || o.wing === 'right' ? o.wing : null;
  if (wing) {
    const bw = Math.min(x1 - x0, Math.max(350, Math.min(520, W * 0.55)));
    if (wing === 'left') x0 = x1 - bw;
    else x1 = x0 + bw;
  }
  const n = (o.bowls ?? 1) >= 2 && x1 - x0 >= 700 ? 2 : 1;
  if (n === 1) return [{ x0, x1, y0, y1 }];
  const mid = (x0 + x1) / 2;
  return [
    { x0, x1: mid - 40, y0, y1 },
    { x0: mid + 40, x1, y0, y1 },
  ];
}

registerFamily({
  id: 'basin',
  name: 'Раковина',
  thumb: 'top',
  defaults: { mount: 'overlay', shape: 'rect', bowlD: 130, tap: false, wing: 'none', bowls: 1, tapHole: 'center' },
  configs: [
    { id: 'overlay', name: 'Накладная 500', v: {}, size: { width: 500, depth: 400, height: 150, elevation: 850 } },
    { id: 'overlayRound', name: 'Накладная круглая 420', v: { shape: 'round', tapHole: 'none' }, size: { width: 420, depth: 420, height: 150, elevation: 850 } },
    { id: 'inset', name: 'Встраиваемая 550', v: { mount: 'inset', shape: 'oval' }, size: { width: 550, depth: 420, height: 180, elevation: 830 } },
    { id: 'semi', name: 'Полувстраиваемая 600', v: { mount: 'semi' }, size: { width: 600, depth: 480, height: 180, elevation: 830 } },
    { id: 'under', name: 'Подстольная 500', v: { mount: 'under', shape: 'oval', tapHole: 'none' }, size: { width: 500, depth: 380, height: 180, elevation: 650 } },
    { id: 'vanity40', name: 'Мебельная 400 (для туалета)', v: { mount: 'vanity' }, size: { width: 400, depth: 300, height: 180, elevation: 830 } },
    { id: 'vanity60', name: 'Мебельная 600', v: { mount: 'vanity' }, size: { width: 600, depth: 460, height: 180, elevation: 830 } },
    { id: 'vanity80', name: 'Мебельная 800', v: { mount: 'vanity' }, size: { width: 800, depth: 460, height: 180, elevation: 830 } },
    { id: 'vanity100', name: 'Мебельная 1000 с крылом', v: { mount: 'vanity', wing: 'right' }, size: { width: 1000, depth: 460, height: 180, elevation: 830 } },
    { id: 'vanity120', name: 'Мебельная 1200 на две чаши', v: { mount: 'vanity', bowls: 2 }, size: { width: 1200, depth: 460, height: 180, elevation: 830 } },
    { id: 'pedestal', name: 'На пьедестале', v: { mount: 'pedestal' }, size: { width: 600, depth: 470, height: 850, elevation: 0 } },
    { id: 'wall', name: 'Подвесная 600', v: { mount: 'wall' }, size: { width: 600, depth: 450, height: 180, elevation: 680 } },
    { id: 'wallSmall', name: 'Подвесная малая 400', v: { mount: 'wall' }, size: { width: 400, depth: 300, height: 160, elevation: 690 } },
  ],
  fields: [
    {
      key: 'mount',
      label: 'Установка',
      kind: 'select',
      section: 'construction',
      options: opt(
        ['overlay', 'Накладная (на тумбу / столешницу)'],
        ['vanity', 'Мебельная (на тумбу, во всю ширину)'],
        ['inset', 'Встраиваемая (сверху, бортик на столешнице)'],
        ['semi', 'Полувстраиваемая (выступает вперёд)'],
        ['under', 'Подстольная (снизу столешницы)'],
        ['wall', 'Подвесная'],
        ['pedestal', 'На пьедестале'],
      ),
      hint: 'Раковину на тумбу поставьте над тумбой — она сядет на неё и будет ездить вместе с ней',
    },
    { key: 'shape', label: 'Форма чаши', kind: 'select', section: 'construction', options: opt(['rect', 'Прямоугольная'], ['square', 'Квадратная'], ['round', 'Круглая'], ['oval', 'Овальная']) },
    { key: 'bowls', label: 'Чаш', kind: 'number', section: 'construction', min: 1, max: 2, when: (c) => c.W >= 1000 },
    { key: 'wing', label: 'Крыло (полка рядом с чашей)', kind: 'select', section: 'construction', options: opt(['none', 'Нет'], ['left', 'Слева'], ['right', 'Справа']), when: (c) => c.W >= 700 && c.n('bowls') < 2 },
    { key: 'tapHole', label: 'Место смесителя', kind: 'select', section: 'construction', options: opt(['center', 'По центру'], ['left', 'Слева'], ['right', 'Справа'], ['none', 'Нет отверстия (смеситель из стены или на столешнице)']) },
    { key: 'bowlD', label: 'Глубина чаши', kind: 'length', section: 'construction', min: 60, max: 250 },
    { key: 'tap', label: 'Смеситель в комплекте', kind: 'bool', section: 'extra', hint: 'Обычно смеситель — отдельный предмет («Смесители» в каталоге): он встаёт на раковину и едет вместе с ней' },
    { key: 'bodyLook', label: 'Раковина', kind: 'look', section: 'materials', groups: ['Керамика', 'Камень', 'Стекло', 'Металл'], fallback: CERAMIC },
  ],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const xL = -W / 2;
    const xR = W / 2;
    const yB = -D / 2;
    const yF = D / 2;
    const body = c.look('bodyLook', CERAMIC);
    const shape = c.s('shape');
    const mount = c.s('mount');
    const curved = shape === 'round' || shape === 'oval';
    const box = mount === 'vanity' || mount === 'semi';
    const outer = curved && !box ? ellipsePts(0, 0, W / 2, D / 2, 32) : roundRectPts(xL, xR, yB, yF, box ? 15 : 40);
    const bowls = basinBowls(W, D, { wing: c.s('wing'), bowls: c.n('bowls'), shape, mount });
    const inner = bowls.map((q) => (curved ? ellipsePts((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, (q.x1 - q.x0) / 2, (q.y1 - q.y0) / 2, 28) : roundRectPts(q.x0, q.x1, q.y0, q.y1, 60)));
    const bowlH = mount === 'pedestal' ? 180 : Math.min(H, 180);
    const bz = H - bowlH;
    if (mount === 'pedestal') b.pl('pedestal', roundRectPts(-90, 90, yB + 30, yB + 220, 60), 0, bz, body);
    if (mount === 'under') {
      // подстольная: чаши под столешницей, видно только их (бортик под крышкой)
      for (const q of inner) b.pl('rim', q, Math.max(0, H - c.n('bowlD') - 20), H, body);
    } else b.pl('rim', outer, bz, H, body, { holes: inner });
    const zBot = Math.max(bz + 5, H - c.n('bowlD') + 10);
    for (const q of bowls) {
      const cx = (q.x0 + q.x1) / 2;
      const cy = (q.y0 + q.y1) / 2;
      const ib = curved ? ellipsePts(cx, cy, (q.x1 - q.x0) / 2, (q.y1 - q.y0) / 2, 28) : roundRectPts(q.x0, q.x1, q.y0, q.y1, 60);
      b.pl('bowl', ib, Math.max(bz, H - c.n('bowlD')), zBot, body);
      b.cyl('drain', cx, cy, 22, 22, zBot, Math.min(H, zBot + 2), { color: CHROME }, { noPlan: true });
    }
    // место под смеситель — отверстие у задней кромки (на плане кружок)
    const hole = c.s('tapHole');
    if (hole !== 'none' && mount !== 'under') {
      const q = bowls[0];
      const hx = hole === 'left' ? q.x0 + 40 : hole === 'right' ? q.x1 - 40 : (q.x0 + q.x1) / 2;
      b.mark(ellipsePts(hx, yB + 35, 17, 17, 12), false, true);
    }
    if (c.b('tap')) {
      b.cyl('tap', 0, yB + 35, 18, 18, H, H + 160, { color: CHROME }, { noPlan: true });
      b.bx('spout', -12, 12, yB + 35, yB + 140, H + 130, H + 155, { color: CHROME });
    }
    b.outline.push(outer);
    return b.done();
  },
});

// ───────────── Полотенцесушитель ─────────────

registerFamily({
  id: 'towelRail',
  name: 'Полотенцесушитель',
  thumb: 'front',
  defaults: { kind: 'ladder', bars: 6, tube: 25, electric: false },
  configs: [
    { id: 'ladder', name: 'Лесенка', v: {}, size: { width: 500, depth: 100, height: 800, elevation: 900 } },
    { id: 'm', name: 'М-образный', v: { kind: 'm' }, size: { width: 600, depth: 90, height: 500, elevation: 1000 } },
    { id: 'u', name: 'П-образный', v: { kind: 'u' }, size: { width: 500, depth: 90, height: 500, elevation: 1000 } },
    { id: 'electric', name: 'Электрический', v: { electric: true, bars: 8 }, size: { width: 500, depth: 110, height: 1000, elevation: 700 } },
  ],
  fields: [
    { key: 'kind', label: 'Форма', kind: 'select', section: 'construction', options: opt(['ladder', 'Лесенка'], ['m', 'М-образный'], ['u', 'П-образный']) },
    { key: 'bars', label: 'Перекладин', kind: 'number', section: 'construction', min: 2, max: 16, when: (c) => c.s('kind') === 'ladder' },
    { key: 'tube', label: 'Диаметр трубы', kind: 'length', section: 'construction', min: 12, max: 40 },
    { key: 'electric', label: 'Электрический (нужна розетка / вывод)', kind: 'bool', section: 'extra' },
    { key: 'bodyLook', label: 'Покрытие', kind: 'look', section: 'materials', groups: ['Металл', 'Однотонные'], fallback: CHROME },
  ],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const l = c.look('bodyLook', CHROME);
    const t = c.n('tube');
    const y = -D / 2 + 50;
    const kind = c.s('kind');
    if (kind === 'ladder') {
      for (const x of [-W / 2, W / 2 - t]) b.bx('rail', x, x + t, y - t / 2, y + t / 2, 0, H, l);
      const n = Math.max(2, Math.round(c.n('bars')));
      for (let k = 0; k < n; k++) b.tubeX('bar', -W / 2 + t, W / 2 - t, y, 40 + ((H - 80) * k) / (n - 1), t * 0.45, l);
    } else {
      // М / П: вертикальные стояки, горизонтальные колена
      const xs = kind === 'm' ? [-W / 2, -W / 6, W / 6, W / 2 - t] : [-W / 2, W / 2 - t];
      for (const x of xs) b.bx('rail', x, x + t, y - t / 2, y + t / 2, kind === 'm' && Math.abs(x) < W / 3 ? H * 0.3 : 0, H, l);
      b.tubeX('bar', -W / 2, W / 2, y, H - t / 2, t / 2, l);
      if (kind === 'm') b.tubeX('bar', -W / 6, W / 6, y, H * 0.3, t / 2, l);
    }
    for (const x of [-W / 2 + t / 2, W / 2 - t / 2]) b.bx('mount', x - 10, x + 10, -D / 2, y, H * 0.2, H * 0.2 + 20, l);
    b.rectOutline(-W / 2, W / 2, -D / 2, D / 2);
    return b.done();
  },
});

// ───────────── Стеклянная перегородка ─────────────

registerFamily({
  id: 'glassPanel',
  name: 'Стеклянная перегородка',
  thumb: 'front',
  defaults: { profile: 'wall', thickness: 8, bar: true },
  configs: [
    { id: 'partition', name: 'Перегородка', v: {}, size: { width: 900, depth: 40, height: 2000 } },
    { id: 'bathScreen', name: 'Шторка на ванну', v: { profile: 'hinge', bar: false }, size: { width: 800, depth: 40, height: 1400, elevation: 600 } },
    { id: 'framed', name: 'В раме (лофт)', v: { profile: 'frame' }, size: { width: 1200, depth: 50, height: 2100 } },
  ],
  fields: [
    { key: 'thickness', label: 'Толщина стекла', kind: 'length', section: 'construction', min: 4, max: 12 },
    { key: 'profile', label: 'Крепление', kind: 'select', section: 'construction', options: opt(['wall', 'Профиль у стены'], ['hinge', 'Петли (поворотная)'], ['frame', 'Рама по периметру']) },
    { key: 'bar', label: 'Стабилизатор к стене', kind: 'bool', section: 'construction' },
    { key: 'glassLook', label: 'Стекло', kind: 'look', section: 'materials', groups: ['Стекло'], fallback: GLASS },
    { key: 'profileLook', label: 'Профиль', kind: 'look', section: 'materials', groups: ['Металл'], fallback: CHROME },
  ],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const T = c.n('thickness');
    const prof = c.look('profileLook', CHROME);
    b.bx('glass', -W / 2, W / 2, -T / 2, T / 2, 0, H, c.look('glassLook', GLASS), 0.35);
    const p = c.s('profile');
    if (p === 'frame') {
      for (const [x0, x1] of [
        [-W / 2, -W / 2 + 20],
        [W / 2 - 20, W / 2],
      ])
        b.bx('frame', x0, x1, -D / 2, D / 2, 0, H, prof);
      b.bx('frame', -W / 2, W / 2, -D / 2, D / 2, H - 25, H, prof);
      b.bx('frame', -W / 2, W / 2, -D / 2, D / 2, 0, 25, prof);
      b.bx('frame', -W / 2, W / 2, -D / 2, D / 2, H * 0.5, H * 0.5 + 20, prof);
    } else b.bx('profile', -W / 2, -W / 2 + 20, -D / 2, D / 2, 0, H, prof);
    if (c.b('bar')) b.bx('bar', W / 2 - 15, W / 2 - 5, -500, -T / 2, H - 25, H - 10, prof);
    b.rectOutline(-W / 2, W / 2, -D / 2, D / 2);
    return b.done();
  },
});

// ───────────── Полки и ниши ─────────────

registerFamily({
  id: 'shelf',
  name: 'Полка',
  thumb: 'front',
  defaults: { kind: 'wall', shelves: 1, gap: 300, niche: false, recess: 0 },
  configs: [
    { id: 'wall', name: 'Настенная полка', v: {}, size: { width: 800, depth: 250, height: 25, elevation: 1400 } },
    { id: 'bath', name: 'Полка для ванной', v: { kind: 'glass', shelves: 2, gap: 250 }, size: { width: 600, depth: 150, height: 290, elevation: 1200 } },
    { id: 'corner', name: 'Угловая полка', v: { kind: 'corner', shelves: 3, gap: 250 }, size: { width: 250, depth: 250, height: 540, elevation: 1100 } },
    { id: 'niche', name: 'Ниша с полками', v: { kind: 'niche', niche: true, shelves: 2, gap: 300, recess: 100 }, size: { width: 600, depth: 20, height: 900, elevation: 900 } },
    { id: 'floating', name: 'Скрытого крепления', v: { kind: 'floating' }, size: { width: 900, depth: 220, height: 40, elevation: 1400 } },
    { id: 'tiers', name: 'В несколько ярусов', v: { shelves: 3, gap: 250 }, size: { width: 600, depth: 200, height: 525, elevation: 1200 } },
    { id: 'box', name: 'Полка-куб', v: { kind: 'box' }, size: { width: 400, depth: 250, height: 400, elevation: 1300 } },
  ],
  fields: [
    {
      key: 'kind',
      label: 'Вид',
      kind: 'select',
      section: 'construction',
      options: opt(['wall', 'Доска'], ['floating', 'Скрытого крепления'], ['glass', 'Стекло на держателях'], ['corner', 'Угловая'], ['box', 'Куб'], ['niche', 'Ниша в стене']),
    },
    { key: 'shelves', label: 'Полок', kind: 'number', section: 'fill', min: 1, max: 8 },
    { key: 'gap', label: 'Шаг полок', kind: 'length', section: 'fill', min: 80, max: 600, when: (c) => c.n('shelves') > 1 },
    {
      key: 'recess',
      label: 'Глубина ниши в стене',
      kind: 'length',
      section: 'construction',
      min: 20,
      max: 400,
      when: (c) => c.b('niche'),
      hint: 'Ниша не может быть глубже стены: стена насквозь не режется, при нехватке — предупреждение',
    },
    { key: 'shelfLook', label: 'Полки', kind: 'look', section: 'materials', groups: ['Дерево', 'Однотонные', 'Стекло', 'Металл', 'Камень'], fallback: WOOD },
  ],
  sizeFor: (c, key, value) => {
    if ((key === 'shelves' || key === 'gap') && typeof value === 'number' && !c.b('niche')) {
      const n = key === 'shelves' ? value : c.n('shelves');
      const g = key === 'gap' ? value : c.n('gap');
      return { height: Math.round((n - 1) * g + 25) };
    }
    return null;
  },
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const look = c.look('shelfLook', WOOD);
    const kind = c.s('kind');
    const n = Math.max(1, Math.round(c.n('shelves')));
    const t = kind === 'glass' ? 8 : kind === 'floating' ? Math.min(60, H) : 22;
    const yB = -D / 2;
    if (kind === 'niche') {
      // ниша: глубина уходит в стену за спинкой предмета (стена не режется — ни на плане, ни в 3D); в комнате — обрамление
      // по краю ниши, внутри — тёмный фон и полки линиями на лице стены
      const frameL = { color: '#e8e4dc' };
      const fy0 = yB;
      const fy1 = D / 2;
      b.bx('trim', -W / 2, W / 2, fy0, fy1, 0, 15, frameL);
      b.bx('trim', -W / 2, W / 2, fy0, fy1, H - 15, H, frameL);
      b.bx('trim', -W / 2, -W / 2 + 15, fy0, fy1, 0, H, frameL);
      b.bx('trim', W / 2 - 15, W / 2, fy0, fy1, 0, H, frameL);
      b.bx('back', -W / 2 + 15, W / 2 - 15, fy0, fy0 + 2, 15, H - 15, { color: '#8d8a84' });
      for (let k = 1; k <= n; k++) {
        const z = (H * k) / (n + 1);
        b.bx('shelf', -W / 2 + 15, W / 2 - 15, fy0 + 2, fy0 + 6, z - t / 2, z + t / 2, look);
      }
      b.mark(rectPts(-W / 2, W / 2, yB - c.n('recess'), yB), true, true);
    } else if (kind === 'box') {
      // куб: короб без передней стенки
      b.bx('side', -W / 2, -W / 2 + 18, yB, D / 2, 0, H, look);
      b.bx('side', W / 2 - 18, W / 2, yB, D / 2, 0, H, look);
      b.bx('shelf', -W / 2, W / 2, yB, D / 2, 0, 18, look);
      b.bx('shelf', -W / 2, W / 2, yB, D / 2, H - 18, H, look);
      b.bx('back', -W / 2 + 18, W / 2 - 18, yB, yB + 4, 18, H - 18, look);
    } else {
      const g = n > 1 ? c.n('gap') : 0;
      for (let k = 0; k < n; k++) {
        const z = Math.min(H - t, k * g);
        if (kind === 'corner')
          b.pl(
            'shelf',
            [
              { x: -W / 2, y: yB },
              { x: W / 2, y: yB },
              { x: -W / 2, y: D / 2 },
            ],
            z,
            z + t,
            look,
          );
        else b.bx('shelf', -W / 2, W / 2, yB, D / 2, z, z + t, look, kind === 'glass' ? 0.5 : undefined);
        if (kind === 'glass') for (const x of [-W / 2 + 40, W / 2 - 60]) b.bx('holder', x, x + 20, yB, yB + 40, Math.max(0, z - 15), Math.min(H, z + t + 5), { color: CHROME });
      }
    }
    b.outline.push(
      kind === 'corner'
        ? [
            { x: -W / 2, y: yB },
            { x: W / 2, y: yB },
            { x: -W / 2, y: D / 2 },
          ]
        : rectPts(-W / 2, W / 2, yB, D / 2),
    );
    return b.done();
  },
});

// ───────────── Душевая система ─────────────

registerFamily({
  id: 'showerSystem',
  name: 'Душевая система',
  thumb: 'front',
  defaults: { head: 'round', headD: 250, hand: true, thermostat: true },
  configs: [
    { id: 'column', name: 'Стойка с верхним душем', v: {}, size: { width: 300, depth: 450, height: 1200, elevation: 900 } },
    { id: 'hidden', name: 'Скрытого монтажа', v: { hidden: true, head: 'square' }, size: { width: 300, depth: 350, height: 1200, elevation: 900 } },
    { id: 'rainWall', name: 'Тропический на кронштейне', v: { mode: 'rainWall', head: 'square', headD: 300, hand: false }, size: { width: 320, depth: 480, height: 80, elevation: 2050 } },
    { id: 'rainCeiling', name: 'Тропический из потолка', v: { mode: 'rainCeiling', head: 'square', headD: 400, hand: false }, size: { width: 400, depth: 400, height: 120, elevation: 2280 } },
    { id: 'handBar', name: 'Лейка на штанге', v: { mode: 'handBar' }, size: { width: 160, depth: 120, height: 900, elevation: 1000 } },
    { id: 'hygienic', name: 'Гигиенический душ', v: { mode: 'hygienic' }, size: { width: 160, depth: 120, height: 200, elevation: 650 } },
  ],
  fields: [
    { key: 'head', label: 'Верхний душ', kind: 'select', section: 'construction', options: opt(['round', 'Круглый'], ['square', 'Квадратный']) },
    { key: 'headD', label: 'Размер лейки', kind: 'length', section: 'construction', min: 150, max: 400 },
    { key: 'hand', label: 'Ручной душ', kind: 'bool', section: 'construction' },
    { key: 'thermostat', label: 'Термостат', kind: 'bool', section: 'extra' },
    { key: 'bodyLook', label: 'Покрытие', kind: 'look', section: 'materials', groups: ['Металл'], fallback: CHROME },
  ],
  build: (c) => {
    const b = new FB();
    const { D, H } = c;
    const l = c.look('bodyLook', CHROME);
    const yB = -D / 2;
    const hd = c.n('headD');
    const mode = c.s('mode');
    if (mode) {
      const W = c.W;
      if (mode === 'rainWall') {
        // кронштейн из стены и большая лейка
        b.bx('plate', -35, 35, yB, yB + 10, H - 50, H, l);
        b.bx('arm', -10, 10, yB, D / 2 - hd / 2, H - 30, H - 10, l);
        const hy = D / 2 - hd / 2;
        if (c.s('head') === 'round') b.cyl('head', 0, hy, hd / 2, hd / 2, 0, 15, l);
        else b.bx('head', -hd / 2, hd / 2, hy - hd / 2, hy + hd / 2, 0, 15, l);
      } else if (mode === 'rainCeiling') {
        // встроенная в потолок: лейка заподлицо и короткая штанга
        b.cyl('stem', 0, 0, 12, 12, 15, H, l);
        if (c.s('head') === 'round') b.cyl('head', 0, 0, hd / 2, hd / 2, 0, 15, l);
        else b.bx('head', -hd / 2, hd / 2, -hd / 2, hd / 2, 0, 15, l);
      } else if (mode === 'handBar') {
        // штанга со стойкой и лейкой, внизу — держатель шланга
        b.cyl('bar', 0, yB + 30, 12, 12, 0, H, l);
        b.bx('holder', -20, 20, yB, yB + 30, 0, 40, l);
        b.bx('holder', -20, 20, yB, yB + 30, H - 40, H, l);
        b.cyl('hand', 0, yB + 70, 30, 30, H * 0.6, H * 0.6 + 220, l);
        b.bx('outlet', -25, 25, yB, yB + 40, 50, 90, l);
      } else {
        // гигиенический: смеситель-кнопка и лейка на держателе
        b.bx('mixer', -W / 2, -W / 2 + 70, yB, yB + 60, H - 90, H, l);
        b.bx('holder', W / 2 - 50, W / 2, yB, yB + 30, H - 80, H - 40, l);
        b.cyl('hand', W / 2 - 25, yB + 55, 18, 18, 0, H - 40, l);
      }
      b.rectOutline(-W / 2, W / 2, yB, D / 2);
      return b.done();
    }
    if (!c.b('hidden')) {
      b.cyl('pipe', 0, yB + 40, 12, 12, 100, H, l);
      b.bx('arm', -10, 10, yB + 30, yB + 40 + D * 0.6, H - 20, H, l);
      b.bx('mixer', -130, 130, yB, yB + 70, 0, 90, l);
    } else {
      b.bx('plate', -100, 100, yB, yB + 10, 0, 200, l);
      b.bx('arm', -10, 10, yB, yB + D * 0.6, H - 20, H, l);
    }
    const hy = yB + 40 + D * 0.5;
    if (c.s('head') === 'round') b.cyl('head', 0, hy, hd / 2, hd / 2, H - 30, H - 15, l);
    else b.bx('head', -hd / 2, hd / 2, hy - hd / 2, hy + hd / 2, H - 30, H - 15, l);
    if (c.b('hand')) b.cyl('hand', 90, yB + 60, 20, 20, 250, 450, l, { noPlan: true });
    b.rectOutline(-c.W / 2, c.W / 2, yB, D / 2);
    return b.done();
  },
});

// ───────────── Смесители (12.12.2026: отдельный предмет — встаёт на раковину / борт ванны и едет вместе с ней) ─────────────

registerFamily({
  id: 'faucet',
  name: 'Смеситель',
  thumb: 'front',
  defaults: { place: 'deck', spout: 150, lever: 'single', hand: false },
  configs: [
    { id: 'basinDeck', name: 'На раковину', v: {}, size: { width: 50, depth: 170, height: 180, elevation: 850 } },
    { id: 'basinTall', name: 'Высокий для чаши', v: { spout: 180 }, size: { width: 50, depth: 200, height: 320, elevation: 850 } },
    { id: 'basinWall', name: 'Из стены', v: { place: 'wall', spout: 200 }, size: { width: 180, depth: 210, height: 80, elevation: 1000 } },
    { id: 'bathWall', name: 'Для ванны с лейкой', v: { place: 'wall', spout: 160, lever: 'two', hand: true }, size: { width: 320, depth: 180, height: 120, elevation: 750 } },
    { id: 'bathDeck', name: 'На борт ванны', v: { place: 'rim', spout: 160, lever: 'two', hand: true }, size: { width: 260, depth: 160, height: 200, elevation: 600 } },
    { id: 'bathFloor', name: 'Напольный для ванны', v: { place: 'floor', spout: 250, hand: true }, size: { width: 120, depth: 280, height: 1050, elevation: 0 } },
  ],
  fields: [
    { key: 'place', label: 'Установка', kind: 'select', section: 'construction', options: opt(['deck', 'На раковину'], ['rim', 'На борт ванны'], ['wall', 'Из стены'], ['floor', 'Напольный']) },
    { key: 'spout', label: 'Вылет излива', kind: 'length', section: 'construction', min: 60, max: 400 },
    { key: 'lever', label: 'Управление', kind: 'select', section: 'construction', options: opt(['single', 'Один рычаг'], ['two', 'Два вентиля']) },
    { key: 'hand', label: 'Ручной душ (лейка)', kind: 'bool', section: 'construction' },
    { key: 'bodyLook', label: 'Покрытие', kind: 'look', section: 'materials', groups: ['Металл', 'Однотонные'], fallback: CHROME },
  ],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const l = c.look('bodyLook', CHROME);
    const yB = -D / 2;
    const place = c.s('place');
    const sp = Math.min(c.n('spout'), D - 20);
    if (place === 'wall') {
      // корпус у стены, излив вперёд
      b.bx('body', -W / 2, W / 2, yB, yB + 50, H * 0.25, H * 0.85, l);
      b.bx('spout', -12, 12, yB + 50, yB + 50 + sp - 30, H * 0.25, H * 0.25 + 25, l);
      if (c.s('lever') === 'two') for (const x of [-W / 2 + 20, W / 2 - 40]) b.cyl('lever', x + 10, yB + 70, 18, 18, H * 0.6, H, l, { noPlan: true });
      else b.bx('lever', -10, 10, yB + 30, yB + 110, H * 0.8, H, l);
      if (c.b('hand')) b.cyl('hand', W / 2 - 25, yB + 80, 22, 22, 0, H * 0.4, l, { noPlan: true });
    } else if (place === 'floor') {
      // напольная стойка с изливом и лейкой
      b.cyl('base', 0, yB + 50, 45, 45, 0, 20, l);
      b.cyl('column', 0, yB + 50, 22, 22, 20, H - 60, l);
      b.bx('spout', -12, 12, yB + 50, yB + 50 + sp, H - 80, H - 55, l);
      b.bx('lever', -8, 8, yB + 30, yB + 90, H - 40, H, l);
      if (c.b('hand')) b.cyl('hand', Math.min(35, W / 2 - 22), yB + 50, 20, 20, H - 420, H - 200, l, { noPlan: true });
    } else {
      // на раковину / борт ванны: основание, тело, излив вперёд, рычаг
      const two = c.s('lever') === 'two';
      b.cyl('base', 0, yB + 25, 25, 25, 0, 20, l);
      b.cyl('body', 0, yB + 25, 18, 18, 20, H - 30, l);
      b.bx('spout', -11, 11, yB + 25, yB + 25 + sp, H - 40, H - 18, l);
      if (two) for (const x of [-W / 2 + 25, W / 2 - 25]) b.cyl('lever', x, yB + 25, 20, 20, 0, 70, l);
      else b.bx('lever', -8, 8, yB + 10, yB + 60, H - 30, H, l);
      if (c.b('hand')) b.cyl('hand', W / 2 - 22, yB + 60, 20, 20, 0, 160, l, { noPlan: true });
    }
    b.rectOutline(-W / 2, W / 2, yB, D / 2);
    return b.done();
  },
});

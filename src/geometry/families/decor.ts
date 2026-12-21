// Декор: ковёр (лежит под мебелью — не препятствие), шторы (привязаны к окну), картина, настенные часы, растение в горшке.
import { ellipsePts, rectPts } from '../furniture/itemSolids';
import { faceShape } from './bath';
import { FB, opt, registerFamily } from './core';

const FABRIC = '#cdbca3';

registerFamily({
  id: 'rug',
  passive: true,
  name: 'Ковёр',
  thumb: 'top',
  defaults: { shape: 'rect', fringe: false },
  configs: [
    { id: 'rect', name: 'Прямоугольный', v: {}, size: { width: 2000, depth: 1400, height: 10 } },
    { id: 'round', name: 'Круглый', v: { shape: 'round' }, size: { width: 1600, depth: 1600, height: 10 } },
    { id: 'oval', name: 'Овальный', v: { shape: 'oval' }, size: { width: 2000, depth: 1300, height: 10 } },
  ],
  fields: [
    { key: 'shape', label: 'Форма', kind: 'select', section: 'construction', options: opt(['rect', 'Прямоугольный'], ['round', 'Круглый'], ['oval', 'Овальный']) },
    { key: 'fringe', label: 'Бахрома', kind: 'bool', section: 'extra' },
    { key: 'look', label: 'Ковёр', kind: 'look', section: 'materials', groups: ['Ткань', 'Однотонные'], fallback: FABRIC },
  ],
  sizeFor: (c, key, value) => (key === 'shape' && value === 'round' ? { depth: c.W } : null),
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const shape = c.s('shape');
    const poly = shape === 'rect' ? rectPts(-W / 2, W / 2, -D / 2, D / 2) : ellipsePts(0, 0, W / 2, D / 2, 40);
    b.pl('rug', poly, 0, Math.max(H, 2), c.look('look', FABRIC));
    if (shape === 'rect') b.mark(rectPts(-W / 2 + 60, W / 2 - 60, -D / 2 + 60, D / 2 - 60), true, true);
    if (c.b('fringe') && shape === 'rect') for (const x of [-W / 2 - 40, W / 2]) b.bx('fringe', x, x + 40, -D / 2, D / 2, 0, 2, c.look('look', FABRIC));
    b.outline.push(poly);
    return b.done();
  },
});

registerFamily({
  id: 'curtain',
  passive: true,
  name: 'Шторы',
  thumb: 'front',
  defaults: { kind: 'straight', panels: 2, density: 'dense', overlap: 150, rod: true },
  configs: [
    { id: 'straight', name: 'Прямые', v: {}, size: { width: 1800, depth: 150, height: 2600 } },
    { id: 'tulle', name: 'Тюль', v: { kind: 'tulle', density: 'sheer', panels: 1 }, size: { width: 1800, depth: 120, height: 2600 } },
    { id: 'roman', name: 'Римские', v: { kind: 'roman', panels: 1, rod: false, overlap: 50 }, size: { width: 1300, depth: 80, height: 1500, elevation: 900 } },
    { id: 'roller', name: 'Рулонные', v: { kind: 'roller', panels: 1, rod: false, overlap: 30 }, size: { width: 1260, depth: 60, height: 1500, elevation: 900 } },
  ],
  fields: [
    { key: 'kind', label: 'Вид', kind: 'select', section: 'construction', options: opt(['straight', 'Прямые'], ['tulle', 'Тюль'], ['roman', 'Римские'], ['roller', 'Рулонные']) },
    { key: 'panels', label: 'Полотен', kind: 'number', section: 'elements', min: 1, max: 4, when: (c) => c.s('kind') === 'straight' || c.s('kind') === 'tulle' },
    { key: 'density', label: 'Плотность', kind: 'select', section: 'materials', options: opt(['sheer', 'Прозрачная'], ['light', 'Лёгкая'], ['dense', 'Плотная'], ['blackout', 'Блэкаут']) },
    { key: 'overlap', label: 'Заход за проём (с каждой стороны)', kind: 'length', section: 'size', min: 0, max: 600, hint: 'Шторы привязаны к окну: ширина — проём плюс заходы, крепление — над окном или под потолком' },
    { key: 'rod', label: 'Карниз', kind: 'bool', section: 'construction', when: (c) => c.s('kind') === 'straight' || c.s('kind') === 'tulle' },
    { key: 'look', label: 'Ткань', kind: 'look', section: 'materials', groups: ['Ткань', 'Однотонные'], fallback: FABRIC },
  ],
  states: [{ key: 'open', label: 'Шторы', options: opt(['open', 'Открыты'], ['closed', 'Закрыты']) }],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const look = c.look('look', FABRIC);
    const dens = c.s('density');
    const op = dens === 'sheer' ? 0.3 : dens === 'light' ? 0.6 : dens === 'dense' ? 0.9 : 1;
    const kind = c.s('kind');
    const open = c.st('open') === 'open';
    const yB = -D / 2;
    if (kind === 'roman' || kind === 'roller') {
      // поднимаются: открыто — собраны вверху
      const h = open ? Math.min(H, kind === 'roman' ? 250 : 120) : H;
      b.bx('box', -W / 2, W / 2, yB, yB + Math.min(D, 60), H - 60, H, { color: '#e9eaeb' });
      if (kind === 'roman' && !open) for (let k = 1; k < 5; k++) b.lines.push({ pts: [{ x: -W / 2, y: yB + D / 2 + 1, z: (H * k) / 5 }, { x: W / 2, y: yB + D / 2 + 1, z: (H * k) / 5 }], color: '#8a7f70' });
      b.bx('cloth', -W / 2, W / 2, yB + 10, yB + Math.min(D, 40), H - h, H - 10, look, op);
      b.rectOutline(-W / 2, W / 2, yB, D / 2);
      return b.done();
    }
    if (c.b('rod')) b.tubeX('rod', -W / 2, W / 2, yB + 30, H - 20, 12, { color: '#6b7078' });
    const n = Math.max(1, Math.round(c.n('panels')));
    const each = W / n;
    // складки: волной — чередование глубины
    for (let k = 0; k < n; k++) {
      const left = n === 1 || k < n / 2;
      const w = open ? Math.max(150, each * 0.25) : each;
      const x0 = open ? (left ? -W / 2 + (each * k) / 4 : W / 2 - (each * (n - k)) / 4) : -W / 2 + each * k;
      const folds = Math.max(3, Math.round(w / 60));
      for (let j = 0; j < folds; j++) {
        const fx0 = x0 + (w * j) / folds;
        const fx1 = x0 + (w * (j + 1)) / folds;
        const deep = j % 2 === 0;
        b.bx(`panel:${k}`, fx0, fx1, yB + (deep ? 40 : 60), yB + (deep ? D : D - 30), 0, H - 30, look, op);
      }
    }
    b.rectOutline(-W / 2, W / 2, yB, D / 2);
    return b.done();
  },
});

registerFamily({
  id: 'picture',
  name: 'Картина',
  thumb: 'front',
  defaults: { frame: 'thin', frameW: 30, passepartout: false },
  configs: [
    { id: 'portrait', name: 'Вертикальная', v: {}, size: { width: 500, depth: 30, height: 700, elevation: 1300 } },
    { id: 'landscape', name: 'Горизонтальная', v: {}, size: { width: 900, depth: 30, height: 600, elevation: 1300 } },
    { id: 'canvas', name: 'Холст без рамы', v: { frame: 'none' }, size: { width: 800, depth: 40, height: 800, elevation: 1250 } },
  ],
  fields: [
    { key: 'orient', label: 'Ориентация', kind: 'select', section: 'size', options: opt(['v', 'Вертикальная'], ['h', 'Горизонтальная']) },
    { key: 'frame', label: 'Рама', kind: 'select', section: 'construction', options: opt(['none', 'Без рамы'], ['thin', 'Тонкая'], ['wide', 'Широкая']) },
    { key: 'frameW', label: 'Ширина рамы', kind: 'length', section: 'construction', min: 5, max: 150, when: (c) => c.s('frame') !== 'none' },
    { key: 'passepartout', label: 'Паспарту', kind: 'bool', section: 'construction' },
    { key: 'frameLook', label: 'Рама', kind: 'look', section: 'materials', groups: ['Дерево', 'Металл', 'Однотонные'], fallback: '#2b2d30' },
    { key: 'artLook', label: 'Изображение (основной цвет)', kind: 'look', section: 'materials', groups: ['Однотонные'], fallback: '#7c93a8' },
  ],
  computed: { orient: (c) => (c.W > c.H ? 'h' : 'v') },
  sizeFor: (c, key, value) => (key === 'orient' && value !== (c.W > c.H ? 'h' : 'v') ? { width: c.H, height: c.W } : null),
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const fw = c.s('frame') === 'none' ? 0 : c.n('frameW');
    const yB = -D / 2;
    if (fw) b.bx('frame', -W / 2, W / 2, yB, D / 2 - 3, 0, H, c.look('frameLook', '#2b2d30'));
    const pp = c.b('passepartout') ? Math.min(W, H) * 0.08 : 0;
    if (pp) b.bx('passe', -W / 2 + fw, W / 2 - fw, D / 2 - 4, D / 2 - 2, fw, H - fw, { color: '#f6f3ec' });
    b.bx('art', -W / 2 + fw + pp, W / 2 - fw - pp, D / 2 - 3, D / 2, fw + pp, H - fw - pp, c.look('artLook', '#7c93a8'));
    b.rectOutline(-W / 2, W / 2, yB, D / 2);
    return b.done();
  },
});

registerFamily({
  id: 'clock',
  name: 'Настенные часы',
  thumb: 'front',
  defaults: { shape: 'round', style: 'classic' },
  configs: [
    { id: 'round', name: 'Круглые', v: {}, size: { width: 350, depth: 50, height: 350, elevation: 1700 } },
    { id: 'square', name: 'Квадратные', v: { shape: 'rect' }, size: { width: 300, depth: 50, height: 300, elevation: 1700 } },
  ],
  fields: [
    { key: 'shape', label: 'Форма', kind: 'select', section: 'construction', options: opt(['round', 'Круглые'], ['rect', 'Квадратные']) },
    { key: 'style', label: 'Оформление', kind: 'select', section: 'construction', options: opt(['classic', 'Классика (цифры)'], ['minimal', 'Минимализм (метки)']) },
    { key: 'bodyLook', label: 'Корпус', kind: 'look', section: 'materials', groups: ['Дерево', 'Металл', 'Однотонные', 'Пластик'], fallback: '#2b2d30' },
  ],
  sizeFor: (c, key, value) => (key === 'shape' && value === 'round' ? { height: c.W } : null),
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const shape = c.s('shape');
    faceShape(b, 'frame', shape === 'round' ? 'round' : 'rect', -W / 2, W / 2, 0, H, -D / 2, D / 2 - 5, c.look('bodyLook', '#2b2d30'));
    faceShape(b, 'dial', shape === 'round' ? 'round' : 'rect', -W / 2 + 15, W / 2 - 15, 15, H - 15, D / 2 - 5, D / 2, { color: '#f7f6f2' });
    const cz = H / 2;
    const r = Math.min(W, H) / 2 - 30;
    const y = D / 2 + 2;
    const marks = c.s('style') === 'classic' ? 12 : 4;
    for (let k = 0; k < marks; k++) {
      const a = (2 * Math.PI * k) / marks;
      b.lines.push({ pts: [{ x: Math.sin(a) * r * 0.85, y, z: cz + Math.cos(a) * r * 0.85 }, { x: Math.sin(a) * r, y, z: cz + Math.cos(a) * r }], color: '#2b2d30' });
    }
    b.lines.push({ pts: [{ x: 0, y, z: cz }, { x: r * 0.45, y, z: cz + r * 0.2 }], color: '#2b2d30' });
    b.lines.push({ pts: [{ x: 0, y, z: cz }, { x: -r * 0.1, y, z: cz + r * 0.75 }], color: '#2b2d30' });
    b.rectOutline(-W / 2, W / 2, -D / 2, D / 2);
    return b.done();
  },
});

registerFamily({
  id: 'plant',
  name: 'Растение',
  thumb: 'front',
  defaults: { place: 'floor', potH: 350, potD: 300, pot: 'round', crown: 'round' },
  configs: [
    { id: 'floor', name: 'Напольное', v: {}, size: { width: 600, depth: 600, height: 1400 } },
    { id: 'table', name: 'Настольное', v: { place: 'table', potH: 120, potD: 130 }, size: { width: 250, depth: 250, height: 400, elevation: 750 } },
    { id: 'palm', name: 'Пальма в кашпо', v: { crown: 'palm', pot: 'square', potH: 450, potD: 400 }, size: { width: 1000, depth: 1000, height: 1800 } },
  ],
  fields: [
    { key: 'place', label: 'Где стоит', kind: 'select', section: 'construction', options: opt(['floor', 'На полу'], ['table', 'На столе / подоконнике']) },
    { key: 'potD', label: 'Горшок: диаметр', kind: 'length', section: 'size', min: 60, max: 800 },
    { key: 'potH', label: 'Горшок: высота', kind: 'length', section: 'size', min: 60, max: 1000 },
    { key: 'pot', label: 'Кашпо', kind: 'select', section: 'construction', options: opt(['round', 'Круглое'], ['square', 'Квадратное'], ['basket', 'Корзина']) },
    { key: 'crown', label: 'Крона', kind: 'select', section: 'construction', options: opt(['round', 'Шаровидная'], ['tall', 'Вытянутая'], ['palm', 'Пальма']) },
    { key: 'potLook', label: 'Кашпо', kind: 'look', section: 'materials', groups: ['Керамика', 'Пластик', 'Однотонные', 'Бетон', 'Ткань'], fallback: '#e9e4da' },
  ],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const pd = Math.min(c.n('potD'), W, D);
    const ph = Math.min(c.n('potH'), H - 50);
    const pot = c.s('pot');
    const potL = c.look('potLook', '#e9e4da');
    if (pot === 'square') b.bx('pot', -pd / 2, pd / 2, -pd / 2, pd / 2, 0, ph, potL);
    else b.cyl('pot', 0, 0, pd / 2, pd / 2, 0, ph, pot === 'basket' ? { color: '#b8915c' } : potL);
    b.cyl('soil', 0, 0, pd / 2 - 10, pd / 2 - 10, ph, ph + 5, { color: '#5b4636' }, { noPlan: true });
    const green = { color: '#5f8a55' };
    const crown = c.s('crown');
    const top = H;
    if (crown === 'palm') {
      b.cyl('trunk', 0, 0, 30, 30, ph, top * 0.6, { color: '#7a5c3e' });
      for (let k = 0; k < 7; k++) {
        const a = (2 * Math.PI * k) / 7;
        const ex = (Math.cos(a) * W) / 2;
        const ey = (Math.sin(a) * D) / 2;
        b.pl('leaf', [{ x: 0, y: 0 }, { x: ex - Math.sin(a) * 60, y: ey + Math.cos(a) * 60 }, { x: ex + Math.sin(a) * 60, y: ey - Math.cos(a) * 60 }], top * 0.6, top * 0.6 + 20 + 30 * (k % 3), green);
      }
      b.cyl('crown', 0, 0, 120, 120, top * 0.6, top * 0.75, green, { noPlan: true });
    } else {
      const n = 6;
      const z0 = ph + 30;
      for (let k = 0; k < n; k++) {
        const za = z0 + ((top - z0) * k) / n;
        const zb = z0 + ((top - z0) * (k + 1)) / n;
        const t = (k + 0.5) / n;
        const f = crown === 'tall' ? Math.sin(Math.PI * (0.15 + 0.7 * t)) * 0.7 : Math.sin(Math.PI * t);
        b.cyl('crown', 0, 0, Math.max(30, (W / 2) * f), Math.max(30, (D / 2) * f), za, zb, green, { noEdges: true, ...(k === Math.floor(n / 2) ? {} : { noPlan: true }) });
      }
      b.cyl('stem', 0, 0, 15, 15, ph, z0, { color: '#4b6b42' }, { noPlan: true });
    }
    // контур для проверок — горшок (крона над ним не мешает проходу на уровне пола)
    b.outline.push(pot === 'square' ? rectPts(-pd / 2, pd / 2, -pd / 2, pd / 2) : ellipsePts(0, 0, pd / 2, pd / 2, 20));
    return b.done();
  },
});

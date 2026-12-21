// Шторки и ограждения ванной и душа (13.12.2026, решение пользователя): стекло на ванну (неподвижное, распашное, складное,
// раздвижное), walk-in, ограждения душа без поддона (прямое в нише, Г, П), тканевая штора на штанге (прямая, Г, П, овальная).
// Не препятствие для мебели и прохода (passive); распашная дверь — зона открывания с ⚠.
// Оси предмета: x — ширина, y — к фасаду (спинка/стена на −D/2), лицевая сторона — y = +D/2.
import type { Point } from '../../model/types';
import { ellipsePts, rectPts } from '../furniture/itemSolids';
import { FB, opt, registerFamily, type Ctx } from './core';

const CHROME = '#cdd1d6';
const GLASS = '#cfe3e8';
const FABRIC = '#e8e2d6';

/** Четверть круга — сектор распашной двери: петля (hx, hy), створка длиной r вдоль sx, открывается в +y. */
function sector(hx: number, hy: number, r: number, sx: number): Point[] {
  const pts: Point[] = [{ x: hx, y: hy }];
  for (let k = 0; k <= 8; k++) {
    const a = (Math.PI / 2) * (k / 8);
    pts.push({ x: hx + sx * r * Math.cos(a), y: hy + r * Math.sin(a) });
  }
  return sx > 0 ? pts : [...pts].reverse();
}

/** Отрезки ограждения в осях предмета: лицевой (вдоль x на y = +D/2) и боковые (вдоль y). */
function runs(c: Ctx): { a: Point; b: Point; front: boolean }[] {
  const { W, D } = c;
  const xL = -W / 2;
  const xR = W / 2;
  const yB = -D / 2;
  const yF = D / 2;
  const shape = c.s('shape');
  const side = c.s('side') === 'left' ? -1 : 1;
  const front = { a: { x: xL, y: yF }, b: { x: xR, y: yF }, front: true };
  if (shape === 'L') return [front, { a: { x: side > 0 ? xR : xL, y: yB }, b: { x: side > 0 ? xR : xL, y: yF }, front: false }];
  if (shape === 'U')
    return [
      front,
      { a: { x: xL, y: yB }, b: { x: xL, y: yF }, front: false },
      { a: { x: xR, y: yB }, b: { x: xR, y: yF }, front: false },
    ];
  // прямое: по оси предмета (у стекла на ванну D — толщина профиля)
  return [{ a: { x: xL, y: shape === 'straight' && D <= 120 ? 0 : yF }, b: { x: xR, y: shape === 'straight' && D <= 120 ? 0 : yF }, front: true }];
}

registerFamily({
  id: 'screen',
  passive: true,
  name: 'Шторка / ограждение',
  thumb: 'top',
  defaults: { material: 'glass', shape: 'straight', door: 'none', doorSide: 'left', doorW: 600, thickness: 8, side: 'right' },
  configs: [
    { id: 'bathFixed', name: 'Шторка на ванну неподвижная', v: {}, size: { width: 800, depth: 40, height: 1400, elevation: 600 } },
    { id: 'bathSwing', name: 'Шторка на ванну распашная', v: { door: 'swing', doorW: 800 }, size: { width: 800, depth: 40, height: 1400, elevation: 600 } },
    { id: 'bathFolding', name: 'Шторка на ванну складная', v: { door: 'folding', doorW: 1000 }, size: { width: 1000, depth: 40, height: 1400, elevation: 600 } },
    { id: 'bathSliding', name: 'Шторка на ванну раздвижная', v: { door: 'sliding', doorW: 600 }, size: { width: 1200, depth: 60, height: 1400, elevation: 600 } },
    { id: 'walkIn', name: 'Перегородка walk-in', v: {}, size: { width: 1000, depth: 40, height: 2000 } },
    { id: 'niche', name: 'Ограждение душа в нише (дверь)', v: { door: 'swing', doorW: 700 }, size: { width: 1000, depth: 40, height: 2000 } },
    { id: 'nicheSliding', name: 'Ограждение душа в нише (раздвижное)', v: { door: 'sliding', doorW: 600 }, size: { width: 1200, depth: 60, height: 2000 } },
    { id: 'corner', name: 'Угловое ограждение душа (Г)', v: { shape: 'L', door: 'swing', doorW: 600 }, size: { width: 900, depth: 900, height: 2000 } },
    { id: 'u', name: 'П-образное ограждение душа', v: { shape: 'U', door: 'swing', doorW: 600 }, size: { width: 1200, depth: 900, height: 2000 } },
    { id: 'curtain', name: 'Штора на штанге прямая', v: { material: 'fabric' }, size: { width: 1700, depth: 60, height: 2000 } },
    { id: 'curtainL', name: 'Штора на штанге Г-образная', v: { material: 'fabric', shape: 'L' }, size: { width: 1700, depth: 750, height: 2000 } },
    { id: 'curtainU', name: 'Штора на штанге П-образная', v: { material: 'fabric', shape: 'U' }, size: { width: 1700, depth: 750, height: 2000 } },
    { id: 'curtainOval', name: 'Штора на овальной штанге', v: { material: 'fabric', shape: 'oval' }, size: { width: 1800, depth: 900, height: 2000 } },
  ],
  fields: [
    { key: 'material', label: 'Из чего', kind: 'select', section: 'construction', options: opt(['glass', 'Стекло'], ['fabric', 'Ткань на штанге']) },
    {
      key: 'shape',
      label: 'Форма',
      kind: 'select',
      section: 'construction',
      options: opt(['straight', 'Прямая'], ['L', 'Г-образная (угол)'], ['U', 'П-образная'], ['oval', 'Овальная (вокруг ванны)']),
    },
    { key: 'side', label: 'Боковая часть', kind: 'select', section: 'construction', options: opt(['left', 'Слева'], ['right', 'Справа']), when: (c) => c.s('shape') === 'L' },
    {
      key: 'door',
      label: 'Дверь / открывание',
      kind: 'select',
      section: 'fronts',
      options: opt(['none', 'Неподвижная'], ['swing', 'Распашная'], ['folding', 'Складная'], ['sliding', 'Раздвижная']),
      when: (c) => c.s('material') === 'glass',
    },
    { key: 'doorSide', label: 'Петли', kind: 'select', section: 'fronts', options: opt(['left', 'Слева'], ['right', 'Справа']), when: (c) => c.s('material') === 'glass' && c.s('door') !== 'none' },
    { key: 'doorW', label: 'Ширина двери', kind: 'length', section: 'fronts', min: 300, max: 1200, when: (c) => c.s('material') === 'glass' && c.s('door') !== 'none' },
    { key: 'thickness', label: 'Толщина стекла', kind: 'length', section: 'construction', min: 4, max: 12, when: (c) => c.s('material') === 'glass' },
    { key: 'glassLook', label: 'Стекло', kind: 'look', section: 'materials', groups: ['Стекло'], fallback: GLASS, when: (c) => c.s('material') === 'glass' },
    { key: 'fabricLook', label: 'Ткань', kind: 'look', section: 'materials', groups: ['Ткань', 'Однотонные'], fallback: FABRIC, when: (c) => c.s('material') === 'fabric' },
    { key: 'profileLook', label: 'Профиль / штанга', kind: 'look', section: 'materials', groups: ['Металл'], fallback: CHROME },
  ],
  states: [{ key: 'door', label: 'Дверь', options: opt(['closed', 'Закрыта'], ['open', 'Открыта']), when: (c) => c.s('material') === 'glass' && c.s('door') === 'swing' }],
  build: (c) => {
    const b = new FB();
    const { W, D, H } = c;
    const fabric = c.s('material') === 'fabric';
    const prof = c.look('profileLook', CHROME);
    const T = fabric ? 20 : Math.max(4, c.n('thickness'));
    const look = fabric ? c.look('fabricLook', FABRIC) : c.look('glassLook', GLASS);
    const op = fabric ? undefined : 0.35;
    if (c.s('shape') === 'oval') {
      // овальная штанга вокруг отдельностоящей ванны: штора — кольцом по контуру
      const outer = ellipsePts(0, 0, W / 2, D / 2, 24);
      const inner = ellipsePts(0, 0, W / 2 - T, D / 2 - T, 24);
      b.pl('curtain', outer, 0, H - 30, look, { holes: [inner] });
      b.pl('rod', outer, H - 30, H, prof, { holes: [inner] });
      b.outline.push(outer);
      return b.done();
    }
    for (const r of runs(c)) {
      const horiz = Math.abs(r.a.y - r.b.y) < 0.5;
      const x0 = Math.min(r.a.x, r.b.x);
      const x1 = Math.max(r.a.x, r.b.x);
      const y0 = Math.min(r.a.y, r.b.y);
      const y1 = Math.max(r.a.y, r.b.y);
      // в габарите предмета: у края — внутрь
      const cy = Math.max(-D / 2 + T / 2, Math.min(D / 2 - T / 2, y0));
      const cx = Math.max(-W / 2 + T / 2, Math.min(W / 2 - T / 2, x0));
      const poly = horiz ? rectPts(x0, x1, cy - T / 2, cy + T / 2) : rectPts(cx - T / 2, cx + T / 2, y0, y1);
      b.pl(fabric ? 'curtain' : 'glass', poly, 0, fabric ? H - 30 : H, look, op !== undefined ? { opacity: op } : {});
      if (fabric) b.pl('rod', poly, H - 30, H, prof);
      else b.pl('profile', horiz ? rectPts(x0, x0 + 20, cy - T / 2, cy + T / 2) : rectPts(cx - T / 2, cx + T / 2, y0, y0 + 20), 0, H, prof);
      b.outline.push(poly);
    }
    // распашная дверь на лицевой части: сектор открывания наружу (+y)
    const door = c.s('door');
    if (!fabric && door !== 'none') {
      const f = runs(c).find((r) => r.front)!;
      const dw = Math.min(c.n('doorW'), W);
      const right = c.s('doorSide') === 'right';
      const y = f.a.y;
      const hx = right ? W / 2 : -W / 2;
      const sx = right ? -1 : 1;
      if (door === 'swing') {
        const sec = sector(hx, y, dw, sx);
        b.zone({ key: 'door', name: 'Дверь ограждения', kind: 'door', polys: [sec], half: [sector(hx, y, dw * 0.7, sx)], z0: 0, z1: H, active: c.st('door') === 'open' });
        b.mark(sec.slice(1).length ? (sx > 0 ? sec.slice(1) : sec.slice(0, -1)) : sec, true);
      } else if (door === 'folding') {
        const r = dw / 2;
        const sec = sector(hx, y, r, sx);
        b.zone({ key: 'door', name: 'Складная дверь', kind: 'door', polys: [sec], z0: 0, z1: H, active: false });
        b.mark(sx > 0 ? sec.slice(1) : sec.slice(0, -1), true);
      } else if (door === 'sliding') b.mark([{ x: hx + sx * 40, y: y + 25 }, { x: hx + sx * dw, y: y + 25 }], true);
    }
    return b.done();
  },
});

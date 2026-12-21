// Техника вне кухонных модулей (13.12.2026, решение пользователя): ТВ и компьютер, электропитание, климат, уборка и стирка,
// мелкая техника на столешнице. Одно семейство `gadget`: вид — конфигурация (`kind`), где стоит — `sit`:
//   top — на столешнице / тумбе / столе (садится сверху и ездит вместе с ней, fixtureMount.ts), floor — на полу, wall — на стене.
// `cord` — техника на шнуре: нужна розетка в 1,5 м (⚠ только если на плане есть электрика, gadgetChecks.ts).
// Оси предмета: x — ширина, y — к фасаду (спинка на −D/2), z — от низа предмета.
import { ellipsePts, rectPts, roundRectPts } from '../furniture/itemSolids';
import { FB, registerFamily, type ConfigDef, type Ctx } from './core';

const DARK = '#2b2d30';
const BLACK = '#17181a';
const WHITE = '#f1f2f0';
const GREY = '#9aa0a6';
const METAL = '#c4c8cc';
const SCREEN = '#1d2833';

type Sit = 'top' | 'floor' | 'wall';
type G = { id: string; name: string; kind: string; sit: Sit; size: [number, number, number, number?]; cord?: boolean; v?: Record<string, string | number | boolean> };

/** Виды техники: [ширина, глубина, высота, низ от пола]. */
export const GADGETS: G[] = [
  // ТВ и компьютер
  { id: 'tv32', name: 'Телевизор 32″ на ножках', kind: 'tv', sit: 'top', size: [730, 180, 470], cord: true },
  { id: 'tv43', name: 'Телевизор 43″ на ножках', kind: 'tv', sit: 'top', size: [970, 210, 620], cord: true },
  { id: 'tv55', name: 'Телевизор 55″ на ножках', kind: 'tv', sit: 'top', size: [1235, 250, 780], cord: true },
  { id: 'tv65', name: 'Телевизор 65″ на ножках', kind: 'tv', sit: 'top', size: [1450, 280, 900], cord: true },
  { id: 'tv75', name: 'Телевизор 75″ на ножках', kind: 'tv', sit: 'top', size: [1680, 330, 1030], cord: true },
  { id: 'tv55wall', name: 'Телевизор 55″ на стене', kind: 'tv', sit: 'wall', size: [1235, 60, 710, 1000], cord: true, v: { wall: true } },
  { id: 'tv65wall', name: 'Телевизор 65″ на стене', kind: 'tv', sit: 'wall', size: [1450, 60, 830, 950], cord: true, v: { wall: true } },
  { id: 'tv75wall', name: 'Телевизор 75″ на стене', kind: 'tv', sit: 'wall', size: [1680, 60, 960, 900], cord: true, v: { wall: true } },
  { id: 'soundbar', name: 'Саундбар', kind: 'soundbar', sit: 'top', size: [900, 100, 70], cord: true },
  { id: 'speaker', name: 'Колонка напольная', kind: 'speaker', sit: 'floor', size: [220, 300, 1000], cord: true },
  { id: 'speakerShelf', name: 'Колонка полочная', kind: 'speaker', sit: 'top', size: [170, 230, 300], cord: true },
  { id: 'console', name: 'Игровая приставка / ТВ-приставка', kind: 'box', sit: 'top', size: [300, 260, 90], cord: true },
  { id: 'projector', name: 'Проектор (на потолке)', kind: 'projector', sit: 'wall', size: [320, 260, 120, 2350], cord: true },
  { id: 'projScreen', name: 'Экран для проектора', kind: 'projScreen', sit: 'wall', size: [2200, 80, 1300, 1000] },
  { id: 'pc', name: 'Системный блок', kind: 'pc', sit: 'floor', size: [200, 450, 450], cord: true },
  { id: 'monitor', name: 'Монитор 27″', kind: 'monitor', sit: 'top', size: [615, 220, 520], cord: true },
  { id: 'monitor2', name: 'Два монитора 24″', kind: 'monitor', sit: 'top', size: [1100, 220, 500], cord: true, v: { screens: 2 } },
  { id: 'laptop', name: 'Ноутбук', kind: 'laptop', sit: 'top', size: [360, 250, 240], cord: true },
  { id: 'printer', name: 'Принтер / МФУ', kind: 'box', sit: 'top', size: [420, 360, 250], cord: true },
  { id: 'router', name: 'Роутер', kind: 'router', sit: 'top', size: [220, 140, 170], cord: true },
  // электропитание
  { id: 'inverter', name: 'Инвертор настенный с АВР', kind: 'inverter', sit: 'wall', size: [380, 150, 520, 1200], cord: true },
  { id: 'battery', name: 'Аккумулятор (АКБ)', kind: 'battery', sit: 'floor', size: [450, 250, 550], cord: true },
  { id: 'powerStation', name: 'Зарядная станция', kind: 'station', sit: 'floor', size: [380, 260, 300], cord: true },
  { id: 'ups', name: 'ИБП', kind: 'box', sit: 'floor', size: [150, 400, 230], cord: true },
  // климат
  { id: 'ac', name: 'Кондиционер — внутренний блок', kind: 'ac', sit: 'wall', size: [850, 220, 300, 2050], cord: true },
  { id: 'humidifier', name: 'Увлажнитель воздуха', kind: 'round', sit: 'floor', size: [250, 250, 400], cord: true },
  { id: 'purifier', name: 'Очиститель воздуха', kind: 'tower', sit: 'floor', size: [300, 300, 650], cord: true },
  { id: 'dehumidifier', name: 'Осушитель воздуха', kind: 'tower', sit: 'floor', size: [350, 250, 550], cord: true },
  { id: 'fanFloor', name: 'Вентилятор напольный', kind: 'fan', sit: 'floor', size: [400, 400, 1200], cord: true },
  { id: 'fanTower', name: 'Вентилятор колонный', kind: 'tower', sit: 'floor', size: [250, 250, 1000], cord: true },
  { id: 'convector', name: 'Электроконвектор', kind: 'convector', sit: 'wall', size: [800, 90, 450, 150], cord: true },
  { id: 'oilHeater', name: 'Масляный обогреватель', kind: 'oil', sit: 'floor', size: [600, 250, 650], cord: true },
  { id: 'irPanel', name: 'ИК-панель (на стене)', kind: 'panel', sit: 'wall', size: [1000, 40, 300, 1800], cord: true },
  { id: 'boiler', name: 'Бойлер (накопительный)', kind: 'boiler', sit: 'wall', size: [450, 470, 800, 1300], cord: true },
  { id: 'boilerFlat', name: 'Бойлер плоский', kind: 'box', sit: 'wall', size: [800, 270, 500, 1500], cord: true },
  { id: 'waterHeater', name: 'Проточный водонагреватель', kind: 'box', sit: 'wall', size: [220, 100, 360, 1200], cord: true },
  { id: 'radiator', name: 'Радиатор (батарея)', kind: 'radiator', sit: 'wall', size: [800, 100, 500, 150] },
  // уборка и стирка
  { id: 'vacuum', name: 'Пылесос', kind: 'vacuum', sit: 'floor', size: [300, 450, 300], cord: true },
  { id: 'robot', name: 'Робот-пылесос с базой', kind: 'robot', sit: 'floor', size: [350, 500, 450], cord: true },
  { id: 'stickVac', name: 'Вертикальный пылесос с док-станцией', kind: 'stick', sit: 'floor', size: [300, 300, 1200], cord: true },
  { id: 'ironing', name: 'Гладильная доска', kind: 'ironing', sit: 'floor', size: [1300, 400, 900] },
  { id: 'laundryColumn', name: 'Колонна: стиральная + сушильная', kind: 'column', sit: 'floor', size: [600, 650, 1750], cord: true },
  // мелкая техника на столешнице
  { id: 'kettle', name: 'Чайник', kind: 'kettle', sit: 'top', size: [220, 170, 250], cord: true },
  { id: 'multicooker', name: 'Мультиварка', kind: 'round', sit: 'top', size: [300, 300, 250], cord: true },
  { id: 'toaster', name: 'Тостер', kind: 'box', sit: 'top', size: [300, 180, 200], cord: true },
  { id: 'blender', name: 'Блендер', kind: 'blender', sit: 'top', size: [180, 180, 420], cord: true },
  { id: 'mixer', name: 'Кухонная машина', kind: 'mixer', sit: 'top', size: [380, 250, 350], cord: true },
];

/** Конфигурации семейства из таблицы. */
const configs: ConfigDef[] = GADGETS.map((g) => ({
  id: g.id,
  name: g.name,
  v: { kind: g.kind, sit: g.sit, cord: !!g.cord, ...(g.v ?? {}) },
  size: { width: g.size[0], depth: g.size[1], height: g.size[2], elevation: g.size[3] ?? 0 },
}));

/** Вид техники по конфигурации. */
export const gadgetOf = (config: string | undefined): G | undefined => GADGETS.find((g) => g.id === config);

function build(c: Ctx) {
  const b = new FB();
  const { W, D, H } = c;
  const xL = -W / 2;
  const xR = W / 2;
  const yB = -D / 2;
  const yF = D / 2;
  const body = c.look('bodyLook', c.s('kind') === 'tv' || c.s('kind') === 'monitor' || c.s('kind') === 'laptop' ? BLACK : WHITE);
  const dark = { color: DARK };
  const k = c.s('kind');
  switch (k) {
    case 'tv': {
      const wall = c.b('wall');
      const panelD = Math.min(D, 60);
      const py0 = wall ? yB : -panelD / 2;
      const legH = wall ? 0 : Math.min(H * 0.12, 90);
      b.bx('panel', xL, xR, py0, py0 + panelD, legH, H, body);
      b.bx('screen', xL + 15, xR - 15, py0 + panelD - 2, py0 + panelD, legH + 15, H - 15, { color: SCREEN });
      if (wall) b.bx('bracket', -150, 150, yB, yB + 10, H * 0.3, H * 0.7, dark);
      else for (const x of [xL + W * 0.15, xR - W * 0.15 - 60]) b.bx('leg', x, x + 60, yB, yF, 0, legH, dark);
      break;
    }
    case 'monitor': {
      const n = Math.max(1, Math.round(c.n('screens') || 1));
      const sw = (W - (n - 1) * 20) / n;
      for (let i = 0; i < n; i++) {
        const x0 = xL + i * (sw + 20);
        b.bx('panel', x0, x0 + sw, -20, 20, 120, H, body);
        b.bx('screen', x0 + 10, x0 + sw - 10, 18, 20, 130, H - 10, { color: SCREEN });
        b.bx('stand', x0 + sw / 2 - 30, x0 + sw / 2 + 30, -40, -20, 0, 200, dark);
        b.bx('base', x0 + sw / 2 - 120, x0 + sw / 2 + 120, yB, yF, 0, 12, dark);
      }
      break;
    }
    case 'laptop':
      b.bx('base', xL, xR, yB + 20, yF, 0, 20, { color: GREY });
      b.bx('lid', xL, xR, yB, yB + 20, 20, H, { color: GREY });
      b.bx('screen', xL + 15, xR - 15, yB + 18, yB + 20, 35, H - 15, { color: SCREEN });
      break;
    case 'soundbar':
      b.bx('body', xL, xR, yB, yF, 0, H, dark);
      b.bx('grille', xL + 20, xR - 20, yF - 2, yF, 10, H - 10, { color: BLACK });
      b.bx('foot', xL + 40, xR - 40, yB + 10, yF - 10, 0, 5, { color: BLACK });
      break;
    case 'speaker':
      b.bx('body', xL, xR, yB, yF, 0, H, dark);
      b.cyl('cone', 0, yF - 1, W * 0.3, 1, H * 0.25, H * 0.25 + 2, { color: BLACK }, { noPlan: true });
      b.bx('driver', -W * 0.3, W * 0.3, yF - 2, yF, H * 0.55, H * 0.85, { color: BLACK });
      b.bx('plinth', xL, xR, yB, yF, 0, 15, { color: BLACK });
      break;
    case 'projector':
      b.bx('body', xL, xR, yB, yF, 0, H * 0.7, { color: WHITE });
      b.cyl('lens', xL + W * 0.25, yF - 10, 35, 10, H * 0.15, H * 0.55, { color: BLACK }, { noPlan: true });
      b.bx('mount', -40, 40, -40, 40, H * 0.7, H, dark);
      break;
    case 'projScreen':
      b.bx('case', xL, xR, yB, yF, H - 80, H, dark);
      b.bx('canvas', xL + 40, xR - 40, yB + 30, yB + 32, 0, H - 80, { color: WHITE });
      b.bx('bar', xL + 40, xR - 40, yB + 25, yB + 40, 0, 20, dark);
      break;
    case 'pc':
      b.bx('body', xL, xR, yB, yF, 30, H, dark);
      b.bx('front', xL + 10, xR - 10, yF - 2, yF, 60, H - 30, { color: BLACK });
      b.bx('feet', xL, xR, yB + 20, yF - 20, 0, 30, { color: BLACK });
      break;
    case 'router':
      b.bx('body', xL, xR, yB, yF, 0, 40, { color: WHITE });
      for (const x of [xL + 20, 0, xR - 28]) b.bx('antenna', x, x + 8, yB, yB + 8, 40, H, dark);
      break;
    case 'inverter':
      b.bx('body', xL, xR, yB, yF, 60, H, { color: WHITE });
      b.bx('display', -W * 0.3, W * 0.3, yF - 2, yF, H * 0.65, H * 0.85, { color: SCREEN });
      b.bx('vent', xL + 30, xR - 30, yF - 2, yF, 90, 140, { color: GREY });
      b.bx('cables', -60, 60, yB, yB + 60, 0, 60, dark);
      break;
    case 'battery':
      b.bx('body', xL, xR, yB, yF, 0, H - 30, { color: GREY });
      b.bx('top', xL, xR, yB, yF, H - 30, H - 10, dark);
      for (const x of [xL + 60, xR - 100]) b.bx('terminal', x, x + 40, -20, 20, H - 10, H, { color: '#c0392b' });
      break;
    case 'station':
      b.bx('body', xL, xR, yB, yF, 0, H - 40, dark);
      b.bx('panel', xL + 20, xR - 20, yF - 2, yF, 30, H - 80, { color: SCREEN });
      b.bx('handle', xL + 40, xR - 40, -20, 20, H - 40, H, dark);
      break;
    case 'ac':
      b.pl('body', roundRectPts(xL, xR, yB, yF, 40), H * 0.2, H, { color: WHITE });
      b.bx('louver', xL + 30, xR - 30, yF - 40, yF, 0, H * 0.2, { color: GREY });
      b.bx('display', xR - 120, xR - 40, yF - 2, yF, H * 0.4, H * 0.55, { color: SCREEN });
      break;
    case 'round':
      b.cyl('body', 0, 0, W / 2, D / 2, 0, H * 0.8, { color: WHITE });
      b.cyl('lid', 0, 0, W / 2 - 10, D / 2 - 10, H * 0.8, H, { color: GREY });
      b.cyl('knob', 0, yF - 15, 15, 10, H * 0.4, H * 0.5, dark, { noPlan: true });
      break;
    case 'tower':
      b.pl('body', roundRectPts(xL, xR, yB, yF, Math.min(W, D) / 3), 40, H, { color: WHITE });
      b.bx('grille', xL + 30, xR - 30, yF - 2, yF, H * 0.15, H * 0.8, { color: GREY });
      b.pl('base', roundRectPts(xL, xR, yB, yF, Math.min(W, D) / 3), 0, 40, dark);
      break;
    case 'fan':
      b.cyl('base', 0, 0, W / 2, D / 2, 0, 30, dark);
      b.cyl('pole', 0, 0, 15, 15, 30, H - W / 2, { color: GREY }, { noPlan: true });
      b.bx('grille', xL, xR, -40, 40, H - W, H, { color: GREY }, 0.5);
      break;
    case 'convector':
      b.bx('body', xL, xR, yB, yF, 0, H, { color: WHITE });
      b.bx('vent', xL + 30, xR - 30, yF - 2, yF, H - 60, H - 20, { color: GREY });
      b.bx('thermostat', xR - 90, xR - 20, yF - 2, yF, H * 0.3, H * 0.6, dark);
      break;
    case 'oil': {
      const n = Math.max(5, Math.round(W / 70));
      for (let i = 0; i < n; i++) {
        const x0 = xL + (W * i) / n + 5;
        b.bx('fin', x0, x0 + W / n - 10, yB + 40, yF - 40, 60, H, { color: WHITE });
      }
      b.bx('feet', xL + 60, xR - 60, yB, yF, 0, 60, dark);
      break;
    }
    case 'panel':
      b.bx('body', xL, xR, yB, yF, 0, H, { color: WHITE });
      b.bx('frame', xL, xR, yF - 2, yF, 0, 20, { color: GREY });
      b.bx('frame', xL, xR, yF - 2, yF, H - 20, H, { color: GREY });
      break;
    case 'boiler':
      b.cyl('tank', 0, 0, W / 2, D / 2, 60, H, { color: WHITE });
      b.bx('pipes', -60, 60, -20, 20, 0, 60, { color: METAL });
      b.bx('display', -60, 60, yF - 20, yF - 10, H * 0.45, H * 0.6, dark);
      break;
    case 'radiator': {
      const n = Math.max(4, Math.round(W / 80));
      for (let i = 0; i < n; i++) {
        const x0 = xL + (W * i) / n + 5;
        b.bx('section', x0, x0 + W / n - 10, yB + 20, yF, 0, H, { color: WHITE });
      }
      b.bx('pipe', xL, xL + 5, yB, yB + 20, H - 60, H - 40, { color: METAL });
      break;
    }
    case 'vacuum':
      b.pl('body', ellipsePts(0, 0, W / 2, D / 2, 20), 40, H * 0.7, { color: GREY });
      b.cyl('wheel', xL + 40, yB + 60, 40, 30, 0, 80, dark);
      b.cyl('wheel', xR - 40, yB + 60, 40, 30, 0, 80, dark);
      b.bx('handle', -30, 30, yF - 60, yF - 30, H * 0.7, H, dark);
      break;
    case 'robot':
      b.bx('base', xL, xR, yB, yB + 150, 0, H, { color: WHITE });
      b.cyl('robot', 0, yF - W / 2, W / 2, W / 2, 0, 95, dark);
      b.cyl('sensor', 0, yF - W / 2, 40, 40, 95, 105, { color: GREY }, { noPlan: true });
      break;
    case 'stick':
      b.bx('dock', xL, xR, yB, yB + 120, 0, H, { color: WHITE });
      b.cyl('tube', 0, 0, 25, 25, 40, H - 200, { color: GREY }, { noPlan: true });
      b.pl('head', roundRectPts(xL + 20, xR - 20, -40, yF, 20), 0, 40, dark);
      break;
    case 'ironing':
      b.pl('board', [{ x: xL, y: yB }, { x: xR - 200, y: yB }, { x: xR, y: 0 }, { x: xR - 200, y: yF }, { x: xL, y: yF }], H - 25, H, { color: '#d8dde3' });
      b.bx('leg', xL + W * 0.25, xL + W * 0.25 + 25, yB + 30, yF - 30, 0, H - 25, { color: METAL });
      b.bx('leg', xL + W * 0.55, xL + W * 0.55 + 25, yB + 30, yF - 30, 0, H - 25, { color: METAL });
      break;
    case 'column': {
      const h = H / 2;
      for (const [z0, key] of [
        [0, 'washer'],
        [h, 'dryer'],
      ] as const) {
        b.bx(key, xL, xR, yB, yF - 30, z0, z0 + h - 5, { color: WHITE });
        b.cyl(key + 'Door', 0, yF - 15, W * 0.3, 15, z0 + h * 0.2, z0 + h * 0.8, { color: GREY }, { noPlan: true });
      }
      b.bx('kit', xL, xR, yB, yF - 30, h - 5, h, { color: GREY });
      break;
    }
    case 'kettle':
      b.cyl('base', 0, 0, W / 2 - 20, D / 2, 0, 25, dark);
      b.cyl('body', 0, 0, W / 2 - 30, D / 2 - 10, 25, H - 20, { color: WHITE });
      b.bx('handle', xR - 40, xR, -20, 20, 60, H - 40, dark);
      break;
    case 'coffee':
      b.bx('body', xL, xR, yB, yF - 80, 0, H, { color: BLACK });
      b.bx('tray', xL + 20, xR - 20, yF - 80, yF, 0, 30, dark);
      b.bx('spout', -30, 30, yF - 110, yF - 60, H * 0.55, H * 0.65, { color: METAL });
      break;
    case 'micro':
      b.bx('body', xL, xR, yB, yF, 0, H, { color: GREY });
      b.bx('door', xL + 20, xR - 120, yF - 2, yF, 30, H - 30, { color: SCREEN });
      b.bx('panel', xR - 110, xR - 20, yF - 2, yF, 30, H - 30, dark);
      break;
    case 'blender':
      b.bx('motor', xL, xR, yB, yF, 0, H * 0.3, dark);
      b.cyl('jug', 0, 0, W / 2 - 20, D / 2 - 20, H * 0.3, H - 30, { color: '#d9eef2' }, { opacity: 0.6 });
      b.cyl('lid', 0, 0, W / 2 - 25, D / 2 - 25, H - 30, H, dark);
      break;
    case 'mixer':
      b.bx('base', xL, xR, yB, yF, 0, 40, { color: WHITE });
      b.bx('column', xL, xL + 90, yB, yB + 120, 40, H, { color: WHITE });
      b.bx('head', xL, xR - 40, yB, yB + 120, H - 100, H, { color: WHITE });
      b.cyl('bowl', 40, 0, Math.min(100, D / 2 - 5), Math.min(100, D / 2 - 5), 40, 200, { color: METAL });
      break;
    default:
      // коробка с лицевой панелью и ножками (приставка, принтер, ИБП, тостер, проточный…)
      b.bx('body', xL, xR, yB, yF, 10, H, { color: k === 'box' && c.s('sit') === 'wall' ? WHITE : DARK });
      b.bx('front', xL + 15, xR - 15, yF - 2, yF, 25, H - 15, { color: GREY });
      b.bx('feet', xL + 15, xR - 15, yB + 15, yF - 15, 0, 10, { color: BLACK });
  }
  b.outline.push(k === 'round' || k === 'boiler' ? ellipsePts(0, 0, W / 2, D / 2, 20) : rectPts(xL, xR, yB, yF));
  return b.done();
}

registerFamily({
  id: 'gadget',
  name: 'Техника',
  thumb: 'front',
  defaults: { kind: 'box', sit: 'floor', cord: true, wall: false, screens: 1 },
  configs,
  fields: [
    { key: 'cord', label: 'На шнуре (нужна розетка рядом)', kind: 'bool', section: 'extra', hint: 'Есть точки электрики на плане — проверим, что розетка не дальше 1,5 м' },
    { key: 'bodyLook', label: 'Корпус', kind: 'look', section: 'materials', groups: ['Однотонные', 'Металл', 'Пластик'], fallback: WHITE },
  ],
  build,
});

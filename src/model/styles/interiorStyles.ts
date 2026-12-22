// Стили интерьера (ТЗ §10б, решения 14–15.12.2026): набор отделки на всю квартиру или отмеченные комнаты —
// пол, стены, потолок (с учётом типа комнаты: в ванной плитка вместо ламината), вид мебели (корпус, фасады, столешница,
// ручки, обивка, дерево и металл), полотна дверей. Только данные: применение — commands/styleActions.ts.
// Материалы отделки — стандартные (std-…) или «материалы стилей» (style-…): копия стандартного со своим названием и цветом,
// попадает в проект при первом применении (правки пользователя — цена, ссылка — потом не затираются).
// Материалы мебели — id из model/materials.ts; цвет ручек — материал «Металл» (его цвет).
import type { CeilingDecorKind, FinishMaterial } from '../finish';
import type { FacadeStyle, HandleKind } from '../cabinet';
import { STD_MATERIALS } from '../finishCatalog';
import { MORE_STYLES, STYLE_TONES, type StyleTone } from './styleTones';

/** Куда относится комната: жилая, мокрая (ванная, туалет), служебная (кухня, прихожая, коридор, балкон). */
export type StyleArea = 'living' | 'wet' | 'service';
export const STYLE_AREAS: StyleArea[] = ['living', 'wet', 'service'];
export const STYLE_AREA_NAMES: Record<StyleArea, string> = { living: 'Жилые комнаты', wet: 'Ванная и туалет', service: 'Кухня, прихожая, коридор, балкон' };

export function styleAreaOf(roomType: string | undefined): StyleArea {
  if (roomType === 'bathroom' || roomType === 'toilet') return 'wet';
  if (roomType === 'kitchen' || roomType === 'hallway' || roomType === 'corridor' || roomType === 'balcony') return 'service';
  return 'living';
}

/** Поверхность: материал отделки и, для краски, свой цвет. */
export interface StyleSurface {
  material: string;
  color?: string;
}

/** Вид мебели. Значения — id материалов мебели (model/materials.ts) или «#rrggbb». */
export interface StyleFurniture {
  body: string;
  facade: string;
  /** Нижние кухонные шкафы — другой фасад (двухцветная кухня); нет — как facade. */
  facadeLower?: string;
  countertop: string;
  /** Цвет ручек — материал «Металл» или #цвет. */
  handleColor: string;
  /** Конструкция (общая для всех вариантов отделки): вид ручек и фасадов — меняются только по галочке. */
  handle?: HandleKind;
  facadeStyle?: FacadeStyle;
  /** Не-корпусная мебель: обивка, дерево (рамы, полки), металл (ножки, смесители). */
  soft: string;
  wood: string;
  metal: string;
  /** Полотна межкомнатных дверей; нет — не меняются. */
  door?: string;
}

export interface InteriorStyle {
  id: string;
  name: string;
  /** Короткое описание в карточке. */
  hint: string;
  floor: Record<StyleArea, string>;
  walls: Record<StyleArea, StyleSurface>;
  ceiling: Record<StyleArea, StyleSurface>;
  /** Декор потолка по периметру (в мокрых комнатах — нет). */
  decor?: CeilingDecorKind[];
  furniture: StyleFurniture;
  /** Свой стиль: из браузера («Мои стили»), с копиями своих материалов отделки (переносится между проектами). */
  own?: boolean;
  materials?: FinishMaterial[];
}

// ───── материалы стилей (копии стандартных с цветом) ─────

const STD = new Map(STD_MATERIALS.map((m) => [m.id, m]));
const sm = (key: string, base: string, name: string, color: string, extra: Partial<FinishMaterial> = {}): FinishMaterial => ({ ...STD.get(base)!, id: `style-${key}`, name, color, ...extra });

export const STYLE_MATERIALS: FinishMaterial[] = [
  // пол
  sm('eng-oakLight', 'std-engineered', 'Инженерная доска 1900×190, дуб светлый', '#d6bd96'),
  sm('eng-oak', 'std-engineered', 'Инженерная доска 1900×190, дуб натуральный', '#b88d5f'),
  sm('eng-walnut', 'std-engineered', 'Инженерная доска 1900×190, орех', '#6e4c34'),
  sm('vinyl-light', 'std-vinyl', 'Кварцвинил 1220×180, светлый', '#dcd2c2'),
  sm('pboard-oak', 'std-parquetBoard', 'Паркетная доска 2200×190, дуб натуральный', '#b88a5c'),
  sm('pboard-oakLight', 'std-parquetBoard', 'Паркетная доска 2200×190, дуб светлый', '#d8c29e'),
  sm('parquet-oak', 'std-parquet', 'Штучный паркет 420×70 (ёлочка), дуб натуральный', '#b0804f'),
  sm('tile-light', 'std-floorTile', 'Плитка напольная 600×600, светлая', '#e7e3db'),
  sm('tile-concrete', 'std-floorTile', 'Плитка напольная 600×600 «бетон»', '#a4a29d'),
  sm('tile-marble', 'std-floorTile', 'Плитка напольная 600×600 «мрамор белый»', '#ecebe6'),
  sm('tile-stone', 'std-floorTile', 'Плитка напольная 600×600 «камень серый»', '#9d978d'),
  sm('tile-grey', 'std-floorTile', 'Керамогранит 600×600, серый', '#8f9195'),
  sm('porc-light', 'std-floorTile', 'Керамогранит 1200×600, светло-серый', '#d2d2cf', { length: 1200, width: 600, pack: 1.44 }),
  sm('ceramic-warm', 'std-ceramic', 'Плитка керамическая 300×300, тёплая', '#e3d6c3'),
  // стены
  sm('wtile-white', 'std-wallTile', 'Плитка настенная 300×600, белая', '#f4f4f1'),
  sm('wtile-concrete', 'std-wallTile', 'Плитка настенная 300×600 «бетон тёмный»', '#6f6f6c'),
  sm('wtile-marble', 'std-wallTile', 'Плитка настенная 300×600 «мрамор»', '#efeeea'),
  sm('wtile-stone', 'std-wallTile', 'Плитка настенная 300×600 «камень серый»', '#a19b91'),
  sm('wporc-light', 'std-wallPorcelain', 'Керамогранит настенный 1200×600, светлый', '#dcdad5'),
  sm('wporc-grey', 'std-wallPorcelain', 'Керамогранит настенный 1200×600, серый', '#9a9ca0'),
  sm('plaster-concrete', 'std-decorPlaster', 'Декоративная штукатурка «бетон»', '#a8a59f'),
  // пол и стены новых стилей и гамм (22.12.2026)
  sm('eng-oakWhite', 'std-engineered', 'Инженерная доска 1900×190, дуб выбеленный', '#e2d5bf'),
  sm('eng-oakSmoked', 'std-engineered', 'Инженерная доска 1900×190, дуб морёный', '#5b4636'),
  sm('eng-cherry', 'std-engineered', 'Инженерная доска 1900×190, вишня', '#8f4d34'),
  sm('vinyl-oak', 'std-vinyl', 'Кварцвинил 1220×180, дуб тёплый', '#c4a37b'),
  sm('pboard-oakWhite', 'std-parquetBoard', 'Паркетная доска 2200×190, дуб выбеленный', '#e4d9c6'),
  sm('parquet-walnut', 'std-parquet', 'Штучный паркет 420×70 (ёлочка), орех', '#6f4a32'),
  sm('parquet-oakLight', 'std-parquet', 'Штучный паркет 420×70 (ёлочка), дуб светлый', '#d5bd97'),
  sm('tile-graphite', 'std-floorTile', 'Керамогранит 600×600, графит', '#4b4d50'),
  sm('tile-sand', 'std-floorTile', 'Плитка напольная 600×600, песочная', '#d9ccb6'),
  sm('tile-travertine', 'std-floorTile', 'Плитка напольная 600×600 «травертин»', '#dccdb3'),
  sm('tile-marbleBlack', 'std-floorTile', 'Плитка напольная 600×600 «мрамор чёрный»', '#2f2f32'),
  sm('tile-blue', 'std-ceramic', 'Плитка напольная 200×200, голубая', '#8fb0c4', { length: 200, width: 200, pack: 1 }),
  sm('tile-turquoise', 'std-ceramic', 'Плитка напольная 200×200, бирюзовая', '#5fa5a0', { length: 200, width: 200, pack: 1 }),
  sm('tile-pink', 'std-ceramic', 'Плитка напольная 200×200, розовая', '#e0b9b2', { length: 200, width: 200, pack: 1 }),
  sm('ceramic-terracotta', 'std-ceramic', 'Плитка керамическая 300×300, терракота', '#b96f4f'),
  sm('wtile-metro', 'std-wallTile', 'Плитка «кабанчик» 200×100, белая', '#f3f1ea', { length: 200, width: 100, pattern: 'offset', pack: 1 }),
  sm('wtile-green', 'std-wallTile', 'Плитка «кабанчик» 200×100, тёмно-зелёная', '#2f6350', { length: 200, width: 100, pattern: 'offset', pack: 1 }),
  sm('wtile-navy', 'std-wallTile', 'Плитка «кабанчик» 200×100, тёмно-синяя', '#2f4566', { length: 200, width: 100, pattern: 'offset', pack: 1 }),
  sm('wtile-blue', 'std-wallTile', 'Плитка настенная 200×65, голубая', '#9dbccd', { length: 200, width: 65, pack: 1 }),
  sm('wtile-pink', 'std-wallTile', 'Плитка настенная 200×65, розовая', '#e2b9b1', { length: 200, width: 65, pack: 1 }),
  sm('wtile-olive', 'std-wallTile', 'Плитка настенная 200×65, оливковая', '#a3a583', { length: 200, width: 65, pack: 1 }),
  sm('wtile-turquoise', 'std-wallTile', 'Плитка глазурь 100×100, бирюзовая', '#4f9f9b', { length: 100, width: 100, pack: 1 }),
  sm('wtile-cobalt', 'std-wallTile', 'Плитка глазурь 100×100, синяя', '#2f5d9c', { length: 100, width: 100, pack: 1 }),
  sm('wtile-mustard', 'std-wallTile', 'Плитка глазурь 100×100, горчичная', '#d3a544', { length: 100, width: 100, pack: 1 }),
  sm('wtile-terracotta', 'std-wallTile', 'Плитка глазурь 100×100, терракота', '#bd7153', { length: 100, width: 100, pack: 1 }),
  sm('wtile-sand', 'std-wallTile', 'Плитка настенная 300×600, песочная', '#dccfb9'),
  sm('wtile-travertine', 'std-wallTile', 'Плитка настенная 300×600 «травертин»', '#e0d2ba'),
  sm('wtile-marbleBlack', 'std-wallTile', 'Плитка настенная 300×600 «мрамор чёрный»', '#303033'),
  sm('wporc-sand', 'std-wallPorcelain', 'Керамогранит настенный 1200×600, песочный', '#d8ccb8'),
  sm('wporc-graphite', 'std-wallPorcelain', 'Керамогранит настенный 1200×600, графит', '#505256'),
  sm('plaster-white', 'std-decorPlaster', 'Декоративная штукатурка, белая', '#f0eee8'),
  sm('plaster-sand', 'std-decorPlaster', 'Декоративная штукатурка, песочная', '#d9c8ae'),
  sm('plaster-clay', 'std-decorPlaster', 'Декоративная штукатурка, глина', '#c79f80'),
  sm('plaster-terracotta', 'std-decorPlaster', 'Декоративная штукатурка, терракота', '#b4694c'),
  sm('plaster-green', 'std-decorPlaster', 'Декоративная штукатурка, серо-зелёная', '#a3a88f'),
  sm('plaster-graphite', 'std-decorPlaster', 'Декоративная штукатурка, графит', '#55565a'),
  sm('wallpaper-cream', 'std-wallpaper', 'Обои 1,06 × 10,05 м, кремовые', '#eadfc6'),
  sm('wallpaper-burgundy', 'std-wallpaper', 'Обои 1,06 × 10,05 м, бордовые', '#6e2f36'),
];

const STYLE_BY_ID = new Map(STYLE_MATERIALS.map((m) => [m.id, m]));
export const styleMaterial = (id: string): FinishMaterial | undefined => STYLE_BY_ID.get(id);

// ───── краски ─────

const WHITE = '#f4f3ef';
const LIGHT_GREY = '#e3e3e0';
const CASHMERE = '#e6dccb';
const WARM_BEIGE = '#e9dfcf';
const PROVENCE = '#f1ebdf';
const GREY = '#c8cacc';
const GRAPHITE = '#56595c';

const paint = (color: string): StyleSurface => ({ material: 'std-paint', color });
const ceilingPaint = (color = '#ffffff'): StyleSurface => ({ material: 'std-ceilingPaint', color });
const stretch: StyleSurface = { material: 'std-stretch' };
const same = <T>(x: T, wet?: T): Record<StyleArea, T> => ({ living: x, service: x, wet: wet ?? x });

/** Готовые стили (состав — черновик 15.12.2026, правится). */
export const INTERIOR_STYLES: InteriorStyle[] = [
  {
    id: 'scandi',
    name: 'Скандинавский',
    hint: 'Светлое дерево, белые стены, чёрные ручки, серый текстиль',
    floor: { living: 'style-eng-oakLight', service: 'style-tile-light', wet: 'style-tile-light' },
    walls: { living: paint(WHITE), service: paint(WHITE), wet: { material: 'style-wtile-white' } },
    ceiling: same(ceilingPaint()),
    furniture: {
      body: 'white-matte',
      facade: 'white-matte',
      facadeLower: 'oak-light',
      countertop: 'oak-light',
      handleColor: 'metal-black',
      handle: 'bar',
      facadeStyle: 'flat',
      soft: 'fabric-grey',
      wood: 'oak-light',
      metal: 'metal-black',
      door: 'white-matte',
    },
  },
  {
    id: 'minimal',
    name: 'Минимализм',
    hint: 'Без лишнего: светлые однотонные поверхности, фасады без ручек, световые линии',
    floor: { living: 'style-vinyl-light', service: 'style-porc-light', wet: 'style-porc-light' },
    walls: { living: paint(LIGHT_GREY), service: paint(LIGHT_GREY), wet: { material: 'style-wporc-light' } },
    ceiling: same(stretch),
    decor: ['lightLine'],
    furniture: {
      body: 'white-matte',
      facade: 'white-matte',
      countertop: 'acrylic-white',
      handleColor: 'chrome',
      handle: 'gola',
      facadeStyle: 'flat',
      soft: 'fabric-grey',
      wood: 'oak-light',
      metal: 'metal-black',
      door: 'white-matte',
    },
  },
  {
    id: 'loft',
    name: 'Лофт',
    hint: 'Бетон, тёмное дерево, графит, чёрный металл, кожа',
    floor: { living: 'style-eng-walnut', service: 'style-tile-concrete', wet: 'style-tile-concrete' },
    walls: { living: { material: 'style-plaster-concrete' }, service: { material: 'style-plaster-concrete' }, wet: { material: 'style-wtile-concrete' } },
    ceiling: { living: ceilingPaint(GRAPHITE), service: ceilingPaint(GRAPHITE), wet: ceilingPaint() },
    furniture: {
      body: 'graphite',
      facade: 'graphite',
      facadeLower: 'walnut',
      countertop: 'concrete-dark',
      handleColor: 'metal-black',
      handle: 'bar',
      facadeStyle: 'flat',
      soft: 'leather-brown',
      wood: 'walnut',
      metal: 'metal-black',
      door: 'graphite',
    },
  },
  {
    id: 'classic',
    name: 'Современная классика',
    hint: 'Тёплые светлые стены, фасады с рамкой, мрамор, латунь',
    floor: { living: 'style-pboard-oak', service: 'style-tile-marble', wet: 'style-tile-marble' },
    walls: { living: paint(CASHMERE), service: paint(CASHMERE), wet: { material: 'style-wtile-marble' } },
    ceiling: same(ceilingPaint()),
    decor: ['cornice'],
    furniture: {
      body: 'white-matte',
      facade: 'cashmere',
      countertop: 'marble-white',
      handleColor: 'brass',
      handle: 'knob',
      facadeStyle: 'frame',
      soft: 'velvet-terra',
      wood: 'oak-natural',
      metal: 'brass',
      door: 'white-matte',
    },
  },
  {
    id: 'japandi',
    name: 'Джапанди',
    hint: 'Натуральный дуб, тёплый бежевый, камень, спокойные ткани',
    floor: { living: 'style-eng-oak', service: 'style-tile-stone', wet: 'style-tile-stone' },
    walls: { living: paint(WARM_BEIGE), service: paint(WARM_BEIGE), wet: { material: 'style-wtile-stone' } },
    ceiling: same(ceilingPaint()),
    furniture: {
      body: 'oak-natural',
      facade: 'cashmere',
      facadeLower: 'oak-natural',
      countertop: 'stone-grey',
      handleColor: 'metal-black',
      handle: 'edge',
      facadeStyle: 'flat',
      soft: 'fabric-beige',
      wood: 'oak-natural',
      metal: 'metal-black',
      door: 'oak-natural',
    },
  },
  {
    id: 'neoclassic',
    name: 'Неоклассика',
    hint: 'Паркет ёлочкой, молдинги и карниз, мрамор, латунь, глубокий синий',
    floor: { living: 'style-parquet-oak', service: 'style-tile-marble', wet: 'style-tile-marble' },
    walls: { living: paint(CASHMERE), service: paint(CASHMERE), wet: { material: 'style-wtile-marble' } },
    ceiling: same(ceilingPaint()),
    decor: ['cornice', 'molding'],
    furniture: {
      body: 'white-matte',
      facade: 'white-matte',
      countertop: 'marble-white',
      handleColor: 'brass',
      handle: 'bar',
      facadeStyle: 'frame',
      soft: 'fabric-blue',
      wood: 'oak-natural',
      metal: 'brass',
      door: 'white-matte',
    },
  },
  {
    id: 'provence',
    name: 'Прованс',
    hint: 'Светлое дерево, фасады шалфей с рамкой, тёплая плитка, кнопки-ручки',
    floor: { living: 'style-pboard-oakLight', service: 'style-ceramic-warm', wet: 'style-ceramic-warm' },
    walls: { living: paint(PROVENCE), service: paint(PROVENCE), wet: { material: 'style-wtile-white' } },
    ceiling: same(ceilingPaint()),
    furniture: {
      body: 'white-matte',
      facade: 'sage',
      countertop: 'oak-light',
      handleColor: 'metal-white',
      handle: 'knob',
      facadeStyle: 'frame',
      soft: 'fabric-beige',
      wood: 'oak-light',
      metal: 'brass',
      door: 'white-matte',
    },
  },
  {
    id: 'hitech',
    name: 'Хай-тек',
    hint: 'Серый керамогранит, глянец, хром, световые линии',
    floor: same('style-tile-grey'),
    walls: { living: paint(GREY), service: paint(GREY), wet: { material: 'style-wporc-grey' } },
    ceiling: same(stretch),
    decor: ['lightLine'],
    furniture: {
      body: 'graphite',
      facade: 'white-gloss',
      facadeLower: 'black-gloss',
      countertop: 'granite-dark',
      handleColor: 'chrome',
      handle: 'profileH',
      facadeStyle: 'flat',
      soft: 'eco-white',
      wood: 'ash-grey',
      metal: 'chrome',
      door: 'white-gloss',
    },
  },
  ...MORE_STYLES,
];

/** Гаммы стиля: первая — исходная; у своего стиля — ни одной. */
export const tonesOf = (s: InteriorStyle): StyleTone[] => (s.own ? [] : (STYLE_TONES[s.id] ?? []));

/** Стиль в выбранной гамме: «Скандинавский, хвойный». Исходная гамма — сам стиль. */
export function withTone(s: InteriorStyle, toneId: string): InteriorStyle {
  const t = tonesOf(s).find((x) => x.id === toneId);
  if (!t || t.id === 'base') return s;
  return {
    ...s,
    id: `${s.id}:${t.id}`,
    name: `${s.name}, ${t.name[0].toLowerCase()}${t.name.slice(1)}`,
    hint: t.hint ?? s.hint,
    floor: t.floor ?? s.floor,
    walls: t.walls ?? s.walls,
    ceiling: t.ceiling ?? s.ceiling,
    furniture: { ...s.furniture, ...t.furniture },
  };
}

/** Материалы отделки, на которые ссылается стиль (без повторов). */
export function styleFinishIds(s: InteriorStyle): string[] {
  const ids = [...STYLE_AREAS.map((a) => s.floor[a]), ...STYLE_AREAS.map((a) => s.walls[a].material), ...STYLE_AREAS.map((a) => s.ceiling[a].material)];
  return [...new Set(ids)];
}

/** Материал декора потолка по виду. */
export const DECOR_MATERIAL: Partial<Record<CeilingDecorKind, string>> = { cornice: 'std-cornice', molding: 'std-molding', lightLine: 'std-lightProfile' };
export const DECOR_NAMES: Record<CeilingDecorKind, string> = { cornice: 'карниз', molding: 'молдинг', lightLine: 'световая линия', rosette: 'розетка' };

// ───── свои стили: проверка при чтении из браузера и из файла ─────

const isStr = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
const isSurface = (x: unknown): x is StyleSurface => !!x && isStr((x as StyleSurface).material);
const isArea = <T>(x: unknown, ok: (y: unknown) => y is T): x is Record<StyleArea, T> => !!x && STYLE_AREAS.every((a) => ok((x as Record<string, unknown>)[a]));

/** Свой стиль из сохранённых данных: null — повреждён. */
export function readOwnStyle(raw: unknown): InteriorStyle | null {
  const s = raw as Partial<InteriorStyle> | null;
  if (!s || !isStr(s.id) || !isStr(s.name)) return null;
  if (!isArea(s.floor, isStr) || !isArea(s.walls, isSurface) || !isArea(s.ceiling, isSurface)) return null;
  const f = s.furniture as Partial<StyleFurniture> | undefined;
  if (!f || !(['body', 'facade', 'countertop', 'handleColor', 'soft', 'wood', 'metal'] as const).every((k) => isStr(f[k]))) return null;
  const materials = Array.isArray(s.materials) ? s.materials.filter((m): m is FinishMaterial => !!m && isStr(m.id) && isStr(m.name) && isStr(m.category) && isStr(m.unit)) : [];
  return { ...(s as InteriorStyle), hint: isStr(s.hint) ? s.hint : 'Свой стиль', own: true, materials };
}

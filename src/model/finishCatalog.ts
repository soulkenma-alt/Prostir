// Стандартные отделочные материалы и подсказки по категориям. Значения — примеры, не строительные нормативы;
// цены пустые (заполняет пользователь), температура для тёплого пола — пример, сверять с документацией производителя.
import { uid } from './factory';
import type { FinishCategory, FinishMaterial, FinishSurfaceKind, FloorLayer, FloorLayerKind } from './finish';
import type { Id, Project } from './types';

export interface CategoryInfo {
  name: string;
  surface: FinishSurfaceKind;
  pros: string[];
  cons: string[];
  /** Уход и эксплуатация. */
  care?: string;
  /** Про тёплый пол. */
  heat?: string;
}

export const CATEGORY_INFO: Record<FinishCategory, CategoryInfo> = {
  laminate: {
    name: 'Ламинат',
    surface: 'floor',
    pros: ['Недорогой, большой выбор рисунков', 'Быстрая укладка «замком», плавающим полом', 'Стойкий к истиранию (смотрите класс 32–34)'],
    cons: ['Боится воды на стыках — не для ванной', 'Гулкий шаг без хорошей подложки', 'Не реставрируется — только замена доски'],
    care: 'Влажная уборка хорошо отжатой тряпкой, без луж. Зазор у стен 8–10 мм под плинтусом.',
    heat: 'Только с маркировкой «для тёплого пола» и совместимой подложкой; температура поверхности обычно не выше 27 °C — сверьте с инструкцией.',
  },
  parquetBoard: {
    name: 'Паркетная доска',
    surface: 'floor',
    pros: ['Натуральное дерево сверху', 'Укладка «замком», как ламинат', 'Можно 1–2 раза отшлифовать (по толщине слоя)'],
    cons: ['Дороже ламината', 'Царапается, боится влаги', 'Реагирует на влажность воздуха'],
    care: 'Влажность воздуха 40–60%, войлок под ножки мебели, уход маслом или лаком по типу покрытия.',
    heat: 'Возможно при допуске производителя (часто до 27 °C); лучше дуб, ясень; избегайте бука и клёна.',
  },
  parquet: {
    name: 'Штучный паркет',
    surface: 'floor',
    pros: ['Массив дерева, долговечен', 'Можно циклевать много раз', 'Любые рисунки: ёлочка, французская ёлочка, модули'],
    cons: ['Дорого, долгий монтаж (клей, шлифовка, лак)', 'Нужна ровная сухая стяжка', 'Чувствителен к влаге'],
    care: 'Постоянная влажность воздуха, обновление лака или масла раз в несколько лет.',
    heat: 'Обычно не рекомендуется для массива; если да — только по допуску производителя и с ограничением температуры.',
  },
  engineered: {
    name: 'Инженерная доска',
    surface: 'floor',
    pros: ['Верх из ценной породы, основа — фанера: стабильнее массива', 'Длинные широкие доски', 'Можно шлифовать'],
    cons: ['Дорого', 'Клеевой монтаж на ровное основание', 'Боится воды'],
    care: 'Как паркет: влажность 40–60%, войлок, масло или лак.',
    heat: 'Часто допускается (стабильнее массива) — проверьте максимум температуры у производителя.',
  },
  vinyl: {
    name: 'Кварцвинил (SPC / LVT)',
    surface: 'floor',
    pros: ['Не боится воды — можно в кухне и ванной', 'Тонкий, тёплый на ощупь, тихий', 'Устойчив к царапинам'],
    cons: ['Нужна очень ровная основа (видны неровности)', 'Клеевой вариант сложно менять', 'Разные качества у разных марок'],
    care: 'Любая влажная уборка; без растворителей.',
    heat: 'Обычно можно; температура поверхности часто до 27 °C — по документации конкретной коллекции.',
  },
  ceramic: {
    name: 'Керамическая плитка',
    surface: 'floor',
    pros: ['Не боится воды и грязи', 'Лучший вариант над тёплым полом', 'Долговечная'],
    cons: ['Холодная и твёрдая', 'Скользкая в мокром виде (смотрите класс R)', 'Сложная подрезка, видны швы'],
    care: 'Затирка швов — эпоксидная в мокрых зонах; пропитка цементных швов.',
    heat: 'Хорошо подходит: высокая теплопроводность; ограничение — у клея и затирки.',
  },
  porcelain: {
    name: 'Керамогранит',
    surface: 'floor',
    pros: ['Очень прочный, почти не впитывает воду', 'Большие форматы, имитация камня и дерева', 'Подходит для тёплого пола'],
    cons: ['Тяжёлый, режется сложнее плитки', 'Большой формат требует идеальной основы', 'Холодный без подогрева'],
    care: 'Как плитка; полированный — бережно, царапается сильнее матового.',
    heat: 'Отлично подходит; смотрите клей с допуском для тёплого пола.',
  },
  carpet: {
    name: 'Ковролин',
    surface: 'floor',
    pros: ['Тёплый, мягкий, тихий', 'Недорогой', 'Без швов в небольшой комнате'],
    cons: ['Собирает пыль, аллергенам не подходит', 'Пятна сложно вывести', 'Не для кухни и ванной'],
    care: 'Пылесос, химчистка раз в год-два.',
    heat: 'Только с маркировкой для тёплого пола; высокий ворс сильно задерживает тепло.',
  },
  linoleum: {
    name: 'Линолеум',
    surface: 'floor',
    pros: ['Дёшево, быстро', 'Не боится воды на поверхности', 'Мало швов'],
    cons: ['Видны неровности основания', 'Мнётся под тяжёлой мебелью', 'Внешний вид проще'],
    care: 'Влажная уборка, без абразивов.',
    heat: 'Только с допуском производителя; обычно невысокая температура поверхности.',
  },
  selfLevel: {
    name: 'Наливной декоративный пол',
    surface: 'floor',
    pros: ['Без швов', 'Не боится воды', 'Любой цвет и 3D-рисунок'],
    cons: ['Сложный дорогой монтаж', 'Царапается, трудно ремонтировать', 'Холодный'],
    care: 'Мягкая уборка без абразивов; верхний лак — обновлять.',
    heat: 'Возможен для полиуретановых составов — по допуску производителя.',
  },
  paint: {
    name: 'Покраска',
    surface: 'wall',
    pros: ['Просто обновить и поменять цвет', 'Любой цвет', 'Недорого по материалу'],
    cons: ['Нужна идеально ровная подготовка стен', 'Видны дефекты при боковом свете', 'Матовые краски хуже моются'],
    care: 'Для кухни и коридора — моющиеся краски (класс стойкости к мокрому истиранию 1–2).',
  },
  wallpaper: {
    name: 'Обои',
    surface: 'wall',
    pros: ['Прячут мелкие неровности', 'Рисунок и фактура', 'Быстро клеить'],
    cons: ['Видны стыки, раппорт увеличивает расход', 'Не для мокрых зон', 'Бумажные быстро портятся'],
    care: 'Флизелиновые и виниловые моются аккуратно; бумажные — только сухо.',
  },
  photoWallpaper: {
    name: 'Фотообои, панно',
    surface: 'wall',
    pros: ['Цельная картинка на стену', 'Акцент в комнате'],
    cons: ['Картинку нужно подобрать под размер и проёмы', 'Сложно заменить кусок'],
  },
  decorPlaster: {
    name: 'Декоративная штукатурка',
    surface: 'wall',
    pros: ['Без швов, интересная фактура', 'Прочная, многие виды моются', 'Прощает мелкие неровности'],
    cons: ['Нужен мастер, дорогая работа', 'Сложно подобрать цвет при ремонте участка'],
    care: 'Воск или лак сверху — для влажной уборки.',
  },
  wallPanels: {
    name: 'Стеновые панели',
    surface: 'wall',
    pros: ['Быстрый монтаж, часто на каркас', 'Прячут кривые стены и коммуникации', 'Влагостойкие варианты для ванной'],
    cons: ['Каркас съедает площадь комнаты', 'Видны стыки', 'Качество очень разное'],
  },
  slats: {
    name: 'Декоративные рейки',
    surface: 'wall',
    pros: ['Акцентная стена, улучшают акустику', 'Прячут двери-невидимки и ниши'],
    cons: ['Собирают пыль между рейками', 'Дорого по площади'],
  },
  stone: {
    name: 'Декоративный камень',
    surface: 'wall',
    pros: ['Фактура камня или кирпича', 'Прочный, долговечный'],
    cons: ['Тяжёлый, нужен прочный клей и основание', 'Сложная подрезка углов'],
  },
  ceilingPaint: {
    name: 'Покраска потолка',
    surface: 'ceiling',
    pros: ['Не съедает высоту', 'Дёшево по материалу'],
    cons: ['Потолок должен быть идеально ровным', 'Трещины в швах плит'],
  },
  ceilingPlaster: {
    name: 'Штукатурка потолка',
    surface: 'ceiling',
    pros: ['Ровная основа под покраску', 'Почти не съедает высоту'],
    cons: ['Грязные работы, долгое высыхание', 'Толстый слой тяжёлый'],
  },
  stretch: {
    name: 'Натяжной потолок',
    surface: 'ceiling',
    pros: ['Быстро и чисто', 'Удерживает воду при протечке сверху', 'Многоуровневые и световые линии'],
    cons: ['Съедает 3–5 см высоты и больше со светом', 'Боится проколов', 'Закладные под люстры заранее'],
  },
  drywall: {
    name: 'Гипсокартонный потолок',
    surface: 'ceiling',
    pros: ['Любые уровни, ниши, короба', 'Прячет коммуникации, ровная основа под покраску'],
    cons: ['Съедает высоту (каркас)', 'Возможны трещины на стыках', 'Долгий монтаж'],
  },
  rackCeiling: {
    name: 'Реечный потолок',
    surface: 'ceiling',
    pros: ['Влагостойкий — для ванной', 'Легко снять рейку для доступа'],
    cons: ['Видны швы', 'Выглядит «офисно» в жилых комнатах'],
  },
  ceilingPanels: {
    name: 'Панельный потолок',
    surface: 'ceiling',
    pros: ['Быстрый монтаж', 'Доступ к коммуникациям'],
    cons: ['Видны швы и профили', 'Съедает высоту'],
  },
  screed: { name: 'Стяжка', surface: 'layer', pros: ['Выравнивает основание, задаёт отметку пола'], cons: ['Мокрая сохнет долго (≈1 неделя на 1 см)'] },
  underlay: { name: 'Подложка', surface: 'layer', pros: ['Шумоизоляция, сглаживает мелкие неровности'], cons: ['Толстая подложка — «гуляет» замок ламината'] },
  waterproof: { name: 'Гидроизоляция', surface: 'layer', pros: ['Защищает соседей снизу'], cons: ['Нужен заворот на стены 10–20 см'] },
  insulation: { name: 'Теплоизоляция', surface: 'layer', pros: ['Тепло идёт вверх, а не в плиту'], cons: ['Поднимает пол'] },
  adhesive: { name: 'Клей', surface: 'layer', pros: [], cons: [] },
  grout: { name: 'Затирка', surface: 'layer', pros: [], cons: [] },
  primer: { name: 'Грунт', surface: 'layer', pros: [], cons: [] },
  skirting: { name: 'Плинтус', surface: 'trim', pros: [], cons: [] },
  threshold: { name: 'Порог', surface: 'trim', pros: [], cons: [] },
  profile: { name: 'Профиль', surface: 'trim', pros: [], cons: [] },
  molding: { name: 'Молдинг', surface: 'trim', pros: [], cons: [] },
  cornice: { name: 'Карниз', surface: 'trim', pros: [], cons: [] },
  custom: { name: 'Свой материал', surface: 'floor', pros: [], cons: [] },
};

const m = (id: string, name: string, category: FinishCategory, p: Omit<Partial<FinishMaterial>, 'id' | 'name' | 'category'> & Pick<FinishMaterial, 'unit'>): FinishMaterial => ({
  id: `std-${id}`,
  name,
  category,
  ...p,
});

/** Пример — сверить с документацией производителя. */
export const HEAT_EXAMPLE_NOTE = 'Температура — пример: сверьте с документацией производителя.';

/** Стандартные материалы (размеры — раздел 13 ТЗ «Отделка», остальное — типовые примеры). Цены пустые. */
export const STD_MATERIALS: FinishMaterial[] = [
  m('laminate', 'Ламинат 1380×193', 'laminate', { length: 1380, width: 193, thickness: 8, unit: 'm2', pack: 2.13, pattern: 'offset', waste: 7, directional: true, color: '#c8a27a', texture: 'oak', heat: { ok: true, maxTemp: 27 }, thermalR: 0.05 }),
  m('parquetBoard', 'Паркетная доска 2200×190', 'parquetBoard', { length: 2200, width: 190, thickness: 14, unit: 'm2', pack: 2.508, pattern: 'offset', waste: 7, directional: true, color: '#b88a5c', texture: 'oak', heat: { ok: true, maxTemp: 27 }, thermalR: 0.1 }),
  m('parquet', 'Штучный паркет 420×70', 'parquet', { length: 420, width: 70, thickness: 15, unit: 'm2', pattern: 'herringbone', waste: 10, directional: true, color: '#a9784e', texture: 'oak', heat: { ok: false }, thermalR: 0.11 }),
  m('engineered', 'Инженерная доска 1900×190', 'engineered', { length: 1900, width: 190, thickness: 15, unit: 'm2', pattern: 'offset', waste: 7, directional: true, color: '#b07f52', texture: 'oak', heat: { ok: true, maxTemp: 27 }, thermalR: 0.1 }),
  m('vinyl', 'Кварцвинил 1220×180', 'vinyl', { length: 1220, width: 180, thickness: 4, unit: 'm2', pack: 2.196, pattern: 'offset', waste: 7, directional: true, color: '#c9ad8a', texture: 'oak', heat: { ok: true, maxTemp: 27 }, thermalR: 0.02 }),
  m('floorTile', 'Плитка напольная 600×600', 'porcelain', { length: 600, width: 600, thickness: 9, unit: 'm2', pack: 1.44, pattern: 'straight', joint: 2, waste: 10, color: '#d9d6d0', heat: { ok: true }, thermalR: 0.008 }),
  m('ceramic', 'Плитка керамическая 300×300', 'ceramic', { length: 300, width: 300, thickness: 8, unit: 'm2', pack: 1.35, pattern: 'straight', joint: 2, waste: 10, color: '#e3ddd3', heat: { ok: true }, thermalR: 0.008 }),
  m('carpet', 'Ковролин, рулон 4 м', 'carpet', { width: 4000, thickness: 8, unit: 'm2', waste: 5, color: '#9a9187', heat: { ok: true, maxTemp: 27 }, thermalR: 0.12 }),
  m('linoleum', 'Линолеум, рулон 3 м', 'linoleum', { width: 3000, thickness: 3, unit: 'm2', waste: 5, color: '#b9a98f', heat: { ok: true, maxTemp: 27 }, thermalR: 0.02 }),
  m('selfLevel', 'Наливной пол', 'selfLevel', { thickness: 3, unit: 'm2', waste: 5, color: '#cfd2d4', heat: { ok: true }, thermalR: 0.01 }),
  m('paint', 'Краска интерьерная', 'paint', { unit: 'm2', usage: 0.12, waste: 5, color: '#f1efea' }),
  m('wallpaper', 'Обои 1,06 × 10,05 м', 'wallpaper', { width: 1060, length: 10050, unit: 'roll', repeat: 0, match: 'straight', waste: 5, color: '#ece6dc' }),
  m('photoWallpaper', 'Фотообои', 'photoWallpaper', { unit: 'm2', waste: 5, color: '#d8e0e6' }),
  m('wallTile', 'Плитка настенная 300×600', 'ceramic', { length: 600, width: 300, thickness: 8, unit: 'm2', pack: 1.44, pattern: 'straight', joint: 2, waste: 10, color: '#eef0f1' }),
  m('decorPlaster', 'Декоративная штукатурка', 'decorPlaster', { unit: 'm2', usage: 1.2, waste: 5, color: '#e2dbcf' }),
  m('wallPanels', 'Стеновые панели 2700×250', 'wallPanels', { length: 2700, width: 250, thickness: 8, unit: 'pcs', waste: 10, color: '#e9e4dc' }),
  m('slats', 'Рейки декоративные 2700×40', 'slats', { length: 2700, width: 40, thickness: 20, unit: 'pcs', waste: 10, directional: true, color: '#a87c55' }),
  m('stone', 'Декоративный камень', 'stone', { length: 240, width: 70, thickness: 15, unit: 'm2', waste: 10, color: '#b9b2a6' }),
  m('ceilingPaint', 'Краска для потолка', 'ceilingPaint', { unit: 'm2', usage: 0.12, waste: 5, color: '#ffffff' }),
  m('stretch', 'Натяжной потолок, мат', 'stretch', { unit: 'm2', waste: 0, color: '#fbfbfb' }),
  m('drywall', 'Гипсокартон 2500×1200', 'drywall', { length: 2500, width: 1200, thickness: 12.5, unit: 'pcs', waste: 10, color: '#f6f6f4' }),
  m('rackCeiling', 'Реечный потолок', 'rackCeiling', { length: 3000, width: 100, unit: 'm2', waste: 10, directional: true, color: '#e9eaec' }),
  m('screed', 'Стяжка цементная', 'screed', { unit: 'm2', waste: 5, thermalR: 0.03 }),
  m('underlay', 'Подложка 3 мм', 'underlay', { thickness: 3, unit: 'm2', waste: 5, heat: { ok: true }, thermalR: 0.05 }),
  m('waterproof', 'Гидроизоляция обмазочная', 'waterproof', { thickness: 2, unit: 'kg', usage: 2.5, waste: 5 }),
  m('insulation', 'Теплоизоляция (XPS)', 'insulation', { thickness: 20, unit: 'm2', waste: 5, thermalR: 0.6 }),
  m('tileAdhesive', 'Клей для плитки', 'adhesive', { thickness: 5, unit: 'kg', usage: 5, waste: 5 }),
  m('grout', 'Затирка', 'grout', { unit: 'kg', usage: 0.3, waste: 10 }),
  m('primer', 'Грунтовка', 'primer', { unit: 'l', usage: 0.15, waste: 5 }),
  m('skirting', 'Плинтус 2500 мм', 'skirting', { length: 2500, unit: 'pcs', waste: 5 }),
  m('threshold', 'Порог', 'threshold', { length: 900, unit: 'pcs' }),
  // стены и потолок (п. 53–54)
  m('wallPlaster', 'Штукатурка гипсовая под покраску', 'decorPlaster', { unit: 'm2', usage: 8.5, waste: 5, color: '#ecebe7' }),
  m('wallPorcelain', 'Керамогранит настенный 1200×600', 'porcelain', { length: 1200, width: 600, thickness: 9, unit: 'm2', pack: 1.44, pattern: 'straight', joint: 2, waste: 10, color: '#d4d0c8' }),
  m('cornice', 'Потолочный плинтус 2000 мм', 'cornice', { length: 2000, unit: 'pcs', waste: 10 }),
  m('molding', 'Молдинг 2000 мм', 'molding', { length: 2000, unit: 'pcs', waste: 10 }),
  m('lightProfile', 'Профиль световой линии', 'profile', { unit: 'm', waste: 5 }),
  // сопутствующие для сметы (14.12.2026): каркас потолка, уголки, крестики, клей для ГКЛ
  m('ceilingProfile', 'Профиль потолочный ПП 60×27', 'profile', { length: 3000, unit: 'm', waste: 5 }),
  m('ceilingGuide', 'Профиль направляющий ПН 28×27', 'profile', { length: 3000, unit: 'm', waste: 5 }),
  m('hanger', 'Подвес прямой', 'custom', { unit: 'pcs', waste: 5 }),
  m('rackStringer', 'Стрингер (гребёнка) реечного потолка', 'profile', { unit: 'm', waste: 5 }),
  m('stretchProfile', 'Профиль (багет) натяжного потолка', 'profile', { unit: 'm', waste: 5 }),
  m('cornerTile', 'Уголок наружный для плитки', 'profile', { length: 2500, unit: 'm', waste: 5 }),
  m('cornerPerf', 'Уголок перфорированный (штукатурка)', 'profile', { length: 3000, unit: 'm', waste: 5 }),
  m('tileCross', 'Крестики для плитки', 'custom', { unit: 'pcs', pack: 200 }),
  m('drywallGlue', 'Клей для ГКЛ', 'adhesive', { unit: 'kg', usage: 5, pack: 30, waste: 5 }),
];

const STD_BY_ID = new Map(STD_MATERIALS.map((x) => [x.id, x]));

export const isStdMaterial = (id: Id) => STD_BY_ID.has(id);

/** Материал по id: свой или правленый в проекте, иначе стандартный. */
export function getMaterial(p: Pick<Project, 'materials'>, id: Id | undefined): FinishMaterial | undefined {
  if (!id) return undefined;
  return p.materials?.[id] ?? STD_BY_ID.get(id);
}

/** Все материалы проекта: стандартные (с правками) + свои. */
export function allMaterials(p: Pick<Project, 'materials'>): FinishMaterial[] {
  const own = p.materials ?? {};
  return [...STD_MATERIALS.map((x) => own[x.id] ?? x), ...Object.values(own).filter((x) => !STD_BY_ID.has(x.id))];
}

export const surfaceOf = (c: FinishCategory): FinishSurfaceKind => CATEGORY_INFO[c].surface;

/** Категории для поверхности — для фильтров библиотеки. */
export function categoriesFor(s: FinishSurfaceKind): FinishCategory[] {
  return (Object.keys(CATEGORY_INFO) as FinishCategory[]).filter((c) => CATEGORY_INFO[c].surface === s);
}

// ───────────── Шаблоны конструкции пола ─────────────

export type FloorTemplateId = 'laminate' | 'tile' | 'bathTile';

const layer = (kind: FloorLayerKind, thickness: number, materialId?: Id): FloorLayer => ({ id: uid(), kind, thickness, materialId });

/** Шаблоны слоёв (снизу вверх) — редактируемые примеры: 61, 64 и 66 мм. */
export const FLOOR_TEMPLATES: Record<FloorTemplateId, { name: string; finish: Id; make: () => FloorLayer[] }> = {
  laminate: {
    name: 'Ламинат',
    finish: 'std-laminate',
    make: () => [layer('screed', 50, 'std-screed'), layer('underlay', 3, 'std-underlay'), layer('finish', 8, 'std-laminate')],
  },
  tile: {
    name: 'Плитка',
    finish: 'std-floorTile',
    make: () => [layer('screed', 50, 'std-screed'), layer('adhesive', 5, 'std-tileAdhesive'), layer('finish', 9, 'std-floorTile')],
  },
  bathTile: {
    name: 'Плитка в ванной',
    finish: 'std-floorTile',
    make: () => [layer('screed', 50, 'std-screed'), layer('waterproof', 2, 'std-waterproof'), layer('adhesive', 5, 'std-tileAdhesive'), layer('finish', 9, 'std-floorTile')],
  },
};

export const LAYER_KIND_NAMES: Record<FloorLayerKind, string> = {
  screed: 'Стяжка',
  waterproof: 'Гидроизоляция',
  insulation: 'Теплоизоляция',
  underlay: 'Подложка',
  adhesive: 'Клей',
  finish: 'Покрытие',
  other: 'Другой слой',
};

export const UNIT_NAMES: Record<FinishMaterial['unit'], string> = { m2: 'м²', pcs: 'шт.', roll: 'рул.', m: 'м', kg: 'кг', l: 'л' };

// Материалы (декоры) мебели и столешниц: цвет + рисунок (дерево, камень, бетон) + глянец/мат.
// Только данные — рисунок для 3D строится в render/textures.ts, на плане и чертеже используется цвет.

export type MaterialTexture = 'none' | 'wood' | 'stone' | 'concrete';

/** Группы материалов. Первые четыре — корпусная мебель и столешницы (как было); остальные — для мебели, где они применимы
 * (обивка, металл ножек и рам, стекло и зеркало — в том числе фасады шкафов, керамика сантехники, пластик). */
export type MaterialGroup = 'Однотонные' | 'Дерево' | 'Камень' | 'Бетон' | 'Металл' | 'Стекло' | 'Зеркало' | 'Ткань' | 'Кожа' | 'Керамика' | 'Пластик';
/** Группы корпуса и столешниц (прежний выбор, без изменений). */
export const BOARD_GROUPS: MaterialGroup[] = ['Однотонные', 'Дерево', 'Камень', 'Бетон'];
/** Фасады: плюс стекло, зеркало и металл (зеркальный фасад — материал фасада, не отдельная мебель). */
export const FACADE_GROUPS: MaterialGroup[] = [...BOARD_GROUPS, 'Стекло', 'Зеркало', 'Металл'];

export interface MaterialDef {
  id: string;
  name: string;
  group: MaterialGroup;
  color: string;
  texture: MaterialTexture;
  finish: 'matte' | 'gloss';
}

const M = (id: string, name: string, group: MaterialDef['group'], color: string, texture: MaterialTexture, finish: MaterialDef['finish'] = 'matte'): MaterialDef => ({
  id,
  name,
  group,
  color,
  texture,
  finish,
});

export const MATERIALS: MaterialDef[] = [
  M('white-matte', 'Белый мат', 'Однотонные', '#f3f2ee', 'none'),
  M('white-gloss', 'Белый глянец', 'Однотонные', '#fafafa', 'none', 'gloss'),
  M('cashmere', 'Кашемир мат', 'Однотонные', '#d9ccb9', 'none'),
  M('grey-matte', 'Серый мат', 'Однотонные', '#a2a6ab', 'none'),
  M('graphite', 'Графит мат', 'Однотонные', '#41454b', 'none'),
  M('black-gloss', 'Чёрный глянец', 'Однотонные', '#1e2023', 'none', 'gloss'),
  M('sage', 'Шалфей мат', 'Однотонные', '#a0ae95', 'none'),
  M('navy', 'Тёмно-синий мат', 'Однотонные', '#30405a', 'none'),
  M('oak-light', 'Дуб светлый', 'Дерево', '#dcbc8f', 'wood'),
  M('oak-natural', 'Дуб натуральный', 'Дерево', '#c39762', 'wood'),
  M('walnut', 'Орех', 'Дерево', '#7b5338', 'wood'),
  M('ash-grey', 'Ясень серый', 'Дерево', '#aaa49b', 'wood'),
  M('marble-white', 'Мрамор белый', 'Камень', '#ebe8e3', 'stone', 'gloss'),
  M('stone-grey', 'Камень серый', 'Камень', '#8f8c87', 'stone'),
  M('granite-dark', 'Гранит тёмный', 'Камень', '#3e3d3b', 'stone', 'gloss'),
  M('concrete', 'Бетон', 'Бетон', '#a6a49f', 'concrete'),
  M('concrete-dark', 'Бетон тёмный', 'Бетон', '#6f6e6b', 'concrete'),
  // ── мебель (добавлены 22.11.2026; прежние id и цвета не менялись)
  M('metal-black', 'Металл чёрный', 'Металл', '#2b2d30', 'none'),
  M('metal-white', 'Металл белый', 'Металл', '#e9eaeb', 'none'),
  M('chrome', 'Хром', 'Металл', '#cdd1d6', 'none', 'gloss'),
  M('brass', 'Латунь', 'Металл', '#b89a5e', 'none', 'gloss'),
  M('glass-clear', 'Стекло прозрачное', 'Стекло', '#cfe3e8', 'none', 'gloss'),
  M('glass-frosted', 'Стекло матовое', 'Стекло', '#e3eaec', 'none'),
  M('glass-tinted', 'Стекло тонированное', 'Стекло', '#5d6a70', 'none', 'gloss'),
  M('mirror', 'Зеркало', 'Зеркало', '#c9d4da', 'none', 'gloss'),
  M('mirror-bronze', 'Зеркало бронза', 'Зеркало', '#a8927a', 'none', 'gloss'),
  M('fabric-grey', 'Ткань серая', 'Ткань', '#8793a6', 'none'),
  M('fabric-beige', 'Ткань бежевая', 'Ткань', '#cdbca3', 'none'),
  M('fabric-green', 'Ткань зелёная', 'Ткань', '#6f8a6a', 'none'),
  M('fabric-blue', 'Ткань синяя', 'Ткань', '#4b5f86', 'none'),
  M('velvet-terra', 'Велюр терракота', 'Ткань', '#b0654a', 'none'),
  M('leather-brown', 'Кожа коричневая', 'Кожа', '#6e4a33', 'none', 'gloss'),
  M('leather-black', 'Кожа чёрная', 'Кожа', '#2a2a2c', 'none', 'gloss'),
  M('eco-white', 'Экокожа белая', 'Кожа', '#efece6', 'none', 'gloss'),
  M('ceramic-white', 'Керамика белая', 'Керамика', '#fbfbfa', 'none', 'gloss'),
  M('ceramic-black', 'Керамика чёрная', 'Керамика', '#2e2f31', 'none'),
  M('acrylic-white', 'Акрил белый', 'Пластик', '#f7f7f5', 'none', 'gloss'),
  M('plastic-grey', 'Пластик серый', 'Пластик', '#b5b9be', 'none'),
  M('plastic-color', 'Пластик цветной', 'Пластик', '#e2b84f', 'none'),
  // ── цвета и породы для стилей интерьера (22.12.2026); доступны и при обычном выборе
  M('milk', 'Молочный мат', 'Однотонные', '#efe9dd', 'none'),
  M('sand', 'Песочный мат', 'Однотонные', '#cdbfa9', 'none'),
  M('terracotta', 'Терракота мат', 'Однотонные', '#b8654a', 'none'),
  M('burgundy', 'Бордо мат', 'Однотонные', '#6a2a33', 'none'),
  M('emerald', 'Изумруд мат', 'Однотонные', '#1f6350', 'none'),
  M('green-deep', 'Тёмно-зелёный мат', 'Однотонные', '#34503f', 'none'),
  M('olive', 'Олива мат', 'Однотонные', '#85875f', 'none'),
  M('mint', 'Мята мат', 'Однотонные', '#a9d3c0', 'none'),
  M('turquoise', 'Бирюза мат', 'Однотонные', '#3f908d', 'none'),
  M('blue-dusty', 'Пыльно-голубой мат', 'Однотонные', '#8ea6b7', 'none'),
  M('blue-deep', 'Синий мат', 'Однотонные', '#2f5688', 'none'),
  M('lavender', 'Лаванда мат', 'Однотонные', '#b3a6c6', 'none'),
  M('plum', 'Слива мат', 'Однотонные', '#5b3f63', 'none'),
  M('mustard', 'Горчица мат', 'Однотонные', '#d2a13a', 'none'),
  M('chocolate', 'Шоколад мат', 'Однотонные', '#4f3a30', 'none'),
  M('black-matte', 'Чёрный мат', 'Однотонные', '#26272a', 'none'),
  M('cobalt-gloss', 'Кобальт глянец', 'Однотонные', '#1f4fa8', 'none', 'gloss'),
  M('red-gloss', 'Красный глянец', 'Однотонные', '#b3262b', 'none', 'gloss'),
  M('oak-white', 'Дуб выбеленный', 'Дерево', '#e3d6c1', 'wood'),
  M('oak-smoked', 'Дуб морёный', 'Дерево', '#5a4535', 'wood'),
  M('cherry', 'Вишня', 'Дерево', '#8e4a32', 'wood'),
  M('ash-black', 'Ясень чёрный', 'Дерево', '#35322f', 'wood'),
  M('marble-black', 'Мрамор чёрный', 'Камень', '#2b2b2d', 'stone', 'gloss'),
  M('travertine', 'Травертин', 'Камень', '#d8c8ae', 'stone'),
  M('stone-beige', 'Камень бежевый', 'Камень', '#d3cabb', 'stone'),
  M('copper', 'Медь', 'Металл', '#b87350', 'none', 'gloss'),
  M('bronze', 'Бронза', 'Металл', '#7a6148', 'none', 'gloss'),
  M('nickel', 'Никель', 'Металл', '#b9b6ae', 'none', 'gloss'),
  M('fabric-milk', 'Ткань букле молочная', 'Ткань', '#eae3d6', 'none'),
  M('fabric-linen', 'Лён натуральный', 'Ткань', '#d6c8b0', 'none'),
  M('fabric-mustard', 'Ткань горчичная', 'Ткань', '#cc9a35', 'none'),
  M('fabric-terra', 'Ткань терракотовая', 'Ткань', '#bb6a4b', 'none'),
  M('fabric-pink', 'Ткань пыльная роза', 'Ткань', '#cf9d97', 'none'),
  M('fabric-lavender', 'Ткань лавандовая', 'Ткань', '#ab9dc0', 'none'),
  M('fabric-graphite', 'Ткань графит', 'Ткань', '#4c5058', 'none'),
  M('velvet-grey', 'Велюр серый', 'Ткань', '#a7a9ae', 'none'),
  M('velvet-pink', 'Велюр пудровый', 'Ткань', '#d3a59d', 'none'),
  M('velvet-emerald', 'Велюр изумрудный', 'Ткань', '#23664f', 'none'),
  M('velvet-navy', 'Велюр тёмно-синий', 'Ткань', '#2c3f63', 'none'),
  M('velvet-burgundy', 'Велюр бордовый', 'Ткань', '#762b38', 'none'),
  M('leather-cognac', 'Кожа коньячная', 'Кожа', '#a5653a', 'none', 'gloss'),
];

export const MATERIAL_GROUPS = [...new Set(MATERIALS.map((m) => m.group))];

export function materialDef(id: string | undefined | null): MaterialDef | undefined {
  return id ? MATERIALS.find((m) => m.id === id) : undefined;
}

/** Цвет для плана и чертежа: у материала — его основной цвет, иначе — заданный цвет. */
export function materialColor(id: string | undefined | null, fallback: string): string {
  return materialDef(id)?.color ?? fallback;
}

/** Откуда взят внешний вид: свой материал/цвет объекта (или детали), унаследованный, по умолчанию. */
export type AppearanceSource = 'material' | 'color' | 'inherited' | 'default';

/** Итоговый внешний вид объекта для плана и 3D (одна семантика в 2D и 3D). */
export interface Appearance {
  /** Основной цвет (на плане, на чертеже, в 3D без рисунка). */
  color: string;
  /** Материал с рисунком для 3D (только существующий в каталоге). */
  material?: string;
  source: AppearanceSource;
  /** Подпись в панели: название материала / «Свой цвет» / «по умолчанию». */
  label: string;
  /** Ссылка на материал, которого нет в каталоге: показан запасной цвет, данные не тронуты. */
  missing?: string;
}

/**
 * Внешний вид по приоритету: материал → свой цвет → унаследованный → по умолчанию.
 * Свой цвет без материала — однотонно, без рисунка. Неизвестный материал — запасной цвет и пометка missing.
 */
export function resolveAppearance(material: string | undefined | null, color: string | undefined | null, fallback: Appearance | string): Appearance {
  const fb: Appearance = typeof fallback === 'string' ? { color: fallback, source: 'default', label: 'по умолчанию' } : fallback;
  const m = materialDef(material);
  if (m) return { color: m.color, material: m.id, source: 'material', label: m.name };
  if (color) return { color, source: 'color', label: 'Свой цвет', ...(material ? { missing: material } : {}) };
  const inh: Appearance = fb.source === 'default' ? fb : { ...fb, source: 'inherited' };
  return material ? { ...inh, missing: material } : inh;
}

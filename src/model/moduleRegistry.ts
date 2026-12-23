// Реестр типов кухонных модулей (ТЗ «Мебель → Кухня» v1.1, §3, §14): стабильные moduleTypeId и таблица алиасов
// старых типов предметов. Предметы в проекте хранят прежний `type` — по нему строятся символ, конструкция по умолчанию
// и пресеты; moduleTypeId вычисляется по алиасу (размеры и вид старых кухонь не меняются). Неизвестный кухонный тип —
// «legacy.custom»: объект остаётся как есть (S03). Без React и стора.
import { sourceText } from '../i18n/runtime';
import type { FurnitureItem } from './types';

export type CabinetGroup = 'base' | 'wall' | 'tall';
export type CabinetPlacement = 'straight' | 'corner' | 'end';

export interface ModuleAlias {
  moduleTypeId: string;
  /** Пресет внутри типа (§6.4), если старая карточка была вариантом наполнения. */
  presetId?: string;
  /** Прибор: подтип (тип нагрева, вид вытяжки, встраиваемый / отдельностоящий). */
  subtype?: string;
}

/** Старый type → moduleTypeId. */
export const MODULE_ALIASES: Record<string, ModuleAlias> = {
  // нижние
  'kitchen-cabinet': { moduleTypeId: 'base.storage' },
  'kitchen-drawers': { moduleTypeId: 'base.storage', presetId: 'three_drawers' },
  'kitchen-drawers-2': { moduleTypeId: 'base.storage', presetId: 'two_drawers' },
  'kitchen-drawers-4': { moduleTypeId: 'base.storage', presetId: 'four_drawers' },
  'kitchen-drawer-door': { moduleTypeId: 'base.storage', presetId: 'top_drawer_and_door' },
  'kitchen-sink': { moduleTypeId: 'base.sink' },
  'kitchen-hob': { moduleTypeId: 'base.hob' },
  'kitchen-oven': { moduleTypeId: 'base.oven' },
  // «Шкаф под встроенную технику» по умолчанию — ящик + ниша духовки: это шкаф под духовку
  'kitchen-appliance': { moduleTypeId: 'base.oven' },
  'kitchen-bottle': { moduleTypeId: 'base.bottle' },
  'kitchen-open': { moduleTypeId: 'base.open' },
  'kitchen-corner': { moduleTypeId: 'base.corner.l' },
  'kitchen-corner-blind': { moduleTypeId: 'base.corner.blind' },
  'kitchen-end-trapezoid': { moduleTypeId: 'base.end.chamfer' },
  'kitchen-end-radius': { moduleTypeId: 'base.end.radius' },
  'kitchen-dishwasher': { moduleTypeId: 'appliance.dishwasher', subtype: 'builtin' },
  'kitchen-filler': { moduleTypeId: 'filler.base' },
  // верхние
  kitchenUpper: { moduleTypeId: 'wall.storage' },
  kitchenUpperCorner: { moduleTypeId: 'wall.corner.l' },
  'kitchen-upper-diagonal': { moduleTypeId: 'wall.corner.diagonal' },
  'kitchen-upper-radius': { moduleTypeId: 'wall.end.radius' },
  'kitchen-filler-upper': { moduleTypeId: 'filler.wall' },
  kitchenShelf: { moduleTypeId: 'wall.open.shelf' },
  // высокие
  kitchenTall: { moduleTypeId: 'tall.storage' },
  'kitchen-tall-corner': { moduleTypeId: 'tall.corner.diagonal' },
  kitchenTallOven: { moduleTypeId: 'tall.oven.mw' },
  fridgeBuiltIn: { moduleTypeId: 'tall.fridge.builtin' },
  // старый составной шаблон «Встроенный холодильник 600×600×2100» в технике — пенал (+ прибор при переводе, §7.6)
  fridgeBuiltInApp: { moduleTypeId: 'tall.fridge.builtin' },
  // техника
  hood: { moduleTypeId: 'appliance.hood', subtype: 'chimney' },
  hoodApp: { moduleTypeId: 'appliance.hood', subtype: 'chimney' },
  hobInduction: { moduleTypeId: 'appliance.hob', subtype: 'induction' },
  hobElectric: { moduleTypeId: 'appliance.hob', subtype: 'electric' },
  stove: { moduleTypeId: 'appliance.cooker', subtype: 'electric' },
  oven: { moduleTypeId: 'appliance.oven', subtype: 'electric' },
  microwaveBuiltIn: { moduleTypeId: 'appliance.microwave', subtype: 'builtin' },
  microwave: { moduleTypeId: 'appliance.microwave', subtype: 'freestanding' },
  dishwasherBuiltIn: { moduleTypeId: 'appliance.dishwasher', subtype: 'builtin' },
  dishwasher: { moduleTypeId: 'appliance.dishwasher', subtype: 'freestanding' },
  dishwasher45: { moduleTypeId: 'appliance.dishwasher', subtype: 'freestanding' },
  fridgeUnitBuiltIn: { moduleTypeId: 'appliance.fridge', subtype: 'builtin' },
  fridge: { moduleTypeId: 'appliance.fridge', subtype: 'freestanding' },
  fridgeWide: { moduleTypeId: 'appliance.fridge', subtype: 'wide_freestanding' },
};

/** Не кухонный тип (мебель комнат) — null; неизвестный кухонный — «legacy.custom». */
export function moduleTypeOf(f: Pick<FurnitureItem, 'type'>): string | null {
  const a = MODULE_ALIASES[f.type];
  if (a) return a.moduleTypeId;
  if (/^(kitchen|base\.|wall\.|tall\.|appliance\.|plumbing\.|filler\.)/.test(f.type)) return f.type.startsWith('kitchen') ? 'legacy.custom' : f.type;
  return null;
}

export function groupOf(moduleTypeId: string): CabinetGroup | null {
  const g = moduleTypeId.split('.')[0];
  return g === 'base' || g === 'wall' || g === 'tall' ? g : null;
}

export function placementOf(moduleTypeId: string): CabinetPlacement | null {
  if (!groupOf(moduleTypeId)) return null;
  return moduleTypeId.includes('.corner.') ? 'corner' : moduleTypeId.includes('.end.') ? 'end' : 'straight';
}

// ---------- навигация «Мебель → Кухня» (§3.1) ----------

export type KitchenTab = 'base' | 'wall' | 'tall' | 'tech' | 'ct' | 'my';
export const KITCHEN_TABS: { id: KitchenTab; title: string }[] = [
  { id: 'base', title: 'Нижние' },
  { id: 'wall', title: 'Верхние' },
  { id: 'tall', title: 'Высокие' },
  { id: 'tech', title: 'Техника' },
  { id: 'ct', title: 'Столешницы' },
  { id: 'my', title: 'Мои модули' },
];
export const PLACEMENT_TABS: { id: CabinetPlacement; title: string }[] = [
  { id: 'straight', title: 'Прямые' },
  { id: 'corner', title: 'Угловые' },
  { id: 'end', title: 'Торцевые' },
];

/** Подгруппы «Техники» (§3.1) по moduleTypeId. */
export const TECH_GROUPS: { id: string; title: string }[] = [
  { id: 'appliance.cooker', title: 'Плиты' },
  { id: 'appliance.hob', title: 'Варочные панели' },
  { id: 'appliance.oven', title: 'Духовые шкафы' },
  { id: 'appliance.hood', title: 'Вытяжки' },
  { id: 'appliance.fridge', title: 'Холодильники' },
  { id: 'appliance.dishwasher', title: 'Посудомойки' },
  { id: 'appliance.microwave', title: 'СВЧ' },
  { id: 'appliance.freezer', title: 'Морозильники' },
  { id: 'appliance.wine', title: 'Винные шкафы' },
  { id: 'appliance.coffee', title: 'Кофемашины' },
  { id: 'plumbing.sink', title: 'Мойки' },
];

/** Прибор или мебель — для пометки в поиске («встроенный холодильник» находит оба). */
export function entryKind(moduleTypeId: string | null): 'Прибор' | 'Мебель' | null {
  if (!moduleTypeId) return null;
  return moduleTypeId.startsWith('appliance.') || moduleTypeId.startsWith('plumbing.') ? 'Прибор' : 'Мебель';
}

/** Поиск по названию, синонимам, группе (без учёта регистра и ё): все слова запроса должны найтись. */
export function matchesQuery(q: string, fields: (string | undefined)[]): boolean {
  const norm = (x: string) => x.toLowerCase().replace(/ё/g, 'е');
  const hay = norm([...fields, ...fields.map(sourceText)].filter(Boolean).join(' '));
  return norm(q)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w) || (w.length > 4 && hay.includes(w.slice(0, -2))));
}

// ---------- каталог: две группы и разделы кухни (ТЗ UX-кухни §5–6) ----------

/** Разделы «Мебель → Кухня» (§5.3): аккордеон, один открыт; модуль может быть в нескольких (угловой под мойку — в «Угловых» и «Мойках»). */
export type KitchenSection = 'build' | 'base' | 'wall' | 'tall' | 'corner' | 'ct' | 'sink' | 'tech' | 'extra';
export const KITCHEN_SECTIONS: { id: KitchenSection; title: string; hint: string }[] = [
  { id: 'build', title: 'Собрать кухню', hint: 'Мастер с вопросами: прямая, Г- или П-образная кухня по выбранным стенам' },
  { id: 'base', title: 'Нижние', hint: 'Шкафы под столешницу' },
  { id: 'wall', title: 'Верхние', hint: 'Навесные шкафы, полки, антресоли, шкаф под вытяжку' },
  { id: 'tall', title: 'Высокие и пеналы', hint: 'Пеналы, под духовку и СВЧ, под холодильник' },
  { id: 'corner', title: 'Угловые', hint: 'Г-образные, диагональные, «глухой угол» — нижние, верхние, высокие' },
  { id: 'ct', title: 'Столешницы', hint: 'По нижним модулям или своим контуром' },
  { id: 'sink', title: 'Мойки и смесители', hint: 'Мойки и шкафы под мойку' },
  { id: 'tech', title: 'Кухонная техника', hint: 'Плиты, варочные, духовки, вытяжки, холодильники, посудомойки, СВЧ' },
  { id: 'extra', title: 'Доборы и комплектующие', hint: 'Доборы, торцевые элементы' },
];

/** В каких разделах кухни карточка (по moduleTypeId). */
export function kitchenSectionsOf(mt: string): KitchenSection[] {
  if (mt.startsWith('filler.')) return ['extra'];
  if (mt === 'plumbing.sink' || mt === 'plumbing.faucet') return ['sink'];
  if (mt.startsWith('appliance.')) return ['tech'];
  const g = groupOf(mt);
  if (!g) return [];
  const p = placementOf(mt);
  // угловые — и в «Угловых», и в разделе своей высоты (нижние / верхние / высокие), запись каталога одна
  const out: KitchenSection[] = p === 'corner' ? ['corner', g] : p === 'end' ? ['extra'] : [g];
  if (/\.sink(\.|$)/.test(mt)) out.push('sink');
  return out;
}

/** Две группы верхнего уровня каталога (§5.1): названия разделов → категории каталога, из которых они собраны. */
export const CATALOG_GROUPS: { title: string; sections: { title: string; categories: string[] }[] }[] = [
  {
    title: 'По помещениям',
    sections: [
      { title: 'Кухня', categories: [] },
      { title: 'Гостиная', categories: ['Гостиная'] },
      { title: 'Спальня', categories: ['Спальня'] },
      { title: 'Детская', categories: ['Детская'] },
      { title: 'Прихожая', categories: ['Прихожая'] },
      { title: 'Ванная и санузел', categories: ['Ванная и сантехника'] },
      { title: 'Балкон и лоджия', categories: ['Балкон и лоджия'] },
    ],
  },
  {
    title: 'По типу объекта',
    sections: [
      { title: 'Шкафы и хранение', categories: ['Шкафы и гардеробные'] },
      { title: 'Столы и стулья', categories: ['Столы', 'Стулья'] },
      { title: 'Бытовая техника', categories: ['Бытовая техника', 'Техника'] },
      { title: 'Декор и аксессуары', categories: ['Декор', 'Зеркала'] },
    ],
  },
];

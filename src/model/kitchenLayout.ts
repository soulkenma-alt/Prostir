// «Собрать кухню»: прямая, Г- и П-образная кухня по выбранным стенам. Группа кухни — лёгкая сущность со ссылками
// (стены, мебель, угловые, столешницы) и параметрами сборки; сами шкафы — обычная мебель, после создания каждая
// правится отдельно. Без React и стора: планировщик — geometry/kitchenPlan.ts, команды — commands/kitchenBuildActions.ts.
import type { FurnitureItem, Id, Point, Variant } from './types';
import { protectReasons, type KeepChoice, type ProtectReason } from './ownership';

export type KitchenShape = 'straight' | 'L' | 'U';
export type KitchenRowTier = 'lower' | 'upper';

/** Выбранная грань стены (сторона — как у ряда кухни). */
export interface KitchenWallRef {
  wallId: Id;
  side: 'min' | 'max';
}

/**
 * Решение по препятствию на пути ряда: остановить ряд перед ним; оставить промежуток (место до препятствия свободно,
 * ряд — дальше за ним); продолжить (модули до препятствия и за ним); у окна — «не мешает» (ставить и под ним).
 */
export type ObstacleChoice = 'stop' | 'gap' | 'continue' | 'through';

export type SlotKind =
  | 'door'
  | 'drawers'
  | 'sink'
  | 'hob'
  | 'appliance'
  | 'cargo'
  | 'tall'
  | 'free'
  | 'fridge'
  | 'fridgeBuiltIn'
  | 'ovenTall'
  | 'dishwasher'
  | 'own';

/** Высокие места: в верхнем ряду над ними — без вопроса пусто. */
export const TALL_KINDS: SlotKind[] = ['tall', 'fridge', 'fridgeBuiltIn', 'ovenTall'];

/** Место в ряду: вид модуля и ширина; locked — ширина задана пользователем (не подгоняется). free — свободная часть. */
export interface KitchenSlot {
  id: string;
  kind: SlotKind;
  width: number;
  locked?: boolean;
  /** 'own': свой предмет (купленный шкаф или прибор) — ставится как есть, без смены конструкции. */
  itemId?: Id;
  /** Новый прибор, который уже есть у пользователя (создаётся с отметкой «куплен»). */
  bought?: boolean;
  /** Роль в компоновке (подпись на схеме варианта): «зона готовки», «рабочая поверхность»… */
  role?: string;
  /** Холодильник в обрамлении: ширина самого холодильника (место — ширина обрамления). */
  surround?: number;
  /** Шкаф под мойку: какая мойка будет (мойку ещё не купили) — чаши и вырез по ней. */
  sink?: import('./sink').SinkChoice;
  /** Над этим местом — варочная (посудомойка под варочной): вырез столешницы под варочную. */
  hobAbove?: boolean;
}

/** Вид нижнего углового в сборке кухни. */
/** Наполнение углового: полки или механизм. */
export type CornerFill = 'shelves' | 'carousel' | 'lemans' | 'magic';
export const CORNER_FILL_NAMES: Record<CornerFill, string> = { shelves: 'Полки', carousel: 'Карусель', lemans: 'LeMans', magic: 'Magic Corner' };

export type CornerKind = 'L' | 'blind' | 'diagonal' | 'sink' | 'blindSink' | 'diagonalSink';
export const CORNER_NAMES: Record<CornerKind, string> = {
  L: 'Г-образный',
  blind: '«Глухой угол»',
  diagonal: 'Диагональный',
  sink: 'Г-образный под мойку',
  blindSink: '«Глухой угол» под мойку',
  diagonalSink: 'Диагональный под мойку',
};
/** «Глухой угол» (обычный или под мойку): ориентация глухой части — по углу, перебираются обе. */
export const isBlindCorner = (k: CornerKind | undefined) => k === 'blind' || k === 'blindSink';
/** Угловые под мойку (мойка в углу — в ряду её нет). */
export const isSinkCorner = (k: CornerKind | undefined) => k === 'sink' || k === 'blindSink' || k === 'diagonalSink';
/** Каталожные типы угловых под мойку. */
export const SINK_CORNER_TYPES = new Set(['base.corner.sink', 'base.corner.blind.sink', 'base.corner.diagonal.sink']);
/** Коротко: чем хорош и чем плох каждый угловой (подсказка при выборе). */
export const CORNER_HINT: Record<CornerKind, string> = {
  L: 'Г-образный: самый вместительный, полки в обоих плечах, можно карусель; дверь узкая (~300 мм).',
  diagonal: 'Диагональный: широкая дверь, угол хорошо доступен; выступает в угол, столешница со скосом.',
  blind: '«Глухой угол»: дешевле, плечо другой стены идёт до угла; в глухую часть тянуться далеко (или механизм LeMans / Magic Corner).',
  sink: 'Г-образный под мойку: мойка в углу, прямые участки свободны под работу; тянуться дальше, под мойкой — только дверь.',
  blindSink: '«Глухой угол» под мойку: мойка над дверной частью у угла, глухая часть уходит под соседний ряд; дешевле Г-образного, шкаф 1150 мм.',
  diagonalSink: 'Диагональный под мойку: мойка на скосе, широкая дверь — до мойки удобно дотянуться; столешница со скосом.',
};
/** Каталожный тип нижнего углового. */
export const CORNER_TYPE: Record<CornerKind, string> = {
  L: 'kitchen-corner',
  blind: 'kitchen-corner-blind',
  diagonal: 'base.corner.diagonal',
  sink: 'base.corner.sink',
  blindSink: 'base.corner.blind.sink',
  diagonalSink: 'base.corner.diagonal.sink',
};

export interface KitchenBuildSpec {
  /**
   * Убрать при сборке (ТЗ UX-кухни, решение 25.11.2026): предметы прошлой кухни, не собранной мастером, — после вопроса
   * «заменить новой кухней?». Убираются в той же команде, что и сборка (одна отмена); план строится без них.
   */
  removeOld?: Id[];
  shape: KitchenShape;
  /** Грани стен по порядку обхода (несколько стен на одной прямой — одно плечо). */
  walls: KitchenWallRef[];
  /** Прямая: ряд от другого конца. Г/П: обход стен в обратном порядке (угловой — спинкой к другой стене). */
  reverse?: boolean;
  /** Нижний угловой: Г-образный 900×900, «слепой угол» 1000×600, диагональный 900×900 или угловой под мойку (Г 900×900, мойка в углу). */
  corner: CornerKind;
  /**
   * «Слепой угол» (по индексу угла): true — глухая (длинная) часть вдоль следующей стены угла, false — вдоль предыдущей;
   * нет значения — выбирается автоматически (обе ориентации, где больше помещается).
   */
  cornerFlip?: Record<number, boolean>;
  /** Ориентация угла задана пользователем — автосборка её не меняет без подтверждения. */
  cornerLock?: Record<number, boolean>;
  /** Поставить в нижний угловой подходящий механизм (Г / диагональный — карусель, «слепой угол» — LeMans); под мойку — нет. */
  cornerMechanism?: boolean;
  /**
   * Допустимое наполнение нижнего углового (ТЗ «Регрессии» §19.2, §19.4): из отмеченного ставится первое, что подходит к корпусу
   * (вид шкафа, размеры, проём, мойка и трубы); ни одно не подходит — полки с пояснением. Нет — по cornerMechanism (как раньше).
   */
  cornerFills?: CornerFill[];
  /** Г-образный нижний: дверь-книжка, две отдельные двери или «подобрать» (книжка, а если задевает соседей — две двери); нет — книжка. */
  cornerDoor?: 'fold' | 'separate' | 'auto';
  /** Книжка: сторона складывания задана пользователем (нет — подбирается: где створка ничего не задевает). */
  cornerFold?: 'A' | 'B';
  /** Верхний угловой: Г-образный, диагональный или без углового (угол свободен); нет — по нижнему. */
  upperCorner?: 'L' | 'diagonal' | 'none';
  lower: boolean;
  upper: boolean;
  /** Антресоли до потолка: над верхними модулями и над высокими (холодильник, пеналы), если до потолка больше 200 мм. */
  mezzanine?: boolean;
  /** Вытяжка над варочной: конструкция (настоящий прибор, у встраиваемых — со шкафом); нет — вытяжка не ставится. */
  hood?: {
    kind: import('./kitchenAppliance').HoodKind;
    bought?: boolean;
    /** Своя купленная вытяжка (переезжает со своими размерами). */
    itemId?: Id;
    /** Размеры модели, мм (нет — по месту и конструкции). */
    size?: { width?: number; depth?: number; height?: number };
    /** От варочной до низа вытяжки по инструкции, мм (нет — проектный ориентир по конструкции и нагреву). */
    clearance?: number;
    /** Отвод воздуха в вентиляцию (воздуховод) или рециркуляция (угольный фильтр, без воздуховода); нет — отвод. */
    air?: 'exhaust' | 'recirc';
  };
  /**
   * Техника настоящими приборами (мастер; ТЗ «Регрессии UI/UX» §17): варочная панель над её местом, духовка и СВЧ — в нишах,
   * СВЧ на столешнице. itemId — свой купленный прибор (переезжает со своими размерами). Нет — только шкафы (как раньше).
   */
  appliances?: {
    hob?: { type: 'hobInduction' | 'hobElectric'; itemId?: Id; /** Новая: нагрев (газовая — тип hobElectric + heatSource gas) и число зон. */ heat?: import('./kitchenAppliance').HeatSource; zones?: number };
    oven?: { itemId?: Id };
    microwave?: { place: 'tall' | 'counter' | 'upper'; itemId?: Id };
  };
  /** Дополнительно к рядам: остров, полуостров, обеденный стол или остров-стол (`placeKitchenExtra`); нет — ничего. */
  extra?: import('../geometry/kitchen/kitchenExtra').KitchenExtraKind;
  /** Решения по препятствиям: ключ `${ярус}:${препятствие}`. */
  choices: Record<string, ObstacleChoice>;
  /** Правленые места по участкам (ключ участка из плана); нет — авто. */
  slots: Record<string, KitchenSlot[]>;
  /** Пересобрать эту группу: её обычные модули не препятствие и при создании заменяются (защищённые — по `keep`). */
  replace?: Id;
  /** Пересборка: решения по защищённым предметам группы (купленные, установленные, изменённые вручную); нет — оставить. */
  keep?: Record<Id, KeepChoice>;
  /**
   * Ответы мастера «Собрать кухню», по которым собрана кухня (`KitchenNeeds` без купленных и разовых полей): при «Изменить кухню»
   * мастер открывается с ними. Нет — кухня собрана раньше или вручную (ответы восстанавливаются по составу, `needsFromKitchen`).
   */
  wizard?: Record<string, unknown>;
}

export interface KitchenLayout {
  id: Id;
  name: string;
  /** Параметры, по которым собрана (для «Обновить компоновку»). */
  spec: KitchenBuildSpec;
  /** Модули рядов и доборы. */
  furniture: Id[];
  /** Угловые шкафы (по одному на угол). */
  corners: Id[];
  /** Столешницы, построенные по этой кухне. */
  countertops: Id[];
  /**
   * Снимок направляющих при сборке (ТЗ «Мебель → Кухня» §11.6): ссылка на стену/«Границу» этого варианта и её концы.
   * Изменили или удалили «Границу» — мебель остаётся на месте, в ⚠ KITCHEN_GUIDE_REFERENCE_CHANGED. Старые кухни — без снимка.
   */
  guides?: KitchenGuideSnap[];
}

export interface KitchenGuideSnap {
  wallId: Id;
  kind: 'wall' | 'boundary';
  a: Point;
  b: Point;
}

/** Сторона размещения — все выбранные направляющие на другую сторону (только предпросмотр). */
export function flippedSides(b: KitchenBuildSpec): KitchenBuildSpec {
  return { ...b, walls: b.walls.map((w) => ({ ...w, side: w.side === 'max' ? 'min' : 'max' })), slots: {} };
}

/** Изменённые/удалённые направляющие-«Границы» группы (стены здесь не проверяются — их правит редактор стен). */
export function changedGuides(v: Pick<Variant, 'walls' | 'nodes'>, k: Pick<KitchenLayout, 'guides'>): KitchenGuideSnap[] {
  const moved = (p: Point, q: Point | undefined) => !q || Math.hypot(p.x - q.x, p.y - q.y) > 1;
  return (k.guides ?? []).filter((g) => {
    if (g.kind !== 'boundary') return false;
    const w = v.walls[g.wallId];
    if (!w || w.kind !== 'virtual') return true;
    const a = v.nodes[w.startNodeId];
    const b = v.nodes[w.endNodeId];
    return moved(g.a, a) || moved(g.b, b);
  });
}

export const SHAPE_NAMES: Record<KitchenShape, string> = { straight: 'Прямая', L: 'Г-образная', U: 'П-образная' };
export const SHAPE_ARMS: Record<KitchenShape, number> = { straight: 1, L: 2, U: 3 };

export const SLOT_NAMES: Record<SlotKind, string> = {
  door: 'с дверцами',
  drawers: 'с ящиками',
  sink: 'под мойку',
  hob: 'под варочную',
  appliance: 'под технику',
  cargo: 'карго / бутылочница',
  tall: 'пенал',
  free: 'свободно',
  fridge: 'холодильник',
  fridgeBuiltIn: 'пенал под встр. холодильник',
  ovenTall: 'пенал под духовку',
  dishwasher: 'посудомойка',
  own: 'свой шкаф',
};

/** Вид места → модуль каталога (ярус). Верхний ряд — только дверцы / свободно. */
export function slotCatalogType(kind: SlotKind, tier: KitchenRowTier): string | null {
  if (kind === 'free' || kind === 'own') return null;
  if (tier === 'upper') return 'kitchenUpper';
  switch (kind) {
    case 'drawers':
      return 'kitchen-drawers';
    case 'sink':
      return 'kitchen-sink';
    case 'hob':
      return 'kitchen-hob';
    case 'appliance':
      return 'kitchen-appliance';
    case 'cargo':
      return 'kitchen-bottle';
    case 'tall':
      return 'kitchenTall';
    case 'fridge':
      return 'fridge';
    case 'fridgeBuiltIn':
      return 'fridgeBuiltIn';
    case 'ovenTall':
      return 'kitchenTallOven';
    case 'dishwasher':
      // модуль под посудомойку (п. 39), машина — в его нише (kitchenPlan)
      return 'base.dishwasher';
    default:
      return 'kitchen-cabinet';
  }
}

/** Типовые ширины по виду места (мм) — для подгонки незакреплённых. */
export function slotWidths(kind: SlotKind, tier: KitchenRowTier): number[] {
  if (tier === 'upper') return [300, 400, 450, 500, 600, 800];
  switch (kind) {
    case 'cargo':
      return [150, 200, 300];
    case 'appliance':
      return [450, 600];
    case 'tall':
    case 'ovenTall':
      return [400, 450, 500, 600];
    case 'fridge':
      return [600, 700, 900];
    case 'fridgeBuiltIn':
      return [600];
    case 'dishwasher':
      return [450, 600];
    case 'sink':
      return [450, 500, 600, 800, 900];
    default:
      return [300, 400, 450, 500, 600, 800, 900];
  }
}

/** Ширина нового места по виду. */
export function slotDefaultWidth(kind: SlotKind, tier: KitchenRowTier): number {
  if (kind === 'cargo') return 150;
  if (kind === 'sink' && tier === 'lower') return 800;
  return 600;
}

/** Группы кухни варианта; ссылки на удалённую мебель/столешницы отброшены. */
export function kitchensOf(v: Pick<Variant, 'kitchens' | 'furniture' | 'countertops'>): KitchenLayout[] {
  return Object.values(v.kitchens ?? {}).map((k) => ({
    ...k,
    furniture: k.furniture.filter((id) => v.furniture[id]),
    corners: k.corners.filter((id) => v.furniture[id]),
    countertops: k.countertops.filter((id) => v.countertops[id]),
  }));
}

/** Группа, в которую входит предмет (модуль ряда, добор или угловой). */
export function kitchenOfItem(v: Pick<Variant, 'kitchens' | 'furniture' | 'countertops'>, id: Id): KitchenLayout | null {
  return kitchensOf(v).find((k) => k.furniture.includes(id) || k.corners.includes(id)) ?? null;
}

/** Защищённые предметы группы (купленные, установленные, изменённые вручную) — пересборка их без решения не трогает. */
export function kitchenProtected(v: Pick<Variant, 'kitchens' | 'furniture'>, layoutId: Id): { item: FurnitureItem; reasons: ProtectReason[]; corner: boolean }[] {
  const k = v.kitchens?.[layoutId];
  if (!k) return [];
  return [...k.corners.map((id) => [id, true] as const), ...k.furniture.map((id) => [id, false] as const)].flatMap(([id, corner]) => {
    const item = v.furniture[id];
    const reasons = item ? protectReasons(item) : [];
    return item && reasons.length ? [{ item, reasons, corner }] : [];
  });
}

/** Убрать предмет из группы (сам предмет не меняется). Группа без мебели удаляется. */
export function withoutKitchenItem(v: Variant, id: Id): Variant {
  const k = kitchenOfItem(v, id);
  if (!k || !v.kitchens) return v;
  const next = { ...k, furniture: k.furniture.filter((x) => x !== id), corners: k.corners.filter((x) => x !== id) };
  const kitchens = { ...v.kitchens };
  if (next.furniture.length + next.corners.length === 0) delete kitchens[k.id];
  else kitchens[k.id] = next;
  return { ...v, kitchens: Object.keys(kitchens).length ? kitchens : undefined };
}

/** Клик по грани стены при сборке: добавить в конец обхода или убрать, если уже выбрана (места рядов — заново). */
export function toggledWall(b: KitchenBuildSpec, ref: KitchenWallRef): KitchenBuildSpec {
  const i = b.walls.findIndex((w) => w.wallId === ref.wallId);
  return { ...b, walls: i >= 0 ? b.walls.filter((_, k) => k !== i) : [...b.walls, ref], slots: {} };
}

// Техника собранной кухни настоящими приборами (ТЗ «Регрессии UI/UX» §17, P0): не только шкаф с вырезом или ниша, а сам прибор —
// с габаритами, в 2D и 3D, в проверках и в файле:
//   варочная панель — над местом варочной (шкаф под варочную, посудомойка или шкаф с духовкой под ней), посадку на
//   столешницу делает seatCounterItems; духовка — в нише шкафа под духовку / пенала; СВЧ — в нише пенала или на столешнице
//   (на самом длинном свободном участке, у стены). Свой купленный прибор (itemId) переезжает сам — со своими размерами.
// СВЧ на полке верхнего шкафа прибором не ставится: глубина верхних (300–350) меньше СВЧ (~400) — нужен отдельный
// шкаф-ниша; в варианте — пояснение.
// Только данные — без React, Konva, three.
import { catalogEntry } from '../../model/catalog';
import { cabinetOf } from '../../model/cabinet';
import { furnitureFromCatalog } from '../../model/items';
import type { KitchenBuildSpec } from '../../model/kitchenLayout';
import { cabinetNiches, nicheFit, placeInNiche } from '../../model/niches';
import { lowerHeight, PROGRAM, type ResolvedProfile } from '../../model/sizeProfiles';
import type { FurnitureItem, Id, Variant } from '../../model/types';
import type { KitchenArm, PlanSegment } from './kitchenPlan';
import { toWorld } from '../furniture/furniture';
import { add, scale } from '../vec';

/** Роли мест сборщика (kitchenSmart ROLE). */
const HOB_ROLE = 'В';

export type KitchenDevices = NonNullable<KitchenBuildSpec['appliances']>;

/** Свои приборы, которые сборка переставляет (не препятствие на прежнем месте). */
export const deviceItemIds = (spec: Pick<KitchenBuildSpec, 'appliances' | 'hood'>): Id[] =>
  [spec.appliances?.hob?.itemId, spec.appliances?.oven?.itemId, spec.appliances?.microwave?.itemId, spec.hood?.itemId].filter((x): x is Id => !!x);

/** Свой прибор: на плане или в «Моей мебели». */
function ownItem(v: Variant, id: Id | undefined): FurnitureItem | undefined {
  return id ? (v.furniture[id] ?? v.unplaced?.[id]) : undefined;
}

/** Новый прибор из каталога (или свой — копия с его размерами и id). */
function deviceOf(v: Variant, type: string, itemId: Id | undefined, profile?: ResolvedProfile): FurnitureItem | null {
  const own = ownItem(v, itemId);
  if (own) return { ...own };
  const card = catalogEntry(type);
  return card ? furnitureFromCatalog(card, { x: 0, y: 0 }, 0, profile) : null;
}

/** Место варочной в нижнем ряду: предмет под ней и отрезок вдоль плеча. */
function hobPlace(segments: PlanSegment[]): { arm: number; t0: number; t1: number; item: FurnitureItem } | null {
  for (const s of segments) {
    if (s.tier !== 'lower') continue;
    for (const p of s.slots) if (p.item && (p.slot.kind === 'hob' || p.slot.hobAbove || p.slot.role === HOB_ROLE)) return { arm: s.arm, t0: p.t0, t1: p.t1, item: p.item };
  }
  return null;
}

/** Ниша нужного вида в шкафах плана (свободная). */
function freeNiche(items: FurnitureItem[], kind: 'oven' | 'microwave', taken: Set<string>) {
  for (const cab of items) {
    const c = cabinetOf(cab);
    if (!c) continue;
    for (const g of cabinetNiches(cab, c)) {
      const key = `${cab.id}:${g.niche.id}`;
      if (g.niche.kind === kind && !taken.has(key)) return { cab, g, key };
    }
  }
  return null;
}

/** Самый длинный свободный участок столешницы (без мойки, варочной, высоких и техники на полу). */
function longestFreeRun(segments: PlanSegment[]): { arm: number; t0: number; t1: number } | null {
  let best: { arm: number; t0: number; t1: number } | null = null;
  for (const arm of new Set(segments.map((s) => s.arm))) {
    const slots = segments
      .filter((s) => s.tier === 'lower' && s.arm === arm)
      .flatMap((s) => s.slots)
      .filter((p) => p.item)
      .sort((a, b) => a.t0 - b.t0);
    let run: { t0: number; t1: number } | null = null;
    const close = () => {
      if (run && (!best || run.t1 - run.t0 > best.t1 - best.t0)) best = { arm, ...run };
      run = null;
    };
    for (const p of slots) {
      const busy = p.slot.role === 'М' || p.slot.role === HOB_ROLE || p.slot.kind === 'sink' || p.slot.kind === 'hob' || p.item!.height > 1500 || /^(stove|fridge)/.test(p.item!.type);
      if (busy || (run && p.t0 > run.t1 + 2)) close();
      if (!busy) run = run ? { t0: run.t0, t1: p.t1 } : { t0: p.t0, t1: p.t1 };
    }
    close();
  }
  return best;
}

/** Предмет у стены плеча: середина по ходу t, спинкой к стене на отступе back. */
function atWall(f: FurnitureItem, arm: KitchenArm, t: number, back: number): FurnitureItem {
  const at = add(add(arm.S, scale(arm.u, t)), scale(arm.out, back + f.depth / 2));
  const rotation = (Math.atan2(-arm.out.x, arm.out.y) * 180) / Math.PI;
  return { ...f, x: at.x, y: at.y, rotation: Math.round((((rotation % 360) + 360) % 360) * 1e6) / 1e6 };
}

/**
 * Приборы для готового плана: новые предметы (или свои, переставленные) и пояснения. items — модули плана (шкафы с нишами,
 * шкаф под варочную).
 */
export function kitchenDeviceItems(
  v: Variant,
  spec: KitchenBuildSpec,
  arms: KitchenArm[],
  segments: PlanSegment[],
  items: FurnitureItem[],
  profile?: ResolvedProfile,
): { items: FurnitureItem[]; notes: string[] } {
  const want = spec.appliances;
  if (!want || !spec.lower) return { items: [], notes: [] };
  const out: FurnitureItem[] = [];
  const notes: string[] = [];
  const pv = profile?.values ?? PROGRAM;
  const worktop = lowerHeight(pv) + pv.countertopThickness;
  const taken = new Set<string>(items.filter((f) => f.host).map((f) => `${f.host!.cabinetId}:${f.host!.nicheId}`));
  // варочная панель: по центру места варочной, стекло на столешнице (точная посадка — по столешнице при записи)
  if (want.hob) {
    const place = hobPlace(segments);
    const hob = deviceOf(v, want.hob.type, want.hob.itemId, profile);
    if (place && hob) {
      const under = place.item;
      const own = !!ownItem(v, want.hob.itemId);
      // новая — по ширине места минус 10 мм (типовые 450 / 600 / 750 / 900); своя — как есть
      const width = own ? hob.width : place.t1 - place.t0 - 10;
      // по центру выреза (cutoutFor): посередине между краем столешницы (свес) и стеной (отступ шкафа от неё)
      const overhang = Math.max(0, pv.countertopDepth - under.depth - (under.wallGap ?? pv.baseRearServiceGap));
      const at = toWorld(under, { x: 0, y: (overhang - Math.max(0, under.wallGap ?? 0)) / 2 });
      const heat = own ? undefined : want.hob.heat;
      const look = own ? {} : { ...(heat ? { heatSource: heat } : {}), ...(want.hob.zones ? { hobZones: want.hob.zones } : {}) };
      const name = heat === 'gas' ? 'Газовая варочная панель' : hob.name;
      out.push({
        ...hob,
        ...look,
        width,
        x: Math.round(at.x * 10) / 10,
        y: Math.round(at.y * 10) / 10,
        rotation: under.rotation,
        elevation: worktop,
        ...(own ? {} : { name: `${name} ${Math.round(width / 10) * 10}` }),
      });
      if (/^dishwasher/.test(under.type) || under.type === 'base.dishwasher')
        notes.push('Варочная над посудомойкой: корпус панели под столешницей почти касается посудомойки — нужна модель с низким корпусом, посудомойку опустить ножками; сверьте обе инструкции');
    } else if (!place) notes.push('Варочная панель: в кухне нет места варочной — прибор не поставлен');
  }
  // духовка: ниша шкафа под духовку или пенала
  if (want.oven) {
    const n = freeNiche(items, 'oven', taken);
    let oven = deviceOf(v, 'oven', want.oven.itemId, profile);
    if (n && oven) {
      taken.add(n.key);
      // новая духовка — модель под глубину ниши (бывают 530–570 мм): у нижнего шкафа «Стандарта Украины» (500 мм) ниша до стены 542;
      // своя купленная — как есть (не помещается — предупреждение в проверках)
      if (!ownItem(v, want.oven.itemId) && nicheFit(oven, n.g)?.status === 'invalid') {
        const d = Math.max(530, Math.min(oven.depth, Math.floor(n.g.bodyDepth + 10)));
        if (d < oven.depth) {
          oven = { ...oven, depth: d };
          notes.push(`Духовой шкаф: ниша в шкафу ${Math.round(n.g.bodyDepth)} мм — нужна модель глубиной до ${d} мм (с панелью), сверьте с паспортом`);
        }
      }
      out.push({ ...oven, ...placeInNiche(n.cab, n.g, oven), host: { cabinetId: n.cab.id, sectionId: n.g.section.id, nicheId: n.g.niche.id } });
    } else if (!n) notes.push('Духовой шкаф: в кухне нет ниши под духовку — прибор не поставлен');
  }
  // СВЧ
  const mw = want.microwave;
  if (mw?.place === 'tall') {
    const n = freeNiche(items, 'microwave', taken);
    const m = deviceOf(v, 'microwaveBuiltIn', mw.itemId, profile);
    if (n && m) {
      taken.add(n.key);
      out.push({ ...m, ...placeInNiche(n.cab, n.g, m), host: { cabinetId: n.cab.id, sectionId: n.g.section.id, nicheId: n.g.niche.id } });
    } else if (!n) notes.push('Микроволновка: в пенале нет ниши под СВЧ — прибор не поставлен');
  } else if (mw?.place === 'counter') {
    const run = longestFreeRun(segments);
    const m = deviceOf(v, 'microwave', mw.itemId, profile);
    const arm = run && arms.find((a) => a.index === run.arm);
    if (run && arm && m && run.t1 - run.t0 >= m.width) {
      // у стены (30 мм от неё), в конце свободного участка — середина остаётся для работы
      out.push(atWall({ ...m, elevation: worktop }, arm, run.t1 - m.width / 2 - 20, 30));
    } else notes.push('Микроволновка на столешнице: свободного участка шириной с прибор нет — не поставлена');
  } else if (mw?.place === 'upper') {
    notes.push('Микроволновка на полке верхнего шкафа прибором не поставлена: верхние шкафы мельче СВЧ (300–350 против ~400 мм) — нужен отдельный шкаф-ниша или полка');
  }
  return { items: out, notes };
}

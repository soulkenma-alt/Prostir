// «Мебель → Кухня → Собрать кухню»: выбор стен, параметры, решения по препятствиям, правка мест — без истории (это
// ещё не план); «Создать» — одна команда истории (все шкафы, доборы, угловые и группа кухни разом, Ctrl+Z убирает всё).
import { planKitchen, autoSlots, isGuideBoundary, type KitchenPlan, withoutOld } from '../geometry/kitchen/kitchenPlan';
import { autoCutouts, counterContours, ctRoom, countertopsFromPieces, ctRebuildable, underCounter } from '../geometry/kitchen/countertopBuild';
import type { Countertop } from '../model/types';
import { cabinetOf } from '../model/cabinet';
import { captureFridges, fitFridgeHousings, syncHosted } from '../model/niches';
import { canHostSink, defaultSink } from '../model/sink';
import { ctOverhangNow } from '../store/editor';
import { getActiveVariant, uid } from '../model/factory';
import { SHAPE_NAMES, flippedSides, kitchensOf, slotDefaultWidth, toggledWall, withoutKitchenItem, type KitchenBuildSpec, type KitchenLayout, type KitchenSlot, type KitchenWallRef, type ObstacleChoice, type SlotKind } from '../model/kitchenLayout';
import type { FurnitureItem, Id, Variant } from '../model/types';
import { isBought, unplaceItems, withKitchenSig, type KeepChoice } from '../model/ownership';
import { askChoice, commitVariant, flash, setSelection, useEditor, activeProfile } from '../store/editor';
import { switchTool } from '../tools';
import { refreshKitchenPreview } from '../tools/kitchenTool';
import { rebuiltFixtures } from './fixtureActions';
import { openKitchenWizard } from './kitchenWizardActions';
import { seatCounterItems } from '../geometry/kitchen/counterSeat';

const variant = () => getActiveVariant(useEditor.getState().project);

export const DEFAULT_BUILD: KitchenBuildSpec = { shape: 'L', walls: [], corner: 'L', lower: true, upper: true, choices: {}, slots: {} };

/** Начать сборку (или пересборку группы — spec из неё). */
export function startKitchenBuild(spec: Partial<KitchenBuildSpec> = {}): void {
  useEditor.setState({ kitchenPlace: 'build', kitchenRun: null });
  if (useEditor.getState().tool !== 'kitchen') switchTool('kitchen');
  // на телефоне панель не открываем — стены выбирают на плане, всё нужное в полоске сверху
  useEditor.setState({ kitchenBuild: { ...DEFAULT_BUILD, ...spec }, panelOpen: typeof window === 'undefined' || window.innerWidth > 760 });
  refreshKitchenPreview();
}

export function cancelKitchenBuild(): void {
  useEditor.setState({ kitchenBuild: null, kitchenPlace: 'single' });
  switchTool('select');
  // смотрели вариант из сборщика — снова окно с вариантами
  const w = useEditor.getState().kitchenWizard;
  if (w && w.viewing !== null) useEditor.setState({ kitchenWizard: { ...w, viewing: null } });
}

function patch(p: Partial<KitchenBuildSpec>): void {
  const b = useEditor.getState().kitchenBuild;
  if (!b) return;
  useEditor.setState({ kitchenBuild: { ...b, ...p } });
  refreshKitchenPreview();
}

/** Форма, порядок, направление — места рядов считаются заново (решения по препятствиям остаются). */
export function setBuildOption(p: Partial<Pick<KitchenBuildSpec, 'shape' | 'reverse' | 'corner' | 'lower' | 'upper' | 'mezzanine'>>): void {
  patch({ ...p, slots: {} });
}

/**
 * Ориентация «слепого угла» у угла index: true — глухая часть вдоль следующей стены, false — вдоль предыдущей (закрепляется:
 * автосборка её не меняет), null — авто (из двух ориентаций та, где больше помещается).
 */
export function setCornerFlip(index: number, flip: boolean | null): void {
  const b = useEditor.getState().kitchenBuild;
  if (!b) return;
  const cornerFlip = { ...b.cornerFlip };
  const cornerLock = { ...b.cornerLock };
  if (flip === null) {
    delete cornerFlip[index];
    delete cornerLock[index];
  } else {
    cornerFlip[index] = flip;
    cornerLock[index] = true;
  }
  patch({ cornerFlip, cornerLock });
}

/** Клик по грани стены: добавить в конец (по порядку обхода) или убрать, если уже выбрана. */
export function toggleBuildWall(ref: KitchenWallRef): void {
  const b = useEditor.getState().kitchenBuild;
  if (!b) return;
  patch(toggledWall(b, ref));
}

/** «⇄ Сторона»: шкафы — по другую сторону выбранных направляющих (меняется только предпросмотр). */
export function flipBuildSides(): void {
  const b = useEditor.getState().kitchenBuild;
  if (b) patch(flippedSides(b));
}

export function removeBuildWall(i: number): void {
  const b = useEditor.getState().kitchenBuild;
  if (b) patch({ walls: b.walls.filter((_, k) => k !== i), slots: {} });
}

export function moveBuildWall(i: number, dir: -1 | 1): void {
  const b = useEditor.getState().kitchenBuild;
  if (!b || i + dir < 0 || i + dir >= b.walls.length) return;
  const walls = [...b.walls];
  [walls[i], walls[i + dir]] = [walls[i + dir], walls[i]];
  patch({ walls, slots: {} });
}

/** Решение по препятствию; места этого ряда и плеча считаются заново (участки меняются). */
export function setObstacleChoice(key: string, arm: number, choice: ObstacleChoice): void {
  const b = useEditor.getState().kitchenBuild;
  if (!b) return;
  const tier = key.split(':')[0];
  const slots = Object.fromEntries(Object.entries(b.slots).filter(([k]) => !k.startsWith(`${tier}:${arm}:`)));
  patch({ choices: { ...b.choices, [key]: choice }, slots });
}

export type SlotOp =
  | { op: 'width'; id: string; width: number }
  | { op: 'lock'; id: string; locked: boolean }
  | { op: 'kind'; id: string; kind: SlotKind }
  | { op: 'remove'; id: string }
  | { op: 'move'; id: string; dir: -1 | 1 }
  | { op: 'add'; kind: SlotKind }
  | { op: 'reset' };

/** Правка мест участка: ширина числом закрепляет её; остальные подгоняются планировщиком. */
export function editSlots(segKey: string, current: KitchenSlot[], len: number, op: SlotOp): void {
  const b = useEditor.getState().kitchenBuild;
  if (!b) return;
  const tier = segKey.startsWith('upper') ? 'upper' : 'lower';
  if (op.op === 'reset') {
    const slots = { ...b.slots };
    delete slots[segKey];
    patch({ slots });
    return;
  }
  let list = (b.slots[segKey] ?? (current.length ? current : autoSlots(segKey, len, tier))).map((s) => ({ ...s }));
  const at = 'id' in op ? list.findIndex((s) => s.id === op.id) : -1;
  switch (op.op) {
    case 'width':
      if (at >= 0) list[at] = { ...list[at], width: Math.max(20, Math.round(op.width)), locked: true };
      break;
    case 'lock':
      if (at >= 0) list[at] = { ...list[at], locked: op.locked || undefined };
      break;
    case 'kind':
      if (at >= 0) list[at] = { ...list[at], kind: op.kind, ...(list[at].locked ? {} : { width: slotDefaultWidth(op.kind, tier) }) };
      break;
    case 'remove':
      list = list.filter((s) => s.id !== op.id);
      break;
    case 'move':
      if (at >= 0 && at + op.dir >= 0 && at + op.dir < list.length) [list[at], list[at + op.dir]] = [list[at + op.dir], list[at]];
      break;
    case 'add':
      list.push({ id: `${segKey}:n${uid()}`, kind: op.kind, width: slotDefaultWidth(op.kind, tier), ...(op.kind === 'free' ? { locked: true } : {}) });
      break;
  }
  patch({ slots: { ...b.slots, [segKey]: list } });
}

/** Создать по плану: одна команда — модули, доборы, угловые и группа кухни (пересборка заменяет мебель группы). */
export function buildKitchenInto(v0: Variant, spec: KitchenBuildSpec, plan: KitchenPlan = planKitchen(v0, spec)): { variant: Variant; layout: KitchenLayout } | { error: string } {
  // прошлая кухня, которую заменяет эта сборка, убирается в той же команде (одна отмена)
  const v = withoutOld(v0, spec.removeOld);
  if (plan.error) return { error: plan.error };
  if (!plan.ok) return { error: plan.problems[0] ?? 'План не готов' };
  if (!plan.items.length) return { error: 'В плане нет ни одного модуля' };
  const old = spec.replace ? v.kitchens?.[spec.replace] : undefined;
  const oldIds = [...(old?.corners ?? []), ...(old?.furniture ?? [])].filter((id) => v.furniture[id]);
  const keptIds = new Set(plan.kept);
  // убрать с плана в «Мою мебель» — только купленные с таким решением
  const toUnplace = oldIds.filter((id) => !keptIds.has(id) && spec.keep?.[id] === 'unplace' && isBought(v.furniture[id]));
  // свои предметы в ряду (купленные шкафы и техника): тот же предмет переезжает на место, из «Моей мебели» — на план
  const ownIds = new Set(plan.items.filter((f) => v.furniture[f.id] || v.unplaced?.[f.id]).map((f) => f.id));
  let base = toUnplace.length ? unplaceItems(v, toUnplace) : v;
  if ([...ownIds].some((id) => base.unplaced?.[id])) {
    const unplaced = { ...base.unplaced };
    for (const id of ownIds) delete unplaced[id];
    base = { ...base, unplaced: Object.keys(unplaced).length ? unplaced : undefined };
  }
  const furniture = { ...base.furniture };
  // заменяемые: обычные модули и изменённые вручную с решением «заменить» (купленные не заменяются — см. keptInRebuild)
  const replaced = oldIds.filter((id) => !keptIds.has(id) && !ownIds.has(id) && furniture[id]);
  for (const id of replaced) delete furniture[id];
  // новые модули на месте прежних того же типа получают их id (ссылки и выделение не рвутся)
  const idMap = matchIds(v, replaced, plan.items.filter((f) => !ownIds.has(f.id)));
  // встроенная техника следует за своим шкафом: ссылка host — на id шкафа после замены (иначе духовка теряет нишу нового пенала)
  const rehost = (f: FurnitureItem): FurnitureItem => (f.host && idMap.has(f.host.cabinetId) ? { ...f, host: { ...f.host, cabinetId: idMap.get(f.host.cabinetId)! } } : f);
  const items = plan.items.map((f) => rehost(ownIds.has(f.id) ? f : withKitchenSig(idMap.has(f.id) ? { ...f, id: idMap.get(f.id)! } : f)));
  const newId = (id: Id) => idMap.get(id) ?? id;
  const cornerIds = new Set(plan.cornerItems.map((f) => newId(f.id)));
  for (const f of items) furniture[f.id] = f;
  base = { ...base, furniture };
  const { replace: _r, keep: _k, cornerFlip: _f, removeOld: _o, ...rest } = spec;
  void _o;
  void _r;
  void _k;
  void _f;
  // ориентация глухого угла хранится, только если её закрепил пользователь; иначе при пересборке выбирается заново
  const lockedFlip = Object.fromEntries(Object.entries(spec.cornerFlip ?? {}).filter(([i]) => spec.cornerLock?.[Number(i)]));
  const kept: KitchenBuildSpec = { ...rest, ...(Object.keys(lockedFlip).length ? { cornerFlip: lockedFlip } : {}) };
  const layout: KitchenLayout = {
    id: old?.id ?? uid(),
    name: old?.name ?? `Кухня ${SHAPE_NAMES[spec.shape].replace(/^Прям/, 'прям')}`,
    spec: kept,
    furniture: [...(old?.furniture ?? []).filter((id) => keptIds.has(id) && furniture[id]), ...items.filter((f) => !cornerIds.has(f.id)).map((f) => f.id)],
    corners: [...(old?.corners ?? []).filter((id) => keptIds.has(id) && furniture[id]), ...items.filter((f) => cornerIds.has(f.id)).map((f) => f.id)],
    countertops: old?.countertops ?? [],
    // снимок направляющих: ссылка на стену/«Границу» и её концы (сама линия не меняется)
    guides: spec.walls.flatMap((w) => {
      const wall = v.walls[w.wallId];
      const a = wall && v.nodes[wall.startNodeId];
      const b = wall && v.nodes[wall.endNodeId];
      return wall && a && b ? [{ wallId: w.wallId, kind: isGuideBoundary(wall) ? ('boundary' as const) : ('wall' as const), a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } }] : [];
    }),
  };
  // столешницы пересобираемой кухни: построенные по модулям без ручных правок — заново (с вырезами), правленые вручную остаются —
  // модули под ними новые (контур не меняется; «Пересчитать по модулям» — с предпросмотром)
  let countertops = { ...(base.countertops ?? {}) };
  const under = [...layout.corners, ...layout.furniture].map((id) => furniture[id]).filter((f) => f && underCounter(f)).map((f) => f.id);
  const keptCt: Id[] = [];
  const looks: Countertop[] = [];
  for (const cid of old?.countertops ?? []) {
    const ct = countertops[cid];
    if (!ct) continue;
    if (ctRebuildable(ct)) {
      looks.push(ct);
      delete countertops[cid];
      continue;
    }
    keptCt.push(cid);
    if (ct.source) countertops[cid] = { ...ct, source: { ...ct.source, items: under } };
  }
  layout.countertops = keptCt;
  let out: Variant = { ...base, countertops, kitchens: { ...(base.kitchens ?? {}), [layout.id]: layout } };
  if (!keptCt.length && under.length && spec.lower !== false) out = withKitchenCountertop(out, layout, under, looks);
  // подгонка обрамления и посадка холодильника — как при записи; снимок сборки — уже после неё и после мойки по вырезу,
  // варочная сажается на столешницу; иначе такие модули при следующей пересборке выглядят «изменёнными вручную» и остаются
  out = seatCounterItems(syncHosted(fitFridgeHousings(captureFridges(out))));
  const fresh = items.filter((f) => !ownIds.has(f.id) && out.furniture[f.id]);
  if (fresh.length) out = { ...out, furniture: { ...out.furniture, ...Object.fromEntries(fresh.map((f) => [f.id, withKitchenSig(out.furniture[f.id])])) } };
  return { variant: out, layout: out.kitchens![layout.id] };
}

/**
 * Столешница кухни по её нижним модулям: со свесом по профилю, с вырезами мойки и варочной; шкаф под мойку — мойка по вырезу.
 * Старые id прежней столешницы не нужны: пересобранная без правок строится заново.
 */
function withKitchenCountertop(v: Variant, layout: KitchenLayout, under: Id[], looks: Countertop[] = []): Variant {
  const items = under.map((id) => v.furniture[id]).filter((f): f is FurnitureItem => !!f);
  const overhang = ctOverhangNow();
  const b = counterContours(items, overhang, ctRoom(v));
  if (b.error || !b.pieces.length) return v;
  // прежние (без правок) — тот же id, материал, цвет и толщина: выделение и вид не теряются
  const look = looks[0];
  const cts = countertopsFromPieces(b.pieces, overhang, uid, layout.id, look?.thickness ?? activeProfile().values.countertopThickness).map((c, i) => {
    const prev = looks[i];
    return prev ? { ...c, id: prev.id, ...(prev.material ? { material: prev.material } : {}), ...(prev.color ? { color: prev.color } : {}) } : look ? { ...c, ...(look.material ? { material: look.material } : {}), ...(look.color ? { color: look.color } : {}) } : c;
  });
  const furniture = { ...v.furniture };
  const countertops = { ...(v.countertops ?? {}) };
  for (const c0 of cts) {
    const { ct, links } = autoCutouts(c0, items.filter((f) => c0.source?.items.includes(f.id)), uid);
    countertops[ct.id] = ct;
    for (const l of links) {
      const f = furniture[l.itemId];
      const c = f && cabinetOf(f);
      if (!c || !canHostSink(c, f.tier)) continue;
      const cut = ct.cutouts.find((x) => x.id === l.cutoutId)!;
      furniture[f.id] = { ...f, cabinet: { ...c, sink: { ...(c.sink ?? defaultSink(f.width)), width: cut.width, depth: cut.depth, link: { countertopId: ct.id, cutoutId: cut.id } }, topKind: 'rails' } };
    }
  }
  const k = v.kitchens![layout.id];
  return { ...v, furniture, countertops, kitchens: { ...v.kitchens, [layout.id]: { ...k, countertops: [...k.countertops, ...cts.map((c) => c.id)] } } };
}

/**
 * Сопоставление прежних модулей с новыми: тот же тип, почти тот же поворот, центр ближе 100 мм (ближайший).
 * Возвращает id нового из плана → id прежнего.
 */
export function matchIds(v: Variant, oldIds: Id[], items: FurnitureItem[]): Map<Id, Id> {
  const map = new Map<Id, Id>();
  const free = new Set(oldIds);
  const pairs: { n: Id; o: Id; d: number }[] = [];
  for (const f of items)
    for (const id of oldIds) {
      const o = v.furniture[id];
      if (!o || o.type !== f.type) continue;
      const turn = Math.abs(((((o.rotation - f.rotation) % 360) + 540) % 360) - 180);
      const d = Math.hypot(o.x - f.x, o.y - f.y);
      if (turn < 1 && d < 100) pairs.push({ n: f.id, o: id, d });
    }
  pairs.sort((a, b) => a.d - b.d);
  for (const p of pairs)
    if (!map.has(p.n) && free.has(p.o)) {
      map.set(p.n, p.o);
      free.delete(p.o);
    }
  return map;
}

export function createKitchen(): void {
  const s = useEditor.getState();
  const b = s.kitchenBuild;
  if (!b) return;
  const layer = s.project.layers.furniture;
  if (layer.locked || !layer.visible) {
    flash('Слой «Мебель» скрыт или заблокирован');
    return;
  }
  // тот же план, что в предпросмотре (с размерами по активному профилю)
  const plan = planKitchen(variant(), b, activeProfile());
  const r = buildKitchenInto(variant(), b, plan);
  if ('error' in r) {
    flash(r.error);
    return;
  }
  const before = Object.keys(variant().unplaced ?? {}).length;
  const eng = rebuiltFixtures(r.variant, [...r.layout.corners, ...r.layout.furniture]);
  commitVariant(`${b.replace ? 'Обновить компоновку' : 'Собрать кухню'}: ${SHAPE_NAMES[b.shape].toLowerCase()}`, eng.variant);
  useEditor.setState({ kitchenBuild: null, kitchenPlace: 'single', kitchenWizard: null });
  switchTool('select');
  setSelection({ kind: 'furniture', ids: [...r.layout.corners, ...r.layout.furniture] });
  const total = r.layout.corners.length + r.layout.furniture.length;
  if (!b.replace) flash(`Кухня собрана: ${total} предметов. ${eng.text || 'Каждый шкаф правится отдельно'}; Ctrl+Z — убрать всё`);
  else {
    const away = Object.keys(r.variant.unplaced ?? {}).length - before;
    flash(
      `Компоновка обновлена: ${total} предметов${plan.kept.length ? `, ваших оставлено на месте — ${plan.kept.length}` : ''}${away > 0 ? `, убрано в «Мою кухонную мебель» — ${away}` : ''}. Ctrl+Z — вернуть как было`,
    );
  }
}

/** Пересборка: решение по защищённому предмету (оставить / убрать с плана / заменить); места рядов — заново. */
export function setKeepChoice(id: Id, choice: KeepChoice): void {
  const b = useEditor.getState().kitchenBuild;
  if (b) patch({ keep: { ...(b.keep ?? {}), [id]: choice }, slots: {} });
}

/** Предмет выходит из группы кухни (сам не меняется). */
export function excludeFromKitchen(id: Id): void {
  const v = variant();
  const next = withoutKitchenItem(v, id);
  if (next !== v) commitVariant('Исключить из кухни', next);
}

/** «Собрать кухню» из каталога: если кухня уже есть — спросить, изменить её (без дубликата) или собрать новую. */
export function openKitchenBuild(): void {
  const list = kitchensOf(variant()).filter((k) => k.furniture.length + k.corners.length > 0);
  if (!list.length) {
    openKitchenWizard(null);
    return;
  }
  askChoice(
    'Кухня уже есть',
    list.length === 1 ? `В этом варианте уже собрана «${list[0].name}». Изменить её компоновку или собрать ещё одну?` : 'В этом варианте уже есть кухни. Какую изменить — или собрать ещё одну?',
    [
      { label: 'Собрать новую', run: () => openKitchenWizard(null) },
      ...list.slice(0, 3).map((k, i) => ({ label: `Изменить «${k.name}»`, primary: i === 0, run: () => openKitchenWizard(k.id) })),
    ],
  );
}

/** Пересобрать группу по её стенам и параметрам (предпросмотр; мебель группы заменится при «Создать»). */
export function updateKitchenLayout(layoutId: Id): void {
  const k = variant().kitchens?.[layoutId];
  if (!k) return;
  startKitchenBuild({ ...k.spec, replace: layoutId });
}

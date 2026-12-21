// Действия со столешницами из панели свойств.
import { ctEdge, ctRemoveVertex, ctSetEdgeLength, cutoutPolygon } from '../geometry/kitchen/countertop';
import { footprint } from '../geometry/furniture/furniture';
import { anchorCutouts, autoCutouts, counterContours, ctRoom, overlap, countertopsFromPieces, rebuildCountertop, seamLine, underCounter, type CounterPiece } from '../geometry/kitchen/countertopBuild';
import { signedArea } from '../geometry/polygon';
import { kitchenOfItem, kitchensOf } from '../model/kitchenLayout';
import { getDerived } from '../geometry/derived';
import { pointInPolygon } from '../geometry/polygon';
import { add, dot, midpoint, scale, sub } from '../geometry/vec';
import { addCountertop, deleteCountertops, updateCountertop } from '../model/countertops';
import { getActiveVariant, uid } from '../model/factory';
import type { Countertop, CountertopCutout, CountertopSeam, FurnitureItem, Id, Variant } from '../model/types';
import { commitVariant, ctOverhangNow, flash, setSelection, useEditor, activeProfile } from '../store/editor';
import { cabinetOf } from '../model/cabinet';
import { canHostSink, defaultSink } from '../model/sink';
import { isSolidWall } from '../model/wallKind';

const v = () => getActiveVariant(useEditor.getState().project);
const lock90 = () => useEditor.getState().project.settings.lock90;
const locked = () => {
  const l = useEditor.getState().project.layers.furniture;
  if (l.locked || !l.visible) {
    flash('Слой «Мебель» скрыт или заблокирован');
    return true;
  }
  return false;
};

function patch(id: Id, p: Partial<Countertop>, label: string): void {
  if (locked()) return;
  let next = updateCountertop(v(), id, p);
  // вырезы столешницы по модулям следуют за модулем под ними — привязка по новому положению
  const c = next.countertops[id];
  if (p.cutouts && c?.source) next = updateCountertop(next, id, anchorCutouts(next, c));
  commitVariant(label, next);
}

export function updateCountertopAction(id: Id, p: Partial<Countertop>, label = 'Свойства столешницы'): void {
  patch(id, p, label);
}

export function setCtEdgeLength(id: Id, k: number, length: number, from: 'auto' | 'start' | 'end'): void {
  const c = v().countertops[id];
  if (!c || locked()) return;
  const r = ctSetEdgeLength(c, k, length, lock90(), from);
  if ('error' in r) flash(r.error);
  else patch(id, { points: r.points }, 'Длина стороны столешницы');
}

export function toggleCtEdgeLock(id: Id, k: number, what: 'pos' | 'len'): void {
  const c = v().countertops[id];
  if (!c) return;
  const edgeLocks = c.points.map((_, i) => ({ ...(c.edgeLocks[i] ?? {}) }));
  edgeLocks[k] = { ...edgeLocks[k], [what]: !edgeLocks[k][what] };
  patch(id, { edgeLocks }, what === 'pos' ? 'Закрепить сторону' : 'Закрепить длину');
}

/** Закрепить угол (держит текущий угол) / открепить. */
export function toggleCtCornerLock(id: Id, i: number, lockedNow: boolean): void {
  const c = v().countertops[id];
  if (!c) return;
  const cornerLocks = c.points.map((_, j) => c.cornerLocks[j] ?? null);
  cornerLocks[i] = lockedNow ? 'off' : 'on';
  patch(id, { cornerLocks }, lockedNow ? 'Открепить угол' : 'Закрепить угол');
}

export function removeCtVertex(id: Id, i: number): void {
  const c = v().countertops[id];
  if (!c) return;
  const next = ctRemoveVertex(c, i);
  if (!next) {
    flash('У столешницы должно остаться минимум 3 угла');
    return;
  }
  patch(id, next, 'Удалить точку столешницы');
  setSelection({ kind: 'countertop', id });
}

export function deleteCountertop(id: Id): void {
  if (locked()) return;
  commitVariant('Удалить столешницу', deleteCountertops(v(), [id]));
  setSelection({ kind: 'none' });
}

const CUTOUT_DEFAULTS: Record<CountertopCutout['kind'], { width: number; depth: number; name: string }> = {
  sink: { width: 780, depth: 480, name: 'Мойка' },
  hob: { width: 560, depth: 490, name: 'Варочная' },
  other: { width: 400, depth: 400, name: 'Вырез' },
};
export const CUTOUT_NAMES = { sink: 'Мойка', hob: 'Варочная панель', other: 'Другой вырез' } as const;

/** Вырез: на самой длинной свободной (не у стены) стороне, посередине, в 50 мм от края. */
export function addCutout(id: Id, kind: CountertopCutout['kind']): void {
  const variant = v();
  const c = variant.countertops[id];
  if (!c || locked()) return;
  const walls = [...getDerived(variant).geom.walls.values()].filter((w) => isSolidWall(w.wall)).map((w) => w.polygon);
  const free = (k: number) => {
    const e = ctEdge(c, k);
    const probe = add(midpoint(e.a, e.b), scale(e.out, 30));
    return !walls.some((w) => pointInPolygon(probe, w));
  };
  const order = c.points.map((_, k) => k).sort((a, b) => ctEdge(c, b).length - ctEdge(c, a).length);
  const k = order.find(free) ?? order[0];
  const d = CUTOUT_DEFAULTS[kind];
  const cut: CountertopCutout = { id: uid(), kind, shape: 'rect', edge: k, along: ctEdge(c, k).length / 2, inset: 50, width: d.width, depth: d.depth };
  patch(id, { cutouts: [...c.cutouts, cut] }, `Вырез: ${d.name}`);
  setSelection({ kind: 'countertop', id, part: { kind: 'cutout', id: cut.id } });
}

export function updateCutout(id: Id, cutId: Id, p: Partial<CountertopCutout>, label = 'Вырез в столешнице'): void {
  const c = v().countertops[id];
  if (!c) return;
  // правленый вырез — уже не «от сборки»: пересборка кухни такую столешницу не тронет
  const source = c.source?.autoCuts?.includes(cutId) ? { ...c.source, autoCuts: c.source.autoCuts.filter((x) => x !== cutId) } : c.source;
  patch(id, { cutouts: c.cutouts.map((x) => (x.id === cutId ? { ...x, ...p, id: x.id } : x)), ...(source ? { source } : {}) }, label);
}

export function deleteCutout(id: Id, cutId: Id): void {
  const c = v().countertops[id];
  if (!c) return;
  patch(id, { cutouts: c.cutouts.filter((x) => x.id !== cutId) }, 'Удалить вырез');
  setSelection({ kind: 'countertop', id });
}

export { underCounter };

/** Создать столешницы по модулям (одна команда); модули одной кухни — столешницы в её группе. */
/** Куски, где столешница уже есть (накрыто больше половины), — не дублировать: повторное «по модулям» клало вторую поверх (13.12.2026). */
function withoutExisting(variant: Variant, pieces: CounterPiece[]): { fresh: CounterPiece[]; existing?: Countertop } {
  const all = Object.values(variant.countertops ?? {});
  let existing: Countertop | undefined;
  const fresh = pieces.filter((pc) => {
    const a = Math.abs(signedArea(pc.points));
    const hit = all.find((c) => overlap(pc.points, c.points) > 0.5 * a);
    if (hit) existing ??= hit;
    return !hit;
  });
  return { fresh, existing };
}

function createFromItems(variant: Variant, items: FurnitureItem[], overhang: number, kitchen?: Id): void {
  const b0 = counterContours(items, overhang, ctRoom(variant));
  const dd = withoutExisting(variant, b0.pieces);
  if (!b0.error && b0.pieces.length && !dd.fresh.length && dd.existing) {
    setSelection({ kind: 'countertop', id: dd.existing.id });
    flash('Столешница здесь уже есть — «Пересчитать по модулям» в её панели');
    return;
  }
  const b = { ...b0, pieces: dd.fresh };
  if (b.error || !b.pieces.length) {
    flash(b.error ?? 'Не удалось построить контур');
    return;
  }
  const cts = countertopsFromPieces(b.pieces, overhang, uid, kitchen, activeProfile().values.countertopThickness);
  let next = variant;
  for (const c of cts) next = addCountertop(next, c);
  if (kitchen && next.kitchens?.[kitchen]) {
    const k = next.kitchens[kitchen];
    next = { ...next, kitchens: { ...next.kitchens, [kitchen]: { ...k, countertops: [...k.countertops, ...cts.map((c) => c.id)] } } };
  }
  commitVariant(cts.length > 1 ? `Столешницы по модулям (${cts.length})` : 'Столешница по модулям', next);
  setSelection({ kind: 'countertop', id: cts[0].id });
  const head = cts.length > 1 ? `Столешниц: ${cts.length}. ` : 'Столешница готова. ';
  flash(head + (b.notes.length ? b.notes.join('. ') : 'Модули поменяются — «Пересчитать по модулям» в её панели (с предпросмотром)'));
}

/**
 * Столешница по нижним модулям (выбранным или всем): объединение реальных контуров со свесом спереди,
 * зазоры до 20 мм перекрываются, разрывы и разные уровни — отдельные столешницы.
 */
export function countertopFromModules(overhang: number): void {
  if (locked()) return;
  const variant = v();
  const sel = useEditor.getState().selection;
  const pool = Object.values(variant.furniture).filter(underCounter);
  // без выбора — шкафы и техника рядом с ними; отдельно стоящая техника (стиралка в ванной) без шкафов рядом — нет (13.12.2026)
  const cabs = pool.filter((f) => cabinetOf(f));
  const nearCab = (f: FurnitureItem) => cabs.some((c) => overlap(footprint({ ...f, width: f.width + 60, depth: f.depth + 60 }), footprint(c)) > 1);
  const items = sel.kind === 'furniture' ? pool.filter((f) => sel.ids.includes(f.id)) : pool.filter((f) => cabinetOf(f) || nearCab(f));
  if (!items.length) {
    flash('Нет нижних модулей: поставьте шкафы (Кухня) или выберите их');
    return;
  }
  const groups = new Set(items.map((f) => kitchenOfItem(variant, f.id)?.id ?? ''));
  const kitchen = groups.size === 1 ? [...groups][0] || undefined : undefined;
  createFromItems(variant, items, overhang, kitchen);
}

/** Столешница по кухне (её модули). Если у кухни уже есть столешница — выбрать её (пересчёт — в панели). */
export function countertopFromKitchen(kitchenId: Id, overhang = 20): void {
  if (locked()) return;
  const variant = v();
  const k = kitchensOf(variant).find((x) => x.id === kitchenId);
  if (!k) return;
  if (k.countertops.length) {
    setSelection({ kind: 'countertop', id: k.countertops[0] });
    flash('У кухни уже есть столешница — «Пересчитать по модулям» в её панели');
    return;
  }
  const items = [...k.corners, ...k.furniture].map((id) => variant.furniture[id]).filter((f): f is FurnitureItem => !!f);
  createFromItems(variant, items, overhang, kitchenId);
}

/** Предпросмотр пересчёта по модулям (в панели и на плане); применяется только по кнопке. */
export function previewCtRebuild(id: Id | null): void {
  if (id) {
    const c = v().countertops[id];
    if (!c) return;
    const r = rebuildCountertop(v(), c, () => 'p');
    if (r.error) {
      flash(r.error);
      return;
    }
    if (r.same) {
      flash('Столешница совпадает с модулями — пересчитывать нечего');
      return;
    }
  }
  useEditor.setState({ ctRebuild: id });
}

/** Применить пересчёт (одна команда): та же столешница + новые, если ряд разорвался. */
export function applyCtRebuild(): void {
  const id = useEditor.getState().ctRebuild;
  useEditor.setState({ ctRebuild: null });
  if (!id || locked()) return;
  let variant = v();
  const c = variant.countertops[id];
  if (!c) return;
  const r = rebuildCountertop(variant, c, uid);
  if (r.error) {
    flash(r.error);
    return;
  }
  for (const n of r.next) variant = n.id === id ? updateCountertop(variant, id, n) : addCountertop(variant, anchorCutouts(variant, n));
  variant = updateCountertop(variant, id, anchorCutouts(variant, variant.countertops[id]));
  const kid = c.source?.kitchen;
  if (kid && variant.kitchens?.[kid] && r.next.length > 1) {
    const k = variant.kitchens[kid];
    variant = { ...variant, kitchens: { ...variant.kitchens, [kid]: { ...k, countertops: [...new Set([...k.countertops, ...r.next.map((n) => n.id)])] } } };
  }
  commitVariant('Пересчитать столешницу по модулям', variant);
  setSelection({ kind: 'countertop', id });
  flash(r.losses.length ? `Пересчитано. Не перенесено: ${r.losses.length}` : 'Пересчитано по модулям');
}

/** Отвязать от модулей: столешница становится ручной (контур не меняется). */
export function detachCountertop(id: Id): void {
  const c = v().countertops[id];
  if (!c?.source) return;
  patch(id, { source: undefined }, 'Столешница — ручная');
}

/** Стык плит / шов: у внутреннего угла (vertex) или поперёк стороны. */
export function addSeam(id: Id, at: CountertopSeam['at'], kind: CountertopSeam['kind'] = 'joint'): void {
  const c = v().countertops[id];
  if (!c) return;
  const seam: CountertopSeam = { id: uid(), kind, at };
  if (!seamLine(c, seam)) {
    flash('Здесь шов не проходит через столешницу');
    return;
  }
  patch(id, { seams: [...(c.seams ?? []), seam] }, kind === 'joint' ? 'Стык плит' : 'Шов');
}

export function updateSeam(id: Id, seamId: Id, p: Partial<CountertopSeam>): void {
  const c = v().countertops[id];
  if (!c) return;
  const seams = (c.seams ?? []).map((s) => (s.id === seamId ? { ...s, ...p, id: s.id } : s));
  const s = seams.find((x) => x.id === seamId);
  if (s && !seamLine(c, s)) {
    flash('Здесь шов не проходит через столешницу');
    return;
  }
  patch(id, { seams }, 'Шов столешницы');
}

export function deleteSeam(id: Id, seamId: Id): void {
  const c = v().countertops[id];
  if (!c) return;
  const seams = (c.seams ?? []).filter((s) => s.id !== seamId);
  patch(id, { seams: seams.length ? seams : undefined }, 'Убрать шов');
}

/**
 * «Исправить» в ⚠ «Нижние модули без столешницы»: столешница по этим модулям (свес по профилю) сразу с вырезами
 * под мойку и варочную; мойка шкафа связывается с вырезом. Одна команда — одна отмена.
 */
export function countertopForItems(ids: Id[]): void {
  if (locked()) return;
  const variant = v();
  const items = ids.map((id) => variant.furniture[id]).filter((f): f is FurnitureItem => !!f && underCounter(f));
  if (!items.length) return;
  const overhang = ctOverhangNow();
  const b0 = counterContours(items, overhang, ctRoom(variant));
  const dd = withoutExisting(variant, b0.pieces);
  if (!b0.error && b0.pieces.length && !dd.fresh.length && dd.existing) {
    setSelection({ kind: 'countertop', id: dd.existing.id });
    flash('Столешница здесь уже есть — «Пересчитать по модулям» в её панели');
    return;
  }
  const b = { ...b0, pieces: dd.fresh };
  if (b.error || !b.pieces.length) {
    flash(b.error ?? 'Не удалось построить контур');
    return;
  }
  const groups = new Set(items.map((f) => kitchenOfItem(variant, f.id)?.id ?? ''));
  const kitchen = groups.size === 1 ? [...groups][0] || undefined : undefined;
  const cts = countertopsFromPieces(b.pieces, overhang, uid, kitchen, activeProfile().values.countertopThickness);
  const furniture = { ...variant.furniture };
  const countertops = { ...(variant.countertops ?? {}) };
  let cuts = 0;
  for (const c0 of cts) {
    const { ct, links } = autoCutouts(c0, items.filter((f) => c0.source?.items.includes(f.id)), uid);
    countertops[ct.id] = ct;
    cuts += ct.cutouts.length;
    for (const l of links) {
      const f = furniture[l.itemId];
      const c = f && cabinetOf(f);
      if (!c || !canHostSink(c, f.tier)) continue;
      const cut = ct.cutouts.find((x) => x.id === l.cutoutId)!;
      furniture[f.id] = { ...f, cabinet: { ...c, sink: { ...(c.sink ?? defaultSink(f.width)), width: cut.width, depth: cut.depth, link: { countertopId: ct.id, cutoutId: cut.id } }, topKind: 'rails' } };
    }
  }
  let next: Variant = { ...variant, furniture, countertops };
  if (kitchen && next.kitchens?.[kitchen]) {
    const k = next.kitchens[kitchen];
    next = { ...next, kitchens: { ...next.kitchens, [kitchen]: { ...k, countertops: [...k.countertops, ...cts.map((c) => c.id)] } } };
  }
  commitVariant(cts.length > 1 ? `Столешницы по модулям (${cts.length})` : 'Столешница по модулям', next);
  setSelection({ kind: 'countertop', id: cts[0].id });
  const head = cts.length > 1 ? `Столешниц: ${cts.length}` : 'Столешница готова';
  flash(`${head}${cuts ? `, вырезов: ${cuts}` : ''}. ${b.notes.length ? b.notes.join('. ') : 'Модули поменяются — «Пересчитать по модулям» в её панели'}`);
}

/**
 * Вырез — по центру шкафа под ним (13.12.2026): сдвиг только вдоль стороны, от которой он меряется; шкаф — нижний модуль, на котором центр выреза
 * (нет такого — с наибольшим перекрытием).
 */
export function centerCutoutOnCabinet(id: Id, cutId: Id): void {
  const c = v().countertops[id];
  const x = c?.cutouts.find((q) => q.id === cutId);
  if (!c || !x) return;
  const e = ctEdge(c, x.edge);
  const poly = cutoutPolygon(c, x);
  const mid = poly.reduce((s, q) => ({ x: s.x + q.x / poly.length, y: s.y + q.y / poly.length }), { x: 0, y: 0 });
  const under = Object.values(v().furniture).filter(underCounter);
  const cab =
    under.find((f) => pointInPolygon(mid, footprint(f))) ??
    under.map((f) => ({ f, a: overlap(poly, footprint(f)) })).filter((q) => q.a > 1).sort((a, b) => b.a - a.a)[0]?.f;
  if (!cab) {
    flash('Под вырезом нет шкафа');
    return;
  }
  const d = dot(sub({ x: cab.x, y: cab.y }, mid), e.d);
  if (Math.abs(d) < 0.5) {
    flash('Вырез уже по центру шкафа');
    return;
  }
  updateCutout(id, cutId, { along: Math.round(x.along + d) }, 'Вырез по центру шкафа');
  flash(`Вырез сдвинут на ${Math.round(Math.abs(d))} мм — по центру «${cab.name}»`);
}

// Коммуникации к сантехнике и технике (22–23.12.2026): поставить вместе с предметом, вернуть на место, спросить при удалении.
import { fixtureNeeds, missingNeeds, movedFromCooker, pointsOfItem, resetFixturePoints, withFixturePoints, withoutOrphans, withoutStale } from '../geometry/eng/fixturePoints';
import { deletePoints, pointSystem } from '../model/eng';
import { systemLayer } from '../model/engCatalog';
import { getActiveVariant } from '../model/factory';
import { deleteFurniture } from '../model/items';
import type { EngPoint, EngSystem, Id, Variant } from '../model/types';
import { askChoice, commitVariant, flash, useEditor } from '../store/editor';
import { loadPrefs } from '../store/uiPrefs';

const cur = () => getActiveVariant(useEditor.getState().project);
const SHORT: Partial<Record<EngSystem, string>> = {
  cold: 'холодная вода',
  hot: 'горячая вода',
  drain: 'слив',
  power: 'вывод кабеля',
  gas: 'газ',
  climate: 'вывод под кондиционер',
  heat: 'отопление',
  vent: 'воздуховод',
};
const shortName = (p: EngPoint): string => (p.type.startsWith('socket') ? 'розетка' : p.type === 'fan' ? 'вытяжной вентилятор' : (SHORT[pointSystem(p)] ?? 'вывод'));
/** «холодная вода, горячая вода, слив». */
export const pointsText = (pts: EngPoint[]): string => [...new Set(pts.map(shortName))].join(', ');

const lockedLayer = (pts: EngPoint[]): boolean => {
  const layers = useEditor.getState().project.layers;
  return pts.some((p) => layers[systemLayer(pointSystem(p))].locked);
};

/** Предложение (23.12.2026): каким предметам подвести и что из этого пользователь снял. Сами точки считаются по текущему плану (offerOf). */
export interface FixtureOfferState {
  variantId: Id;
  ids: Id[];
  /** Снятые галочки — offerKey. */
  skip: string[];
}
export const offerKey = (p: EngPoint): string => `${p.serves!.itemId}/${p.serves!.key}`;

function plan(v: Variant, ids: Id[], skip: string[] = []) {
  const off = (id: Id, key: string) => skip.includes(`${id}/${key}`);
  const need = ids.filter((id) => missingNeeds(v, id).some((n) => !off(id, n.key)));
  return withFixturePoints(need.reduce(withoutStale, v), need, off);
}

let last: { v: Variant; ids: Id[]; r: ReturnType<typeof plan> } | null = null;
/** Что предлагается сейчас (вместе со снятым галочкой); нечего — null. */
export function offerOf(v: Variant, offer: FixtureOfferState | null): ReturnType<typeof plan> | null {
  if (!offer || offer.variantId !== v.id) return null;
  if (last?.v !== v || last.ids !== offer.ids) last = { v, ids: offer.ids, r: plan(v, offer.ids) };
  return last.r.added.length + last.r.reused.length ? last.r : null;
}

/** Новым предметам — предложить коммуникации (если это не выключено в свойствах); подошли готовые выводы — просто связать. text — сообщение внизу. */
export function autoFixtures(v: Variant, itemIds: Id[]): { variant: Variant; text: string } {
  if (loadPrefs().autoFixtures === false) return { variant: v, text: '' };
  const r = withFixturePoints(v, itemIds);
  const all = [...r.added, ...r.reused];
  if (!all.length) return { variant: v, text: '' };
  if (lockedLayer(all)) return { variant: v, text: 'Розетки и выводы не предложены: слой инженерии заблокирован' };
  if (!r.added.length) return { variant: r.variant, text: `Использованы готовые выводы: ${pointsText(all)}` };
  // ставят подряд — предложение общее на всё, что ещё ждёт ответа
  const was = useEditor.getState().fixtureOffer;
  const old = was?.variantId === v.id ? was : null;
  useEditor.setState({ fixtureOffer: { variantId: v.id, ids: [...new Set([...(old?.ids ?? []).filter((id) => v.furniture[id]), ...itemIds])], skip: old?.skip ?? [] } });
  return { variant: v, text: '' };
}

/** Из ⚠: розетку или газ из-за плиты — в соседний шкаф или на стену сбоку. */
export function moveFromCooker(itemId: Id, pointId: Id): void {
  const p = cur().points[pointId];
  if (p && lockedLayer([p])) return flash('Слой заблокирован');
  const next = movedFromCooker(cur(), itemId, pointId);
  if (!next) return flash('Сбоку от плиты нет места на стене — передвиньте сами');
  commitVariant('Розетка — вбок от плиты', next);
}

/** «Подвести» — предложить то, чего не хватает уже поставленным предметам. */
export function offerFixtures(ids: Id[]): void {
  const v = cur();
  const r = plan(v, ids);
  const all = [...r.added, ...r.reused];
  if (!all.length) return flash('Всё уже подведено');
  if (lockedLayer(all)) return flash('Слой инженерии заблокирован');
  useEditor.setState({ fixtureOffer: { variantId: v.id, ids, skip: [] } });
}

export function toggleOffer(key: string): void {
  const o = useEditor.getState().fixtureOffer;
  if (o) useEditor.setState({ fixtureOffer: { ...o, skip: o.skip.includes(key) ? o.skip.filter((k) => k !== key) : [...o.skip, key] } });
}

export const declineOffer = (): void => useEditor.setState({ fixtureOffer: null });

/** «Поставить» — отмеченное, одной отменой. */
export function acceptOffer(): void {
  const o = useEditor.getState().fixtureOffer;
  if (!o || o.variantId !== cur().id) return;
  const r = plan(cur(), o.ids, o.skip);
  const all = [...r.added, ...r.reused];
  if (!all.length) return declineOffer();
  if (lockedLayer(all)) return flash('Слой инженерии заблокирован');
  commitVariant('Коммуникации', r.variant);
  declineOffer();
  const layers = useEditor.getState().project.layers;
  const hidden = all.some((p) => !layers[systemLayer(pointSystem(p))].visible) ? ' (слой сейчас скрыт)' : '';
  flash(`Подведено: ${pointsText(all)}${hidden}. Высоты типовые — сверьте с инструкцией. Ctrl+Z — отменить`);
}

/** Приборы плана, к которым подведено не всё. */
export const unservedItems = (v: Variant): Id[] => Object.keys(v.furniture).filter((id) => missingNeeds(v, id).length > 0);
/** «Подвести ко всем приборам» — предложение сразу по всем. */
export const offerAllFixtures = (): void => offerFixtures(unservedItems(cur()));

/** Кухня собрана или пересобрана: выводы убранных приборов уходят, новым — предлагаются. */
export function rebuiltFixtures(next: Variant, itemIds: Id[]): { variant: Variant; text: string } {
  if (loadPrefs().autoFixtures === false) return { variant: next, text: '' };
  return autoFixtures(withoutOrphans(cur(), next), itemIds);
}

export function resetFixtures(itemId: Id): void {
  if (lockedLayer(pointsOfItem(cur(), itemId))) return flash('Слой инженерии заблокирован');
  commitVariant('Коммуникации — на место', resetFixturePoints(cur(), itemId));
}

export function removeFixtures(itemId: Id): void {
  const pts = pointsOfItem(cur(), itemId);
  if (lockedLayer(pts)) return flash('Слой инженерии заблокирован');
  commitVariant(
    'Убрать коммуникации',
    deletePoints(
      cur(),
      pts.map((p) => p.id),
    ),
  );
}

/** Удалить мебель; к ней подведены коммуникации — спросить, оставить ли их. */
export function deleteWithFixtures(ids: Id[], done: () => void): void {
  const pts = ids.flatMap((id) => pointsOfItem(cur(), id));
  const run = (points: boolean) => {
    const v = deleteFurniture(cur(), ids);
    commitVariant(
      points ? 'Удаление мебели и коммуникаций' : 'Удаление мебели',
      points
        ? deletePoints(
            v,
            pts.map((p) => p.id),
          )
        : v,
    );
    done();
  };
  if (!pts.length || lockedLayer(pts)) return run(false);
  const names = ids.filter((id) => pointsOfItem(cur(), id).length).map((id) => `«${cur().furniture[id].name}»`);
  askChoice('Оставить коммуникации?', `${names.slice(0, 3).join(', ')}${names.length > 3 ? ' …' : ''}: подведены ${pointsText(pts)}.`, [
    { label: 'Отмена', run: () => {} },
    { label: 'Убрать всё', hint: 'и предмет, и его выводы', run: () => run(true) },
    { label: 'Оставить выводы', hint: 'новый прибор на этом месте возьмёт их', primary: true, run: () => run(false) },
  ]);
}

/** Есть ли что подводить к предмету. */
export const hasFixtures = (v: Variant, itemId: Id): boolean => !!v.furniture[itemId] && (fixtureNeeds(v.furniture[itemId], v).length > 0 || pointsOfItem(v, itemId).length > 0);

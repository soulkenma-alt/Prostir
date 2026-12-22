// Коммуникации к сантехнике (22.12.2026): поставить вместе с предметом, вернуть на место, спросить при удалении.
import { fixtureNeeds, pointsOfItem, resetFixturePoints, withFixturePoints } from '../geometry/eng/fixturePoints';
import { deletePoints, pointSystem } from '../model/eng';
import { systemLayer } from '../model/engCatalog';
import { getActiveVariant } from '../model/factory';
import { deleteFurniture } from '../model/items';
import type { EngPoint, EngSystem, Id, Variant } from '../model/types';
import { askChoice, commitVariant, flash, useEditor } from '../store/editor';
import { loadPrefs } from '../store/uiPrefs';

const cur = () => getActiveVariant(useEditor.getState().project);
const SHORT: Partial<Record<EngSystem, string>> = { cold: 'холодная вода', hot: 'горячая вода', drain: 'слив', power: 'розетка' };
/** «холодная вода, горячая вода, слив». */
export const pointsText = (pts: EngPoint[]): string => [...new Set(pts.map((p) => SHORT[pointSystem(p)] ?? 'вывод'))].join(', ');

const lockedLayer = (pts: EngPoint[]): boolean => {
  const layers = useEditor.getState().project.layers;
  return pts.some((p) => layers[systemLayer(pointSystem(p))].locked);
};

/** Новым предметам — сразу коммуникации (если это не выключено в свойствах). text — сообщение внизу. */
export function autoFixtures(v: Variant, itemIds: Id[]): { variant: Variant; text: string } {
  if (loadPrefs().autoFixtures === false) return { variant: v, text: '' };
  const r = withFixturePoints(v, itemIds);
  const all = [...r.added, ...r.reused];
  if (!all.length) return { variant: v, text: '' };
  if (lockedLayer(all)) return { variant: v, text: 'Коммуникации не поставлены: слой «Сантехника» или «Электрика» заблокирован' };
  const layers = useEditor.getState().project.layers;
  const hidden = all.some((p) => !layers[systemLayer(pointSystem(p))].visible) ? ' (слой сейчас скрыт)' : '';
  return { variant: r.variant, text: `${r.added.length ? 'Подведено' : 'Использованы готовые выводы'}: ${pointsText(all)}${hidden}. Высоты типовые — сверьте с инструкцией прибора` };
}

/** «Подвести» — чего не хватает, у уже поставленного предмета. */
export function addFixtures(itemId: Id): void {
  const r = withFixturePoints(cur(), [itemId]);
  const all = [...r.added, ...r.reused];
  if (!all.length) return flash('Всё уже подведено');
  if (lockedLayer(all)) return flash('Слой «Сантехника» или «Электрика» заблокирован');
  commitVariant('Коммуникации', r.variant);
  flash(`Подведено: ${pointsText(all)}`);
}

export function resetFixtures(itemId: Id): void {
  if (lockedLayer(pointsOfItem(cur(), itemId))) return flash('Слой «Сантехника» или «Электрика» заблокирован');
  commitVariant('Коммуникации — на место', resetFixturePoints(cur(), itemId));
}

export function removeFixtures(itemId: Id): void {
  const pts = pointsOfItem(cur(), itemId);
  if (lockedLayer(pts)) return flash('Слой «Сантехника» или «Электрика» заблокирован');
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
export const hasFixtures = (v: Variant, itemId: Id): boolean => !!v.furniture[itemId] && (fixtureNeeds(v.furniture[itemId]).length > 0 || pointsOfItem(v, itemId).length > 0);

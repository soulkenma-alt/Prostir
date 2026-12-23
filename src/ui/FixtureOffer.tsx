// Предложение коммуникаций (23.12.2026): новые розетки и выводы сначала показаны на плане бледными, ставятся только после «Поставить».
// Лишнее снимается галочкой в списке; «Не нужно» — ничего не ставится (вернуться можно в «Инженерии»).
import { useEffect, useState } from 'react';
import { acceptOffer, declineOffer, offerKey, offerOf, pointsText, toggleOffer } from '../commands/fixtureActions';
import { shownHeight } from '../model/pointSize';
import { pointName } from '../model/socketBlock';
import { getActiveVariant } from '../model/factory';
import type { EngPoint, Id } from '../model/types';
import { useEditor } from '../store/editor';
import { setViewMode } from './workspace';

export function FixtureOffer() {
  const project = useEditor((s) => s.project);
  const offer = useEditor((s) => s.fixtureOffer);
  const busy = useEditor((s) => !!s.kitchenWizard || !!s.kitchenBuild || s.workspace !== 'design');
  const view = useEditor((s) => s.viewMode);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!offer) setOpen(false);
  }, [offer]);
  const v = getActiveVariant(project);
  const r = busy ? null : offerOf(v, offer);
  if (!r || !offer) return null;
  const all = [...r.added, ...r.reused];
  const chosen = all.filter((p) => !offer.skip.includes(offerKey(p)));
  const ids: Id[] = [...new Set(all.map((p) => p.serves!.itemId))];
  const names = [...new Set(ids.map((id) => v.furniture[id].name))];
  const ready = new Set<EngPoint>(r.reused);
  return (
    <div className="fix-offer" role="region" aria-label="Предложение: розетки и выводы">
      <p className="fix-offer-text" aria-live="polite">
        <strong>Поставить розетки и выводы?</strong> {names.slice(0, 2).join(', ')}
        {names.length > 2 ? ` и ещё ${names.length - 2}` : ''}: {pointsText(chosen.length ? chosen : all)}.
      </p>
      {open && (
        <div className="fix-offer-list">
          {ids.map((id) => (
            <fieldset key={id}>
              <legend>{v.furniture[id].name}</legend>
              {all
                .filter((p) => p.serves!.itemId === id)
                .map((p) => (
                  <label key={offerKey(p)}>
                    <input type="checkbox" checked={!offer.skip.includes(offerKey(p))} onChange={() => toggleOffer(offerKey(p))} />
                    <span>
                      {pointName(p)}
                      {p.label ? `: ${p.label}` : ''}
                      <span className="muted">
                        {ready.has(p) ? ' · готовый вывод рядом' : p.height > 0 ? ` · высота\u00a0${Math.round(shownHeight(p, project.settings.heightFrom))}\u00a0мм` : ' · в полу'}
                      </span>
                    </span>
                  </label>
                ))}
            </fieldset>
          ))}
        </div>
      )}
      <div className="fix-offer-btns">
        <button className="primary" disabled={!chosen.length} onClick={acceptOffer}>
          Поставить ({chosen.length})
        </button>
        <button aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Скрыть список' : 'Выбрать…'}
        </button>
        {view !== '2d' && <button onClick={() => setViewMode('2d')}>Показать на плане</button>}
        <button onClick={declineOffer}>Не нужно</button>
      </div>
    </div>
  );
}

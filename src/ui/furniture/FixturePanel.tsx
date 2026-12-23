// Коммуникации выбранного прибора: что подведено, подвести / вернуть / убрать (22.12.2026).
import { useMemo, useState } from 'react';
import { hasFixtures, offerAllFixtures, offerFixtures, pointsText, removeFixtures, resetFixtures, unservedItems } from '../../commands/fixtureActions';
import { cordsOn, showCords, withCord } from '../../commands/cordActions';
import { fixturesMoved, missingNeeds, pointsOfItem } from '../../geometry/eng/fixturePoints';
import { getActiveVariant } from '../../model/factory';
import type { Id } from '../../model/types';
import { setSelection, useEditor } from '../../store/editor';
import { loadPrefs, savePrefs } from '../../store/uiPrefs';
import { Check } from '../fields';

export function FixturePanel({ id }: { id: Id }) {
  const v = getActiveVariant(useEditor((s) => s.project));
  const [auto, setAuto] = useState(() => loadPrefs().autoFixtures !== false);
  const waits = useEditor((s) => !!s.fixtureOffer && s.fixtureOffer.variantId === v.id && s.fixtureOffer.ids.includes(id));
  const cords = withCord(v, id);
  if (!hasFixtures(v, id)) return cords.length ? <CordCheck id={id} /> : null;
  const pts = pointsOfItem(v, id);
  const missing = missingNeeds(v, id).length > 0;
  return (
    <div className="field">
      <span className="field-label">Коммуникации</span>
      <p className="muted small">
        {pts.length
          ? `Подведено: ${pointsText(pts)}. Едут за предметом; высоты типовые — сверьте с инструкцией.`
          : missing
            ? waits
              ? 'Предложены — ждут ответа внизу экрана.'
              : 'Не подведены.'
            : 'Свой вывод не нужен: розетка рядом есть или прибор стоит не у стены.'}
      </p>
      <div className="btn-row">
        {missing && !waits && <button onClick={() => offerFixtures([id])}>{pts.length ? 'Подвести недостающее' : 'Подвести'}</button>}
        {pts.length > 0 && <button onClick={() => setSelection({ kind: 'points', ids: pts.map((p) => p.id) })}>Выбрать</button>}
        {(pts.some((p) => p.serves!.own) || fixturesMoved(v, id)) && <button onClick={() => resetFixtures(id)}>На типовые места</button>}
        {pts.length > 0 && <button onClick={() => removeFixtures(id)}>Убрать</button>}
      </div>
      {cords.length > 0 && <CordCheck id={id} />}
      <Check
        label="Предлагать для новых приборов"
        checked={auto}
        onChange={(on) => {
          savePrefs({ autoFixtures: on });
          setAuto(on);
        }}
      />
    </div>
  );
}

/** Шнур от прибора до розетки: только в 3D, по умолчанию не рисуется. */
function CordCheck({ id }: { id: Id }) {
  const v = getActiveVariant(useEditor((s) => s.project));
  return <Check label="Показывать шнур питания в 3D" checked={cordsOn(v, withCord(v, id))} onChange={(on) => showCords(id, on)} />;
}

/** «Инженерия»: подвести ко всем приборам плана, у которых выводов ещё нет (расставленные раньше). */
export function FixturesForAll() {
  const v = getActiveVariant(useEditor((s) => s.project));
  const n = useMemo(() => unservedItems(v).length, [v]);
  if (!n) return null;
  return (
    <div className="field">
      <button onClick={offerAllFixtures} title="Покажу на плане, что и где поставить; встанет только после «Поставить»">
        Подвести ко всем приборам ({n})
      </button>
      <p className="muted small">Вода, слив, электричество и газ — к технике и сантехнике без выводов. Сначала предложение, решаете вы.</p>
    </div>
  );
}

// Коммуникации выбранной сантехники и стиральной машины: что подведено, подвести / вернуть / убрать (22.12.2026).
import { useState } from 'react';
import { addFixtures, hasFixtures, pointsText, removeFixtures, resetFixtures } from '../../commands/fixtureActions';
import { fixtureNeeds, fixturesMoved, pointsOfItem } from '../../geometry/eng/fixturePoints';
import { getActiveVariant } from '../../model/factory';
import type { Id } from '../../model/types';
import { setSelection, useEditor } from '../../store/editor';
import { loadPrefs, savePrefs } from '../../store/uiPrefs';
import { Check } from '../fields';

export function FixturePanel({ id }: { id: Id }) {
  const v = getActiveVariant(useEditor((s) => s.project));
  const [auto, setAuto] = useState(() => loadPrefs().autoFixtures !== false);
  if (!hasFixtures(v, id)) return null;
  const pts = pointsOfItem(v, id);
  const missing = fixtureNeeds(v.furniture[id]).some((n) => !pts.some((p) => p.serves!.key === n.key));
  return (
    <div className="field">
      <span className="field-label">Коммуникации</span>
      <p className="muted small">{pts.length ? `Подведено: ${pointsText(pts)}. Едут за предметом; высоты типовые — сверьте с инструкцией.` : 'Не подведены.'}</p>
      <div className="btn-row">
        {missing && <button onClick={() => addFixtures(id)}>{pts.length ? 'Подвести недостающее' : 'Подвести'}</button>}
        {pts.length > 0 && <button onClick={() => setSelection({ kind: 'points', ids: pts.map((p) => p.id) })}>Выбрать</button>}
        {(pts.some((p) => p.serves!.own) || fixturesMoved(v, id)) && <button onClick={() => resetFixtures(id)}>На типовые места</button>}
        {pts.length > 0 && <button onClick={() => removeFixtures(id)}>Убрать</button>}
      </div>
      <Check
        label="Ставить сразу с новой сантехникой"
        checked={auto}
        onChange={(on) => {
          savePrefs({ autoFixtures: on });
          setAuto(on);
        }}
      />
    </div>
  );
}

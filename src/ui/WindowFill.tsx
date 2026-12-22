// «Заполнить окнами» (21.12.2026): раздел у выбранных стен — отдельные окна с простенками или сплошное остекление (балкон);
// входы — пункт «Несколько окон сразу» в «Двери, окна» и кнопка «Остеклить» у комнаты (выбирает её наружные стены).
import { useState } from 'react';
import { SEPARATE_FILL, SOLID_FILL, fillCount, fillWallsWithWindows, outerWalls, type FillMode, type FillPattern, type WindowFillSpec } from '../geometry/walls/windowFill';
import { getDerived } from '../geometry/derived';
import { getActiveVariant } from '../model/factory';
import type { Id } from '../model/types';
import { commitVariant, flash, setSelection, useEditor } from '../store/editor';
import { Check, LengthField, Section } from './fields';
import { SegmentedControl } from './kit';

const kept: Record<FillMode, WindowFillSpec> = { separate: SEPARATE_FILL, solid: SOLID_FILL };
let lastMode: FillMode | null = null;

const PATTERNS: { id: FillPattern; label: string }[] = [
  { id: 'alternate', label: 'Открывающиеся и глухие по очереди' },
  { id: 'open', label: 'Все открываются' },
  { id: 'fixed', label: 'Все глухие' },
];

/** Стены — балкона или лоджии: сразу сплошное остекление. */
function balconyWalls(ids: Id[]): boolean {
  const v = getActiveVariant(useEditor.getState().project);
  const rooms = getDerived(v).rooms.filter((r) => r.type === 'balcony');
  return ids.length > 0 && ids.every((id) => rooms.some((r) => r.sides.some((s) => s.wallId === id)));
}

/** Есть ли у комнаты стены на улицу (нет — кнопки «Добавить окна» нет). */
export const hasOuterWalls = (room: { sides: { wallId: Id }[] }): boolean => outerWalls(getActiveVariant(useEditor.getState().project), room).length > 0;

/** Выбрать наружные стены комнаты и открыть раздел (кнопка у комнаты). */
export function glazeRoom(room: { sides: { wallId: Id }[]; type: string }): void {
  const v = getActiveVariant(useEditor.getState().project);
  const ids = outerWalls(v, room);
  if (!ids.length) return flash('У комнаты нет наружных стен — выберите стены на плане');
  lastMode = room.type === 'balcony' ? 'solid' : 'separate';
  setSelection({ kind: 'walls', ids });
  useEditor.setState((s) => ({ fillOpen: s.fillOpen + 1 }));
  flash(`Выбраны стены, которые выходят на улицу: ${ids.length}. Окна настройте справа; лишнюю стену снимите щелчком с Shift`);
}

/** Пункт «Несколько окон сразу»: выбраны стены — открыть раздел; нет — подсказать. */
export function startWindowFill(): void {
  const s = useEditor.getState();
  useEditor.setState({ fillOpen: s.fillOpen + 1 });
  if (s.selection.kind !== 'walls') flash('Выберите стены, где нужны окна: щелчок по стене, Shift — ещё одна. Балкон — проще: его свойства → «Остеклить балкон»');
}

export function WindowFillSection({ ids }: { ids: Id[] }) {
  const project = useEditor((s) => s.project);
  const unit = project.settings.unit;
  const v = getActiveVariant(project);
  const [mode, setMode] = useState<FillMode>(() => lastMode ?? (balconyWalls(ids) ? 'solid' : 'separate'));
  const [spec, setSpec] = useState<WindowFillSpec>(kept[mode]);
  const set = (p: Partial<WindowFillSpec>) => {
    const next = { ...spec, ...p };
    kept[mode] = next;
    setSpec(next);
  };
  const switchMode = (m: FillMode) => {
    lastMode = m;
    setMode(m);
    setSpec(kept[m]);
  };
  const solid = mode === 'solid';
  const n = fillCount(v, ids, spec);
  const apply = () => {
    const r = fillWallsWithWindows(v, ids, spec, project.settings.defaultHeight);
    if (!r.count) return flash('Окна не помещаются: уменьшите ширину, простенок или отступ от углов');
    commitVariant(`Окна по стенам (${r.count})`, r.variant);
    useEditor.setState({ fillOpen: 0 });
    flash(solid ? `Остеклено стен: ${r.count}` : `Поставлено окон: ${r.count}`);
  };
  return (
    <Section id="fill" title="Заполнить окнами" summary={ids.length > 1 ? `${ids.length} стен` : 'ряд окон по стене'}>
      <SegmentedControl<FillMode>
        label="Как заполнить"
        value={mode}
        options={[
          { value: 'separate', label: 'Окна с простенками' },
          { value: 'solid', label: 'Сплошное остекление' },
        ]}
        onChange={switchMode}
      />
      <p className="muted small">
        {solid ? 'Балкон, лоджия: на каждой стене — окно от угла до угла, створки поровну; в углах окна сходятся на стойке.' : 'Комната: отдельные окна по середине стены, между ними простенки.'}
      </p>
      {solid ? (
        <div className="dim-fields">
          <LengthField label="Створка, около" value={spec.width} unit={unit} min={300} onCommit={(width) => set({ width })} />
          <LengthField label="От пола" value={spec.sill} unit={unit} min={0} onCommit={(sill) => set({ sill })} />
          {!spec.toCeiling && <LengthField label="Высота" value={spec.height} unit={unit} min={300} onCommit={(height) => set({ height })} />}
        </div>
      ) : (
        <>
          <div className="dim-fields">
            <LengthField label="Ширина окна" value={spec.width} unit={unit} min={300} onCommit={(width) => set({ width })} />
            <LengthField label="Простенок" value={spec.gap} unit={unit} min={0} onCommit={(gap) => set({ gap })} />
            <LengthField label="От угла" value={spec.edge} unit={unit} min={0} onCommit={(edge) => set({ edge })} />
          </div>
          <div className="dim-fields">
            <LengthField label="От пола" value={spec.sill} unit={unit} min={0} onCommit={(sill) => set({ sill })} />
            {!spec.toCeiling && <LengthField label="Высота" value={spec.height} unit={unit} min={300} onCommit={(height) => set({ height })} />}
          </div>
        </>
      )}
      <Check label="Верх — до потолка" checked={spec.toCeiling} onChange={(toCeiling) => set({ toCeiling })} />
      {!solid && <p className="muted small">Простенок 0 — окна вплотную, ширина подгоняется.</p>}
      <div className="field">
        <span className="field-label">{solid ? 'Какие створки' : 'Какие окна'}</span>
        <div className="choice-list" role="radiogroup" aria-label="Какие окна">
          {PATTERNS.map((p) => (
            <button key={p.id} role="radio" aria-checked={spec.pattern === p.id} className={spec.pattern === p.id ? 'active' : ''} onClick={() => set({ pattern: p.id })}>
              <span className="choice-mark">{spec.pattern === p.id ? '●' : '○'}</span>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <Check label="Убрать окна, что уже стоят на этих стенах" checked={spec.replace} onChange={(replace) => set({ replace })} />
      <button className="primary" disabled={!n.windows} onClick={apply}>
        {!n.windows ? 'Окна не помещаются' : solid ? `Остеклить: ${n.windows} окон, ${n.sashes} створок` : `Поставить окна: ${n.windows}`}
      </button>
      <p className="muted small">Стены выбираются щелчком, Shift — добавить или убрать стену. Двери и проёмы на стене обходятся. Потом у каждого окна можно поменять створки.</p>
    </Section>
  );
}

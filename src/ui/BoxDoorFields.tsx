// Дверца щита, шкафа счётчиков и люка: сколько створок, как открывается, где петли (23.12.2026).
import { updatePointsAction } from '../commands/engActions';
import { DOOR_KINDS, doorOf } from '../geometry/eng/boxDoor';
import type { EngPoint } from '../model/types';
import { SegmentedControl } from './kit';

export function BoxDoorFields({ p }: { p: EngPoint }) {
  const d = doorOf(p);
  const set = (patch: NonNullable<EngPoint['door']>) => updatePointsAction([p.id], { door: { ...p.door, ...patch } }, 'Дверца шкафа');
  return (
    <>
      <div className="field">
        <span className="field-label">Дверца</span>
        <SegmentedControl
          label="Сколько дверец"
          value={d.leaves === 2 ? 'two' : 'one'}
          options={[
            { value: 'one', label: 'Одна' },
            { value: 'two', label: 'Две' },
          ]}
          onChange={(x) => set({ leaves: x === 'two' ? 2 : 1 })}
        />
      </div>
      <div className="field">
        <span className="field-label">Как открывается</span>
        <SegmentedControl label="Как открывается дверца" value={d.kind} options={DOOR_KINDS.map(({ value, label }) => ({ value, label }))} onChange={(kind) => set({ kind })} />
      </div>
      {d.leaves === 1 && (
        <div className="field">
          <span className="field-label">Петли</span>
          <SegmentedControl
            label="Петли дверцы"
            value={d.hinge}
            options={[
              { value: 'left', label: 'Слева' },
              { value: 'right', label: 'Справа' },
            ]}
            onChange={(hinge) => set({ hinge })}
          />
        </div>
      )}
      <p className="muted small">{DOOR_KINDS.find((x) => x.value === d.kind)!.hint} В 3D открывается кнопкой «Открыть дверцы мебели».</p>
    </>
  );
}

import { useState } from 'react';
import { alignFurnitureGroup, centerFurniture, furnitureDistances, furnitureGap, setFurnitureDistance, setFurnitureGap, type GroupAlign } from '../../commands/furnitureActions';
import type { Direction } from '../../geometry/furniture/furniture';
import { getActiveVariant } from '../../model/factory';
import type { Id } from '../../model/types';
import { useEditor } from '../../store/editor';
import { LengthField } from '../fields';

const DIRS: { dir: Direction; label: string }[] = [
  { dir: 'left', label: 'Слева' },
  { dir: 'right', label: 'Справа' },
  { dir: 'back', label: 'Сзади (спинка)' },
  { dir: 'front', label: 'Спереди (фасад)' },
];

/** Расстояния от предмета до стен/соседей — ввод числом, как у дверей; центрирование. */
export function FurniturePosition({ id }: { id: Id }) {
  const project = useEditor((s) => s.project);
  const [wallsOnly, setWallsOnly] = useState(false);
  const v = getActiveVariant(project);
  const f = v.furniture[id];
  if (!f) return null;
  const unit = project.settings.unit;
  const hits = furnitureDistances(v, f, wallsOnly);
  return (
    <div className="field">
      <span className="field-label">Положение: расстояние до</span>
      <div className="segmented">
        <button aria-pressed={!!!wallsOnly} className={!wallsOnly ? 'active' : ''} onClick={() => setWallsOnly(false)} title="До ближайшей стены, короба или предмета">
          ближайшего
        </button>
        <button aria-pressed={!!wallsOnly} className={wallsOnly ? 'active' : ''} onClick={() => setWallsOnly(true)} title="Мебель не учитывается">
          стен и коробов
        </button>
      </div>
      <div className="grid2">
        {DIRS.map(({ dir, label }) => {
          const h = hits.get(dir);
          return h ? (
            <LengthField key={dir} label={label} value={h.distance} unit={unit} min={0} onCommit={(d) => setFurnitureDistance(id, dir, d, wallsOnly)} />
          ) : (
            <div key={dir} className="field">
              <span className="field-label">{label}</span>
              <span className="muted">—</span>
            </div>
          );
        })}
      </div>
      <div className="btn-row">
        <button onClick={() => centerFurniture(id, 'u', wallsOnly)} title="Одинаково слева и справа">
          ↔ по центру
        </button>
        <button onClick={() => centerFurniture(id, 'v', wallsOnly)} title="Одинаково сзади и спереди">
          ↕ по центру
        </button>
        <button onClick={() => centerFurniture(id, 'room', wallsOnly)}>Центр комнаты</button>
      </div>
    </div>
  );
}

const GROUP: { how: GroupAlign; label: string; title: string }[] = [
  { how: 'left', label: 'Слева', title: 'По левому краю' },
  { how: 'hcenter', label: 'По центру', title: 'По центру (вертикальная ось)' },
  { how: 'right', label: 'Справа', title: 'По правому краю' },
  { how: 'top', label: 'Сверху', title: 'По верхнему краю' },
  { how: 'vcenter', label: 'Посередине', title: 'По центру (горизонтальная ось)' },
  { how: 'bottom', label: 'Снизу', title: 'По нижнему краю' },
];

/** Несколько предметов: выровнять по первому выбранному; для двух — зазор между ними. */
export function FurnitureGroupAlign({ ids }: { ids: Id[] }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const gap = ids.length === 2 ? furnitureGap(v, ids) : null;
  return (
    <div className="field">
      <span className="field-label">Выровнять по первому выбранному</span>
      <div className="segmented wrap cols3">
        {GROUP.map((g) => (
          <button key={g.how} onClick={() => alignFurnitureGroup(ids, g.how)} title={g.title}>
            {g.label}
          </button>
        ))}
      </div>
      {gap && (
        <LengthField
          label={`Зазор между предметами (${gap.axis === 'x' ? 'по горизонтали' : 'по вертикали'})`}
          value={Math.max(0, gap.gap)}
          unit={project.settings.unit}
          min={0}
          onCommit={(d) => setFurnitureGap(ids, d)}
        />
      )}
    </div>
  );
}

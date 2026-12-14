// Выбор материала отделки плитками с образцом (11.12.2026): рисунок материала в масштабе (доски, плитка, обои…), название.
import type { FinishMaterial } from '../model/finish';
import type { Id } from '../model/types';
import { finishSwatch } from '../render/finishTextures';

/** Фон образца: рисунок материала поверх его цвета (однотонный — только цвет). */
export function swatchStyle(m: FinishMaterial | undefined, color?: string): React.CSSProperties {
  if (!m) return { background: color ?? 'transparent' };
  const c = color ?? m.color ?? '#ddd';
  const url = finishSwatch(m, c);
  return url ? { backgroundColor: c, backgroundImage: `url(${url})`, backgroundSize: 'cover' } : { background: c };
}

/** Короткое название для плитки: без размеров в конце («Ламинат 1380×193» → «Ламинат»), размеры — второй строкой. */
function split(name: string): [string, string] {
  const m = /^(.*?)[\s,]+((?:\d[\d,.]*\s*[×x]\s*\d[\d,.]*(?:\s*[×x]\s*\d[\d,.]*)?\s*(?:мм|м)?)|(?:рулон[^,]*)|(?:\d[\d,.]*\s*мм))$/i.exec(name);
  return m ? [m[1], m[2]] : [name, ''];
}

export function MatTiles({
  value,
  list,
  onPick,
  empty,
  colorOf,
  label,
}: {
  value?: Id;
  list: FinishMaterial[];
  onPick: (id: Id | undefined) => void;
  /** Плитка «без материала» (например «как основной»). */
  empty?: string;
  /** Свой цвет для образца выбранного материала. */
  colorOf?: (m: FinishMaterial) => string | undefined;
  label?: string;
}) {
  return (
    <div className="mat-tiles" role="radiogroup" aria-label={label ?? 'Материал'}>
      {empty && (
        <button role="radio" aria-checked={!value} className={`mat-tile ${!value ? 'active' : ''}`} onClick={() => onPick(undefined)}>
          <span className="mat-tile-img empty" />
          <span className="mat-tile-name">{empty}</span>
        </button>
      )}
      {list.map((m) => {
        const [name, size] = split(m.name);
        const on = m.id === value;
        return (
          <button key={m.id} role="radio" aria-checked={on} className={`mat-tile ${on ? 'active' : ''}`} onClick={() => onPick(m.id)} title={m.name}>
            <span className="mat-tile-img" style={swatchStyle(m, on ? colorOf?.(m) : undefined)} />
            <span className="mat-tile-name">{name}</span>
            {size && <small className="mat-tile-size">{size}</small>}
          </button>
        );
      })}
    </div>
  );
}

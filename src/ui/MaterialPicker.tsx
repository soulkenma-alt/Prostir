import { useMemo, useState } from 'react';
import { loadPrefs, savePrefs } from '../store/uiPrefs';
import { BOARD_GROUPS, MATERIALS, resolveAppearance, type Appearance, type MaterialGroup } from '../model/materials';
import { materialSwatch } from '../render/textures';
import { useEditor } from '../store/editor';
import { setWorkspace } from './workspace';

/**
 * Выбор материала (декора) образцами по группам; «свой цвет» — однотонно, без рисунка.
 * Вверху — образец и что действует сейчас (материал / свой цвет / унаследовано / по умолчанию).
 * inherit + onReset — кнопка «Сбросить»: вернуть то, что действует у родителя (шкаф, корпус, по умолчанию).
 */
export function MaterialPicker({
  label,
  material,
  color,
  onMaterial,
  onColor,
  inherit,
  onReset,
  resetLabel,
  groups = BOARD_GROUPS,
}: {
  label: string;
  /** Свой материал объекта (не унаследованный). */
  material: string | undefined;
  /** Свой цвет объекта; нет onColor — вместо «своего цвета» кнопка «По умолчанию». */
  color?: string;
  onMaterial: (id: string | undefined) => void;
  onColor?: (c: string) => void;
  /** Что действует без своего значения (у родителя). */
  inherit?: Appearance;
  /** Есть своё значение — показать «Сбросить». */
  onReset?: () => void;
  resetLabel?: string;
  /** Какие группы показывать (по умолчанию — корпус/столешница, как было). */
  groups?: MaterialGroup[];
}) {
  const design = useEditor((s) => s.workspace === 'design');
  const swatches = useMemo(() => Object.fromEntries(MATERIALS.map((m) => [m.id, materialSwatch(m.id)])), []);
  const fallback = inherit ?? (color ? { color, source: 'default' as const, label: 'по умолчанию' } : { color: '#ffffff', source: 'default' as const, label: 'по умолчанию' });
  const ap = resolveAppearance(material, onColor ? color : undefined, fallback);
  const own = ap.source === 'material' || ap.source === 'color';
  const note = ap.source === 'inherited' ? ` (${inherit?.source === 'material' || inherit?.source === 'color' ? 'наследуется' : 'по умолчанию'})` : '';
  const swatch = ap.material ? swatches[ap.material] : undefined;
  // библиотека (п. 49): поиск по названию, избранное и последние свои цвета — помнит браузер
  const [q, setQ] = useState('');
  const [fav, setFav] = useState<string[]>(() => loadPrefs().favMaterials ?? []);
  const [recent, setRecent] = useState<string[]>(() => loadPrefs().recentColors ?? []);
  const toggleFav = (id: string) => {
    const next = fav.includes(id) ? fav.filter((x) => x !== id) : [...fav, id];
    setFav(next);
    savePrefs({ favMaterials: next });
  };
  const pickColor = (c: string) => {
    onColor?.(c);
    const next = [c, ...recent.filter((x) => x !== c)].slice(0, 8);
    setRecent(next);
    savePrefs({ recentColors: next });
  };
  const ql = q.trim().toLowerCase();
  const shown = MATERIALS.filter((m) => groups.includes(m.group) && (!ql || m.name.toLowerCase().includes(ql) || m.group.toLowerCase().includes(ql)));
  const favShown = shown.filter((m) => fav.includes(m.id));
  const swatchBtn = (m: (typeof MATERIALS)[number]) => (
    <button
      key={m.id}
      className={`mat-swatch ${ap.source === 'material' && ap.material === m.id ? 'active' : ''}`}
      style={{ backgroundImage: `url(${swatches[m.id]})`, backgroundColor: m.color }}
      title={`${m.name}${m.finish === 'gloss' ? ' (глянец)' : ''}${fav.includes(m.id) ? ' ★' : ''}`}
      aria-label={m.name}
      onClick={() => onMaterial(m.id)}
    />
  );
  // ТЗ 29.11 п. 44: в «Проектировании» цвет и материал не выбираются — одна строка и переход в «Отделку»
  if (design)
    return (
      <div className="field mat-pick mat-compact">
        <span className="field-label mat-current">
          <span className="mat-swatch mini" style={{ backgroundColor: ap.color, backgroundImage: swatch ? `url(${swatch})` : undefined }} aria-hidden />
          {label}: <b>{ap.label}</b>
          {note && <span className="muted">{note}</span>}
          <button className="small-btn" onClick={() => setWorkspace('finish')} title="Цвета и материалы меняются в рабочем пространстве «Отделка»; выбранный объект останется выбранным">
            Изменить в «Отделке»
          </button>
        </span>
      </div>
    );
  return (
    <div className="field mat-pick">
      <span className="field-label mat-current">
        <span className="mat-swatch mini" style={{ backgroundColor: ap.color, backgroundImage: swatch ? `url(${swatch})` : undefined }} aria-hidden />
        {label}: <b>{ap.label}</b>
        {note && <span className="muted">{note}</span>}
        {own && onReset && (
          <button className="small-btn" onClick={onReset} title="Убрать свой материал/цвет — вернуть унаследованный">
            {resetLabel ?? 'Сбросить'}
          </button>
        )}
        {ap.material && (
          <button
            className="small-btn"
            onClick={() => toggleFav(ap.material!)}
            aria-pressed={fav.includes(ap.material)}
            title={fav.includes(ap.material) ? 'Убрать из избранного' : 'В избранное — будет первым в списке'}
          >
            {fav.includes(ap.material) ? '★' : '☆'}
          </button>
        )}
      </span>
      {ap.missing && <span className="warn-text small">Материал «{ap.missing}» не найден в каталоге — показан запасной цвет, данные не изменены.</span>}
      <input className="mat-search" type="search" placeholder="Найти материал…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Найти материал" />
      {favShown.length > 0 && (
        <div className="mat-group">
          <span className="muted small">★ Избранное</span>
          <div className="mat-row">{favShown.map(swatchBtn)}</div>
        </div>
      )}
      {groups.map((g) => {
        const row = shown.filter((m) => m.group === g);
        if (!row.length) return null;
        return (
          <div key={g} className="mat-group">
            <span className="muted small">{g}</span>
            <div className="mat-row">{row.map(swatchBtn)}</div>
          </div>
        );
      })}
      {ql && !shown.length && <p className="muted small">Ничего не нашлось.</p>}
      {onColor ? (
        <div className="mat-own-row">
          <label className="mat-own">
            <input type="color" value={ap.color} onChange={(e) => pickColor(e.target.value)} aria-label="Свой цвет" />
            <span className={ap.source === 'color' ? 'active' : ''}>Свой цвет</span>
          </label>
          {recent.map((c) => (
            <button
              aria-pressed={!!(ap.source === 'color' && ap.color === c)}
              key={c}
              className={`mat-swatch mini ${ap.source === 'color' && ap.color === c ? 'active' : ''}`}
              style={{ backgroundColor: c }}
              title={`Недавний цвет ${c}`}
              aria-label={`Цвет ${c}`}
              onClick={() => pickColor(c)}
            />
          ))}
        </div>
      ) : (
        <button aria-pressed={!!(ap.source !== 'material')} className={ap.source !== 'material' ? 'active' : ''} onClick={() => onMaterial(undefined)}>
          По умолчанию
        </button>
      )}
    </div>
  );
}

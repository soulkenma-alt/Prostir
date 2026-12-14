// «Готовые конфигурации» шкафа: карточки в две колонки (схема сверху, название снизу), выбранная выделена;
// если после выбора шкаф правили — «изменено вручную». Замена ручной настройки — с вопросом (одна отмена Ctrl+Z).
import { applyPreset, hasCustomConstruction, presetState, presetsFor, type CabinetPreset } from '../../model/cabinetPresets';
import type { CabinetSpec } from '../../model/cabinet';
import type { FurnitureItem } from '../../model/types';
import { askConfirm, DRAFT_ID } from '../../store/editor';
import { setDishwasherPreset } from '../../commands/dishwasherActions';
import { CatalogThumb } from './CabinetSketch';
import { patchItem } from './cabinetUi';

export function PresetGallery({ f, c, onManual }: { f: FurnitureItem; c: CabinetSpec; onManual: () => void }) {
  const presets = presetsFor(f.type);
  const st = presetState(f.type, c, f);
  const apply = (p: CabinetPreset) => {
    // модуль под посудомойку — своей командой: машина в нише остаётся, планируемая — под новую ширину ниши
    const run = () => (c.dishwasher && f.id !== DRAFT_ID ? setDishwasherPreset(f.id, p.id) : patchItem(f, applyPreset(f, c, p), `Конфигурация: ${p.name}`));
    // тот же пресет без правок — ничего не теряется; ручную настройку — только с подтверждением
    const same = st && st.preset.id === p.id && !st.modified;
    if (!same && hasCustomConstruction(f.type, c)) askConfirm('Заменить конструкцию?', 'Новая конфигурация заменит индивидуально настроенные ящики и фасады. Продолжить?', run, 'Заменить');
    else run();
  };
  return (
    <div className="preset-gallery">
      <p className="small preset-status">
        {st ? (
          <>
            Сейчас: <b>{st.preset.name}</b>
            {st.modified && (
              <>
                {' '}
                — <span className="preset-modified">изменено вручную</span>
              </>
            )}
          </>
        ) : (
          <span className="muted">Своя конструкция — не из готовых конфигураций.</span>
        )}
      </p>
      <div className="preset-grid" role="radiogroup" aria-label="Готовые конфигурации">
        {presets.map((p) => {
          const active = st?.preset.id === p.id;
          const patch = applyPreset(f, c, p);
          const pf: FurnitureItem = { ...f, ...patch };
          const sizeNote =
            p.size?.width && Math.round(p.size.width) !== Math.round(f.width)
              ? `ширина ${p.size.width}`
              : p.size?.height && Math.round(p.size.height) !== Math.round(f.height)
                ? `высота ${p.size.height}`
                : '';
          return (
            <button
              key={p.id}
              role="radio"
              aria-checked={active}
              className={`preset-card ${active ? 'active' : ''} ${active && st?.modified ? 'modified' : ''}`}
              onClick={() => apply(p)}
              title={`${p.name}${sizeNote ? ` — ${sizeNote} мм` : ''}${active && st?.modified ? ' (изменено вручную — выбрать снова, чтобы вернуть)' : ''}`}
            >
              <CatalogThumb f={pf} cacheKey={`preset:${f.type}:${p.id}`} className="preset-thumb" />
              <span className="preset-name">{p.name}</span>
              {sizeNote && <small className="muted preset-size">{sizeNote}</small>}
            </button>
          );
        })}
      </div>
      <p className="muted small">
        Конфигурация задаёт секции, фасады и (если нужно) ширину; размеры потом меняются как обычно. Свои деления, ящики и двери —{' '}
        <button className="link-btn" onClick={onManual}>
          ручная настройка
        </button>
        .
      </p>
    </div>
  );
}

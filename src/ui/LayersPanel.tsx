// Окно «Слои»: системные слои (стены, комнаты, мебель…) и свои слои пользователя; выбор слоя у объекта.
import { addUserLayer, copyUserLayer, deleteUserLayer, moveToLayer, patchUserLayer, renameUserLayer } from '../commands/layerActions';
import { Icon } from './icons';
import { getActiveVariant, LAYER_IDS, LAYER_NAMES } from '../model/factory';
import { layerCount, type LayeredKey } from '../model/userLayers';
import type { Id } from '../model/types';
import { setLayer, useEditor } from '../store/editor';
import { useRef } from 'react';
import { useDismiss } from './popup';

export function LayersFlyout() {
  const open = useEditor((s) => s.layersOpen);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => useEditor.setState({ layersOpen: false }), { refs: [ref], trigger: '.layers-toggle' });
  const project = useEditor((s) => s.project);
  const active = useEditor((s) => s.activeUserLayer);
  if (!open) return null;
  const v = getActiveVariant(project);
  const user = project.userLayers ?? [];
  return (
    <div ref={ref} className="flyout layers-flyout">
      <div className="flyout-head">
        <b>Слои</b>
        <button aria-label="Закрыть" className="icon-btn" onClick={() => useEditor.setState({ layersOpen: false })} title="Закрыть">
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="block-title">Основные</div>
      {LAYER_IDS.map((id) => {
        const l = project.layers[id];
        return (
          <div key={id} className="layer-row layer-row-states">
            <span className="layer-name">{LAYER_NAMES[id]}</span>
            <label className="layer-state" title={l.visible ? 'Скрыть слой на плане и в 3D' : 'Показать слой'}>
              <input type="checkbox" checked={l.visible} onChange={(e) => setLayer(id, { visible: e.target.checked })} /> Виден
            </label>
            <label className="layer-state" title={l.locked ? 'Разрешить правку объектов слоя' : 'Запретить правку (объекты видны, но не меняются)'}>
              <input type="checkbox" checked={!l.locked} onChange={(e) => setLayer(id, { locked: !e.target.checked })} /> Правка разрешена
            </label>
          </div>
        );
      })}
      <div className="block-title">Мои слои</div>
      <p className="muted small">
        Для экспериментов с расстановкой: мебель, столешницы, точки и трассы можно разложить по слоям, скрывать их и блокировать. Новые предметы попадают в активный слой (●).
      </p>
      <div className={`layer-row ${active === null ? 'active' : ''}`}>
        <button className="radio" onClick={() => useEditor.setState({ activeUserLayer: null })} title="Новые предметы — без слоя">
          {active === null ? '●' : '○'}
        </button>
        <span className="layer-name muted">без слоя</span>
      </div>
      {user.map((l) => (
        <div key={l.id} className={`layer-row ${active === l.id ? 'active' : ''}`}>
          <button className="radio" onClick={() => useEditor.setState({ activeUserLayer: l.id })} title="Сделать активным: новые предметы — сюда">
            {active === l.id ? '●' : '○'}
          </button>
          <button className={`eye ${l.visible ? 'on' : ''}`} onClick={() => patchUserLayer(l.id, { visible: !l.visible })} title={l.visible ? 'Скрыть' : 'Показать'}>
            {l.visible ? '👁' : '—'}
          </button>
          <button className={`lock ${l.locked ? 'on' : ''}`} onClick={() => patchUserLayer(l.id, { locked: !l.locked })} title={l.locked ? 'Разблокировать' : 'Заблокировать от правки'}>
            {l.locked ? '🔒' : '🔓'}
          </button>
          <button className="layer-name link-btn" onClick={() => renameUserLayer(l.id)} title="Переименовать">
            {l.name} <span className="muted small">({layerCount(v, l.id)})</span>
          </button>
          <button className="ct-lock" onClick={() => copyUserLayer(l.id)} title="Копия слоя вместе с объектами">
            ⧉
          </button>
          <button aria-label="Удалить слой" className="ct-lock" onClick={() => deleteUserLayer(l.id)} title="Удалить слой">
            <Icon name="close" size={16} />
          </button>
        </div>
      ))}
      <button className="wide" onClick={addUserLayer}>
        + Новый слой
      </button>
    </div>
  );
}

/** «Слой: …» в свойствах выбранных объектов. */
export function LayerAssign({ kind, ids }: { kind: LayeredKey; ids: Id[] }) {
  const project = useEditor((s) => s.project);
  const user = project.userLayers ?? [];
  if (!user.length) return null;
  const v = getActiveVariant(project);
  const objs = ids.map((id) => (v[kind] as Record<Id, { layer?: Id }>)[id]).filter(Boolean);
  const cur = objs.every((o) => o.layer === objs[0]?.layer) ? (objs[0]?.layer ?? '') : '__mixed';
  return (
    <label className="field">
      <span className="field-label">Слой</span>
      <select value={cur} onChange={(e) => moveToLayer(kind, ids, e.target.value || null)}>
        {cur === '__mixed' && <option value="__mixed">—</option>}
        <option value="">без слоя</option>
        {user.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
            {l.visible ? '' : ' (скрыт)'}
          </option>
        ))}
      </select>
    </label>
  );
}

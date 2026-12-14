// Меню «Инженерия» (ТЗ v2 §11): 14 групп, раскрываются независимо (помнит браузер). Точки — по категориям каталога,
// трассы — инструмент с системой, тёплый пол — зона и терморегулятор, группы и цепи — щиток. Значок группы — навигационный
// (SVG интерфейса); технический символ на плане — свой (EngView). Внизу — легенда систем: цвет, название, видимость слоя.
import { useEffect, useState, type ReactNode } from 'react';
import { POINT_CATALOG, SYSTEM_COLORS, SYSTEM_NAMES, systemLayer, type PointType } from '../model/engCatalog';
import { LAYER_NAMES } from '../model/factory';
import type { EngSystem, LayerId } from '../model/types';
import { setLayer, useEditor } from '../store/editor';
import { loadPrefs, savePrefs } from '../store/uiPrefs';
import { switchTool } from '../tools';
import { GroupsCatalog } from './EngPanels';
import { HeatCatalog } from './HeatPanels';
import { Icon, type IconName } from './icons';

export interface EngGroup {
  id: string;
  title: string;
  icon: IconName;
  /** Категории точек каталога, которые входят в группу. */
  categories?: string[];
  kind: 'points' | 'routes' | 'heat' | 'groups';
}

/** 14 групп ТЗ v2 §11 — в этом порядке. */
export const ENG_GROUPS: EngGroup[] = [
  { id: 'sockets', title: 'Розетки', icon: 'socket', categories: ['Розетки'], kind: 'points' },
  { id: 'switches', title: 'Выключатели', icon: 'switch', categories: ['Выключатели'], kind: 'points' },
  { id: 'light', title: 'Освещение', icon: 'light', categories: ['Освещение'], kind: 'points' },
  { id: 'outputs', title: 'Выводы и щиток', icon: 'board', categories: ['Выводы и щиток'], kind: 'points' },
  { id: 'lowvoltage', title: 'Слаботочные', icon: 'network', categories: ['Слаботочные'], kind: 'points' },
  { id: 'climate', title: 'Климат и вентиляция', icon: 'fan', categories: ['Климат и вентиляция'], kind: 'points' },
  { id: 'heating', title: 'Отопление', icon: 'radiator', categories: ['Отопление'], kind: 'points' },
  { id: 'water', title: 'Водоснабжение', icon: 'water', categories: ['Водоснабжение'], kind: 'points' },
  { id: 'drain', title: 'Канализация', icon: 'sewer', categories: ['Канализация'], kind: 'points' },
  { id: 'nodes', title: 'Узлы и стояки', icon: 'gauge', categories: ['Узлы и стояки'], kind: 'points' },
  { id: 'gas', title: 'Газ', icon: 'gas', categories: ['Газ'], kind: 'points' },
  { id: 'routes', title: 'Трассы', icon: 'route', kind: 'routes' },
  { id: 'heatFloor', title: 'Тёплый пол', icon: 'heatedFloor', categories: ['Тёплый пол'], kind: 'heat' },
  { id: 'circuits', title: 'Группы и цепи', icon: 'groups', kind: 'groups' },
];

/** Трассы по системам (ТЗ: электрика, освещение, ХВС, ГВС, канализация; + слаботочка, газ, авто). */
export const ROUTE_SYSTEMS: { id: EngSystem | 'auto'; title: string }[] = [
  { id: 'power', title: 'Электрика (розетки)' },
  { id: 'light', title: 'Освещение' },
  { id: 'cold', title: 'ХВС' },
  { id: 'hot', title: 'ГВС' },
  { id: 'drain', title: 'Канализация' },
  { id: 'lowvoltage', title: 'Слаботочка' },
  { id: 'gas', title: 'Газ' },
  { id: 'auto', title: 'По точкам (система — по первой точке)' },
];

const LEGEND: EngSystem[] = ['power', 'light', 'lowvoltage', 'climate', 'heat', 'cold', 'hot', 'drain', 'gas'];
/** Обозначение в легенде — не только цвет: буквенный код системы (как подписи у точек). */
const CODE: Record<EngSystem, string> = { power: 'Э', light: 'О', lowvoltage: 'СС', climate: 'КВ', heat: 'ОТ', cold: 'В1', hot: 'Т3', drain: 'К1', gas: 'Г' };

let open = new Set<string>(loadPrefs().engOpen ?? ['sockets']);

export function EngTree() {
  const engTab = useEditor((s) => s.engTab);
  const tool = useEditor((s) => s.tool);
  const tmpl = useEditor((s) => s.pointTemplate);
  const routeSys = useEditor((s) => s.routeTemplate.system);
  const layers = useEditor((s) => s.project.layers);
  const [shown, setShown] = useState(open);
  const toggle = (id: string, force?: boolean) => {
    const next = new Set(shown);
    if (force ?? !next.has(id)) next.add(id);
    else next.delete(id);
    open = next;
    setShown(next);
    savePrefs({ engOpen: [...next] });
  };
  // «Щиток» / «Тёплый пол» из других мест (кнопки панелей, уроки) — раскрыть свою группу
  useEffect(() => {
    if (engTab === 'groups') toggle('circuits', true);
    if (engTab === 'heat') toggle('heatFloor', true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engTab]);

  const pointBtn = (p: PointType) => (
    <button
      key={p.type}
      className={`eng-item ${tool === 'point' && tmpl === p.type ? 'active' : ''}`}
      aria-pressed={tool === 'point' && tmpl === p.type}
      onClick={() => {
        useEditor.setState({ pointTemplate: p.type, ...(window.innerWidth <= 760 ? { catalog: null } : {}) });
        switchTool('point');
      }}
    >
      <span className="sys-dot" style={{ background: SYSTEM_COLORS[p.system] }} aria-hidden="true" />
      {p.name}
    </button>
  );
  const points = (cats: string[]) => <div className="lib-items">{POINT_CATALOG.filter((p) => cats.includes(p.category)).map(pointBtn)}</div>;

  const body = (g: EngGroup): ReactNode => {
    if (g.kind === 'points') return points(g.categories!);
    if (g.kind === 'routes')
      return (
        <div className="lib-items">
          <p className="muted small">Кликами на плане или автоматически от щитка / стояка (кнопка в свойствах трассы).</p>
          {ROUTE_SYSTEMS.map((r) => {
            const on = tool === 'route' && routeSys === r.id;
            return (
              <button
                key={r.id}
                className={`eng-item ${on ? 'active' : ''}`}
                aria-pressed={on}
                onClick={() => {
                  useEditor.setState((s) => ({ routeTemplate: { ...s.routeTemplate, system: r.id } }));
                  switchTool('route');
                }}
              >
                {r.id !== 'auto' && <span className="sys-dot" style={{ background: SYSTEM_COLORS[r.id] }} aria-hidden="true" />}
                {r.title}
              </button>
            );
          })}
        </div>
      );
    if (g.kind === 'heat')
      return (
        <>
          <HeatCatalog />
          {points(g.categories!)}
        </>
      );
    return <GroupsCatalog />;
  };

  return (
    <div className="eng-tree">
      {ENG_GROUPS.map((g) => {
        const o = shown.has(g.id);
        return (
          <div key={g.id} className="eng-group" data-eng={g.id}>
            <button
              className="eng-group-head"
              aria-expanded={o}
              data-tour={g.id === 'circuits' ? 'groups' : undefined}
              onClick={() => {
                if (!o && (g.kind === 'groups' || g.kind === 'heat')) useEditor.setState({ engTab: g.kind });
                toggle(g.id);
              }}
            >
              <Icon name={g.icon} size={18} />
              <span className="tree-label">{g.title}</span>
              <span className="tree-caret" aria-hidden="true">
                {o ? '▾' : '▸'}
              </span>
            </button>
            {o && <div className="eng-group-body">{body(g)}</div>}
          </div>
        );
      })}
      <EngLegend layers={layers} />
    </div>
  );
}

/** Легенда систем: цвет и вид линии (не только цвет), название; видимость слоёв — независимо. */
function EngLegend({ layers }: { layers: Record<LayerId, { visible: boolean }> }) {
  const engLayers: LayerId[] = ['electric', 'plumbing', 'radiators', 'heating'];
  return (
    <div className="eng-legend">
      <div className="field-label">Легенда</div>
      <ul className="eng-legend-list">
        {LEGEND.map((s) => (
          <li key={s}>
            <span className="eng-code" style={{ borderColor: SYSTEM_COLORS[s], color: SYSTEM_COLORS[s] }}>
              {CODE[s]}
            </span>
            <span>{SYSTEM_NAMES[s]}</span>
            <small className="muted">· {LAYER_NAMES[systemLayer(s)]}</small>
          </li>
        ))}
      </ul>
      <div className="field-label">Видимость</div>
      <div className="eng-layer-toggles">
        {engLayers.map((l) => (
          <label key={l} className="check">
            <input type="checkbox" checked={layers[l]?.visible !== false} onChange={(e) => setLayer(l, { visible: e.target.checked })} />
            {LAYER_NAMES[l]}
          </label>
        ))}
      </div>
    </div>
  );
}

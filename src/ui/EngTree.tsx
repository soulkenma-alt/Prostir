// Меню «Инженерия» (ТЗ v2 §11; по темам и с поиском — 23.12.2026): раскрыта одна группа, открыли следующую — прежняя закрылась (помнит
// браузер). «Трубы и кабели» — что подвести, как проложить и рисование вручную; внизу — что показывать на плане.
import { Fragment, lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { POINT_CATALOG, SYSTEM_COLORS, SYSTEM_NAMES, type PointType } from '../model/engCatalog';
import { pipeStatus } from '../geometry/eng/pipes';
import { getActiveVariant, LAYER_NAMES } from '../model/factory';
import type { EngSystem, LayerId } from '../model/types';
import { setLayer, useEditor } from '../store/editor';
import { loadPrefs, savePrefs } from '../store/uiPrefs';
import { autoRouteSystem } from '../commands/engActions';
import { switchTool } from '../tools';
import { GroupsCatalog } from './EngPanels';
import { HeatCatalog } from './HeatPanels';
import { Icon, type IconName } from './icons';
import { FixturesForAll } from './furniture/FixturePanel';
import { PipesPanel } from './PipesPanel';
import { keepHead } from './scrollKeep';
import { sourceText } from '../i18n/runtime';

// значок рисует Konva — отдельным модулем, чтобы само меню от неё не зависело (тесты без холста)
const PointIcon = lazy(() => import('./EngLegend').then((m) => ({ default: m.PointIcon })));

export interface EngGroup {
  id: string;
  title: string;
  /** Тема: над первой группой темы — заголовок. */
  part: string;
  icon: IconName;
  /** Категории точек каталога, которые входят в группу. */
  categories?: string[];
  /** Счётчики и щиты: перечислены поимённо и в других группах не повторяются. */
  types?: string[];
  kind: 'points' | 'routes' | 'heat' | 'groups';
}

/** Группы ТЗ v2 §11 — по темам (23.12.2026); каждая точка — только в одной. */
export const ENG_GROUPS: EngGroup[] = [
  { id: 'routes', title: 'Трубы и кабели', part: 'Провести', icon: 'route', kind: 'routes' },
  { id: 'sockets', title: 'Розетки', part: 'Электрика', icon: 'socket', categories: ['Розетки'], kind: 'points' },
  { id: 'switches', title: 'Выключатели', part: 'Электрика', icon: 'switch', categories: ['Выключатели'], kind: 'points' },
  { id: 'light', title: 'Освещение', part: 'Электрика', icon: 'light', categories: ['Освещение'], kind: 'points' },
  { id: 'outputs', title: 'Кабель к технике', part: 'Электрика', icon: 'plug', categories: ['Выводы и щиток'], kind: 'points' },
  { id: 'lowvoltage', title: 'Интернет, ТВ, домофон', part: 'Электрика', icon: 'rj45', categories: ['Слаботочные'], kind: 'points' },
  { id: 'circuits', title: 'Щиток и группы', part: 'Электрика', icon: 'groups', kind: 'groups' },
  { id: 'water', title: 'Вода', part: 'Вода и канализация', icon: 'water', categories: ['Водоснабжение'], kind: 'points' },
  { id: 'drain', title: 'Канализация', part: 'Вода и канализация', icon: 'sewer', categories: ['Канализация'], kind: 'points' },
  { id: 'nodes', title: 'Стояки, бойлер, краны', part: 'Вода и канализация', icon: 'waves', categories: ['Узлы и стояки'], kind: 'points' },
  { id: 'heating', title: 'Отопление', part: 'Тепло и воздух', icon: 'radiator', categories: ['Отопление'], kind: 'points' },
  { id: 'heatFloor', title: 'Тёплый пол', part: 'Тепло и воздух', icon: 'heatedFloor', categories: ['Тёплый пол'], kind: 'heat' },
  { id: 'climate', title: 'Вентиляция, кондиционер', part: 'Тепло и воздух', icon: 'fan', categories: ['Климат и вентиляция'], kind: 'points' },
  { id: 'gas', title: 'Газ', part: 'Газ и счётчики', icon: 'gas', categories: ['Газ'], kind: 'points' },
  {
    id: 'meters',
    title: 'Счётчики и щиты',
    part: 'Газ и счётчики',
    icon: 'gauge',
    types: ['panel', 'meterPower', 'meterBox', 'lvPanel', 'meterCold', 'meterHot', 'waterBox', 'gasMeter', 'gasBox', 'hatch'],
    kind: 'points',
  },
];

const METERS = ENG_GROUPS.find((g) => g.types)!.types!;
/** Точки группы — в порядке каталога (счётчики и щиты — в своём). */
export const groupPoints = (g: EngGroup): PointType[] =>
  g.types ? g.types.map((x) => POINT_CATALOG.find((p) => p.type === x)!) : POINT_CATALOG.filter((p) => g.categories?.includes(p.category) && !p.hidden && !METERS.includes(p.type));

/** Чем рисовать вручную: трубы и кабели — коротко, по две в ряд. */
export const ROUTE_SYSTEMS: { id: EngSystem; title: string; cable?: boolean }[] = [
  ...(['cold', 'hot', 'drain', 'heat', 'gas', 'vent'] as const).map((id) => ({ id, title: SYSTEM_NAMES[id] })),
  { id: 'freon', title: 'Кондиционер' },
  { id: 'power', title: 'Розетки, техника', cable: true },
  { id: 'light', title: 'Освещение', cable: true },
  { id: 'lowvoltage', title: 'Интернет, ТВ', cable: true },
  { id: 'climate', title: 'Кондиционер, вентилятор', cable: true },
];

/** Как ещё называют: сокращения из проектов и обиходные слова. */
const ALSO: Record<string, string> = {
  cold: 'хвс',
  hot: 'гвс',
  riserCold: 'хвс',
  riserHot: 'гвс',
  meterCold: 'хвс водомер',
  meterHot: 'гвс водомер',
  mixer: 'кран хвс гвс',
  valve: 'вентиль',
  boiler: 'водонагреватель',
  manifold: 'гребёнка',
  heatManifold: 'гребёнка',
  radiator: 'батарея',
  panel: 'щиток автоматы',
  lvPanel: 'слаботочка роутер',
  lan: 'wifi роутер',
  ventDuct: 'вытяжка вентиляция',
  ventHood: 'вентиляция',
  fan: 'вытяжка',
  ac: 'сплит',
  acOutdoor: 'сплит',
  drain110: 'унитаз',
  switchPass: 'переключатель',
  dimmer: 'светорегулятор',
  lightStrip: 'лента',
  gasOutlet: 'кран',
  towelRail: 'сушилка',
  thermostat: 'термостат',
  junction: 'распайка',
};
const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');
/** Поиск по всем группам сразу: каждое слово — в названии, группе или среди других имён. */
export function findPoints(q: string): PointType[] {
  const words = norm(q)
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 4 ? w.slice(0, -1) : w)); // «вытяжка» — и «вытяжку»
  return ENG_GROUPS.flatMap((g) => groupPoints(g).filter((p) => words.every((w) => norm([p.name, g.title, ALSO[p.type]].map((x) => `${x ?? ''} ${sourceText(x)}`).join(' ')).includes(w))));
}

let open = new Set<string>((loadPrefs().engOpen ?? ['sockets']).slice(-1));

export function EngTree() {
  const engTab = useEditor((s) => s.engTab);
  const tool = useEditor((s) => s.tool);
  const tmpl = useEditor((s) => s.pointTemplate);
  const routeSys = useEditor((s) => s.routeTemplate.system);
  const layers = useEditor((s) => s.project.layers);
  const [shown, setShown] = useState(open);
  const [q, setQ] = useState('');
  const found = q.trim() ? findPoints(q) : null;
  const v = getActiveVariant(useEditor((s) => s.project));
  const left = useMemo(() => pipeStatus(v).reduce((n, r) => n + r.left, 0), [v]);
  const phone = () => window.innerWidth <= 760;
  // раздел, по которому щёлкнули, и где он был: список не уезжает из-под курсора
  const held = useRef<{ el: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    if (held.current) keepHead(held.current.el, held.current.top);
    held.current = null;
  }, [shown]);
  const toggle = (id: string, force?: boolean) => {
    const next = new Set((force ?? !shown.has(id)) ? [id] : []);
    open = next;
    setShown(next);
    savePrefs({ engOpen: [...next] });
  };
  // «Щиток» / «Тёплый пол» из других мест (кнопки панелей, уроки) — раскрыть свою группу
  useEffect(() => {
    if (engTab === 'groups') toggle('circuits', true);
    if (engTab === 'heat') toggle('heatFloor', true);
    if (engTab === 'routes') toggle('routes', true);
    if (engTab !== 'points') setQ('');
    // просьба выполнена — при следующем открытии меню раскрыта та группа, на которой остановились
    if (engTab !== 'points') useEditor.setState({ engTab: 'points' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engTab]);

  const pointBtn = (p: PointType) => (
    <button
      key={p.type}
      className={`eng-item ${tool === 'point' && tmpl === p.type ? 'active' : ''}`}
      aria-pressed={tool === 'point' && tmpl === p.type}
      onClick={() => {
        useEditor.setState({ pointTemplate: p.type, ...(phone() ? { catalog: null } : {}) });
        switchTool('point');
      }}
    >
      <Suspense fallback={<span className="point-icon" />}>
        <PointIcon type={p} />
      </Suspense>
      {p.name}
    </button>
  );
  const points = (g: EngGroup) => <div className="lib-items">{groupPoints(g).map(pointBtn)}</div>;

  const body = (g: EngGroup): ReactNode => {
    if (g.kind === 'points') return points(g);
    if (g.kind === 'routes')
      return (
        <>
          <FixturesForAll />
          <PipesPanel />
          <div className="field-label">Проложить кабели</div>
          <div className="btn-row">
            <button onClick={() => useEditor.setState({ engTab: 'groups' })}>Электрика по группам…</button>
            <button onClick={() => autoRouteSystem('lowvoltage')}>Интернет и ТВ от щита</button>
          </div>
          <div className="field-label">Нарисовать самому</div>
          <p className="muted small">Выберите, что вести, и щёлкайте по плану от точки к точке. Enter — закончить.</p>
          {[false, true].map((cable) => (
            <Fragment key={String(cable)}>
              <div className="field-label">{cable ? 'Кабель' : 'Труба'}</div>
              <div className="eng-draw">
                {ROUTE_SYSTEMS.filter((r) => !!r.cable === cable).map((r) => {
                  const on = tool === 'route' && routeSys === r.id;
                  return (
                    <button
                      key={r.id}
                      className={on ? 'active' : ''}
                      aria-pressed={on}
                      onClick={() => {
                        useEditor.setState((s) => ({ routeTemplate: { ...s.routeTemplate, system: r.id, closed: false }, ...(phone() ? { catalog: null } : {}) }));
                        switchTool('route');
                      }}
                    >
                      <span className="sys-dot" style={{ background: SYSTEM_COLORS[r.id] }} aria-hidden="true" />
                      {r.title}
                    </button>
                  );
                })}
              </div>
            </Fragment>
          ))}
        </>
      );
    if (g.kind === 'heat')
      return (
        <>
          <HeatCatalog />
          {points(g)}
        </>
      );
    return <GroupsCatalog />;
  };

  return (
    <div className="eng-tree">
      <input type="search" className="eng-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти: розетка, бойлер, стояк…" aria-label="Поиск в инженерии" />
      {found && (found.length ? <div className="lib-items eng-found">{found.map(pointBtn)}</div> : <p className="muted small">Ничего не нашлось. Попробуйте одно слово: «слив», «свет», «счётчик».</p>)}
      {!found &&
        ENG_GROUPS.map((g, i) => {
          const o = shown.has(g.id);
          return (
            <Fragment key={g.id}>
              {g.part !== ENG_GROUPS[i - 1]?.part && <div className="eng-part">{g.part}</div>}
              <div className="eng-group" data-eng={g.id}>
                <button
                  className="eng-group-head"
                  aria-expanded={o}
                  data-tour={g.id === 'circuits' ? 'groups' : undefined}
                  onClick={(e) => {
                    const el = e.currentTarget.parentElement!;
                    held.current = { el, top: el.getBoundingClientRect().top };
                    toggle(g.id);
                  }}
                >
                  <Icon name={g.icon} size={18} />
                  <span className="tree-label">{g.title}</span>
                  {g.kind === 'routes' && left > 0 && (
                    <span className="eng-left" title={`Выводов без трубы: ${left}`}>
                      без труб: {left}
                    </span>
                  )}
                  <span className="tree-caret" aria-hidden="true">
                    {o ? '▾' : '▸'}
                  </span>
                </button>
                {o && <div className="eng-group-body">{body(g)}</div>}
              </div>
            </Fragment>
          );
        })}
      <EngLayers layers={layers} />
    </div>
  );
}

const ENG_LAYERS: LayerId[] = ['electric', 'plumbing', 'radiators', 'heating', 'vent'];

/** Что из инженерии видно на плане; значки и цвета объясняет кнопка «Обозначения» над чертежом. */
function EngLayers({ layers }: { layers: Record<LayerId, { visible: boolean }> }) {
  return (
    <div className="eng-legend">
      <div className="field-label">Показывать на плане</div>
      <div className="eng-layer-toggles">
        {ENG_LAYERS.map((l) => (
          <label key={l} className="check">
            <input type="checkbox" checked={layers[l]?.visible !== false} onChange={(e) => setLayer(l, { visible: e.target.checked })} />
            {LAYER_NAMES[l]}
          </label>
        ))}
      </div>
    </div>
  );
}

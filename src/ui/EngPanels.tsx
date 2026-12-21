// Панели инженерии: библиотека точек, свойства точки и трассы, параметры трассы, щиток (группы и автоматы).
import { GoodsShopSection } from './PriceLinkFields';
import { useState } from 'react';
import { Icon } from './icons';
import { LayerAssign } from './LayersPanel';
import {
  addGroupAction,
  assignGroup,
  autoPointHeight,
  autoRouteGroup,
  autoRouteSystem,
  deleteGroupAction,
  moveGroup,
  removeRouteVertex,
  deleteRouteSegment,
  reverseRoute,
  setRouteVertex,
  straightenRoute,
  setPointCornerDistance,
  setPointHeight,
  updateGroupAction,
  updatePointsAction,
  linkLightsAction,
  linkRoomLights,
  unlinkLightAction,
  updateRouteAction,
} from '../commands/engActions';
import { groupRows, groupStats, groupTableText, panelModules, pointTieDims, routeLength } from '../geometry/eng/eng';
import { BREAKERS, CABLES, GROUP_COLORS, POINT_CATALOG, POINT_CATEGORIES, SYSTEM_COLORS, SYSTEM_NAMES, pointType } from '../model/engCatalog';
import { pointSystem, routePoints } from '../model/eng';
import { getActiveVariant } from '../model/factory';
import type { EngPoint, EngSystem, Id, ProjectSettings, RouteLevel, RouteShape } from '../model/types';
import { flash, setSelection, setSettings, toggleCatalog, useEditor } from '../store/editor';
import { isLight, isSwitch, lightsOf, switchesNear, switchKeys, switchName } from '../model/lightSwitch';
import { switchTool } from '../tools';
import { LengthField, NumberField, OptNumberField, Section, SectionGroup, TextField } from './fields';
import { drainProfile } from '../geometry/eng/drainSlope';
import { heatLabel, heatLayout } from '../geometry/eng/heating';
import { updateHeatZone } from '../commands/heatActions';

/** Открыть каталог «Инженерия» на нужной вкладке. */
export function openEngCatalog(engTab: 'points' | 'groups'): void {
  useEditor.setState({ engTab });
  toggleCatalog('eng', true);
}

const ELECTRIC: EngSystem[] = ['power', 'light', 'climate'];
const m = (mm: number) => (Math.round(mm / 100) / 10).toString().replace('.', ',');

/** Библиотека инженерных точек (каталог слева → Инженерия → Точки). */
export function EngPointsCatalog() {
  const tmpl = useEditor((s) => s.pointTemplate);
  const tool = useEditor((s) => s.tool);
  const [cat, setCat] = useState(POINT_CATEGORIES[0]);
  return (
    <div>
      <p className="muted small">Выберите точку и кликайте на плане — у стены она встанет на грань. Esc — закончить.</p>
      <div className="library">
        {POINT_CATEGORIES.map((c) => (
          <div key={c} className="lib-cat">
            <button className="lib-cat-title" onClick={() => setCat(cat === c ? '' : c)}>
              {cat === c ? '▾' : '▸'} {c}
            </button>
            {cat === c && (
              <div className="lib-items">
                {POINT_CATALOG.filter((p) => p.category === c).map((p) => (
                  <button
                    key={p.type}
                    className={`eng-item ${tool === 'point' && tmpl === p.type ? 'active' : ''}`}
                    onClick={() => {
                      useEditor.setState({
                        pointTemplate: p.type,
                        ...(window.innerWidth <= 760 ? { catalog: null } : {}),
                      });
                      switchTool('point');
                    }}
                  >
                    <span className="sys-dot" style={{ background: SYSTEM_COLORS[p.system] }} />
                    {p.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Параметры инструмента «Точки». */
export function PointToolPanel() {
  const tmpl = useEditor((s) => s.pointTemplate);
  const t = tmpl ? pointType(tmpl) : undefined;
  return (
    <div className="props">
      <p className="muted small">{t ? `Ставим: ${t.name}` : 'Выберите точку в библиотеке.'}</p>
      <button className="wide" onClick={() => openEngCatalog('points')}>
        Библиотека точек…
      </button>
    </div>
  );
}

/** Параметры новой трассы. */
export function RouteToolPanel() {
  const t = useEditor((s) => s.routeTemplate);
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const set = (p: Partial<typeof t>) => useEditor.setState({ routeTemplate: { ...t, ...p } });
  return (
    <div className="props">
      <div className="segmented">
        <button aria-pressed={!!!t.closed} className={!t.closed ? 'active' : ''} onClick={() => set({ closed: false })}>
          трасса
        </button>
        <button aria-pressed={!!t.closed} className={t.closed ? 'active' : ''} onClick={() => set({ closed: true })}>
          зона тёплого пола
        </button>
      </div>
      {!t.closed && (
        <>
          <label className="field">
            <span className="field-label">Система</span>
            <select value={t.system} onChange={(e) => set({ system: e.target.value as EngSystem | 'auto' })}>
              <option value="auto">по первой точке</option>
              {(Object.keys(SYSTEM_NAMES) as EngSystem[]).map((s) => (
                <option key={s} value={s}>
                  {SYSTEM_NAMES[s]}
                </option>
              ))}
            </select>
          </label>
          <ShapePicker shape={t.shape} onChange={(shape) => set({ shape })} />
          <LevelPicker level={t.level} height={t.levelHeight} onChange={(level, levelHeight) => set({ level, levelHeight })} />
          <p className="muted small">Ставьте вершины кликами под любым углом. Щелчок у первой точки — замкнуть, Enter или двойной клик — закончить, ПКМ — отменить.</p>
          <label className="field">
            <span className="field-label">Группа</span>
            <select value={t.groupId ?? ''} onChange={(e) => set({ groupId: e.target.value || null })}>
              <option value="">по точкам</option>
              {v.groupOrder.map((id) => (
                <option key={id} value={id}>
                  {v.groups[id]?.name}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <AutoRouteButtons />
    </div>
  );
}

function ShapePicker({ shape, onChange }: { shape: RouteShape | undefined; onChange: (s: RouteShape) => void }) {
  return (
    <div className="field">
      <span className="field-label">Вид трассы</span>
      <div className="segmented">
        <button aria-pressed={!!(shape !== 'curve')} className={shape !== 'curve' ? 'active' : ''} onClick={() => onChange('line')} title="Прямые участки от вершины к вершине">
          ╱ линия
        </button>
        <button aria-pressed={!!(shape === 'curve')} className={shape === 'curve' ? 'active' : ''} onClick={() => onChange('curve')} title="Плавная кривая через вершины">
          ∿ кривая
        </button>
      </div>
    </div>
  );
}

function LevelPicker({ level, height, onChange }: { level: RouteLevel; height?: number; onChange: (l: RouteLevel, h: number) => void }) {
  const unit = useEditor((s) => s.project.settings.unit);
  return (
    <div className="field">
      <span className="field-label">Прокладка</span>
      <div className="segmented">
        {(
          [
            ['ceiling', 'под потолком'],
            ['floor', 'в полу'],
            ['custom', 'своя высота'],
          ] as const
        ).map(([l, label]) => (
          <button aria-pressed={!!(level === l)} key={l} className={level === l ? 'active' : ''} onClick={() => onChange(l, height ?? 1000)}>
            {label}
          </button>
        ))}
      </div>
      {level === 'custom' && <LengthField label="Высота трассы от пола" value={height ?? 1000} unit={unit} min={0} onCommit={(h) => onChange('custom', h)} />}
    </div>
  );
}

function AutoRouteButtons() {
  return (
    <div className="field">
      <span className="field-label">Проложить автоматически (потом можно поправить)</span>
      <div className="segmented wrap">
        <button onClick={() => autoRouteSystem('cold')}>ХВС от стояка</button>
        <button onClick={() => autoRouteSystem('hot')}>ГВС от стояка</button>
        <button onClick={() => autoRouteSystem('drain')}>Канализация</button>
        <button onClick={() => autoRouteSystem('gas')}>Газ</button>
        <button onClick={() => autoRouteSystem('lowvoltage')}>Слаботочка от СЩ</button>
        <button onClick={() => openEngCatalog('groups')}>Электрика — по группам…</button>
      </div>
    </div>
  );
}

/** Свойства выбранных точек. */
export function PointProps({ ids }: { ids: Id[] }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const unit = project.settings.unit;
  const pts = ids.map((id) => v.points[id]).filter(Boolean);
  if (!pts.length) return null;
  const p = pts[0];
  const single = pts.length === 1;
  const t = pointType(p.type);
  const electric = pts.every((q) => ELECTRIC.includes(pointSystem(q)));
  const td = single ? pointTieDims(v, p) : null;
  const sameGroup = pts.every((q) => q.groupId === p.groupId);
  return (
    <div className="props">
      {single && (
        <>
          <label className="field">
            <span className="field-label">Тип</span>
            <select
              value={p.type}
              onChange={(e) =>
                updatePointsAction(
                  [p.id],
                  {
                    type: e.target.value,
                    power: pointType(e.target.value)?.power,
                  },
                  'Тип точки',
                )
              }
            >
              {POINT_CATALOG.filter((c) => c.category === t?.category).map((c) => (
                <option key={c.type} value={c.type}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <TextField label="Подпись (например «Плита 7 кВт»)" value={p.label ?? ''} onCommit={(label) => updatePointsAction([p.id], { label: label || undefined }, 'Подпись точки')} />
        </>
      )}
      <LengthField label={`Высота от пола${single && p.heightAuto ? ' (по месту)' : ''}`} value={p.height} unit={unit} min={0} onCommit={(h) => setPointHeight(ids, h)} />
      <button className="small-btn" onClick={() => autoPointHeight(ids)} title="Над столешницей — 1100, над тумбой/комодом — выше их верха">
        Высота по месту
      </button>
      {electric && (
        <>
          <label className="field">
            <span className="field-label">Группа (линия на щитке)</span>
            <select
              value={sameGroup ? (p.groupId ?? '') : '__mixed'}
              onChange={(e) => {
                if (e.target.value === '__new') {
                  addGroupAction(ids);
                  openEngCatalog('groups');
                } else assignGroup(ids, e.target.value || null);
              }}
            >
              {!sameGroup && <option value="__mixed">—</option>}
              <option value="">без группы</option>
              {v.groupOrder.map((id) => (
                <option key={id} value={id}>
                  {v.groups[id]?.name}
                </option>
              ))}
              <option value="__new">+ новая группа из выбранных</option>
            </select>
          </label>
          {single && <NumberField label="Мощность" value={p.power ?? 0} suffix="Вт" onCommit={(power) => updatePointsAction([p.id], { power }, 'Мощность точки')} />}
        </>
      )}
      {single && <PointSpecs p={p} />}
      {single && isLight(p) && <LightControl p={p} />}
      {single && isSwitch(p) && <SwitchLights p={p} />}
      {single && p.type === 'thermostat' && <ThermostatZones p={p} />}
      <SectionGroup key={ids.join(',')}>
        <Section title="Размещение и слой" summary={single ? (p.host ? (td ? `от угла ${Math.round(Math.min(td.toStart, td.toEnd))} мм` : 'на стене') : 'свободная точка') : undefined}>
          {td && (
            <div className="grid2">
              <LengthField label="От угла (начало стены)" value={td.toStart} unit={unit} min={0} onCommit={(d) => setPointCornerDistance(p.id, 'start', d)} />
              <LengthField label="От угла (конец стены)" value={td.toEnd} unit={unit} min={0} onCommit={(d) => setPointCornerDistance(p.id, 'end', d)} />
            </div>
          )}
          {single && !p.host && <p className="muted small">Свободная точка (потолок / пол). У стены точка встаёт на грань и едет вместе со стеной.</p>}
          <LayerAssign kind="points" ids={ids} />
        </Section>
        {single && <GoodsShopSection target="point" id={p.id} />}
      </SectionGroup>
    </div>
  );
}

/** Свойства трассы: система, уровень, группа, длины. */
export function RouteProps({ id, vertex, segment }: { id: Id; vertex?: number; segment?: number }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const r = v.routes[id];
  if (!r) return null;
  const L = routeLength(v, r, project.settings);
  const unit = project.settings.unit;
  const pts = routePoints(v, r);
  return (
    <div className="props">
      <LayerAssign kind="routes" ids={[id]} />
      <TextField label="Подпись" value={r.label ?? ''} onCommit={(label) => updateRouteAction(id, { label: label || undefined }, 'Подпись трассы')} />
      {r.zone ? (
        <p>
          Площадь: <b>{(Math.round(((L.area ?? 0) / 1e6) * 100) / 100).toString().replace('.', ',')} м²</b>, периметр {m(L.plan)} м
        </p>
      ) : (
        <>
          <label className="field">
            <span className="field-label">Система</span>
            <select value={r.system} onChange={(e) => updateRouteAction(id, { system: e.target.value as EngSystem }, 'Система трассы')}>
              {(Object.keys(SYSTEM_NAMES) as EngSystem[]).map((s) => (
                <option key={s} value={s}>
                  {SYSTEM_NAMES[s]}
                </option>
              ))}
            </select>
          </label>
          <ShapePicker shape={r.shape} onChange={(shape) => updateRouteAction(id, { shape: shape === 'curve' ? 'curve' : undefined }, 'Вид трассы')} />
          <LevelPicker level={r.level} height={r.levelHeight} onChange={(level, levelHeight) => updateRouteAction(id, { level, levelHeight }, 'Уровень трассы')} />
          {r.system === 'drain' && <DrainSlope id={id} />}
          <label className="field">
            <span className="field-label">Группа</span>
            <select value={r.groupId ?? ''} onChange={(e) => updateRouteAction(id, { groupId: e.target.value || undefined }, 'Группа трассы')}>
              <option value="">без группы</option>
              {v.groupOrder.map((g) => (
                <option key={g} value={g}>
                  {v.groups[g]?.name}
                </option>
              ))}
            </select>
          </label>
          <div className="eng-lengths">
            <div>
              По плану <b>{m(L.plan)} м</b>
            </div>
            <div>
              Спуски/подъёмы <b>{m(L.vertical)} м</b>
            </div>
            <div>
              Итого с запасом {project.settings.routeReserve}% <b>{m(L.total)} м</b>
            </div>
          </div>
        </>
      )}
      {vertex !== undefined && pts[vertex] && (
        <div className="grid2">
          <LengthField label={`Вершина ${vertex + 1}: X`} value={pts[vertex].x} unit={unit} onCommit={(x) => setRouteVertex(id, vertex, { x, y: pts[vertex].y })} />
          <LengthField label="Y" value={-pts[vertex].y} unit={unit} onCommit={(y) => setRouteVertex(id, vertex, { x: pts[vertex].x, y: -y })} />
        </div>
      )}
      {vertex !== undefined && r.attach[vertex] && <p className="muted small">Вершина привязана к точке; если задать координаты — привязка снимется.</p>}
      {segment !== undefined && pts[segment] && (
        <p className="small">
          Участок {segment + 1}: <b>{m(Math.hypot(pts[(segment + 1) % pts.length].x - pts[segment].x, pts[(segment + 1) % pts.length].y - pts[segment].y))} м</b> по плану
        </p>
      )}
      <p className="muted small">Тяните вершину или участок; двойной клик по участку — излом. Вершина, поставленная на точку, привязана к ней.</p>
      <div className="btn-row">
        {vertex !== undefined && <button onClick={() => removeRouteVertex(id, vertex)}>Удалить вершину</button>}
        {segment !== undefined && !r.zone && (
          <button onClick={() => deleteRouteSegment(id, segment)} title={r.closed ? 'Кольцо разомкнётся в этом месте' : 'Трасса разделится на две'}>
            Удалить участок
          </button>
        )}
        {!r.zone && (
          <button onClick={() => reverseRoute(id)} title="Начало ↔ конец">
            ⇄ Развернуть направление
          </button>
        )}
        {!r.closed && (
          <button onClick={() => straightenRoute(id)} title="Убрать изломы, не стоящие на точках: напрямую от точки к точке">
            Выпрямить
          </button>
        )}
      </div>
      {!r.zone && (
        <SectionGroup key={id}>
          <GoodsShopSection target="route" id={id} />
        </SectionGroup>
      )}
    </div>
  );
}

/** Щиток: группы с автоматами, мощность, длина кабеля, автотрассы. */
export function GroupsCatalog() {
  const project = useEditor((s) => s.project);
  const selection = useEditor((s) => s.selection);
  const v = getActiveVariant(project);
  const unit = project.settings.unit;
  const selPoints = selection.kind === 'points' ? selection.ids : [];
  const ungrouped = Object.values(v.points).filter((p) => ELECTRIC.includes(pointSystem(p)) && !p.groupId && pointType(p.type)?.type !== 'panel');
  const routes = Object.values(v.routes);
  const totals = (Object.keys(SYSTEM_NAMES) as EngSystem[])
    .map((s) => ({
      s,
      len: routes.filter((r) => r.system === s && !r.zone).reduce((sum, r) => sum + routeLength(v, r, project.settings).total, 0),
    }))
    .filter((x) => x.len > 0);
  return (
    <div className="groups-catalog">
      <div className="btn-row">
        <button onClick={() => addGroupAction(selPoints)}>{selPoints.length ? `+ Группа из выбранных (${selPoints.length})` : '+ Группа'}</button>
      </div>
      {v.groupOrder.map((id, i) => {
        const g = v.groups[id];
        if (!g) return null;
        const st = groupStats(v, id, project.settings);
        return (
          <div key={id} className="group-card" style={{ borderLeftColor: g.color }}>
            <div className="group-head">
              <span className="group-num">{i + 1}</span>
              <TextField label="" value={g.name} onCommit={(name) => updateGroupAction(id, { name }, 'Название группы')} />
              <button className="icon-btn" onClick={() => moveGroup(id, -1)} disabled={i === 0} title="Выше">
                ↑
              </button>
              <button className="icon-btn" onClick={() => moveGroup(id, 1)} disabled={i === v.groupOrder.length - 1} title="Ниже">
                ↓
              </button>
            </div>
            <div className="grid2">
              <label className="field">
                <span className="field-label">Автомат</span>
                <select value={g.breaker} onChange={(e) => updateGroupAction(id, { breaker: Number(e.target.value) }, 'Автомат')}>
                  {BREAKERS.map((b) => (
                    <option key={b} value={b}>
                      {g.curve}
                      {b} А
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Кабель</span>
                <select value={g.cable} onChange={(e) => updateGroupAction(id, { cable: Number(e.target.value) }, 'Кабель')}>
                  {CABLES.map((c) => (
                    <option key={c} value={c}>
                      3×{c.toString().replace('.', ',')} мм²
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Характеристика</span>
                <select value={g.curve} onChange={(e) => updateGroupAction(id, { curve: e.target.value as 'B' | 'C' | 'D' }, 'Характеристика')}>
                  <option value="B">B</option>
                  <option value="C">C</option>
                  <option value="D">D</option>
                </select>
              </label>
              <label className="field">
                <span className="field-label">УЗО / диф</span>
                <select value={g.rcd} onChange={(e) => updateGroupAction(id, { rcd: Number(e.target.value) }, 'УЗО')}>
                  <option value={0}>нет</option>
                  <option value={10}>10 мА</option>
                  <option value={30}>30 мА</option>
                  <option value={100}>100 мА</option>
                </select>
              </label>
            </div>
            <div className="group-colors">
              {GROUP_COLORS.map((c) => (
                <button
                  aria-pressed={!!(g.color === c)}
                  key={c}
                  className={`color-dot ${g.color === c ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => updateGroupAction(id, { color: c }, 'Цвет группы')}
                />
              ))}
            </div>
            <p className={`small ${st.overload ? 'warn-text' : 'muted'}`}>
              Точек: {st.points.length}, мощность {(Math.round(st.power / 100) / 10).toString().replace('.', ',')} кВт ≈ {Math.round(st.current * 10) / 10} А
              {st.overload ? ` — больше автомата ${g.breaker} А!` : ''}. Кабель: {m(st.cable)} м.
            </p>
            <div className="btn-row">
              <button onClick={() => setSelection(st.points.length ? { kind: 'points', ids: st.points.map((p) => p.id) } : { kind: 'none' })}>Выделить точки</button>
              <button onClick={() => autoRouteGroup(id)}>Проложить трассу</button>
              {selPoints.length > 0 && <button onClick={() => assignGroup(selPoints, id)}>Добавить выбранные</button>}
              <button className="danger" onClick={() => deleteGroupAction(id)}>
                Удалить
              </button>
            </div>
          </div>
        );
      })}
      {ungrouped.length > 0 && (
        <p className="muted small">
          Без группы: {ungrouped.length} точ. —{' '}
          <button className="link-btn" onClick={() => setSelection({ kind: 'points', ids: ungrouped.map((p) => p.id) })}>
            выделить
          </button>
        </p>
      )}
      {v.groupOrder.length > 0 && <PanelSummary />}
      <div className="block-title">Итого по трассам (с запасом)</div>
      {totals.length === 0 ? (
        <p className="muted small">Трасс пока нет.</p>
      ) : (
        totals.map(({ s, len }) => (
          <div key={s} className="eng-total">
            <span className="sys-dot" style={{ background: SYSTEM_COLORS[s] }} />
            {SYSTEM_NAMES[s]}: <b>{m(len)} м</b>
          </div>
        ))
      )}
      <div className="block-title">Настройки</div>
      <div className="grid2">
        <LengthField label="Розетки" value={project.settings.engHeights.socket} unit={unit} min={0} onCommit={(socket) => setEng({ engHeights: { ...project.settings.engHeights, socket } })} />
        <LengthField
          label="Выключатели"
          value={project.settings.engHeights.switch}
          unit={unit}
          min={0}
          onCommit={(sw) =>
            setEng({
              engHeights: { ...project.settings.engHeights, switch: sw },
            })
          }
        />
        <LengthField
          label="Над столешницей"
          value={project.settings.engHeights.kitchenSocket}
          unit={unit}
          min={0}
          onCommit={(kitchenSocket) =>
            setEng({
              engHeights: { ...project.settings.engHeights, kitchenSocket },
            })
          }
        />
        <NumberField label="Запас длины" value={project.settings.routeReserve} suffix="%" onCommit={(routeReserve) => setEng({ routeReserve })} />
        <LengthField label="Трасса под потолком: от потолка" value={project.settings.routeCeilingGap} unit={unit} min={0} onCommit={(routeCeilingGap) => setEng({ routeCeilingGap })} />
        <LengthField label="Трасса в полу: от пола" value={project.settings.routeFloorLevel} unit={unit} min={0} onCommit={(routeFloorLevel) => setEng({ routeFloorLevel })} />
      </div>
    </div>
  );
}

const setEng = (p: Partial<ProjectSettings>) => setSettings(p);

/** Щиток: сколько модулей DIN-рейки и какой бокс; список групп — скопировать (в Strumo, Excel) или скачать CSV. */
function PanelSummary() {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const mods = panelModules(v);
  const rows = groupRows(v, project.settings);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(groupTableText(rows, '	'));
      flash('Таблица групп скопирована — вставьте в Excel, таблицу или заметки');
    } catch {
      flash('Не удалось скопировать — скачайте CSV');
    }
  };
  const download = () => {
    // BOM — чтобы Excel открыл кириллицу
    const blob = new Blob(['﻿' + groupTableText(rows, ';')], {
      type: 'text/csv;charset=utf-8',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${project.name || 'Щиток'} — группы.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <>
      <div className="block-title">Щиток: модули</div>
      <p className="small">
        Ввод (автомат 2P + реле напряжения) — {mods.input} мод., группы — {mods.groups} мод. (автомат — 1, дифавтомат — 2).
        <br />
        Всего <b>{mods.total} мод.</b> → бокс с запасом 20%: <b>на {mods.box} модулей</b>.
      </p>
      <div className="block-title">Список групп</div>
      <table className="groups-table">
        <thead>
          <tr>
            <th>№</th>
            <th>Группа</th>
            <th>Автомат</th>
            <th>УЗО</th>
            <th>Кабель</th>
            <th>кВт</th>
            <th>м</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.n}>
              <td>{r.n}</td>
              <td>{r.name}</td>
              <td>{r.breaker}</td>
              <td>{r.rcd}</td>
              <td>{r.cable}</td>
              <td>{String(r.power).replace('.', ',')}</td>
              <td>{String(r.length).replace('.', ',')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="btn-row">
        <button onClick={copy} title="Скопировать таблицу групп (вставляется в Excel, Google-таблицы, заметки)">
          ⧉ Копировать таблицу
        </button>
        <button onClick={download} title="Файл .csv — открывается в Excel">
          ⬇ Скачать CSV
        </button>
      </div>
      <p className="muted small">Детальную сборку щитка (модули, провода, наклейки) удобно делать в специальных программах — перенесите туда этот список.</p>
    </>
  );
}

/** Терморегулятор тёплого пола: его зоны — тип, площадь, мощность, шаг, контуры; привязать / отвязать зону. */
function ThermostatZones({ p }: { p: EngPoint }) {
  const v = getActiveVariant(useEditor((s) => s.project));
  const zones = Object.values(v.heating ?? {});
  const mine = zones.filter((z) => z.thermostatId === p.id);
  const free = zones.filter((z) => !z.thermostatId || !v.points[z.thermostatId]);
  const n2 = (x: number) => (Math.round(x * 100) / 100).toString().replace('.', ',');
  const total = mine.reduce((s, z) => s + heatLayout(v, z).power, 0);
  return (
    <div className="light-control">
      <div className="field-label">Тёплый пол{mine.length ? ` · ${mine.length} зон, ${Math.round(total)} Вт` : ''}</div>
      {!mine.length && <p className="muted small">Терморегулятор не управляет ни одной зоной.</p>}
      {mine.map((z) => {
        const L = heatLayout(v, z);
        const contours = z.kind === 'cable' ? L.paths.length : L.mats.length;
        return (
          <div key={z.id} className="heat-zone-card">
            <div className="light-link-row">
              <button className="link-btn" onClick={() => setSelection({ kind: 'heat', id: z.id })} title="Выбрать зону тёплого пола">
                {heatLabel(v, z)}
              </button>
              <button className="icon-btn" onClick={() => updateHeatZone(z.id, { thermostatId: undefined }, 'Терморегулятор зоны')} title="Отвязать зону от терморегулятора" aria-label="Отвязать зону">
                <Icon name="close" size={16} />
              </button>
            </div>
            <div className="muted small">
              {z.kind === 'cable' ? 'Кабель' : 'Мат'} · {n2(L.area.area / 1e6)} м² · {Math.round(L.power)} Вт ·{' '}
              {z.kind === 'cable' ? `шаг ${L.step} мм · ${n2(L.cableLength)} м · веток змейки ${contours}` : `полос мата ${contours} · ${n2(L.matArea)} м²`}
              {L.area.polys.length > 1 ? ` · участков ${L.area.polys.length}` : ''}
            </div>
          </div>
        );
      })}
      {free.length > 0 && (
        <label className="field">
          <span className="field-label">Добавить зону</span>
          <select value="" onChange={(e) => e.target.value && updateHeatZone(e.target.value, { thermostatId: p.id }, 'Терморегулятор зоны')}>
            <option value="">— выбрать —</option>
            {free.map((z) => (
              <option key={z.id} value={z.id}>
                {heatLabel(v, z)}
              </option>
            ))}
          </select>
        </label>
      )}
      {!zones.length && <p className="muted small">Зон тёплого пола нет — Инженерия → Тёплый пол.</p>}
    </div>
  );
}

/** Канализация: уклон и высота трубы у каждого слива (geometry/drainSlope.ts). */
function DrainSlope({ id }: { id: Id }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const r = v.routes[id];
  const pr = r ? drainProfile(v, r, project.settings) : null;
  if (!r || !pr) return null;
  const n1 = (x: number) => (Math.round(x * 10) / 10).toString().replace('.', ',');
  return (
    <div className="drain-slope">
      <OptNumberField
        label={`Уклон (рекомендуемый для Ø${pr.diameter} — ${n1(pr.rule.normal)} %, не меньше ${n1(pr.rule.min)} %)`}
        value={r.slope}
        suffix="%"
        decimals={1}
        placeholder={`${n1(pr.rule.normal)} — рекомендуемый`}
        onCommit={(slope) => updateRouteAction(id, { slope: slope === undefined ? undefined : Math.max(0, slope) }, 'Уклон канализации')}
      />
      <p className="muted small">
        {pr.riser === 'assumed' ? 'Стояк к трассе не привязан — считаем от начала трассы. ' : `Стояк — у ${pr.riser === 'start' ? 'начала' : 'конца'} трассы. `}
        Врезка в стояк на высоте {Math.round(pr.inlet)} мм (уровень трассы). Длина {m(pr.length)} м, перепад {Math.round(pr.drop)} мм.
      </p>
      {pr.points.length > 0 && (
        <table className="drain-table">
          <thead>
            <tr>
              <th>Слив</th>
              <th>От стояка</th>
              <th>Труба</th>
              <th>Слив</th>
            </tr>
          </thead>
          <tbody>
            {pr.points.map((q) => {
              const p = v.points[q.id];
              return (
                <tr key={q.id} className={q.ok ? '' : 'bad'}>
                  <td>
                    <button className="link-btn" onClick={() => setSelection({ kind: 'points', ids: [q.id] })}>
                      {p.appliance || p.label || pointType(p.type)?.name}
                    </button>
                  </td>
                  <td>{m(q.dist)} м</td>
                  <td>{Math.ceil(q.need)}</td>
                  <td>
                    {Math.round(q.height)} {q.ok ? '✓' : '✗ ниже'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="muted small">Высоты — от пола до центра трубы, мм. Слив прибора должен быть не ниже трубы в своём месте.</p>
    </div>
  );
}

/** Светильник: какие выключатели (и клавиши) им управляют; добавить — из ближних выключателей. */
function LightControl({ p }: { p: EngPoint }) {
  const v = getActiveVariant(useEditor((s) => s.project));
  const ctl = p.control ?? [];
  const near = switchesNear(v, p).filter((x) => !ctl.some((c) => c.switchId === x.sw.id));
  return (
    <div className="light-control">
      <div className="field-label">Управление</div>
      {!ctl.length && <p className="muted small">Не привязан к выключателю.</p>}
      {ctl.map((c) => {
        const sw = v.points[c.switchId];
        if (!sw) return null;
        const keys = switchKeys(sw);
        return (
          <div key={c.switchId} className="light-link-row">
            <button className="link-btn" onClick={() => setSelection({ kind: 'points', ids: [sw.id] })} title="Выбрать выключатель">
              {switchName(sw)}
            </button>
            {keys > 1 && (
              <select aria-label="Клавиша" value={c.key} onChange={(e) => linkLightsAction(sw.id, [p.id], Number(e.target.value))}>
                {Array.from({ length: keys }, (_, i) => (
                  <option key={i} value={i + 1}>
                    клавиша {i + 1}
                  </option>
                ))}
              </select>
            )}
            <button className="icon-btn" onClick={() => unlinkLightAction(p.id, sw.id)} title="Отвязать от выключателя" aria-label="Отвязать от выключателя">
              <Icon name="close" size={16} />
            </button>
          </div>
        );
      })}
      {near.length > 0 && (
        <label className="field">
          <span className="field-label">{ctl.length ? 'Ещё выключатель (проходной)' : 'Выключатель'}</span>
          <select value="" onChange={(e) => e.target.value && linkLightsAction(e.target.value, [p.id], 1)}>
            <option value="">— выбрать —</option>
            {near.map(({ sw, dist }) => (
              <option key={sw.id} value={sw.id}>
                {switchName(sw)} · {(dist / 1000).toFixed(1).replace('.', ',')} м
              </option>
            ))}
          </select>
        </label>
      )}
      {!near.length && !ctl.length && <p className="muted small">На плане нет выключателей — поставьте выключатель (Инженерия → Выключатели).</p>}
    </div>
  );
}

/** Выключатель: светильники по клавишам; привязать светильники комнаты. */
function SwitchLights({ p }: { p: EngPoint }) {
  const v = getActiveVariant(useEditor((s) => s.project));
  const keys = switchKeys(p);
  const [key, setKey] = useState(1);
  const all = lightsOf(v, p.id);
  const power = all.reduce((s, l) => s + (l.power ?? 0), 0);
  return (
    <div className="light-control">
      <div className="field-label">Управляет светом{all.length ? ` · ${all.length} шт., ${Math.round(power)} Вт` : ''}</div>
      {Array.from({ length: keys }, (_, i) => i + 1).map((k) => {
        const ls = lightsOf(v, p.id, k);
        return (
          <div key={k}>
            {keys > 1 && <div className="muted small">Клавиша {k}</div>}
            {!ls.length && <p className="muted small">Светильников нет.</p>}
            {ls.map((l) => (
              <div key={l.id} className="light-link-row">
                <button className="link-btn" onClick={() => setSelection({ kind: 'points', ids: [l.id] })} title="Выбрать светильник">
                  {l.label || pointType(l.type)?.name}
                </button>
                <button className="icon-btn" onClick={() => unlinkLightAction(l.id, p.id)} title="Отвязать светильник" aria-label="Отвязать светильник">
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))}
          </div>
        );
      })}
      <div className="btn-row">
        {keys > 1 && (
          <select aria-label="Клавиша для привязки" value={key} onChange={(e) => setKey(Number(e.target.value))}>
            {Array.from({ length: keys }, (_, i) => (
              <option key={i} value={i + 1}>
                клавиша {i + 1}
              </option>
            ))}
          </select>
        )}
        <button className="small-btn" onClick={() => linkRoomLights(p.id, key)} title="Все светильники этой комнаты, ещё не привязанные к выключателю">
          Привязать свет комнаты
        </button>
      </div>
      {p.type === 'switchPass' && <p className="muted small">Проходной выключатель работает в паре: привяжите те же светильники ко второму проходному.</p>}
    </div>
  );
}

/** Характеристики точки по её системе (ТЗ v2 §11): радиатор — размеры и подключение; вода и канализация — диаметр и прибор. */
function PointSpecs({ p }: { p: EngPoint }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const t = pointType(p.type);
  const sys = pointSystem(p);
  if (sys === 'heat' && t?.size) {
    const size = p.size ?? t.size;
    return (
      <>
        <div className="grid2">
          <LengthField label="Ширина прибора" value={size.width} unit={unit} min={100} onCommit={(width) => updatePointsAction([p.id], { size: { ...size, width } }, 'Ширина прибора')} />
          <LengthField label="Высота прибора" value={size.height} unit={unit} min={50} onCommit={(height) => updatePointsAction([p.id], { size: { ...size, height } }, 'Высота прибора')} />
        </div>
        {p.type === 'radiator' && (
          <label className="field">
            <span className="field-label">Подключение</span>
            <select value={p.connection ?? 'side'} onChange={(e) => updatePointsAction([p.id], { connection: e.target.value as EngPoint['connection'] }, 'Подключение радиатора')}>
              <option value="side">Боковое</option>
              <option value="bottom">Нижнее</option>
              <option value="diagonal">Диагональное</option>
            </select>
          </label>
        )}
        <p className="muted small">Высота от пола — низ прибора. Размеры и подключение — по паспорту прибора.</p>
      </>
    );
  }
  if (sys === 'cold' || sys === 'hot' || sys === 'drain') {
    return (
      <>
        <div className="grid2">
          <NumberField
            label="Диаметр"
            value={p.diameter ?? t?.diameter ?? 0}
            suffix="мм"
            decimals={0}
            min={0}
            onCommit={(diameter) => updatePointsAction([p.id], { diameter: diameter || undefined }, 'Диаметр трубы')}
          />
          <TextField label="Прибор" value={p.appliance ?? ''} onCommit={(appliance) => updatePointsAction([p.id], { appliance: appliance || undefined }, 'Прибор точки')} />
        </div>
        {sys === 'drain' && <p className="muted small">Уклон и высота трубы у этого слива — в свойствах трассы канализации (Ø50 — 3 %, Ø110 — 2 %).</p>}
      </>
    );
  }
  return null;
}

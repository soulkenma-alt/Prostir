// Панели инженерии: библиотека точек, свойства точки и трассы, параметры трассы, щиток (группы и автоматы).
import { fitRadiatorAction } from '../commands/radiatorActions';
import { radiatorIssue } from '../geometry/eng/radiatorPlace';
import { formPatch, setDeviceForm, setExit, setPort } from '../commands/pipeActions';
import { formsOf } from '../geometry/eng/deviceForms';
import { blocksOpening } from '../geometry/eng/pipes';
import { repathRoute } from '../commands/pipeActions';
import { DevicePipes } from './PipesPanel';
import { DeviceForms } from './DeviceForms';
import { connectionOf, connectionsFor, devicePorts, exitOf, hasPorts, toFloor } from '../geometry/eng/devicePorts';
import { isBox, pointBody } from '../model/pointLook';
import { BoxDoorFields } from './BoxDoorFields';
import { GoodsShopSection } from './PriceLinkFields';
import { useMemo, useState } from 'react';
import { keySuggestions, roomOfPoint } from '../geometry/eng/switchSuggest';
import { Icon } from './icons';
import { LayerAssign } from './LayersPanel';
import {
  addGroupAction,
  assignGroup,
  autoPointHeight,
  autoRouteGroup,
  deleteGroupAction,
  moveGroup,
  removeRouteVertex,
  deleteRouteSegment,
  reverseRoute,
  setRouteVertex,
  straightenRoute,
  setPointCornerDistance,
  setPointHeight,
  putInNiche,
  updateGroupAction,
  frameForAll,
  setPointFrame,
  setKeyLabel,
  updateBlockAction,
  updatePointsAction,
  linkLightsAction,
  linkRoomLights,
  moveKeyAction,
  setLampsAction,
  setLampShareAction,
  splitLightAction,
  unlinkLightAction,
  updateRouteAction,
} from '../commands/engActions';
import { groupRows, groupStats, groupTableText, panelModules, pointTieDims, routeLength, tieSides } from '../geometry/eng/eng';
import { BREAKERS, CABLES, GROUP_COLORS, POINT_CATALOG, RETURN_RING, SYSTEM_COLORS, SYSTEM_NAMES, pointType } from '../model/engCatalog';
import { pointPos, pointSystem, routePoints } from '../model/eng';
import { getActiveVariant } from '../model/factory';
import type { EngPoint, EngSystem, Id, ProjectSettings, RouteLevel, RouteShape } from '../model/types';
import { flash, setSelection, setSettings, toggleCatalog, useEditor } from '../store/editor';
import {
  canSplit,
  isControlled,
  isLight,
  isMasterKey,
  isPassKey,
  isSwitch,
  keyName,
  keyText,
  lampShare,
  lampsText,
  lightsOf,
  linkKeys,
  masterLights,
  targetName,
  targetsNear,
  switchesNear,
  switchKeys,
  switchName,
} from '../model/lightSwitch';
import { alignFree, centerInRoom, sameHeight, setWallDistance, spreadPoints } from '../commands/pointAlignActions';
import { wallDistances, type FreeSide } from '../geometry/eng/pointAlign';
import { nicheBehind, nicheNear } from '../model/pointNiche';
import { edgeName, pointBox, shownHeight, type HeightFrom } from '../model/pointSize';
import { cleanFrame, frameOf, pointFrame, socketsEditable, socketsOf } from '../model/socketBlock';
import { formatLength } from '../model/units';
import { FrameSizeFields, SocketBlockEditor } from './SocketBlock';
import { SegmentedControl } from './kit';
import { Check, LengthField, NumberField, OptNumberField, Section, SectionGroup, TextField } from './fields';
import { drainProfile } from '../geometry/eng/drainSlope';
import { heatLabel, heatLayout } from '../geometry/eng/heating';
import { updateHeatZone } from '../commands/heatActions';

/** Открыть каталог «Инженерия» на нужной вкладке. */
export function openEngCatalog(engTab: 'points' | 'groups' | 'routes'): void {
  useEditor.setState({ engTab });
  toggleCatalog('eng', true);
}

const ELECTRIC: EngSystem[] = ['power', 'light', 'climate'];
const m = (mm: number) => (Math.round(mm / 100) / 10).toString().replace('.', ',');

/** Параметры инструмента «Точки». */
export function PointToolPanel() {
  const tmpl = useEditor((s) => s.pointTemplate);
  const block = useEditor((s) => s.socketTemplate);
  const engFrame = useEditor((s) => s.project.settings.engFrame);
  const t = tmpl ? pointType(tmpl) : undefined;
  return (
    <div className="props">
      <p className="muted small">{t ? `Ставим: ${t.name}` : 'Выберите слева, что поставить.'}</p>
      {(tmpl === 'socketBlock' || tmpl === 'switchBlock') && (
        <SocketBlockEditor key={tmpl} value={{ type: tmpl, ...block[tmpl] }} onChange={(patch) => useEditor.setState({ socketTemplate: { ...block, [tmpl]: { ...block[tmpl], ...patch } } })} />
      )}
      {(tmpl === 'socketBlock' || tmpl === 'switchBlock') && (
        <FrameSizeFields
          p={{ type: tmpl, ...(engFrame ? { frame: engFrame } : {}), ...block[tmpl] }}
          onChange={(f) => useEditor.setState({ socketTemplate: { ...block, [tmpl]: { ...block[tmpl], frame: cleanFrame(tmpl, f) } } })}
        />
      )}
      {tmpl && <DeviceForms p={{ type: tmpl, ...block[tmpl] }} onPick={(id) => useEditor.setState({ socketTemplate: { ...block, [tmpl]: formPatch(tmpl, id) } })} />}
      <button className="wide" onClick={() => openEngCatalog('points')}>
        Выбрать другое…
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
      <>
        <label className="field">
          <span className="field-label">Что ведём</span>
          <select value={t.system} onChange={(e) => set({ system: e.target.value as EngSystem | 'auto' })}>
            <option value="auto">Как у первой точки</option>
            {(Object.keys(SYSTEM_NAMES) as EngSystem[]).map((s) => (
              <option key={s} value={s}>
                {SYSTEM_NAMES[s]}
              </option>
            ))}
          </select>
        </label>
        <ShapePicker shape={t.shape} onChange={(shape) => set({ shape })} />
        <LevelPicker level={t.level} height={t.levelHeight} onChange={(level, levelHeight) => set({ level, levelHeight })} />
        <p className="muted small">Щёлкайте по плану от точки к точке. Закончить — Enter или двойной щелчок, отменить — правая кнопка мыши.</p>
        {(t.system === 'auto' || ELECTRIC.includes(t.system)) && (
          <label className="field">
            <span className="field-label">Группа щитка</span>
            <select value={t.groupId ?? ''} onChange={(e) => set({ groupId: e.target.value || null })}>
              <option value="">по точкам</option>
              {v.groupOrder.map((id) => (
                <option key={id} value={id}>
                  {v.groups[id]?.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </>
      <button className="wide" onClick={() => openEngCatalog('routes')}>
        Проложить автоматически…
      </button>
    </div>
  );
}

function ShapePicker({ shape, onChange }: { shape: RouteShape | undefined; onChange: (s: RouteShape) => void }) {
  return (
    <div className="field">
      <span className="field-label">Линия на плане</span>
      <div className="segmented">
        <button aria-pressed={!!(shape !== 'curve')} className={shape !== 'curve' ? 'active' : ''} onClick={() => onChange('line')} title="Прямые участки от вершины к вершине">
          ╱ Линия
        </button>
        <button aria-pressed={!!(shape === 'curve')} className={shape === 'curve' ? 'active' : ''} onClick={() => onChange('curve')} title="Плавная кривая через вершины">
          ∿ Кривая
        </button>
      </div>
    </div>
  );
}

function LevelPicker({ level, height, onChange }: { level: RouteLevel; height?: number; onChange: (l: RouteLevel, h: number) => void }) {
  const unit = useEditor((s) => s.project.settings.unit);
  return (
    <div className="field">
      <label className="field">
        <span className="field-label">Высота</span>
        <select value={level} onChange={(e) => onChange(e.target.value as RouteLevel, height ?? 1000)}>
          <option value="ceiling">Под потолком</option>
          <option value="floor">В полу</option>
          <option value="custom">Своя…</option>
        </select>
      </label>
      {level === 'custom' && <LengthField label="Высота от пола" value={height ?? 1000} unit={unit} min={0} onCommit={(h) => onChange('custom', h)} />}
    </div>
  );
}

/** Свойства выбранных точек. */
export function PointProps({ ids }: { ids: Id[] }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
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
                    sockets: undefined,
                    socketsVertical: undefined,
                  },
                  'Тип точки',
                )
              }
            >
              {POINT_CATALOG.filter((c) => c.category === t?.category && (!c.hidden || c.type === p.type)).map((c) => (
                <option key={c.type} value={c.type}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <TextField optional label="Подпись (например «Плита 7 кВт»)" value={p.label ?? ''} onCommit={(label) => updatePointsAction([p.id], { label: label || undefined }, 'Подпись точки')} />
        </>
      )}
      {td && <PointPlace id={p.id} td={td} />}
      <PointAlign ids={ids} />
      {single && p.serves && v.furniture[p.serves.itemId] && (
        <p className="muted small">
          Подведено к «{v.furniture[p.serves.itemId].name}»{p.serves.own ? '. Место своё — за предметом не едет.' : ' — едет вместе с ним. Сдвинете сами — останется на месте.'}
        </p>
      )}
      <PointHeight ids={ids} niche={td?.niche ?? null} />
      <button className="small-btn" onClick={() => autoPointHeight(ids)} title="Программа поставит обычную для этого места высоту: над столешницей — 1100, над тумбой и комодом — выше их верха">
        Подобрать высоту
      </button>
      {single && socketsEditable(p) && <SocketBlockEditor key={`block-${p.id}`} value={p} onChange={(patch, label, from) => updateBlockAction(p.id, patch, from, label)} />}
      {single && pointFrame(p) && <FrameSizeFields p={p} onChange={(f) => setPointFrame(p.id, f)} onAll={frameForAll} />}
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
              <option value="">Без группы</option>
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
      {single && isControlled(p) && (isLight(p) || !!p.control?.length || Object.values(v.points).some((q) => isSwitch(q))) && <LightControl p={p} />}
      {single && isSwitch(p) && <SwitchLights p={p} />}
      {single && p.type === 'thermostat' && <ThermostatZones p={p} />}
      <SectionGroup key={ids.join(',')}>
        <Section title="Слой" summary={single ? (p.host ? 'на стене' : 'свободная точка') : undefined}>
          {single && !p.host && <p className="muted small">Свободная точка (потолок / пол). У стены точка встаёт на грань и едет вместе со стеной.</p>}
          <LayerAssign kind="points" ids={ids} />
        </Section>
        {single && <GoodsShopSection target="point" id={p.id} />}
      </SectionGroup>
    </div>
  );
}

/** Выровнять: светильник — расстояния до стен числом и центр комнаты; несколько точек — в ряд, равномерно, на одну высоту. */
function PointAlign({ ids }: { ids: Id[] }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const unit = project.settings.unit;
  const pts = ids.map((id) => v.points[id]).filter(Boolean);
  const free = pts.every((p) => !p.host);
  if (pts.length === 1) {
    const wd = free ? wallDistances(v, pts[0]) : null;
    if (!wd) return null;
    const f = (side: FreeSide, label: string) => <LengthField key={side} label={label} value={wd[side].d} unit={unit} min={0} onCommit={(d) => setWallDistance(ids[0], side, d)} />;
    return (
      <div className="field">
        <span className="field-label">Место — до стен, как на плане</span>
        <div className="grid2">
          {f('left', 'Слева')}
          {f('right', 'Справа')}
          {f('top', 'Сверху')}
          {f('bottom', 'Снизу')}
        </div>
        <button className="small-btn" onClick={() => centerInRoom(ids)}>
          По центру комнаты
        </button>
      </div>
    );
  }
  return (
    <div className="field">
      <span className="field-label">Выровнять (по первой выбранной)</span>
      <div className="btn-row">
        {free && <button onClick={() => alignFree(ids, 'y')}>В ряд ↔</button>}
        {free && <button onClick={() => alignFree(ids, 'x')}>В ряд ↕</button>}
        {!free && <button onClick={() => sameHeight(ids)}>На одну высоту</button>}
        {pts.length > 2 && <button onClick={() => spreadPoints(ids)}>Равные промежутки</button>}
        {free && <button onClick={() => centerInRoom(ids)}>По центру комнаты</button>}
      </div>
    </div>
  );
}

/** До какого края прибора меряют высоту — одна настройка на весь проект. */
export function HeightFromSwitch() {
  const from = useEditor((s) => s.project.settings.heightFrom) ?? 'bottom';
  const set = (heightFrom: HeightFrom) => setSettings({ heightFrom });
  return (
    <div className="segmented" role="group" aria-label="До какого края меряют высоту">
      <button aria-pressed={from === 'bottom'} className={from === 'bottom' ? 'active' : ''} onClick={() => set('bottom')} title="Во всём проекте: от пола до нижнего края прибора">
        До низа
      </button>
      <button aria-pressed={from === 'top'} className={from === 'top' ? 'active' : ''} onClick={() => set('top')} title="Во всём проекте: от пола до верхнего края прибора">
        До верха
      </button>
    </div>
  );
}

/** Высота точки: от пола до низа или верха; в нише — ещё от её дна и верха; задевает нишу — поставить внутрь. */
function PointHeight({ ids, niche }: { ids: Id[]; niche: NonNullable<ReturnType<typeof pointTieDims>>['niche'] }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const { unit, heightFrom: from } = project.settings;
  const pts = ids.map((id) => v.points[id]).filter(Boolean);
  const p = pts[0];
  if (pts.every((q) => pointType(q.type)?.symbol === 'riser')) return <p className="muted small">Стояк — от пола до потолка.</p>;
  const names = new Set(pts.map((q) => edgeName(q, from)));
  const box = pointBox(p);
  const near = pts.length === 1 ? nicheNear(v, p) : null;
  const issue = pts.length === 1 ? radiatorIssue(v, p) : null;
  return (
    <div className="field">
      <LengthField
        label={`Высота от пола до ${names.size === 1 ? [...names][0] : from === 'top' ? 'верха' : 'низа'}${pts.length === 1 && p.heightAuto ? ' (подобрана)' : ''}`}
        value={shownHeight(p, from)}
        unit={unit}
        min={0}
        onCommit={(h) => setPointHeight(ids, h)}
      />
      <HeightFromSwitch />
      {niche && niche.z0 > 1 && (
        <div className="grid2">
          <LengthField label="От низа ниши" value={p.height + box.lo - niche.z0} unit={unit} min={0} onCommit={(d) => setPointHeight(ids, niche.z0 + d, 'bottom')} />
          <LengthField label="До верха ниши" value={niche.z1 - p.height - box.hi} unit={unit} min={0} onCommit={(d) => setPointHeight(ids, niche.z1 - d, 'top')} />
        </div>
      )}
      {issue && (
        <>
          <p className="warn-text small">{issue.message}.</p>
          <button className="small-btn" onClick={() => fitRadiatorAction(p.id)} title="По середине окна или ниши, ниже подоконника, с воздухом снизу и сверху. Мала ниша — увеличится под прибор">
            {nicheBehind(v, p) ? 'Поставить в нишу под окном' : 'Поставить под окно'}
          </button>
        </>
      )}
      {near && !issue && (
        <button className="small-btn" onClick={() => putInNiche(p.id)}>
          Вставить в нишу
        </button>
      )}
    </div>
  );
}

/** Место на стене: от углов комнаты (в нише — от её краёв) до краёв прибора. */
function PointPlace({ id, td }: { id: Id; td: NonNullable<ReturnType<typeof pointTieDims>> }) {
  const project = useEditor((s) => s.project);
  const p = getActiveVariant(project).points[id];
  const unit = project.settings.unit;
  const plan = useEditor((s) => s.viewMode) === '2d';
  const rot = p && !plan ? (pointPos(getActiveVariant(project), p).rotation * Math.PI) / 180 : null;
  const side = tieSides(td, rot === null ? undefined : { x: -Math.sin(rot), y: Math.cos(rot) });
  const posts = p ? (socketsOf(p)?.length ?? 1) : 1;
  const framed = !!p && !!pointFrame(p);
  const what = framed ? 'края рамки' : 'края прибора';
  const word = td.niche ? 'края ниши' : 'угла';
  const fields = [
    <LengthField key="s" label={`От ${side.start} ${word}`} value={td.toStart - td.half} unit={unit} min={0} onCommit={(d) => setPointCornerDistance(id, 'start', d)} />,
    <LengthField key="e" label={`От ${side.end} ${word}`} value={td.toEnd - td.half} unit={unit} min={0} onCommit={(d) => setPointCornerDistance(id, 'end', d)} />,
  ];
  const near = side.startFirst ? td.toStart : td.toEnd;
  const step = p ? frameOf(p).step : 0;
  const half = ((posts - 1) / 2) * step;
  const row = Array.from({ length: posts }, (_, i) => near - half + i * step);
  return (
    <div className="field">
      <span className="field-label">
        {td.niche ? 'Место в нише' : 'Место на стене'} — до {what}
      </span>
      <div className="grid2">{side.startFirst ? fields : [...fields].reverse()}</div>
      <p className="muted small">
        {framed ? 'Рамка' : 'Прибор'} шириной {formatLength(td.half * 2, unit)}. {plan ? 'Лево и право — как на плане.' : 'Лево и право — если стоять лицом к стене.'}
      </p>
      {posts > 1 && p && (
        <details className="cab-more">
          <summary>Разметка под подрозетники</summary>
          <p className="muted small">
            {p.socketsVertical
              ? `Середины отверстий от пола: ${Array.from({ length: posts }, (_, i) => formatLength(p.height + half - i * step, unit)).join(', ')}.`
              : `Середины отверстий от ${side.startFirst ? side.start : side.end} ${word}: ${row.map((x) => formatLength(x, unit)).join(', ')}.`}
          </p>
        </details>
      )}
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
      {r.zone ? (
        <p>
          Площадь: <b>{(Math.round(((L.area ?? 0) / 1e6) * 100) / 100).toString().replace('.', ',')} м²</b>, периметр {m(L.plan)} м
        </p>
      ) : (
        <>
          <div className="eng-lengths">
            <div>
              Длина с запасом {project.settings.routeReserve}% <b>{m(L.total)} м</b>
            </div>
            <div className="muted small">
              По плану {m(L.plan)} м, вверх и вниз к приборам {m(L.vertical)} м
            </div>
          </div>
          <label className="field">
            <span className="field-label">Что ведём</span>
            <select value={r.system} onChange={(e) => updateRouteAction(id, { system: e.target.value as EngSystem }, 'Система трассы')}>
              {(Object.keys(SYSTEM_NAMES) as EngSystem[]).map((s) => (
                <option key={s} value={s}>
                  {SYSTEM_NAMES[s]}
                </option>
              ))}
            </select>
          </label>
          {(r.system === 'heat' || r.system === 'hot') && (
            <div className="field">
              <span className="field-label">Труба</span>
              <SegmentedControl
                label="Какая это труба"
                value={r.line ?? 'supply'}
                options={[
                  { value: 'supply', label: 'Подача' },
                  { value: 'return', label: 'Обратка' },
                ]}
                onChange={(x) => updateRouteAction(id, { line: x === 'return' ? 'return' : undefined }, 'Подача или обратка')}
              />
            </div>
          )}
          <LevelPicker level={r.level} height={r.levelHeight} onChange={(level, levelHeight) => updateRouteAction(id, { level, levelHeight }, 'Уровень трассы')} />
          {blocksOpening(v, r) && <p className="warn-text small">На этой высоте труба проходит через дверь или окно — выберите другую высоту или путь.</p>}
          {!r.closed && (
            <div className="field">
              <span className="field-label">Провести заново</span>
              <div className="btn-row">
                <button onClick={() => repathRoute(id, 'walls')}>Вдоль стен</button>
                <button onClick={() => repathRoute(id, 'flip')}>Другим углом</button>
                <button onClick={() => repathRoute(id, 'direct')}>Напрямик</button>
              </div>
            </div>
          )}
          {r.system === 'drain' && <DrainSlope id={id} />}
          {ELECTRIC.includes(r.system) && (
            <label className="field">
              <span className="field-label">Группа щитка</span>
              <select value={r.groupId ?? ''} onChange={(e) => updateRouteAction(id, { groupId: e.target.value || undefined }, 'Группа трассы')}>
                <option value="">Без группы</option>
                {v.groupOrder.map((g) => (
                  <option key={g} value={g}>
                    {v.groups[g]?.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      {vertex !== undefined && pts[vertex] && (
        <div className="grid2">
          <LengthField label={`Излом ${vertex + 1}: X`} value={pts[vertex].x} unit={unit} onCommit={(x) => setRouteVertex(id, vertex, { x, y: pts[vertex].y })} />
          <LengthField label="Y" value={-pts[vertex].y} unit={unit} onCommit={(y) => setRouteVertex(id, vertex, { x: pts[vertex].x, y: -y })} />
        </div>
      )}
      {vertex !== undefined && r.attach[vertex] && <p className="muted small">Излом привязан к прибору; зададите координаты — отвяжется.</p>}
      {segment !== undefined && pts[segment] && (
        <p className="small">
          Участок {segment + 1}: <b>{m(Math.hypot(pts[(segment + 1) % pts.length].x - pts[segment].x, pts[(segment + 1) % pts.length].y - pts[segment].y))} м</b> по плану
        </p>
      )}
      <p className="muted small">Тяните излом или участок. Новый излом — двойной щелчок по участку.</p>
      <div className="btn-row">
        {vertex !== undefined && <button onClick={() => removeRouteVertex(id, vertex)}>Удалить излом</button>}
        {segment !== undefined && !r.zone && (
          <button onClick={() => deleteRouteSegment(id, segment)} title={r.closed ? 'Кольцо разомкнётся в этом месте' : 'Трасса разделится на две'}>
            Удалить участок
          </button>
        )}
        {!r.zone && (
          <button onClick={() => reverseRoute(id)} title="Начало ↔ конец">
            Развернуть
          </button>
        )}
        {!r.closed && (
          <button onClick={() => straightenRoute(id)} title="Убрать изломы, не стоящие на точках: напрямую от точки к точке">
            Выпрямить
          </button>
        )}
      </div>
      <SectionGroup key={id}>
        <Section title="Подпись, вид, слой" summary={r.label || undefined}>
          <TextField label="Подпись" value={r.label ?? ''} onCommit={(label) => updateRouteAction(id, { label: label || undefined }, 'Подпись трассы')} />
          {!r.zone && <ShapePicker shape={r.shape} onChange={(shape) => updateRouteAction(id, { shape: shape === 'curve' ? 'curve' : undefined }, 'Вид трассы')} />}
          <LayerAssign kind="routes" ids={[id]} />
        </Section>
        {!r.zone && <GoodsShopSection target="route" id={id} />}
      </SectionGroup>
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
        <button onClick={() => addGroupAction(selPoints)}>{selPoints.length ? `+ Группа из выбранных: ${selPoints.length}` : '+ Группа'}</button>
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
              <button className="icon-btn" onClick={() => moveGroup(id, -1)} disabled={i === 0} title="Выше" aria-label="Группу выше">
                ↑
              </button>
              <button className="icon-btn" onClick={() => moveGroup(id, 1)} disabled={i === v.groupOrder.length - 1} title="Ниже" aria-label="Группу ниже">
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
                <span className="field-label">Кабель, мм²</span>
                <select value={g.cable} onChange={(e) => updateGroupAction(id, { cable: Number(e.target.value) }, 'Кабель')}>
                  {CABLES.map((c) => (
                    <option key={c} value={c}>
                      3×{c.toString().replace('.', ',')}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Защита от утечки (УЗО)</span>
                <select value={g.rcd} onChange={(e) => updateGroupAction(id, { rcd: Number(e.target.value) }, 'УЗО')}>
                  <option value={0}>Нет</option>
                  <option value={10}>10 мА</option>
                  <option value={30}>30 мА</option>
                  <option value={100}>100 мА</option>
                </select>
              </label>
            </div>
            <label className="field">
              <span className="field-label">Тип автомата</span>
              <select value={g.curve} onChange={(e) => updateGroupAction(id, { curve: e.target.value as 'B' | 'C' | 'D' }, 'Характеристика')}>
                <option value="B">B — свет, розетки</option>
                <option value="C">C — техника с мотором</option>
                <option value="D">D — мощные моторы</option>
              </select>
            </label>
            <div className="group-colors">
              {GROUP_COLORS.map((c) => (
                <button
                  aria-pressed={!!(g.color === c)}
                  key={c}
                  className={`color-dot ${g.color === c ? 'active' : ''}`}
                  style={{ background: c }}
                  aria-label={`Цвет группы ${GROUP_COLORS.indexOf(c) + 1}`}
                  title="Цвет группы на плане"
                  onClick={() => updateGroupAction(id, { color: c }, 'Цвет группы')}
                />
              ))}
            </div>
            <p className={`small ${st.overload ? 'warn-text' : 'muted'}`}>
              Подключено: {st.points.length}, мощность {(Math.round(st.power / 100) / 10).toString().replace('.', ',')} кВт ≈ {(Math.round(st.current * 10) / 10).toString().replace('.', ',')} А
              {st.overload ? ` — больше автомата ${g.breaker} А` : ''}. Кабель: {m(st.cable)} м.
            </p>
            <div className="btn-row">
              <button onClick={() => setSelection(st.points.length ? { kind: 'points', ids: st.points.map((p) => p.id) } : { kind: 'none' })}>Показать на плане</button>
              <button onClick={() => autoRouteGroup(id)}>Проложить кабель</button>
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
          Без группы осталось: {ungrouped.length}.{' '}
          <button className="link-btn" onClick={() => setSelection({ kind: 'points', ids: ungrouped.map((p) => p.id) })}>
            Показать на плане
          </button>
        </p>
      )}
      {v.groupOrder.length > 0 && <PanelSummary />}
      <div className="block-title">Длина труб и кабелей, с запасом</div>
      {totals.length === 0 ? (
        <p className="muted small">Пока ничего не проложено.</p>
      ) : (
        totals.map(({ s, len }) => (
          <div key={s} className="eng-total">
            <span className="sys-dot" style={{ background: SYSTEM_COLORS[s] }} />
            {SYSTEM_NAMES[s]}: <b>{m(len)} м</b>
          </div>
        ))
      )}
      <div className="block-title">Настройки</div>
      <p className="muted small">Высота новых розеток и выключателей — от пола до низа или верха рамки.</p>
      <HeightFromSwitch />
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
        <LengthField label="Под потолком: отступ вниз" value={project.settings.routeCeilingGap} unit={unit} min={0} onCommit={(routeCeilingGap) => setEng({ routeCeilingGap })} />
        <LengthField label="В полу: отступ от пола" value={project.settings.routeFloorLevel} unit={unit} min={0} onCommit={(routeFloorLevel) => setEng({ routeFloorLevel })} />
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
      <div className="block-title">Размер щитка</div>
      <p className="small">
        Нужен бокс <b>на {mods.box} модулей</b> — с запасом 20%.
        <br />
        <span className="muted">
          Занято {mods.total}: ввод с реле напряжения — {mods.input}, группы — {mods.groups}.
        </span>
      </p>
      <div className="block-title">Список групп</div>
      <div className="groups-scroll">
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
      </div>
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
        const contours = z.kind !== 'mat' ? L.paths.length : L.mats.length;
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
              {z.kind === 'cable' ? 'Кабель' : z.kind === 'mat' ? 'Мат' : 'Вода'} · {n2(L.area.area / 1e6)} м² · {Math.round(L.power || L.heat)} Вт ·{' '}
              {z.kind !== 'mat' ? `шаг ${L.step} мм · ${n2(L.cableLength)} м · веток змейки ${contours}` : `полос мата ${contours} · ${n2(L.matArea)} м²`}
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
        Врезка в стояк — низ трубы на высоте {Math.round(pr.inlet - pr.diameter / 2)} мм. Длина {m(pr.length)} м, перепад {Math.round(pr.drop)} мм.
      </p>
      {pr.points.length > 0 && (
        <table className="drain-table">
          <thead>
            <tr>
              <th>Слив</th>
              <th>От стояка</th>
              <th>Труба</th>
              <th>Вывод</th>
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
                  <td>{Math.ceil(q.need - pr.diameter / 2)}</td>
                  <td>
                    {Math.round(q.height - pr.diameter / 2)} {q.ok ? '✓' : '✗ ниже'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="muted small">Высоты — от пола до низа трубы, мм. Слив прибора должен быть не ниже трубы в своём месте.</p>
    </div>
  );
}

/** Светильник: какие выключатели и клавиши им управляют, сколько ламп на каждой; добавить — из ближних выключателей. */
function LightControl({ p }: { p: EngPoint }) {
  const v = getActiveVariant(useEditor((s) => s.project));
  const ctl = p.control ?? [];
  const near = switchesNear(v, p).filter((x) => linkKeys(x.sw).length && !ctl.some((c) => c.switchId === x.sw.id));
  // свободная клавиша привязанного выключателя — можно разделить лампы
  const more = canSplit(p)
    ? ctl.flatMap((c) => linkKeys(v.points[c.switchId] ?? p).flatMap((key) => (ctl.some((x) => x.switchId === c.switchId && x.key === key) ? [] : [{ sw: c.switchId, key }])))[0]
    : undefined;
  const split = ctl.some((c) => c.lamps);
  return (
    <div className="light-control">
      <div className="field-label">Управление</div>
      {canSplit(p) && <NumberField label="Ламп в светильнике" value={p.lamps ?? 1} suffix="шт." min={1} max={100} onCommit={(n) => setLampsAction(p.id, n)} />}
      {!ctl.length && <p className="muted small">Не привязан к выключателю.</p>}
      {ctl.map((c) => {
        const sw = v.points[c.switchId];
        if (!sw) return null;
        const keys = linkKeys(sw).filter((k) => k === c.key || !ctl.some((x) => x.switchId === c.switchId && x.key === k));
        return (
          <div key={`${c.switchId}-${c.key}`} className="light-link-row">
            <button className="link-btn" onClick={() => setSelection({ kind: 'points', ids: [sw.id] })} title="Выбрать выключатель">
              {switchName(sw)}
            </button>
            {keys.length > 1 ? (
              <select aria-label="Клавиша" value={c.key} onChange={(e) => moveKeyAction(p.id, sw.id, c.key, Number(e.target.value))}>
                {keys.map((k) => (
                  <option key={k} value={k}>
                    {keyName(sw, k)}
                  </option>
                ))}
              </select>
            ) : (
              switchKeys(sw) > 1 && <span className="muted small">{keyName(sw, c.key)}</span>
            )}
            <LampShare p={p} switchId={sw.id} k={c.key} />
            <button className="icon-btn" onClick={() => unlinkLightAction(p.id, sw.id, c.key)} title="Отвязать от клавиши" aria-label="Отвязать от клавиши">
              <Icon name="close" size={16} />
            </button>
          </div>
        );
      })}
      {more && (
        <button className="small-btn" onClick={() => splitLightAction(more.sw, p.id, more.key)} title="Каждая клавиша включает свою часть ламп">
          {split ? 'Ещё одна клавиша' : 'Разделить лампы между клавишами'}
        </button>
      )}
      {near.length > 0 && (
        <label className="field">
          <span className="field-label">{ctl.length ? 'Ещё выключатель (проходной)' : 'Выключатель'}</span>
          <select
            value=""
            onChange={(e) => {
              const sw = v.points[e.target.value];
              if (sw) linkLightsAction(sw.id, [p.id], linkKeys(sw)[0]);
            }}
          >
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

/** Сколько ламп включает клавиша: «− 3 из 5 ламп +»; светильник не разделён — ничего. */
function LampShare({ p, switchId, k }: { p: EngPoint; switchId: string; k: number }) {
  const n = lampShare(p, switchId, k);
  if (!n || !p.lamps) return null;
  const max = p.lamps - p.control!.filter((c) => c.switchId === switchId).length + 1;
  return (
    <span className="lamp-share">
      <button className="icon-btn" disabled={n <= 1} onClick={() => setLampShareAction(p.id, switchId, k, n - 1)} aria-label="Меньше ламп на клавише">
        −
      </button>
      {n} из {lampsText(p.lamps)}
      <button className="icon-btn" disabled={n >= max} onClick={() => setLampShareAction(p.id, switchId, k, n + 1)} aria-label="Больше ламп на клавише">
        +
      </button>
    </span>
  );
}

/** Мастер-клавиша: гасит весь свет; комнату можно исключить (например, ночник в детской). */
function MasterKey({ p }: { p: EngPoint }) {
  const v = getActiveVariant(useEditor((s) => s.project));
  const rooms = useMemo(() => {
    const out = new Map<string, { name: string; ids: string[] }>();
    for (const l of Object.values(v.points).filter(isLight)) {
      const r = roomOfPoint(v, l);
      const key = r?.key ?? '';
      if (!out.has(key)) out.set(key, { name: r?.displayName ?? 'Вне комнат', ids: [] });
      out.get(key)!.ids.push(l.id);
    }
    return [...out.values()];
  }, [v]);
  const skip = p.masterSkip ?? [];
  const off = masterLights(v, p).length;
  return (
    <>
      <p className="small">{off ? `Одним нажатием гасит весь свет: светильников — ${off}.` : 'Гасит весь свет. Светильников на плане пока нет — новые подключатся сами.'}</p>
      {rooms.length > 1 &&
        rooms.map((r) => (
          <Check
            key={r.ids[0]}
            label={`${r.name} · ${r.ids.length}`}
            checked={r.ids.some((id) => !skip.includes(id))}
            onChange={(on) => {
              const next = on ? skip.filter((id) => !r.ids.includes(id)) : [...new Set([...skip, ...r.ids])];
              updatePointsAction([p.id], { masterSkip: next.length ? next : undefined }, 'Что гасит мастер-выключатель');
            }}
          />
        ))}
      <p className="muted small">Обычно ставят у входной двери. В щите для него нужны контактор или реле — скажите электрику.</p>
    </>
  );
}

/** Выключатель: светильники и приборы по клавишам; привязать светильники комнаты. */
function SwitchLights({ p }: { p: EngPoint }) {
  const v = getActiveVariant(useEditor((s) => s.project));
  const keys = switchKeys(p);
  const free = linkKeys(p);
  const [picked, setKey] = useState(free[0] ?? 1);
  const key = free.includes(picked) ? picked : (free[0] ?? 1);
  const all = lightsOf(v, p.id);
  const suggest = useMemo(() => keySuggestions(v, p).map((x) => x.text), [v, p]);
  const power = all.reduce((s, l) => s + (l.power ?? 0), 0);
  const any = all.length > 0 || targetsNear(v, p).length > 0;
  return (
    <div className="light-control">
      <div className="field-label">
        {free.length ? 'Что включают клавиши' : 'Что гасит'}
        {all.length ? ` · ${all.length} шт., ${Math.round(power)} Вт` : ''}
      </div>
      {Array.from({ length: keys }, (_, i) => i + 1).map((k) => {
        if (isMasterKey(p, k))
          return (
            <div key={k}>
              {keys > 1 && <span className="field-label">{keyName(p, k).replace('клавиша', 'Клавиша')} — мастер</span>}
              <MasterKey p={p} />
            </div>
          );
        const ls = lightsOf(v, p.id, k);
        const near = targetsNear(v, p, k);
        const own = p.keyLabels ?? {};
        const auto = keyText(v, { ...p, keyLabels: undefined }, k);
        return (
          <div key={k}>
            <TextField
              optional
              label={keys > 1 ? `${keyName(p, k).replace('клавиша', 'Клавиша')} включает` : 'Что включает'}
              value={own[k] ?? ''}
              placeholder={auto || `${suggest[0]?.toLowerCase() ?? 'свет'}…`}
              suggest={suggest}
              onCommit={(text) => setKeyLabel(p.id, k, text)}
            />
            {ls.map((l) => (
              <div key={l.id} className="light-link-row">
                <button className="link-btn" onClick={() => setSelection({ kind: 'points', ids: [l.id] })} title="Показать на плане">
                  {targetName(l)}
                </button>
                <LampShare p={l} switchId={p.id} k={k} />
                <button className="icon-btn" onClick={() => unlinkLightAction(l.id, p.id, k)} title="Отвязать от клавиши" aria-label="Отвязать от клавиши">
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))}
            {near.length > 0 && (
              <select aria-label={`Привязать к: ${keyName(p, k)}`} value="" onChange={(e) => e.target.value && splitLightAction(p.id, e.target.value, k)}>
                <option value="">+ добавить с плана…</option>
                {near.map(({ p: q, dist }) => {
                  const other = q.control?.filter((c) => c.switchId === p.id).map((c) => c.key);
                  return (
                    <option key={q.id} value={q.id}>
                      {targetName(q)} · {other?.length ? `часть ламп (сейчас на клавише ${other.join(' и ')})` : `${(dist / 1000).toFixed(1).replace('.', ',')} м`}
                    </option>
                  );
                })}
              </select>
            )}
          </div>
        );
      })}
      {free.length > 0 && (
        <>
          <p className="muted small">
            {any
              ? `Выберите с плана или впишите сами — подпись видна у выключателя.${free.length > 1 ? ' Один светильник можно добавить к двум клавишам: лампы поделятся.' : ''}`
              : 'Впишите, что включает клавиша. Если на плане есть светильник, вытяжка или вентилятор, их можно привязать.'}
          </p>
          <div className="btn-row">
            {free.length > 1 && (
              <select aria-label="Клавиша для привязки" value={key} onChange={(e) => setKey(Number(e.target.value))}>
                {free.map((k) => (
                  <option key={k} value={k}>
                    {keyName(p, k)}
                  </option>
                ))}
              </select>
            )}
            <button className="small-btn" onClick={() => linkRoomLights(p.id, key)} title="Все светильники этой комнаты, ещё не привязанные к выключателю">
              Привязать свет комнаты
            </button>
          </div>
        </>
      )}
      {free.some((k) => isPassKey(p, k)) && <p className="muted small">Проходной выключатель работает в паре: привяжите те же светильники ко второму проходному.</p>}
    </div>
  );
}

/** Радиатор и полотенцесушитель: как подключён, с какой стороны, где в стене выводы (от пола и от угла). */
function PortFields({ p }: { p: EngPoint }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const unit = project.settings.unit;
  const rail = p.type === 'towelRail';
  const box = isBox(p.type);
  const kinds = connectionsFor(p.type);
  // у шкафа с выводами в ряд ввод — с другой стороны от «выхода»
  const side = p.portSide ?? 'right';
  const how = connectionOf(p);
  const td = pointTieDims(v, p);
  const a = (pointPos(v, p).rotation * Math.PI) / 180;
  const left = td && tieSides(td, { x: -Math.sin(a), y: Math.cos(a) }).startFirst ? 'start' : 'end';
  const [toLeft, toRight] = td ? (left === 'start' ? [td.toStart, td.toEnd] : [td.toEnd, td.toStart]) : [0, 0];
  const shownSide = box && how !== 'through' ? (side === 'left' ? 'right' : 'left') : side;
  const ports = devicePorts(p);
  const edge = td?.niche ? 'края ниши' : 'угла';
  const exit = exitOf(p);
  const blocked = td && exit !== 'side' && exit !== 'open' && ports.some((q) => toLeft + q.x < 15 || toRight - q.x < 15);
  return (
    <>
      {kinds.length > 0 && (
        <label className="field">
          <span className="field-label">Подключение</span>
          <select value={how} onChange={(e) => updatePointsAction([p.id], { connection: e.target.value as EngPoint['connection'], ports: undefined }, 'Подключение прибора')}>
            {kinds.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {kinds.length > 0 && (
        <div className="field">
          <span className="field-label">
            {ports[0]?.system === 'power' && ports.length === 1
              ? 'Кабель'
              : how === 'side' || exit === 'side' || exit === 'open'
                ? 'Выводы'
                : how === 'through'
                  ? 'Выход'
                  : box
                    ? 'Ввод'
                    : rail && how === 'bottom'
                      ? 'Обратка'
                      : how === 'bottom'
                        ? 'Выводы'
                        : how === 'center'
                          ? 'Обратка'
                          : 'Подача'}{' '}
            — лицом к стене
          </span>
          <SegmentedControl
            label="Сторона выводов"
            value={shownSide}
            options={[
              { value: 'left', label: 'Слева' },
              { value: 'right', label: 'Справа' },
            ]}
            onChange={(x) => updatePointsAction([p.id], { portSide: box && how !== 'through' ? (x === 'left' ? 'right' : 'left') : x, ports: undefined }, 'Сторона выводов')}
          />
        </div>
      )}
      {kinds.length > 0 && !box && how !== 'electric' && (
        <div className="field">
          <span className="field-label">Куда уходят трубы</span>
          <select value={exit ?? 'wall'} aria-label="Куда уходят трубы" onChange={(e) => setExit(p, e.target.value === 'wall' ? undefined : (e.target.value as EngPoint['exit']))}>
            <option value="wall">Назад, в стену за прибором</option>
            <option value="side">Вбок, в боковую стену</option>
            <option value="floor">Вниз, в пол</option>
            <option value="open">Открыто, прямо к стояку</option>
          </select>
          {exit === 'side' && (
            <p className="muted small">
              {p.sideAt ? 'Труба идёт вдоль стены до боковой стены. Другая стена — кнопками «Слева / Справа» выше.' : 'Боковой стены не видно: прибор стоит не на стене комнаты.'}
            </p>
          )}
          {exit === 'open' && <p className="muted small">Трубы идут по стене на высоте патрубков до самого стояка.</p>}
        </div>
      )}
      {td && exit === 'open' ? null : td ? (
        <table className="drain-table">
          <thead>
            <tr>
              <th>Вывод</th>
              <th>От пола</th>
              <th>{exit === 'side' ? 'Куда' : `От левого ${edge}`}</th>
            </tr>
          </thead>
          <tbody>
            {ports.map((q) => (
              <tr key={q.key}>
                <td>
                  <span className="sys-dot" style={{ background: SYSTEM_COLORS[q.system], ...(q.key === 'return' ? { outline: `2px solid ${RETURN_RING}` } : {}) }} aria-hidden="true" /> {q.name}
                </td>
                <td>
                  {toFloor(p) ? (
                    <span className="muted">в пол</span>
                  ) : (
                    <LengthField label="" ariaLabel={`${q.name}: от пола`} value={p.height + q.z} unit={unit} min={0} onCommit={(z) => setPort(p, q.key, { z: z - p.height })} />
                  )}
                </td>
                <td>
                  {exit === 'side' ? (
                    <span className="muted">{side === 'left' ? 'в левую стену' : 'в правую стену'}</span>
                  ) : (
                    <LengthField label="" ariaLabel={`${q.name}: от левого ${edge}`} value={toLeft + q.x} unit={unit} min={0} onCommit={(x) => setPort(p, q.key, { x: x - toLeft })} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted small">Поставьте прибор на стену — появятся места выводов.</p>
      )}
      {td && kinds.length > 0 && !box && !exit && <p className="muted small">Высота вывода другая, чем у патрубка, — труба идёт коленом: вбок, вверх или вниз и в стену.</p>}
      {p.ports && (
        <button className="link-btn" onClick={() => setPort(p, null)}>
          Вернуть обычные места
        </button>
      )}
      {td && <DevicePipes p={p} />}
      {blocked && <p className="warn-text small">Вывод не помещается до {edge} — выберите другую сторону или подключение, либо сдвиньте прибор.</p>}
    </>
  );
}

/** Характеристики точки по её системе (ТЗ v2 §11): радиатор — размеры и подключение; вода и канализация — диаметр и прибор. */
function PointSpecs({ p }: { p: EngPoint }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const v = getActiveVariant(useEditor((s) => s.project));
  const t = pointType(p.type);
  const sys = pointSystem(p);
  if ((sys === 'heat' && t?.size) || p.type === 'towelRail') {
    const b = pointBody(p)!;
    const size = p.size ?? t?.size ?? { width: b.w, height: b.h };
    return (
      <>
        <DeviceForms p={p} onPick={(id) => setDeviceForm(p, id)} />
        <div className="grid2">
          <LengthField label="Ширина прибора" value={size.width} unit={unit} min={100} onCommit={(width) => updatePointsAction([p.id], { size: { ...size, width } }, 'Ширина прибора')} />
          <LengthField label="Высота прибора" value={size.height} unit={unit} min={50} onCommit={(height) => updatePointsAction([p.id], { size: { ...size, height } }, 'Высота прибора')} />
        </div>
        {hasPorts(p.type) && <PortFields p={p} />}
        <p className="muted small">Размеры и подключение — по паспорту прибора. Лево и право у выводов — лицом к стене.</p>
      </>
    );
  }
  const box = isBox(p.type) || formsOf(p.type).length ? pointBody(p) : null;
  if (box) {
    const d = pointBody({ type: p.type, size: p.size, form: p.form })!.d;
    const size = { width: box.w, height: box.h, depth: d };
    const wall = p.host ? v.walls[p.host.wallId] : undefined;
    const into = p.recess !== undefined;
    return (
      <>
        <DeviceForms p={p} onPick={(id) => setDeviceForm(p, id)} />
        <div className="grid2">
          <LengthField label="Ширина" value={size.width} unit={unit} min={100} onCommit={(width) => updatePointsAction([p.id], { size: { ...size, width } }, 'Ширина шкафа')} />
          <LengthField label="Высота" value={size.height} unit={unit} min={100} onCommit={(height) => updatePointsAction([p.id], { size: { ...size, height } }, 'Высота шкафа')} />
        </div>
        <div className="grid2">
          <LengthField label="Глубина" value={d} unit={unit} min={30} onCommit={(depth) => updatePointsAction([p.id], { size: { ...size, depth } }, 'Глубина шкафа')} />
        </div>
        {isBox(p.type) && <BoxDoorFields p={p} />}
        {p.type === 'hatch' && !wall && !p.onBox && <p className="warn small">Люк стоит сам по себе — перетащите его к стене или к коробу.</p>}
        {wall && isBox(p.type) && p.type !== 'hatch' && (
          <div className="field">
            <span className="field-label">Как стоит</span>
            <SegmentedControl
              label="Как стоит шкаф"
              value={into ? 'in' : 'on'}
              options={[
                { value: 'in', label: 'В стене' },
                { value: 'on', label: 'На стене' },
              ]}
              onChange={(x) => updatePointsAction([p.id], { recess: x === 'in' ? 0 : undefined }, 'Шкаф в стене')}
            />
          </div>
        )}
        {wall && into && (
          <p className={p.recess! < d ? 'warn small' : 'muted small'}>
            {!p.recess
              ? `Стена слишком тонкая — ${p.type === 'hatch' ? 'люк' : 'шкаф'} остался на стене.`
              : p.recess < d
                ? `Стена ${wall.thickness} мм: шкаф входит на ${p.recess} мм и выступает на ${d - p.recess} мм.`
                : `Корпус целиком в стене (${wall.thickness} мм), снаружи рамка с дверцей.`}
            {wall.kind === 'bearing' ? ' Стена несущая: выемку под шкаф нужно согласовать.' : ''}
            {p.type === 'gasBox' ? ' Место газового шкафа согласуйте с газовой службой.' : ''}
          </p>
        )}
        {hasPorts(p.type) && <PortFields p={p} />}
        <p className="muted small">Обычные размеры и выводы, точные — по паспорту. Лево и право у выводов — лицом к стене.</p>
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
        <DevicePipes p={p} />
        {sys === 'drain' && <p className="muted small">Уклон и высота трубы у этого слива — в свойствах трассы канализации (Ø50 — 3 %, Ø110 — 2 %).</p>}
      </>
    );
  }
  return <DevicePipes p={p} />;
}

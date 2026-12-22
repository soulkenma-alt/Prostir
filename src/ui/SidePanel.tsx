import { HeightFromSwitch } from './EngPanels';
import { SystemLayers } from './LayersPanel';
import { jointAt, wallStops } from '../geometry/walls/wallJoint';
import { slideJointAction } from '../commands/actions';
import { WindowFillSection } from './WindowFill';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { MaterialProps } from './FinishPanels';
import { FinishProperties } from './FinishProps';
import { openElevation } from './workspace';
import { isPhone, sheetGrab } from './sheet';
import { DimModeButtons } from './Overlays';
import {
  changeWallAngle,
  changeRunLength,
  changeWallLength,
  changeWallStep,
  addParallelWallAction,
  clearRelationAction,
  makeRelationAction,
  alignToLineAction,
  setRoomAngleAction,
  toggleLengthLock,
  setCornerAngleAction,
  squareCornerAction,
  deleteSharedWall,
  detachSelected,
  shiftWalls,
  flipSelection,
  moveNodeTo,
  toggleCornerLock,
  splitWall,
  updateSelectedWalls,
  setWallKindAction,
} from '../commands/actions';
import { dist } from '../geometry/vec';
import { corners } from '../geometry/walls/corners';
import { getActiveVariant } from '../model/factory';
import { formatLength, formatLengthWithUnit } from '../model/units';
import { stepNeighbor, wallAngleDeg, type WallAnchor } from '../model/ops';
import { partnersOf } from '../geometry/walls/pairs';
import { angleBetween, cornerWalls, roomAngleAt, type CornerTurn } from '../model/wallConstraints';
import { getDerived } from '../geometry/derived';
import { straightRuns } from '../geometry/walls/runs';
import { defaultLineMove, lineGap, type LineOptions } from '../model/wallLine';
import type { Id, LengthUnit, WallKind } from '../model/types';
import { commitUnderlay, setLayer, setPanelCollapsed, setPanelWidth, setProjectName, setSelection, setSettings, useEditor, type ToolId } from '../store/editor';
import { PanelFooter, PanelHeader, toolMode } from './PanelFrame';
import { switchTool } from '../tools';
import { Check, LengthField, NumberField, Section, SectionGroup, TextField } from './fields';
import { loadUnderlay, removeUnderlay } from './fileActions';
import { KitchenBuildPanel } from './furniture/KitchenBuildPanel';
import { BoxProps, BoxTemplatePanel, OpeningProps, OpeningTemplatePanel } from './Stage2Panels';
import { FurnitureDraftPanel, FurnitureProps, KitchenPanel } from './furniture/FurniturePanels';
import { RoomProps, RoomsList } from './RoomPanels';
import { CountertopProps, CountertopToolPanel } from './furniture/CountertopPanels';
import { PointProps, PointToolPanel, RouteProps, RouteToolPanel } from './EngPanels';
import { HeatProps, HeatToolPanel } from './HeatPanels';
import { offerApplyDefaultThickness } from '../commands/roomActions';
import { catalogCoversPlan, layoutFit, panelWidth, PHONE_MAX, useWindowWidth } from './layoutFit';
import { PANEL_MAX_W, PANEL_MIN_W } from '../store/uiPrefs';
import { Icon } from './icons';

/**
 * Правая панель: сверху — что это и в каком режиме (ничего не выбрано / инструмент / новый объект /
 * редактирование / несколько), посередине — настройки (прокрутка), внизу — действия с объектом.
 */
export function SidePanel() {
  const panelOpen = useEditor((s) => s.panelOpen);
  const collapsed = useEditor((s) => s.panelCollapsed);
  const tool = useEditor((s) => s.tool);
  const selection = useEditor((s) => s.selection);
  const panelWide = useEditor((s) => s.panelWide);
  const userW = useEditor((s) => s.panelUserWidth);
  const isTool = useEditor(toolMode);
  const sheet = useEditor((s) => s.sheet);
  const catalogOpen = useEditor((s) => !!s.catalog);
  const win = useWindowWidth();
  // планшет: плану не хватает места рядом с панелью (широкая схема шкафа) — панель поверх правого края плана
  const docked = layoutFit(win, 0, panelWidth(win, panelWide, userW)).panelDocked;
  // планшет: открытый каталог закрывает план — панель свойств пока не показываем (иначе от плана остаётся полоска)
  const catalogPinned = useEditor((s) => s.catalogPinned);
  const catalogWidth = useEditor((s) => s.catalogWidth);
  const coveredByCatalog = catalogOpen && win > PHONE_MAX && catalogCoversPlan(win, catalogPinned, catalogWidth, panelWidth(win, panelWide, userW));
  useEditor((s) => s.project); // перерисовка при изменениях модели
  // телефон: поле ввода в панели — панель на весь экран и поле над клавиатурой
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      if (!isPhone() || !el.matches?.('input:not([type=checkbox]):not([type=range]), textarea, select') || !el.closest('.side-panel, .catalog')) return;
      if (useEditor.getState().sheet !== 'full') useEditor.setState({ sheet: 'full' });
      window.setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
    };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, []);
  // на телефоне панель — выдвижная снизу, «свёрнутой» вбок не бывает
  if (collapsed && !isPhone()) {
    return (
      <aside className="side-panel collapsed">
        <button className="panel-expand" onClick={() => setPanelCollapsed(false)} title="Показать панель свойств">
          <Icon name="expandPanel" size={18} /> <span>Свойства</span>
        </button>
      </aside>
    );
  }
  return (
    <aside
      className={`side-panel ${panelOpen ? 'open sheet-' + sheet : selection.kind !== 'none' || isTool ? 'sheet-peek' : 'sheet-none'} ${catalogOpen ? 'under-catalog' : ''} ${panelWide ? 'wide' : ''} ${docked ? '' : 'floating'} ${coveredByCatalog ? 'hidden-by-catalog' : ''}`}
      style={win > PHONE_MAX ? ({ '--panel-w': `${panelWidth(win, panelWide, userW)}px` } as CSSProperties) : undefined}
    >
      {win > PHONE_MAX && <PanelResize width={panelWidth(win, panelWide, userW)} />}
      <div className="sheet-grab" {...sheetGrab()}>
        <div className="sheet-handle" title="Провести вверх — больше, вниз — свернуть">
          <span />
        </div>
        <PanelHeader />
      </div>
      <div className="panel-scroll">
        {isTool && <ToolOptions tool={tool} />}
        {/* в режиме добавления панель — только про новый предмет; у инструмента выбранное — ниже, своим блоком */}
        {!isTool && (
          <div className="panel-block">
            <Properties />
          </div>
        )}
      </div>
      <PanelFooter />
    </aside>
  );
}

/** Край панели свойств: перетащить — своя ширина (помнит браузер), двойной клик — по ширине окна. */
function PanelResize({ width }: { width: number }) {
  const start = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX;
    let last = width;
    const move = (ev: PointerEvent) => {
      last = Math.round(Math.min(PANEL_MAX_W, Math.max(PANEL_MIN_W, width - (ev.clientX - x0))));
      setPanelWidth(last, false);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setPanelWidth(last);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    // палец ушёл в жест браузера / окно потеряло указатель — завершить так же, иначе край «залипает» за указателем
    window.addEventListener('pointercancel', up);
  };
  return (
    <div
      className="panel-resize"
      onPointerDown={start}
      onDoubleClick={() => setPanelWidth(0)}
      title="Ширина панели: перетащите край; двойной щелчок — как было"
      role="separator"
      aria-orientation="vertical"
      aria-label="Ширина панели свойств"
    />
  );
}

/** Параметры активного инструмента (что именно будет нарисовано/поставлено). */
function ToolOptions({ tool }: { tool: ToolId }) {
  const building = useEditor((s) => !!s.kitchenBuild);
  let body: ReactNode = null;
  if (tool === 'wall' || tool === 'rect') body = <NewWallOptions />;
  else if (tool === 'opening') body = <OpeningTemplatePanel />;
  else if (tool === 'kitchen')
    body = building ? (
      <KitchenBuildPanel />
    ) : (
      <>
        <KitchenPanel />
        <FurnitureDraftPanel />
      </>
    );
  else if (tool === 'box') body = <BoxTemplatePanel />;
  else if (tool === 'countertop') body = <CountertopToolPanel />;
  else if (tool === 'point') body = <PointToolPanel />;
  else if (tool === 'route') body = <RouteToolPanel />;
  else if (tool === 'heat') body = <HeatToolPanel />;
  else if (tool === 'furniture') body = <FurnitureDraftPanel />;
  if (!body) return null;
  return <div className="panel-block tool-options">{body}</div>;
}

function NewWallOptions() {
  const newWall = useEditor((s) => s.newWall);
  const st = useEditor((s) => s.project.settings);
  const setKind = (kind: WallKind) => useEditor.setState({ newWall: { kind, thickness: st.defaultThickness[kind] } });
  // «Граница» — отдельный инструмент (Планировка → Граница), не тип стены
  if (newWall.kind === 'virtual')
    return (
      <div className="props">
        <div className="segmented wrap">
          <button aria-pressed={!!!newWall.zone} className={!newWall.zone ? 'active' : ''} onClick={() => useEditor.setState({ newWall: { ...newWall, zone: false } })}>
            Граница комнат
          </button>
          <button aria-pressed={!!newWall.zone} className={newWall.zone ? 'active' : ''} onClick={() => useEditor.setState({ newWall: { ...newWall, zone: true } })}>
            Граница зоны
          </button>
        </div>
        <p className="muted small">
          {newWall.zone
            ? 'Делит комнату на зоны (кухонная и гостиная в кухне-вітальні): комната остаётся одной, у зон свои названия и площади. На плане — частый пунктир.'
            : 'Граница без толщины: делит пространство на комнаты (передпокій / коридор, ниша-гардеробна). На плане — пунктир.'}
        </p>
      </div>
    );
  return (
    <div className="props">
      <div className="segmented wrap">
        {(['bearing', 'partition'] as WallKind[]).map((k) => (
          <button aria-pressed={!!(newWall.kind === k)} key={k} className={newWall.kind === k ? 'active' : ''} onClick={() => setKind(k)}>
            {KIND_NAMES[k]}
          </button>
        ))}
      </div>
      <LengthField label="Толщина новой стены" value={newWall.thickness} unit={st.unit} min={10} onCommit={(thickness) => useEditor.setState({ newWall: { ...newWall, thickness } })} />
    </div>
  );
}

function Properties() {
  const selection = useEditor((s) => s.selection);
  const finish = useEditor((s) => s.workspace === 'finish');
  if (finish) return <FinishProperties />;
  if (selection.kind === 'walls') return <WallProps ids={selection.ids} />;
  if (selection.kind === 'node') return <NodeProps id={selection.id} />;
  if (selection.kind === 'room') return <RoomProps />;
  if (selection.kind === 'opening') return <OpeningProps id={selection.id} />;
  if (selection.kind === 'furniture') return <FurnitureProps ids={selection.ids} />;
  if (selection.kind === 'box') return <BoxProps ids={selection.ids} />;
  if (selection.kind === 'countertop') return <CountertopProps id={selection.id} />;
  if (selection.kind === 'points') return <PointProps ids={selection.ids} />;
  if (selection.kind === 'route') return <RouteProps id={selection.id} vertex={selection.vertex} segment={selection.segment} />;
  if (selection.kind === 'heat') return <HeatProps id={selection.id} />;
  if (selection.kind === 'material') return <MaterialProps id={selection.id} />;
  return <RoomsList />;
}

const KIND_NAMES: Record<WallKind, string> = { bearing: 'Несущая', partition: 'Перегородка', virtual: 'Граница (без стены)' };

function WallProps({ ids }: { ids: Id[] }) {
  const project = useEditor((s) => s.project);
  const fillOpen = useEditor((s) => s.fillOpen);
  const v = getActiveVariant(project);
  const unit = project.settings.unit;
  const walls = ids.map((id) => v.walls[id]).filter(Boolean);
  if (walls.length === 0) return null;
  const first = walls[0];
  const same = <K extends keyof typeof first>(k: K) => walls.every((w) => w[k] === first[k]);
  const single = walls.length === 1;
  const length = single ? dist(v.nodes[first.startNodeId], v.nodes[first.endNodeId]) : 0;
  // условная граница — не стена: без типа, толщины, высоты и опорной линии
  const boundary = walls.some((w) => w.kind === 'virtual');
  const kinds = new Set(walls.map((w) => (w.demolish ? 'demolish' : w.kind)));
  const kindValue = kinds.size === 1 ? [...kinds][0] : '';

  // часть разделённой стены: длина двигает место разделения
  const jointNodes = single ? [first.startNodeId, first.endNodeId].filter((n) => jointAt(v, n)) : [];
  const lengthField = single && (
    <>
      {!boundary && <RunLengths id={first.id} />}
      <LengthField
        label={!boundary && straightRuns(v, getDerived(v), first.id).length ? 'Длина этой части — наружная (по опорной линии)' : 'Длина (по опорной линии)'}
        value={length}
        unit={unit}
        onCommit={(mm) => changeWallLength(first.id, mm)}
      />
      {jointNodes.length ? jointNodes.map((n) => <JointPlace key={n} id={n} />) : <AnchorPicker />}
    </>
  );
  return (
    <div className="props">
      {single && !boundary && (
        <button onClick={() => openElevation(first.id)} title="Вид на эту стену изнутри помещения: мебель, проёмы, розетки — с высотами">
          ▭ Развёртка стены
        </button>
      )}
      {boundary && (
        <p className="muted small">
          {walls.every((w) => w.kind === 'virtual') ? 'Условная граница' : 'Среди выбранных есть условная граница'} — не стена: без толщины и проёмов, делит пространство на комнаты или комнату на
          зоны. Рисуется инструментом «Граница» (Планировка).
        </p>
      )}
      {boundary && walls.every((w) => w.kind === 'virtual') && (
        <div className="segmented wrap">
          <button aria-pressed={!!walls.every((w) => !w.zone)} className={walls.every((w) => !w.zone) ? 'active' : ''} onClick={() => updateSelectedWalls(ids, { zone: false }, 'Граница комнат')}>
            Делит на комнаты
          </button>
          <button aria-pressed={!!walls.every((w) => w.zone)} className={walls.every((w) => w.zone) ? 'active' : ''} onClick={() => updateSelectedWalls(ids, { zone: true }, 'Граница зоны')}>
            Делит на зоны
          </button>
        </div>
      )}
      {/* основные параметры (ТЗ «Регрессии» §13.3): тип, длина, толщина, высота */}
      {!boundary && (
        <label className="field">
          <span className="field-label">Тип</span>
          <select
            value={kindValue}
            onChange={(e) => {
              const kind = e.target.value as WallKind | 'demolish';
              if (kind === 'demolish' || walls.some((w) => w.demolish)) setWallKindAction(ids, kind);
              else updateSelectedWalls(ids, { kind, thickness: project.settings.defaultThickness[kind] }, 'Тип стены');
            }}
          >
            {!kindValue && <option value="">—</option>}
            <option value="bearing">{KIND_NAMES.bearing}</option>
            <option value="partition">{KIND_NAMES.partition}</option>
            <option value="demolish">Демонтаж{same('kind') && first.demolish ? ` (была: ${KIND_NAMES[first.kind].toLowerCase()})` : ''}</option>
          </select>
        </label>
      )}
      {walls.some((w) => w.demolish) && (
        <p className="muted small">
          Под демонтаж: на плане — штрих с крестами, комнаты по обе стороны считаются одной, в 3D и проверках стены нет. Вернуть — выберите тип «Несущая» или «Перегородка».
        </p>
      )}
      {lengthField}
      {!boundary && (
        <div className="dim-fields">
          <LengthField label="Толщина" value={same('thickness') ? first.thickness : 0} unit={unit} min={10} onCommit={(mm) => updateSelectedWalls(ids, { thickness: mm }, 'Толщина стены')} />
          <LengthField label="Высота" value={same('height') ? first.height : 0} unit={unit} onCommit={(mm) => updateSelectedWalls(ids, { height: mm }, 'Высота стены')} />
        </div>
      )}

      <SectionGroup key={`${ids.join(',')}:${fillOpen}`} initial={fillOpen && !boundary ? 'fill' : null}>
        <Section title="Геометрия" summary={single ? `направление ${Math.round(wallAngleDeg(v, first.id))}°` : undefined}>
          {single && <NumberField label="Направление стены (0° — вправо, 90° — вверх)" value={wallAngleDeg(v, first.id)} suffix="°" onCommit={(deg) => changeWallAngle(first.id, deg)} />}
          {single && !boundary && <RoomAngles id={first.id} />}
          {single && !boundary && <StepPicker id={first.id} />}
          {!boundary && (
            <>
              <label className="field">
                <span className="field-label">Опорная линия</span>
                <select
                  value={same('alignment') ? (first.alignment === 'center' ? 'center' : 'face') : ''}
                  onChange={(e) => updateSelectedWalls(ids, { alignment: e.target.value === 'center' ? 'center' : 'right' }, 'Опорная линия')}
                >
                  {!same('alignment') && <option value="">—</option>}
                  <option value="face">По грани</option>
                  <option value="center">По оси</option>
                </select>
              </label>
              <div className="btn-row">
                <button onClick={() => flipSelection()} title="Толщина уйдёт на другую сторону опорной линии">
                  ⇄ Перевернуть сторону (F)
                </button>
              </div>
            </>
          )}
          {single && (
            <div className="btn-row">
              <button onClick={() => splitWall(first.id)}>Разделить пополам</button>
              <button onClick={() => switchTool('split')}>Разделить в точке…</button>
            </div>
          )}
        </Section>
        <Section title="Перенос">
          <MoveControls ids={ids} />
          {single && !boundary && <ParallelWall id={first.id} />}
        </Section>
        {!boundary && (single || walls.length === 2) && (
          <Section title="Соединения" summary={single && partnersOf(v, first.id).length ? 'общая стена с соседней комнатой' : undefined}>
            {single && <PairInfo id={first.id} />}
            {walls.length === 2 && <TwoWalls a={ids[0]} b={ids[1]} />}
            {single && !partnersOf(v, first.id).length && <p className="muted small">Наложенной стены соседней комнаты нет. Выберите две стены (Shift) — угол между ними и связь ∥ / ⊥.</p>}
          </Section>
        )}
        {single && !boundary && (
          <Section title="Ограничения" summary={[first.lockLength ? 'длина закреплена' : '', first.rel ? (first.rel.kind === 'parallel' ? '∥' : '⊥') : ''].filter(Boolean).join(' · ') || 'нет'}>
            <Check label="Закрепить длину" checked={!!first.lockLength} onChange={() => toggleLengthLock(first.id)} />
            <RelationInfo id={first.id} />
          </Section>
        )}
        {!boundary && <WindowFillSection ids={ids} />}
      </SectionGroup>
    </div>
  );
}

/** Сторона комнаты по прямой из нескольких стен (на плане — одна длина): общая длина числом. */
function RunLengths({ id }: { id: Id }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const runs = straightRuns(v, getDerived(v), id);
  return (
    <>
      {runs.map((r, i) => (
        <LengthField
          key={i}
          label={`Длина внутренняя — вся стена в «${r.room}» (частей: ${r.walls.length})`}
          value={r.length}
          unit={project.settings.unit}
          onCommit={(mm) => changeRunLength(id, i, mm)}
        />
      ))}
    </>
  );
}

/** Внутренние углы комнаты у концов стены A и B (правка поворачивает эту стену вокруг конца). */
function RoomAngles({ id }: { id: Id }) {
  const v = getActiveVariant(useEditor((s) => s.project));
  const w = v.walls[id];
  if (!w) return null;
  const ends = [
    { t: 'A', node: w.startNodeId },
    { t: 'B', node: w.endNodeId },
  ]
    .map((e) => ({ ...e, a: roomAngleAt(v, id, e.node) }))
    .filter((e) => e.a);
  if (ends.length === 0) return null;
  return (
    <>
      {ends.map((e) => (
        <NumberField key={e.t} label={`Угол комнаты «${e.a!.room}» у ${e.t}`} value={Math.round(e.a!.deg * 100) / 100} suffix="°" onCommit={(deg) => setRoomAngleAction(id, e.node, deg)} />
      ))}
    </>
  );
}

/** Стена закреплена параллельно / перпендикулярно другой. */
function RelationInfo({ id }: { id: Id }) {
  const v = getActiveVariant(useEditor((s) => s.project));
  const w = v.walls[id];
  if (!w?.rel || !v.walls[w.rel.to]) return null;
  return (
    <div className="kv">
      <span>{w.rel.kind === 'parallel' ? '∥ Закреплена параллельно другой стене' : '⊥ Закреплена перпендикулярно другой стене'}</span>
      <button className="link-btn" onClick={() => setSelection({ kind: 'walls', ids: [w.rel!.to] })}>
        показать
      </button>
      <button className="link-btn" onClick={() => clearRelationAction(id)}>
        снять
      </button>
    </div>
  );
}

/** Две выбранные стены: угол между ними, сделать параллельными / перпендикулярными (поворачивается вторая). */
function TwoWalls({ a, b }: { a: Id; b: Id }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const v = getActiveVariant(useEditor((s) => s.project));
  const [face, setFace] = useState<LineOptions['face']>('outer');
  const [own, setMove] = useState<LineOptions['move'] | null>(null);
  const ang = angleBetween(v, a, b);
  if (ang === null) return null;
  const move = own ?? defaultLineMove(v, a, b);
  const gap = lineGap(v, a, b, face);
  return (
    <div className="field">
      <div className="kv">
        <span>Угол между стенами</span>
        <b>{Math.round(ang * 100) / 100}°</b>
      </div>
      <AnchorPicker />
      <div className="btn-row">
        <button onClick={() => makeRelationAction(a, b, 'parallel')} title="Вторая выбранная стена повернётся и будет держаться параллельно первой">
          ∥ Параллельно
        </button>
        <button onClick={() => makeRelationAction(a, b, 'perp')} title="Вторая выбранная стена повернётся и будет держаться перпендикулярно первой">
          ⊥ Перпендикулярно
        </button>
      </div>
      <p className="muted small">Поворачивается вторая выбранная стена (вокруг точки «от A / от центра / от B»), закрепление держится при правке.</p>
      <div className="kv">
        <span>В одну линию</span>
        <b>{gap === null ? 'не параллельны' : gap < 0.5 ? 'уже на линии' : `сдвиг ${formatLengthWithUnit(gap, unit)}`}</b>
      </div>
      <div className="segmented" role="group" aria-label="По каким граням">
        <button className={face === 'outer' ? 'active' : ''} aria-pressed={face === 'outer'} onClick={() => setFace('outer')}>
          Снаружи
        </button>
        <button className={face === 'inner' ? 'active' : ''} aria-pressed={face === 'inner'} onClick={() => setFace('inner')}>
          Изнутри
        </button>
      </div>
      <div className="segmented" role="group" aria-label="Что двигать">
        <button className={move === 'room' ? 'active' : ''} aria-pressed={move === 'room'} onClick={() => setMove('room')}>
          Вся комната
        </button>
        <button className={move === 'wall' ? 'active' : ''} aria-pressed={move === 'wall'} onClick={() => setMove('wall')}>
          Только стена
        </button>
      </div>
      <div className="btn-row">
        <button onClick={() => alignToLineAction(a, b, { face, move })} title="Вторая выбранная стена встанет на линию первой">
          В линию
        </button>
        {move === 'room' && (
          <button onClick={() => alignToLineAction(a, b, { face, move, join: true })} title="На линию первой стены и вплотную к ней — как продолжение">
            Вплотную, продолжением
          </button>
        )}
      </div>
      <p className="muted small">Первая выбранная стена стоит, двигается вторая. Вся комната — её размеры прежние.</p>
    </div>
  );
}

/** Параллельная стена на заданном расстоянии (в свету от грани этой стены) — через всю комнату. */
function ParallelWall({ id }: { id: Id }) {
  const settings = useEditor((s) => s.project.settings);
  const [distance, setDistance] = useState(1000);
  const [kind, setKind] = useState<'bearing' | 'partition'>('partition');
  return (
    <div className="move-box">
      <div className="field-label">Параллельная стена</div>
      <LengthField label="Расстояние от этой стены (в свету)" value={distance} unit={settings.unit} onCommit={setDistance} />
      <label className="field">
        <span className="field-label">Тип новой стены</span>
        <select value={kind} onChange={(e) => setKind(e.target.value as 'bearing' | 'partition')}>
          <option value="partition">{KIND_NAMES.partition}</option>
          <option value="bearing">{KIND_NAMES.bearing}</option>
        </select>
      </label>
      <button onClick={() => addParallelWallAction(id, distance, kind)}>Добавить через комнату</button>
    </div>
  );
}

/** Ступенька толщины на участке стены: наружу или внутрь комнаты (есть соседний участок на той же прямой другой толщины). */
function StepPicker({ id }: { id: Id }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const unit = project.settings.unit;
  const w = v.walls[id];
  const nb = stepNeighbor(v, id);
  if (!w || !nb) return null;
  const inward = !!w.offset;
  if (!inward && Math.abs(nb.faces[1] - nb.faces[0] - w.thickness) < 0.5) return null;
  return (
    <div className="field">
      <span className="field-label">
        Ступенька толщины ({formatLength(nb.wall.thickness, unit)} → {formatLength(w.thickness, unit)})
      </span>
      <div className="segmented">
        <button aria-pressed={!inward} className={inward ? '' : 'active'} onClick={() => changeWallStep(id, false)} title="Грань комнаты ровная, разница толщины — снаружи">
          наружу
        </button>
        <button aria-pressed={!!inward} className={inward ? 'active' : ''} onClick={() => changeWallStep(id, true)} title="Наружная грань ровная, разница толщины — в комнату">
          внутрь комнаты
        </button>
      </div>
    </div>
  );
}

/** Связанная пара: на эту стену наложена стена соседней комнаты. */
function PairInfo({ id }: { id: Id }) {
  const v = getActiveVariant(useEditor((s) => s.project));
  const partners = partnersOf(v, id);
  if (partners.length === 0) return null;
  const rooms = getDerived(v).rooms;
  const names = [...new Set(partners.flatMap((p) => rooms.filter((r) => r.sides.some((s) => s.wallId === p)).map((r) => r.name)))];
  return (
    <div className="field">
      <p className="muted small">
        Общая стена{names.length ? ` с комнатой ${names.map((n) => `«${n}»`).join(', ')}` : ''}: у соседней комнаты своя стена, наложенная на эту. Переносятся вместе, Alt — только эта. Видна большая
        толщина.
      </p>
      <div className="btn-row">
        <button onClick={() => deleteSharedWall(id)} title="Удалить общий участок обеих стен — комнаты станут одной">
          Удалить общую стену
        </button>
      </div>
    </div>
  );
}

const ANCHORS: { id: WallAnchor; label: string }[] = [
  { id: 'start', label: 'от A' },
  { id: 'center', label: 'от центра' },
  { id: 'end', label: 'от B' },
];

/** Какая точка стены остаётся на месте при изменении длины или угла. Концы A и B подписаны на плане. */
function AnchorPicker() {
  const anchor = useEditor((s) => s.wallAnchor);
  return (
    <div className="field">
      <span className="field-label">Менять длину и угол (точка на месте):</span>
      <div className="segmented">
        {ANCHORS.map((a) => (
          <button aria-pressed={!!(anchor === a.id)} key={a.id} className={anchor === a.id ? 'active' : ''} onClick={() => useEditor.setState({ wallAnchor: a.id })}>
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function MoveControls({ ids }: { ids: Id[] }) {
  const settings = useEditor((s) => s.project.settings);
  const [step, setStep] = useState(settings.gridStep);
  const shift = (dx: number, dy: number) => shiftWalls(ids, { x: dx * step, y: dy * step });
  return (
    <div className="move-box">
      <div className="field-label">Перенос стены</div>
      <Check label="Двигать в любую сторону (Ctrl)" checked={settings.wallMoveFree} onChange={(wallMoveFree) => setSettings({ wallMoveFree })} />
      <Check label="Отсоединять от соседних (Shift)" checked={settings.wallMoveDetach} onChange={(wallMoveDetach) => setSettings({ wallMoveDetach })} />
      <div className="shift-row">
        <LengthField label="Сдвинуть на" value={step} unit={settings.unit} onCommit={setStep} />
        <div className="arrows">
          <button title="Вверх" onClick={() => shift(0, -1)}>
            ↑
          </button>
          <button title="Влево" onClick={() => shift(-1, 0)}>
            ←
          </button>
          <button title="Вправо" onClick={() => shift(1, 0)}>
            →
          </button>
          <button title="Вниз" onClick={() => shift(0, 1)}>
            ↓
          </button>
        </div>
      </div>
      <button onClick={detachSelected}>Отсоединить от соседних стен</button>
    </div>
  );
}

function NodeProps({ id }: { id: Id }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const n = v.nodes[id];
  if (!n) return null;
  const corner = corners(v, project.settings.lock90).get(id);
  return (
    <div className="props">
      <JointPlace id={id} lengths />
      <NodeXY id={id} />
      {corner && <CornerAngle id={id} angleDeg={corner.angleDeg} locked={corner.locked} right={corner.right} />}
    </div>
  );
}

/** Место разделения стены: длины частей и выравнивание по линиям соседних стен (22.12.2026). */
function JointPlace({ id, lengths }: { id: Id; lengths?: boolean }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const j = jointAt(v, id);
  if (!j) return null;
  const unit = project.settings.unit;
  const horizontal = Math.abs(j.u.x) >= Math.abs(j.u.y);
  const word = (d: number) => (horizontal ? (d * j.u.x > 0 ? 'Вправо' : 'Влево') : d * j.u.y > 0 ? 'Вниз' : 'Вверх');
  const near = wallStops(
    v,
    j.a,
    j.b,
    j.walls.map((w) => w.id),
  )
    .map((x) => ({ ...x, d: x.s - j.s }))
    .filter((x) => Math.abs(x.d) >= 0.05)
    .sort((x, y) => Math.abs(x.d) - Math.abs(y.d))
    .slice(0, 4);
  return (
    <div className="field">
      <span className="field-label">Место разделения стены</span>
      {lengths && (
        <div className="dim-fields">
          <LengthField label={`${horizontal ? 'Слева' : 'Сверху'} · толщина ${formatLength(j.walls[0].thickness, unit)}`} value={j.s} unit={unit} min={10} onCommit={(s) => slideJointAction(id, s)} />
          <LengthField label={`${horizontal ? 'Справа' : 'Снизу'} · толщина ${formatLength(j.walls[1].thickness, unit)}`} value={j.length - j.s} unit={unit} min={10} onCommit={(s) => slideJointAction(id, j.length - s)} />
        </div>
      )}
      {near.length > 0 && (
        <>
          <span className="muted small">Выровнять по соседней стене:</span>
          <div className="btn-row">
            {near.map((x) => (
              <button key={x.s} onClick={() => slideJointAction(id, x.s)}>
                {word(x.d)} на&nbsp;{formatLength(Math.abs(x.d), unit)}
              </button>
            ))}
          </div>
        </>
      )}
      <p className="muted small">Точку можно тянуть мышью вдоль стены: она встаёт на линии соседних стен. Углы комнаты остаются на месте.</p>
    </div>
  );
}

/** Угол в узле: какая стена поворачивается — стена 1, стена 2 или обе (по половине разницы). */
function CornerAngle({ id, angleDeg, locked, right }: { id: Id; angleDeg: number; locked: boolean; right: boolean }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const ws = cornerWalls(v, id);
  const lens = ws.map((w) => dist(v.nodes[w.startNodeId], v.nodes[w.endNodeId]));
  // по умолчанию — более короткая (как раньше)
  const [turn, setTurn] = useState<CornerTurn>(lens.length === 2 && lens[1] < lens[0] ? 1 : 0);
  const unit = project.settings.unit;
  const name = (i: 0 | 1) => `Стена ${i + 1} · ${formatLengthWithUnit(lens[i] ?? 0, unit)}`;
  return (
    <>
      <NumberField label="Угол между стенами в узле" value={Math.round(angleDeg * 100) / 100} suffix="°" onCommit={(deg) => setCornerAngleAction(id, deg, turn)} />
      {ws.length === 2 && (
        <>
          <span className="field-label">Поворачивается</span>
          <div className="segmented wrap">
            {([0, 1, 'both'] as CornerTurn[]).map((t) => (
              <button
                key={String(t)}
                className={turn === t ? 'active' : ''}
                onClick={() => setTurn(t)}
                onMouseEnter={() => t !== 'both' && useEditor.setState({ hover: { kind: 'wall', id: ws[t].id } })}
                onMouseLeave={() => useEditor.setState({ hover: null })}
              >
                {t === 'both' ? 'Обе поровну' : name(t)}
              </button>
            ))}
          </div>
          <p className="muted small">Длины незакреплённых стен меняются: конец скользит по следующей стене, остальная квартира стоит.</p>
        </>
      )}
      <Check label={locked ? `∟ Угол закреплён (${Math.round(angleDeg * 10) / 10}°)` : 'Закрепить угол'} checked={locked} onChange={() => toggleCornerLock(id)} />
      {!right && angleDeg < 179.5 && (
        <div className="btn-row">
          <button onClick={() => squareCornerAction(id, turn)}>Сделать 90°</button>
        </div>
      )}
    </>
  );
}

function NodeXY({ id }: { id: Id }) {
  const project = useEditor((s) => s.project);
  const n = getActiveVariant(project).nodes[id];
  if (!n) return null;
  const unit = project.settings.unit;
  return (
    <>
      <LengthField label="X" value={n.x} unit={unit} min={-1e9} onCommit={(x) => moveNodeTo(id, { x, y: n.y })} />
      <LengthField label="Y" value={n.y} unit={unit} min={-1e9} onCommit={(y) => moveNodeTo(id, { x: n.x, y })} />
    </>
  );
}

export function UnderlaySettings() {
  const project = useEditor((s) => s.project);
  const u = project.underlay;
  const layer = project.layers.underlay;
  if (!u) {
    return (
      <div className="props">
        <p className="muted">Загрузите фото или скан техплана (JPG/PNG), затем откалибруйте по известному размеру.</p>
        <button className="primary" onClick={() => void loadUnderlay()}>
          Загрузить подложку…
        </button>
      </div>
    );
  }
  return (
    <div className="props">
      <label className="field">
        <span className="field-label">Прозрачность: {Math.round((1 - u.opacity) * 100)}%</span>
        <input type="range" min={0.05} max={1} step={0.05} value={u.opacity} onChange={(e) => commitUnderlay('Прозрачность подложки', { ...u, opacity: Number(e.target.value) }, 'underlay-opacity')} />
      </label>
      <Check label="Показывать" checked={layer.visible} onChange={(visible) => setLayer('underlay', { visible })} />
      <Check label="Заблокировать (от случайного сдвига)" checked={layer.locked} onChange={(locked) => setLayer('underlay', { locked })} />
      <div className="btn-row">
        <button className="primary" onClick={() => switchTool('calibrate')}>
          Калибровать по 2 точкам
        </button>
      </div>
      <div className="btn-row">
        <button onClick={() => void loadUnderlay()}>Заменить…</button>
        <button className="danger" onClick={removeUnderlay}>
          Удалить
        </button>
      </div>
      <p className="muted small">Масштаб: {u.scale.toFixed(3).replace('.', ',')} мм/пикс. Без блокировки подложку можно двигать инструментом «Выбор».</p>
    </div>
  );
}

export function LayersList() {
  return <SystemLayers />;
}

/** Настройки: план и размеры. */
export function PlanSettings() {
  const project = useEditor((s) => s.project);
  const st = project.settings;
  return (
    <div className="props">
      <TextField label="Название проекта" value={project.name} onCommit={setProjectName} />
      <label className="field">
        <span className="field-label">Единицы</span>
        <select value={st.unit} onChange={(e) => setSettings({ unit: e.target.value as LengthUnit })}>
          <option value="mm">мм</option>
          <option value="cm">см</option>
          <option value="m">м</option>
        </select>
      </label>
      <LengthField label="Шаг сетки (точность)" value={st.gridStep} unit={st.unit} min={1} onCommit={(gridStep) => setSettings({ gridStep })} />
      <LengthField label="Высота стен по умолчанию" value={st.defaultHeight} unit={st.unit} onCommit={(defaultHeight) => setSettings({ defaultHeight })} />
      <LengthField
        label="Несущая по умолчанию"
        value={st.defaultThickness.bearing}
        unit={st.unit}
        min={10}
        onCommit={(mm) => {
          setSettings({ defaultThickness: { ...st.defaultThickness, bearing: mm } });
          offerApplyDefaultThickness('bearing', mm);
        }}
      />
      <LengthField
        label="Перегородка по умолчанию"
        value={st.defaultThickness.partition}
        unit={st.unit}
        min={10}
        onCommit={(mm) => {
          setSettings({ defaultThickness: { ...st.defaultThickness, partition: mm } });
          offerApplyDefaultThickness('partition', mm);
        }}
      />
      <LengthField
        label="Сечение плана от пола (отверстия и ниши выше / ниже — пунктиром)"
        value={st.planCutHeight}
        unit={st.unit}
        min={100}
        onCommit={(planCutHeight) => setSettings({ planCutHeight })}
      />
      <span className="field-label">Высоту розеток, радиаторов и других приборов мерить от пола</span>
      <HeightFromSwitch />
    </div>
  );
}

/** Настройки: отображение (ТЗ v2 §15) — названия, площади, размеры, вид плана. */
export function DisplaySettings() {
  const st = useEditor((s) => s.project.settings);
  return (
    <div className="props">
      <Check label="Названия комнат на плане" checked={st.showRoomNames !== false} onChange={(showRoomNames) => setSettings({ showRoomNames })} />
      <Check label="Площади комнат на плане" checked={st.showRoomAreas !== false} onChange={(showRoomAreas) => setSettings({ showRoomAreas })} />
      <Check label="Уровни пола и потолка на плане" checked={st.showLevels !== false} onChange={(showLevels) => setSettings({ showLevels })} />
      <div className="field">
        <span className="field-label">Заливка комнат</span>
        <div className="segmented" role="radiogroup" aria-label="Заливка комнат">
          {(
            [
              ['type', 'Цвет по типу'],
              ['white', 'Белая'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} role="radio" aria-checked={(st.roomFill ?? 'type') === id} className={(st.roomFill ?? 'type') === id ? 'active' : ''} onClick={() => setSettings({ roomFill: id })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <Check label="Показывать наружные размеры стен" checked={st.showOuterDimensions} onChange={(showOuterDimensions) => setSettings({ showOuterDimensions })} />
      <div className="field">
        <span className="field-label">Размеры проёмов, коробов, мебели и точек</span>
        <DimModeButtons />
      </div>
      <Check label="Открывание дверей мебели на плане" checked={st.showFurnitureOpening} onChange={(showFurnitureOpening) => setSettings({ showFurnitureOpening })} />
    </div>
  );
}

/** Настройки: рисование и привязки. */
export function DrawSettings() {
  const st = useEditor((s) => s.project.settings);
  return (
    <div className="props">
      <Check label="Привязка к сетке" checked={st.snapGrid} onChange={(snapGrid) => setSettings({ snapGrid })} />
      <Check label="Привязка к углам 45°/90°" checked={st.snapAngle} onChange={(snapAngle) => setSettings({ snapAngle })} />
      <Check label="Привязка к концам и серединам стен" checked={st.snapObjects} onChange={(snapObjects) => setSettings({ snapObjects })} />
      <Check label="Жёсткая фиксация углов 90°" checked={st.lock90} onChange={(lock90) => setSettings({ lock90 })} />
      <Check label="Ограничения мебели (не заходит в мебель, короба, стены)" checked={st.furnitureLimits} onChange={(furnitureLimits) => setSettings({ furnitureLimits })} />
      <label className="field">
        <span className="field-label">Рисовать стены</span>
        <select value={st.drawMode} onChange={(e) => setSettings({ drawMode: e.target.value as 'inner' | 'center' })}>
          <option value="inner">По внутренней грани</option>
          <option value="center">По оси</option>
        </select>
      </label>
    </div>
  );
}

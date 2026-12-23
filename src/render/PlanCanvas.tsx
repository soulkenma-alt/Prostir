import { pointLayer } from '../model/eng';
import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { brushPick, stopBrush } from '../commands/brushActions';
import { wallSideAt } from '../geometry/finish/wallFinish';
import Konva from 'konva';
import { Group, Layer, Line, Stage } from 'react-konva';
import { getDerived, getWarnings, passageRule } from '../geometry/derived';
import { FurnitureView } from './FurnitureView';
import { OpeningDims } from './OpeningDims';
import { OpeningsView } from './OpeningsView';
import { BoxDims, BoxesView } from './BoxesView';
import { CornerMarks } from './CornerMarks';
import { CountertopsView } from './CountertopsView';
import { countertopUnder } from '../geometry/kitchen/counterSeat';
import { inCounter } from '../model/kitchenAppliance';
import { rebuildCountertop } from '../geometry/kitchen/countertopBuild';
import { visibleVariant } from '../model/userLayers';
import { EngView, engLabelFit, pointRoom } from './EngView';
import { planSpots } from '../geometry/eng/planSpots';
import { boxPolygon } from '../geometry/walls/boxes';
import { footprint } from '../geometry/furniture/furniture';
import { offerKey, offerOf } from '../commands/fixtureActions';
import { pipesOffered } from '../commands/pipeActions';
import { WarningsView } from './WarningsView';
import { BlockersView } from './BlockersView';
import { RebuildFurnitureView, RebuildView } from './RebuildView';
import { filterByStatus } from '../model/furnitureStatus';
import { HeatView } from './HeatView';
import { FinishView } from './FinishView';
import { layoutGrip, layoutHandlePoint } from '../tools/layoutDrag';
import { LayoutOriginMark } from './LayoutOriginMark';
import { canvasMembers } from '../commands/floorActions';
import { roomAt } from '../geometry/walls/rooms';
import { dist, midpoint } from '../geometry/vec';
import { getActiveVariant } from '../model/factory';
import type { Point, Project } from '../model/types';
import { cancelPreview, fitView, panBy, screenToWorld, useEditor, zoomAt } from '../store/editor';
import { currentTool, switchTool } from '../tools';
import type { ToolPointer } from '../tools/types';
import { DimensionsView } from './DimensionsView';
import { RoomDiagonals } from './RoomDiagonals';
import { levelLabelBoxes, LevelsView } from './LevelsView';
import { roomLevelText } from '../geometry/walls/levels';
import { GridShape } from './GridShape';
import { OverlayView } from './OverlayView';
import { RoomFills, RoomLabels, RotateHandle } from './RoomsView';
import { FurnitureGapsView } from './FurnitureGapsView';
import { furnitureRotateHandle, furnitureWallGaps } from '../geometry/furniture/furnitureRotate';
import { UnderlayImage } from './UnderlayImage';
import { WallsView } from './WallsView';

/** rpan — правая кнопка: тянуть = двигать план, короткий клик = меню. */
/** Ввод «ширина × длина»: Tab переключает поле. */
function RectInput({ text }: { text: string }) {
  const [w, h] = text.split(/\s*[xх×*]\s*/);
  const second = /[xх×*]/.test(text);
  return (
    <>
      Ширина {w || ' '}
      {!second && <span className="caret" />}
      <span className="muted-inline"> × </span>Длина {second ? h || ' ' : '—'}
      {second && <span className="caret" />}
      {!second && <span className="muted-inline"> (Tab)</span>}
    </>
  );
}

/** touchWait — палец в «Выборе» ждёт: сдвинулся — план, держит 400 мс — берёт предмет. */
type Mode = 'none' | 'tool' | 'pan' | 'pinch' | 'rpan' | 'touchWait';

const LONG_PRESS_MS = 550;
/** Палец в «Выборе»: столько держать, чтобы взять предмет (иначе движение пальца двигает план). */
const HOLD_MS = 400;
const DOUBLE_TAP_MS = 350;

/** Предложение видно и при скрытых слоях инженерии. */
const OFFER_LAYERS = (l: Project['layers']): Project['layers'] => Object.fromEntries(Object.entries(l).map(([k, x]) => [k, { ...x, visible: true }])) as Project['layers'];

export function PlanCanvas() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  const project = useEditor((s) => s.project);
  const floorFocus = useEditor((s) => s.floorFocus);
  const finishView = useEditor((s) => s.finishView);
  // в «Проектировании» отделка на плане не показывается — только в «Отделке» (11.12.2026)
  const designSpace = useEditor((s) => s.workspace) === 'design';
  const view = useEditor((s) => s.view);
  const overlay = useEditor((s) => s.overlay);
  const selection = useEditor((s) => s.selection);
  const ctRebuildId = useEditor((s) => s.ctRebuild);
  const tool = useEditor((s) => s.tool);
  const spaceDown = useEditor((s) => s.spaceDown);
  const lengthInput = useEditor((s) => s.lengthInput);
  const cursor = useEditor((s) => s.cursor);

  const variant = getActiveVariant(project);
  const derived = getDerived(variant, project.settings.roomSort);
  const { layers, settings, underlay } = project;
  // предложенные розетки и выводы — бледным, пока не нажато «Поставить»
  const fixtureOffer = useEditor((s) => (s.workspace === 'design' && !s.kitchenWizard && !s.kitchenBuild ? s.fixtureOffer : null));
  const offered = offerOf(variant, fixtureOffer)?.added.filter((q) => !fixtureOffer!.skip.includes(offerKey(q))) ?? [];
  // предложенные трубы — пока не нажато «Проложить»
  const pipeOffer = useEditor((s) => (s.workspace === 'design' && !s.kitchenWizard && !s.kitchenBuild ? s.pipeOffer : null));
  const pipes = useMemo(() => pipesOffered(variant, pipeOffer), [variant, pipeOffer]);

  const gesture = useRef({
    pointers: new Map<number, Point>(),
    mode: 'none' as Mode,
    rMoved: false,
    last: { x: 0, y: 0 },
    pinchDist: 0,
    pinchCenter: { x: 0, y: 0 },
    downAt: { x: 0, y: 0 },
    longPress: 0 as number | undefined,
    lastTap: null as { t: number; p: Point } | null,
    /** Отложенное касание в «Выборе» и признак «предмет взят долгим нажатием». */
    held: null as ToolPointer | null,
    grabbed: false,
    grabbedMoved: false,
    clientAt: { x: 0, y: 0 },
  });

  // размер холста
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setSize({ w, h });
      useEditor.setState({ viewSize: { w, h } });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Плотность пикселей экрана меняется при масштабе Chrome (Ctrl +/−) и переносе окна на другой
  // монитор. Konva берёт её при создании холста, поэтому при смене пересоздаём Stage — иначе план мылится.
  const [dpr, setDpr] = useState(() => window.devicePixelRatio || 1);
  useEffect(() => {
    let mq: MediaQueryList | null = null;
    const onChange = () => {
      setDpr(window.devicePixelRatio || 1);
      listen();
    };
    const listen = () => {
      mq?.removeEventListener('change', onChange);
      mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      mq.addEventListener('change', onChange);
    };
    listen();
    return () => mq?.removeEventListener('change', onChange);
  }, []);
  Konva.pixelRatio = dpr;

  const needsFit = useEditor((s) => s.needsFit);
  useEffect(() => {
    if (needsFit && size.w > 0) {
      fitView();
      useEditor.setState({ needsFit: false });
    }
  }, [needsFit, size]);

  // колесо: масштаб к курсору (нужен passive: false)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const k = e.deltaMode === 1 ? 30 : 1;
      if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.5) {
        panBy(-e.deltaX * k, 0);
        return;
      }
      const factor = Math.exp(-e.deltaY * k * (e.ctrlKey ? 0.01 : 0.0015));
      zoomAt({ x: e.clientX - r.left, y: e.clientY - r.top }, factor);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const local = (e: { clientX: number; clientY: number }): Point => {
    const r = wrapRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const toolEvent = (e: ReactPointerEvent, p: Point): ToolPointer => ({
    world: screenToWorld(p),
    screen: p,
    pointerType: e.pointerType,
    button: e.button,
    shift: e.shiftKey,
    ctrl: e.ctrlKey || e.metaKey,
    alt: e.altKey,
  });

  const clearLongPress = () => {
    window.clearTimeout(gesture.current.longPress);
    gesture.current.longPress = undefined;
  };

  const openContextMenu = (clientX: number, clientY: number, p: Point) => {
    const world = screenToWorld(p);
    useEditor.setState({ contextMenu: { x: clientX, y: clientY, world } });
  };

  /**
   * Короткий щелчок ПКМ (без перетаскивания — то двигает план). В инструментах рисования — отмена,
   * как Esc: сначала текущее построение, следующий щелчок — назад к «Выбору». В «Выборе» — контекстное меню.
   */
  const rightClick = (clientX: number, clientY: number, p: Point) => {
    if (stopBrush()) return;
    if (useEditor.getState().tool === 'select') {
      openContextMenu(clientX, clientY, p);
      return;
    }
    if (!currentTool().cancel()) switchTool('select');
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    const p = local(e);
    wrapRef.current?.setPointerCapture(e.pointerId);
    g.pointers.set(e.pointerId, p);
    if (useEditor.getState().contextMenu) useEditor.setState({ contextMenu: null });
    // предупреждение «Нельзя: …» и подсветка того, что мешает, убираются любым кликом по плану
    if (useEditor.getState().blockers || useEditor.getState().message) useEditor.setState({ blockers: null, message: null });
    (document.activeElement as HTMLElement | null)?.blur?.();

    if (g.pointers.size === 2) {
      clearLongPress();
      g.held = null;
      g.grabbed = false;
      if (g.mode === 'tool') currentTool().abortGesture();
      const [a, b] = [...g.pointers.values()];
      g.mode = 'pinch';
      g.pinchDist = dist(a, b);
      g.pinchCenter = midpoint(a, b);
      return;
    }
    if (g.pointers.size > 2) return;

    g.downAt = p;
    g.last = p;
    if (e.button === 1 || (e.button === 0 && useEditor.getState().spaceDown)) {
      e.preventDefault();
      g.mode = 'pan';
      return;
    }
    if (e.button === 2) {
      g.mode = 'rpan';
      g.rMoved = false;
      return;
    }
    if (e.button !== 0) return;
    // палец в «Выборе»: сначала ждём — движение двигает план, долгое нажатие берёт предмет (случайно не сдвинуть мебель)
    if (e.pointerType !== 'mouse' && useEditor.getState().tool === 'select') {
      g.mode = 'touchWait';
      g.held = toolEvent(e, p);
      g.grabbed = false;
      g.grabbedMoved = false;
      g.clientAt = { x: e.clientX, y: e.clientY };
      g.longPress = window.setTimeout(() => {
        if (g.mode !== 'touchWait' || !g.held) return;
        g.mode = 'tool';
        g.grabbed = true;
        currentTool().pointerDown(g.held);
        navigator.vibrate?.(15);
      }, HOLD_MS);
      return;
    }
    // пипетка / валик: клик выбирает объект как «Выбор», но выбор не меняется — объект красится (commands/brushActions)
    if (useEditor.getState().brush && useEditor.getState().tool === 'select') {
      const before = useEditor.getState().selection;
      currentTool().pointerDown(toolEvent(e, p));
      currentTool().abortGesture();
      const picked = useEditor.getState().selection;
      useEditor.setState({ selection: before });
      if (picked.kind !== 'none') brushPick(picked, picked.kind === 'walls' ? wallSideAt(getActiveVariant(useEditor.getState().project), picked.ids[0], p)?.side : undefined);
      g.mode = 'none';
      return;
    }
    g.mode = 'tool';
    currentTool().pointerDown(toolEvent(e, p));

    if (e.pointerType !== 'mouse') {
      const { clientX, clientY } = e;
      g.longPress = window.setTimeout(() => {
        if (g.mode !== 'tool') return;
        currentTool().abortGesture();
        g.mode = 'none';
        openContextMenu(clientX, clientY, p);
      }, LONG_PRESS_MS);
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    const p = local(e);
    if (e.pointerType === 'mouse') useEditor.setState({ cursor: p });
    if (g.pointers.has(e.pointerId)) g.pointers.set(e.pointerId, p);
    if (g.mode === 'touchWait') {
      if (dist(p, g.downAt) > 10) {
        clearLongPress();
        g.mode = 'pan';
        g.held = null;
        panBy(p.x - g.downAt.x, p.y - g.downAt.y);
        g.last = p;
      }
      return;
    }
    if (g.grabbed && dist(p, g.downAt) > 10) g.grabbedMoved = true;
    if (g.longPress && dist(p, g.downAt) > 10) clearLongPress();

    if (g.mode === 'pinch') {
      if (g.pointers.size < 2) return;
      const [a, b] = [...g.pointers.values()];
      const d = dist(a, b);
      const c = midpoint(a, b);
      if (g.pinchDist > 0) zoomAt(c, d / g.pinchDist);
      panBy(c.x - g.pinchCenter.x, c.y - g.pinchCenter.y);
      g.pinchDist = d;
      g.pinchCenter = c;
      return;
    }
    // ПКМ во время перетаскивания левой кнопкой — отменить перетаскивание (предмет возвращается на место);
    // дальше, пока зажата ПКМ, мышь двигает план
    if (g.mode === 'tool' && e.pointerType === 'mouse' && e.buttons & 2) {
      currentTool().abortGesture();
      cancelPreview();
      g.mode = 'rpan';
      g.rMoved = true;
      g.last = p;
      return;
    }
    if (g.mode === 'pan' || g.mode === 'rpan') {
      if (g.mode === 'rpan' && dist(p, g.downAt) > 4) g.rMoved = true;
      if (g.mode === 'pan' || g.rMoved) panBy(p.x - g.last.x, p.y - g.last.y);
      g.last = p;
      return;
    }
    if (g.mode === 'tool' || (g.mode === 'none' && e.pointerType === 'mouse')) {
      currentTool().pointerMove(toolEvent(e, p));
    }
  };

  const endPointer = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const g = gesture.current;
    const p = local(e);
    g.pointers.delete(e.pointerId);
    clearLongPress();
    if (g.mode === 'touchWait') {
      // короткое касание — обычный клик инструмента (выбор)
      g.mode = 'tool';
      if (!cancelled && g.held) currentTool().pointerDown(g.held);
      else g.mode = 'none';
      g.held = null;
    }
    if (g.mode === 'tool' && g.grabbed && !g.grabbedMoved && !cancelled) {
      // подержал и отпустил на месте — меню действий
      currentTool().abortGesture();
      g.grabbed = false;
      g.mode = 'none';
      openContextMenu(g.clientAt.x, g.clientAt.y, g.downAt);
    }
    g.grabbed = false;
    if (g.mode === 'tool') {
      if (cancelled) currentTool().abortGesture();
      else {
        const ev = toolEvent(e, p);
        currentTool().pointerUp(ev);
        // «Свободно» (телефон) — на один перенос / одну установку
        if (useEditor.getState().freeMove) useEditor.setState({ freeMove: false });
        const now = Date.now();
        if (g.lastTap && now - g.lastTap.t < DOUBLE_TAP_MS && dist(g.lastTap.p, p) < 20) {
          currentTool().doubleClick?.(ev);
          g.lastTap = null;
        } else g.lastTap = { t: now, p };
      }
      g.mode = 'none';
    } else if (g.mode === 'rpan') {
      if (!g.rMoved && !cancelled) rightClick(e.clientX, e.clientY, p);
      g.mode = 'none';
    } else if (g.mode === 'pan') {
      g.mode = 'none';
    }
    if (g.pointers.size === 0) g.mode = 'none';
  };

  // меню открываем сами по отпусканию ПКМ без движения (см. endPointer), системное — гасим
  const onContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => e.preventDefault();

  const hover = useEditor((st) => st.hover);
  const warnFocus = useEditor((st) => st.warnFocus);
  const blockers = useEditor((st) => st.blockers);
  const rebuildView = useEditor((st) => st.rebuildView);
  const rebuildFurn = useEditor((st) => st.rebuildFurn);
  const rebuildBase = rebuildView && project.baselineVariantId !== variant.id ? project.variants.find((x) => x.id === project.baselineVariantId) : undefined;
  const cursorStyle = spaceDown || tool === 'pan' ? 'grab' : tool === 'select' ? (hover?.kind === 'rotate' ? 'grab' : hover && hover.kind !== 'room' ? 'pointer' : 'default') : 'crosshair';

  const selectedWalls = selection.kind === 'walls' ? selection.ids : [];
  const selectedNode = selection.kind === 'node' ? selection.id : null;
  const selectedRoomKey = selection.kind === 'room' ? (roomAt(derived.rooms, selection.point)?.key ?? null) : null;
  const openings = Object.values(variant.openings);
  // объекты скрытых своих слоёв не рисуются
  const shown = visibleVariant(variant, project);
  // предложены трубы — прежние, которые они заменят, не показываем
  const vis = pipes ? { ...shown, routes: Object.fromEntries(Object.keys(shown.routes).flatMap((id) => (pipes.next.routes[id] ? [[id, pipes.next.routes[id]]] : []))) } : shown;
  // предпросмотр пересчёта столешницы по модулям — новый контур призраком
  const rebuildCt = ctRebuildId ? variant.countertops?.[ctRebuildId] : undefined;
  const rebuildPreview = rebuildCt
    ? rebuildCountertop(
        variant,
        rebuildCt,
        (
          (n) => () =>
            `p${n++}`
        )(0),
      ).next
    : null;
  // «Демонтаж / монтаж»: мебель по фильтру статусов относительно исходной (п. 17)
  const furniture = Object.values(rebuildBase ? filterByStatus(rebuildBase, vis, rebuildFurn) : vis.furniture);
  const onCt = furniture.filter((f) => inCounter(f) && !f.host && countertopUnder(vis, f));
  const belowCt = onCt.length ? furniture.filter((f) => !onCt.includes(f)) : furniture;
  const selectedFurniture = new Set(selection.kind === 'furniture' ? selection.ids : []);
  const warnings = getWarnings(variant, passageRule(settings), project.materials);
  const boxes = Object.values(variant.boxes);
  const selectedBoxes = new Set(selection.kind === 'box' ? selection.ids : []);
  // размеры проёмов, коробов, столешниц и точек: все / только выбранного / скрыть; мелко — только выбранного (не налезают)
  const dimMode = layers.dimensions.visible ? (settings.dimMode ?? 'selected') : 'none';
  const dimAll = dimMode === 'all' && view.scale >= 0.035;
  // место значков и подписей инженерии — туда не ставим длины стен
  const engShown = Object.values(vis.points ?? {}).filter((p) => layers[pointLayer(p)]?.visible !== false);
  const engSpots = planSpots(vis, engShown, view.scale);
  const engRoom = engShown.map((p) => pointRoom(vis, p, view.scale, settings.unit, engSpots.get(p.id)!));
  // название комнаты обходит значки и подписи инженерии
  const engTaken = engLabelFit(vis, engShown, engSpots, view.scale, settings.unit, undefined, settings.heightFrom).taken;
  const dimOpenings = dimMode === 'none' ? [] : dimAll ? openings : openings.filter((o) => selection.kind === 'opening' && selection.id === o.id);
  const dimBoxes = dimMode === 'none' ? [] : dimAll ? boxes : boxes.filter((b) => selectedBoxes.has(b.id));
  const furnIds = selection.kind === 'furniture' ? selection.ids : [];
  const furnHandle = tool === 'select' && furnIds.length && layers.furniture.visible && !layers.furniture.locked ? furnitureRotateHandle(variant, furnIds, view.scale) : null;
  const furnGaps = layers.furniture.visible ? furnIds.flatMap((id) => (variant.furniture[id] ? furnitureWallGaps(derived.geom, variant.furniture[id]) : [])) : [];
  const roomDiagonals = useEditor((s) => s.roomDiagonals);
  const selectedRoom = selectedRoomKey ? (derived.rooms.find((r) => r.key === selectedRoomKey) ?? null) : null;
  // «Отделка»: ручка ⟳ полотна пола выбранной комнаты (тянуть сам пол — сдвиг раскладки)
  const layoutHandle = !designSpace && tool === 'select' && selectedRoom && layers.finish?.visible && !layers.finish.locked ? layoutGrip(variant, project, selectedRoom) : null;
  // комнаты того же полотна — обводка: сдвиг и поворот меняют пол во всех
  const canvasRooms = layoutHandle
    ? canvasMembers(variant, layoutHandle.finishId)
        .map((x) => (x.target.kind === 'room' ? derived.rooms.find((r) => r.labelId === (x.target as { labelId: string }).labelId) : undefined))
        .filter((r): r is NonNullable<typeof r> => !!r)
    : [];
  const labelObstacles = useMemo(
    () => [
      ...furniture.filter((f) => f.elevation < 300).map((f) => footprint(f)),
      ...boxes.map((b) => boxPolygon(b)),
      // стены под демонтаж стоят внутри объединённой комнаты — название их обходит
      ...[...derived.geom.walls.values()].filter((g) => g.wall.demolish).map((g) => g.polygon),
      ...(settings.showLevels === false || !Object.keys(variant.levelZones ?? {}).length ? [] : levelLabelBoxes(variant, view.scale)),
    ],
    // масштаб важен только подписям перепадов
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [variant.furniture, variant.boxes, variant.levelZones, variant.roomLabels, derived.geom, settings.showLevels, Object.keys(variant.levelZones ?? {}).length ? view.scale : 0],
  );

  return (
    <div
      ref={wrapRef}
      className="canvas-wrap"
      style={{ cursor: cursorStyle }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endPointer(e, false)}
      onPointerCancel={(e) => endPointer(e, true)}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') useEditor.setState({ cursor: null, hover: null });
      }}
      onContextMenu={onContextMenu}
    >
      {size.w > 0 && (
        <Stage key={dpr} width={size.w} height={size.h} listening={false}>
          <Layer listening={false}>
            <GridShape view={view} width={size.w} height={size.h} step={settings.gridStep} dpr={dpr} />
            <Group x={view.x} y={view.y} scaleX={view.scale} scaleY={view.scale}>
              {underlay && layers.underlay.visible && <UnderlayImage underlay={underlay} />}
            </Group>
          </Layer>
          <Layer listening={false}>
            <Group x={view.x} y={view.y} scaleX={view.scale} scaleY={view.scale}>
              {layers.rooms.visible && (
                <RoomFills
                  rooms={derived.rooms}
                  selectedKey={selectedRoomKey}
                  hoverKey={hover?.kind === 'room' ? hover.key : null}
                  part={layers.finish?.visible ? 'base' : 'all'}
                  fill={settings.roomFill === 'white' ? '#ffffff' : undefined}
                />
              )}
              {layers.finish?.visible && !designSpace && (
                <FinishView
                  variant={vis}
                  project={project}
                  scale={view.scale}
                  focusId={floorFocus}
                  technical={finishView === 'technical'}
                  selectedAt={selection.kind === 'room' ? selection.point : null}
                />
              )}
              {/* подсветка выбранной/наведённой комнаты — поверх покрытия пола, иначе её не видно */}
              {layers.rooms.visible && layers.finish?.visible && (
                <RoomFills rooms={derived.rooms} selectedKey={selectedRoomKey} hoverKey={hover?.kind === 'room' ? hover.key : null} part="highlight" />
              )}
              {layers.heating.visible && <HeatView variant={vis} scale={view.scale} selectedId={selection.kind === 'heat' ? selection.id : null} hoverId={hover?.kind === 'heat' ? hover.id : null} />}
              {layers.walls.visible && (
                <WallsView
                  variant={variant}
                  geom={derived.geom}
                  scale={view.scale}
                  selectedWalls={selectedWalls}
                  selectedNode={selectedNode}
                  hoverWall={hover?.kind === 'wall' ? hover.id : null}
                  cutZ={project.settings.planCutHeight}
                />
              )}
              {layers.walls.visible && (
                <OpeningsView
                  openings={openings}
                  geom={derived.geom}
                  roomSides={derived.roomSides}
                  cutZ={project.settings.planCutHeight}
                  selectedId={selection.kind === 'opening' ? selection.id : null}
                />
              )}
              {layers.walls.visible && <CornerMarks variant={variant} scale={view.scale} lock90={settings.lock90} />}
              {layers.walls.visible && (
                <BoxesView
                  boxes={boxes}
                  scale={view.scale}
                  selectedIds={selectedBoxes}
                  hoverId={hover?.kind === 'box' ? hover.id : null}
                  handles={selection.kind === 'box' && selection.ids.length === 1 && !layers.walls.locked ? { id: selection.ids[0], vertex: selection.vertex, edge: selection.edge } : null}
                />
              )}
              {layers.furniture.visible && (
                <FurnitureView items={belowCt} scale={view.scale} selectedIds={selectedFurniture} hoverId={hover?.kind === 'furniture' ? hover.id : null} showOpening={settings.showFurnitureOpening} />
              )}
              {layers.furniture.visible && (
                <CountertopsView
                  items={Object.values(vis.countertops ?? {})}
                  scale={view.scale}
                  selectedId={selection.kind === 'countertop' ? selection.id : null}
                  part={selection.kind === 'countertop' ? (selection.part ?? null) : null}
                  hoverId={hover?.kind === 'countertop' ? hover.id : null}
                  dims={dimAll}
                  unit={settings.unit}
                  lock90={settings.lock90}
                />
              )}
              {layers.furniture.visible && rebuildPreview && <CountertopsView items={rebuildPreview} scale={view.scale} selectedId={null} preview marks={false} />}
              {/* техника «в столешнице» (варочная, мойка-предмет) — поверх столешницы, иначе её не видно под заливкой (13.12.2026) */}
              {layers.furniture.visible && onCt.length > 0 && (
                <FurnitureView items={onCt} scale={view.scale} selectedIds={selectedFurniture} hoverId={hover?.kind === 'furniture' ? hover.id : null} showOpening={settings.showFurnitureOpening} />
              )}
              <EngView
                variant={vis}
                scale={view.scale}
                layers={layers}
                settings={settings}
                selectedPoints={new Set(selection.kind === 'points' ? selection.ids : [])}
                selectedRoute={selection.kind === 'route' ? selection.id : null}
                selectedVertex={selection.kind === 'route' ? selection.vertex : undefined}
                selectedSegment={selection.kind === 'route' ? selection.segment : undefined}
                hoverId={hover?.kind === 'point' || hover?.kind === 'route' ? hover.id : null}
                tieDims={dimAll}
              />
              {pipes && (
                <EngView
                  offer
                  variant={{ ...variant, points: {}, routes: Object.fromEntries(pipes.routes.map((r) => [r.id, r])) }}
                  scale={view.scale}
                  layers={OFFER_LAYERS(layers)}
                  settings={settings}
                  routeLabels={false}
                />
              )}
              {offered.length > 0 && (
                <EngView offer variant={{ ...variant, points: Object.fromEntries(offered.map((q) => [q.id, q])), routes: {} }} scale={view.scale} layers={OFFER_LAYERS(layers)} settings={settings} />
              )}
              {overlay.previewPoints && (
                <Group opacity={0.6}>
                  <EngView
                    variant={{ ...variant, points: Object.fromEntries(overlay.previewPoints.map((q) => [q.id, q])), routes: {} }}
                    scale={view.scale}
                    layers={layers}
                    settings={settings}
                    selectedPoints={new Set(overlay.previewPoints.map((q) => q.id))}
                    tieDims
                  />
                </Group>
              )}
              {layers.dimensions.visible && <DimensionsView boxes={boxes} derived={derived} scale={view.scale} unit={settings.unit} showOuter={settings.showOuterDimensions} avoid={engRoom} />}
              {roomDiagonals && selectedRoom && layers.dimensions.visible && <RoomDiagonals room={selectedRoom} scale={view.scale} unit={settings.unit} />}
              {layers.walls.visible && dimBoxes.length > 0 && <BoxDims boxes={dimBoxes} scale={view.scale} unit={settings.unit} />}
              {layers.walls.visible && dimOpenings.length > 0 && <OpeningDims openings={dimOpenings} derived={derived} scale={view.scale} unit={settings.unit} />}
              {layers.rooms.visible && settings.showLevels !== false && (
                <LevelsView variant={variant} scale={view.scale} editRoom={tool === 'select' && designSpace && !layers.walls.locked ? selectedRoomKey : null} />
              )}
              {layers.rooms.visible && (
                <RoomLabels
                  compact
                  rooms={derived.rooms}
                  scale={view.scale}
                  selectedKey={selectedRoomKey}
                  obstacles={engTaken.length ? [...labelObstacles, ...engTaken] : labelObstacles}
                  names={settings.showRoomNames !== false}
                  areas={settings.showRoomAreas !== false}
                  note={settings.showLevels === false ? undefined : (r) => roomLevelText(variant, r)}
                />
              )}
              {selectedRoom && tool === 'select' && designSpace && layers.walls.visible && !layers.walls.locked && (
                <RotateHandle center={selectedRoom.labelPoint} scale={view.scale} active={hover?.kind === 'rotate'} />
              )}
              {canvasRooms.length > 1 &&
                canvasRooms.map((r) => (
                  <Line
                    key={`cv-${r.key}`}
                    points={r.contour.flatMap((q) => [q.x, q.y])}
                    closed
                    stroke="#2f7cf6"
                    strokeWidth={2 / view.scale}
                    dash={[8 / view.scale, 6 / view.scale]}
                    listening={false}
                  />
                ))}
              {layoutHandle && <RotateHandle center={layoutHandle.center} handle={layoutHandlePoint(layoutHandle, view.scale)} scale={view.scale} active={hover?.kind === 'rotate'} />}
              {layoutHandle && <LayoutOriginMark origin={layoutHandle.origin} angle={layoutHandle.angle} scale={view.scale} />}
              {furnGaps.length > 0 && <FurnitureGapsView gaps={furnGaps} scale={view.scale} />}
              {furnHandle && <RotateHandle center={furnHandle.center} handle={furnHandle.handle} scale={view.scale} active={hover?.kind === 'rotate'} />}
              {layers.furniture.visible && (
                <WarningsView
                  warnings={warnings}
                  scale={view.scale}
                  focus={warnFocus}
                  selected={selection.kind === 'furniture' ? selection.ids : selection.kind === 'opening' ? [selection.id] : undefined}
                />
              )}
              {rebuildBase && layers.walls.visible && <RebuildView base={rebuildBase} plan={variant} />}
              {rebuildBase && layers.furniture.visible && <RebuildFurnitureView base={rebuildBase} plan={vis} show={rebuildFurn} />}
              {blockers && <BlockersView blockers={blockers} variant={variant} scale={view.scale} />}
              <OverlayView overlay={overlay} scale={view.scale} geom={derived.geom} />
            </Group>
          </Layer>
        </Stage>
      )}
      {lengthInput !== null && (
        <div className="length-input" style={cursor ? { left: cursor.x + 18, top: cursor.y + 18 } : { left: '50%', top: 16, transform: 'translateX(-50%)' }}>
          {tool === 'rect' ? (
            <RectInput text={lengthInput} />
          ) : (
            <>
              {lengthInput || ' '}
              <span className="caret" />
            </>
          )}
        </div>
      )}
    </div>
  );
}

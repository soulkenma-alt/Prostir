import { jointAt, snapAlong, wallStops } from '../geometry/walls/wallJoint';
import { slideJoint } from '../model/ops';
import { hitHeatLabel } from '../geometry/eng/heating';
import { seamLineAt } from '../geometry/finish/floorSeams';
import { seamHere } from '../commands/floorActions';
import { RoomLock } from './roomLock';
import { loadPrefs } from '../store/uiPrefs';
import { renameRoom } from '../commands/actions';
import { getDerived, getWarnings, passageRule } from '../geometry/derived';
import { MARK_MERGE_PX, hitMark, warningMarks } from '../geometry/furniture/clearance';
import { hitBox, hitFurniture, hitNode, hitOpening, hitWall } from '../geometry/hit';
import { lockedCorners, wallShiftMoves } from '../geometry/walls/corners';
import { solveMoves, type SolveResult } from '../geometry/walls/constraints';
import { withPartners } from '../geometry/walls/pairs';
import { translateBoxes, updateBoxes } from '../model/items';
import { snapBox } from './boxTool';
import { AlignSnapper, alignable, type AlignResult } from './align';
import { ROTATE_HANDLE_RADIUS_PX, rotateHandlePoint } from './handles';
import { roomAt } from '../geometry/walls/rooms';
import { groupMembers, rotateFurnitureAround, updateFurniture, updateOpening } from '../model/items';
import { groupFrame } from './furniturePlace';
import { furnitureRotateHandle, snapRotation, wallDirections, wrap180 } from '../geometry/furniture/furnitureRotate';
import { alignParallelToWall } from '../commands/actions';
import { FurnitureAligner } from '../geometry/furniture/furnitureAlign';
import { layerLocked, visibleVariant } from '../model/userLayers';
import { shownByStatus } from '../model/furnitureStatus';
import { CountertopDrag, hitCountertop, selectCtHit, type CtHit } from './countertopEdit';
import { EngDrag, engHitLocked, hitEng, type EngHit } from './engEdit';
import { BoxShapeDrag, hitBoxPart, hitLevelPart, type BoxPartHit } from './boxEdit';
import { boxInsertVertex } from '../geometry/walls/boxShape';
import { boxPolygon } from '../geometry/walls/boxes';
import { nearestEdge as polyNearestEdge } from '../geometry/kitchen/countertop';
import { routePoints, updateRoute } from '../model/eng';
import { ctInsertVertex, nearestEdge } from '../geometry/kitchen/countertop';
import { updateCountertop } from '../model/countertops';
import { distanceDims, placeItem } from './furniturePlace';
import { nicheOnWall } from './openingTool';
import { placeOpening, placementGuide, placementLabels } from './openingPlace';
import { snapRoomDelta } from '../geometry/walls/roomSnap';
import { snapPoint } from '../geometry/snap';
import { teeFaceLines } from '../geometry/walls/tees';
import { add, cross, dist, dot, len, midpoint, normalize, perp, scale, sub } from '../geometry/vec';
import { isSolidWall } from '../model/wallKind';
import {
  applyRoomMove,
  detachWalls,
  exteriorFaces,
  finishRoomMove,
  moveNodes,
  openingCenter,
  prepareRoomMove,
  roomCorners,
  slideBoundary,
  roomMoveCollides,
  stickRoomRotation,
  settle,
  translateWalls,
  type ContactFace,
  type RoomMovePlan,
} from '../model/ops';
import { moveUnderlay, underlayContains } from '../model/underlay';
import { formatLength } from '../model/units';
import type { Id, Point, Underlay, Variant } from '../model/types';
import { cancelPreview, commitUnderlay, commitVariant, flash, flashBlocked, panBy, previewUnderlay, previewVariant, setSelection, useEditor, type Hover, type OverlayLabel } from '../store/editor';
import { setOverlay, setStatus, snapOptions, tolerance, variant, wallsEditable } from './helpers';
import type { Tool, ToolPointer } from './types';
import { LAYOUT_HANDLE_RADIUS_PX, layoutGrip, layoutHandlePoint, moveLayout, turnLayout, type LayoutGrip } from './layoutDrag';

type Mode =
  | 'idle'
  | 'pendingNode'
  | 'pendingWall'
  | 'pendingUnderlay'
  | 'pendingRoom'
  | 'dragNode'
  | 'dragWall'
  | 'dragUnderlay'
  | 'dragRoom'
  | 'pendingOpening'
  | 'dragOpening'
  | 'pendingFurniture'
  | 'dragFurniture'
  | 'pendingBox'
  | 'dragBox'
  | 'pendingCt'
  | 'dragCt'
  | 'pendingEng'
  | 'dragEng'
  | 'pendingBoxPart'
  | 'dragBoxPart'
  | 'pendingRotate'
  | 'dragRotate'
  | 'pendingFurnRotate'
  | 'dragFurnRotate'
  | 'pendingLayout'
  | 'dragLayout'
  | 'pendingLayoutTurn'
  | 'dragLayoutTurn'
  | 'pan';

const DRAG_THRESHOLD_PX = 4;

export class SelectTool implements Tool {
  id = 'select' as const;
  private mode: Mode = 'idle';
  private startWorld: Point = { x: 0, y: 0 };
  private startScreen: Point = { x: 0, y: 0 };
  private lastScreen: Point = { x: 0, y: 0 };
  private nodeId: Id | null = null;
  private wallIds: Id[] = [];
  private base: Variant | null = null;
  /** Последняя попытка перетаскивания нарушила закрепление (на плане — последнее возможное положение). */
  private dragError: string | null = null;
  private baseUnderlay: Underlay | null = null;
  private roomPlan: RoomMovePlan | null = null;
  private roomFaces: ContactFace[] = [];
  private roomDelta: Point = { x: 0, y: 0 };
  private roomBlocked = false;
  private roomStuck: ContactFace[] = [];
  private roomCornerPts: { moving: Point[]; fixed: Point[] } = { moving: [], fixed: [] };
  private openingId: Id | null = null;
  private furnitureIds: Id[] = [];
  private furnitureAligner = new FurnitureAligner();
  /** Где предмет стоял на прошлом шаге переноса — дальше «с упором» от этого места. */
  private furnitureFrom: Point | null = null;
  /** Комната, в которой держим переносимую мебель (14.12.2026). */
  private roomLock = new RoomLock();
  private grabbed: Id | null = null;
  private boxIds: Id[] = [];
  private ctHit: CtHit | null = null;
  private ctDrag = new CountertopDrag();
  private engHit: EngHit | null = null;
  private engIds: Id[] = [];
  private engDrag = new EngDrag();
  private boxPart: BoxPartHit | null = null;
  private boxDrag = new BoxShapeDrag();
  private align = new AlignSnapper();
  private rotateCenter: Point = { x: 0, y: 0 };
  private rotateAngle = 0;
  /** Поворот мебели ручкой: предметы, направления стен для прилипания. */
  private rotIds: Id[] = [];
  private rotDirs: number[] = [];
  /** Полотно пола выбранной комнаты («Отделка»): что тащим. */
  private grip: LayoutGrip | null = null;

  activate(): void {
    this.mode = 'idle';
    this.status();
  }

  deactivate(): void {
    if (this.mode.startsWith('drag')) cancelPreview();
    this.mode = 'idle';
    setOverlay({});
    useEditor.setState({ hover: null });
  }

  private status(): void {
    setStatus({
      hint: 'Щёлкните предмет — выбрать, потяните — сдвинуть. Правой кнопкой — двигать план. Выбранную комнату можно тащить и вращать ручкой ⟳ (Shift — шаг 15°). Двойной клик по комнате — переименовать.',
      acceptsLength: false,
    });
  }

  pointerDown(e: ToolPointer): void {
    const s0 = useEditor.getState();
    const finish = s0.workspace === 'finish';
    // «Отделка»: полотно пола выбранной комнаты — ручка ⟳ поворачивает, сам пол тащится
    const grip = finish && e.button === 0 ? this.layoutGripNow() : null;
    if (grip && dist(layoutHandlePoint(grip, s0.view.scale), e.world) * s0.view.scale <= LAYOUT_HANDLE_RADIUS_PX * (e.pointerType === 'touch' ? 1.6 : 1)) {
      this.grip = grip;
      this.startWorld = e.world;
      this.startScreen = e.screen;
      this.lastScreen = e.screen;
      this.mode = 'pendingLayoutTurn';
      return;
    }
    this.pointerDownInner(e);
    if (!finish) return;
    const s = useEditor.getState();
    const sameRoom =
      grip && s.selection.kind === 'room' && roomAt(getDerived(variant()).rooms, e.world)?.key === grip.room.key && roomAt(getDerived(variant()).rooms, s.selection.point)?.key === grip.room.key;
    if (grip && sameRoom && (this.mode === 'pendingRoom' || this.mode === 'idle' || this.mode === 'pan')) {
      this.grip = grip;
      this.mode = 'pendingLayout';
      return;
    }
    // «Отделка»: объекты только выбираются — никаких перетаскиваний, поворотов, правки формы
    if (this.mode !== 'idle' && this.mode !== 'pan') this.mode = e.pointerType === 'mouse' ? 'idle' : 'pan';
  }

  /** Полотно пола у выбранной комнаты (слой «Отделка» виден и не заблокирован). */
  private layoutGripNow(): LayoutGrip | null {
    const s = useEditor.getState();
    if (s.selection.kind !== 'room' || !s.project.layers.finish?.visible || s.project.layers.finish.locked) return null;
    const v = variant();
    const rooms = getDerived(v).rooms;
    const r = roomAt(rooms, s.selection.point);
    return layoutGrip(v, s.project, r ? rooms.find((x) => x.key === r.key) : null);
  }

  private pointerDownInner(e: ToolPointer): void {
    if (e.button !== 0) return;
    const s = useEditor.getState();
    const v = variant();
    const d = getDerived(v);
    const tol = tolerance(e);
    this.startWorld = e.world;
    this.startScreen = e.screen;
    this.lastScreen = e.screen;
    this.base = v;
    // объекты скрытых своих слоёв мышью не выбираются, заблокированных — не двигаются
    const vis = shownByStatus(visibleVariant(v, s.project), s.project, s.rebuildView, s.rebuildFurn);
    // мышью по пустому месту план не двигаем (для этого ПКМ), пальцем — двигаем
    const passive: Mode = e.pointerType === 'mouse' ? 'idle' : 'pan';

    // локальный треугольник предупреждения (ТЗ v2 §14) — открыть пункт в списке ⚠ и подсветить место
    if (s.project.layers.furniture.visible && !s.pickWall) {
      const ws = getWarnings(v, passageRule(s.project.settings), s.project.materials);
      const sel = s.selection;
      const selected = sel.kind === 'furniture' ? sel.ids : sel.kind === 'opening' ? [sel.id] : [];
      const m = hitMark(warningMarks(ws, { focus: s.warnFocus, selected, merge: MARK_MERGE_PX / s.view.scale }), e.world, 12 / s.view.scale);
      // слитый значок: следующий клик — следующий пункт из него
      const w = m ? { key: m.keys.includes(s.warnFocus ?? '') ? m.keys[(m.keys.indexOf(s.warnFocus!) + 1) % m.keys.length] : m.keys[0] } : null;
      if (w) {
        useEditor.setState({ warningsOpen: true, warnFocus: w.key });
        this.mode = 'idle';
        return;
      }
    }
    // «Шов сюда»: ждём клик по порогу, краю проёма или грани стены (14.12.2026)
    if (s.seamPick) {
      const pick = s.seamPick;
      const line = seamLineAt(v, e.world, Math.max(tol, 40));
      useEditor.setState({ seamPick: null });
      if (line) seamHere(pick.id, line.a, line.b, pick.offset);
      else flash('Линия не найдена — щёлкните по порогу, краю проёма или грани стены');
      this.mode = 'idle';
      return;
    }
    // «Параллельно стене»: ждём клик по стене
    if (s.pickWall) {
      const wid = hitWall(d.geom, e.world, tol);
      useEditor.setState({ pickWall: null });
      if (wid) alignParallelToWall(wid);
      else flash('Стена не выбрана — «Параллельно стене» отменено');
      this.status();
      this.mode = 'idle';
      return;
    }

    // ручка поворота выбранной мебели (группа — вокруг общего центра)
    if (s.selection.kind === 'furniture' && furnitureRotatable(s, v, s.selection.ids)) {
      const h = furnitureRotateHandle(v, s.selection.ids, s.view.scale);
      if (h && dist(h.handle, e.world) * s.view.scale <= ROTATE_HANDLE_RADIUS_PX * (e.pointerType === 'touch' ? 1.6 : 1)) {
        this.rotateCenter = h.center;
        this.rotIds = s.selection.ids.filter((id) => v.furniture[id] && !v.furniture[id].host);
        this.rotDirs = wallDirections(d.geom);
        this.mode = 'pendingFurnRotate';
        return;
      }
    }

    // ручка поворота выбранной комнаты
    const selRoom = s.selection.kind === 'room' ? roomAt(d.rooms, s.selection.point) : null;
    if (selRoom && wallsEditable()) {
      const h = rotateHandlePoint(selRoom.labelPoint, s.view.scale);
      if (dist(h, e.world) * s.view.scale <= ROTATE_HANDLE_RADIUS_PX * (e.pointerType === 'touch' ? 1.6 : 1)) {
        this.rotateCenter = selRoom.labelPoint;
        this.mode = 'pendingRotate';
        return;
      }
    }

    // инженерия: точки и выбранная трасса — поверх всего, участки остальных трасс — после мебели
    const engAt = (stage: 'top' | 'segments'): boolean => {
      const eh = hitEng(vis, e.world, tol, s.selection, s.project.layers, stage);
      if (!eh) return false;
      const sel = s.selection;
      this.engHit = eh;
      if (eh.kind === 'point') {
        let ids: Id[];
        if (e.shift && sel.kind === 'points') ids = sel.ids.includes(eh.id) ? sel.ids.filter((x) => x !== eh.id) : [...sel.ids, eh.id];
        else if (sel.kind === 'points' && sel.ids.includes(eh.id)) ids = sel.ids;
        else ids = [eh.id];
        setSelection(ids.length ? { kind: 'points', ids } : { kind: 'none' });
        this.engIds = ids.includes(eh.id) ? ids : [];
        if (!this.engIds.length) {
          this.mode = passive;
          return true;
        }
      } else setSelection({ kind: 'route', id: eh.id, ...(eh.kind === 'vertex' ? { vertex: eh.index } : eh.kind === 'segment' ? { segment: eh.index } : {}) });
      const engObj = eh.kind === 'point' ? v.points[eh.id] : v.routes[eh.id];
      this.mode = engHitLocked(v, eh, s.project.layers) || (engObj && layerLocked(s.project, engObj)) ? passive : 'pendingEng';
      return true;
    };
    if (engAt('top')) return;

    // тёплый пол — по подписи зоны
    if (s.project.layers.heating.visible) {
      const hz = hitHeatLabel(vis, e.world, s.view.scale);
      if (hz) {
        setSelection({ kind: 'heat', id: hz });
        this.mode = passive;
        return;
      }
    }

    // проёмы и короба — поверх стен
    if (s.project.layers.walls.visible) {
      // вершина / сторона выбранного короба — изменить форму
      const bp = hitBoxPart(v, e.world, tol, s.selection);
      if (bp) {
        this.boxPart = bp;
        setSelection({ kind: 'box', ids: [bp.id], ...(bp.kind === 'vertex' ? { vertex: bp.index } : { edge: bp.index }) });
        this.mode = wallsEditable() ? 'pendingBoxPart' : passive;
        return;
      }
      // вершина / сторона перепада пола или потолка в выбранной комнате
      const lp = s.workspace === 'design' && s.project.settings.showLevels !== false && s.project.layers.rooms.visible ? hitLevelPart(v, e.world, tol, s.selection) : null;
      if (lp) {
        this.boxPart = lp;
        this.mode = wallsEditable() ? 'pendingBoxPart' : passive;
        return;
      }
      const oid = hitOpening(v, d.geom, e.world, tol);
      if (oid) {
        setSelection({ kind: 'opening', id: oid });
        this.openingId = oid;
        this.mode = wallsEditable() ? 'pendingOpening' : passive;
        return;
      }
      const bid = hitBox(v, e.world, tol);
      if (bid) {
        const sel = s.selection;
        let ids: Id[];
        if (e.shift && sel.kind === 'box') ids = sel.ids.includes(bid) ? sel.ids.filter((x) => x !== bid) : [...sel.ids, bid];
        else if (sel.kind === 'box' && sel.ids.includes(bid)) ids = sel.ids;
        else ids = [bid];
        setSelection(ids.length ? { kind: 'box', ids } : { kind: 'none' });
        this.boxIds = ids.includes(bid) ? ids : [];
        this.mode = wallsEditable() && this.boxIds.length ? 'pendingBox' : passive;
        return;
      }
    }
    // мебель и столешницы: вершины/стороны/вырезы столешницы — раньше шкафов, тело — после
    const fl = s.project.layers.furniture;
    const ctAt = (body: boolean) => {
      const h = fl.visible ? hitCountertop(vis, e.world, tol, s.selection, body) : null;
      if (!h) return false;
      selectCtHit(h);
      this.ctHit = h;
      this.mode = fl.locked || layerLocked(s.project, v.countertops[h.id]) ? passive : 'pendingCt';
      return true;
    };
    if (ctAt(false)) return;
    if (fl.visible) {
      const fid = hitFurniture(vis, e.world);
      if (fid) {
        const sel = s.selection;
        let ids: Id[];
        if (e.shift && sel.kind === 'furniture') {
          ids = sel.ids.includes(fid) ? sel.ids.filter((x) => x !== fid) : [...sel.ids, fid];
        } else if (sel.kind === 'furniture' && sel.ids.includes(fid)) ids = sel.ids;
        // постоянная группа (комплект) выбирается целиком; Alt — один предмет из неё
        else ids = e.alt ? [fid] : groupMembers(v, fid);
        setSelection(ids.length ? { kind: 'furniture', ids } : { kind: 'none' });
        this.furnitureIds = ids.includes(fid) ? ids : [];
        this.grabbed = fid;
        const anyLocked = this.furnitureIds.some((id) => v.furniture[id] && layerLocked(s.project, v.furniture[id]));
        this.mode = !fl.locked && !anyLocked && this.furnitureIds.length ? 'pendingFurniture' : passive;
        return;
      }
    }
    if (ctAt(true)) return;
    if (engAt('segments')) return;

    if (wallsEditable()) {
      const nodeId = hitNode(v, e.world, tol);
      if (nodeId) {
        this.mode = 'pendingNode';
        this.nodeId = nodeId;
        return;
      }
    }
    if (s.project.layers.walls.visible) {
      const wallId = hitWall(d.geom, e.world, tol);
      if (wallId) {
        const sel = s.selection;
        let ids: Id[];
        if (e.shift && sel.kind === 'walls') {
          ids = sel.ids.includes(wallId) ? sel.ids.filter((x) => x !== wallId) : [...sel.ids, wallId];
        } else if (sel.kind === 'walls' && sel.ids.includes(wallId)) {
          ids = sel.ids;
        } else {
          ids = [wallId];
        }
        setSelection(ids.length ? { kind: 'walls', ids } : { kind: 'none' });
        this.wallIds = ids.includes(wallId) ? ids : [];
        this.mode = wallsEditable() && this.wallIds.length ? 'pendingWall' : passive;
        return;
      }
    }

    const room = s.project.layers.rooms.visible ? roomAt(d.rooms, e.world) : null;
    // Уже выбранную комнату можно тащить целиком; первый клик только выбирает (иначе пальцем не подвигать план).
    const sel = s.selection;
    const alreadySelected = room && sel.kind === 'room' && roomAt(d.rooms, sel.point)?.key === room.key;
    if (room && alreadySelected && wallsEditable()) {
      this.mode = 'pendingRoom';
      return;
    }
    setSelection(room ? { kind: 'room', point: room.labelPoint } : { kind: 'none' });

    const u = s.project.underlay;
    const ul = s.project.layers.underlay;
    if (u && ul.visible && !ul.locked && underlayContains(u, e.world)) {
      this.baseUnderlay = u;
      this.mode = 'pendingUnderlay';
      return;
    }
    this.mode = passive;
  }

  pointerMove(e: ToolPointer): void {
    const moved = dist(e.screen, this.startScreen) > DRAG_THRESHOLD_PX;
    switch (this.mode) {
      case 'pendingNode':
        if (moved) {
          this.align.reset();
          this.mode = 'dragNode';
          setSelection({ kind: 'node', id: this.nodeId! });
        }
        break;
      case 'pendingWall':
        if (moved) this.mode = 'dragWall';
        break;
      case 'pendingUnderlay':
        if (moved) this.mode = 'dragUnderlay';
        break;
      case 'pendingOpening':
        if (moved) this.mode = 'dragOpening';
        break;
      case 'pendingFurniture':
        if (moved) {
          this.mode = 'dragFurniture';
          this.furnitureAligner.reset();
          this.furnitureFrom = null;
          {
            const g0 = this.base?.furniture[this.grabbed ?? this.furnitureIds[0]];
            if (this.base && g0) this.roomLock.start(this.base, { x: g0.x, y: g0.y });
          }
        }
        break;
      case 'pendingBox':
        if (moved) this.mode = 'dragBox';
        break;
      case 'pendingBoxPart':
        if (moved && this.boxPart) {
          this.boxDrag.begin(this.base!, this.boxPart, this.startWorld);
          this.mode = 'dragBoxPart';
        }
        break;
      case 'pendingEng':
        if (moved && this.engHit) {
          this.engDrag.begin(this.base!, this.engHit, this.startWorld, this.engIds);
          this.mode = 'dragEng';
        }
        break;
      case 'pendingCt':
        if (moved && this.ctHit) {
          this.ctDrag.begin(this.base!, this.ctHit, this.startWorld);
          this.mode = 'dragCt';
        }
        break;
      case 'pendingFurnRotate':
        if (moved) this.mode = 'dragFurnRotate';
        break;
      case 'pendingLayout':
        if (moved) {
          this.base = variant();
          this.mode = 'dragLayout';
        }
        break;
      case 'pendingLayoutTurn':
        if (moved) {
          this.base = variant();
          this.mode = 'dragLayoutTurn';
        }
        break;
      case 'pendingRotate':
        if (moved) {
          this.roomPlan = prepareRoomMove(this.base!, this.rotateCenter);
          this.mode = this.roomPlan ? 'dragRotate' : 'idle';
        }
        break;
      case 'idle':
        if (e.pointerType === 'mouse') this.updateHover(e);
        break;
      case 'pendingRoom':
        if (moved) {
          this.roomPlan = prepareRoomMove(this.base!, this.startWorld);
          if (this.roomPlan) {
            this.roomFaces = exteriorFaces(this.roomPlan.variant, new Set(this.roomPlan.wallIds));
            this.roomCornerPts = roomCorners(this.roomPlan);
            // если комната уже прижата к стене — упор действует с первого движения
            this.roomStuck = snapRoomDelta(this.roomPlan.contour, this.roomFaces, { x: 0, y: 0 }, 0.5).faces;
            this.mode = 'dragRoom';
          } else this.mode = 'pan';
        }
        break;
      case 'pan':
        panBy(e.screen.x - this.lastScreen.x, e.screen.y - this.lastScreen.y);
        break;
    }
    this.lastScreen = e.screen;

    if (this.mode === 'dragNode') this.dragNode(e);
    else if (this.mode === 'dragWall') this.dragWall(e);
    else if (this.mode === 'dragRoom') this.dragRoom(e);
    else if (this.mode === 'dragOpening') this.dragOpening(e);
    else if (this.mode === 'dragFurniture') this.dragFurniture(e);
    else if (this.mode === 'dragBox') this.dragBox(e);
    else if (this.mode === 'dragCt') this.ctDrag.move(e);
    else if (this.mode === 'dragEng') this.engDrag.move(e);
    else if (this.mode === 'dragBoxPart') this.boxDrag.move(e);
    else if (this.mode === 'dragRotate') this.dragRotate(e);
    else if (this.mode === 'dragFurnRotate') this.dragFurnRotate(e);
    else if (this.mode === 'dragLayout' && this.grip) {
      const s = useEditor.getState();
      previewVariant(moveLayout(this.base!, this.grip, sub(e.world, this.startWorld), e.alt ? 0 : 10 / s.view.scale));
      setOverlay({ labels: [{ at: e.world, text: 'Полотно пола · Alt — без прилипания к углам' }] });
    } else if (this.mode === 'dragLayoutTurn' && this.grip) {
      const r = turnLayout(this.base!, this.grip, this.startWorld, e.world, e.shift);
      previewVariant(r.variant);
      setOverlay({ labels: [{ at: e.world, text: `Направление рядов ${Math.round(r.angle * 10) / 10}° · Shift — шаг 15°` }] });
    } else if (this.mode === 'dragUnderlay' && this.baseUnderlay) {
      const dx = e.world.x - this.startWorld.x;
      const dy = e.world.y - this.startWorld.y;
      previewUnderlay(moveUnderlay(this.baseUnderlay, dx, dy));
    }
  }

  /** Что подсветить под курсором — то, что выберется кликом. */
  private updateHover(e: ToolPointer): void {
    const s = useEditor.getState();
    const v = variant();
    const d = getDerived(v);
    const tol = tolerance(e);
    const layers = s.project.layers;
    let hover: Hover = null;
    const selRoom = s.selection.kind === 'room' ? roomAt(d.rooms, s.selection.point) : null;
    const opening = layers.walls.visible ? hitOpening(v, d.geom, e.world, tol) : null;
    const box = layers.walls.visible ? hitBox(v, e.world, tol) : null;
    const vis = shownByStatus(visibleVariant(v, s.project), s.project, s.rebuildView, s.rebuildFurn);
    const item = layers.furniture.visible ? hitFurniture(vis, e.world) : null;
    const engTop = hitEng(vis, e.world, tol, s.selection, layers, 'top');
    const engSeg = engTop ? null : hitEng(vis, e.world, tol, s.selection, layers, 'segments');
    const heat = layers.heating.visible ? hitHeatLabel(vis, e.world, s.view.scale) : null;
    const ctEdgeHit = layers.furniture.visible ? hitCountertop(vis, e.world, tol, s.selection, false) : null;
    const ctBody = layers.furniture.visible && !item ? hitCountertop(vis, e.world, tol, s.selection, true) : null;
    const wall = layers.walls.visible ? hitWall(d.geom, e.world, tol) : null;
    const room = layers.rooms.visible ? roomAt(d.rooms, e.world) : null;
    const fh = s.selection.kind === 'furniture' && furnitureRotatable(s, v, s.selection.ids) ? furnitureRotateHandle(v, s.selection.ids, s.view.scale) : null;
    const lg = s.workspace === 'finish' ? this.layoutGripNow() : null;
    if (s.pickWall) hover = wall ? { kind: 'wall', id: wall } : null;
    else if (lg && dist(layoutHandlePoint(lg, s.view.scale), e.world) * s.view.scale <= LAYOUT_HANDLE_RADIUS_PX) hover = { kind: 'rotate' };
    else if (fh && dist(fh.handle, e.world) * s.view.scale <= ROTATE_HANDLE_RADIUS_PX) hover = { kind: 'rotate' };
    else if (selRoom && dist(rotateHandlePoint(selRoom.labelPoint, s.view.scale), e.world) * s.view.scale <= ROTATE_HANDLE_RADIUS_PX) {
      hover = { kind: 'rotate' };
    } else if (engTop) hover = engTop.kind === 'point' ? { kind: 'point', id: engTop.id } : { kind: 'route', id: engTop.id };
    else if (heat) hover = { kind: 'heat', id: heat };
    else if (opening) hover = { kind: 'opening', id: opening };
    else if (box) hover = { kind: 'box', id: box };
    else if (ctEdgeHit) hover = { kind: 'countertop', id: ctEdgeHit.id };
    else if (item) hover = { kind: 'furniture', id: item };
    else if (ctBody) hover = { kind: 'countertop', id: ctBody.id };
    else if (engSeg) hover = { kind: 'route', id: engSeg.id };
    else if (wall) hover = { kind: 'wall', id: wall };
    else if (room) hover = { kind: 'room', key: room.key };
    if (JSON.stringify(s.hover) !== JSON.stringify(hover)) useEditor.setState({ hover });
  }

  /** Короб: прямоугольный — с привязкой в угол/к стене и расстояниями, произвольный — сдвиг по сетке. */
  private dragBox(e: ToolPointer): void {
    const base = this.base!;
    const st = useEditor.getState().project.settings;
    let delta = sub(e.world, this.startWorld);
    const moving = new Set(this.boxIds);
    const b0 = base.boxes[this.boxIds[0]];
    if (this.boxIds.length === 1 && b0?.shape === 'rect') {
      const raw = { ...b0, x: b0.x + delta.x, y: b0.y + delta.y };
      const b = st.snapObjects ? snapBox(base, raw, moving, tolerance(e, 14)) : raw;
      previewVariant(updateBoxes(base, [b.id], { x: b.x, y: b.y, rotation: b.rotation }));
      const frame = { ...b, type: 'box', elevation: 0, height: 3000, clearance: 0 };
      setOverlay({ dims: distanceDims(base, frame, moving, st.unit) });
      return;
    }
    if (st.snapGrid) delta = { x: Math.round(delta.x / st.gridStep) * st.gridStep, y: Math.round(delta.y / st.gridStep) * st.gridStep };
    previewVariant(translateBoxes(base, this.boxIds, delta));
  }

  /** Поворот комнаты ручкой: Shift — шаг 15°, без Shift — по 1°. */
  private dragRotate(e: ToolPointer): void {
    const plan = this.roomPlan!;
    const c = this.rotateCenter;
    const a0 = Math.atan2(this.startWorld.y - c.y, this.startWorld.x - c.x);
    const a1 = Math.atan2(e.world.y - c.y, e.world.x - c.x);
    let deg = ((a1 - a0) * 180) / Math.PI;
    while (deg > 180) deg -= 360;
    while (deg <= -180) deg += 360;
    deg = e.shift ? Math.round(deg / 15) * 15 : Math.round(deg);
    this.rotateAngle = deg;
    const t = { delta: { x: 0, y: 0 }, angle: deg };
    this.roomBlocked = roomMoveCollides(plan, t);
    previewVariant(applyRoomMove(plan, t));
    // на экране ось Y вниз: поворот по часовой — положительный; подписываем привычно (против часовой — плюс)
    // почти совпала со стеной соседа — при отпускании прилипнет: грань соседа подсвечена
    const stuck = this.roomBlocked ? null : stickRoomRotation(plan, t);
    setOverlay({
      guides: [{ from: c, to: e.world }, ...(stuck ? [{ from: stuck.face.a, to: stuck.face.b }] : [])],
      labels: [{ at: e.world, text: this.roomBlocked ? '✕ налезает на другую комнату' : `${-deg}°${stuck ? ' · прилипнет к стене' : ''}` }],
    });
  }

  /**
   * Поворот мебели ручкой вокруг центра группы: по 1°, Shift — шаг 15°; без Shift угол прилипает к направлению стены
   * (в пределах 3°, с точностью до 90° — для стен не под прямым углом). Одна команда при отпускании.
   */
  private dragFurnRotate(e: ToolPointer): void {
    const base = this.base!;
    const c = this.rotateCenter;
    const a0 = Math.atan2(this.startWorld.y - c.y, this.startWorld.x - c.x);
    const a1 = Math.atan2(e.world.y - c.y, e.world.x - c.x);
    let deg = wrap180(((a1 - a0) * 180) / Math.PI);
    const f0 = base.furniture[this.rotIds[0]];
    let toWall = false;
    if (e.shift) deg = Math.round(deg / 15) * 15;
    else {
      const snapped = f0 ? snapRotation(f0.rotation + deg, this.rotDirs, 3) : null;
      if (snapped !== null) {
        deg = wrap180(snapped - f0.rotation);
        toWall = true;
      } else deg = Math.round(deg);
    }
    this.rotateAngle = deg;
    previewVariant(rotateFurnitureAround(base, this.rotIds, deg, c));
    const shown = Math.round(-deg * 10) / 10;
    setOverlay({ guides: [{ from: c, to: e.world }], labels: [{ at: e.world, text: `${shown}°${toWall ? ' · по стене' : ''}` }] });
  }

  /** Проём едет вдоль стены (или перескакивает на другую стену под курсором). */
  private dragOpening(e: ToolPointer): void {
    const base = this.base!;
    const o = base.openings[this.openingId!];
    if (!o) return;
    const st = useEditor.getState().project.settings;
    // берём за точку, а не за центр: сдвиг курсора = сдвиг проёма
    const grab = openingCenter(base, o);
    const target = grab ? add(e.world, sub(grab, this.startWorld)) : e.world;
    const free = e.alt || useEditor.getState().freeMove;
    const p = placeOpening(base, target, o, { tol: tolerance(e, 12), grid: st.snapGrid && !free, step: st.gridStep, snap: st.snapObjects && !free, except: o.id });
    if (!p) return;
    // на другой стене ниша встаёт с той стороны, где курсор; на своей сторону меняют в панели
    const cut = p.wallId !== o.wallId ? nicheOnWall(base, o, p.wallId, e.world).cut : o.cut;
    const next = updateOpening(base, o.id, { wallId: p.wallId, offset: p.offset, cut });
    previewVariant(next);
    setOverlay({ labels: placementLabels(next, p, st.unit), ...placementGuide(p) });
  }

  /** Мебель: привязка к стенам и соседям, во время переноса — расстояния с четырёх сторон. */
  private dragFurniture(e: ToolPointer): void {
    const base = this.base!;
    const st = useEditor.getState().project.settings;
    const delta = sub(e.world, this.startWorld);
    const moving = new Set(this.furnitureIds);
    if (this.furnitureIds.length === 1) {
      const f0 = base.furniture[this.furnitureIds[0]];
      const raw = { ...f0, x: f0.x + delta.x, y: f0.y + delta.y };
      const free = e.alt || useEditor.getState().freeMove;
      const room = this.roomLock.update(base, e.world, free);
      const r = placeItem(base, raw, moving, {
        room,
        free,
        backTurn: !free,
        onTop: loadPrefs().onFurniture ?? true,
        snap: st.snapObjects,
        limits: st.furnitureLimits && !free,
        tol: tolerance(e, 14),
        alignTol: tolerance(e, 10),
        release: tolerance(e, 32),
        aligner: this.furnitureAligner,
        ...(free ? {} : { from: this.furnitureFrom ?? { x: f0.x, y: f0.y } }),
      });
      const f = r.item;
      this.furnitureFrom = { x: f.x, y: f.y };
      // угловой модуль у другой стены разворачивается к ней (конструкция меняется вместе с переносом)
      // результат расстановки целиком: положение, поворот, конструкция, а также посадка (на тумбу, столешницу, в нишу) — 14.12.2026
      const next = { ...base, furniture: { ...base.furniture, [f.id]: { ...r.item, id: f0.id } } };
      previewVariant(next);
      setOverlay(
        r.niche
          ? { labels: [{ at: { x: f.x, y: f.y }, text: r.niche }] }
          : {
              guides: r.guides,
              alignGuides: r.alignGuides,
              alignTargets: r.alignTargets,
              dims: distanceDims(base, f, moving, st.unit),
              orient: [f],
              ...(r.backWall ? { backWall: r.backWall } : {}),
            },
      );
      return;
    }
    let next = base;
    // группа (комплект прихожей и т. п.) — как один предмет по габариту: прилипает к стенам, спинкой к стене (13.12.2026)
    const free = e.alt || useEditor.getState().freeMove;
    const frame = !free && st.snapObjects ? groupFrame(base, this.furnitureIds, this.grabbed) : null;
    const groupRoom = this.roomLock.update(base, e.world, free);
    if (frame) {
      const raw = { ...frame.item, x: frame.item.x + delta.x, y: frame.item.y + delta.y };
      const r = placeItem(base, raw, moving, {
        room: groupRoom,
        from: this.furnitureFrom ?? { x: frame.item.x, y: frame.item.y },
        backTurn: frame.back,
        snap: true,
        limits: st.furnitureLimits,
        tol: tolerance(e, 14),
        alignTol: tolerance(e, 10),
        release: tolerance(e, 32),
        aligner: this.furnitureAligner,
      });
      this.furnitureFrom = { x: r.item.x, y: r.item.y };
      const turn = wrap180(r.item.rotation - frame.item.rotation);
      next = Math.abs(turn) > 0.01 ? rotateFurnitureAround(base, this.furnitureIds, turn, { x: frame.item.x, y: frame.item.y }) : base;
      const d = { x: r.item.x - frame.item.x, y: r.item.y - frame.item.y };
      for (const id of this.furnitureIds) {
        const f = next.furniture[id];
        if (f) next = updateFurniture(next, [id], { x: f.x + d.x, y: f.y + d.y });
      }
      previewVariant(next);
      const g = next.furniture[this.grabbed!];
      setOverlay({ guides: r.guides, alignGuides: r.alignGuides, alignTargets: r.alignTargets, ...(g ? { dims: distanceDims(next, g, moving, st.unit) } : {}), ...(r.backWall ? { backWall: r.backWall } : {}) });
      return;
    }
    for (const id of this.furnitureIds) {
      const f = base.furniture[id];
      if (f) next = updateFurniture(next, [id], { x: f.x + delta.x, y: f.y + delta.y });
    }
    previewVariant(next);
    const g = next.furniture[this.grabbed!];
    setOverlay(g ? { dims: distanceDims(next, g, moving, st.unit) } : {});
  }

  /** Перенос комнаты: примагничивается к наружной грани соседней стены и скользит вдоль неё. */
  private dragRoom(e: ToolPointer): void {
    const plan = this.roomPlan!;
    const st = useEditor.getState().project.settings;
    let delta = sub(e.world, this.startWorld);
    if (st.snapGrid) {
      delta = { x: Math.round(delta.x / st.gridStep) * st.gridStep, y: Math.round(delta.y / st.gridStep) * st.gridStep };
    }
    const snap = st.snapObjects ? snapRoomDelta(plan.contour, this.roomFaces, delta, tolerance(e, 14), this.roomStuck, this.roomCornerPts) : { delta, faces: [] };
    this.roomStuck = snap.faces;
    this.roomDelta = snap.delta;
    this.roomBlocked = roomMoveCollides(plan, snap.delta);
    previewVariant(applyRoomMove(plan, snap.delta));
    const unit = st.unit;
    setOverlay({
      guides: snap.faces.map((f) => ({ from: f.a, to: f.b })),
      labels: [
        {
          at: e.world,
          text: this.roomBlocked
            ? '✕ налезает на другую комнату'
            : snap.corner
              ? 'угол к углу'
              : snap.faces.length
                ? 'прилегает к стене'
                : `Δx ${formatLength(snap.delta.x, unit)}  Δy ${formatLength(-snap.delta.y, unit)}`,
        },
      ],
    });
  }

  private dragNode(e: ToolPointer): void {
    const base = this.base!;
    const id = this.nodeId!;
    // место разделения прямой стены едет вдоль неё и встаёт на линии соседних стен; далеко в сторону или с Alt — как обычный узел
    const j = e.alt ? null : jointAt(base, id);
    if (j && Math.abs(cross(j.u, sub(e.world, j.a))) <= Math.max(tolerance(e, 40), 300)) {
      const st = useEditor.getState().project.settings;
      const t = snapAlong(dot(sub(e.world, j.a), j.u), j.length, st.snapObjects ? wallStops(base, j.a, j.b, j.walls.map((w) => w.id)) : [], tolerance(e, 10), st.snapGrid ? 10 : 1);
      const r = slideJoint(base, id, t.s);
      this.dragError = r.error ?? null;
      if (!r.error) previewVariant(r.variant);
      const at = add(j.a, scale(j.u, t.s));
      setOverlay({
        markers: [at],
        ...(t.stop && !r.error ? { alignGuides: [{ from: t.stop.ref, to: at }], alignTargets: [t.stop.ref] } : {}),
        labels: [
          ...lengthLabels(
            r.error ? variant() : r.variant,
            j.walls.map((w) => w.id),
          ),
          ...(r.error ? [{ at: e.world, text: `✕ ${r.error}` }] : []),
        ],
      });
      return;
    }
    const own = Object.values(base.walls).filter((w) => w.startNodeId === id || w.endNodeId === id);
    let snap = snapPoint(e.world, base, snapOptions(e, { excludeNodes: new Set([id]), excludeWalls: new Set(own.map((w) => w.id)) }));
    const st = useEditor.getState().project.settings;
    // магнитное выравнивание с другими углами — держит, пока курсор не уйдёт заметно дальше
    let aligned: AlignResult | null = null;
    if (st.snapObjects && alignable(snap)) {
      const targets = Object.values(base.nodes).filter((n) => n.id !== id);
      const r = this.align.apply(e.world, snap.point, targets, tolerance(e, 10), tolerance(e, 32));
      if (r.guides.length) {
        snap = { ...snap, point: r.point };
        aligned = r;
      }
    }
    // конец на грани другой стены (стык по грани) скользит по этой грани; Alt — свободно
    const face = e.alt ? undefined : teeFaceLines(base).get(id);
    if (face) {
      const u = normalize(face.u);
      snap = { ...snap, point: add(face.p, scale(u, dot(sub(e.world, face.p), u))) };
      aligned = null;
    }
    // закрепления (углы, длины, параллельность) держатся: соседние узлы подстраиваются; нельзя — остаётся последнее возможное
    const locked = lockedCorners(base, st.lock90);
    // Alt у конца на грани — свободно (угол примыкания не держим)
    // перетаскивание угла не крутит комнату: решение, где поворачиваются стены не у этого угла, не берём
    const noSpin = (r: SolveResult): SolveResult => (r.error || !turnsOtherWalls(base, r.moves, id, r.loosened) ? r : { ...r, error: 'Нельзя: повернулась бы вся комната (закреплённые углы)' });
    let solved = noSpin(solveMoves(base, { [id]: snap.point }, { locked, release: e.alt && teeFaceLines(base).has(id) ? new Set([id]) : undefined }));
    // нельзя (например, соседний угол закреплён) — угол скользит вдоль одной из своих стен, ближайшей к курсору
    if (solved.error && !e.alt && !face) {
      const p0 = base.nodes[id];
      let best: { d: number; point: Point; r: typeof solved } | null = null;
      for (const w of own) {
        if (!isSolidWall(w)) continue;
        const u = normalize(sub(base.nodes[w.startNodeId === id ? w.endNodeId : w.startNodeId], p0));
        if (!len(u)) continue;
        // по курсору (не по точке сетки — она может увести в другую сторону), шаг 10 мм
        const along = Math.round(dot(sub(e.world, p0), u) / 10) * 10;
        const point = add(p0, scale(u, along));
        const d = dist(point, e.world);
        if (best && d >= best.d) continue;
        const r = noSpin(solveMoves(base, { [id]: point }, { locked }));
        if (!r.error) best = { d, point, r };
      }
      if (best) {
        solved = best.r;
        snap = { ...snap, point: best.point };
        aligned = null;
      }
    }
    this.dragError = solved.error ?? null;
    const next = solved.error ? variant() : moveNodes(base, solved.moves);
    if (!solved.error) previewVariant(next);
    setOverlay({
      snap,
      alignGuides: aligned?.guides,
      alignTargets: aligned?.targets,
      labels: [
        ...lengthLabels(
          next,
          own.map((w) => w.id),
        ),
        ...(solved.error ? [{ at: e.world, text: `✕ ${solved.error}` }] : []),
      ],
    });
  }

  /** Поправка сдвига, чтобы ближайший конец переносимых стен встал точно в узел или угол другой стены. */
  private endpointSnap(base: Variant, ids: Id[], delta: Point, tol: number): Point | null {
    const moving = new Set<Id>();
    for (const id of ids) {
      const w = base.walls[id];
      if (w) moving.add(w.startNodeId).add(w.endNodeId);
    }
    const targets: Point[] = [];
    for (const nd of Object.values(base.nodes)) if (!moving.has(nd.id)) targets.push(nd);
    for (const gw of getDerived(base).geom.walls.values()) {
      if (gw.wall.kind === 'virtual' || moving.has(gw.wall.startNodeId) || moving.has(gw.wall.endNodeId)) continue;
      targets.push(...gw.polygon);
    }
    let best: Point | null = null;
    let bestD = tol;
    for (const id of moving) {
      const q = add(base.nodes[id], delta);
      for (const t of targets) {
        const d = dist(q, t);
        if (d < bestD) {
          bestD = d;
          best = sub(t, q);
        }
      }
    }
    return best;
  }

  /**
   * Перенос стен. По умолчанию одиночная стена идёт перпендикулярно себе, соседние тянутся.
   * Настройки «свободно» / «отсоединить» в панели; Ctrl и Shift при перетаскивании временно их переключают.
   * Связанная пара (стена соседней комнаты, наложенная на эту) едет вместе; Alt — только своя стена.
   */
  private dragWall(e: ToolPointer): void {
    const st = useEditor.getState().project.settings;
    const free = st.wallMoveFree !== e.ctrl || this.wallIds.length > 1;
    const detach = st.wallMoveDetach !== e.shift;
    const ids = e.alt ? this.wallIds : withPartners(this.base!, this.wallIds);
    const base = detach ? detachWalls(this.base!, ids) : this.base!;
    const unit = st.unit;

    let delta = sub(e.world, this.startWorld);
    let shiftText: string;
    const w0 = base.walls[this.wallIds[0]];
    const n = normalize(perp(sub(base.nodes[w0.endNodeId], base.nodes[w0.startNodeId])));
    if (!free) {
      let k = dot(delta, n);
      if (st.snapGrid) k = Math.round(k / st.gridStep) * st.gridStep;
      delta = scale(n, k);
    } else if (st.snapGrid) {
      delta = { x: Math.round(delta.x / st.gridStep) * st.gridStep, y: Math.round(delta.y / st.gridStep) * st.gridStep };
    }

    // концы стены прилипают к узлам и углам других стен (угол к углу)
    if (st.snapObjects) {
      const fix = this.endpointSnap(base, ids, delta, tolerance(e, 12));
      if (fix) delta = free ? add(delta, fix) : add(delta, scale(n, dot(fix, n)));
    }
    shiftText = free ? `Δx ${formatLength(delta.x, unit)}  Δy ${formatLength(-delta.y, unit)}` : `сдвиг ${formatLength(Math.abs(dot(delta, n)), unit)}`;

    // условная граница: концы скользят по стенам, к которым она примыкает (Alt — свободно)
    const w1 = this.base!.walls[this.wallIds[0]];
    if (this.wallIds.length === 1 && w1?.kind === 'virtual' && !e.alt) {
      const r = slideBoundary(this.base!, w1.id, delta);
      previewVariant(r.variant);
      setOverlay({ alignTargets: r.hosted, labels: [{ at: e.world, text: r.hosted.length ? 'по стене' : shiftText }] });
      return;
    }
    // одиночная стена: концы с закреплённым углом скользят по соседним стенам, угол не ломается
    let next: Variant;
    this.dragError = null;
    if (this.wallIds.length === 1 && !detach) {
      const locked = lockedCorners(base, st.lock90);
      const moves: Record<Id, Point> = {};
      for (const id of ids) Object.assign(moves, wallShiftMoves(base, id, delta, locked));
      // закреплённые длины и параллельность соседних стен держатся; нельзя — стена остаётся на последнем возможном месте
      const solved = solveMoves(base, moves, { locked });
      this.dragError = solved.error ?? null;
      next = solved.error ? variant() : moveNodes(base, solved.moves);
    } else next = translateWalls(base, ids, delta);
    if (!this.dragError) previewVariant(next);
    if (this.dragError) shiftText = `✕ ${this.dragError}`;
    const moved = new Set<Id>();
    for (const id of ids) {
      const w = next.walls[id];
      if (w) moved.add(w.startNodeId).add(w.endNodeId);
    }
    const touched = Object.values(next.walls)
      .filter((w) => moved.has(w.startNodeId) || moved.has(w.endNodeId))
      .map((w) => w.id);
    setOverlay({ labels: [...lengthLabels(next, touched), { at: e.world, text: shiftText }] });
  }

  pointerUp(): void {
    switch (this.mode) {
      case 'dragLayout':
        commitVariant('Сдвиг полотна пола', variant());
        setOverlay({});
        break;
      case 'dragLayoutTurn':
        commitVariant('Направление полотна пола', variant());
        setOverlay({});
        break;
      case 'dragNode':
        commitVariant('Перемещение узла', settle(variant()));
        if (this.dragError) flashBlocked(this.dragError);
        break;
      case 'dragWall':
        commitVariant(this.wallIds.length > 1 ? 'Перемещение стен' : 'Перемещение стены', settle(variant()));
        if (this.dragError) flashBlocked(this.dragError);
        break;
      case 'dragUnderlay':
        commitUnderlay('Перемещение подложки', useEditor.getState().project.underlay);
        break;
      case 'dragOpening':
        commitVariant('Перемещение проёма', variant());
        break;
      case 'dragFurniture':
        commitVariant('Перемещение мебели', variant());
        break;
      case 'dragBox':
        commitVariant('Перемещение короба', variant());
        break;
      case 'dragCt':
        this.ctDrag.end();
        break;
      case 'dragBoxPart':
        this.boxDrag.end();
        break;
      case 'dragEng':
        this.engDrag.end(this.engHit?.kind === 'point' ? 'Перенос точки' : 'Правка трассы');
        break;
      case 'dragFurnRotate':
        if (this.rotateAngle) commitVariant('Поворот мебели', variant());
        else cancelPreview();
        break;
      case 'dragRotate':
        if (this.roomBlocked) {
          cancelPreview();
          flash('Комната налезает на другую — поворот отменён');
        } else if (this.rotateAngle) {
          // почти совпала со стеной соседа — прилипает (стены станут связанной парой)
          const t = { delta: { x: 0, y: 0 }, angle: this.rotateAngle };
          const stuck = stickRoomRotation(this.roomPlan!, t);
          const final = stuck && !roomMoveCollides(this.roomPlan!, stuck.transform) ? stuck.transform : t;
          commitVariant('Поворот комнаты', finishRoomMove(this.roomPlan!, final));
          if (final !== t) flash('Комната прилипла к стене соседа');
        } else cancelPreview();
        this.roomPlan = null;
        break;
      case 'dragRoom': {
        if (this.roomBlocked) {
          cancelPreview();
          flash('Комната налезает на другую — перенос отменён');
          this.roomPlan = null;
          break;
        }
        const sel = useEditor.getState().selection;
        commitVariant('Перемещение комнаты', finishRoomMove(this.roomPlan!, this.roomDelta));
        if (sel.kind === 'room') setSelection({ kind: 'room', point: add(sel.point, this.roomDelta) });
        this.roomPlan = null;
        break;
      }
      case 'pendingNode':
        setSelection({ kind: 'node', id: this.nodeId! });
        break;
    }
    this.mode = 'idle';
    setOverlay({});
  }

  abortGesture(): void {
    if (this.mode.startsWith('drag')) cancelPreview();
    this.mode = 'idle';
    setOverlay({});
  }

  doubleClick(e: ToolPointer): void {
    const v0 = variant();
    // двойной клик по предмету из группы — только он
    if (useEditor.getState().project.layers.furniture.visible) {
      const fid = hitFurniture(((st) => shownByStatus(visibleVariant(v0, st.project), st.project, st.rebuildView, st.rebuildFurn))(useEditor.getState()), e.world);
      if (fid && v0.furniture[fid]?.groupId) {
        setSelection({ kind: 'furniture', ids: [fid] });
        return;
      }
    }
    if (useEditor.getState().workspace === 'finish') return; // «Отделка»: форму не меняем
    // двойной клик по стороне выбранного короба — новая точка контура
    const selB = useEditor.getState().selection;
    if (selB.kind === 'box' && selB.ids.length === 1 && wallsEditable()) {
      const b = v0.boxes[selB.ids[0]];
      const ne = b && !b.round ? polyNearestEdge({ points: boxPolygon(b) }, e.world) : null;
      if (b && ne && ne.d <= tolerance(e)) {
        const nb = boxInsertVertex(b, ne.k, e.world);
        commitVariant('Точка короба', updateBoxes(v0, [b.id], { shape: 'poly', points: nb.points }));
        setSelection({ kind: 'box', ids: [b.id], vertex: ne.k + 1 });
        return;
      }
    }
    // двойной клик по участку трассы — новая вершина (излом)
    const eh = hitEng(v0, e.world, tolerance(e), useEditor.getState().selection, useEditor.getState().project.layers);
    if (eh && eh.kind === 'segment') {
      const r = v0.routes[eh.id];
      const pts = routePoints(v0, r);
      const at = eh.index + 1;
      commitVariant('Излом трассы', updateRoute(v0, r.id, { points: [...pts.slice(0, at), e.world, ...pts.slice(at)], attach: [...r.attach.slice(0, at), null, ...r.attach.slice(at)] }));
      setSelection({ kind: 'route', id: r.id, vertex: at });
      return;
    }
    // двойной клик по стороне столешницы — новая вершина (чтобы сделать выступ или изменить форму)
    const ct = hitCountertop(v0, e.world, tolerance(e), useEditor.getState().selection, false);
    if (ct && ct.kind === 'edge' && !useEditor.getState().project.layers.furniture.locked) {
      const c = v0.countertops[ct.id];
      const ne = nearestEdge(c, e.world);
      const next = ctInsertVertex(c, ne.k, e.world);
      commitVariant('Точка на столешнице', updateCountertop(v0, c.id, next));
      setSelection({ kind: 'countertop', id: c.id, part: { kind: 'vertex', index: ne.k + 1 } });
      return;
    }
    const d = getDerived(variant());
    if (hitWall(d.geom, e.world, tolerance(e))) return;
    const room = roomAt(d.rooms, e.world);
    if (room) {
      const named = d.rooms.find((r) => r.key === room.key);
      if (named) renameRoom(named);
    }
  }

  cancel(): boolean {
    if (useEditor.getState().seamPick) {
      useEditor.setState({ seamPick: null });
      flash('«Шов сюда» отменён');
      return true;
    }
    if (useEditor.getState().pickWall) {
      useEditor.setState({ pickWall: null });
      this.status();
      return true;
    }
    if (this.mode !== 'idle') {
      this.abortGesture();
      return true;
    }
    if (useEditor.getState().selection.kind !== 'none') {
      setSelection({ kind: 'none' });
      return true;
    }
    return false;
  }
}

function lengthLabels(v: Variant, wallIds: Id[]): OverlayLabel[] {
  const unit = useEditor.getState().project.settings.unit;
  const out: OverlayLabel[] = [];
  for (const id of wallIds) {
    const w = v.walls[id];
    if (!w) continue;
    const a = v.nodes[w.startNodeId];
    const b = v.nodes[w.endNodeId];
    out.push({ at: midpoint(a, b), text: formatLength(dist(a, b), unit) });
  }
  return out;
}

/** Поворачивается ли хоть одна стена, не касающаяся узла nodeId (больше 0,3°). */
function turnsOtherWalls(v: Variant, moves: Record<Id, Point>, nodeId: Id, loosened = false): boolean {
  for (const w of Object.values(v.walls)) {
    // стене с 🔒 длиной иначе не подстроиться — она может повернуться в незакреплённых углах
    if (loosened && w.lockLength) continue;
    if (!isSolidWall(w) || w.startNodeId === nodeId || w.endNodeId === nodeId) continue;
    if (!moves[w.startNodeId] && !moves[w.endNodeId]) continue;
    const a0 = v.nodes[w.startNodeId];
    const b0 = v.nodes[w.endNodeId];
    const a = moves[w.startNodeId] ?? a0;
    const b = moves[w.endNodeId] ?? b0;
    const u0 = normalize(sub(b0, a0));
    const u = normalize(sub(b, a));
    if (!len(u0) || !len(u)) continue;
    if (Math.abs(Math.atan2(cross(u0, u), dot(u0, u))) > (0.3 * Math.PI) / 180) return true;
  }
  return false;
}

/** Выбранную мебель можно поворачивать ручкой: слой виден и не заблокирован, предметы не в заблокированных слоях. */
function furnitureRotatable(s: ReturnType<typeof useEditor.getState>, v: Variant, ids: Id[]): boolean {
  const fl = s.project.layers.furniture;
  return fl.visible && !fl.locked && ids.some((id) => v.furniture[id] && !v.furniture[id].host) && !ids.some((id) => v.furniture[id] && layerLocked(s.project, v.furniture[id]));
}

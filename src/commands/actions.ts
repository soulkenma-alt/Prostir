// Действия пользователя, общие для панелей, контекстного меню и горячих клавиш.
// Каждое изменение модели проходит через commitVariant/commitUnderlay → попадает в историю.
import { nearestWindow, windowPose } from '../geometry/walls/windowLink';
import { resetOrDeleteMaterial } from './finishActions';
import { withOverrides } from '../model/sizeProfiles';
import { isStdMaterial } from '../model/finishCatalog';
import { deleteHeatZone } from './heatActions';
import { getDerived, type NamedRoom } from '../geometry/derived';
import type { Diagnostic } from '../geometry/walls/diagnostics';
import { roomAt } from '../geometry/walls/rooms';
import { partnersOf, withPartners } from '../geometry/walls/pairs';
import { midpoint } from '../geometry/vec';
import { straightRuns } from '../geometry/walls/runs';
import { getActiveVariant } from '../model/factory';
import { fitMessage, fitResize } from '../model/cabinet';
import { fitAuto, isBuiltInFridgeCabinet } from '../model/fridgeFit';
import { isFridgeSurround } from '../model/kitchenAppliance';
import {
  deleteNode,
  deleteWallPairs,
  demolishWalls,
  fixDiagnostic,
  alignShiftedChecked,
  restoreWalls,
  setWallStep,
  slideJoint,
  detachWalls,
  flipWalls,
  moveNodesChecked,
  moveWalls,
  setCornerLock,
  setRoomName,
  setWallAngleChecked,
  setRunLengthChecked,
  setWallLengthChecked,
  splitWallAt,
  type EditResult,
  updateWalls,
  type WallProps,
} from '../model/ops';
import {
  deleteBoxes,
  deleteOpenings,
  normDeg,
  updateBoxes,
  duplicateFurniture,
  rotateFurniture,
  updateFurniture,
  updateOpening,
} from '../model/items';
import { axes } from '../geometry/furniture/furniture';
import { groupBounds, parallelDelta } from '../geometry/furniture/furnitureRotate';
import { rotateFurnitureAround, setGroup } from '../model/items';
import { wallSnapLines } from '../geometry/furniture/furnitureSnap';
import { dist, dot, normalize, sub } from '../geometry/vec';
import type { FurnitureItem, Id, Opening, Point, WallKind } from '../model/types';
import { renameRoomLabel } from '../model/roomOps';
import { corners, lockedCorners } from '../geometry/walls/corners';
import { addParallelWall, splitRoomAcross, clearRelation, makeRelation, setCornerAngle, setLengthLock, setRoomAngleAt, type CornerTurn } from '../model/wallConstraints';
import { alignToLine, type LineOptions } from '../model/wallLine';
import { deleteRoomAction } from './roomActions';
import { boxRemoveVertex } from '../geometry/walls/boxShape';
import { deleteCountertop, deleteCutout, removeCtVertex } from './countertopActions';
import { deletePointsAction, deleteRouteAction, removeRouteVertex } from './engActions';
import { activeProfile, commitVariant, designOnly, flash, flashBlocked, setSelection, useEditor } from '../store/editor';
import { lowerHeight } from '../model/sizeProfiles';
import { askDeleteBought } from './ownershipActions';
import { autoFixtures, deleteWithFixtures } from './fixtureActions';

const v = () => getActiveVariant(useEditor.getState().project);
/** Закреплённые углы 90° текущего варианта. */
const locks = () => lockedCorners(v(), useEditor.getState().project.settings.lock90);

function wallsLocked(): boolean {
  const l = useEditor.getState().project.layers.walls;
  if (l.locked) flash('Слой «Стены» заблокирован');
  return l.locked;
}

export function deleteSelection(): void {
  if (designOnly('Удаление')) return;
  const sel = useEditor.getState().selection;
  if (sel.kind === 'material') {
    if (!isStdMaterial(sel.id)) resetOrDeleteMaterial(sel.id);
    return;
  }
  if (sel.kind === 'room') {
    const room = selectedRoom();
    if (room) deleteRoomAction(room);
    return;
  }
  if (sel.kind === 'walls') {
    if (wallsLocked()) return;
    // у связанной пары удаляется общий участок обеих стен, комнаты объединяются
    const pair = sel.ids.some((id) => partnersOf(v(), id).length > 0);
    commitVariant(pair ? 'Удаление общей стены' : sel.ids.length > 1 ? 'Удаление стен' : 'Удаление стены', deleteWallPairs(v(), sel.ids));
    setSelection({ kind: 'none' });
  } else if (sel.kind === 'node') {
    if (wallsLocked()) return;
    commitVariant('Удаление узла', deleteNode(v(), sel.id));
    setSelection({ kind: 'none' });
  } else if (sel.kind === 'opening') {
    if (wallsLocked()) return;
    commitVariant('Удаление проёма', deleteOpenings(v(), [sel.id]));
    setSelection({ kind: 'none' });
  } else if (sel.kind === 'furniture') {
    if (furnitureLocked()) return;
    const remove = () => deleteWithFixtures(sel.ids, () => setSelection({ kind: 'none' }));
    // купленную — сначала спросить: убрать с плана или удалить насовсем
    if (!askDeleteBought(sel.ids, remove)) remove();
  } else if (sel.kind === 'box') {
    if (wallsLocked()) return;
    // выбрана вершина одного короба — удаляем точку контура
    if (sel.vertex !== undefined && sel.ids.length === 1) {
      const b = v().boxes[sel.ids[0]];
      const nb = b ? boxRemoveVertex(b, sel.vertex) : null;
      if (!nb) flash('У короба должно остаться минимум 3 угла');
      else {
        commitVariant('Удалить точку короба', updateBoxes(v(), [b.id], { shape: 'poly', points: nb.points }));
        setSelection({ kind: 'box', ids: [b.id] });
      }
      return;
    }
    commitVariant('Удаление короба', deleteBoxes(v(), sel.ids));
    setSelection({ kind: 'none' });
  } else if (sel.kind === 'points') {
    deletePointsAction(sel.ids);
  } else if (sel.kind === 'route') {
    if (sel.vertex !== undefined) removeRouteVertex(sel.id, sel.vertex);
    else deleteRouteAction(sel.id);
  } else if (sel.kind === 'heat') {
    deleteHeatZone(sel.id);
  } else if (sel.kind === 'countertop') {
    // выбрана точка — удаляем точку, вырез — вырез, иначе всю столешницу
    if (sel.part?.kind === 'vertex') removeCtVertex(sel.id, sel.part.index);
    else if (sel.part?.kind === 'cutout') deleteCutout(sel.id, sel.part.id);
    else deleteCountertop(sel.id);
  }
}

/** F: стены — перевернуть сторону толщины; дверь — сторону открывания (Shift — петли). */
export function flipSelection(hinge = false): void {
  if (designOnly('Переворот')) return;
  const sel = useEditor.getState().selection;
  if (sel.kind === 'opening') {
    if (wallsLocked()) return;
    const o = v().openings[sel.id];
    if (!o) return;
    commitVariant(hinge ? 'Петли двери' : 'Открывание двери', updateOpening(v(), o.id, flipOpeningSide(o, hinge ? 'hinge' : 'swing')));
    return;
  }
  if (sel.kind !== 'walls' || wallsLocked()) return;
  commitVariant('Переворот стороны', flipWalls(v(), sel.ids));
}

/** Перевернуть сторону открывания или петли (для шаблона и проёма). */
export function flipOpeningSide<T extends Pick<Opening, 'swing' | 'hinge'> & { cut?: Opening['cut'] }>(o: T, what: 'swing' | 'hinge'): T {
  // ниша: F — на другую сторону стены
  if (what === 'swing' && o.cut?.kind === 'recess') return { ...o, cut: { ...o.cut, side: o.cut.side === 'max' ? 'min' : 'max' } };
  return what === 'swing'
    ? { ...o, swing: o.swing === 'max' ? 'min' : 'max' }
    : { ...o, hinge: o.hinge === 'start' ? 'end' : 'start' };
}

export function furnitureLocked(): boolean {
  const l = useEditor.getState().project.layers.furniture;
  if (l.locked) flash('Слой «Мебель» заблокирован');
  return l.locked;
}

export function updateOpeningAction(id: Id, patch: Partial<Opening>, label = 'Свойства проёма'): void {
  if (wallsLocked()) return;
  commitVariant(label, updateOpening(v(), id, patch));
}

export function updateFurnitureAction(ids: Id[], patch0: Partial<FurnitureItem>, label = 'Свойства мебели'): void {
  if (furnitureLocked()) return;
  // новые размеры корпусной мебели — её конструкция подгоняется (у каждого предмета своя)
  let next = v();
  const notes: string[] = [];
  const lockNotes: string[] = [];
  for (const id of ids) {
    const f = next.furniture[id];
    if (!f) continue;
    let patch = patch0;
    // обрамление холодильника с автоподгонкой: размер, заданный вручную, закрепляется — подгонка его больше не меняет
    const dims = (['width', 'height', 'depth'] as const).filter((d) => patch[d] !== undefined && Math.abs(patch[d]! - f[d]) > 0.5);
    if (dims.length && (isFridgeSurround(f) || isBuiltInFridgeCabinet(f)) && fitAuto(f) && Object.values(next.furniture).some((x) => x.host?.cabinetId === f.id)) {
      const locks = [...new Set([...(f.fridgeFit?.locks ?? []), ...dims])];
      patch = { ...patch, fridgeFit: { ...f.fridgeFit, locks } };
      lockNotes.push(`закреплено вручную: ${dims.map((d) => ({ width: 'ширина', height: 'высота', depth: 'глубина' })[d]).join(', ')} (подгонка под холодильник их не меняет)`);
    }
    const fit = fitResize(f, patch);
    notes.push(...fit.notes);
    next = updateFurniture(next, [id], fit.patch);
    // кухонный модуль: какие размеры изменены после создания по профилю (§2.5)
    const g = withOverrides(f, next.furniture[id]);
    if (g !== next.furniture[id]) next = { ...next, furniture: { ...next.furniture, [id]: g } };
  }
  commitVariant(label, next);
  if (notes.length || lockNotes.length) flash([notes.length ? fitMessage([...new Set(notes)]) : '', ...lockNotes].filter(Boolean).join('. '));
}

/** Отступ задней грани от стены (сервисная зона): шкаф сдвигается так, что стена остаётся на месте. */
export function setWallGapAction(ids: Id[], gap: number): void {
  if (furnitureLocked()) return;
  if (!Number.isFinite(gap) || gap < 0) return flash('Отступ от стены — 0 или больше');
  let next = v();
  for (const id of ids) {
    const f = next.furniture[id];
    if (!f) continue;
    const d = gap - (f.wallGap ?? 0);
    const { uy } = axes(f);
    const { wallGap: _w, ...rest } = f;
    const moved: FurnitureItem = { ...rest, x: f.x + uy.x * d, y: f.y + uy.y * d, ...(gap > 0 ? { wallGap: gap } : {}) };
    next = { ...next, furniture: { ...next.furniture, [id]: withOverrides(f, moved) } };
  }
  commitVariant('Отступ от стены', next);
}

/** R / Shift+R — поворот выбранной мебели на 90°. */
export function rotateSelection(deg: number): boolean {
  if (designOnly('Поворот')) return false;
  const sel = useEditor.getState().selection;
  if (sel.kind === 'box') {
    if (wallsLocked()) return false;
    const variant = v();
    const ids = sel.ids.filter((id) => variant.boxes[id]?.shape === 'rect');
    if (!ids.length) return false;
    let next = variant;
    for (const id of ids) next = updateBoxes(next, [id], { rotation: normDeg(variant.boxes[id].rotation + deg) });
    commitVariant('Поворот короба', next);
    return true;
  }
  if (sel.kind !== 'furniture' || furnitureLocked()) return false;
  commitVariant('Поворот мебели', rotateFurniture(v(), sel.ids, deg));
  return true;
}

/** Копия выбранной мебели рядом (со сдвигом на ширину первого предмета). */
export function duplicateSelection(): void {
  if (designOnly('Копирование')) return;
  const sel = useEditor.getState().selection;
  if (sel.kind !== 'furniture' || furnitureLocked()) return;
  const first = v().furniture[sel.ids[0]];
  if (!first) return;
  const { ux } = axes(first);
  const r = duplicateFurniture(v(), sel.ids, { x: ux.x * (first.width + 100), y: ux.y * (first.width + 100) });
  const eng = autoFixtures(r.variant, r.ids);
  commitVariant('Копия мебели', eng.variant);
  if (eng.text) flash(eng.text);
  setSelection({ kind: 'furniture', ids: r.ids });
}

/** «Параллельно стене»: следующий клик по стене поворачивает выбранную мебель по её направлению. */
export function startParallelPick(): void {
  const sel = useEditor.getState().selection;
  if (sel.kind !== 'furniture' || furnitureLocked()) return;
  useEditor.setState({ pickWall: 'parallel' });
  useEditor.setState({ toolStatus: { hint: 'Параллельно стене: кликните по стене — мебель повернётся вдоль неё (на месте). Затем «К стене» — прижать. Esc — отмена.', acceptsLength: false } });
}

/**
 * Выбранная мебель — параллельно стене wallId: поворот на наименьший угол (до 45°) вокруг центра группы, без переноса.
 * Одна команда.
 */
export function alignParallelToWall(wallId: Id): void {
  const sel = useEditor.getState().selection;
  if (sel.kind !== 'furniture' || furnitureLocked()) return;
  const variant = v();
  const gw = getDerived(variant).geom.walls.get(wallId);
  const items = sel.ids.map((id) => variant.furniture[id]).filter((f) => f && !f.host);
  const b = groupBounds(items);
  if (!gw || !b || !items.length) return;
  const deg = parallelDelta(items[0].rotation, gw.a, gw.b);
  if (Math.abs(deg) < 1e-6) {
    flash('Уже параллельно этой стене');
    return;
  }
  commitVariant('Параллельно стене', rotateFurnitureAround(variant, items.map((f) => f.id), deg, b.center));
  flash(`Повёрнуто на ${Math.round(-deg * 10) / 10}° — параллельно стене`);
}

/** Прижать выбранный предмет спинкой к ближайшей стене. */
export function alignSelectionToWall(): void {
  if (designOnly('«К стене»')) return;
  const sel = useEditor.getState().selection;
  if (sel.kind !== 'furniture' || furnitureLocked()) return;
  const variant = v();
  const lines = wallSnapLines(getDerived(variant).geom);
  let next = variant;
  for (const id of sel.ids) {
    const f = variant.furniture[id];
    // ближайшая грань стены со стороны предмета — разворачиваем к ней спинкой
    let best: { rotation: number; d: number; out: Point } | null = null;
    for (const l of lines) {
      const d = dot(sub({ x: f.x, y: f.y }, l.a), l.out);
      if (d < 0) continue;
      const dir = normalize(sub(l.b, l.a));
      const t = dot(sub({ x: f.x, y: f.y }, l.a), dir);
      if (t < 0 || t > dist(l.a, l.b)) continue;
      if (!best || d < best.d) best = { rotation: ((Math.atan2(-l.out.x, l.out.y) * 180) / Math.PI + 360) % 360, d, out: l.out };
    }
    if (!best) continue;
    // спинка ложится на грань (с отступом сервисной зоны, если он есть): центр на половине глубины от стены
    const shift = best.d - f.depth / 2 - (f.wallGap ?? 0);
    next = updateFurniture(next, [id], {
      x: f.x - best.out.x * shift,
      y: f.y - best.out.y * shift,
      rotation: Math.round(best.rotation * 1e6) / 1e6,
    });
  }
  if (next === variant) flash('Рядом нет стены');
  else commitVariant('К стене', next);
}

export function updateSelectedWalls(ids: Id[], patch: Partial<WallProps>, label = 'Свойства стены'): void {
  if (wallsLocked()) return;
  commitVariant(label, updateWalls(v(), ids, patch));
}

/** Ступенька толщины участка: наружу (по умолчанию) или внутрь комнаты. */
export function changeWallStep(id: Id, inward: boolean): void {
  if (wallsLocked()) return;
  commitVariant(inward ? 'Ступенька внутрь' : 'Ступенька наружу', setWallStep(v(), id, inward));
}

/** Под демонтаж (у пары — только участок наложения) или обратно: несущая / перегородка. */
export function setWallKindAction(ids: Id[], kind: WallKind | 'demolish'): void {
  if (wallsLocked()) return;
  const base = v();
  if (kind === 'demolish') {
    const paired = ids.some((id) => partnersOf(base, id).length > 0);
    const next = demolishWalls(base, ids);
    if (next === base) return;
    commitVariant(paired ? 'Демонтаж общей стены' : 'Демонтаж стены', next);
    const nv = v();
    const left = ids.filter((id) => nv.walls[id]);
    setSelection(left.length ? { kind: 'walls', ids: left } : { kind: 'none' });
    return;
  }
  const restored = restoreWalls(base, ids);
  const live = ids.filter((id) => restored.walls[id]);
  const s = useEditor.getState().project.settings;
  // прежний тип — толщина та же; другой — по умолчанию для типа
  const same = live.every((id) => restored.walls[id].kind === kind);
  commitVariant(same ? 'Снять демонтаж' : 'Тип стены', same ? restored : updateWalls(restored, live, { kind, thickness: s.defaultThickness[kind] }));
}

/** «Исправить» в диагностике стен (⚠). */
export function fixDiagnosticAction(d: Diagnostic): void {
  if (wallsLocked()) return;
  const base = v();
  if (d.kind === 'shifted') {
    if (commitChecked('Совместить стены', alignShiftedChecked(base, d, locks()))) setSelection({ kind: 'none' });
    return;
  }
  const next = fixDiagnostic(base, d);
  if (next === base) return flash('Уже исправлено');
  commitVariant(d.fix ?? 'Исправить', next);
  setSelection({ kind: 'none' });
}

/** «Удалить общую стену»: общий участок пары удаляется в обеих стенах, комнаты объединяются. */
export function deleteSharedWall(id: Id): void {
  if (wallsLocked()) return;
  commitVariant('Удаление общей стены', deleteWallPairs(v(), [id]));
  setSelection({ kind: 'none' });
}

/** Правка с закреплениями: если нельзя — сообщение, план не меняется. */
function commitChecked(label: string, r: EditResult): boolean {
  if (r.error) {
    flashBlocked(r.error);
    return false;
  }
  if (r.variant !== v()) commitVariant(label, r.variant);
  return true;
}

/** «Открепить»: снять закрепления, которые мешали последней правке (углы, длины, параллельность). */
export function unlockBlockers(): void {
  const b = useEditor.getState().blockers;
  if (!b || wallsLocked()) return;
  let next = v();
  for (const id of b.nodes) if (next.nodes[id]) next = setCornerLock(next, id, 'off');
  for (const id of b.lengths) next = setLengthLock(next, id, false);
  for (const id of b.relations) next = clearRelation(next, id);
  commitVariant('Открепить', next);
  flash('Откреплено — повторите правку');
}

export function dismissBlockers(): void {
  useEditor.setState({ blockers: null });
}

export function changeWallLength(id: Id, length: number): void {
  if (wallsLocked()) return;
  commitChecked('Длина стены', setWallLengthChecked(v(), id, length, useEditor.getState().wallAnchor, locks()));
}

/** Место разделения стены: сдвинуть на расстояние s от её начала (углы комнаты стоят). */
export function slideJointAction(nodeId: Id, s: number): void {
  if (wallsLocked()) return;
  commitChecked('Место разделения стены', slideJoint(v(), nodeId, s));
}

export function toggleLengthLock(id: Id): void {
  if (wallsLocked()) return;
  const w = v().walls[id];
  if (w) commitVariant(w.lockLength ? 'Длина откреплена' : 'Длина закреплена', setLengthLock(v(), id, !w.lockLength));
}

/** Вторая выбранная стена становится параллельной (перпендикулярной) первой и закрепляется. */
export function makeRelationAction(a: Id, b: Id, kind: 'parallel' | 'perp'): void {
  if (wallsLocked()) return;
  commitChecked(kind === 'parallel' ? 'Параллельно' : 'Перпендикулярно', makeRelation(v(), a, b, kind, useEditor.getState().wallAnchor, locks()));
}

/** «В одну линию»: вторая выбранная стена — продолжение первой (20.12.2026). */
export function alignToLineAction(a: Id, b: Id, opt: LineOptions): void {
  if (wallsLocked()) return;
  const before = v();
  const r = alignToLine(before, a, b, opt, locks());
  if (commitChecked(opt.join ? 'Продолжить стену' : 'Стены в одну линию', r) && r.variant !== before) flash(opt.join ? 'Стена продолжает первую, комната придвинута' : 'Стены на одной линии');
}

export function clearRelationAction(id: Id): void {
  if (wallsLocked()) return;
  commitVariant('Закрепление снято', clearRelation(v(), id));
}

export function setRoomAngleAction(wallId: Id, nodeId: Id, deg: number): void {
  if (wallsLocked()) return;
  commitChecked('Угол комнаты', setRoomAngleAt(v(), wallId, nodeId, deg, locks()));
}

export function setCornerAngleAction(nodeId: Id, deg: number, turn: CornerTurn = 0): void {
  if (wallsLocked()) return;
  cornerWithFallback('Угол в узле', nodeId, deg, turn);
}

const TURN_NAMES: Record<string, string> = { 0: 'стена 1', 1: 'стена 2', both: 'обе стены' };

/** Угол в узле: выбранная стена не может повернуться — пробуем другую, затем обе; внизу — что повернулось и почему. */
function cornerWithFallback(label: string, nodeId: Id, deg: number, turn: CornerTurn): void {
  const base = v();
  const first = setCornerAngle(base, nodeId, deg, locks(), turn);
  if (!first.error) {
    if (first.variant !== base) commitVariant(label, first.variant);
    return;
  }
  for (const t of ([0, 1, 'both'] as CornerTurn[]).filter((x) => x !== turn)) {
    const r = setCornerAngle(base, nodeId, deg, locks(), t);
    if (r.error || r.variant === base) continue;
    commitVariant(label, r.variant);
    flash(`Повернулась ${TURN_NAMES[String(t)]}: ${TURN_NAMES[String(turn)]} не может (${first.error.replace(/^Нельзя: /, '')})`);
    return;
  }
  // подсветка того, что мешает, — от первой (запрошенной) попытки
  setCornerAngle(base, nodeId, deg, locks(), turn);
  flashBlocked(first.error);
}

/** Параллельная стена на расстоянии (в свету) от грани выбранной стены — через всю комнату. */
export function addParallelWallAction(wallId: Id, distance: number, kind: 'bearing' | 'partition', side?: 'min' | 'max'): void {
  if (wallsLocked()) return;
  const settings = useEditor.getState().project.settings;
  const props: WallProps = { kind, thickness: settings.defaultThickness[kind], alignment: 'right', height: settings.defaultHeight };
  commitChecked('Параллельная стена', addParallelWall(v(), wallId, distance, props, side));
}

/** «Разделить комнату»: перегородка поперёк стены через точку (ТЗ v2 §3). true — поставлена. */
export function splitRoomAction(wallId: Id, at: Point, kind: 'bearing' | 'partition', offset?: number): boolean {
  if (wallsLocked()) return false;
  const settings = useEditor.getState().project.settings;
  const props: WallProps = { kind, thickness: settings.defaultThickness[kind], alignment: 'center', height: settings.defaultHeight };
  const before = v();
  commitChecked('Разделить комнату', splitRoomAcross(v(), wallId, at, props, offset));
  return v() !== before;
}

export function changeWallAngle(id: Id, angleDeg: number): void {
  if (wallsLocked()) return;
  commitChecked('Направление стены', setWallAngleChecked(v(), id, angleDeg, useEditor.getState().wallAnchor, locks()));
}

/** Сдвиг стен на вектор; отрыв от соседних — по настройке «отсоединять». */
export function shiftWalls(ids: Id[], delta: Point): void {
  if (wallsLocked()) return;
  const detach = useEditor.getState().project.settings.wallMoveDetach;
  // связанная пара (стена соседней комнаты на этой) сдвигается вместе
  commitVariant(ids.length > 1 ? 'Сдвиг стен' : 'Сдвиг стены', moveWalls(v(), withPartners(v(), ids), delta, detach));
}

export function detachSelected(): void {
  const sel = useEditor.getState().selection;
  if (sel.kind !== 'walls' || wallsLocked()) return;
  commitVariant('Отсоединение стены', detachWalls(v(), sel.ids));
  flash('Стена отсоединена от соседних — теперь её можно двигать отдельно');
}

export function splitWall(id: Id, at?: Point): void {
  if (wallsLocked()) return;
  const variant = v();
  const w = variant.walls[id];
  if (!w) return;
  const p = at ?? midpoint(variant.nodes[w.startNodeId], variant.nodes[w.endNodeId]);
  const r = splitWallAt(variant, id, p);
  commitVariant('Разделение стены', r.variant);
  if (r.nodeId) setSelection({ kind: 'node', id: r.nodeId });
}

export function moveNodeTo(id: Id, p: Point): void {
  if (wallsLocked()) return;
  commitChecked('Перемещение узла', moveNodesChecked(v(), { [id]: p }, locks()));
}

export function renameRoom(room: NamedRoom): void {
  const rooms = useEditor.getState().project.layers.rooms;
  if (rooms.locked) {
    flash('Слой «Комнаты» заблокирован');
    return;
  }
  useEditor.setState({
    dialog: {
      kind: 'text',
      title: 'Название комнаты',
      initial: room.name,
      onSubmit: (name) => setRoomNameAction(room, name),
    },
  });
}

export function setRoomNameAction(room: NamedRoom, name: string): void {
  const trimmed = name.trim();
  if (!trimmed || trimmed === room.name) return;
  commitVariant(
    'Название комнаты',
    room.labelId ? renameRoomLabel(v(), room.labelId, trimmed) : setRoomName(v(), null, room.labelPoint, trimmed),
  );
}

/** Комната, выбранная сейчас (по точке выделения). */
export function selectedRoom(): NamedRoom | null {
  const s = useEditor.getState();
  if (s.selection.kind !== 'room') return null;
  const { rooms } = getDerived(getActiveVariant(s.project), s.project.settings.roomSort);
  const p = s.selection.point;
  return (roomAt(rooms, p) as NamedRoom | null) ?? null;
}

/** Сделать угол прямым (поворачивается выбранная в панели стена или обе). */
export function squareCornerAction(nodeId: Id, turn: CornerTurn = 0): void {
  if (wallsLocked()) return;
  cornerWithFallback('Угол 90°', nodeId, 90, turn);
}

/** Закрепить угол (любой величины — как есть) или открепить. */
export function toggleCornerLock(nodeId: Id): void {
  if (wallsLocked()) return;
  const variant = v();
  const c = corners(variant, useEditor.getState().project.settings.lock90).get(nodeId);
  if (!c) {
    flash('Закрепить можно угол, где сходятся две стены');
    return;
  }
  if (c.locked) commitVariant('Угол откреплён', setCornerLock(variant, nodeId, 'off'));
  else commitVariant('Угол закреплён', setCornerLock(variant, nodeId, 'on'));
}

/** Длина стороны комнаты по прямой из нескольких стен (runIndex — из straightRuns для стены id). */
export function changeRunLength(id: Id, runIndex: number, length: number): void {
  if (wallsLocked()) return;
  const cur = v();
  const run = straightRuns(cur, getDerived(cur), id)[runIndex];
  const w = cur.walls[id];
  if (!run || !w) return;
  const anchor = useEditor.getState().wallAnchor;
  // «точка на месте» выбранной стены → конец стороны с той же стороны
  const startToA = dot(sub(cur.nodes[w.endNodeId], cur.nodes[w.startNodeId]), sub(run.b, run.a)) > 0;
  const keep = anchor === 'center' ? 'center' : (anchor === 'start') === startToA ? 'a' : 'b';
  // стена у конца может чуть повернуться (косая перегородка) — длину досчитываем (2–3 шага)
  let res = setRunLengthChecked(cur, run, length, keep, locks());
  for (let k = 0; k < 3 && !res.error; k++) {
    const got = straightRuns(res.variant, getDerived(res.variant), id).find((r) => r.room === run.room);
    if (!got || Math.abs(got.length - length) < 0.05) break;
    const next = setRunLengthChecked(res.variant, got, length, keep, locks());
    if (next.error) break;
    res = next;
  }
  commitChecked('Длина стороны', res);
}

/** Сгруппировать выбранную мебель в постоянную группу (комплект) или разгруппировать. */
export function groupSelection(group: boolean): void {
  const sel = useEditor.getState().selection;
  if (sel.kind !== 'furniture' || furnitureLocked()) return;
  if (group && sel.ids.length < 2) return;
  commitVariant(group ? 'Сгруппировать' : 'Разгруппировать', setGroup(v(), sel.ids, group));
}

/** Стол-подоконник / шторы: привязать к ближайшему окну (встают по окну) или отвязать. */
export function setWindowLink(id: Id, link: boolean): void {
  if (furnitureLocked()) return;
  const variant = v();
  const f = variant.furniture[id];
  if (!f) return;
  if (!link) {
    const { opening: _o, ...rest } = f;
    void _o;
    commitVariant('Отвязать от окна', { ...variant, furniture: { ...variant.furniture, [id]: rest } });
    return;
  }
  const win = nearestWindow(variant, f, 3000);
  const pose = win ? windowPose(variant, f, win, true) : null;
  if (!win || !pose) return flash('Рядом нет окна (до 3 м от внутренней грани)');
  commitVariant('Привязать к окну', { ...variant, furniture: { ...variant.furniture, [id]: { ...f, ...pose, opening: { openingId: win } } } });
}

/** «Исправить» в ⚠ «Нижние модули в ряду разной высоты»: все модули ряда — высота нижних по активному профилю, на полу. */
export function alignRowHeightAction(ids: Id[]): void {
  const p = activeProfile();
  const h = lowerHeight(p.values);
  updateFurnitureAction(ids, { height: h, elevation: 0 }, 'Выровнять высоту ряда');
  flash(`Ряд выровнен: высота нижних ${h} мм (профиль «${p.name}»)`);
}

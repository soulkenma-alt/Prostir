import { useEffect, useMemo } from 'react';
import { openElevation } from './workspace';
import { copySelection, hasClip, pasteClip } from '../commands/clipboard';
import { useDismiss } from './popup';
import { toggleCornerLock, alignSelectionToWall, duplicateSelection, rotateSelection } from '../commands/actions';
import { deleteSelection, detachSelected, flipSelection, renameRoom, splitWall, updateSelectedWalls } from '../commands/actions';
import { saveAsMyModule } from '../commands/myModuleActions';
import { canMirror, mirrorItems } from '../commands/cabinetActions';
import { getDerived } from '../geometry/derived';
import { deleteRoomAction } from '../commands/roomActions';
import { hitBox, hitFurniture, hitNode, hitOpening, hitWall } from '../geometry/hit';
import { roomAt } from '../geometry/walls/rooms';
import { getActiveVariant } from '../model/factory';
import { fitView, setPanelCollapsed, setSelection, undo, useEditor, type Selection } from '../store/editor';

/** Открыть панель свойств выбранного (на телефоне — нижняя панель наполовину). */
export function openProperties(): void {
  setPanelCollapsed(false);
  useEditor.setState({ panelOpen: true, sheet: 'half', catalog: window.innerWidth <= 760 ? null : useEditor.getState().catalog });
}

/** Кнопка «…» на телефоне: меню действий для текущего выделения. */
export function openSelectionMenu(x: number, y: number): void {
  useEditor.setState({ contextMenu: { x, y, world: { x: 0, y: 0 }, fromSelection: true } });
}

type Target =
  | { kind: 'opening'; id: string }
  | { kind: 'furniture'; id: string }
  | { kind: 'node'; id: string }
  | { kind: 'wall'; id: string; kindOfWall: string }
  | { kind: 'room'; room: ReturnType<typeof getDerived>['rooms'][number] }
  | { kind: 'other'; sel: Selection };

/** Контекстное меню: правый клик мышью, долгое нажатие пальцем или «…». Только действия, без свойств. */
export function ContextMenu() {
  const menu = useEditor((s) => s.contextMenu);
  const project = useEditor((s) => s.project);
  const scale = useEditor((s) => s.view.scale);
  useDismiss(!!menu, () => useEditor.setState({ contextMenu: null }));

  const target = useMemo((): Target | null => {
    if (!menu) return null;
    const v = getActiveVariant(project);
    const d = getDerived(v);
    const sel = useEditor.getState().selection;
    if (menu.fromSelection) {
      switch (sel.kind) {
        case 'none':
          return null;
        case 'opening':
          return { kind: 'opening', id: sel.id };
        case 'furniture':
          return { kind: 'furniture', id: sel.ids[0] };
        case 'node':
          return { kind: 'node', id: sel.id };
        case 'walls':
          return { kind: 'wall', id: sel.ids[0], kindOfWall: v.walls[sel.ids[0]]?.kind ?? 'partition' };
        case 'room': {
          const r = roomAt(d.rooms, sel.point);
          return r ? { kind: 'room', room: d.rooms.find((x) => x.key === r.key)! } : null;
        }
        default:
          return { kind: 'other', sel };
      }
    }
    const tol = 14 / scale;
    if (project.layers.walls.visible) {
      const oid = hitOpening(v, d.geom, menu.world, tol);
      if (oid) return { kind: 'opening', id: oid };
    }
    if (project.layers.furniture.visible) {
      const fid = hitFurniture(v, menu.world);
      if (fid) return { kind: 'furniture', id: fid };
    }
    if (project.layers.walls.visible) {
      const bid = hitBox(v, menu.world, tol);
      if (bid) return { kind: 'other', sel: { kind: 'box', ids: [bid] } };
      const nodeId = hitNode(v, menu.world, tol * 0.7);
      if (nodeId) return { kind: 'node', id: nodeId };
      const wallId = hitWall(d.geom, menu.world, tol);
      if (wallId) return { kind: 'wall', id: wallId, kindOfWall: v.walls[wallId].kind };
    }
    // столешница, точка, трасса — то, что уже выбрано
    if (sel.kind === 'countertop' || sel.kind === 'points' || sel.kind === 'route' || sel.kind === 'box' || sel.kind === 'heat') return { kind: 'other', sel };
    const room = project.layers.rooms.visible ? roomAt(d.rooms, menu.world) : null;
    if (room) return { kind: 'room', room: d.rooms.find((r) => r.key === room.key)! };
    return null;
    // проект в зависимостях не нужен: меню строится на момент открытия
  }, [menu]);

  useEffect(() => {
    if (!target || menu?.fromSelection) return;
    if (target.kind === 'node') setSelection({ kind: 'node', id: target.id });
    if (target.kind === 'opening') setSelection({ kind: 'opening', id: target.id });
    if (target.kind === 'furniture') {
      const sel = useEditor.getState().selection;
      if (!(sel.kind === 'furniture' && sel.ids.includes(target.id))) setSelection({ kind: 'furniture', ids: [target.id] });
    }
    if (target.kind === 'wall') {
      const sel = useEditor.getState().selection;
      if (!(sel.kind === 'walls' && sel.ids.includes(target.id))) setSelection({ kind: 'walls', ids: [target.id] });
    }
    if (target.kind === 'room') setSelection({ kind: 'room', point: target.room.labelPoint });
    if (target.kind === 'other' && target.sel.kind === 'box') setSelection(target.sel);
  }, [target]);

  if (!menu) return null;
  const close = () => useEditor.setState({ contextMenu: null });
  const run = (fn: () => void) => () => {
    close();
    fn();
  };

  const finishWs = useEditor.getState().workspace === 'finish';
  const left = Math.max(8, Math.min(menu.x, window.innerWidth - 240));
  const top = Math.max(8, Math.min(menu.y, window.innerHeight - 340));
  const edit = <button onClick={run(openProperties)}>✎ Редактировать</button>;
  const del = (label = 'Удалить') => (
    <button className="danger" onClick={run(deleteSelection)}>
      {label} <kbd>Del</kbd>
    </button>
  );

  return (
    <>
      <div
        className="menu-backdrop"
        onPointerDown={close}
        onContextMenu={(e) => {
          e.preventDefault();
          close();
        }}
      />
      <div className="menu context" style={{ left, top }}>
        {finishWs && target && (
          <>
            {edit}
            {target.kind === 'wall' && <button onClick={run(() => openElevation(target.id))}>▭ Развёртка этой стены</button>}
            <hr />
          </>
        )}
        {!finishWs && target?.kind === 'wall' && (
          <>
            {edit}
            <button onClick={run(() => flipSelection())}>
              ⇄ Перевернуть сторону <kbd>F</kbd>
            </button>
            <button onClick={run(() => openElevation(target.id))}>▭ Развёртка этой стены</button>
            {!menu.fromSelection && <button onClick={run(() => splitWall(target.id, menu.world))}>✂ Разделить здесь</button>}
            <button onClick={run(() => splitWall(target.id))}>Разделить пополам</button>
            <button onClick={run(detachSelected)}>Отсоединить от соседних</button>
            <button
              onClick={run(() => {
                const kind = target.kindOfWall === 'bearing' ? 'partition' : 'bearing';
                const sel = useEditor.getState().selection;
                const ids = sel.kind === 'walls' ? sel.ids : [target.id];
                updateSelectedWalls(ids, { kind, thickness: project.settings.defaultThickness[kind] }, 'Тип стены');
              })}
            >
              {target.kindOfWall === 'bearing' ? 'Сделать перегородкой' : 'Сделать несущей'}
            </button>
            {del()}
            <hr />
          </>
        )}
        {!finishWs && target?.kind === 'opening' && (
          <>
            {edit}
            <button onClick={run(() => flipSelection())}>
              ⇅ Сторона открывания <kbd>F</kbd>
            </button>
            <button onClick={run(() => flipSelection(true))}>
              ⇆ Петли <kbd>Shift+F</kbd>
            </button>
            {del()}
            <hr />
          </>
        )}
        {!finishWs && target?.kind === 'furniture' && (
          <>
            {edit}
            <button onClick={run(duplicateSelection)}>
              ⧉ Копия рядом <kbd>Ctrl+D</kbd>
            </button>
            <button onClick={run(copySelection)}>
              Копировать <kbd>Ctrl+C</kbd>
            </button>
            <button onClick={run(() => rotateSelection(90))}>
              ⟳ Повернуть на 90° <kbd>R</kbd>
            </button>
            {(() => {
              const s = useEditor.getState();
              const ids = s.selection.kind === 'furniture' && s.selection.ids.includes(target.id) ? s.selection.ids : [target.id];
              return canMirror(getActiveVariant(s.project), ids) ? <button onClick={run(() => mirrorItems(ids))}>⇄ Отразить зеркально</button> : null;
            })()}
            <button onClick={run(alignSelectionToWall)}>К стене</button>
            <button onClick={run(() => saveAsMyModule(target.id))}>☆ В «Мои модули»</button>
            {del()}
            <hr />
          </>
        )}
        {!finishWs && target?.kind === 'node' && (
          <>
            <button onClick={run(() => toggleCornerLock(target.id))}>∟ Закрепить / открепить угол 90°</button>
            {del('Удалить узел со стенами')}
            <hr />
          </>
        )}
        {!finishWs && target?.kind === 'room' && (
          <>
            {edit}
            <button onClick={run(() => renameRoom(target.room))}>✎ Переименовать «{target.room.name}»</button>
            <button className="danger" onClick={run(() => deleteRoomAction(target.room))}>
              Удалить комнату <kbd>Del</kbd>
            </button>
            <hr />
          </>
        )}
        {!finishWs && target?.kind === 'other' && (
          <>
            {edit}
            {target.sel.kind === 'box' && (
              <button onClick={run(() => rotateSelection(90))}>
                ⟳ Повернуть на 90° <kbd>R</kbd>
              </button>
            )}
            {['box', 'points', 'route', 'countertop'].includes(target.sel.kind) && (
              <button onClick={run(copySelection)}>
                Копировать <kbd>Ctrl+C</kbd>
              </button>
            )}
            {del()}
            <hr />
          </>
        )}
        {!finishWs && hasClip() && (
          <button onClick={run(() => pasteClip(menu.world))}>
            Вставить сюда <kbd>Ctrl+V</kbd>
          </button>
        )}
        <button onClick={run(undo)}>
          ↶ Отменить последнее изменение <kbd>Ctrl+Z</kbd>
        </button>
        {useEditor.getState().selection.kind !== 'none' && (
          <button onClick={run(() => setSelection({ kind: 'none' }))}>
            Снять выделение <kbd>Esc</kbd>
          </button>
        )}
        <button onClick={run(fitView)}>⤢ Показать весь план</button>
      </div>
    </>
  );
}

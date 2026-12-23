// Правая панель: закреплённая шапка (что это, «Новый» / «Редактирование», свернуть) и закреплённые действия внизу.
import { SYSTEM_NAMES } from '../model/engCatalog';
import { pointName } from '../model/socketBlock';
import { boxRoleName } from '../geometry/walls/boxes';
import { openingName } from '../model/items';
import { CATEGORY_INFO, getMaterial } from '../model/finishCatalog';
import { alignSelectionToWall, deleteSelection, duplicateSelection, rotateSelection, selectedRoom } from '../commands/actions';
import { saveAsMyModule } from '../commands/myModuleActions';
import { canMirror, mirrorItems } from '../commands/cabinetActions';
import { rotateRoomBy } from '../commands/roomActions';
import { DOOR_STYLES, DOOR_TYPES, doorLeafStyle, doorMechanism } from '../geometry/walls/doors';
import { catalogEntry } from '../model/catalog';
import { pointSystem } from '../model/eng';
import { getActiveVariant } from '../model/factory';
import { roomType } from '../model/roomTypes';
import { setPanelCollapsed, useEditor, type ToolId } from '../store/editor';
import { switchTool, TOOL_NAMES } from '../tools';
import { Icon } from './icons';
import { hasBalconyDoor } from '../model/windowLayout';

type EditorState = ReturnType<typeof useEditor.getState>;

/** Инструменты со своими настройками в панели (режим «выбран инструмент рисования»). */
export const TOOLS_WITH_OPTIONS: ToolId[] = ['wall', 'rect', 'opening', 'kitchen', 'box', 'countertop', 'point', 'route', 'heat', 'furniture'];

const WALL_KIND = { bearing: 'Несущая стена', partition: 'Перегородка', virtual: 'Условная граница' } as const;

interface Head {
  title: string;
  type?: string;
  status?: 'new' | 'edit';
}

/** Режим инструмента: панель — про то, что будет нарисовано/поставлено. */
export function toolMode(s: EditorState): boolean {
  if (!TOOLS_WITH_OPTIONS.includes(s.tool)) return false;
  return s.tool !== 'furniture' || !!s.furnitureDraft;
}

/** Габариты предмета в шапке: Ш × Г × В, мм. */
// неразрывные пробелы: размеры и «мм» не разносятся по строкам (14.12.2026)
const dims = (f: { width: number; depth: number; height: number }) => `${Math.round(f.width)}\u00a0×\u00a0${Math.round(f.depth)}\u00a0×\u00a0${Math.round(f.height)}\u00a0мм`;

function headOf(s: EditorState): Head {
  if (toolMode(s)) {
    if ((s.tool === 'furniture' || s.tool === 'kitchen') && s.furnitureDraft) {
      return { title: s.furnitureDraft.name, type: `${catalogEntry(s.furnitureDraft.type)?.category ?? 'Мебель'} · ${dims(s.furnitureDraft)}`, status: 'new' };
    }
    if (s.tool === 'opening') return { title: openingName(s.openingTemplate, true), type: 'Инструмент', status: 'new' };
    if (s.tool === 'wall') return { title: s.newWall.kind === 'virtual' ? 'Граница' : 'Стена', type: 'Инструмент' };
    return { title: s.tool === 'box' ? boxRoleName(s.boxTemplate) : TOOL_NAMES[s.tool], type: 'Инструмент' };
  }
  const v = getActiveVariant(s.project);
  const sel = s.selection;
  const edit = (title: string, type?: string): Head => ({ title, type, status: 'edit' });
  switch (sel.kind) {
    case 'none':
      if (s.workspace === 'finish') return { title: 'Отделка квартиры', type: 'Сводка по комнатам' };
      return { title: 'Комнаты', type: 'Квартира' };
    case 'walls': {
      const w = v.walls[sel.ids[0]];
      return sel.ids.length > 1 ? edit(`Стен: ${sel.ids.length}`, 'Стены') : edit('Стена', w ? WALL_KIND[w.kind] : undefined);
    }
    case 'node': {
      const n = Object.values(v.walls).filter((w) => w.startNodeId === sel.id || w.endNodeId === sel.id).length;
      return edit('Узел', `стен в узле: ${n}`);
    }
    case 'room': {
      const r = selectedRoom();
      return edit(r?.name ?? 'Комната', r ? roomType(r.type).name : 'Комната');
    }
    case 'opening': {
      const o = v.openings[sel.id];
      if (!o) return edit('Проём');
      const look = doorLeafStyle(o);
      const door =
        o.kind === 'door'
          ? `${DOOR_TYPES.find((t) => t.id === doorMechanism(o))?.label ?? ''}${look !== 'solid' ? ', ' + (DOOR_STYLES.find((t) => t.id === look)?.label.toLowerCase() ?? '') : ''}`
          : undefined;
      return edit(openingName(o, true), o.kind === 'door' ? `${o.entrance ? 'входная, ' : ''}${door ?? ''}` : hasBalconyDoor(o) ? 'с балконной дверью' : undefined);
    }
    case 'furniture': {
      const f = v.furniture[sel.ids[0]];
      if (sel.ids.length > 1) return edit(`Предметов: ${sel.ids.length}`, 'Мебель');
      return edit(f?.name ?? 'Мебель', f ? `${catalogEntry(f.type)?.category ?? 'Мебель'} · ${dims(f)}` : undefined);
    }
    case 'box':
      return edit(
        sel.ids.length > 1 ? `Выбрано: ${sel.ids.length}` : boxRoleName(v.boxes[sel.ids[0]] ?? {}),
        sel.ids.length > 1 ? 'Короба, колонны, балки' : v.boxes[sel.ids[0]]?.role ? 'Конструкция' : 'Шахта, стояк',
      );
    case 'countertop':
      return edit('Столешница', 'Кухня');
    case 'points': {
      const p = v.points[sel.ids[0]];
      if (sel.ids.length > 1) return edit(`Точек: ${sel.ids.length}`, 'Инженерия');
      return edit(p ? pointName(p) : 'Точка', p ? SYSTEM_NAMES[pointSystem(p)] : undefined);
    }
    case 'route': {
      const r = v.routes[sel.id];
      if (!r) return edit('Труба или кабель');
      return edit(
        r.zone ? 'Зона тёплого пола' : r.system === 'vent' ? 'Воздуховод' : ['power', 'light', 'climate', 'lowvoltage'].includes(r.system) ? 'Кабель' : 'Труба',
        `${SYSTEM_NAMES[r.system]}${r.closed && !r.zone ? ', замкнутая' : ''}`,
      );
    }
    case 'material': {
      const m = getMaterial(s.project, sel.id);
      return edit(m?.name ?? 'Материал', m ? `Отделка: ${CATEGORY_INFO[m.category].name.toLowerCase()}` : 'Отделка');
    }
    case 'heat': {
      const z = v.heating?.[sel.id];
      return edit(z?.name || 'Тёплый пол', z ? { cable: 'Электрический, кабель', mat: 'Электрический, маты', water: 'Водяной' }[z.kind] : undefined);
    }
  }
}

export function PanelHeader() {
  const s = useEditor();
  const h = headOf(s);
  return (
    <div className="panel-head">
      <div className="panel-head-text">
        <div className="panel-head-title">{h.title}</div>
        <div className="panel-head-sub">
          {h.status && <span className={`badge ${h.status}`}>{h.status === 'new' ? 'Новый' : s.workspace === 'finish' ? 'Отделка' : 'Редактирование'}</span>}
          {h.type && <span>{h.type}</span>}
          {s.workspace === 'finish' && (s.finishMarked?.length ?? 0) > 0 && <span className="badge marked-count show-sm">отмечено комнат: {s.finishMarked.length}</span>}
        </div>
      </div>
      <button className="icon-btn hide-sm ui-icon-button" onClick={() => setPanelCollapsed(true)} title="Свернуть панель (изменения сохраняются)" aria-label="Свернуть панель">
        <Icon name="collapsePanel" size={18} />
      </button>
      <button
        className="icon-btn show-sm"
        onClick={() => useEditor.setState((st) => (st.panelOpen ? { panelOpen: false } : { panelOpen: true, sheet: 'half' }))}
        title={s.panelOpen ? 'Свернуть панель (выбор остаётся)' : 'Развернуть панель'}
        aria-label={s.panelOpen ? 'Свернуть панель' : 'Развернуть панель'}
      >
        {s.panelOpen ? '▾' : h.status ? 'Редактировать' : '▴'}
      </button>
    </div>
  );
}

/** Действия с объектом внизу панели; набор зависит от выбранного. */
export function PanelFooter() {
  const s = useEditor();
  const v = getActiveVariant(s.project);
  const sel = s.selection;
  if (toolMode(s)) {
    if ((s.tool !== 'furniture' && s.tool !== 'kitchen') || !s.furnitureDraft) return null;
    return (
      <div className="panel-foot">
        <button className="ui-control" onClick={() => switchTool('select')} title="Esc">
          <Icon name="close" size={16} /> <span>Отменить добавление</span>
        </button>
      </div>
    );
  }
  // у материала свои кнопки в панели; в «Отделке» объект не копируется, не поворачивается и не удаляется
  if (sel.kind === 'none' || sel.kind === 'material' || s.workspace === 'finish') return null;

  let del = 'Удалить';
  if (sel.kind === 'node') del = 'Удалить узел';
  if ((sel.kind === 'box' || sel.kind === 'route') && sel.vertex !== undefined) del = 'Удалить точку';
  if (sel.kind === 'countertop' && sel.part?.kind === 'vertex') del = 'Удалить точку';
  if (sel.kind === 'countertop' && sel.part?.kind === 'cutout') del = 'Удалить вырез';

  const room = sel.kind === 'room' ? selectedRoom() : null;
  const rectBox = sel.kind === 'box' && sel.ids.some((id) => v.boxes[id]?.shape === 'rect');
  const rotate = sel.kind === 'furniture' || rectBox ? rotateSelection : room ? (deg: number) => rotateRoomBy(room, deg) : null;
  const single = sel.kind === 'furniture' && sel.ids.length === 1 ? sel.ids[0] : null;
  const mirror = sel.kind === 'furniture' && canMirror(v, sel.ids);

  return (
    <div className="panel-foot">
      {rotate && (
        <>
          <button className="ui-control" onClick={() => rotate(-90)} title="Повернуть на 90° против часовой (Shift+R)" aria-label="Повернуть на 90° против часовой">
            <Icon name="rotateLeft" size={16} />
          </button>
          <button className="ui-control" onClick={() => rotate(90)} title="Повернуть на 90° по часовой (R)" aria-label="Повернуть на 90° по часовой">
            <Icon name="rotateRight" size={16} /> <span>90°</span>
          </button>
        </>
      )}
      {mirror && sel.kind === 'furniture' && (
        <button className="ui-control" onClick={() => mirrorItems(sel.ids)} title={single ? 'Зеркально: левое — справа; спинка остаётся у стены' : 'Вся расстановка зеркально'}>
          ⇄ <span>Отразить</span>
        </button>
      )}
      {sel.kind === 'furniture' && (
        <>
          <button className="ui-control" onClick={duplicateSelection} title="Ctrl+D">
            <Icon name="copy" size={16} /> <span>Копия</span>
          </button>
          <button onClick={alignSelectionToWall} title="Прижать спинкой к ближайшей стене">
            К стене
          </button>
          <button
            onClick={() => saveAsMyModule(single ?? sel.ids)}
            title={single ? 'Сохранить как свой шаблон: выбрать части (конструкция, размеры, наполнение, фасады, механизмы, отделка)' : 'Сохранить выбранные предметы группой мебели с расположением'}
          >
            В «Мои модули»
          </button>
        </>
      )}
      <button className="danger ui-control" onClick={deleteSelection} title="Delete">
        <Icon name="trash" size={16} /> <span>{del}</span>
      </button>
    </div>
  );
}

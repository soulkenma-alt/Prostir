import { glazeRoom, hasOuterWalls } from './WindowFill';
// Свойства комнаты и список комнат (с порядком, номерами и «входит в состав»).
import { useState } from 'react';
import { renameRoom, selectedRoom } from '../commands/actions';
import { applyRoomWallThickness, moveRoomTo, renameRoomAction, renameZoneAction, rotateRoomBy, setRoomPartOfAction, setRoomTypeAction } from '../commands/roomActions';
import { getDerived, type NamedRoom } from '../geometry/derived';
import { getActiveVariant } from '../model/factory';
import { roomWalls } from '../model/roomOps';
import { ROOM_TYPES, type RoomTypeId } from '../model/roomTypes';
import { formatArea, formatLengthWithUnit } from '../model/units';
import { setSelection, setSettings, useEditor } from '../store/editor';
import { savePrefs } from '../store/uiPrefs';
import { Check, LengthField, NumberField, Section, SectionGroup, TextField } from './fields';
import { levelsSummary, RoomLevelsBlock } from './RoomLevels';
import { setWorkspace } from './workspace';

export function RoomProps() {
  const project = useEditor((s) => s.project);
  const room = selectedRoom();
  const [rotate, setRotate] = useState(0);
  const diagonals = useEditor((s) => s.roomDiagonals);
  // только что обвели перепад — раздел «Уровни» раскрыт
  const focus = useEditor((s) => s.finishFocus);
  const levelFocus = focus && getActiveVariant(project).levelZones?.[focus] ? focus : null;
  if (!room) return <p className="muted">Комната больше не замкнута.</p>;
  const unit = project.settings.unit;
  const rooms = getDerived(getActiveVariant(project), project.settings.roomSort).rooms;
  const parents = rooms.filter((r) => !r.partOf && r.key !== room.key && r.labelId);
  const parts = rooms.filter((r) => r.partOf && r.partOf === room.labelId);
  const walls = roomWalls(getActiveVariant(project), room.labelPoint);
  const all = [...walls.own, ...walls.shared];
  const thick = (kind: 'bearing' | 'partition') => {
    const list = all.filter((w) => w.kind === kind).map((w) => getActiveVariant(project).walls[w.wallId]?.thickness ?? 0);
    return list.length ? Math.max(...list) : project.settings.defaultThickness[kind];
  };
  return (
    <div className="props">
      <TextField label="Название" value={room.name} onCommit={(name) => renameRoomAction(room, name)} />
      <label className="field">
        <span className="field-label">Тип (цвет на плане)</span>
        <select value={room.type} onChange={(e) => setRoomTypeAction(room, e.target.value as RoomTypeId)}>
          {ROOM_TYPES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <div className="kv-grid">
        <div className="kv">
          <span>Площадь (чистовая)</span>
          <b>{formatArea(room.area)}</b>
        </div>
        <div className="kv">
          <span>Периметр</span>
          <b>{formatLengthWithUnit(room.perimeter, unit)}</b>
        </div>
      </div>
      {parts.length > 0 && (
        <div className="kv">
          <span>Вместе с частями</span>
          <b>{formatArea(room.totalArea)}</b>
        </div>
      )}
      {room.boxesArea > 0 && (
        <div className="kv muted-row">
          <span>Короба вычтены</span>
          <span>{formatArea(room.boxesArea)}</span>
        </div>
      )}
      {hasOuterWalls(room) && (
        <button onClick={() => glazeRoom(room)} title="Выберутся стены комнаты, которые выходят на улицу, а рядом откроются настройки: сколько окон, ширина, высота. Окна появятся после «Поставить»">
          {room.type === 'balcony' ? 'Остеклить балкон…' : 'Добавить окна…'}
        </button>
      )}
      <button
        title="Неровная комната: впишите измеренные стороны и диагонали — программа построит точную форму"
        disabled={project.layers.walls.locked}
        onClick={() => useEditor.setState({ measureRoom: room.labelPoint })}
      >
        Обмер по диагоналям…
      </button>
      <Check
        label="Показывать диагонали на плане"
        checked={diagonals}
        onChange={(roomDiagonals) => {
          savePrefs({ roomDiagonals });
          useEditor.setState({ roomDiagonals });
        }}
      />

      {/* дополнительные разделы закрыты; новый объект — все закрыты (ТЗ «Регрессии» §13.2) */}
      <SectionGroup key={room.key + (levelFocus ?? '')} initial={levelFocus ? 'levels' : null}>
        <Section id="levels" title="Уровни" summary={levelsSummary(getActiveVariant(project), room)}>
          <RoomLevelsBlock room={room} />
        </Section>
        <Section title="Стены" summary={`несущие ${Math.round(thick('bearing'))} · перегородки ${Math.round(thick('partition'))} мм`}>
          <RoomWallsBlock room={room} bearing={thick('bearing')} partition={thick('partition')} />
        </Section>
        <Section title="Пол и отделка">
          <p className="muted small">Покрытие пола и слои — в рабочем пространстве «Отделка» (комната останется выбранной).</p>
          <button onClick={() => setWorkspace('finish')}>Открыть в «Отделке»</button>
        </Section>
        {room.zones.length > 0 && (
          <Section title="Зоны помещения" summary={`зон: ${room.zones.length}`}>
            {room.zones.map((z) => (
              <div key={z.key} className="zone-row">
                <TextField label={formatArea(z.area)} value={z.name} onCommit={(name) => z.labelId && renameZoneAction(z.labelId, name)} />
              </div>
            ))}
            <p className="muted small">Площадь комнаты — сумма зон. Границы зон — «Граница» → «Граница зоны».</p>
          </Section>
        )}
        <Section
          title="Связь с помещениями"
          summary={room.partOf ? `входит в «${parents.find((p) => p.labelId === room.partOf)?.name ?? '…'}»` : parts.length ? `частей: ${parts.length}` : 'самостоятельная'}
        >
          <label className="field">
            <span className="field-label">Входит в состав</span>
            <select value={room.partOf ?? ''} onChange={(e) => setRoomPartOfAction(room, e.target.value || null)}>
              <option value="">— самостоятельная комната</option>
              {parents.map((p) => (
                <option key={p.key} value={p.labelId!}>
                  {p.displayName}
                </option>
              ))}
            </select>
          </label>
          {parts.length > 0 && <p className="muted small">В её составе: {parts.map((x) => `${x.name} ${formatArea(x.area)}`).join(', ')}.</p>}
        </Section>
        <Section title="Геометрия и поворот">
          <div className="rotate-row">
            <NumberField label="Повернуть на" value={rotate} suffix="°" decimals={0} onCommit={setRotate} />
            <button className="primary" disabled={!rotate} onClick={() => rotateRoomBy(room, -rotate)}>
              Повернуть
            </button>
          </div>
          <p className="muted small">Или тяните ручку ⟳ над названием (Shift — шаг 15°). Плюс — против часовой стрелки.</p>
        </Section>
      </SectionGroup>
    </div>
  );
}

function RoomWallsBlock({ room, bearing, partition }: { room: NamedRoom; bearing: number; partition: number }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const [b, setB] = useState(bearing);
  const [p, setP] = useState(partition);
  return (
    <>
      <LengthField label="Несущие" value={b} unit={unit} min={10} onCommit={setB} />
      <LengthField label="Перегородки" value={p} unit={unit} min={10} onCommit={setP} />
      <button onClick={() => applyRoomWallThickness(room, { bearing: b, partition: p })}>Применить к стенам этой комнаты</button>
    </>
  );
}

const SORTS = [
  { id: 'manual', label: 'Свой', hint: 'Свой порядок: перетаскивайте комнаты в списке' },
  { id: 'name', label: 'Название', hint: 'По названию' },
  { id: 'area', label: 'Площадь', hint: 'По площади' },
] as const;

/** Список комнат: номера, «в т.ч.», сортировка, ручной порядок (перетаскивание или стрелки). */
export function RoomsList() {
  const project = useEditor((s) => s.project);
  const selection = useEditor((s) => s.selection);
  const sort = project.settings.roomSort;
  const d = getDerived(getActiveVariant(project), sort);
  const selectedKey = selection.kind === 'room' ? selectedRoom()?.key : null;
  const [drag, setDrag] = useState<string | null>(null);
  const mains = d.rooms.filter((r) => !r.partOf);
  return (
    <div className="rooms-list">
      <div className="sort-row">
        <span className="sort-seg-label" id="room-sort-label">
          Порядок:
        </span>
        <div className="segmented small-seg sort-seg" role="group" aria-labelledby="room-sort-label">
          {SORTS.map((s) => (
            <button aria-pressed={!!(sort === s.id)} key={s.id} title={s.hint} className={sort === s.id ? 'active' : ''} onClick={() => setSettings({ roomSort: s.id })}>
              {s.label}
            </button>
          ))}
        </div>
      </div>
      {d.rooms.length === 0 && <p className="muted">Комнат пока нет: замкните контур стенами или нарисуйте «Комнату».</p>}
      <ul className="rooms">
        {d.rooms.map((r) => {
          const mainIndex = mains.indexOf(r);
          const parts = d.rooms.filter((x) => x.partOf && x.partOf === r.labelId);
          return (
            <li
              key={r.key}
              className={`${r.key === selectedKey ? 'active' : ''} ${r.partOf ? 'part' : ''} ${drag === r.key ? 'dragging' : ''}`}
              draggable={!r.partOf}
              onDragStart={() => setDrag(r.key)}
              onDragEnd={() => setDrag(null)}
              onDragOver={(e) => !r.partOf && e.preventDefault()}
              onDrop={() => {
                const from = d.rooms.find((x) => x.key === drag);
                if (from && !r.partOf) moveRoomTo(from, mainIndex);
                setDrag(null);
              }}
              onClick={() => setSelection({ kind: 'room', point: r.labelPoint })}
              onDoubleClick={() => renameRoom(r)}
            >
              <span className="swatch" style={{ background: r.color }} />
              <span className="room-name">
                {r.displayName}
                {parts.length > 0 && <em> в т.ч. {parts.map((x) => `${x.name.toLowerCase()} ${formatArea(x.area)}`).join(', ')}</em>}
              </span>
              <b>{formatArea(r.partOf ? r.area : r.totalArea)}</b>
              {!r.partOf && (
                <span className="order-btns">
                  <button title="Выше" disabled={mainIndex <= 0} onClick={(e) => (e.stopPropagation(), moveRoomTo(r, mainIndex - 1))}>
                    ▲
                  </button>
                  <button title="Ниже" disabled={mainIndex >= mains.length - 1} onClick={(e) => (e.stopPropagation(), moveRoomTo(r, mainIndex + 2))}>
                    ▼
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <div className="kv total">
        <span>Общая площадь</span>
        <b>{formatArea(d.totalArea)}</b>
      </div>
    </div>
  );
}

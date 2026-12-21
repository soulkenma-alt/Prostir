// Раздел «Уровни» в свойствах комнаты («Проектирование», 20.12.2026): пол, потолок, высота помещения и перепады внутри комнаты.
import { deleteLevelZone, setRoomCeiling, setRoomFloorBase, squareLevelZone, updateLevelZone } from '../commands/levelActions';
import type { NamedRoom } from '../geometry/derived';
import { levelPieces, ownCeiling, roomCeiling, roomFloorBase, signed } from '../geometry/walls/levels';
import { getActiveVariant } from '../model/factory';
import { formatArea } from '../model/units';
import { useEditor } from '../store/editor';
import { switchTool } from '../tools';
import { NumberField, OptNumberField, TextField } from './fields';

/** Итог для заголовка раздела. */
export function levelsSummary(v: ReturnType<typeof getActiveVariant>, room: NamedRoom): string {
  const n = levelPieces(v).filter((x) => x.room.key === room.key).length;
  return `пол ${signed(roomFloorBase(v, room))} · потолок ${Math.round(roomCeiling(v, room))}${n ? ` · перепадов: ${n}` : ''}`;
}

export function RoomLevelsBlock({ room }: { room: NamedRoom }) {
  const v = getActiveVariant(useEditor((s) => s.project));
  const labelId = room.labelId;
  if (!labelId) return <p className="muted small">Назовите комнату — уровни привязываются к её названию.</p>;
  const base = roomFloorBase(v, room);
  const ceil = roomCeiling(v, room);
  // последний обведённый — первым
  const pieces = levelPieces(v)
    .filter((x) => x.room.key === room.key)
    .reverse();
  return (
    <>
      <div className="dim-fields">
        <OptNumberField label="Пол" value={base || undefined} suffix="мм" decimals={0} placeholder="0" onCommit={(x) => setRoomFloorBase(labelId, x)} />
        <OptNumberField label="Потолок" value={ownCeiling(v, labelId)} suffix="мм" decimals={0} placeholder={`${Math.round(ceil)}`} onCommit={(x) => setRoomCeiling(labelId, x)} />
      </div>
      <div className="kv">
        <span>Высота помещения</span>
        <b>{Math.round(ceil - base)} мм</b>
      </div>
      <p className="muted small">Всё от одного нуля — плиты перекрытия. Пол ниже нуля — с минусом (−30). Пустой потолок — по высоте стен.</p>
      {pieces.map((x) => {
        const floor = x.zone.surface === 'floor';
        const name = x.zone.name ?? (floor ? 'Перепад пола' : 'Перепад потолка');
        return (
          <div key={x.zone.id} className="floor-slot open">
            <div className="floor-editor">
              <TextField label={`${floor ? 'Пол' : 'Потолок'} · ${formatArea(x.area)}`} value={name} onCommit={(t) => updateLevelZone(x.zone.id, { name: t.trim() || undefined })} />
              <NumberField
                label={floor ? 'Выше пола комнаты на (ниже — с минусом)' : 'Ниже потолка комнаты на'}
                value={x.zone.delta}
                suffix="мм"
                decimals={0}
                min={floor ? -3000 : 0}
                onCommit={(delta) => updateLevelZone(x.zone.id, { delta })}
              />
              <p className="muted small">{floor ? `Отметка ${signed(base + x.zone.delta)}` : `Высота от нуля ${Math.round(ceil - x.zone.delta)} мм`}</p>
              <div className="level-actions">
                <button className="link-btn" title="Почти ровные стороны — ровно по стенам комнаты" onClick={() => squareLevelZone(x.zone.id, room.contour)}>
                  Выровнять стороны
                </button>
                <button className="link-btn" onClick={() => deleteLevelZone(x.zone.id)}>
                  Убрать перепад
                </button>
              </div>
            </div>
          </div>
        );
      })}
      {pieces.length > 0 && <p className="muted small">Контур перепада правится мышью: тяните его вершину или сторону на плане.</p>}
      <div className="pair-buttons">
        <button onClick={() => switchTool('floorLevel')} title="Обвести подиум, ступеньку или приямок">
          ＋ Перепад пола
        </button>
        <button onClick={() => switchTool('ceilingLevel')} title="Обвести часть комнаты, где потолок ниже">
          ＋ Перепад потолка
        </button>
      </div>
    </>
  );
}

import { cordsOn, showCords, withCord } from '../commands/cordActions';
import { getDerived } from '../geometry/derived';
import { isOn, openable, pressed } from './view3dOpen';
import { roomAt } from '../geometry/walls/rooms';
import { mechanismGeom } from '../geometry/kitchen/mechanism';
import { getActiveVariant } from '../model/factory';
import { View3D, type CameraView, type WallMode } from '../render/View3D';
import { useEditor } from '../store/editor';
import { DropMenu } from './Toolbar';

/** Основные режимы камеры — для всей квартиры и комнаты. */
const MODES: { id: CameraView; label: string; title: string }[] = [
  { id: 'persp', label: 'Перспектива', title: 'Свободная камера: левая кнопка — вращать в любую сторону, колесо — ближе/дальше, средняя или правая кнопка — сдвигать' },
  { id: 'iso', label: 'Изометрия', title: 'Без перспективы, наклон постоянный (35°): левая кнопка влево/вправо — поворот по кругу, колесо — масштаб, средняя или правая кнопка — сдвигать' },
];
/** Точные (ортогональные) виды: в комнате — по её осям, изнутри; у выбранного предмета («К выбранному») — относительно него. */
const SIDES: { id: CameraView; label: string }[] = [
  { id: 'top', label: 'Сверху' },
  { id: 'front', label: 'Спереди' },
  { id: 'back', label: 'Сзади' },
  { id: 'left', label: 'Слева' },
  { id: 'right', label: 'Справа' },
];
const VIEW_NAMES: Record<CameraView, string> = { persp: 'Перспектива', iso: 'Изометрия', top: 'Сверху', front: 'Спереди', back: 'Сзади', left: 'Слева', right: 'Справа', wall: 'На стену' };
const ROOM_TITLES: Partial<Record<CameraView, string>> = {
  top: 'Строго сверху на комнату — как план, но с объёмной мебелью',
  front: 'Изнутри комнаты на переднюю стену (дальнюю на плане), без перспективы',
  back: 'Изнутри комнаты на заднюю стену (ближнюю на плане)',
  left: 'Изнутри комнаты на левую стену',
  right: 'Изнутри комнаты на правую стену',
};
const isMode = (c: CameraView) => c === 'persp' || c === 'iso';

const WALLS: { id: WallMode; label: string }[] = [
  { id: 'solid', label: 'Обычные' },
  { id: 'transparent', label: 'Прозрачные' },
  { id: 'hidden', label: 'Скрытые' },
];

/**
 * Объёмный вид: та же модель, что и план; выбор кликом, правка — в панели справа.
 * Панель: что показать (вся квартира / выбранная комната / к выбранному), ракурс, стены; кнопки мебели — при выборе мебели.
 */
export function View3DArea() {
  const v3 = useEditor((s) => s.view3d);
  const selection = useEditor((s) => s.selection);
  const project = useEditor((s) => s.project);
  const set = (p: Partial<typeof v3>) => useEditor.setState({ view3d: { ...v3, ...p } });
  const rooms = getDerived(getActiveVariant(project)).rooms;
  const shown = v3.room ? roomAt(rooms, v3.room) : null;
  const selRoom = selection.kind === 'room' ? selection.point : null;
  const furnitureSel = selection.kind === 'furniture';
  const oneItem = furnitureSel && selection.ids.length === 1 ? getActiveVariant(project).furniture[selection.ids[0]] : undefined;
  const wallSel = selection.kind === 'walls' && selection.ids.length === 1 ? selection.ids[0] : null;
  // что показано: вся квартира — только перспектива и изометрия; комната — ещё виды по её осям; «К выбранному» — виды относительно предмета
  const scope: 'flat' | 'room' | 'object' = v3.focus > 0 ? 'object' : shown ? 'room' : 'flat';
  const camera: CameraView = scope === 'flat' && !isMode(v3.camera) ? 'persp' : scope === 'object' && v3.camera === 'wall' ? 'persp' : v3.camera;
  // повторный клик по виду — вернуть его (после сдвига или масштаба); перспектива и изометрия помнят свой ракурс
  const pick = (id: CameraView, extra: Partial<typeof v3> = {}) => set({ camera: id, ...extra, ...(id === camera && !isMode(id) ? { reset: v3.reset + 1 } : {}) });
  // механизмы с приблизительным ходом или без подтверждённого паспорта — пометка при открытых дверцах
  const mechNote = (() => {
    if (!v3.open) return null;
    const all = Object.values(getActiveVariant(project).furniture).filter((f) => f.cabinet?.mechanism && (!v3.openFor || v3.openFor.includes(f.id)));
    const bad = all.filter((f) => {
      const g = mechanismGeom(f, f.cabinet!);
      return g && (g.travelApprox || g.status !== 'confirmed' || g.conflicts.length);
    });
    if (!bad.length) return null;
    const gs = bad.map((f) => mechanismGeom(f, f.cabinet!)!);
    const what = [
      gs.some((g) => g.travelApprox) ? 'ход в 3D приблизительный' : '',
      gs.some((g) => g.status !== 'confirmed') ? 'монтаж не подтверждён паспортом' : '',
      gs.some((g) => g.conflicts.length) ? 'механизм с конфликтом не показан' : '',
    ]
      .filter(Boolean)
      .join('; ');
    return `Угловой механизм (${bad.map((f) => f.name).join(', ')}): ${what}.`;
  })();
  // две отдельные кнопки (14.12.2026): двери и окна квартиры — сами по себе, дверцы мебели — у выбранной, без выбора — у всей
  // выбрано то, у чего открывать нечего (диван, комната), — кнопки действуют на всю мебель
  const targets = furnitureSel || selection.kind === 'points' ? openable(getActiveVariant(project), selection.ids) : [];
  const whose = targets.length ? 'выбранного' : 'всей мебели, шкафов счётчиков и люков';
  const doors = { on: v3.open, for: v3.openFor ?? null };
  const fronts = { on: v3.hideFronts, for: v3.hideFor ?? null };
  const [doorsOn, frontsOn] = [isOn(doors, targets), isOn(fronts, targets)];
  const plan = getActiveVariant(project);
  const corded = withCord(plan);
  const cords = cordsOn(plan, corded);
  const openButtons = (
    <>
      <div className="segmented">
        <button
          aria-pressed={!!v3.openings}
          className={v3.openings ? 'active' : ''}
          onClick={() => set({ openings: !v3.openings })}
          title="Открыть все двери и створки окон квартиры: распашные — на 90°, створки внутрь, раздвижные — в сторону"
        >
          {v3.openings ? 'Закрыть двери' : 'Открыть двери'}
        </button>
      </div>
      <div className="segmented">
        <button
          aria-pressed={doorsOn}
          className={doorsOn ? 'active' : ''}
          onClick={() => {
            const s = pressed(doors, targets);
            set({ open: s.on, openFor: s.for });
          }}
          title={`Открыть дверцы и выдвинуть ящики у ${whose}`}
        >
          {doorsOn ? 'Закрыть дверцы мебели' : 'Открыть дверцы мебели'}
        </button>
        {v3.open && (
          <label className="angle-pick" title="Угол открывания дверец мебели">
            <input type="range" min={10} max={120} step={5} value={v3.angle} onChange={(e) => set({ angle: Number(e.target.value) })} />
            {v3.angle}°
          </label>
        )}
        <button
          aria-pressed={frontsOn}
          className={frontsOn ? 'active' : ''}
          onClick={() => {
            const s = pressed(fronts, targets);
            set({ hideFronts: s.on, hideFor: s.for });
          }}
          title={`Временно скрыть фасады у ${whose} — видно наполнение`}
        >
          Без фасадов
        </button>
      </div>
    </>
  );
  return (
    <div className="view3d-area">
      <View3D
        camera={camera}
        walls={v3.walls}
        open={v3}
        engNames={v3.engLabels !== false}
        focus={v3.focus}
        room={shown?.contour ?? null}
        reset={v3.reset}
        from={v3.from}
        wallId={camera === 'wall' ? v3.wall : null}
      />
      <div className="view3d-bar">
        <div className="segmented">
          <button
            aria-pressed={!!(!shown && !v3.focus)}
            className={!shown && !v3.focus ? 'active' : ''}
            onClick={() => set({ room: null, focus: 0, ...(isMode(v3.camera) ? {} : { camera: 'persp' as const }) })}
            title="Показать всю квартиру: перспектива или изометрия"
          >
            Вся квартира
          </button>
          <button
            className={shown ? 'active' : ''}
            disabled={!selRoom && !shown}
            onClick={() => (shown && !selRoom ? set({ room: null }) : selRoom && set({ room: selRoom, focus: 0 }))}
            title={selRoom || shown ? 'Только это помещение и его предметы; остальное временно скрыто' : 'Сначала выберите комнату (клик по полу)'}
          >
            Эта комната
          </button>
          <button onClick={() => set({ focus: v3.focus + 1 })} disabled={selection.kind === 'none'} title="Камера на выбранный объект (у мебели «Спереди» — со стороны фасада)">
            К выбранному
          </button>
        </div>
        <div className="segmented">
          <DropMenu btnClass="seg-drop" title={scope === 'flat' ? 'Тип проекции' : 'Тип просмотра'} button={<>Ракурс: {VIEW_NAMES[camera]} ▾</>}>
            {MODES.map((x) => (
              <button aria-pressed={!!(camera === x.id)} key={x.id} className={camera === x.id ? 'active' : ''} onClick={() => pick(x.id)} title={x.title}>
                {x.label}
              </button>
            ))}
            {scope === 'room' && (
              <>
                <p className="muted small menu-note">Изнутри комнаты, по её стенам:</p>
                {SIDES.map((x) => (
                  <button aria-pressed={!!(camera === x.id)} key={x.id} className={camera === x.id ? 'active' : ''} onClick={() => pick(x.id)} title={ROOM_TITLES[x.id]}>
                    {x.label}
                  </button>
                ))}
                <button
                  className={camera === 'wall' ? 'active' : ''}
                  disabled={!wallSel}
                  onClick={() => wallSel && pick('wall', { wall: wallSel })}
                  title={wallSel ? 'Изнутри комнаты прямо на выбранную стену — для сложных и непрямоугольных комнат' : 'Сначала выберите стену комнаты (клик по ней)'}
                >
                  Смотреть на выбранную стену
                </button>
              </>
            )}
            {scope === 'object' && (
              <>
                <p className="muted small menu-note">{oneItem ? `Точно — относительно «${oneItem.name}»:` : 'Точно — по выбранному:'}</p>
                {SIDES.map((x) => (
                  <button aria-pressed={!!(camera === x.id)} key={x.id} className={camera === x.id ? 'active' : ''} onClick={() => pick(x.id)}>
                    {x.label}
                  </button>
                ))}
              </>
            )}
          </DropMenu>
          <button
            className="seg-drop"
            onClick={() => set({ camera, reset: v3.reset + 1, ...(camera === 'wall' && wallSel ? { wall: wallSel } : {}) })}
            title={`Вернуть стандартный ракурс (${VIEW_NAMES[camera].toLowerCase()}) для того, что показано: ${scope === 'flat' ? 'вся квартира' : scope === 'room' ? 'комната' : 'выбранное'}`}
          >
            ⟲ Сбросить ракурс
          </button>
        </div>
        <div className="segmented">
          <DropMenu btnClass={`seg-drop ${v3.walls !== 'solid' || v3.ceiling ? 'on' : ''}`} keepOpen title="Стены и потолок" button={<>Что показать ▾</>}>
            <p className="muted small menu-note">Стены</p>
            {WALLS.map((x) => (
              <button aria-pressed={v3.walls === x.id} key={x.id} className={v3.walls === x.id ? 'active' : ''} onClick={() => set({ walls: x.id })}>
                {x.label}
              </button>
            ))}
            <hr />
            <button
              aria-pressed={!!v3.ceiling}
              className={v3.ceiling ? 'active' : ''}
              onClick={() => set({ ceiling: !v3.ceiling })}
              title="Показать потолки с отделкой (уровни, короба) и при виде снаружи; изнутри комнаты они видны всегда"
            >
              {v3.ceiling ? '✓ ' : ''}Потолок
            </button>
            <button
              aria-pressed={v3.engLabels !== false}
              className={v3.engLabels !== false ? 'active' : ''}
              onClick={() => set({ engLabels: v3.engLabels === false })}
              title="Таблички у выводов воды, сливов, радиаторов, щита и техники; видны вблизи"
            >
              {v3.engLabels !== false ? '✓ ' : ''}Подписи инженерии
            </button>
            <button
              aria-pressed={cords}
              className={cords ? 'active' : ''}
              disabled={!corded.length}
              onClick={() => showCords(undefined, !cords)}
              title={corded.length ? 'Шнуры от приборов до их розеток — сразу у всех; у одного прибора — в его свойствах' : 'Приборов с подведённой розеткой на плане нет'}
            >
              {cords ? '✓ ' : ''}Шнуры питания
            </button>
          </DropMenu>
        </div>
        {openButtons}
      </div>
      {mechNote && <div className="view3d-hint mech-note">{mechNote}</div>}
      <div className="view3d-hint">
        {camera === 'iso'
          ? 'Изометрия: левая кнопка влево/вправо — повернуть по кругу (наклон постоянный), колесо — масштаб, средняя или правая кнопка — сдвинуть.'
          : camera === 'persp'
            ? 'Клик — выбрать. левая кнопка — вращать, колесо — ближе/дальше, средняя или правая кнопка — сдвинуть.'
            : scope === 'room' && camera !== 'top'
              ? 'Вид изнутри комнаты: стены между камерой и выбранной стеной временно скрыты. Колесо — масштаб, средняя или правая кнопка — сдвинуть.'
              : 'Точный вид: колесо — масштаб, средняя или правая кнопка — сдвинуть. Вращать — в «Перспективе» или «Изометрии».'}
      </div>
    </div>
  );
}

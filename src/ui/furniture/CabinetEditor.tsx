// Редактор корпусной мебели в панели свойств. Порядок — по важности: размеры (свёрнуты в строку), схема шкафа
// (С фасадами / Без фасадов, детали кликаются), блок «Выбрано: …» с настройками только этой детали, затем
// раскрывающиеся группы (открыта одна): Конструкция, Фасады, Наполнение, Корпус и материалы, Размещение.
// Работает и для нового, ещё не поставленного предмета (id = DRAFT_ID): правки идут в него, а не в план.
import { useEffect, useState, type ReactNode } from 'react';
import { setShelfLevel } from '../../commands/cabinetActions';
import { cabinetOf, layoutOf, sectionWidthError } from '../../model/cabinet';
import { MECH_NAMES } from '../../model/cornerMechanism';
import { materialDef } from '../../model/materials';
import { formatLengthWithUnit } from '../../model/units';
import type { FurnitureItem, Id } from '../../model/types';
import { DRAFT_ID, pickCabinetPart, useEditor } from '../../store/editor';
import { loadPrefs, savePrefs } from '../../store/uiPrefs';
import { layoutFit, panelWidth } from '../layoutFit';
import { BodyGroup } from './CabinetBody';
import { FillGroup } from './CabinetFill';
import { FrontsGroup, HANDLES, HandlesGroup } from './CabinetFronts';
import { FrontSpansPanel } from './FrontSpansPanel';
import { CabinetPartCard, GROUP_TITLES, groupFor, type CabinetGroup } from './CabinetPartCard';
import { CabinetSketch, moveHandle } from './CabinetSketch';
import { ConfigGroup, LAYOUT_NAMES } from './CabinetStructure';
import { Fold, secOf } from './cabinetUi';
import { MechanismPanel } from './MechanismPanel';
import { changedParts, insertSpots, zonePartKey, type ZoneInsert, type ZonePreview } from './ZonePanel';
import { cabinetParts } from '../../geometry/furniture/cabinetParts';
import { zoneOfPart } from '../../model/cabinetStack';
import { findZone } from '../../model/sectionTree';
import { zoneIdOfPart } from './ZoneTreeUI';
import { Icon } from '../icons';

/** Открытая группа (одна — аккордеон) — своя у шкафа: другой объект открывается со свёрнутыми группами (ТЗ UX-кухни §8);
 * правка значения и пересоздание панели того же шкафа раскрытую группу не закрывают. Раскрытые размеры — общие. */
let lastOpen: CabinetGroup | null = null;
let lastOpenId: Id | null = null;
let lastSizes = false;

export function CabinetEditor({ f, sizes, placement }: { f: FurnitureItem; sizes?: ReactNode; placement?: ReactNode }) {
  const selection = useEditor((s) => s.selection);
  const draftPart = useEditor((s) => s.draftPart);
  const wide = useEditor((s) => s.panelWide);
  const unit = useEditor((s) => s.project.settings.unit);
  useEditor((s) => s.project);
  const c = cabinetOf(f);
  const part = f.id === DRAFT_ID ? draftPart : selection.kind === 'furniture' ? selection.part : undefined;
  const [openGroup, setOpen] = useState<CabinetGroup | null>(lastOpenId === f.id ? lastOpen : null);
  const [sizesOpen, setSizesOpen] = useState(lastSizes);
  const [sid, setSid] = useState<Id | null>(null);
  const [view, setView] = useState<'fronts' | 'inside'>('fronts');
  // «Показывать размеры» — только вид схемы (оба режима), помнит браузер; шкаф и его размеры не меняются
  const [dims, setDims] = useState(() => loadPrefs().cabDims ?? true);
  // предпросмотр правки зон (проект не меняется) и место вставки новой зоны
  const [preview, setPreview] = useState<ZonePreview | null>(null);
  const [insert, setInsert] = useState<ZoneInsert | null>(null);
  useEffect(() => {
    setPreview(null);
    setInsert(null);
    if (lastOpenId !== f.id) {
      lastOpenId = f.id;
      lastOpen = null;
      setOpen(null);
    }
  }, [f.id]);
  // открыта одна группа: открыли другую — прежняя свернулась (значения не меняются), повторный клик — свернуть
  const toggle = (g: CabinetGroup, on?: boolean) => setOpen((prev) => (lastOpen = (on ?? prev !== g) ? g : null));
  // выбрали деталь: её секция — текущая; внутренняя деталь — схема «Без фасадов». Группы не раскрываются сами:
  // настройки детали — в блоке «Выбрано» сразу под схемой, панель не прокручивается
  useEffect(() => {
    if (!part || !c) return;
    const s = secOf(part);
    if (s) setSid(s);
    if (
      groupFor(
        part,
        c.sections.find((x) => x.id === s),
      ) === 'fill'
    )
      setView('inside');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part]);
  // сменили тип зоны (дверь → откидной…): прежней детали нет — выбрать деталь той же зоны, чтобы схема её подсвечивала
  useEffect(() => {
    if (!part || !c) return;
    const sec = c.sections.find((x) => x.id === secOf(part));
    if (!sec) return;
    const parts = cabinetParts(f, c);
    if (parts.some((p) => p.key === part || p.key.startsWith(part + ':'))) return;
    const z = zoneOfPart(sec, part);
    if (!z) {
      // секция перешла в зоны (первая правка): «door:1» → «door@<зона>:1», «flap» → «flap@<зона>» — та же деталь
      const m = /^sec:[^:]+:(door|flap|blind)(?::(\d+))?$/.exec(part);
      const re = m && new RegExp(`^sec:${sec.id}:${m[1]}@[^:]+${m[2] !== undefined ? `:${m[2]}` : ''}$`);
      const hit = re && parts.find((p) => re.test(p.key));
      // детали больше нет (удалили ящик, зону) — выбор снимается, а не показывает пустую «Деталь шкафа»
      pickCabinetPart(f.id, hit ? hit.key : undefined);
      return;
    }
    // зона внутри колонки — она сама (не всё деление), иначе зона по высоте
    const leafId = zoneIdOfPart(part);
    const leaf = leafId && sec.zones ? findZone(sec.zones, leafId)?.zone : undefined;
    const key = zonePartKey(sec, leaf ?? z);
    if (key !== part) pickCabinetPart(f.id, key);
  });
  if (!c) return null;
  const sec = c.sections.find((s) => s.id === sid) ?? c.sections[0];
  // в предпросмотре схема показывает выбранный вариант (подсвечено то, что меняется)
  const cd = preview?.result.candidates[preview.pick];
  const pc = cd ? cd.cabinet : c;
  const pf = cd?.heightDelta ? { ...f, height: f.height + cd.heightDelta } : f;
  const err = sectionWidthError(f, c);
  const layout = layoutOf(c);
  const picker = (show: boolean) =>
    show && c.sections.length > 1 ? (
      <div className="segmented wrap sec-pick">
        {c.sections.map((s, i) => (
          <button aria-pressed={!!(s.id === sec.id)} key={s.id} className={s.id === sec.id ? 'active' : ''} onClick={() => setSid(s.id)}>
            {c.corner ? (i === 0 ? 'Плечо вдоль стены' : 'Боковое плечо') : `Секция ${i + 1}`}
          </button>
        ))}
      </div>
    ) : null;
  const shelvesTotal = c.sections.reduce((a, s) => a + s.shelves.length, 0);
  const outerDrawers = c.sections.reduce((a, s) => a + (s.drawersInside ? 0 : s.drawers.length), 0);
  const handleName = HANDLES.find((h) => h.id === c.handle.kind)?.label ?? '';
  const bodyMat = c.bodyPerPart ? 'по деталям' : (materialDef(c.bodyMaterial)?.name ?? 'свой цвет');
  const fold = (g: CabinetGroup, summary: string, children: ReactNode, onOpen?: () => void) => (
    <Fold
      title={GROUP_TITLES[g]}
      summary={summary}
      open={openGroup === g}
      onToggle={() => {
        if (openGroup !== g) onOpen?.();
        toggle(g);
      }}
    >
      {children}
    </Fold>
  );

  return (
    <div className="cab">
      <div className="cab-head">
        <div className="segmented" role="tablist" aria-label="Вид схемы">
          <button role="tab" aria-selected={view === 'fronts'} className={view === 'fronts' ? 'active' : ''} onClick={() => setView('fronts')} title="Дверцы, передние панели ящиков и ручки">
            С фасадами
          </button>
          <button role="tab" aria-selected={view === 'inside'} className={view === 'inside' ? 'active' : ''} onClick={() => setView('inside')} title="Полки, перегородки, корзины и внутренние ящики">
            Без фасадов
          </button>
        </div>
        <label className="check cab-dims" title="Размерные линии и цифры на схеме — в обоих видах. Только отображение: шкаф не меняется">
          <input
            type="checkbox"
            checked={dims}
            onChange={(e) => {
              setDims(e.target.checked);
              savePrefs({ cabDims: e.target.checked });
            }}
          />
          <span>Показывать размеры</span>
        </label>
        {sizes && (
          // габариты — в шапке панели; здесь — правка (раскрывается под строкой)
          <button
            className={`cab-sizes-btn ${sizesOpen ? 'active' : ''}`}
            aria-expanded={sizesOpen}
            onClick={() => setSizesOpen((lastSizes = !sizesOpen))}
            title={`Название, ширина, глубина и высота${f.elevation > 0 ? ` · от пола ${formatLengthWithUnit(f.elevation, unit)}` : ''}`}
          >
            Изменить размеры
          </button>
        )}
        {/* развернуть схему для точной правки: панель шире и схема выше (не «+» — им на схеме добавляют детали) */}
        <button
          className={`icon-btn hide-sm cab-expand ${wide ? 'active' : ''}`}
          aria-pressed={wide}
          onClick={() =>
            useEditor.setState(
              !wide && !layoutFit(window.innerWidth, 0, panelWidth(window.innerWidth, true, useEditor.getState().panelUserWidth)).panelDocked
                ? { panelWide: true, catalog: null }
                : { panelWide: !wide },
            )
          }
          title={wide ? 'Свернуть схему (обычная панель)' : 'Развернуть схему: панель шире, схема крупнее'}
          aria-label={wide ? 'Свернуть схему' : 'Развернуть схему'}
        >
          <Icon name={wide ? 'collapsePanel' : 'expand-cabinet'} size={18} />
        </button>
      </div>
      {sizes && sizesOpen && <div className="cab-sizes props">{sizes}</div>}
      <CabinetSketch
        f={pf}
        c={pc}
        view={view}
        dims={dims}
        part={part}
        highlight={preview ? changedParts(f, c, preview) : undefined}
        spots={!preview && view === 'fronts' ? insertSpots(f, c) : undefined}
        onSpot={(sp) => {
          // вставка на границе зон — формой в «Конструкции» (выбор детали снимается, чтобы форма была одна)
          pickCabinetPart(f.id, undefined);
          setSid(sp.sectionId);
          setInsert(sp);
          toggle('config', true);
        }}
        onPick={(key) => pickCabinetPart(f.id, key)}
        onHandleMove={c.corner || c.shape ? undefined : (key, dx, dz) => moveHandle(f, c, key, dx, dz)}
        onShelfMove={(key, z) => {
          // ключ «sec:<секция>:shelf:<полка>»
          const [, sid, , shelfId] = key.split(':');
          setShelfLevel(f.id, sid, shelfId, z);
        }}
      />
      {err && <p className="warn-text small">{err}</p>}
      <CabinetPartCard
        f={f}
        c={c}
        part={part}
        zones={{ insert, onInsert: setInsert, preview, onPreview: setPreview }}
        onGroup={(g) => {
          if (g === 'fill') setView('inside');
          toggle(g, true);
        }}
      />

      <div className="cab-groups">
        {fold(
          'config',
          c.corner ? `угловой Г · плечи ${Math.round(f.width)} и ${Math.round(f.depth)}` : `${LAYOUT_NAMES[layout]} · секций ${c.sections.length}${outerDrawers ? ` · ящиков ${outerDrawers}` : ''}`,
          <ConfigGroup f={f} c={c} sec={sec} part={part} picker={picker(true)} insert={insert} onInsert={setInsert} preview={preview} onPreview={setPreview} />,
        )}
        {fold(
          'fronts',
          `${materialDef(c.facadeMaterial)?.name ?? 'свой цвет'}`,
          <>
            <FrontsGroup f={f} c={c} sec={sec} part={part} picker={picker(true)} />
            <FrontSpansPanel f={f} c={c} />
          </>,
          () => setView('fronts'),
        )}
        {fold(
          'fill',
          `полок ${shelvesTotal}${c.sections.some((s) => s.rod) ? ' · штанга' : ''}${c.sections.some((s) => s.baskets?.length) ? ' · корзины' : ''}${c.sections.some((s) => s.drawersInside && s.drawers.length) ? ' · внутр. ящики' : ''}`,
          <>
            <FillGroup f={f} c={c} sec={c.corner && c.corner.shelves !== 'legs' ? c.sections[0] : sec} part={part} picker={picker(!c.corner || c.corner.shelves === 'legs')} />
          </>,
          () => setView('inside'),
        )}
        {fold('body', `ЛДСП ${c.body} · ${bodyMat}`, <BodyGroup f={f} c={c} />)}
        {fold(
          'handles',
          `${handleName.toLowerCase()}${c.mechanism ? ' · ' + MECH_NAMES[c.mechanism.kind].split(' (')[0] : ''}`,
          <>
            <HandlesGroup f={f} c={c} sec={sec} picker={picker(true)} />
            <MechanismPanel f={f} c={c} />
          </>,
          () => setView('fronts'),
        )}
        {placement &&
          fold(
            'place',
            `${f.elevation > 0 ? `от пола ${Math.round(f.elevation)}` : 'на полу'}${f.rotation ? ` · ${Math.round(f.rotation)}°` : ''}${f.wallGap ? ` · от стены ${Math.round(f.wallGap)}` : ''}`,
            placement,
          )}
      </div>
    </div>
  );
}

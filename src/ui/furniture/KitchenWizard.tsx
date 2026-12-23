// «Собрать кухню»: окно с опросом и вариантами (ТЗ «Умная кухня», этап 2). Слева — этапы одного процесса, справа — вопросы
// этапа (только влияющие на компоновку; известное из проекта — уже отвечено). «Варианты» — 2–3 карточки с мини-планом, плюсами
// и минусами; «Посмотреть» — на настоящем плане (окно сворачивается, внизу полоска «Вариант N из M»).
import { EXTRA_HINT, EXTRA_KINDS, EXTRA_NAMES, type KitchenExtraKind } from '../../geometry/kitchen/kitchenExtra';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../icons';
import {
  WIZARD_QUESTIONS,
  WIZARD_STEPS,
  addBoughtItems,
  applyVariant,
  applyWithLocks,
  setPreviewLock,
  backToVariants,
  showPlanTab,
  cancelProposal,
  chooseVariantMod,
  startProposal,
  toggleVariant,
  variantMods,
  closeKitchenWizard,
  ownKitchenItems,
  hasMoreVariants,
  setItemPhoto,
  setNeeds,
  setPreviewTierView,
  setWizardStep,
  stepVariant,
  toggleOwn,
  viewVariant,
} from '../../commands/kitchenWizardActions';
import { startKitchenBuild } from '../../commands/kitchenBuildActions';
import { footprint } from '../../geometry/furniture/furniture';
import {
  cornerSet,
  cornerParts,
  cornersFrom,
  type CornerShape,
  DEFAULT_NEEDS,
  kitchenRooms,
  previewApplianceList,
  previewLabels,
  previewShort,
  previewTier,
  roomId,
  roomSides,
  HOT_BUFFER,
  strayKitchenItems,
  strayList,
  sideKey,
  sidePicked,
  legacySinkOptions,
  sinkChoiceFromOption,
  sinkLabel,
  sinkModeOf,
  sinkOptionsOf,
  hoodKindsOf,
  compromiseOf,
  PRIORITY_NAMES,
  type KitchenPriority,
  COMPROMISE_NAMES,
  type CompromisePolicy,
  gasHob,
  HOB_HEAT_NAMES,
  HOB_ZONE_WIDTHS,
  type HobHeat,
  type Have,
  type KitchenNeeds,
  type PreviewTier,
  type SmartCandidate,
} from '../../geometry/kitchen/kitchenSmart';
import { presetOfKind, SINK_CABINET_WIDTHS, SINK_KIND_NAMES, SINK_MOUNT_NAMES, sinkCabinetFor, type SinkKind, type SinkMount, type SinkOption } from '../../model/sink';
import { getDerived } from '../../geometry/derived';
import { openingGeom } from '../../geometry/walls/openings';
import { boxPolygon } from '../../geometry/walls/boxes';
import { getActiveVariant } from '../../model/factory';
import { ASSEMBLY_NAMES, LOCK_NAMES, purchases, withWidth, type Assembly, type KitchenLock } from '../../model/ownership';
import { CORNER_FILL_NAMES, CORNER_HINT, CORNER_NAMES, type CornerFill, type CornerKind, type KitchenShape } from '../../model/kitchenLayout';
import { HOOD_KINDS, HOOD_NAMES, isHob, isHood, SINK_SHAPE_NAMES, sinkIncompatible, type HoodKind, type SinkShape } from '../../model/kitchenAppliance';
import type { FurnitureItem, Id, Point, Variant } from '../../model/types';
import { pointInPolygon } from '../../geometry/polygon';
import { useEditor } from '../../store/editor';
import { useDismiss } from '../popup';
import { Check, OptNumberField, Section, SectionGroup } from '../fields';
import { ProfilePicker } from './ProfileUI';
import { profileComputed, resolveProfile } from '../../model/sizeProfiles';
import { VisualChoice } from './VisualChoice';
import { designClearance } from '../../geometry/kitchen/kitchenHood';
import { DishwasherSketch, FridgeSketch, FridgeSurroundSketch, HobSketch, HoodSketch, CornerSketch, MicrowavePlaceSketch, OvenPlaceSketch, SinkSketch, TechIcon } from './KitchenSketches';

const HAVE: { id: Have; label: string }[] = [
  { id: 'have', label: 'Уже есть' },
  { id: 'buy', label: 'Планирую купить' },
  { id: 'no', label: 'Не нужно' },
];

function Seg<T extends string | number | boolean>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented wrap" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.id)} role="radio" aria-checked={value === o.id} className={value === o.id ? 'active' : ''} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Мультивыбор (кнопки-переключатели): `min` — сколько должно остаться выбранным. */
function MultiSeg<T extends string>({ value, options, onChange, label, min = 0 }: { value: T[]; options: { id: T; label: string }[]; onChange: (v: T[]) => void; label: string; min?: number }) {
  return (
    <div className="segmented wrap" role="group" aria-label={label}>
      {options.map((o) => {
        const on = value.includes(o.id);
        return (
          <button
            key={o.id}
            role="checkbox"
            aria-checked={on}
            className={on ? 'active' : ''}
            disabled={on && value.length <= min}
            onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
          >
            {on ? '✓ ' : ''}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Q({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="kw-q">
      <span className="field-label">{title}</span>
      {children}
      {hint && <p className="muted small">{hint}</p>}
    </div>
  );
}

const widths = (list: number[], unit = 'мм') => list.map((w) => ({ id: w, label: `${w} ${unit}` }));

export function KitchenWizard() {
  const w = useEditor((s) => s.kitchenWizard);
  const project = useEditor((s) => s.project);
  const open = !!w && w.viewing === null;
  useDismiss(open, closeKitchenWizard, { exclusive: false, keepOnOutside: true });
  if (!w || w.viewing !== null) return null;
  const v = getActiveVariant(project);
  const n = w.needs;
  const last = WIZARD_STEPS.length - 1;
  return (
    <div className="dialog-backdrop kw-backdrop">
      <div className="dialog kw" role="dialog" aria-modal="true" aria-label="Собрать кухню">
        <div className="kw-head">
          <h3>{w.replace ? 'Изменить кухню' : 'Собрать кухню'}</h3>
          <PhoneTabs plan={false} />
          <button className="icon-btn" onClick={closeKitchenWizard} title="Закрыть (Esc)" aria-label="Закрыть">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="kw-body">
          <ol className="kw-steps">
            {WIZARD_STEPS.map((t, i) => (
              <li key={t}>
                <button
                  className={w.step === i ? 'active' : ''}
                  aria-current={w.step === i ? 'step' : undefined}
                  onClick={() => (i === last && !w.results && !w.busy ? startProposal() : setWizardStep(i))}
                >
                  {i + 1}. {t}
                </button>
              </li>
            ))}
          </ol>
          {/* узкий экран (ТЗ «Регрессии» §15): «Шаг 3 из 5 · Техника» вместо пяти обрезанных названий */}
          <div className="kw-step-now" aria-live="polite">
            Шаг {w.step + 1} из {WIZARD_STEPS.length} · <b>{WIZARD_STEPS[w.step]}</b>
          </div>
          <div className="kw-main">
            {w.step < last && <h4 className="kw-question">{WIZARD_QUESTIONS[w.step]}</h4>}
            {w.step === 0 && <RoomStep v={v} n={n} replace={w.replace} />}
            {w.step === 1 && <FurnitureStep v={v} n={n} />}
            {w.step === 2 && <TechStep v={v} n={n} />}
            {w.step === 3 && <NeedsStep n={n} />}
            {w.step === 4 && <VariantsStep v={v} results={w.results} found={w.found} />}
          </div>
        </div>
        <div className="kw-foot">
          <button disabled={w.step === 0} onClick={() => setWizardStep(w.step - 1)}>
            Назад
          </button>
          {w.step < last - 1 && (
            <button onClick={() => setWizardStep(w.step + 1)} title="Можно не отвечать на всё — у вопросов есть ответы по умолчанию">
              Далее
            </button>
          )}
          {w.step < last && (
            <button className="primary" onClick={() => startProposal()} disabled={!!w.busy}>
              Подобрать варианты
            </button>
          )}
          {w.step === last && (
            <button onClick={() => startProposal()} disabled={!!w.busy} title="Пересчитать с текущими ответами">
              Пересчитать
            </button>
          )}
          {!!w.results?.length && (
            <button className="primary kw-apply-phone" onClick={() => applyVariant(Math.min(w.current ?? 0, w.results!.length - 1))} title="Создать кухню одной командой (Ctrl+Z — как было)">
              Применить вариант {Math.min(w.current ?? 0, w.results.length - 1) + 1}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function RoomStep({ v, n, replace }: { v: Variant; n: KitchenNeeds; replace?: string }) {
  const rooms = kitchenRooms(v);
  return (
    <>
      <button
        className="kw-manual"
        onClick={() => {
          const r = replace;
          useEditor.setState({ kitchenWizard: null });
          startKitchenBuild(r ? { ...(v.kitchens?.[r]?.spec ?? {}), replace: r } : {});
        }}
      >
        <span className="kw-manual-icon" aria-hidden>
          👆
        </span>
        <span>
          <b>Сам выберу стены на плане — без вопросов</b>
          <small>Нажмёте на стены, где встанут шкафы; программа сразу покажет кухню.</small>
        </span>
      </button>
      <Q title="Помещение">
        <select value={n.roomLabel ?? ''} onChange={(e) => setNeeds({ roomLabel: e.target.value, sides: undefined })} aria-label="Помещение">
          {rooms.map((r) => (
            <option key={roomId(r)} value={roomId(r)}>
              {r.displayName} · {(r.area / 1e6).toFixed(1).replace('.', ',')} м²
            </option>
          ))}
        </select>
      </Q>
      {n.sidesLost ? <p className="warn-text small">⚠ {LOST_NOTE(n.sidesLost)}</p> : null}
      <OldKitchenQuestion v={v} n={n} />
      <WallPicker v={v} n={n} />
      <Q
        title="Форма кухни"
        hint={
          n.sides?.length
            ? 'Стены выбраны — кухня встанет только на них; другие программа не добавит.'
            : 'Можно отметить несколько. «Любая» — программа переберёт прямую, Г- и П-образную по сторонам комнаты и покажет самые разные.'
        }
      >
        <ShapeChips n={n} />
      </Q>
      {replace && <p className="muted small">Кухня уже есть — она изменится, дубликата не будет. Ваши купленные и изменённые вручную шкафы без вашего решения не меняются.</p>}
    </>
  );
}

const FILLS: CornerFill[] = ['shelves', 'carousel', 'lemans', 'magic'];

/** Отмеченные формы кухни: пусто — любая. Старое одиночное `shape` читается, если списка нет. */
export function shapesOf(n: KitchenNeeds): KitchenShape[] {
  return n.shapes?.length ? n.shapes : n.shape === 'auto' ? [] : [n.shape];
}

const SHAPE_NAMES: [KitchenShape, string][] = [
  ['straight', 'Прямая'],
  ['L', 'Г-образная'],
  ['U', 'П-образная'],
];

/** Форма кухни — несколько сразу (13.12.2026): «Любая» снимает отметки. */
function ShapeChips({ n }: { n: KitchenNeeds }) {
  const on = shapesOf(n);
  const set = (list: KitchenShape[]) => setNeeds({ shapes: list, shape: list.length === 1 ? list[0] : 'auto' });
  return (
    <div className="kw-chips" role="group" aria-label="Форма кухни">
      <button type="button" aria-pressed={!on.length} className={!on.length ? 'active' : ''} onClick={() => set([])}>
        Любая
      </button>
      {SHAPE_NAMES.map(([id, name]) => {
        const x = on.includes(id);
        return (
          <button
            key={id}
            type="button"
            aria-pressed={x}
            className={x ? 'active' : ''}
            onClick={() => set(x ? on.filter((y) => y !== id) : SHAPE_NAMES.map(([k]) => k).filter((k) => k === id || on.includes(k)))}
          >
            {x ? '✓ ' : ''}
            {name}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Угловые шкафы (ТЗ «Регрессии» §19): форма корпуса, назначение, фасад, сторона складывания и наполнение — раздельно; верхние угловые —
 * отдельно от нижних. Наполнение — допустимое: механизм ставится, только если подходит к корпусу (размеры, проём, мойка, трубы).
 */
function CornerSections({ n, corners }: { n: KitchenNeeds; corners: CornerKind[] | null }) {
  const { shapes, use } = cornerParts(n);
  const setShape = (s: CornerShape[], u = use) => setNeeds({ cornerShapes: s, cornerUse: u, corners: cornersFrom(s, u), corner: 'auto' });
  const fills = n.cornerFills ?? (n.mechanisms ? (['shelves', 'carousel', 'lemans'] as CornerFill[]) : (['shelves'] as CornerFill[]));
  const hasL = shapes.includes('L');
  const door = n.cornerDoor ?? 'fold';
  const SHAPES: { id: CornerShape; title: string; text: string }[] = [
    { id: 'L', title: 'Г-образный', text: 'Два плеча, без глухих частей' },
    { id: 'blind', title: 'Глухой угол', text: 'Часть шкафа за соседним' },
    { id: 'diagonal', title: 'Диагональный', text: 'Скошенный фасад' },
  ];
  return (
    <>
      <Section id="corners" title="Нижние угловые шкафы" summary={corners ? `выбрано: ${corners.length}` : 'любые — подберёт программа'}>
        <span className="field-label">Форма корпуса — можно несколько</span>
        <VisualChoice
          label="Форма углового"
          multiple
          selected={shapes}
          onChange={(_s, all) => setShape(all)}
          options={SHAPES.map((x) => ({ value: x.id, title: x.title, description: x.text, preview: <CornerSketch kind={x.id} /> }))}
        />
        <span className="field-label">Назначение</span>
        <Seg
          label="Назначение углового"
          value={use}
          onChange={(u) => setShape(shapes, u)}
          options={[
            { id: 'plain' as const, label: 'Для хранения' },
            { id: 'sink' as const, label: 'Под мойку' },
            { id: 'both' as const, label: 'Любой' },
          ]}
        />
        <p className="muted small">
          {!corners?.length
            ? 'Форма не отмечена — программа попробует все виды и покажет, где какой лучше. Отметьте форму — появятся её настройки (фасад, наполнение).'
            : corners.length === 1
              ? CORNER_HINT[corners[0]]
              : `Подбор из: ${corners.map((k) => CORNER_NAMES[k]).join(', ')}.`}
        </p>
        {hasL && (
          <>
            <span className="field-label">Фасад Г-образного</span>
            <Seg
              label="Фасад Г-образного"
              value={door}
              onChange={(cornerDoor) => setNeeds({ cornerDoor })}
              options={[
                { id: 'fold' as const, label: 'Дверь-книжка' },
                { id: 'separate' as const, label: 'Две двери' },
                { id: 'auto' as const, label: 'Подобрать' },
              ]}
            />
            {door !== 'separate' && (
              <>
                <span className="field-label">Сторона складывания книжки</span>
                <Seg
                  label="Сторона складывания"
                  value={n.cornerFold ?? 'auto'}
                  onChange={(cornerFold) => setNeeds({ cornerFold })}
                  options={[
                    { id: 'auto' as const, label: 'Автоматически' },
                    { id: 'A' as const, label: 'К плечу А' },
                    { id: 'B' as const, label: 'К плечу Б' },
                  ]}
                />
                <p className="muted small">
                  Плечо А — вдоль стены, к которой шкаф стоит спинкой; Б — боковое. «Автоматически» — программа пробует обе стороны и берёт ту, где створка не задевает соседей
                  {door === 'auto' ? '; если задевает при обеих — две отдельные двери' : ''}.
                </p>
              </>
            )}
          </>
        )}
        {shapes.length > 0 && (
          <>
            <span className="field-label">Внутреннее наполнение — можно несколько</span>
            <MultiSeg
              label="Наполнение углового"
              value={fills}
              min={1}
              onChange={(cornerFills) => setNeeds({ cornerFills, mechanisms: cornerFills.some((f) => f !== 'shelves') })}
              options={FILLS.map((id) => ({ id, label: CORNER_FILL_NAMES[id] }))}
            />
            <p className="muted small">
              Механизм ставится, только если подходит: карусель — в Г-образный и диагональный, LeMans и Magic Corner — в «глухой угол» с дверью; под мойкой и с трубами в шкафу — полки. Размеры
              механизмов без паспорта — примерные.
            </p>
          </>
        )}
      </Section>
      {n.upper && (
        <Section id="upperCorners" title="Верхние угловые шкафы" summary={UPPER_CORNER[n.upperCorner ?? 'auto']}>
          <Seg
            label="Верхний угловой"
            value={n.upperCorner ?? 'auto'}
            onChange={(upperCorner) => setNeeds({ upperCorner })}
            options={(Object.keys(UPPER_CORNER) as (keyof typeof UPPER_CORNER)[]).map((id) => ({ id, label: UPPER_CORNER[id] }))}
          />
          <p className="muted small">Верхний угловой ставится только у настоящих стен (не у «Границы»).</p>
        </Section>
      )}
    </>
  );
}
const UPPER_CORNER = { auto: 'Как нижний', L: 'Г-образный', diagonal: 'Диагональный', none: 'Без углового' } as const;

/** Шаг «Мебель» (ТЗ «Регрессии» §15.2): ряды — галочками сразу, подробности (угловые, своя мебель, размеры) — закрытыми разделами. */
function FurnitureStep({ v, n }: { v: Variant; n: KitchenNeeds }) {
  const settings = useEditor((s) => s.project.settings);
  const prof = resolveProfile(settings.kitchenProfile, settings.customProfile);
  const corners = cornerSet(n);
  const own = ownKitchenItems(v);
  return (
    <>
      <div className="kw-rows">
        <Check label="Нижние шкафы и столешница — всегда" checked onChange={() => undefined} disabled />
        <Check label="Верхние шкафы" checked={n.upper} onChange={(upper) => setNeeds({ upper })} />
        <Check label="Антресоли до потолка (второй ряд над верхними и пеналами)" checked={!!n.mezzanine} onChange={(mezzanine) => setNeeds({ mezzanine })} />
        <p className="muted small">Высокие шкафы (пеналы) программа ставит сама — под холодильник, духовку в пенале; их выбор — на шаге «Техника».</p>
      </div>
      <ExtrasPick n={n} />
      <SectionGroup>
        {!(shapesOf(n).length === 1 && shapesOf(n)[0] === 'straight') && <CornerSections n={n} corners={corners} />}
        {/* купленная мебель скрыта (решение 11.12.2026) */}
        {purchases.on && (
          <Section id="own" title="Имеющаяся мебель" summary={n.own.length ? `учитывается: ${n.own.length}` : own.length ? `в проекте ${own.length}, не отмечено` : 'нет'}>
            <OwnStep v={v} n={n} />
          </Section>
        )}
        <Section id="sizes" title="Общие размеры кухни" summary={`${prof.name} · столешница ${profileComputed(prof.values).worktopZ} мм`}>
          <ProfilePicker />
        </Section>
      </SectionGroup>
    </>
  );
}

/** Остров, полуостров, стол: по отмеченным — отдельные варианты (только там, где вокруг остаётся проход). */
function ExtrasPick({ n }: { n: KitchenNeeds }) {
  const on = n.extras ?? [];
  const toggle = (k: KitchenExtraKind, yes: boolean) => setNeeds({ extras: yes ? [...on.filter((x) => x !== k), k] : on.filter((x) => x !== k) });
  return (
    <div className="kw-rows">
      <div className="field-label">Кроме рядов у стен — показать и варианты с:</div>
      {EXTRA_KINDS.map((k) => (
        <div key={k}>
          <Check label={EXTRA_NAMES[k]} checked={on.includes(k)} onChange={(yes) => toggle(k, yes)} />
          <p className="muted small">{EXTRA_HINT[k]}</p>
        </div>
      ))}
    </div>
  );
}

const OWN_TYPES = [
  { id: 'kitchen-cabinet', label: 'Нижний распашной' },
  { id: 'kitchen-drawers', label: 'Нижний с ящиками' },
  { id: 'kitchen-sink', label: 'Тумба под мойку' },
  { id: 'kitchenUpper', label: 'Верхний' },
  { id: 'kitchenTall', label: 'Пенал' },
];

function OwnStep({ v, n }: { v: Variant; n: KitchenNeeds }) {
  const list = ownKitchenItems(v);
  const [type, setType] = useState('kitchen-cabinet');
  const [width, setWidth] = useState(600);
  const [count, setCount] = useState(1);
  const [assembly, setAssembly] = useState<Assembly>('packed');
  return (
    <>
      <Q title="Купленная кухонная мебель" hint="Отмеченное программа поставит в первую очередь, с настоящими размерами и без изменения конструкции. Установленное не двигает.">
        {list.length === 0 && <p className="muted small">Пока ничего. Если что-то уже куплено — добавьте ниже.</p>}
        {list.map(({ item, placed }) => (
          <div key={item.id} className="kw-own">
            <label className="check">
              <input type="checkbox" checked={n.own.includes(item.id)} disabled={item.assembly === 'installed'} onChange={(e) => toggleOwn(item.id, e.target.checked)} />
              <span>
                {withWidth(item)} · {ASSEMBLY_NAMES[item.assembly ?? 'packed'].toLowerCase()}
                {placed ? '' : ' · не размещён'}
                {item.assembly === 'installed' ? ' · остаётся на месте' : ''}
              </span>
            </label>
            <PhotoButton id={item.id} photo={item.photo} />
          </div>
        ))}
      </Q>
      <div className="kw-add">
        <span className="field-label">Добавить купленный шкаф</span>
        <div className="kw-add-row">
          <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Тип">
            {OWN_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
          <label className="kw-num">
            Ширина
            <input type="number" min={100} max={1200} step={50} value={width} onChange={(e) => setWidth(Number(e.target.value) || 600)} />
            мм
          </label>
          <label className="kw-num">
            Кол-во
            <input type="number" min={1} max={20} value={count} onChange={(e) => setCount(Number(e.target.value) || 1)} />
          </label>
        </div>
        <Seg label="Состояние" value={assembly} onChange={setAssembly} options={(Object.keys(ASSEMBLY_NAMES) as Assembly[]).map((a) => ({ id: a, label: ASSEMBLY_NAMES[a] }))} />
        <button onClick={() => addBoughtItems(type, width, count, assembly)}>Добавить</button>
        <p className="muted small">Высоту, глубину, число дверец и полок можно уточнить потом в свойствах шкафа. Фото — как справка: размеры по нему вводите вы.</p>
      </div>
    </>
  );
}

/** Фото предмета: уменьшается до 1024 px (JPEG), хранится в проекте как справка. */
function PhotoButton({ id, photo }: { id: string; photo?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const pick = (file: File) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1024 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
      setItemPhoto(id, c.toDataURL('image/jpeg', 0.8));
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
  };
  return (
    <span className="kw-photo">
      {photo && <img src={photo} alt="Фото шкафа" />}
      <button className="small-btn" onClick={() => ref.current?.click()} title="Фото — справка; размеры по нему вводите вы сами">
        {photo ? 'Другое фото' : '📷 Фото'}
      </button>
      {photo && (
        <button className="ct-lock" title="Убрать фото" aria-label="Убрать фото" onClick={() => setItemPhoto(id, undefined)}>
          <Icon name="close" size={16} />
        </button>
      )}
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
    </span>
  );
}

/** Что получится в кухне при каждой конструкции вытяжки (островная у стены не ставится — её в списке нет). */
const HOOD_HINT: Record<HoodKind, string> = {
  chimney: 'Купольная — отдельно на стене между шкафами, короб воздуховода до верха шкафов.',
  angled: 'Наклонная — отдельно на стене между шкафами, лицевая панель под углом: голове просторнее.',
  telescopic: 'Телескопическая — в шкафу над варочной, выдвижная панель; верхний ряд сплошной.',
  fully_integrated: 'Полновстраиваемая — целиком в шкафу над варочной, снизу видна только панель.',
  under_cabinet: 'Подвесная — под укороченным шкафом над варочной.',
  island: 'Островная — только над островом.',
};

const HAVE_SHORT: Record<Have, string> = { have: 'есть', buy: 'купить', no: 'не нужно' };
/** Сводка строки прибора: «купить · индукционная, 4 зоны, 600 мм»; не нужен — «не нужно». */
const sum = (h: Have, rest: string) => (h === 'no' ? 'не нужно' : `${HAVE_SHORT[h]} · ${rest}`);

function NeedSeg({ title, value, onChange }: { title: string; value: Have; onChange: (h: Have) => void }) {
  return <Seg label={title} value={value} onChange={onChange} options={HAVE} />;
}

/** Шаг «Техника» (ТЗ «Регрессии» §15.3, §16): строка прибора — значок, название, нужен ли, краткая сводка; раскрыта одна. */
function TechStep({ v, n }: { v: Variant; n: KitchenNeeds }) {
  const own = ownKitchenItems(v);
  const ownFridge = own.find(({ item }) => /^fridge(?!BuiltIn$)/.test(item.type))?.item;
  const ownDish = own.find(({ item }) => /^dishwasher/.test(item.type))?.item;
  const heat = n.hobHeat ?? 'induction';
  const zones = n.hobZones ?? (n.hobWidth <= 400 ? 2 : 4);
  const gasPoints = Object.values(v.points ?? {}).filter((p) => p.type === 'gasOutlet' || p.type === 'gasRiser').length;
  const fridgeKey = n.fridgeKind === 'builtIn' ? 'builtIn' : n.fridgeWidth >= 900 ? 'wide' : String(n.fridgeWidth);
  const hoods = hoodKindsOf({ ...n, hood: n.hood === 'no' ? 'buy' : n.hood });
  const hoodMode = n.hoodMode ?? 'allowed';
  const mwTallOk = n.oven !== 'no' && (n.ovenPlace === 'tall' || n.dishwasherPlace === 'hob');
  const dishUnderHob = n.dishwasherPlace === 'hob' && n.dishwasher !== 'no' && n.hob !== 'no';
  const MW_NAMES = { tall: 'в пенале над духовкой', upper: 'в верхнем шкафу', counter: 'на столешнице' } as const;
  return (
    <SectionGroup>
      <Section
        id="fridge"
        icon={<TechIcon kind="fridge" />}
        title="Холодильник"
        summary={sum(
          n.fridge,
          ownFridge
            ? withWidth(ownFridge)
            : n.fridgeKind === 'builtIn'
              ? 'встроенный'
              : `${n.fridgeWidth >= 900 ? 'двухдверный' : 'отдельностоящий'} ${n.fridgeWidth} мм${n.fridgeSurround !== false ? ', в обрамлении' : ''}`,
        )}
      >
        <NeedSeg title="Холодильник" value={n.fridge} onChange={(fridge) => setNeeds({ fridge })} />
        {n.fridge !== 'no' && ownFridge && <p className="muted small">Из проекта: {withWidth(ownFridge)} — размеры купленного не меняются.</p>}
        {n.fridge !== 'no' && !ownFridge && (
          <>
            <span className="field-label">Конструкция</span>
            <VisualChoice
              label="Конструкция холодильника"
              selected={[fridgeKey]}
              onChange={(k) => setNeeds(k === 'builtIn' ? { fridgeKind: 'builtIn' } : { fridgeKind: 'free', fridgeWidth: k === 'wide' ? 900 : Number(k) })}
              options={[
                { value: 'builtIn', title: 'Встроенный', description: 'за фасадом, в пенале 600', preview: <FridgeSketch kind="builtIn" /> },
                { value: '600', title: 'Обычный 600', description: 'отдельностоящий', preview: <FridgeSketch kind="free" /> },
                { value: '700', title: 'Широкий 700', description: 'отдельностоящий', preview: <FridgeSketch kind="free" /> },
                { value: 'wide', title: 'Двухдверный 900', description: 'Side-by-Side', preview: <FridgeSketch kind="wide" /> },
              ]}
            />
            {n.fridgeKind === 'free' && (
              <>
                <span className="field-label">Как стоит</span>
                <VisualChoice
                  label="Как стоит холодильник"
                  selected={[n.fridgeSurround !== false]}
                  onChange={(fridgeSurround) => setNeeds({ fridgeSurround })}
                  options={[
                    { value: true, title: 'В обрамлении', description: 'боковины и верх в цвет кухни, место шире ≈ на 80 мм', preview: <FridgeSurroundSketch wrap /> },
                    { value: false, title: 'Открыто', description: 'сам по себе рядом со шкафами — дешевле и уже', preview: <FridgeSurroundSketch wrap={false} /> },
                  ]}
                />
              </>
            )}
            {n.fridge === 'buy' && <p className="muted small">Размер пока примерный — уточните, когда выберете модель. French Door и отдельная морозильная камера — пока вручную из каталога.</p>}
          </>
        )}
      </Section>

      <Section id="sink" icon={<TechIcon kind="sink" />} title="Мойка" summary={sinkSummary(n)}>
        <SinkQuestion n={n} />
      </Section>

      <Section
        id="hob"
        icon={<TechIcon kind="hob" />}
        title="Варочная поверхность"
        summary={sum(n.hob, `${HOB_HEAT_NAMES[heat].toLowerCase()}, ${zones} ${zones < 5 ? 'зоны' : 'зон'}, ${n.hobWidth} мм`)}
      >
        <NeedSeg title="Варочная поверхность" value={n.hob} onChange={(hob) => setNeeds({ hob })} />
        {n.hob !== 'no' && (
          <>
            <span className="field-label">Нагрев</span>
            <VisualChoice
              label="Нагрев варочной"
              selected={[heat]}
              onChange={(hobHeat) => setNeeds({ hobHeat })}
              options={(['induction', 'electric', 'gas'] as HobHeat[]).map((h) => ({ value: h, title: HOB_HEAT_NAMES[h], preview: <HobSketch heat={h} zones={zones} width={n.hobWidth} /> }))}
            />
            <span className="field-label">Зон нагрева / конфорок</span>
            <VisualChoice
              label="Число зон"
              selected={[zones]}
              onChange={(z) => setNeeds({ hobZones: z, ...(HOB_ZONE_WIDTHS[z].includes(n.hobWidth) ? {} : { hobWidth: HOB_ZONE_WIDTHS[z][0] }) })}
              options={[2, 3, 4, 5].map((z) => ({
                value: z,
                title: `${z} ${z < 5 ? 'зоны' : 'зон'}`,
                description: `${HOB_ZONE_WIDTHS[z].join(' / ')} мм`,
                preview: <HobSketch heat={heat} zones={z} width={HOB_ZONE_WIDTHS[z][0]} />,
              }))}
            />
            <Seg label="Ширина варочной" value={n.hobWidth} onChange={(hobWidth) => setNeeds({ hobWidth })} options={widths(HOB_ZONE_WIDTHS[zones] ?? [600])} />
            {heat === 'gas' && (
              <p className={gasPoints ? 'muted small' : 'warn-text small'}>
                Газовой нужен вывод газа:{' '}
                {gasPoints
                  ? `на плане точек газа — ${gasPoints}, варианты ближе к ним получат плюс.`
                  : 'на плане его нет — добавьте «Вывод газа» (Инженерия → Газ), иначе место варочной не проверено.'}{' '}
                Отступы до боковых шкафов и стен — по инструкции модели; варианты с варочной вплотную к пеналу получат большой минус.
              </p>
            )}
          </>
        )}
      </Section>

      <Section id="oven" icon={<TechIcon kind="oven" />} title="Духовой шкаф" summary={sum(n.oven, n.ovenPlace === 'tall' || dishUnderHob ? 'в пенале' : 'под варочной')}>
        <NeedSeg title="Духовой шкаф" value={n.oven} onChange={(oven) => setNeeds({ oven })} />
        {n.oven !== 'no' && (
          <VisualChoice
            label="Где духовка"
            selected={[dishUnderHob ? 'tall' : n.ovenPlace]}
            onChange={(ovenPlace) => setNeeds({ ovenPlace })}
            options={[
              { value: 'underHob', title: 'Под варочной', disabled: dishUnderHob, disabledReason: 'под варочной — посудомойка', preview: <OvenPlaceSketch place="underHob" /> },
              { value: 'tall', title: 'В пенале', description: 'на уровне глаз', preview: <OvenPlaceSketch place="tall" microwave={n.microwave !== 'no' && n.microwavePlace === 'tall'} /> },
            ]}
          />
        )}
      </Section>

      <Section id="mw" icon={<TechIcon kind="microwave" />} title="Микроволновка" summary={sum(n.microwave, MW_NAMES[n.microwavePlace])}>
        <NeedSeg title="Микроволновка" value={n.microwave} onChange={(microwave) => setNeeds({ microwave })} />
        {n.microwave !== 'no' && (
          <VisualChoice
            label="Где микроволновка"
            selected={[n.microwavePlace]}
            onChange={(microwavePlace) => setNeeds({ microwavePlace })}
            options={[
              { value: 'tall', title: 'В пенале', description: 'над духовкой', disabled: !mwTallOk, disabledReason: 'нужна духовка в пенале', preview: <MicrowavePlaceSketch place="tall" /> },
              { value: 'upper', title: 'В верхнем шкафу', preview: <MicrowavePlaceSketch place="upper" /> },
              { value: 'counter', title: 'На столешнице', description: 'занимает рабочую поверхность', preview: <MicrowavePlaceSketch place="counter" /> },
            ]}
          />
        )}
      </Section>

      <Section
        id="dish"
        icon={<TechIcon kind="dishwasher" />}
        title="Посудомоечная машина"
        summary={sum(
          n.dishwasher,
          ownDish ? withWidth(ownDish) : `${n.dishwasherWidth} мм, ${n.dishwasherPlace === 'hob' ? 'под варочной' : n.dishwasherPlace === 'sink' ? 'у мойки' : 'как удобнее'}`,
        )}
      >
        <NeedSeg title="Посудомоечная машина" value={n.dishwasher} onChange={(dishwasher) => setNeeds({ dishwasher })} />
        {n.dishwasher === 'buy' && <p className="muted small">Место зарезервируем; пока её нет, туда можно поставить съёмный шкаф.</p>}
        {n.dishwasher !== 'no' && ownDish && <p className="muted small">Из проекта: {withWidth(ownDish)}.</p>}
        {n.dishwasher !== 'no' && !ownDish && (
          <VisualChoice
            label="Ширина посудомойки"
            selected={[n.dishwasherWidth]}
            onChange={(dishwasherWidth) => setNeeds({ dishwasherWidth })}
            options={[
              { value: 450, title: 'Узкая 45 см', description: 'для небольшой семьи', preview: <DishwasherSketch width={450} /> },
              { value: 600, title: 'Полноразмерная 60 см', description: 'больше посуды за раз', preview: <DishwasherSketch width={600} /> },
            ]}
          />
        )}
        {n.dishwasher !== 'no' && n.hob !== 'no' && (
          <>
            <Seg
              label="Где посудомойка"
              value={n.dishwasherPlace ?? 'auto'}
              onChange={(dishwasherPlace) => setNeeds({ dishwasherPlace })}
              options={[
                { id: 'sink', label: 'У мойки' },
                { id: 'hob', label: 'Под варочной' },
                { id: 'auto', label: 'Как удобнее' },
              ]}
            />
            <p className="muted small">
              {n.dishwasherPlace === 'hob'
                ? `Под варочной панелью — посудомойка, ${n.oven !== 'no' ? 'духовка тогда в пенале. ' : ''}Слив до мойки длиннее; можно ли ставить панель над посудомойкой — сверьте с инструкцией варочной.`
                : n.dishwasherPlace === 'sink'
                  ? 'Рядом с мойкой — короткий слив и удобно складывать посуду.'
                  : 'Рядом с мойкой, а если там не помещается — под варочной.'}
            </p>
          </>
        )}
      </Section>

      <Section
        id="hood"
        icon={<TechIcon kind="hood" />}
        title="Вытяжка"
        summary={sum(n.hood, hoodMode === 'auto' ? 'подберёт программа' : hoods.length > 1 ? `допустимо ${hoods.length} конструкции` : HOOD_NAMES[hoods[0]].toLowerCase())}
      >
        <NeedSeg title="Вытяжка" value={n.hood} onChange={(hood) => setNeeds({ hood })} />
        {n.hood === 'no' && <p className="muted small">Вытяжки не будет; над варочной обычный шкаф всё равно не ставится.</p>}
        {n.hood !== 'no' && (
          <>
            <Seg
              label="Как выбрать вытяжку"
              value={hoodMode}
              onChange={(m) => setNeeds({ hoodMode: m })}
              options={[
                { id: 'exact' as const, label: 'Конкретная модель' },
                { id: 'allowed' as const, label: 'Подобрать из разрешённых' },
                { id: 'auto' as const, label: 'Автоматически' },
              ]}
            />
            {hoodMode === 'auto' ? (
              <p className="muted small">Есть верхние шкафы — телескопическая в шкафу над варочной, нет — купольная.</p>
            ) : (
              <>
                <span className="field-label">{hoodMode === 'exact' ? 'Конструкция' : 'Конструкция — можно отметить несколько, варианты будут с каждой'}</span>
                <VisualChoice
                  label="Какая вытяжка"
                  multiple={hoodMode === 'allowed'}
                  min={1}
                  selected={hoodMode === 'exact' ? [n.hoodKind ?? 'chimney'] : hoods}
                  onChange={(k, all) => (hoodMode === 'exact' ? setNeeds({ hoodKind: k }) : setNeeds({ hoodKinds: all, hoodKind: all[0] }))}
                  options={HOOD_KINDS.map((id) => ({
                    value: id,
                    title: HOOD_NAMES[id],
                    preview: <HoodSketch kind={id} />,
                    ...(id === 'island' ? { disabled: true, disabledReason: 'Только над островом с креплением к потолку — островную кухню сборщик не строит' } : {}),
                  }))}
                />
                <p className="muted small">
                  {hoods.length > 1 && hoodMode === 'allowed' ? `Варианты будут с каждой из отмеченных: ${hoods.map((k) => HOOD_NAMES[k].toLowerCase()).join(', ')} — сравните.` : HOOD_HINT[hoods[0]]}
                </p>
              </>
            )}
            <span className="field-label">Воздух</span>
            <Seg
              label="Отвод воздуха"
              value={n.hoodAir ?? 'exhaust'}
              onChange={(hoodAir) => setNeeds({ hoodAir })}
              options={[
                { id: 'exhaust' as const, label: 'Отвод в вентиляцию' },
                { id: 'recirc' as const, label: 'Рециркуляция (фильтр)' },
              ]}
            />
            <p className="muted small">
              {(n.hoodAir ?? 'exhaust') === 'exhaust'
                ? 'Нужен воздуховод до вентканала: в шкафу под вытяжку полок нет; над купольной и наклонной воздуховод проходит в антресоль.'
                : 'Воздуховода нет — угольный фильтр меняется по инструкции; над вытяжкой можно хранить.'}
            </p>
            {hoodMode === 'exact' && (
              <div className="dim-fields">
                <OptNumberField
                  label="Ширина"
                  suffix="мм"
                  decimals={0}
                  value={n.hoodSize?.width}
                  placeholder="по месту"
                  onCommit={(w) => setNeeds({ hoodSize: { ...n.hoodSize, width: w ? Math.round(w) : undefined } })}
                />
                <OptNumberField
                  label="Глубина"
                  suffix="мм"
                  decimals={0}
                  value={n.hoodSize?.depth}
                  placeholder="типовая"
                  onCommit={(d) => setNeeds({ hoodSize: { ...n.hoodSize, depth: d ? Math.round(d) : undefined } })}
                />
                <OptNumberField
                  label="Высота корпуса"
                  suffix="мм"
                  decimals={0}
                  value={n.hoodSize?.height}
                  placeholder="типовая"
                  onCommit={(h) => setNeeds({ hoodSize: { ...n.hoodSize, height: h ? Math.round(h) : undefined } })}
                />
              </div>
            )}
            <OptNumberField
              label="От варочной до низа вытяжки (по инструкции)"
              suffix="мм"
              decimals={0}
              value={n.hoodClearance}
              placeholder={`ориентир ${designClearance(hoods[0] ?? 'chimney', gasHob(n) ? 'gas' : undefined)}`}
              onCommit={(c) => setNeeds({ hoodClearance: c ? Math.round(c) : undefined })}
            />
            {!n.hoodClearance && (
              <p className="muted small">
                ⚠ Монтажные требования конкретной модели не подтверждены — высота поставлена по ориентиру (над газом выше, наклонная ниже). Впишите значение из инструкций вытяжки и варочной.
              </p>
            )}
          </>
        )}
      </Section>

      <Section id="small" icon={<TechIcon kind="small" />} title="Мелкая техника на столешнице" summary={n.small ? 'да — нужен свободный участок' : 'почти нет'}>
        <p className="muted small">Чайник, кофемашина, тостер — нужен свободный участок столешницы.</p>
        <Seg
          label="Мелкая техника"
          value={n.small}
          onChange={(small) => setNeeds({ small })}
          options={[
            { id: true, label: 'Да' },
            { id: false, label: 'Почти нет' },
          ]}
        />
      </Section>
    </SectionGroup>
  );
}

/** Сводка мойки для строки «Техника». */
function sinkSummary(n: KitchenNeeds): string {
  if (n.sink === 'have') return `есть · тумба ${n.sinkWidth} мм`;
  const mode = sinkModeOf(n);
  if (mode === 'auto') return 'купить · подберёт программа';
  const list = sinkOptionsOf(n);
  if (mode === 'exact') return `${list[0]?.purchased ? 'куплена' : 'купить'} · ${list[0] ? sinkLabel(list[0]).toLowerCase() : ''}`;
  return `купить · ${list.length > 1 ? `допустимо ${list.length}` : list[0] ? sinkLabel(list[0]).toLowerCase() : ''}`;
}

const SINK_SHAPES: SinkShape[] = ['rect', 'square', 'round', 'oval', 'trapezoid', 'corner'];
const SINK_CONFIGS: SinkKind[] = ['single', 'one_and_half', 'double', 'wing'];

/** Почему такой вид чаш не бывает у этой формы (null — можно). */
const configWhy = (shape: SinkShape, k: SinkKind): string | null => (shape === 'corner' ? null : sinkIncompatible(shape, presetOfKind(k), k === 'wing' ? 'right' : 'none'));

/** Сменили форму: чаши подстраиваются под допустимые (угловая — угловые чаши; круглая / овальная — одна чаша). */
function withShape(o: SinkOption, shape: SinkShape): SinkOption {
  if (shape === 'corner') return { ...o, shape, kind: 'corner', wingSide: undefined };
  const kind: SinkKind = o.kind === 'corner' || configWhy(shape, o.kind) ? 'single' : o.kind;
  return { ...o, shape, kind, ...(kind === 'wing' ? {} : { wingSide: undefined }) };
}

/**
 * Одна мойка (ТЗ «Регрессии» §18.2–18.8): форма и чаши — раздельно, рисунками; крыло — с какой стороны; свои размеры
 * (наружные, мм — у конкретной модели; пусто — типовые), чаша, монтаж. Недоступное сочетание — серым с причиной.
 */
function SinkOptionEditor({ o, onChange, exact }: { o: SinkOption; onChange: (o: SinkOption) => void; exact?: boolean }) {
  const bowls = o.kind === 'double' ? [300, 340, 400] : o.kind === 'one_and_half' ? [340, 400] : o.shape === 'round' ? [380, 420, 450, 500] : [340, 400, 450, 500, 700];
  const fit = sinkCabinetFor(sinkChoiceFromOption(o));
  return (
    <>
      <span className="field-label">Форма</span>
      <VisualChoice
        label="Форма мойки"
        selected={[o.shape]}
        onChange={(shape) => onChange(withShape(o, shape))}
        options={SINK_SHAPES.map((id) => ({ value: id, title: SINK_SHAPE_NAMES[id], preview: <SinkSketch kind={id === 'corner' ? 'corner' : 'single'} shape={id} /> }))}
      />
      {o.shape !== 'corner' && (
        <>
          <span className="field-label">Чаши</span>
          <VisualChoice
            label="Конфигурация чаш"
            selected={[o.kind]}
            onChange={(kind) => onChange({ ...o, kind, ...(kind === 'wing' ? { wingSide: o.wingSide ?? 'right' } : { wingSide: undefined }), bowl: undefined })}
            options={SINK_CONFIGS.map((id) => {
              const why = configWhy(o.shape, id);
              return { value: id, title: SINK_KIND_NAMES[id], preview: <SinkSketch kind={id} shape={o.shape} wingSide={o.wingSide} />, disabled: !!why, disabledReason: why ?? undefined };
            })}
          />
        </>
      )}
      {o.kind === 'wing' && (
        <Seg
          label="Крыло"
          value={o.wingSide ?? 'right'}
          onChange={(wingSide) => onChange({ ...o, wingSide })}
          options={[
            { id: 'left' as const, label: 'Крыло слева' },
            { id: 'right' as const, label: 'Крыло справа' },
          ]}
        />
      )}
      <div className="dim-fields">
        <OptNumberField label="Ширина мойки" suffix="мм" decimals={0} value={o.width} placeholder="типовая" onCommit={(width) => onChange({ ...o, width: width ? Math.round(width) : undefined })} />
        <OptNumberField label="Глубина мойки" suffix="мм" decimals={0} value={o.depth} placeholder="типовая" onCommit={(depth) => onChange({ ...o, depth: depth ? Math.round(depth) : undefined })} />
      </div>
      {!o.width && o.kind !== 'corner' && (
        <Seg
          label={o.kind === 'double' ? 'Ширина каждой чаши' : o.shape === 'round' ? 'Диаметр чаши' : 'Ширина чаши'}
          value={o.bowl ?? 0}
          onChange={(b) => onChange({ ...o, bowl: b || undefined })}
          options={[{ id: 0, label: 'Не знаю' }, ...widths(bowls)]}
        />
      )}
      <span className="field-label">Монтаж</span>
      <Seg label="Монтаж" value={o.mount} onChange={(mount) => onChange({ ...o, mount })} options={(Object.keys(SINK_MOUNT_NAMES) as SinkMount[]).map((id) => ({ id, label: SINK_MOUNT_NAMES[id] }))} />
      {exact && <Check label="Мойка уже куплена — размеры точные, программа их не меняет" checked={!!o.purchased} onChange={(purchased) => onChange({ ...o, purchased })} />}
      <p className="muted small">
        {fit.why} {o.width ? 'Вырез — по размерам мойки; сверьте с паспортом.' : 'Размеры — типовые, сверьте с выбранной моделью.'}
      </p>
    </>
  );
}

/** Мойка (ТЗ «Регрессии» §18.4): уже есть — ширина шкафа; ещё нет — конкретная модель / из разрешённых (у каждой свои размеры) / автоматически. */
function SinkQuestion({ n }: { n: KitchenNeeds }) {
  const have = n.sink === 'have';
  const mode = sinkModeOf(n);
  const list = sinkOptionsOf(n);
  // переход в «конкретная» / «из разрешённых» — прежние ответы становятся списком (ничего не теряется)
  const stored = n.sinkOptions?.length ? n.sinkOptions : legacySinkOptions(n);
  const setList = (sinkOptions: SinkOption[]) => setNeeds({ sinkOptions });
  const put = (o: SinkOption) => setList(stored.map((x) => (x.id === o.id ? o : x)));
  const add = () => {
    const id = `s${Date.now().toString(36)}`;
    setList([...stored, { id, shape: 'rect', kind: 'single', mount: stored[0]?.mount ?? 'inset' }]);
  };
  return (
    <>
      <Seg
        label="Мойка"
        value={have ? 'have' : 'buy'}
        onChange={(sink) => setNeeds({ sink })}
        options={[
          { id: 'have' as const, label: 'Уже стоит' },
          { id: 'buy' as const, label: 'Ещё нет' },
        ]}
      />
      {have ? (
        <Seg label="Ширина тумбы под мойку" value={n.sinkWidth} onChange={(sinkWidth) => setNeeds({ sinkWidth })} options={widths(SINK_CABINET_WIDTHS)} />
      ) : (
        <>
          <Seg
            label="Как выбрать мойку"
            value={mode}
            onChange={(sinkMode) => setNeeds({ sinkMode, sinkOptions: stored })}
            options={[
              { id: 'exact' as const, label: 'Конкретная модель' },
              { id: 'allowed' as const, label: 'Подобрать из разрешённых' },
              { id: 'auto' as const, label: 'Автоматически' },
            ]}
          />
          {mode === 'auto' && <p className="muted small">Программа возьмёт прямоугольную врезную мойку — с одной чашей или полторы, какая лучше встанет. Размеры типовые.</p>}
          {mode === 'exact' && list[0] && <SinkOptionEditor o={list[0]} onChange={put} exact />}
          {mode === 'allowed' && (
            <>
              <SectionGroup key={stored.map((o) => o.id).join()} initial={stored.length === 1 ? stored[0].id : undefined}>
                {stored.map((o, i) => (
                  <Section key={o.id} id={o.id} title={`Мойка ${i + 1}`} summary={`${sinkLabel(o)} · ${SINK_MOUNT_NAMES[o.mount].toLowerCase()}`}>
                    <SinkOptionEditor o={o} onChange={put} />
                    {stored.length > 1 && (
                      <button className="link-btn small" onClick={() => setList(stored.filter((x) => x.id !== o.id))}>
                        Убрать эту мойку из разрешённых
                      </button>
                    )}
                  </Section>
                ))}
              </SectionGroup>
              <button className="small" onClick={add}>
                ＋ Ещё одна разрешённая мойка
              </button>
              {stored.length > 1 && <p className="muted small">Варианты кухни будут с каждой мойкой; у каждой свои размеры и монтаж.</p>}
            </>
          )}
        </>
      )}
    </>
  );
}

const HOT_MODE = { normal: 'Обычная проверка', avoid: 'Избегать горячих зон', strict: 'Строго исключать' } as const;

/** Шаг «Удобство» (ТЗ «Регрессии» §15.4): каждый ответ влияет на подбор, оценку или предупреждения. */
function NeedsStep({ n }: { n: KitchenNeeds }) {
  const known = useEditor((s) => s.project.settings.userHeights ?? []);
  const STORAGE = { drawers: 'в ящиках', doors: 'на полках', any: 'всё равно' } as const;
  return (
    <>
      <Q
        title="Сколько человек готовит одновременно"
        hint="Двое и больше — нужны независимые рабочие места: участок столешницы от 60 см с местом перед ним, и места двоих не пересекаются (узкий проход между рядами — одно место). Если помещение не вмещает — варианты это объяснят."
      >
        <Seg
          label="Сколько готовят"
          value={n.cooks}
          onChange={(cooks) => setNeeds({ cooks })}
          options={[
            { id: 1, label: '1' },
            { id: 2, label: '2' },
            { id: 3, label: '3 и больше' },
          ]}
        />
      </Q>
      <Q title="Что важнее" hint="Больше поверхности — +300 мм свободной столешницы в рабочей зоне; баланс — обычная.">
        <Seg
          label="Что важнее"
          value={n.worktop}
          onChange={(worktop) => setNeeds({ worktop })}
          options={[
            { id: 'more', label: 'Больше рабочей поверхности' },
            { id: 'normal', label: 'Баланс' },
          ]}
        />
      </Q>
      <Q
        title="Как упорядочить варианты"
        hint="Сначала — лучшие по выбранному, потом по общей оценке. Всё считается по расстановке: хранение — объём шкафов без техники (ориентировочно), проходы — число замечаний."
      >
        <Seg
          label="Порядок вариантов"
          value={n.priority ?? 'balance'}
          onChange={(priority) => setNeeds({ priority })}
          options={(Object.keys(PRIORITY_NAMES) as KitchenPriority[]).map((id) => ({ id, label: PRIORITY_NAMES[id] }))}
        />
      </Q>
      <SectionGroup>
        <Section
          id="work"
          title="Рабочие зоны и хранение"
          summary={`${n.cooking === 'much' ? 'готовим много' : n.cooking === 'rare' ? 'готовим редко' : 'каждый день'} · хранение ${STORAGE[n.storage]}`}
        >
          <Q title="Как часто готовите" hint="«Много» — длиннее рабочая поверхность.">
            <Seg
              label="Как часто готовите"
              value={n.cooking}
              onChange={(cooking) => setNeeds({ cooking })}
              options={[
                { id: 'rare', label: 'Редко' },
                { id: 'daily', label: 'Каждый день' },
                { id: 'much', label: 'Много' },
              ]}
            />
          </Q>
          <Q title="Посуду, кастрюли, продукты удобнее хранить" hint="Ящики удобнее (всё видно сверху), но дороже полок. У варочной — ящики, если не выбрано «на полках».">
            <Seg
              label="Хранение"
              value={n.storage}
              onChange={(storage) => setNeeds({ storage })}
              options={[
                { id: 'drawers', label: 'В ящиках' },
                { id: 'doors', label: 'На полках за дверцами' },
                { id: 'any', label: 'Всё равно' },
              ]}
            />
          </Q>
        </Section>
        <Section id="safety" title="Безопасность и проходы" summary={`варочная от прохода от ${(n.hotBuffer ?? HOT_BUFFER) / 10} см · ${HOT_MODE[n.hotZone ?? 'avoid'].toLowerCase()}`}>
          <Q
            title="Варочная возле прохода"
            hint="Горячая зона: варочная и место готовящего. Проверяются входы и двери с любой стены, выход на балкон и пути между ними и к столу — приблизительно, по прямой между дверями."
          >
            <Seg
              label="Варочная возле прохода"
              value={n.hotZone ?? 'avoid'}
              onChange={(hotZone) => setNeeds({ hotZone })}
              options={(['normal', 'avoid', 'strict'] as const).map((id) => ({ id, label: HOT_MODE[id] }))}
            />
            <p className="muted small">
              {(n.hotZone ?? 'avoid') === 'strict'
                ? 'Варианты ближе буфера не показываются (если других нет — показываются с пояснением). Вручную кухню всё равно можно поправить — будет предупреждение.'
                : (n.hotZone ?? 'avoid') === 'normal'
                  ? 'Ближе буфера — только пояснение и небольшой минус.'
                  : 'Ближе буфера — заметный минус: программа ищет положение удобнее.'}
            </p>
          </Q>
          <Q title="Желаемый буфер" hint="Проектный ориентир, а не обязательная норма.">
            <div className="dim-fields">
              <OptNumberField
                label="Буфер"
                suffix="мм"
                decimals={0}
                value={n.hotBuffer}
                placeholder={String(HOT_BUFFER)}
                onCommit={(b) => setNeeds({ hotBuffer: b ? Math.max(100, Math.min(1500, Math.round(b))) : undefined })}
              />
            </div>
          </Q>
        </Section>
        <Section id="height" title="Рост пользователей" summary={known.length ? `из настроек: ${Math.max(...known) / 10} см` : n.cookHeight ? `${n.cookHeight / 10} см` : 'не задан'}>
          {known.length ? (
            <p className="muted small">Рост жильцов уже задан в настройках (⚙) — по нему проверяется, достанете ли до верхних полок.</p>
          ) : (
            <Q title="Рост того, кто готовит чаще" hint="Нужно, чтобы проверить, достанете ли до верхних полок. Можно пропустить.">
              <label className="kw-num">
                <input
                  type="number"
                  min={120}
                  max={220}
                  step={1}
                  value={n.cookHeight ? n.cookHeight / 10 : ''}
                  placeholder="—"
                  onChange={(e) => setNeeds({ cookHeight: Number(e.target.value) ? Number(e.target.value) * 10 : undefined })}
                />
                см
              </label>
            </Q>
          )}
        </Section>
        <Section
          id="compromise"
          title="Допустимые компромиссы"
          summary={`разрешено: ${Object.values(compromiseOf(n)).filter(Boolean).length} из ${Object.keys(COMPROMISE_NAMES).length} · ${n.style === 'simple' ? 'проще и дешевле' : 'удобство'}`}
        >
          <Q title="Если кухня не помещается" hint="Каждое изменение — отдельно. Вариант с разрешённым изменением помечается «компромисс» и объясняет, что изменено; это не ошибка.">
            {(Object.keys(COMPROMISE_NAMES) as (keyof CompromisePolicy)[]).map((k) => (
              <Check key={k} label={COMPROMISE_NAMES[k]} checked={compromiseOf(n)[k]} onChange={(on) => setNeeds({ compromise: { ...compromiseOf(n), [k]: on } })} />
            ))}
            <p className="muted small">Купленная мебель и техника сохраняют свои размеры и конструкцию — сборщик их не меняет; изменить можно только вручную в свойствах предмета.</p>
          </Q>
          <Q title="Ящики или полки, когда «всё равно»" hint="«Удобство» — при ответе «всё равно» шкафы будут с ящиками; «проще» — с полками за дверцами.">
            <Seg
              label="Что важнее"
              value={n.style}
              onChange={(style) => setNeeds({ style })}
              options={[
                { id: 'simple', label: 'Проще и дешевле' },
                { id: 'comfort', label: 'Удобство' },
              ]}
            />
          </Q>
        </Section>
      </SectionGroup>
    </>
  );
}

/**
 * В комнате — прошлая кухня, не собранная мастером: заменить её новой (убрать той же командой, Ctrl+Z вернёт) или оставить.
 * `compact` — над вариантами, пока не ответили.
 */
function OldKitchenQuestion({ v, n, compact }: { v: Variant; n: KitchenNeeds; compact?: boolean }) {
  const old = strayKitchenItems(v, n);
  if (!old.length || (compact && n.clearOld !== undefined)) return null;
  const pick = (clearOld: boolean) => {
    setNeeds({ clearOld });
    if (compact) startProposal();
  };
  return (
    <Q title="В комнате уже стоит кухонная мебель" hint={`${strayList(old)} — ${old.length} шт. Мастер их не собирал, они мешают новой кухне (углы, проходы).`}>
      <Seg
        label="Прошлая кухня"
        value={n.clearOld as boolean}
        onChange={pick}
        options={[
          { id: true, label: 'Заменить новой кухней' },
          { id: false, label: 'Оставить' },
        ]}
      />
      {n.clearOld && <p className="muted small">Уберутся при «Применить» вместе с её столешницей; Ctrl+Z вернёт всё как было. Купленные и отмеченные «моя мебель» не трогаются.</p>}
    </Q>
  );
}

/** Группы вариантов после финальной проверки. */
const GROUPS: { id: 'ok' | 'compromise' | 'problem'; title: string; hint: string }[] = [
  { id: 'ok', title: 'Подходящие', hint: '✓ Все обязательные требования соблюдены.' },
  { id: 'compromise', title: 'Компромиссные', hint: '⚠ Чтобы всё поместилось, что-то изменено — причины в карточке.' },
  { id: 'problem', title: 'Проблемные — не рекомендованы', hint: '× Критичные ограничения или не вся техника поставлена — причины в карточке.' },
];

/** Прокрутка списка вариантов: вернуть после «Посмотреть на плане» (ТЗ §6.4). Только вид — не в сторе и не в проекте. */
let variantsScroll = 0;

/** Ход подбора: этап и фактический счётчик, «Отменить» (ТЗ §10.3–10.4). */
function Progress({ busy }: { busy: NonNullable<ReturnType<typeof useEditor.getState>['kitchenWizard']>['busy'] }) {
  if (!busy) return null;
  const stage = busy.stage === 'search' ? 'Ищем расстановки' : busy.more ? 'Проверяем следующие планировки' : 'Проверяем лучшие планировки';
  return (
    <div className="kw-progress" role="status" aria-live="polite">
      <span className="kw-spinner" aria-hidden />
      <span>
        {stage}
        {busy.total > 0 ? `: ${busy.done} из ${busy.total}` : '…'}
      </span>
      <button onClick={cancelProposal}>Отменить</button>
    </div>
  );
}

function VariantsStep({ v, results, found }: { v: Variant; results: SmartCandidate[] | null; found: number }) {
  const n = useEditor((s) => s.kitchenWizard?.needs) ?? DEFAULT_NEEDS;
  const tier = useEditor((s) => s.kitchenWizard?.tier) ?? 'lower';
  const expanded = useEditor((s) => s.kitchenWizard?.expanded ?? null);
  const busy = useEditor((s) => s.kitchenWizard?.busy);
  const w = useEditor((s) => s.kitchenWizard);
  const [problemsOpen, setProblemsOpen] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  // вернуть прокрутку списка после просмотра на плане; запомнить при уходе
  useLayoutEffect(() => {
    const scroller = top.current?.closest('.kw-main');
    if (!scroller) return;
    scroller.scrollTop = variantsScroll;
    const keep = () => (variantsScroll = scroller.scrollTop);
    scroller.addEventListener('scroll', keep, { passive: true });
    return () => scroller.removeEventListener('scroll', keep);
  }, []);
  // раскрытая карточка — в поле зрения (без прокрутки, если уже видна)
  useEffect(() => {
    if (!expanded) return;
    const el = document.getElementById(`kw-card-${expanded}`);
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [expanded]);
  if (busy && !busy.more)
    return (
      <div ref={top}>
        <Progress busy={busy} />
      </div>
    );
  if (!results)
    return (
      <div ref={top}>
        <p className="muted">Нажмите «Предложить варианты».</p>
      </div>
    );
  if (!results.length)
    return (
      <div ref={top}>
        <OldKitchenQuestion v={v} n={n} compact />
        <p className="warn-text">
          Подходящих вариантов не нашлось:{' '}
          {n.sides?.length
            ? 'по выбранным стенам кухня не помещается (или форма не подходит к ним). Отметьте ещё стену или нажмите «Все стены» на шаге «Помещение».'
            : 'стороны комнаты слишком короткие или заняты. Попробуйте другую форму, без части техники или «Выбрать стены вручную» на шаге «Помещение».'}
        </p>
        {(!!n.sides?.length || !!n.shapes?.length || (n.shape && n.shape !== 'auto')) && (
          <button
            className="primary"
            onClick={() => {
              setNeeds({ sides: undefined, shapes: undefined, shape: 'auto' });
              startProposal();
            }}
          >
            Собрать по всем стенам, любой формы
          </button>
        )}
      </div>
    );
  const hasMezz = results.some((c) => c.plan.items.some((f) => previewTier(f) === 'mezz'));
  const limits = useEditor.getState().kitchenWizard?.limits ?? [];
  return (
    <div ref={top} className="kw-variants">
      {n.sidesLost ? <p className="warn-text small">⚠ {LOST_NOTE(n.sidesLost)}</p> : null}
      {limits.map((l) => (
        <p key={l} className="warn-text small">
          ⚠ {l}
        </p>
      ))}
      <p className="muted small">
        Найдено разных планировок: {found}, показаны {results.length} самых разных. Метка «лучший» не ставится — сравните плюсы и минусы. На схеме: Х — холодильник, М — мойка, ПМ — посудомойка, В —
        варочная, ДШ — духовой шкаф, СВЧ — микроволновка, ВТ — вытяжка; обычные шкафы — без подписей.
      </p>
      <div className="segmented wrap kw-tiers" role="radiogroup" aria-label="Ярус на схемах">
        {TIER_VIEWS.map((t) => {
          const none = t.id === 'mezz' && !hasMezz;
          return (
            <button
              key={t.id}
              role="radio"
              aria-checked={tier === t.id}
              className={tier === t.id ? 'active' : ''}
              disabled={none}
              title={none ? 'Антресолей в этих вариантах нет' : undefined}
              onClick={() => setPreviewTierView(t.id)}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <OldKitchenQuestion v={v} n={n} compact />
      {GROUPS.map((g) => {
        const idx = results.map((c, i) => ({ c, i })).filter(({ c }) => (c.status ?? 'ok') === g.id);
        if (!idx.length) return null;
        // проблемные при наличии подходящих — свёрнуты (не рекомендованы) и не строятся, пока не открыты
        const fold = g.id === 'problem' && results.some((c) => c.status !== 'problem');
        const open = !fold || problemsOpen || idx.some(({ c }) => c.id === expanded);
        return (
          <section key={g.id} className="kw-group">
            {fold ? (
              <button className="kw-fold" aria-expanded={open} onClick={() => setProblemsOpen(!open)}>
                <span aria-hidden>{open ? '▾' : '▸'}</span> {g.title} ({idx.length})
              </button>
            ) : (
              <p className="field-label">{g.title}</p>
            )}
            {open && (
              <>
                <p className="muted small">{g.hint}</p>
                <div className="kw-cards">
                  {idx.map(({ c, i }) => (
                    <VariantCard key={c.id ?? i} v={v} c={c} i={i} n={n} tier={tier} expanded={expanded === c.id} />
                  ))}
                </div>
              </>
            )}
          </section>
        );
      })}
      {busy?.more && <Progress busy={busy} />}
      {w && !busy && hasMoreVariants(w) && (
        <button className="kw-more" onClick={() => startProposal(true)} title="Следующие разные планировки из уже найденных; показанные останутся">
          Показать ещё планировки
        </button>
      )}
      {w?.exhausted && <p className="muted small kw-more">Все найденные разные планировки показаны.</p>}
    </div>
  );
}

/** Окна и двери комнаты для схем: отрезки, перенесённые на ближнюю сторону контура комнаты (а не на ось стены). */
const holesCache = new WeakMap<Variant, Map<string, ReturnType<typeof holesOfRaw>>>();
function holesOf(v: Variant, contour: Point[]) {
  const key = contour.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(';');
  let m = holesCache.get(v);
  if (!m) holesCache.set(v, (m = new Map()));
  let h = m.get(key);
  if (!h) m.set(key, (h = holesOfRaw(v, contour)));
  return h;
}
function holesOfRaw(v: Variant, contour: Point[]) {
  const geom = getDerived(v).geom;
  const onContour = (a: Point, b: Point) => {
    const d = { x: b.x - a.x, y: b.y - a.y };
    const L = Math.hypot(d.x, d.y) || 1;
    let best: { p: Point; q: Point; e: number } | null = null;
    for (let i = 0; i < contour.length; i++) {
      const p = contour[i];
      const q = contour[(i + 1) % contour.length];
      const e = { x: q.x - p.x, y: q.y - p.y };
      const el = Math.hypot(e.x, e.y) || 1;
      if (Math.abs((d.x * e.y - d.y * e.x) / (L * el)) > 0.01) continue; // не параллельна
      const off = Math.abs(((a.x - p.x) * e.y - (a.y - p.y) * e.x) / el);
      // проём должен лежать на самой стороне, а не на её продолжении (окна соседней комнаты на той же прямой)
      const ta = ((a.x - p.x) * e.x + (a.y - p.y) * e.y) / (el * el);
      const tb = ((b.x - p.x) * e.x + (b.y - p.y) * e.y) / (el * el);
      if (Math.min(Math.max(ta, tb), 1) - Math.max(Math.min(ta, tb), 0) <= 0) continue;
      if (off < 400 && (!best || off < best.e)) best = { p, q, e: off };
    }
    if (!best) return null;
    const { p, q } = best;
    const e = { x: q.x - p.x, y: q.y - p.y };
    const ee = e.x * e.x + e.y * e.y || 1;
    const pr = (x: Point) => {
      const t = ((x.x - p.x) * e.x + (x.y - p.y) * e.y) / ee;
      const tc = Math.max(0, Math.min(1, t));
      return { x: p.x + e.x * tc, y: p.y + e.y * tc };
    };
    return { a: pr(a), b: pr(b) };
  };
  return Object.values(v.openings).flatMap((o) => {
    const og = openingGeom(geom, o);
    if (!og) return [];
    return og.parts.flatMap((part) => {
      const seg = onContour({ x: og.wall.a.x + og.dir.x * part.s0, y: og.wall.a.y + og.dir.y * part.s0 }, { x: og.wall.a.x + og.dir.x * part.s1, y: og.wall.a.y + og.dir.y * part.s1 });
      return seg ? [{ win: part.kind === 'window', ...seg }] : [];
    });
  });
}

/** Стен прежней кухни больше нет. */
const LOST_NOTE = (k: number) =>
  `Стен, по которым стояла кухня, больше нет на плане (${k} шт.) — стены и форму программа выбирает заново по всем стенам комнаты. Отметьте нужные стены, если хотите по-своему.`;

/** «Границы» внутри комнаты и на её контуре (висящие — только показать). */
function boundariesIn(v: Variant, contour: Point[]): { id: string; a: Point; b: Point }[] {
  const out: { id: string; a: Point; b: Point }[] = [];
  for (const g of getDerived(v).geom.walls.values()) {
    if (g.wall.kind !== 'virtual' || g.wall.demolish) continue;
    const mid = { x: (g.a.x + g.b.x) / 2, y: (g.a.y + g.b.y) / 2 };
    if (pointInPolygon(mid, contour) || contour.some((p, i) => distToSeg(mid, p, contour[(i + 1) % contour.length]) < 5)) out.push({ id: g.wall.id, a: g.a, b: g.b });
  }
  return out;
}
const distToSeg = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};

/** Стены будущей кухни: схема комнаты, клик по стене — отметить / снять; ничего не отмечено — программа выбирает сама. */
function WallPicker({ v, n }: { v: Variant; n: KitchenNeeds }) {
  const room = kitchenRooms(v).find((r) => roomId(r) === n.roomLabel) ?? kitchenRooms(v)[0];
  if (!room) return null;
  const sides = roomSides(v, room).filter((sd) => sd.length >= 300);
  const picked = new Set(n.sides ?? []);
  const toggle = (k: string) => {
    const sd = sides.find((x) => sideKey(x) === k);
    const keys = sd ? sd.walls.map((w) => `${w.wallId}:${w.side}`) : [k];
    setNeeds({ sides: sd && sidePicked(sd, picked) ? [...picked].filter((x) => !keys.includes(x)) : [...picked, k] });
  };
  const pts = room.contour;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const pad = 350;
  const x0 = Math.min(...xs) - pad;
  const y0 = Math.min(...ys) - pad;
  const w = Math.max(...xs) - x0 + pad;
  const h = Math.max(...ys) - y0 + pad;
  const m = Math.max(w, h);
  const c = { x: xs.reduce((a, b) => a + b, 0) / xs.length, y: ys.reduce((a, b) => a + b, 0) / ys.length };
  // обход контура: внутренность слева (+1) или справа (−1) от стороны
  const orient = pts.reduce((a, p, i) => a + p.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * p.y, 0) > 0 ? 1 : -1;
  const hint = picked.size
    ? `Отмечено стен: ${picked.size} — варианты только по ним (прямая — по одной из них, Г и П — по соседним отмеченным).`
    : 'Ничего не отмечено — программа сама переберёт все стены. Кликните по стенам, где должна быть кухня.';
  return (
    <Q title="Стены для кухни" hint={hint}>
      <svg className="kw-walls" viewBox={`${x0} ${y0} ${w} ${h}`} role="group" aria-label="Стены для кухни">
        <polygon points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="#fff" stroke="#c4c9d1" strokeWidth={m / 200} />
        <BoxMarks v={v} scale={m} />
        {sides.map((sd) => {
          const k = sideKey(sd);
          const on = sidePicked(sd, picked);
          const bnd = sd.walls.every((w) => v.walls[w.wallId]?.kind === 'virtual');
          // у «Границы» две стороны на одной линии — каждую рисуем чуть в свою сторону (куда смотрят шкафы)
          const L = Math.hypot(sd.b.x - sd.a.x, sd.b.y - sd.a.y) || 1;
          const nx = (-(sd.b.y - sd.a.y) / L) * orient;
          const ny = ((sd.b.x - sd.a.x) / L) * orient;
          const off = bnd ? m / 40 : 0;
          const A = { x: sd.a.x + nx * off, y: sd.a.y + ny * off };
          const B = { x: sd.b.x + nx * off, y: sd.b.y + ny * off };
          const mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
          const d = Math.hypot(c.x - mid.x, c.y - mid.y) || 1;
          // подпись — чуть внутрь комнаты от середины стены (у «Границы» — в свою сторону)
          const lp = bnd ? { x: mid.x + nx * m * 0.035, y: mid.y + ny * m * 0.035 } : { x: mid.x + ((c.x - mid.x) / d) * m * 0.07, y: mid.y + ((c.y - mid.y) / d) * m * 0.07 };
          const label = `${bnd ? '«Граница»' : 'Стена'} ${Math.round(sd.length)} мм`;
          return (
            <g
              key={k}
              className={`kw-wall${on ? ' on' : ''}${bnd ? ' bnd' : ''}`}
              role="checkbox"
              aria-checked={on}
              aria-label={label}
              tabIndex={0}
              onClick={() => toggle(k)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toggle(k))}
            >
              <title>{on ? `${label} — снять` : `${label} — кухня здесь`}</title>
              <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="transparent" strokeWidth={m / 12} />
              <line className="kw-wall-line" x1={A.x} y1={A.y} x2={B.x} y2={B.y} strokeWidth={on ? m / 45 : m / 90} strokeLinecap="round" />
              <text x={lp.x} y={lp.y} fontSize={m / 22} textAnchor="middle" dominantBaseline="central">
                {Math.round(sd.length)}
              </text>
            </g>
          );
        })}
        {boundariesIn(v, pts).map((b) => (
          <g key={b.id} className="kw-bnd" pointerEvents="none">
            <line x1={b.a.x} y1={b.a.y} x2={b.b.x} y2={b.b.y} strokeWidth={m / 90} strokeDasharray={`${m / 50} ${m / 70}`} />
          </g>
        ))}
        {holesOf(v, pts).map((o, k) => (
          <line key={k} x1={o.a.x} y1={o.a.y} x2={o.b.x} y2={o.b.y} stroke={o.win ? '#1e6fff' : '#fff'} strokeWidth={m / 70} pointerEvents="none" opacity={o.win ? 0.8 : 1} />
        ))}
      </svg>
      <div className="kw-walls-foot">
        <span className="muted small">Синие отрезки — окна, разрывы — двери, пунктир — «Граница» (ряд её не пересекает).</span>
        {picked.size > 0 && (
          <button className="link-btn small" onClick={() => setNeeds({ sides: undefined })}>
            Все стены (выбрать самой программе)
          </button>
        )}
      </div>
    </Q>
  );
}

const ROLE_FILL: Record<string, string> = { Х: '#cfe3ff', Д: '#ffd9c2', М: '#c9efe8', П: '#e3dcff', В: '#ffc9c9', '★': '#d9f2c4' };

type TierView = PreviewTier | 'all';
const TIER_VIEWS: { id: TierView; label: string }[] = [
  { id: 'lower', label: 'Нижние' },
  { id: 'upper', label: 'Верхние' },
  { id: 'mezz', label: 'Антресоли' },
  { id: 'all', label: 'Все' },
];

/** Подпись в мини-плане: короткое обозначение по центру модуля, горизонтально; не помещается — без текста (есть в перечне под схемой). */
function FitLabel({ f, text, scale }: { f: FurnitureItem; text: string; scale: number }) {
  const fp = footprint(f);
  const bw = Math.max(...fp.map((p) => p.x)) - Math.min(...fp.map((p) => p.x));
  const bh = Math.max(...fp.map((p) => p.y)) - Math.min(...fp.map((p) => p.y));
  // сочетание «ДШ+СВЧ» — в одну строку или в две, где крупнее
  const fit = (lines: string[]) => Math.min(scale / 14, (bw * 0.9) / (Math.max(...lines.map((x) => x.length)) * 0.62), (bh * 0.7) / (lines.length * 1.1));
  const parts = text.split('+');
  const two = parts.length > 1 ? [parts[0], ...parts.slice(1).map((x) => `+${x}`)] : [text];
  const lines = fit(two) > fit([text]) * 1.15 ? two : [text];
  const size = fit(lines);
  if (size < scale / 80) return null;
  return (
    <text x={f.x} y={f.y} fontSize={size} textAnchor="middle" fill="#22252a" pointerEvents="none">
      {lines.map((x, i) => (
        <tspan key={i} x={f.x} dy={i === 0 ? `${-(lines.length - 1) * 0.55 + 0.35}em` : '1.1em'}>
          {x}
        </tspan>
      ))}
    </text>
  );
}

/** Мини-план варианта: контур комнаты и модули выбранного яруса; подписана только техника (по фактическому составу). */
const MiniPlan = memo(function MiniPlan({
  v,
  c,
  n,
  tier,
  sel,
  onPick,
  locked,
}: {
  v: Variant;
  c: SmartCandidate;
  n: KitchenNeeds;
  tier: TierView;
  sel: Id | null;
  onPick: (id: Id | null) => void;
  locked: Set<Id>;
}) {
  // схема строится на вариант, ярус и выбор (раскрытие карточки, прокрутка и т. п. её не пересчитывают); выбор — без подбора
  return useMemo(() => miniPlanSvg(v, c, n, tier, sel, onPick, locked), [v, c, n, tier, sel, onPick, locked]);
});

/** Схема варианта: комната, проёмы, контуры мебели яруса и подписи техники. */
function miniPlanSvg(v: Variant, c: SmartCandidate, n: KitchenNeeds, tier: TierView, sel: Id | null, onPick: (id: Id | null) => void, locked: Set<Id>) {
  const room = getDerived(v).rooms.find((r) => c.spec.walls.some((w) => r.sides.some((s) => s.wallId === w.wallId && s.side === w.side))) ?? getDerived(v).rooms[0];
  const role = new Map<string, string>();
  for (const s of c.plan.segments) for (const p of s.slots) if (p.item && p.slot.role) role.set(p.item.id, p.slot.role);
  // на схеме — короткие обозначения (Х, М, ПМ, В, ДШ, СВЧ, ВТ), расшифровка — над вариантами
  const labels = new Map([...previewLabels(c, n)].map(([id, t]) => [id, previewShort(t)]));
  const pts = room?.contour ?? [];
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs) - 100;
  const y0 = Math.min(...ys) - 100;
  const w = Math.max(...xs) - x0 + 100;
  const h = Math.max(...ys) - y0 + 100;
  const m = Math.max(w, h);
  // встроенная техника и варочная панель — на месте своего шкафа (подпись и цвет — у него)
  // пересборка: закреплённые / оставленные модули прежней кухни — тоже на схеме (с замком)
  const keptItems = c.plan.kept.map((id) => v.furniture[id]).filter((f): f is FurnitureItem => !!f && !f.host && !isHob(f));
  const visible = [...c.plan.items.filter((f) => !f.host && !isHob(f)), ...keptItems];
  const full = previewLabels(c, n);
  const tall = (f: FurnitureItem) => previewTier(f) === 'lower' && f.height > 1500;
  // ярус — сплошным; высокие в «Верхних» и «Антресолях» и верхние ярусы в «Все» — пунктиром как ориентир
  const shown = visible.flatMap((f) => {
    const t = previewTier(f);
    if (tier === 'all') return [{ f, ghost: t !== 'lower' }];
    if (t === tier) return [{ f, ghost: false }];
    if (tier !== 'lower' && tall(f)) return [{ f, ghost: true }];
    return [];
  });
  // «Все»: подпись верхнего прибора над подписанным нижним (вытяжка над варочной) — одной подписью, без наложения
  const merged = new Map(labels);
  if (tier === 'all')
    for (const { f, ghost } of shown) {
      if (!ghost || !labels.has(f.id)) continue;
      const under = shown.find(({ f: g, ghost: gg }) => !gg && labels.has(g.id) && Math.hypot(g.x - f.x, g.y - f.y) < Math.max(g.width, g.depth) / 2);
      if (under) {
        merged.set(under.f.id, `${merged.get(under.f.id)}+${labels.get(f.id)!}`);
        merged.delete(f.id);
      }
    }
  // окна (синие) и двери (разрыв) — по реальным проёмам
  const holes = holesOf(v, pts);
  const sw = m / 60;
  return (
    <svg className="kw-mini" viewBox={`${x0} ${y0} ${w} ${h}`} role="group" aria-label="Схема варианта: выберите объект, чтобы узнать подробности">
      <polygon points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="#fff" stroke="#22252a" strokeWidth={m / 120} />
      <BoxMarks v={v} scale={m} />
      {holes.map((o, k) => (
        <line key={k} x1={o.a.x} y1={o.a.y} x2={o.b.x} y2={o.b.y} stroke={o.win ? '#1e6fff' : '#f4f5f7'} strokeWidth={sw} />
      ))}
      {shown.map(({ f, ghost }) => {
        const r = role.get(f.id);
        const fp = footprint(f);
        return (
          <polygon
            key={f.id}
            className="kw-mini-item"
            points={fp.map((p) => `${p.x},${p.y}`).join(' ')}
            fill={ghost ? 'none' : (r && ROLE_FILL[r]) || '#eef0f3'}
            stroke={sel === f.id ? '#1e6fff' : '#6b7280'}
            strokeWidth={sel === f.id ? m / 120 : m / 300}
            strokeDasharray={ghost ? `${m / 80} ${m / 120}` : undefined}
            tabIndex={ghost ? -1 : 0}
            role="button"
            aria-pressed={sel === f.id}
            aria-label={`${full.get(f.id) ?? f.name}${locked.has(f.id) || c.plan.kept.includes(f.id) ? ' (закреплён)' : ''}`}
            onClick={() => onPick(sel === f.id ? null : f.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onPick(sel === f.id ? null : f.id);
              }
            }}
          >
            <title>{full.get(f.id) ?? f.name}</title>
          </polygon>
        );
      })}
      {shown.map(({ f, ghost }) => ((!ghost || tier === 'all') && merged.has(f.id) ? <FitLabel key={`t${f.id}`} f={f} text={merged.get(f.id)!} scale={m} /> : null))}
      {shown.map(({ f, ghost }) =>
        !ghost && (locked.has(f.id) || c.plan.kept.includes(f.id)) ? (
          <text key={`l${f.id}`} x={f.x} y={f.y - Math.min(f.width, f.depth) / 4} fontSize={m / 30} textAnchor="middle" pointerEvents="none">
            <Icon name="lock" size={16} />
          </text>
        ) : null,
      )}
    </svg>
  );
}

/** Карточка выбранного на схеме объекта (§27.1): название, размеры, что встроено; закрепление (§29) — без подбора. */
function PreviewItemCard({ v, c, n, card, id, locks, onClose }: { v: Variant; c: SmartCandidate; n: KitchenNeeds; card: string; id: Id; locks: Record<Id, KitchenLock> | null; onClose: () => void }) {
  const f = c.plan.items.find((x) => x.id === id) ?? v.furniture[id];
  if (!f) return null;
  const full = previewLabels(c, n);
  const inside = c.plan.items.filter((g) => g.id !== id && (g.host?.cabinetId === id || ((isHob(g) || isHood(g)) && pointInPolygon({ x: g.x, y: g.y }, footprint(f)))));
  const kept = c.plan.kept.includes(id);
  const lk = locks?.[id] ?? {};
  return (
    <div className="kw-pick" role="region" aria-label="Выбранный объект">
      <p className="field-label">Выбранный объект</p>
      <p>
        <b>{full.get(id) ?? f.name}</b>
        {full.has(id) && full.get(id) !== f.name ? <span className="muted small"> · {f.name}</span> : null}
      </p>
      <p className="muted small">
        {Math.round(f.width)} × {Math.round(f.depth)} × {Math.round(f.height)} мм{f.elevation > 0 ? ` · низ на ${Math.round(f.elevation)} мм` : ''}
      </p>
      {inside.length > 0 && <p className="small">В нём / на нём: {inside.map((g) => g.name).join(', ')}</p>}
      {kept ? (
        <p className="muted small">🔒 Остаётся на месте из прежней кухни (закреплён, куплен или изменён вручную).</p>
      ) : (
        <div className="kw-lock-row">
          <span className="small">Закрепить:</span>
          {(['position', 'dimensions', 'configuration'] as const).map((k) => (
            <Check key={k} label={LOCK_NAMES[k]} checked={!!lk[k]} onChange={(on) => setPreviewLock(card, id, { [k]: on })} />
          ))}
        </div>
      )}
      <button type="button" onClick={onClose}>
        Закрыть
      </button>
    </div>
  );
}

/** Порядок функциональных мест по ходу кухни — короткой строкой (Х · М · ПМ · В). */
function orderLine(c: SmartCandidate): string {
  const names: Record<string, string> = { Х: 'Х', Д: 'ДШ', М: 'М', П: 'ПМ', В: 'В' };
  return c.order
    .split(' ')
    .map((r) => names[r] ?? '')
    .filter(Boolean)
    .join(' · ');
}

const STATUS_WORD = { ok: 'подходит', compromise: 'компромисс', problem: 'не рекомендован' } as const;

/**
 * Карточка варианта (ТЗ §5.3–6.3): закрытая — номер, название, схема и главное; «Подробнее» раскрывает (подробности монтируются
 * только раскрытыми); «Посмотреть на плане» — предпросмотр; «Применить» — создать кухню. Состояния не смешиваются.
 */
const VariantCard = memo(function VariantCard({ v, c, i, n, tier, expanded }: { v: Variant; c: SmartCandidate; i: number; n: KitchenNeeds; tier: TierView; expanded: boolean }) {
  const id = c.id ?? String(i);
  const status = c.status ?? 'ok';
  const order = orderLine(c);
  const [sel, setSel] = useState<Id | null>(null);
  const locks = useEditor((s) => (s.kitchenWizard?.previewLocks?.card === id ? s.kitchenWizard.previewLocks.items : null));
  const locked = useMemo(() => new Set(Object.keys(locks ?? {})), [locks]);
  return (
    <article id={`kw-card-${id}`} className={`kw-card${expanded ? ' expanded' : ''}`}>
      <button type="button" className="kw-card-head" aria-expanded={expanded} aria-controls={`kw-details-${id}`} onClick={() => toggleVariant(id)}>
        <span className="kw-card-title">
          Вариант {i + 1}: {c.title}
        </span>
        <span className={`kw-status ${status}`}>{STATUS_WORD[status]}</span>
      </button>
      <MiniPlan v={v} c={c} n={n} tier={tier} sel={sel} onPick={setSel} locked={locked} />
      {sel && <PreviewItemCard v={v} c={c} n={n} card={id} id={sel} locks={locks} onClose={() => setSel(null)} />}
      {locks && (
        <div className="kw-locks">
          <span className="small">
            Закреплено:{' '}
            {Object.keys(locks)
              .map((x) => c.plan.items.find((f) => f.id === x)?.name ?? x)
              .join(', ')}
          </span>
          <button type="button" className="primary" onClick={() => applyWithLocks(i)} title="Кухня применится (Ctrl+Z — отменить), закреплённые останутся, остальное подберётся заново">
            Подобрать остальные модули
          </button>
        </div>
      )}
      {order && <p className="muted small kw-order">Порядок: {order}</p>}
      {!expanded && c.surface && c.surface.total > 0 && (
        <p className="muted small kw-surface" title="Свободная — без мойки, варочной и техники на столешнице; рабочая зона — свободный участок от 60 см">
          Свободно {(c.surface.free / 1000).toFixed(1).replace('.', ',')} м столешницы · самый длинный участок {(c.surface.longest / 1000).toFixed(1).replace('.', ',')} м
        </p>
      )}
      {!expanded && c.cons[0] && <p className="small kw-first-con">⚠ {c.cons[0]}</p>}
      {expanded && <VariantDetails c={c} n={n} id={id} />}
      <div className="kw-card-actions">
        <button type="button" onClick={() => toggleVariant(id)} aria-expanded={expanded} aria-controls={`kw-details-${id}`}>
          {expanded ? 'Свернуть' : 'Подробнее'}
        </button>
        <button type="button" onClick={() => viewVariant(i)} title="Показать на плане (и в 3D), не применяя; можно поправить места в панели справа">
          Посмотреть на плане
        </button>
        <button type="button" className="primary" onClick={() => applyVariant(i)} title="Создать кухню одной командой (Ctrl+Z — как было)">
          Применить
        </button>
      </div>
    </article>
  );
});

/** Подробности раскрытой карточки: техника, столешница, плюсы и минусы, модификации, пояснения, что докупить. */
function VariantDetails({ c, n, id }: { c: SmartCandidate; n: KitchenNeeds; id: string }) {
  const buy = c.toBuy.reduce((q, b) => q + b.count, 0);
  const mods = variantMods(c);
  return (
    <div id={`kw-details-${id}`} className="kw-details">
      <p className="muted small kw-tech">{previewApplianceList(c, n).join(' · ') || 'Без техники'}</p>
      {c.surface && c.surface.total > 0 && (
        <p className="muted small">
          Столешница {(c.surface.total / 1000).toFixed(1).replace('.', ',')} м ({(c.surface.area / 1e6).toFixed(2).replace('.', ',')} м²) · свободно{' '}
          {(c.surface.free / 1000).toFixed(1).replace('.', ',')} м ({(c.surface.freeArea / 1e6).toFixed(2).replace('.', ',')} м²) · полезно для работы{' '}
          {((c.surface.usable ?? c.surface.free) / 1000).toFixed(1).replace('.', ',')} м · самый длинный участок {(c.surface.longest / 1000).toFixed(1).replace('.', ',')} м · пригодных рабочих зон:{' '}
          {c.surface.zones}
          {c.surface.places !== undefined && <> · одновременно работать: {c.surface.places}</>}
          {c.metrics && <> · хранение ~{c.metrics.storage} л (объём шкафов, ориентировочно)</>}
        </p>
      )}
      <ul className="kw-list">
        {c.pros.map((p) => (
          <li key={p} className="pro">
            ✓ {p}
          </li>
        ))}
        {c.cons.map((p) => (
          <li key={p} className="con">
            ⚠ {p}
          </li>
        ))}
      </ul>
      {(mods.sinks.length > 0 || mods.hoods.length > 0) && (
        <div className="kw-mods">
          <p className="field-label">Модификации этой планировки</p>
          {mods.sinks.length > 0 && (
            <Seg
              label="Мойка"
              value={c.mod?.sinkKind ?? mods.sinks[0]}
              onChange={(k) => chooseVariantMod(id, { sinkKind: k })}
              options={mods.sinks.map((k) => {
                const o = sinkOptionsOf(n).find((x) => x.id === k);
                return { id: k, label: o ? sinkLabel(o) : k };
              })}
            />
          )}
          {mods.hoods.length > 0 && (
            <Seg label="Вытяжка" value={c.mod?.hoodKind ?? mods.hoods[0]} onChange={(k) => chooseVariantMod(id, { hoodKind: k })} options={mods.hoods.map((k) => ({ id: k, label: HOOD_NAMES[k] }))} />
          )}
          <p className="muted small">Шкафы и места те же; карточка пересчитывается только для выбранного сочетания.</p>
        </div>
      )}
      {(c.groupSize ?? 1) > 1 && <p className="muted small">Близких вариантов этой планировки (другие обычные шкафы и доборы): {(c.groupSize ?? 1) - 1} — показан лучший.</p>}
      {c.notes.length > 0 && (
        <details className="cab-more">
          <summary>Пояснения: двери, окна, соседние фасады ({c.notes.length})</summary>
          <ul className="kw-list">
            {c.notes.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </details>
      )}
      <details className="cab-more">
        <summary>Что докупить ({buy})</summary>
        <ul className="kw-list">
          {c.toBuy.map((b) => (
            <li key={b.name}>
              {b.name} × {b.count}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/** Полоска при просмотре варианта на плане: листать, вернуться к сравнению, применить. */
export function KitchenWizardBar() {
  const w = useEditor((s) => s.kitchenWizard);
  if (!w || w.viewing === null || !w.results) return null;
  const c = w.results[w.viewing];
  return (
    <div className="kw-bar" role="toolbar" aria-label="Просмотр варианта кухни">
      <PhoneTabs plan />
      <button className="icon-btn" onClick={() => stepVariant(-1)} disabled={w.results.length < 2} aria-label="Предыдущий вариант">
        ‹
      </button>
      <span className="kw-bar-text">
        Вариант {w.viewing + 1} из {w.results.length}
        <small className="muted"> · {c?.title}</small>
      </span>
      <button className="icon-btn" onClick={() => stepVariant(1)} disabled={w.results.length < 2} aria-label="Следующий вариант">
        ›
      </button>
      <button className="kw-bar-back" onClick={backToVariants}>
        К вариантам
      </button>
      <button className="primary" onClick={() => applyVariant()}>
        Применить<span className="kw-phone-only"> вариант</span>
      </button>
    </div>
  );
}

/** Телефон: вкладки «Параметры / План» — вопросы сборщика или выбранный вариант на плане. */
function PhoneTabs({ plan }: { plan: boolean }) {
  return (
    <div className="kw-tabs seg" role="tablist" aria-label="Сборщик кухни">
      <button role="tab" aria-selected={!plan} className={plan ? '' : 'active'} onClick={() => plan && backToVariants()}>
        Параметры
      </button>
      <button role="tab" aria-selected={plan} className={plan ? 'active' : ''} onClick={() => !plan && showPlanTab()}>
        План
      </button>
    </div>
  );
}

/** Короба и шахты на схемах мастера (их сборщик обходит — видно, почему у стены пропуск). Поднятые — пунктиром. */
function BoxMarks({ v, scale }: { v: Variant; scale: number }) {
  return (
    <>
      {Object.values(v.boxes ?? {}).map((b) => {
        const poly = boxPolygon(b);
        const raised = (b.elevation ?? 0) > 0;
        return (
          <polygon
            key={b.id}
            points={poly.map((p) => `${p.x},${p.y}`).join(' ')}
            fill={raised ? 'none' : '#c9ccd1'}
            stroke="#6b7280"
            strokeWidth={scale / 250}
            strokeDasharray={raised ? `${scale / 80} ${scale / 120}` : undefined}
          >
            <title>{b.name || 'Короб'}</title>
          </polygon>
        );
      })}
    </>
  );
}

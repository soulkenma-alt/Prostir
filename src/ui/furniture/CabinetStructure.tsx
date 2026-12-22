// Группа «Конструкция»: готовые конфигурации, тип шкафа, секции, зоны по высоте, ящики, плечи углового модуля.
import { useState, type ReactNode } from 'react';
import { Icon } from '../icons';
import { editCabinet, setSection, setSectionCount, setCornerLeg } from '../../commands/cabinetActions';
import { cornerHingeAtEnd, withCornerHinge } from '../../model/cornerLegs';
import {
  CORNER_DEPTH_MIN,
  cornerDepths,
  cornerSideOf,
  cornerLegSections,
  applyLayout,
  drawerHeights,
  frameOf,
  layoutOf,
  newDrawer,
  patchSections,
  type SectionScope,
  sectionSpans,
  resizeDrawerList,
  setDrawerHeightFit,
  setSectionWidth,
  type CabinetLayout,
  type CabinetSpec,
  type SectionSpec,
} from '../../model/cabinet';
import { presetsFor } from '../../model/cabinetPresets';
import { setCornerSide } from '../../commands/mechanismActions';
import { PresetGallery } from './PresetGallery';
import type { FurnitureItem, Id } from '../../model/types';
import { askConfirm, DRAFT_ID, pickCabinetPart, useEditor } from '../../store/editor';
import { getWarnings, passageRule } from '../../geometry/derived';
import { getActiveVariant } from '../../model/factory';
import { Check, LengthField, NumberField } from '../fields';
import { NicheList } from './NichePanels';
import { ZonePanel, type ZoneInsert, type ZonePreview } from './ZonePanel';
import { zonesOf } from '../../model/cabinetStack';
import { SinkPanel } from './SinkPanel';
import { resizeDrawers, frontZone, type Cfg, More, PartRow } from './cabinetUi';
import { DoorWidths, DoorLayout } from './CabinetFronts';

const LAYOUTS: [CabinetLayout, string][] = [
  ['doors', 'с дверцами'],
  ['drawers', 'с ящиками'],
  ['open', 'открытый'],
  ['combo', 'комбинированный'],
];
export const LAYOUT_NAMES = Object.fromEntries(LAYOUTS) as Record<CabinetLayout, string>;
/** Сделать весь шкаф одного типа (заменяет раскладку всех секций). */
const WHOLE: [CabinetLayout, string][] = [
  ['doors', 'всё с дверцами'],
  ['drawers', 'всё ящиками'],
  ['open', 'всё открытое'],
];
/** Способ работы в «Конструкции» — помнится, пока приложение открыто. */
type ConfigMode = 'presets' | 'manual';
let cfgMode: ConfigMode = 'presets';

// ───────────── Конструкция ─────────────

export function ConfigGroup({
  f,
  c,
  sec,
  part,
  picker,
  insert,
  onInsert,
  preview,
  onPreview,
}: {
  f: FurnitureItem;
  c: CabinetSpec;
  sec: SectionSpec;
  part?: string;
  picker: ReactNode;
  insert: ZoneInsert | null;
  onInsert: (i: ZoneInsert | null) => void;
  preview: ZonePreview | null;
  onPreview: (p: ZonePreview | null) => void;
}) {
  const unit = useEditor((s) => s.project.settings.unit);
  const many = c.sections.length > 1;
  // область правки — явно: по умолчанию только выбранная секция (самая узкая)
  const [scope, setScope] = useState<SectionScope>('section');
  const edit = (fn: (x: CabinetSpec) => CabinetSpec, label: string) => editCabinet(f.id, fn, label);
  const sc: SectionScope = many ? scope : 'section';
  const cfg = (patch: Partial<SectionSpec> | ((s: SectionSpec) => Partial<SectionSpec>), label: string) => edit((x) => patchSections(x, sec.id, patch, sc), label);
  // готовая раскладка заменяет зоны секции: если их правили вручную — спросить
  const manual = (all: boolean) => (all ? c.sections : [sec]).some((s) => s.zones);
  const sure = (all: boolean, run: () => void) => {
    if (manual(all)) askConfirm('Заменить зоны секции?', 'Зоны секции настроены вручную. Заменить их готовой раскладкой? Отменить можно Ctrl+Z.', run, 'Заменить');
    else run();
  };
  const template = (patch: Partial<SectionSpec> | ((s: SectionSpec) => Partial<SectionSpec>), label: string) => {
    const run = () => cfg((s) => ({ ...(typeof patch === 'function' ? patch(s) : patch), zones: undefined }), label);
    sure(sc === 'all', run);
  };
  const presets = presetsFor(f.type);
  const special = !!(c.corner || c.shape);
  const legsSplit = !!c.corner && c.sections.length === 2;
  const zoned = isZoned(f, c, sec);
  // два способа работы: готовые конфигурации или ручная настройка; переключение само шкаф не меняет
  const [mode, setModeState] = useState<ConfigMode>(cfgMode);
  const setMode = (m: ConfigMode) => setModeState((cfgMode = m));
  const showPresets = presets.length > 0 && mode === 'presets';
  // тип шкафа — по содержимому: «комбинированный» — когда секции разные, а не кнопка
  const kinds = layoutOf({ ...c, layout: undefined });
  return (
    <>
      {f.type === 'wardrobe.walkIn' && <WalkInBack f={f} c={c} />}
      <CornerSide f={f} c={c} />
      {presets.length > 0 && (
        <div className="segmented cfg-mode" role="tablist" aria-label="Способ настройки">
          <button role="tab" aria-selected={showPresets} className={showPresets ? 'active' : ''} onClick={() => setMode('presets')}>
            Готовые конфигурации
          </button>
          <button role="tab" aria-selected={!showPresets} className={!showPresets ? 'active' : ''} onClick={() => setMode('manual')}>
            Ручная настройка
          </button>
        </div>
      )}
      {showPresets ? (
        <PresetGallery f={f} c={c} onManual={() => setMode('manual')} />
      ) : (
        <>
          {!special && (
            <div className="field cfg-level">
              <span className="field-label">
                Шкаф целиком: сейчас <b>{LAYOUT_NAMES[kinds]}</b>
              </span>
              <div className="segmented wrap">
                {WHOLE.map(([k, l]) => (
                  <button
                    aria-pressed={!!(kinds === k)}
                    key={k}
                    className={kinds === k ? 'active' : ''}
                    onClick={() => kinds !== k && sure(true, () => edit((x) => applyLayout(x, k), 'Тип шкафа'))}
                    title={`Все секции — ${LAYOUT_NAMES[k]}`}
                  >
                    {l}
                  </button>
                ))}
              </div>
              {kinds === 'combo' && <p className="muted small">Комбинированный — секции или зоны разного типа; меняется правкой секций и зон ниже.</p>}
            </div>
          )}
          {!special && <NumberField label="Секций по ширине" value={c.sections.length} suffix="шт" onCommit={(n) => setSectionCount(f.id, n)} />}
          {many && !c.corner && (
            <More title="Ширины секций" always>
              {sectionSpans(c, frameOf(f, c)).map((sp, i) => {
                const s = c.sections[i];
                return (
                  <div key={s.id} className="ct-row sec-row">
                    <span className="ct-num">{i + 1}</span>
                    <LengthField label="" value={sp.x1 - sp.x0} unit={unit} min={50} onCommit={(w) => edit((x) => setSectionWidth(f, x, s.id, w), 'Ширина секции')} />
                    <Check
                      label="авто"
                      checked={s.width === null}
                      onChange={(auto) => edit((x) => setSection(x, s.id, { width: auto ? null : sp.x1 - sp.x0, ...(auto ? { widthLock: undefined } : {}) }), 'Ширина секции')}
                    />
                    <button
                      className={`ct-lock ${s.widthLock ? 'active' : ''}`}
                      aria-pressed={!!s.widthLock}
                      title={s.widthLock ? 'Ширина закреплена — нажмите, чтобы открепить' : 'Закрепить ширину секции: при смене ширины шкафа и соседей она не изменится'}
                      aria-label={s.widthLock ? 'Открепить ширину секции' : 'Закрепить ширину секции'}
                      onClick={() =>
                        edit(
                          (x) => setSection(x, s.id, s.widthLock ? { widthLock: undefined } : { widthLock: true, width: Math.round(sp.x1 - sp.x0) }),
                          s.widthLock ? 'Открепить ширину' : 'Закрепить ширину',
                        )
                      }
                    >
                      <Icon name={s.widthLock ? 'lock' : 'unlock'} size={16} />
                    </button>
                  </div>
                );
              })}
              <button className="small-btn" onClick={() => edit((x) => ({ ...x, sections: x.sections.map((s) => (s.widthLock ? s : { ...s, width: null })) }), 'Секции поровну')}>
                Незакреплённые поровну
              </button>
            </More>
          )}
          {picker}
          {many && (
            <div className="field">
              <span className="field-label">Готовые раскладки и общие настройки применить к</span>
              <div className="segmented" role="radiogroup" aria-label="Область правки">
                <button role="radio" aria-checked={scope === 'section'} className={scope === 'section' ? 'active' : ''} onClick={() => setScope('section')}>
                  {c.corner ? 'только этому плечу' : `только секции ${c.sections.indexOf(sec) + 1}`}
                </button>
                <button role="radio" aria-checked={scope === 'all'} className={scope === 'all' ? 'active' : ''} onClick={() => setScope('all')}>
                  {c.corner ? 'обоим плечам' : 'всем секциям'}
                </button>
              </div>
            </div>
          )}
          {!special && (
            <div className="field">
              <span className="field-label">Раскладка {many ? `секции ${c.sections.indexOf(sec) + 1}` : 'секции'} целиком</span>
              <div className="segmented wrap">
                {(
                  [
                    ['doors', 'двери'],
                    ['drawers', 'ящики'],
                    ['flap', 'откидная'],
                    ['blind', 'глухая панель'],
                    ['open', 'открытая'],
                  ] as const
                ).map(([k, l]) => (
                  <button
                    aria-pressed={!!(sec.front === k && !sec.zones)}
                    key={k}
                    className={sec.front === k && !sec.zones ? 'active' : ''}
                    onClick={() => template((s) => frontPatch(s, k), 'Фасад секции')}
                    title="Заменить раскладку секции готовой"
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          )}
          {sec.front === 'drawers' && !special && <DrawerPresets f={f} c={c} template={template} />}
          <SinkPanel f={f} c={c} />
          {c.corner && !legsSplit && (
            <div className="field">
              <p className="muted small">Фасады обоих плеч пока настроены вместе. Разделите — у каждого плеча будут свои двери, ряды (антресоль), высоты и открывание; вид не изменится.</p>
              <button className="small-btn" onClick={() => editCabinet(f.id, cornerLegSections, 'Фасады по плечам')}>
                Настроить фасады по плечам
              </button>
            </div>
          )}
          {c.corner && <CornerLegs f={f} c={c} />}
          {zoned ? (
            <>
              <ZonePanel f={f} c={c} sec={sec} part={part} insert={insert} onInsert={onInsert} preview={preview} onPreview={onPreview} detail={false} />
              {(sec.niches?.length ?? 0) > 0 && (
                <More title="Ниши под встроенную технику" always>
                  <NicheList f={f} c={c} sec={sec} zoned />
                </More>
              )}
            </>
          ) : (
            <LegacyFronts f={f} c={c} sec={sec} cfg={cfg} special={special} />
          )}
        </>
      )}
    </>
  );
}

/** Секция, которую нельзя разложить по зонам (угловой/нестандартный корпус, ящики за дверью) — прежние настройки. */
function LegacyFronts({ f, c, sec, cfg, special }: { f: FurnitureItem; c: CabinetSpec; sec: SectionSpec; cfg: Cfg; special: boolean }) {
  const many = c.sections.length > 1;
  return (
    <>
      {special && <p className="muted small">Угловой или нестандартный корпус: зоны по высоте не настраиваются, только общие параметры.</p>}
      {(sec.front === 'doors' || sec.front === 'flap') && (
        <>
          {sec.front === 'doors' && (
            <div className="field">
              <span className="field-label">Дверей{many ? ' в секции' : ''}</span>
              <div className="segmented">
                {([1, 2] as const).map((n) => (
                  <button aria-pressed={!!(sec.doors === n)} key={n} className={sec.doors === n ? 'active' : ''} onClick={() => cfg({ doors: n }, 'Количество дверей')}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
          )}
          {sec.front === 'doors' && sec.doors === 2 && <DoorWidths f={f} c={c} sec={sec} />}
          {sec.front === 'doors' && !sec.drawersInside && (
            <>
              <NumberField
                label="Ящиков снаружи"
                value={sec.drawers.length}
                suffix="шт"
                onCommit={(n) => cfg((s) => ({ drawers: resizeDrawerList(s.drawersInside ? { drawers: [] } : s, n, 180, c.gap), drawerMode: 'manual', drawersInside: false }), `Ящиков: ${n}`)}
              />
              {sec.drawers.length > 0 && <DrawerList f={f} c={c} sec={sec} cfg={cfg} inner={false} />}
            </>
          )}
          {sec.drawersInside && sec.drawers.length > 0 && <p className="muted small">В секции внутренние ящики за дверью — они в «Наполнении»; поэтому зоны по высоте здесь не настраиваются.</p>}
          {sec.front === 'doors' && !special && (
            <More title="Ряды дверей по высоте (антресоль)">
              <DoorLayout f={f} sec={sec} />
            </More>
          )}
        </>
      )}
      {sec.front === 'drawers' && (
        <>
          <NumberField label="Ящиков" value={sec.drawers.length} suffix="шт" onCommit={(n) => cfg((s) => ({ drawers: resizeDrawers(s.drawers, n, 150), drawerMode: 'equal' }), `Ящиков: ${n}`)} />
          <DrawerList f={f} c={c} sec={sec} cfg={cfg} inner={false} />
        </>
      )}
      {(sec.front === 'doors' || sec.front === 'open') && !special && (
        <More title="Ниши под встроенную технику">
          <NicheList f={f} c={c} sec={sec} />
        </More>
      )}
    </>
  );
}

/** Смена вида фасада секции с подходящим открыванием и ящиками. */
function frontPatch(s: SectionSpec, k: SectionSpec['front']): Partial<SectionSpec> {
  return {
    front: k,
    ...(k === 'flap' && !['up', 'down', 'lift'].includes(s.opening) ? { opening: 'up' as const } : {}),
    ...(k === 'doors' && ['up', 'down', 'lift'].includes(s.opening) ? { opening: 'left' as const } : {}),
    ...(k === 'drawers' && (!s.drawers.length || s.drawersInside) ? { drawers: [newDrawer(0), newDrawer(0), newDrawer(0)], drawerMode: 'equal' as const, drawersInside: false } : {}),
    ...(k === 'flap' || k === 'open' || k === 'blind' ? (s.drawersInside ? {} : { drawers: [] }) : {}),
  };
}

/** Готовые раскладки ящиков (заменяют раскладку секции; при ручных зонах — с вопросом). */
export function DrawerPresets({ f, c, template }: { f: FurnitureItem; c: CabinetSpec; template: Cfg }) {
  const frontH = frontZone(f, c);
  const shares = (sh: number[], label: string) => {
    // поровну — режим «поровну»: высоты пересчитываются сами при смене размеров
    if (sh.every((x) => x === sh[0])) {
      template((s) => ({ front: 'drawers', drawersInside: false, drawerMode: 'equal', drawers: resizeDrawers(s.drawersInside ? [] : s.drawers, sh.length, 0) }), label);
      return;
    }
    const avail = frontH - c.gap * (sh.length - 1);
    const sum = sh.reduce((a, b) => a + b, 0);
    template((s) => ({ front: 'drawers', drawersInside: false, drawerMode: 'manual', drawers: sh.map((x) => ({ ...newDrawer(Math.round((avail * x) / sum)), depth: s.drawers[0]?.depth })) }), label);
  };
  return (
    <div className="segmented wrap presets" aria-label="Готовые раскладки ящиков">
      <button onClick={() => shares([1, 1], '2 ящика')}>2 поровну</button>
      <button onClick={() => shares([1, 1, 1], '3 ящика')}>3 поровну</button>
      <button onClick={() => shares([1, 1, 1, 1], '4 ящика')}>4 поровну</button>
      {/* ящики снизу вверх: малые — сверху */}
      <button onClick={() => shares([2, 2, 1], '1 малый + 2 больших')}>1 малый + 2 больших</button>
      <button onClick={() => shares([2, 1, 1], '2 малых + 1 большой')}>2 малых + 1 большой</button>
    </div>
  );
}

/** Ящики секции: высоты (фасада — у наружных, короба — у внутренних), выбор, удаление. */
export function DrawerList({ f, c, sec, cfg, inner, only }: { f: FurnitureItem; c: CabinetSpec; sec: SectionSpec; cfg: Cfg; inner: boolean; only?: Id }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const selection = useEditor((s) => s.selection);
  const draftPart = useEditor((s) => s.draftPart);
  const part = f.id === DRAFT_ID ? draftPart : selection.kind === 'furniture' ? selection.part : undefined;
  const fr = frameOf(f, c);
  const H = inner ? fr.z1 - fr.z0 : frontZone(f, c);
  const hs = drawerHeights(sec, H, c.gap);
  const used = hs.reduce((a, b) => a + b, 0) + c.gap * Math.max(0, hs.length - 1);
  return (
    <>
      {sec.drawers.map((d, i) =>
        only && d.id !== only ? null : (
          <PartRow key={d.id} active={!!part?.includes(`:drawer:${d.id}`)} className="ct-row sec-row">
            <button className="ct-num" onClick={() => pickCabinetPart(f.id, `sec:${sec.id}:drawer:${d.id}`)} title="Выбрать ящик">
              {i + 1}
            </button>
            <LengthField
              label={inner ? 'Высота ящика' : 'Высота фасада'}
              value={hs[i]}
              unit={unit}
              min={60}
              onCommit={(h) =>
                // в секции «ящики во весь фасад» остальные ящики делят остаток сами
                cfg((s) => {
                  const x = setDrawerHeightFit(f, c, s.id, s.drawers[i]?.id ?? d.id, h).sections.find((q) => q.id === s.id)!;
                  return { drawers: s.drawers.map((q, j) => ({ ...q, height: x.drawers[j]?.height ?? q.height })), drawerMode: 'manual' };
                }, 'Высота ящика')
              }
            />
            <button
              aria-label="Удалить ящик"
              className="ct-lock"
              title="Удалить ящик"
              onClick={() => cfg((s) => ({ drawers: s.drawers.filter((_, j) => j !== i), drawerMode: s.front === 'drawers' && s.drawerMode === 'equal' ? 'equal' : 'manual' }), 'Удалить ящик')}
            >
              <Icon name="close" size={16} />
            </button>
          </PartRow>
        ),
      )}
      {!only && (
        <p className={`small ${used > H + 0.5 ? 'warn-text' : 'muted'}`}>
          Сумма {inner ? 'ящиков' : 'фасадов'}: {Math.round(used)} из {Math.round(H)} мм.
        </p>
      )}
    </>
  );
}

/** Плечи Г-образного модуля: длина и глубина каждого отдельно (угол стен на месте, другое плечо не меняется). */
/** Угловой зеркально: где глухая часть «слепого угла» / боковое плечо Г-образного. Дверь, ручки, механизм — вместе. */
function CornerSide({ f, c }: { f: FurnitureItem; c: CabinetSpec }) {
  const side = cornerSideOf(c);
  if (!side || f.id === DRAFT_ID) return null;
  const label = c.corner ? 'Боковое плечо' : 'Глухая часть';
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {(['left', 'right'] as const).map((s) => (
          <button key={s} role="radio" aria-checked={side === s} className={side === s ? 'active' : ''} onClick={() => side !== s && setCornerSide(f.id, s)}>
            {s === 'left' ? 'слева' : 'справа'}
          </button>
        ))}
      </div>
      <p className="muted small">
        {c.corner ? 'Модуль зеркально: плечо к стене с другой стороны.' : 'Глухая часть — к углу, под соседний ряд; проём и дверь — с другой стороны.'} Шкаф на месте; фасады, механизм и проверка
        открывания меняются вместе.
      </p>
    </div>
  );
}

function CornerLegs({ f, c }: { f: FurnitureItem; c: CabinetSpec }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const d = cornerDepths(f, c);
  const sideName = c.corner!.side === 'left' ? 'слева' : 'справа';
  return (
    <div className="field corner-legs">
      <span className="field-label">Плечи углового модуля (глубина — корпус + фасад)</span>
      <div className="grid2">
        <LengthField label="Вдоль задней стены: длина" value={f.width} unit={unit} min={d.side + 100} onCommit={(v) => setCornerLeg(f.id, 'back', 'length', v)} />
        <LengthField label="глубина" value={d.back} unit={unit} min={CORNER_DEPTH_MIN} onCommit={(v) => setCornerLeg(f.id, 'back', 'depth', v)} />
        <LengthField label={`Вдоль стены ${sideName}: длина`} value={f.depth} unit={unit} min={d.back + 100} onCommit={(v) => setCornerLeg(f.id, 'side', 'length', v)} />
        <LengthField label="глубина" value={d.side} unit={unit} min={CORNER_DEPTH_MIN} onCommit={(v) => setCornerLeg(f.id, 'side', 'depth', v)} />
      </div>
      <p className="muted small">Длина плеча меняется от угла стен: угол остаётся на месте, другое плечо — без изменений.</p>
      <LengthField
        label="Планка у угла (заглушка)"
        value={c.corner!.filler ?? 0}
        unit={unit}
        min={0}
        onCommit={(v) => editCabinet(f.id, (x) => ({ ...x, corner: { ...x.corner!, filler: v > 0 ? Math.min(300, v) : undefined } }), 'Планка у угла')}
      />
      <p className="muted small">Фасады обоих плеч начинаются дальше от угла — ящики и ручки соседних плеч не задевают друг друга (обычно 50–100 мм).</p>
      <CornerDoor f={f} c={c} />
    </div>
  );
}

/**
 * Дверь Г-образного: книжка (две створки на петле в углу, открываются целиком) или две отдельные двери; у отдельных — петли
 * каждой двери у торца или у угла. leg — только это плечо (карточка выбранной створки), нет — оба.
 */
export function CornerDoor({ f, c, leg }: { f: FurnitureItem; c: CabinetSpec; leg?: 0 | 1 }) {
  const corner = c.corner!;
  const fold = corner.door !== 'separate';
  const legName = corner.side === 'left' ? 'слева' : 'справа';
  const set = (patch: Partial<NonNullable<CabinetSpec['corner']>>, label: string) =>
    editCabinet(
      f.id,
      (x) => {
        // книжка — двери обоих плеч снова с петлями у торца (у угла книжка не складывается)
        let y: CabinetSpec = { ...x, corner: { ...x.corner!, ...patch } };
        if (patch.door === undefined && 'door' in patch) for (const k of [0, 1] as const) if (!cornerHingeAtEnd(y, k)) y = withCornerHinge(f, y, k, true);
        return { ...y, corner: { ...y.corner!, ...patch } };
      },
      label,
    );
  const legNames = ['вдоль задней стены', `вдоль стены ${legName}`];
  const hinge = (k: 0 | 1) => {
    const atEnd = cornerHingeAtEnd(c, k);
    return (
      <div key={k} className="field">
        <span className="field-label">Петли двери плеча {legNames[k]}</span>
        <div className="segmented wrap">
          <button aria-pressed={atEnd} className={atEnd ? 'active' : ''} onClick={() => !atEnd && editCabinet(f.id, (x) => withCornerHinge(f, x, k, true), 'Петли у торца')}>
            у торца
          </button>
          <button aria-pressed={!atEnd} className={!atEnd ? 'active' : ''} onClick={() => atEnd && editCabinet(f.id, (x) => withCornerHinge(f, x, k, false), 'Петли у угла')}>
            у угла
          </button>
        </div>
      </div>
    );
  };
  return (
    <div className="field">
      <span className="field-label">Дверь</span>
      <div className="segmented wrap">
        <button aria-pressed={!!fold} className={fold ? 'active' : ''} onClick={() => set({ door: undefined }, 'Дверь-книжка')}>
          Книжка (одна дверь)
        </button>
        <button aria-pressed={!!!fold} className={!fold ? 'active' : ''} onClick={() => set({ door: 'separate' }, 'Две отдельные двери')}>
          Две отдельные
        </button>
      </div>
      {fold && (
        <>
          <span className="field-label">Петли на корпусе — у торца</span>
          <div className="segmented wrap">
            <button aria-pressed={!!(corner.foldHinge !== 'B')} className={corner.foldHinge !== 'B' ? 'active' : ''} onClick={() => set({ foldHinge: undefined }, 'Петли книжки')}>
              плеча вдоль задней стены
            </button>
            <button aria-pressed={!!(corner.foldHinge === 'B')} className={corner.foldHinge === 'B' ? 'active' : ''} onClick={() => set({ foldHinge: 'B' }, 'Петли книжки')}>
              плеча вдоль стены {legName}
            </button>
          </div>
          <p className="muted small">
            Створки соединены петлёй в углу. Тянете за ручку на свободной створке — она складывается на другую, и дверь открывается целиком у торца. Книжка — если в каждом плече одна дверь на всю
            высоту и нет планки у угла; иначе — две отдельные двери.
          </p>
        </>
      )}
      {!fold && (leg === undefined ? [0, 1].map((k) => hinge(k as 0 | 1)) : hinge(leg))}
      <OpenStatus f={f} />
    </div>
  );
}

/**
 * Как открывается угловой (ТЗ «Регрессии» §20.5): ✓ открывается полностью; i — проход при открывании временно сужается;
 * ⚠ — открывается не до конца / замечание по механизму; × — створка или механизм задевает соседей. По фактическим проверкам плана.
 */
function OpenStatus({ f }: { f: FurnitureItem }) {
  const project = useEditor((s) => s.project);
  if (f.id === DRAFT_ID) return null;
  const v = getActiveVariant(project);
  const mine = getWarnings(v, passageRule(project.settings), project.materials).filter(
    (w) =>
      w.furnitureIds?.[0] === f.id &&
      (w.kind === 'zone' || w.kind === 'passage' || w.kind === 'cabinet') &&
      (w.key.startsWith('zone-') || w.key.startsWith('open-') || w.key.startsWith('mech-') || w.key.startsWith('front-')),
  );
  const rows = mine.map((w) => ({
    mark: w.level === 'critical' ? '×' : w.soft ? 'i' : '⚠',
    text: w.message.replace(`${f.name}: `, ''),
    cls: w.level === 'critical' ? 'bad' : w.soft ? 'info' : 'warn',
  }));
  return (
    <ul className="open-status">
      {rows.length ? (
        rows.map((r, i) => (
          <li key={i} className={r.cls}>
            <b aria-hidden>{r.mark}</b> {r.text}
          </li>
        ))
      ) : (
        <li className="ok">
          <b aria-hidden>✓</b> Шкаф полностью открывается
        </li>
      )}
    </ul>
  );
}

/** Секция настраивается зонами по высоте (у углового — только разделённый по плечам; нестандартный корпус — нет). */
export function isZoned(f: FurnitureItem, c: CabinetSpec, sec: SectionSpec): boolean {
  const special = !!(c.corner || c.shape);
  const legsSplit = !!c.corner && c.sections.length === 2;
  return (!special || legsSplit) && !!zonesOf(f, c, sec);
}

/** Гардеробная система (открытая): задняя стенка — у стены, сзади (спинкой), не со стороны прохода (14.12.2026). */
function WalkInBack({ f, c }: { f: FurnitureItem; c: CabinetSpec }) {
  const now = c.backKind === 'none' ? 'none' : c.backBoard ? 'board' : 'hdf';
  const set = (k: 'none' | 'hdf' | 'board') =>
    editCabinet(
      f.id,
      (x) => (k === 'none' ? { ...x, backKind: 'none', backBoard: undefined } : k === 'hdf' ? { ...x, backKind: 'groove', back: 3, backBoard: undefined } : { ...x, backKind: 'overlay', back: x.body, backBoard: true }),
      'Задняя стенка',
    );
  return (
    <div className="field">
      <span className="field-label">Задняя стенка (сзади, у стены)</span>
      <div className="segmented">
        {(
          [
            ['none', 'нет'],
            ['hdf', 'ХДФ 3'],
            ['board', 'ДСП как корпус'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} aria-pressed={now === k} className={now === k ? 'active' : ''} onClick={() => set(k)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
